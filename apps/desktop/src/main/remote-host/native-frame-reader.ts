import { spawn, type ChildProcessByStdio } from 'node:child_process';
import type { Readable, Writable } from 'node:stream';
import type { NativeCaptureFrame, NativeFrameResult } from '../../shared/capture-ipc.js';
import type { PhysicalRect } from './monitors.js';

type CaptureChild = ChildProcessByStdio<Writable, Readable, null>;
export interface NativeFrameSource {
  read(): Promise<NativeFrameResult>;
  close(): void;
}

interface PendingFrame {
  header: Buffer;
  headerBytes: number;
  frame?: NativeCaptureFrame;
  pixelBytes: number;
  resolve: (frame: NativeFrameResult) => void;
  timer: ReturnType<typeof setTimeout>;
}

/** Un proceso por monitor. Lee sólo a demanda, con una petición y un fotograma acotados. */
export class NativeFrameReader implements NativeFrameSource {
  private closed = false;
  private receivedFrame = false;
  private pending?: PendingFrame;

  constructor(private readonly child: CaptureChild) {
    child.stdout.on('data', (bytes: Buffer) => this.consume(bytes));
    child.stdout.on('error', () => this.close());
    child.stdin.on('error', () => this.close());
    child.once('error', () => this.close());
    child.once('exit', () => this.close());
    child.stdout.once('end', () => this.close());
  }

  static open(executable: string, rect: PhysicalRect): NativeFrameSource {
    const coordinates = [rect.x, rect.y, rect.width, rect.height];
    if (!coordinates.every(Number.isSafeInteger) || rect.width < 1 || rect.height < 1)
      throw new Error('Geometría de monitor no válida.');
    const child = spawn(executable, ['--monitor', ...coordinates.map(String)], {
      shell: false, windowsHide: true, stdio: ['pipe', 'pipe', 'ignore'],
    });
    return new NativeFrameReader(child);
  }

  read(): Promise<NativeFrameResult> {
    if (this.closed || this.pending) return Promise.resolve(null);
    return new Promise(resolve => {
      const timer = setTimeout(() => this.close(), 8_000);
      this.pending = { header: Buffer.alloc(12), headerBytes: 0, pixelBytes: 0, resolve, timer };
      try {
        this.child.stdin.write(Buffer.from([1]), error => { if (error) this.close(); });
      } catch { this.close(); }
    });
  }

  close(): void {
    if (this.closed) return;
    this.closed = true;
    this.child.stdin.destroy();
    if (this.child.exitCode === null && !this.child.killed) this.child.kill();
    this.finish(null);
  }

  private finish(frame: NativeFrameResult): void {
    const pending = this.pending;
    if (!pending) return;
    this.pending = undefined;
    clearTimeout(pending.timer);
    pending.resolve(frame);
  }

  private consume(bytes: Buffer): void {
    const pending = this.pending;
    if (this.closed) return;
    if (!pending) { this.close(); return; }
    let offset = 0;
    if (!pending.frame) {
      const count = Math.min(bytes.length, 12 - pending.headerBytes);
      bytes.copy(pending.header, pending.headerBytes, 0, count);
      pending.headerBytes += count;
      if (pending.headerBytes < 12) return;
      const width = pending.header.readUInt32LE(0);
      const height = pending.header.readUInt32LE(4);
      const length = pending.header.readUInt32LE(8);
      if (this.receivedFrame && width === 0 && height === 0 && length === 0 && bytes.length === count) {
        this.finish('unchanged');
        return;
      }
      if (width < 1 || width > 1280 || height < 1 || height > 720 || length !== width * height * 4) {
        this.close();
        return;
      }
      pending.frame = { width, height, rgba: new Uint8Array(length) };
      offset = count;
    }
    const frame = pending.frame;
    const rest = bytes.subarray(offset);
    if (rest.length > frame.rgba.length - pending.pixelBytes) { this.close(); return; }
    frame.rgba.set(rest, pending.pixelBytes);
    pending.pixelBytes += rest.length;
    if (pending.pixelBytes === frame.rgba.length) {
      this.receivedFrame = true;
      this.finish(frame);
    }
  }
}

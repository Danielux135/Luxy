import { spawn, type ChildProcessByStdio } from 'node:child_process';
import type { Readable, Writable } from 'node:stream';
import type { NativeCaptureFrame, NativeFrameResult } from '../../shared/capture-ipc.js';
import type { PhysicalRect } from './monitors.js';

type CaptureChild = Pick<ChildProcessByStdio<Writable, Readable, null>,
  'stdin' | 'stdout' | 'on' | 'once' | 'pid' | 'killed' | 'kill' | 'exitCode'>;
export interface NativeFrameSource {
  read(textures?: boolean): Promise<NativeFrameResult | NativeTexture>;
  close(): void;
}

/** Private to main. These process-local handles must never cross the renderer IPC. */
export interface NativeTexture {
  kind: 'native-texture';
  width: number;
  height: number;
  childPid: number;
  handle: bigint;
  timestamp: number;
  release(): void;
}

interface PendingFrame {
  header: Buffer;
  headerBytes: number;
  frame?: NativeCaptureFrame;
  texture?: { width: number; height: number; slot: number; bytes: Buffer };
  textures: boolean;
  pixelBytes: number;
  resolve: (frame: NativeFrameResult | NativeTexture) => void;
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

  static open(executable: string, rect: PhysicalRect, mode: 'standard' | 'borderless' = 'borderless'): NativeFrameSource {
    const coordinates = [rect.x, rect.y, rect.width, rect.height];
    if (!coordinates.every(Number.isSafeInteger) || rect.width < 1 || rect.height < 1)
      throw new Error('Geometría de monitor no válida.');
    const option = mode === 'standard' ? '--monitor-standard' : '--monitor';
    const child = spawn(executable, [option, ...coordinates.map(String)], {
      shell: false, windowsHide: true, stdio: ['pipe', 'pipe', 'ignore'],
    });
    return new NativeFrameReader(child);
  }

  read(textures = false): Promise<NativeFrameResult | NativeTexture> {
    if (this.closed || this.pending) return Promise.resolve(null);
    return new Promise(resolve => {
      const timer = setTimeout(() => this.close(), 8_000);
      this.pending = { header: Buffer.alloc(12), headerBytes: 0, pixelBytes: 0, textures, resolve, timer };
      try {
        this.child.stdin.write(Buffer.from([textures ? 2 : 1]), error => { if (error) this.close(); });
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

  private finish(frame: NativeFrameResult | NativeTexture): void {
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
    if (!pending.frame && !pending.texture) {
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
      if (width < 1 || width > 1920 || height < 1 || height > 1080) {
        this.close();
        return;
      }
      if (pending.textures && length >= 0xf0000000 && length < 0xf0000003 && this.child.pid) {
        pending.texture = { width, height, slot: length - 0xf0000000, bytes: Buffer.alloc(16) };
      } else if (length === width * height * 4) {
        pending.frame = { width, height, rgba: new Uint8Array(length) };
      } else { this.close(); return; }
      offset = count;
    }
    const rest = bytes.subarray(offset);
    if (pending.texture) {
      const { width, height, slot, bytes: handle } = pending.texture;
      if (rest.length > handle.length - pending.pixelBytes) { this.close(); return; }
      rest.copy(handle, pending.pixelBytes);
      pending.pixelBytes += rest.length;
      if (pending.pixelBytes === handle.length) {
        const value = handle.readBigUInt64LE();
        const timestamp = Number(handle.readBigUInt64LE(8));
        if (!value || !this.child.pid || !Number.isSafeInteger(timestamp)) { this.close(); return; }
        let released = false;
        this.receivedFrame = true;
        this.finish({ kind: 'native-texture', width, height, handle: value, timestamp, childPid: this.child.pid,
          release: () => {
            if (!released && !this.closed) this.child.stdin.write(Buffer.from([4 + slot]), error => { if (error) this.close(); });
            released = true;
          } });
      }
      return;
    }
    const frame = pending.frame!;
    if (rest.length > frame.rgba.length - pending.pixelBytes) { this.close(); return; }
    frame.rgba.set(rest, pending.pixelBytes);
    pending.pixelBytes += rest.length;
    if (pending.pixelBytes === frame.rgba.length) {
      this.receivedFrame = true;
      this.finish(frame);
    }
  }
}

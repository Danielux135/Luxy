import {
  FILE_LABEL,
  FILE_LIMIT_LABEL,
  type FileProgress,
  type ViewerFileBridge,
} from '../../shared/remote-file-wire.js';
import { attachFileChannel } from '../file-channel.js';

export class ViewerFiles {
  private channel: RTCDataChannel | null = null;
  private cleanup: (() => void)[] = [];
  private ready = false;
  private sid = '';
  constructor(
    private readonly bridge: ViewerFileBridge,
    private readonly report: (state: FileProgress, send: boolean, receive: boolean) => void,
  ) {}
  attach(sid: string, channel: RTCDataChannel, granted: readonly string[]): void {
    const canSend = granted.includes('file_receive');
    const canReceive = granted.includes('file_send');
    if (
      channel.label !== FILE_LABEL ||
      this.channel ||
      !(canSend || canReceive) ||
      !channel.ordered ||
      channel.maxPacketLifeTime !== null ||
      channel.maxRetransmits !== null
    ) {
      channel.close();
      return;
    }
    this.channel = channel;
    this.sid = sid;
    this.cleanup.push(
      this.bridge.onFrame((session, raw) => {
        if (session !== sid || !this.ready || channel.readyState !== 'open') return;
        try {
          if (typeof raw === 'string') channel.send(raw);
          else channel.send(new Uint8Array(raw));
        } catch {
          this.close();
        }
      }),
      this.bridge.onProgress((session, progress) => {
        if (session === sid && this.ready) this.report(progress, canSend, canReceive);
      }),
    );
    attachFileChannel(
      channel,
      (raw) => {
        if (this.ready) this.bridge.frame(sid, raw);
      },
      () => this.close(),
    );
    const open = () => {
      if (this.channel !== channel || this.ready) return;
      this.ready = true;
      this.bridge.start(sid, canSend, canReceive);
      this.report(
        {
          busy: false,
          message: 'Máximo de ' + FILE_LIMIT_LABEL + ' por archivo.',
          bytes: 0,
          size: 0,
        },
        canSend,
        canReceive,
      );
    };
    channel.onopen = open;
    if (channel.readyState === 'open') open();
  }
  action(op: 'send' | 'request' | 'cancel'): void {
    if (this.ready) this.bridge.action(this.sid, op);
  }
  close(): void {
    const channel = this.channel;
    this.channel = null;
    if (this.ready) {
      this.ready = false;
      this.bridge.action(this.sid, 'stop');
      this.report(
        { busy: false, message: 'Canal de archivos cerrado.', bytes: 0, size: 0 },
        false,
        false,
      );
    }
    for (const dispose of this.cleanup.splice(0)) dispose();
    if (channel && channel.readyState !== 'closed') channel.close();
  }
}

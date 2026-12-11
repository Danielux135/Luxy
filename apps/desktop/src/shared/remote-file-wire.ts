import { z } from 'zod';

// Un archivo a la vez por sesión. Cada extremo limita también los bytes reales.
export const FILE_LIMIT_MIB = 256;
export const FILE_LIMIT = FILE_LIMIT_MIB * 1024 * 1024;
export const FILE_LIMIT_LABEL = FILE_LIMIT_MIB + ' MiB';
export const FILE_PERMISSIONS = ['file_send', 'file_receive'] as const;
export const ATTENDED_PERMISSIONS = ['view', 'control', 'audio', ...FILE_PERMISSIONS] as const;
export type AttendedPermission = (typeof ATTENDED_PERMISSIONS)[number];
export const FILE_CHUNK = 32 * 1024;
export const FILE_WINDOW = 8 * FILE_CHUNK;
export const FILE_LABEL = 'luxy-file-v1';
export type FileFrame = string | Uint8Array;
export type FileDirection = 'send' | 'receive';

export function safeFileName(name: string): boolean {
  return (
    name.length > 0 &&
    name.length <= 160 &&
    name === name.normalize('NFC') &&
    // eslint-disable-next-line no-control-regex -- Windows impide NUL y los controles en nombres.
    !/[<>:"/\\|?*\u0000-\u001f\u007f-\u009f\u202a-\u202e\u2066-\u2069]/u.test(name) &&
    !/[. ]$/.test(name) &&
    !/^(?:con|prn|nul|aux|conin\$|conout\$|(?:com|lpt)[0-9¹²³])(?: *\.| *$)/i.test(name)
  );
}
const id = z.string().uuid();
const size = z.number().int().min(0).max(FILE_LIMIT);
const fileMessage = z.discriminatedUnion('type', [
  z.object({ type: z.literal('request'), id }).strict(),
  z.object({ type: z.literal('offer'), id, name: z.string().refine(safeFileName), size }).strict(),
  z.object({ type: z.literal('accept'), id }).strict(),
  z.object({ type: z.literal('ack'), id, offset: size }).strict(),
  z.object({ type: z.literal('end'), id, sha256: z.string().regex(/^[0-9a-f]{64}$/) }).strict(),
  z.object({ type: z.literal('saved'), id }).strict(),
  z.object({ type: z.literal('cancel'), id }).strict(),
]);
export type FileMessage = z.infer<typeof fileMessage>;
export function readFileMessage(raw: string): FileMessage | null {
  if (raw.length > 1024) return null;
  try {
    const result = fileMessage.safeParse(JSON.parse(raw));
    return result.success ? result.data : null;
  } catch {
    return null;
  }
}
const HEADER = 40;
export function validFileFrame(raw: unknown): raw is FileFrame {
  return typeof raw === 'string'
    ? raw.length <= 1024
    : raw instanceof Uint8Array && raw.byteLength > HEADER && raw.byteLength <= HEADER + FILE_CHUNK;
}
export function fileChunk(idValue: string, offset: number, bytes: Uint8Array): Uint8Array {
  const frame = new Uint8Array(HEADER + bytes.length);
  frame.set(new TextEncoder().encode(idValue));
  new DataView(frame.buffer).setUint32(36, offset);
  frame.set(bytes, HEADER);
  return frame;
}
export function readFileChunk(frame: Uint8Array) {
  if (!validFileFrame(frame)) return null;
  return {
    id: new TextDecoder().decode(frame.subarray(0, 36)),
    offset: new DataView(frame.buffer, frame.byteOffset, frame.byteLength).getUint32(36),
    bytes: frame.subarray(HEADER),
  };
}

export interface FileProgress {
  message: string;
  busy: boolean;
  bytes: number;
  size: number;
}
export interface ViewerFileBridge {
  start(session: string, send: boolean, receive: boolean): void;
  frame(session: string, raw: FileFrame): void;
  action(session: string, action: 'send' | 'request' | 'cancel' | 'stop'): void;
  onFrame(cb: (session: string, raw: FileFrame) => void): () => void;
  onProgress(cb: (session: string, progress: FileProgress) => void): () => void;
}

import { sharedTexture, type WebFrameMain } from 'electron';
import type { NativeTexture } from './native-frame-reader.js';

async function loadHandles() {
  const { default: koffi } = await import('koffi');
  const kernel = koffi.load('kernel32.dll');
  const open = kernel.func('uintptr_t OpenProcess(uint32_t, int, uint32_t)');
  const duplicate = kernel.func('int DuplicateHandle(uintptr_t, uintptr_t, intptr_t, _Out_ uintptr_t *, uint32_t, int, uint32_t)');
  const close = kernel.func('int CloseHandle(uintptr_t)');
  return { open, duplicate, close };
}
let handles: ReturnType<typeof loadHandles> | undefined;

/** Pull a read-only frame from our WGC child; Electron duplicates the local handle at import. */
export async function deliverTexture(frame: NativeTexture, target: WebFrameMain, authorized: () => boolean): Promise<boolean> {
  let imported: Electron.SharedTextureImported | undefined;
  let stage = 'gpu_binding';
  try {
    const api = await (handles ??= loadHandles());
    if (!authorized()) return false;
    stage = 'gpu_handle';
    const processHandle = api.open(0x40, 0, frame.childPid); // PROCESS_DUP_HANDLE for our own child
    if (!processHandle) throw new Error('GPU process handle unavailable');
    const copy: Array<number | bigint> = [0];
    try {
      if (!api.duplicate(processHandle, frame.handle, -1, copy, 0, 0, 2)) throw new Error('GPU handle unavailable');
    } finally { api.close(processHandle); }
    try {
      const ntHandle = Buffer.alloc(8);
      ntHandle.writeBigUInt64LE(BigInt(copy[0]!));
      stage = 'gpu_import';
      imported = sharedTexture.importSharedTexture({
        textureInfo: { handle: { ntHandle }, pixelFormat: 'bgra', codedSize: { width: frame.width, height: frame.height },
          timestamp: frame.timestamp },
        allReferencesReleased: frame.release,
      });
    } finally { api.close(copy[0]); }
    if (!authorized()) return false;
    stage = 'gpu_delivery';
    await sharedTexture.sendSharedTexture({ frame: target, importedSharedTexture: imported });
    return authorized();
  } catch {
    throw new Error(stage);
  } finally {
    if (imported) imported.release();
    else frame.release();
  }
}

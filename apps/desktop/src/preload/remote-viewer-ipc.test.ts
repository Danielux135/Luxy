import { describe, expect, it, vi } from 'vitest';
import {
  IPC_INVOKE,
  remoteViewerOpenArgsSchema,
  remoteViewerOpenResultSchema,
  type LuxyBridge,
} from '../shared/ipc.js';

const electron = vi.hoisted(() => ({
  exposeInMainWorld: vi.fn<(key: string, bridge: LuxyBridge) => void>(),
  invoke: vi.fn(),
}));
vi.mock('electron', () => ({
  contextBridge: { exposeInMainWorld: electron.exposeInMainWorld },
  ipcRenderer: { invoke: electron.invoke },
}));

describe('apertura local del visor', () => {
  it.each(['window', 'localhost', '127.0.0.1'] as const)(
    'pasa sólo el origen fijo %s por el preload',
    async (origin) => {
      await import('./index.js');
      const [key, bridge] = electron.exposeInMainWorld.mock.calls[0]!;
      const args = { origin };
      const value = { url: `http://${origin === 'window' ? 'localhost' : origin}:47831` };
      expect(key).toBe('luxy');
      expect(remoteViewerOpenArgsSchema.parse(args)).toEqual(args);
      expect(remoteViewerOpenResultSchema.parse(value)).toEqual(value);
      electron.invoke.mockResolvedValueOnce({ ok: true, value });
      await expect(bridge.openRemoteViewer(origin)).resolves.toEqual({ ok: true, value });
      expect(IPC_INVOKE.remoteViewerOpen).toBe('luxy:remote:viewer:open');
      expect(electron.invoke).toHaveBeenLastCalledWith(IPC_INVOKE.remoteViewerOpen, args);
    },
  );

  it('exige la elección fija y rechaza argumentos adicionales', () => {
    for (const args of [
      undefined,
      {},
      'localhost',
      { url: 'http://localhost:47831' },
      { origin: 'https://example.invalid' },
      { origin: 'localhost:47831' },
      { origin: 'localhost', url: 'https://example.invalid' },
    ]) {
      expect(remoteViewerOpenArgsSchema.safeParse(args).success).toBe(false);
    }
  });

  it('limita la respuesta a las dos direcciones locales completas', () => {
    for (const result of [
      {},
      { url: 'https://example.invalid' },
      { url: 'http://localhost:5000' },
      { url: 'http://localhost:47831/?target=anything' },
      { url: 'http://127.0.0.1:47831/path' },
      { url: 'http://localhost:47831', gateway: 'https://example.invalid' },
    ]) {
      expect(remoteViewerOpenResultSchema.safeParse(result).success).toBe(false);
    }
  });
});

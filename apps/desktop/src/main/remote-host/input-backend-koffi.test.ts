import { afterEach, describe, expect, it, vi } from 'vitest';
import { WindowsInputPaused } from './windows-input-guard.js';
import { createKoffiInputBackend } from './input-backend-koffi.js';
import { InputDispatcher } from './input-dispatcher.js';

const native = vi.hoisted(() => ({
  interactive: true,
  send: vi.fn((n: number) => n),
}));

vi.mock('koffi', () => {
  const calls: Record<string, unknown> = {
    SendInput: native.send,
    GetCurrentThreadId: () => 7,
    GetThreadDesktop: () => 8,
    GetUserObjectInformationW: (
      _desktop: unknown,
      _kind: number,
      io: Uint32Array,
      _size: number,
      used: Uint32Array,
    ) => {
      io[0] = Number(native.interactive);
      used[0] = 4;
      return 1;
    },
    GetForegroundWindow: () => 10,
    GetWindowThreadProcessId: (_window: unknown, out: Uint32Array) => {
      out[0] = 11;
      return 12;
    },
    GetCurrentProcess: () => 2,
    OpenProcess: () => 3,
    OpenProcessToken: (_process: unknown, _access: number, out: unknown[]) => {
      out[0] = 4;
      return 1;
    },
    GetTokenInformation: (
      _token: unknown,
      _kind: number,
      result: Uint32Array,
      _size: number,
      used: Uint32Array,
    ) => {
      result[0] = 0;
      used[0] = 4;
      return 1;
    },
    CloseHandle: () => 1,
  };
  return {
    default: {
      struct: () => 1,
      union: () => 1,
      pointer: () => 1,
      out: () => 1,
      sizeof: () => 40,
      load: () => ({ func: (name: string) => calls[name] }),
    },
  };
});

afterEach(() => {
  vi.unstubAllGlobals();
  native.interactive = true;
  native.send.mockClear();
});

describe('control nativo en el escritorio atendido', () => {
  it('detiene un texto ya autorizado si el permiso caduca entre dos lotes nativos', async () => {
    const simulated = Object.create(process) as NodeJS.Process;
    Object.defineProperty(simulated, 'platform', { value: 'win32' });
    vi.stubGlobal('process', simulated);
    const result = await createKoffiInputBackend();
    if (!result.ok) throw new Error(result.reason);
    const dispatcher = new InputDispatcher(result.backend, [{ id: 'd', label: 'd', bounds: { x: 0, y: 0, width: 300, height: 300 },
      physical: { x: 0, y: 0, width: 300, height: 300 }, primary: true, scaleFactor: 1, rotation: 0 }]);
    const decision = dispatcher.dispatch({ type: 'key.text', text: 'x'.repeat(4096) }, () => native.send.mock.calls.length === 0);
    expect(decision.ok).toBe(false);
    expect(native.send).toHaveBeenCalledTimes(1);
  });
  it('comprueba Windows antes de cada lote, incluida la vuelta a una ventana ordinaria', async () => {
    const simulated = Object.create(process) as NodeJS.Process;
    Object.defineProperty(simulated, 'platform', { value: 'win32' });
    vi.stubGlobal('process', simulated);
    const result = await createKoffiInputBackend();
    if (!result.ok) throw new Error(result.reason);
    const backend = result.backend;
    backend.keyUp('ctrl');
    expect(native.send).toHaveBeenCalledTimes(1);
    native.interactive = false;
    expect(() => backend.typeText('x')).toThrow(WindowsInputPaused);
    expect(() => backend.mouseButton('left', 'down', null)).toThrow(WindowsInputPaused);
    expect(native.send).toHaveBeenCalledTimes(1);
    native.interactive = true;
    backend.keyUp('ctrl');
    expect(native.send).toHaveBeenCalledTimes(2);
  });
});

import { afterEach, describe, expect, it, vi } from 'vitest';
import { WindowsInputPaused } from './windows-input-guard.js';
import { createKoffiInputBackend } from './input-backend-koffi.js';
import { InputAuthorizationExpired, InputDispatcher } from './input-dispatcher.js';

const native = vi.hoisted(() => ({
  interactive: true,
  elevated: false,
  send: vi.fn((n: number) => n),
  pointer: vi.fn((_point: { x: number; y: number }) => 10),
}));

vi.mock('electron', () => ({
  screen: {
    getAllDisplays: () => [{ bounds: { x: 0, y: 0, width: 300, height: 300 } }],
    dipToScreenRect: (_window: unknown, bounds: unknown) => bounds,
  },
}));

vi.mock('koffi', () => {
  const calls: Record<string, unknown> = {
    SendInput: native.send,
    GetCurrentThreadId: () => 7,
    GetThreadDesktop: () => 8,
    GetUserObjectInformationW: (
      _desktop: unknown,
      kind: number,
      io: Uint32Array | Buffer,
      _size: number,
      used: Uint32Array,
    ) => {
      if (kind === 2 && Buffer.isBuffer(io)) {
        used[0] = io.write('Default\0', 0, 'utf16le');
        return 1;
      }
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
      kind: number,
      result: Uint32Array | Buffer,
      _size: number,
      used: Uint32Array,
    ) => {
      if (Buffer.isBuffer(result)) {
        const values = kind === 25 ? [native.elevated ? 0x3000 : 0x2000] : [21, 100, 200, 300, 1000];
        result.writeBigUInt64LE(0x1010n);
        result[16] = 1;
        result[17] = values.length;
        result.writeUIntBE(kind === 25 ? 16 : 5, 18, 6);
        values.forEach((value, index) => result.writeUInt32LE(value, 24 + index * 4));
        used[0] = 24 + values.length * 4;
        return 1;
      }
      result[0] = kind === 20 ? Number(native.elevated) : kind === 12 ? 1 : 0;
      used[0] = 4;
      return 1;
    },
    GetGUIThreadInfo: () => 1,
    GetPhysicalCursorPos: () => 1,
    WindowFromPhysicalPoint: native.pointer,
    CloseHandle: () => 1,
  };
  return {
    default: {
      struct: (name: string) => name,
      union: () => 1,
      pointer: () => 1,
      out: () => 1,
      sizeof: (name: string) => name === 'void *' ? 8 : 40,
      address: () => 0x1000n,
      decode: (buffer: Buffer, name: string) => name === 'void *' ? buffer.readBigUInt64LE()
        : { active: 10, focus: 10 },
      load: () => ({ func: (name: string) => calls[name] }),
    },
  };
});

afterEach(() => {
  vi.unstubAllGlobals();
  native.interactive = true;
  native.elevated = false;
  native.send.mockReset().mockImplementation(n => n);
  native.pointer.mockReset().mockReturnValue(10);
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

  it('detiene cada lote elevado al vencer la aprobación y comprueba el destino físico del ratón', async () => {
    const simulated = Object.create(process) as NodeJS.Process;
    Object.defineProperty(simulated, 'platform', { value: 'win32' });
    vi.stubGlobal('process', simulated);
    native.elevated = true;
    const denied = await createKoffiInputBackend();
    if (!denied.ok) throw new Error(denied.reason);
    expect(denied.hostElevated).toBe(true);
    expect(() => denied.backend.keyDown('ctrl')).toThrow(WindowsInputPaused);

    let approved = true;
    const result = await createKoffiInputBackend(() => approved);
    if (!result.ok) throw new Error(result.reason);
    expect(() => result.backend.keyDown('ctrl', () => false)).toThrow(InputAuthorizationExpired);
    expect(native.send).not.toHaveBeenCalled();
    result.backend.mouseButton('left', 'down', { dx: 65535, dy: 0 }, () => true);
    expect(native.pointer).toHaveBeenCalledWith({ x: 299, y: 0 });
    expect(native.send).toHaveBeenCalledTimes(1);

    native.send.mockImplementationOnce((count) => { approved = false; return count; });
    expect(() => result.backend.typeText('x'.repeat(4096), () => true)).toThrow(WindowsInputPaused);
    expect(native.send).toHaveBeenCalledTimes(2);
    expect(result.backend.inputAvailable()).toBe(false);
  });

  it('reserva exclusivamente UP de entradas confirmadas, sin movimiento tras caducar', async () => {
    const simulated = Object.create(process) as NodeJS.Process;
    Object.defineProperty(simulated, 'platform', { value: 'win32' });
    vi.stubGlobal('process', simulated);
    native.elevated = true;
    let approved = true;
    const result = await createKoffiInputBackend(() => approved);
    if (!result.ok || !result.backend.ownedInput) throw new Error('Backend de prueba incompleto');
    const { backend } = result;
    const cleanup = backend.ownedInput!;
    cleanup.releaseAll();
    expect(native.send).not.toHaveBeenCalled();

    backend.mouseButton('left', 'down', { dx: 65535, dy: 0 });
    backend.keyDown('ctrl');
    expect(cleanup.count()).toBe(2);
    approved = false;
    expect(() => backend.keyDown('f8')).toThrow(WindowsInputPaused);
    native.interactive = false;
    expect(() => cleanup.releaseAll()).toThrow(WindowsInputPaused);
    expect(native.send).toHaveBeenCalledTimes(2);
    expect(cleanup.count()).toBe(2);

    native.interactive = true;
    cleanup.releaseAll();
    expect(cleanup.count()).toBe(0);
    expect(native.send.mock.calls.slice(2)).toEqual([
      [1, [expect.objectContaining({ type: 1, u: { ki: expect.objectContaining({ dwFlags: 10 }) } })], 40],
      [1, [expect.objectContaining({ type: 0, u: { mi: expect.objectContaining({ dx: 0, dy: 0, dwFlags: 4 }) } })], 40],
    ]);
  });

  it('distingue un movimiento parcial de un DOWN y libera una unidad Unicode partida', async () => {
    const simulated = Object.create(process) as NodeJS.Process;
    Object.defineProperty(simulated, 'platform', { value: 'win32' });
    vi.stubGlobal('process', simulated);
    native.elevated = true;
    let approved = true;
    const result = await createKoffiInputBackend(() => approved);
    if (!result.ok || !result.backend.ownedInput) throw new Error('Backend de prueba incompleto');
    const { backend } = result;
    const cleanup = backend.ownedInput!;

    native.send.mockReturnValueOnce(1);
    expect(() => backend.mouseButton('left', 'down', { dx: 0, dy: 0 })).toThrow(/1 de 2/);
    expect(cleanup.count()).toBe(0);
    native.send.mockReturnValueOnce(1);
    expect(() => backend.typeText('L')).toThrow(/1 de 2/);
    expect(cleanup.count()).toBe(1);

    approved = false;
    native.send.mockReturnValueOnce(0);
    expect(() => cleanup.releaseAll()).toThrow(/rechazó la liberación/);
    expect(cleanup.count()).toBe(1);
    cleanup.releaseAll();
    expect(cleanup.count()).toBe(0);
    expect(native.send).toHaveBeenLastCalledWith(1, [
      expect.objectContaining({ type: 1, u: { ki: expect.objectContaining({ wScan: 76, dwFlags: 6 }) } }),
    ], 40);
  });
});

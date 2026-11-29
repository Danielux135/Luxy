import { EventEmitter } from 'node:events';
import { PassThrough } from 'node:stream';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { bindIslandWindow, readIslandWindow, type IslandWindowTarget } from './capture.js';

const { launch, foreground } = vi.hoisted(() => ({
  launch: vi.fn(),
  foreground: vi.fn(() => 4232),
}));
vi.mock('node:child_process', () => ({ spawn: launch }));
vi.mock('node:module', () => ({
  createRequire: () => () => ({ load: () => ({ func: () => foreground }) }),
}));

const example: IslandWindowTarget = { hwnd: '4232', pid: 91, started: '138888888', app: 'Prueba',
  focus: '42,4232,1', point: { x: 200, y: 250 } };
const helper = 'helper.exe';
const png = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+i6WQAAAAASUVORK5CYII=';

function processDouble() {
  return Object.assign(new EventEmitter(), { stdout: new PassThrough(), kill: vi.fn() });
}
let child: ReturnType<typeof processDouble>;
function output(content: unknown, code = 0): void {
  child.stdout.write(Buffer.from(JSON.stringify(content)));
  child.emit('close', code);
}

beforeEach(() => { vi.clearAllMocks(); child = processDouble(); launch.mockReturnValue(child); });
afterEach(() => { vi.useRealTimers(); });

describe('captura de la ventana elegida para la isla', () => {
  it('ata la ventana sin leer selección o imagen y comprueba la respuesta del ayudante', async () => {
    const binding = bindIslandWindow(helper);
    expect(foreground).toHaveBeenCalledOnce();
    expect(launch).toHaveBeenCalledWith(helper, ['--island-bind', String(process.pid), example.hwnd], expect.objectContaining({
      shell: false, windowsHide: true, env: { SystemRoot: process.env.SystemRoot, WINDIR: process.env.WINDIR },
    }));
    output(example);
    expect(await binding).toEqual(example);
    const changed = bindIslandWindow(helper);
    output({ ...example, hwnd: '9999' });
    await expect(changed).rejects.toThrow('identificar');
    const own = bindIslandWindow(helper);
    output({ ...example, pid: process.pid });
    await expect(own).rejects.toThrow('identificar');
  });

  it('lee únicamente la ventana vinculada y distingue imagen, OCR y selección', async () => {
    const selection = readIslandWindow(helper, example, 'selection');
    expect(launch.mock.calls[0]?.[1]).toEqual(['--island-selection', String(process.pid), example.hwnd, String(example.pid), example.started, example.focus]);
    output({ text: 'Solo la frase elegida' });
    expect(await selection).toEqual({ text: 'Solo la frase elegida' });
    const image = readIslandWindow(helper, example, 'window');
    output({ text: '', imageDataUrl: png, notice: 'Sin texto reconocido' });
    expect(await image).toEqual({ text: '', imageDataUrl: png, notice: 'Sin texto reconocido' });
    const invalid = readIslandWindow(helper, example, 'window');
    output({ text: 'ficticio', imageDataUrl: 'data:image/png;base64,AAAA', notice: null });
    await expect(invalid).rejects.toThrow('imagen no válida');
  });

  it('rechaza en el borde la selección sobredimensionada y el cierre protegido del capturador', async () => {
    const limit = 'a'.repeat(6000);
    const allowed = readIslandWindow(helper, example, 'selection');
    output({ text: limit });
    expect((await allowed).text).toBe(limit);
    const tooLarge = readIslandWindow(helper, example, 'selection');
    output({ text: limit + 'x' });
    await expect(tooLarge).rejects.toThrow('selección no válida');
    const protectedWindow = readIslandWindow(helper, example, 'selection');
    output({ text: 'contenido que no puede salir' }, 31);
    await expect(protectedWindow).rejects.toThrow('contraseña');
    await expect(readIslandWindow(helper, { ...example, pid: process.pid }, 'window')).rejects.toThrow('caducado');
    expect(launch).toHaveBeenCalledTimes(3);
  });

  it('cancela el proceso incluso mientras recibe datos y descarta una respuesta tardía', async () => {
    const controller = new AbortController();
    const pending = readIslandWindow(helper, example, 'window', controller.signal);
    child.stdout.write(Buffer.from('{"text":"dato pendiente'));
    controller.abort();
    await expect(pending).rejects.toThrow('cancelada');
    expect(child.kill).toHaveBeenCalledOnce();
    output({ text: 'respuesta tardía', imageDataUrl: png, notice: null });
    await expect(bindIslandWindow(helper, controller.signal)).rejects.toThrow('cancelada');
    expect(launch).toHaveBeenCalledOnce();
  });

  it('corta al superar el límite de bytes o el plazo de una aplicación que no responde', async () => {
    const oversized = readIslandWindow(helper, example, 'selection');
    child.stdout.write(Buffer.alloc(36033));
    await expect(oversized).rejects.toThrow('tamaño');
    expect(child.kill).toHaveBeenCalledOnce();
    vi.useFakeTimers();
    child = processDouble(); launch.mockReturnValue(child);
    const pending = readIslandWindow(helper, example, 'window');
    const timeout = expect(pending).rejects.toThrow('demasiado');
    await vi.advanceTimersByTimeAsync(10000);
    await timeout;
    expect(child.kill).toHaveBeenCalledOnce();
  });
});

import { beforeEach, describe, expect, it, vi } from 'vitest';
import { EventEmitter } from 'node:events';
import { PassThrough } from 'node:stream';
import { join } from 'node:path';

const mocks = vi.hoisted(() => ({ spawn: vi.fn(), prompt: vi.fn() }));
vi.mock('electron', () => ({ app: { isPackaged: false, getAppPath: () => '/test' }, dialog: { showMessageBox: mocks.prompt } }));
vi.mock('node:child_process', () => ({ spawn: mocks.spawn }));
import { BorderlessHost, captureAlias } from './borderless-host.js';

const family = 'Luxy.RemoteCapture.Test_1sc0fn5jc2dfc';
function returns(code: number, output = ''): void {
  mocks.spawn.mockImplementationOnce(() => {
    const child = Object.assign(new EventEmitter(), { stdout: new PassThrough(), kill: vi.fn() });
    queueMicrotask(() => { child.stdout.end(output); child.emit('close', code); });
    return child;
  });
}

describe('preparación local de captura sin borde', () => {
  beforeEach(() => {
    vi.resetAllMocks();
    vi.stubEnv('LOCALAPPDATA', '/local');
    vi.stubEnv('SystemRoot', '/system');
  });

  it('publica únicamente el alias del paquete comprobado y con acceso concedido', async () => {
    const host = new BorderlessHost();
    returns(0, family); returns(0);
    await host.prepare();
    expect(host.executable).toBe(join('/local', 'Microsoft', 'WindowsApps', family, 'luxy-remote-capture.exe'));
    expect(mocks.prompt).not.toHaveBeenCalled();
    expect(mocks.spawn.mock.calls[1]?.[1]).toEqual(['--border-status']);
  });

  it('si se revoca el permiso descarta el alias sin solicitarlo de nuevo', async () => {
    const host = new BorderlessHost();
    returns(0, family); returns(0);
    await host.prepare();
    returns(0, family); returns(21);
    await host.prepare();
    expect(host.executable).toBeNull();
    expect(mocks.spawn).toHaveBeenCalledTimes(4);
    expect(mocks.spawn.mock.calls[3]?.[1]).toEqual(['--border-status']);
    expect(mocks.prompt).not.toHaveBeenCalled();
  });

  it.each([10, 12, 13, -1])('continúa con captura estándar cuando Inspect devuelve %i', async code => {
    returns(code);
    const host = new BorderlessHost();
    await Promise.all([host.prepare(), host.prepare()]);
    expect(mocks.spawn).toHaveBeenCalledTimes(1);
    expect(mocks.spawn.mock.calls[0]?.[1].slice(-2)).toEqual(['-Mode', 'Inspect']);
    expect(mocks.prompt).not.toHaveBeenCalled();
    expect(host.executable).toBeNull();
  });

  it('con una identidad inesperada no ejecuta el alias', async () => {
    returns(0, '../otro.exe');
    const host = new BorderlessHost();
    await host.prepare();
    expect(host.executable).toBeNull();
    expect(mocks.spawn).toHaveBeenCalledTimes(1);
  });

  it('rechaza una ruta inyectada o una familia diferente', () => {
    for (const name of [family + '/x', '../' + family, family + '\nextra', 'Otra_1sc0fn5jc2dfc']) {
      expect(() => captureAlias('/local', name)).toThrow();
    }
  });
});

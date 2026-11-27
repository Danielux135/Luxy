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

  it('descarta permisos antiguos si Windows deniega la siguiente preparación', async () => {
    const host = new BorderlessHost();
    returns(0, family); returns(0);
    await host.prepare();
    returns(0, family); returns(21); returns(21);
    await expect(host.prepare()).rejects.toThrow('permiso');
    expect(host.executable).toBeNull();
    expect(mocks.spawn.mock.calls[4]?.[1]).toEqual(['--prepare-borderless']);
  });

  it('la cancelación local termina antes de instalar', async () => {
    returns(10); mocks.prompt.mockResolvedValue({ response: 0 });
    const host = new BorderlessHost();
    await expect(host.prepare()).rejects.toThrow('cancelada');
    expect(mocks.spawn).toHaveBeenCalledTimes(1);
    expect(host.executable).toBeNull();
  });

  it('el alta usa una sola preparación local y espera al consentimiento de Windows', async () => {
    returns(10); returns(0, family); returns(21); returns(0);
    mocks.prompt.mockResolvedValue({ response: 1 });
    const host = new BorderlessHost();
    await Promise.all([host.prepare(), host.prepare()]);
    expect(mocks.prompt).toHaveBeenCalledTimes(1);
    expect(mocks.spawn.mock.calls[1]?.[1].at(-1)).toBe('Install');
    expect(host.executable).toBe(captureAlias('/local', family));
  });

  it('rechaza una ruta inyectada o una familia diferente', () => {
    for (const name of [family + '/x', '../' + family, family + '\nextra', 'Otra_1sc0fn5jc2dfc']) {
      expect(() => captureAlias('/local', name)).toThrow();
    }
  });
});

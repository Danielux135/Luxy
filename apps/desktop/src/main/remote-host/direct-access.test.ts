import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { EventEmitter } from 'node:events';
import { get } from 'node:https';
import { Readable } from 'node:stream';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { DirectAccess, readTraceAddress } from './direct-access.js';

vi.mock('node:https', () => ({ get: vi.fn() }));

const origin = 'https://gateway.luxy.test';
let directory: string;
let file: string;
beforeEach(() => {
  directory = mkdtempSync(join(tmpdir(), 'luxy-direct-access-'));
  file = join(directory, 'gateway.txt');
});
afterEach(() => rmSync(directory, { recursive: true, force: true }));

describe('preferencia local del puerto UDP', () => {
  it('sin activar no hace peticiones y tras activar obtiene la dirección vigente en cada intento', async () => {
    const observe = vi.fn().mockResolvedValueOnce('81.2.3.4').mockResolvedValueOnce('81.2.3.5');
    const access = new DirectAccess(file, () => origin + '/', observe);
    expect(await access.address()).toBeNull();
    expect(observe).not.toHaveBeenCalled();
    access.setEnabled(true);
    expect(await access.address()).toBe('81.2.3.4');
    expect(await new DirectAccess(file, () => origin, observe).address()).toBe('81.2.3.5');
    expect(observe.mock.calls).toEqual([[origin], [origin]]);
    expect(readFileSync(file, 'utf8')).toBe(origin);
    access.setEnabled(false);
    expect(new DirectAccess(file, () => origin, observe).enabled).toBe(false);
  });

  it.each(['http://gateway.luxy.test', origin + '/other', origin + '?x=1', 'https://user@gateway.luxy.test'])(
    'únicamente permite el origen HTTPS configurado (%s)', async raw => {
      const observe = vi.fn();
      const access = new DirectAccess(file, () => raw, observe);
      expect(() => access.setEnabled(true)).toThrow();
      expect(await access.address()).toBeNull();
      expect(observe).not.toHaveBeenCalled();
    },
  );

  it.each(['off/on', 'nuevo gateway'])('descarta consultas en curso después de %s', async change => {
    let current = origin;
    let complete!: (address: string) => void;
    const observe = () => new Promise<string>(resolve => { complete = resolve; });
    const access = new DirectAccess(file, () => current, observe);
    access.setEnabled(true);
    const pending = access.address();
    if (change === 'off/on') {
      access.setEnabled(false);
      access.setEnabled(true);
    } else {
      current = 'https://nuevo.luxy.test';
      expect(access.enabled).toBe(false);
    }
    complete('81.2.3.4');
    expect(await pending).toBeNull();
  });

  it('indica al anfitrión que la consulta falló o devolvió una IPv4 de CGNAT', async () => {
    const observe = vi.fn().mockRejectedValueOnce(new Error('fallo de red')).mockResolvedValueOnce('100.64.0.1');
    const access = new DirectAccess(file, () => origin, observe);
    access.setEnabled(true);
    await expect(access.address()).rejects.toThrow('direct_ipv4_address_unavailable');
    await expect(access.address()).rejects.toThrow('direct_ipv4_address_unavailable');
  });

  it.each([200, 302])('consulta únicamente el gateway por IPv4 y comprueba HTTP %i', async statusCode => {
    const response = Object.assign(Readable.from([Buffer.from('ip=81.2.3.4\n')]), { statusCode });
    const request = vi.mocked(get);
    request.mockClear();
    request.mockImplementationOnce(((_url: URL, _options: object, callback: (res: typeof response) => void) => {
      callback(response);
      return new EventEmitter();
    }) as unknown as typeof get);
    const access = new DirectAccess(file, () => origin);
    access.setEnabled(true);
    if (statusCode === 200) expect(await access.address()).toBe('81.2.3.4');
    else await expect(access.address()).rejects.toThrow('direct_ipv4_address_unavailable');
    expect(request).toHaveBeenCalledTimes(1);
    expect(request).toHaveBeenCalledWith(new URL('/cdn-cgi/trace', origin),
      { family: 4, signal: expect.any(AbortSignal), headers: { accept: 'text/plain' } }, expect.any(Function));
  });
});

async function* chunks(parts: string[]) {
  for (const part of parts) yield Buffer.from(part, 'utf8');
}

it('extrae una sola IPv4 pública sin utilizar los demás campos de la respuesta', async () => {
  expect(await readTraceAddress(chunks(['ts=1\r\ni', 'p=81.2.3.4\r\nloc=ES\n']))).toBe('81.2.3.4');
  for (const trace of ['ip=192.168.1.1', 'ip=::1', 'ip=81.2.3.4\nip=81.2.3.5', 'ip=81.2.3.4\n' + 'x'.repeat(4096)]) {
    expect(await readTraceAddress(chunks([trace]))).toBeNull();
  }
});

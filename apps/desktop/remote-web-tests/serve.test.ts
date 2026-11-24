import { afterEach, describe, expect, it, vi } from 'vitest';
import { createViewerServer, gatewayOrigin } from '../remote-web/serve.mjs';

const local = 'http://127.0.0.1:47831';
const named = 'http://localhost:47831';
const gateway = 'https://gateway.test';
const host = new URL(local).host;
const path = '/api/remote/signaling/ticket';
const servers = new Set<ReturnType<typeof createViewerServer>>();
afterEach(() => {
  for (const s of servers) s.close();
  servers.clear();
});

function setup() {
  const remote = vi
    .fn<typeof fetch>()
    .mockImplementation(
      async () => new Response('{}', { headers: { 'Content-Type': 'application/json' } }),
    );
  const server = createViewerServer(gateway, remote);
  servers.add(server);
  async function request(url: string, method = 'GET', headers: Record<string, string> = { host }) {
    const values = new Map<string, string>();
    let status = 0;
    return new Promise<{ status: number; headers: Map<string, string>; body: string }>((done) => {
      const req = {
        url,
        method,
        headers,
        async *[Symbol.asyncIterator]() {
          if (method === 'POST') yield Buffer.from('{}');
        },
      };
      const res = {
        setHeader: (key: string, value: string) => values.set(key.toLowerCase(), value),
        writeHead: (code: number) => {
          status = code;
        },
        end: (data: string) => done({ status, headers: values, body: String(data) }),
      };
      server.emit('request', req, res);
    });
  }
  return { request, remote };
}

describe('arranque local y proxy de Luxy Remote', () => {
  it('fija el destino HTTPS elegido por el operador', () => {
    expect(gatewayOrigin(gateway + '/')).toBe(gateway);
    for (const address of [
      'http://gateway.test',
      'https://gateway.test/subruta',
      'https://user@gateway.test',
      'https://gateway.test/?next=otro',
    ]) {
      expect(() => gatewayOrigin(address)).toThrow();
    }
  });
  it('solo admite el Host loopback y el origen local para cambios', async () => {
    const { request, remote } = setup();
    expect((await request('/config.json', 'GET', { host: 'elsewhere.test' })).status).toBe(403);
    expect((await request(path, 'POST', { host, 'content-type': 'application/json' })).status).toBe(
      403,
    );
    expect(
      (
        await request(path, 'POST', {
          host,
          origin: 'https://otro.test',
          'content-type': 'application/json',
        })
      ).status,
    ).toBe(403);
    expect(
      (await request('/config.json', 'GET', { host, 'sec-fetch-site': 'cross-site' })).status,
    ).toBe(403);
    expect(remote).not.toHaveBeenCalled();
  });
  it.each([local, named])(
    'sirve el visor en %s y acepta su POST del mismo origen',
    async (origin) => {
      const { request, remote } = setup();
      const host = new URL(origin).host;
      const config = await request('/config.json', 'GET', { host });
      expect(config.status).toBe(200);
      expect(JSON.parse(config.body)).toEqual({ gateway });
      expect(config.headers.has('access-control-allow-origin')).toBe(false);
      expect(config.headers.has('location')).toBe(false);
      expect(config.headers.get('cross-origin-resource-policy')).toBe('same-origin');
      expect(
        (
          await request(path, 'POST', {
            host,
            origin,
            'content-type': 'application/json',
          })
        ).status,
      ).toBe(200);
      expect(remote).toHaveBeenCalledOnce();
    },
  );

  it.each([
    [local, named],
    [named, local],
  ])('separa el Host de %s y el Origin %s', async (target, origin) => {
    const { request, remote } = setup();
    const host = new URL(target).host;
    expect(
      (
        await request(path, 'POST', {
          host,
          origin,
          'content-type': 'application/json',
        })
      ).status,
    ).toBe(403);
    expect((await request('/config.json', 'GET', { host, origin })).status).toBe(403);
    expect(remote).not.toHaveBeenCalled();
  });

  it('restringe nombres, puertos y orígenes incluso por la conexión IPv6', async () => {
    const { request, remote } = setup();
    for (const host of [
      'localhost',
      'localhost:47832',
      'localhost.:47831',
      '[::1]:47831',
      '127.0.0.2:47831',
    ]) {
      expect((await request('/config.json', 'GET', { host })).status).toBe(403);
    }
    expect((await request('/config.json', 'GET', { host, origin: '' })).status).toBe(403);
    expect(remote).not.toHaveBeenCalled();
  });

  it('reenvía sólo el POST firmado a la ruta exacta del buzón de acreditación', async () => {
    const { request, remote } = setup();
    const endpoint = '/api/remote/enrollment/mailbox';
    const headers = { host, origin: local, 'content-type': 'application/json', 'x-luxy-signature': 'firma' };
    expect((await request(endpoint, 'GET', { host })).status).toBe(404);
    expect((await request(endpoint + '/otro', 'POST', headers)).status).toBe(404);
    expect((await request(endpoint, 'POST', { ...headers, origin: 'https://otro.test' })).status).toBe(403);
    expect((await request(endpoint, 'POST', headers)).status).toBe(200);
    expect(remote).toHaveBeenCalledOnce();
    expect(remote).toHaveBeenCalledWith(gateway + endpoint, expect.objectContaining({
      method: 'POST', headers: { 'content-type': 'application/json', 'x-luxy-signature': 'firma' },
    }));
  });

  it('permite el aviso firmado sólo por POST a la ruta exacta de peticiones administrativas', async () => {
    const { request, remote } = setup();
    const endpoint = '/api/remote/admin/requests';
    const headers = { host, origin: local, 'content-type': 'application/json', 'x-luxy-signature': 'firma' };
    expect((await request(endpoint, 'GET', { host })).status).toBe(404);
    expect((await request(endpoint + '/execute', 'POST', headers)).status).toBe(404);
    expect((await request(endpoint, 'POST', { ...headers, origin: 'https://otro.test' })).status).toBe(403);
    expect((await request(endpoint, 'POST', headers)).status).toBe(200);
    expect(remote).toHaveBeenCalledOnce();
    expect(remote).toHaveBeenCalledWith(gateway + endpoint, expect.objectContaining({ method: 'POST' }));
  });

  it('la lista de API restringe rutas y métodos y exige JSON', async () => {
    const { request, remote } = setup();
    expect(
      (
        await request('/api/remote/devices', 'POST', {
          host,
          origin: local,
          'content-type': 'application/json',
        })
      ).status,
    ).toBe(404);
    expect((await request(path, 'GET', { host })).status).toBe(404);
    expect(
      (await request(path, 'POST', { host, origin: local, 'content-type': 'text/plain' })).status,
    ).toBe(415);
    expect((await request('/serve.mjs')).status).toBe(404);
    expect(remote).not.toHaveBeenCalled();
  });
  it('limita la política de conexión al gateway y evita caché o enmarcado', async () => {
    const { request } = setup();
    const response = await request('/config.json');
    expect(response.status).toBe(200);
    expect(JSON.parse(response.body)).toEqual({ gateway });
    expect(response.headers.get('cache-control')).toBe('no-store');
    expect(response.headers.get('content-security-policy')).toContain(
      "connect-src 'self' wss://gateway.test;",
    );
    expect(response.headers.get('content-security-policy')).toContain("frame-ancestors 'none'");
  });
  it('envía solo el cuerpo y cabeceras previstos con redirecciones desactivadas', async () => {
    const { request, remote } = setup();
    const result = await request(path, 'POST', {
      host,
      origin: local,
      'content-type': 'application/json',
      'x-luxy-device': 'controller',
      cookie: 'local=value',
    });
    expect(result.status).toBe(200);
    expect(remote).toHaveBeenCalledOnce();
    const [target, options] = remote.mock.calls[0] ?? [];
    expect(target).toBe(gateway + path);
    expect(options?.redirect).toBe('error');
    expect(options?.headers).toEqual({
      'content-type': 'application/json',
      'x-luxy-device': 'controller',
    });
  });
});

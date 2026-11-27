import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { Server, request as httpRequest } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createViewerServer, gatewayOrigin, startViewerServers, stopViewerServers } from '../remote-web/serve.mjs';

const local = 'http://127.0.0.1:47831';
const named = 'http://localhost:47831';
const gateway = 'https://gateway.test';
const bound = { 'x-luxy-viewer-gateway': gateway };
const host = new URL(local).host;
const path = '/api/remote/signaling/ticket';
const servers = new Set<ReturnType<typeof createViewerServer>>();
afterEach(() => {
  for (const s of servers) s.close();
  servers.clear();
});

function setup(observe?: (origin: string) => Promise<string | null>) {
  const remote = vi
    .fn<typeof fetch>()
    .mockImplementation(
      async () => new Response('{}', { headers: { 'Content-Type': 'application/json' } }),
    );
  const server = createViewerServer(gateway, remote, undefined, observe);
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

async function openHttp(server: Server, port: number) {
  await new Promise<void>((ready, reject) => {
    server.once('error', reject);
    server.listen(port, '127.0.0.1', ready);
  });
  const address = server.address();
  if (!address || typeof address === 'string') throw new Error('Falta el puerto de prueba.');
  return address.port;
}

function localHttp(port: number, path: string, method = 'GET', binding?: string) {
  return new Promise<{ status: number; body: string; stale?: string }>((done, reject) => {
    const req = httpRequest({
      hostname: '127.0.0.1', port, path, method, agent: false,
      headers: {
        host, origin: local,
        ...(method === 'POST' ? { 'content-type': 'application/json' } : {}),
        ...(binding === undefined ? {} : { 'x-luxy-viewer-gateway': binding }),
      },
    }, res => {
      let body = '';
      res.setEncoding('utf8');
      res.on('data', chunk => { body += chunk; });
      res.on('error', reject);
      res.on('end', () => done({ status: res.statusCode!, body, stale: String(res.headers['x-luxy-viewer-stale'] ?? '') }));
    });
    req.on('error', reject);
    req.end(method === 'POST' ? '{}' : undefined);
  });
}

describe('arranque local y proxy de Luxy Remote', () => {
  it('consulta sólo la salida del gateway asociado desde su propio visor', async () => {
    const observe = vi.fn(async () => '82.12.34.56' as string | null);
    const { request, remote } = setup(observe);
    const url = '/direct-ipv4.json';
    expect((await request(url, 'GET', { host })).status).toBe(409);
    expect((await request(url, 'GET', { host, ...bound, origin: 'https://other.test' })).status).toBe(403);
    expect((await request(url + '?gateway=https://other.test', 'GET', { host, ...bound })).status).toBe(404);
    expect(observe).not.toHaveBeenCalled();
    const reply = await request(url, 'GET', { host, ...bound });
    expect(reply.headers.get('cache-control')).toBe('no-store');
    expect(JSON.parse(reply.body)).toEqual({ address: '82.12.34.56' });
    expect(observe.mock.calls).toEqual([[gateway]]);
    observe.mockResolvedValue(null);
    expect(JSON.parse((await request(url, 'GET', { host, ...bound })).body)).toEqual({ address: null });
    expect(remote).not.toHaveBeenCalled();
  });
  it('una pestaña de A nunca reenvía a B tras reiniciar el servidor en el mismo puerto', async () => {
    const root = await mkdtemp(join(tmpdir(), 'luxy-visor-'));
    const remote = vi.fn<typeof fetch>().mockImplementation(async () => Response.json({ ok: true }));
    const nextGateway = 'https://otro.test';
    let server = createViewerServer(gateway, remote, root);
    try {
      await writeFile(join(root, 'index.html'), '<!doctype html><head></head><body>Visor empaquetado</body>');
      const port = await openHttp(server, 0);
      const page = await localHttp(port, '/');
      expect(page.status).toBe(200);
      expect(page.body).toContain('Visor empaquetado');
      const bindingOf = (html: string) => /<meta name="luxy-viewer-gateway" content="([^"]+)">/.exec(html)?.[1];
      const tabA = bindingOf(page.body);
      expect(tabA).toBe(gateway);
      await stopViewerServers([server]);
      server = createViewerServer(nextGateway, remote, root);
      await openHttp(server, port);
      for (const [url, method] of [['/config.json', 'GET'], ['/api/remote/pair/12345678/state', 'GET'], [path, 'POST']] as const) {
        expect(await localHttp(port, url, method, tabA)).toMatchObject({ status: 409, stale: '1' });
      }
      expect((await localHttp(port, path, 'POST')).status).toBe(409);
      expect(remote).not.toHaveBeenCalled();
      const tabB = bindingOf((await localHttp(port, '/')).body);
      expect(tabB).toBe(nextGateway);
      expect((await localHttp(port, path, 'POST', tabB)).status).toBe(200);
      expect(remote).toHaveBeenCalledTimes(1);
      expect(remote).toHaveBeenCalledWith(nextGateway + path, expect.objectContaining({
        headers: { 'content-type': 'application/json' },
      }));
    } finally {
      if (server.listening) await stopViewerServers([server]);
      await rm(root, { recursive: true, force: true });
    }
  });

  it.each(['EADDRINUSE', 'EAFNOSUPPORT'])('gestiona %s en IPv6 sin dejar una apertura parcial', async code => {
    const listeners: Server[] = [];
    const addresses: unknown[] = [];
    const listen = Server.prototype.listen;
    const spy = vi.spyOn(Server.prototype, 'listen').mockImplementation(function (this: Server, ...args: unknown[]) {
      const options = args[0] as { host: string; port: number; ipv6Only: boolean };
      addresses.push(options);
      if (options.host === '127.0.0.1') {
        listeners.push(this);
        return listen.call(this, { host: options.host, port: 0 }, args[1] as () => void);
      }
      queueMicrotask(() => this.emit('error', Object.assign(new Error(code), { code })));
      return this;
    });
    try {
      const result = startViewerServers(gateway);
      if (code === 'EADDRINUSE') {
        await expect(result).rejects.toMatchObject({ code });
        expect(listeners[0]?.listening).toBe(false);
      } else {
        expect(await result).toEqual(listeners);
        expect(listeners[0]?.listening).toBe(true);
      }
      expect(addresses).toEqual([
        { host: '127.0.0.1', port: 47831, ipv6Only: false },
        { host: '::1', port: 47831, ipv6Only: true },
      ]);
    } finally {
      spy.mockRestore();
      await stopViewerServers(listeners.filter(s => s.listening));
    }
  });

  it('fija el destino HTTPS elegido por el operador', () => {
    expect(gatewayOrigin(gateway + '/')).toBe(gateway);
    for (const address of [
      'http://gateway.test',
      'https://gateway.test/subruta',
      'https://user@gateway.test',
      'https://gateway.test/?next=otro',
      'https://*.test',
      'https://gateway.test;otro',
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
            ...bound,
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
    const headers = { ...bound, host, origin: local, 'content-type': 'application/json', 'x-luxy-signature': 'firma' };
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
    const headers = { ...bound, host, origin: local, 'content-type': 'application/json', 'x-luxy-signature': 'firma' };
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
      (await request(path, 'POST', { ...bound, host, origin: local, 'content-type': 'text/plain' })).status,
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
      ...bound,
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

import { createServer } from 'node:http';
import { Buffer } from 'node:buffer';
import process from 'node:process';
import console from 'node:console';
import { URL } from 'node:url';
/* global fetch, AbortSignal */
import { readFile } from 'node:fs/promises';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { dirname, resolve } from 'node:path';
import { observeAddress } from './observe-address.mjs';

const loopback = '127.0.0.1';
const port = 47831;
const localHosts = new Set([loopback + ':' + port, 'localhost:' + port]);
const root = dirname(fileURLToPath(import.meta.url));
const apiRoutes = {
  GET: [/^\/api\/remote\/pair\/\d{8}\/state$/],
  POST: [/^\/api\/remote\/pair\/(claim|confirm)$/, /^\/api\/remote\/signaling\/ticket$/, /^\/api\/remote\/enrollment\/mailbox$/, /^\/api\/remote\/admin\/requests$/],
};

export function gatewayOrigin(value) {
  const url = new URL(value);
  if (
    url.protocol !== 'https:' ||
    !/^(?:[\w.-]+|\[[\da-f:]+\])$/i.test(url.hostname) ||
    url.username ||
    url.password ||
    url.search ||
    url.hash ||
    url.pathname !== '/'
  ) {
    throw new Error('Indica solo el origen HTTPS del gateway de Luxy.');
  }
  return url.origin;
}

async function limitedBytes(stream, limit) {
  const chunks = [];
  let size = 0;
  for await (const chunk of stream) {
    size += chunk.length;
    if (size > limit) throw new Error('Mensaje demasiado grande.');
    chunks.push(chunk);
  }
  return Buffer.concat(chunks);
}

export function createViewerServer(gateway, fetchRemote = fetch, assetsRoot = root, observe = observeAddress) {
  const origin = gatewayOrigin(gateway);
  const server = createServer(async (req, res) => {
    res.setHeader(
      'Content-Security-Policy',
      "default-src 'none'; script-src 'self'; style-src 'self'; media-src 'self' blob:; connect-src 'self' " +
        origin.replace('https:', 'wss:') +
        "; frame-ancestors 'none'; base-uri 'none'; form-action 'none'",
    );
    res.setHeader('Referrer-Policy', 'no-referrer');
    res.setHeader('Cross-Origin-Resource-Policy', 'same-origin');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Cache-Control', 'no-store');
    const reply = (status, mime, data) => {
      res.writeHead(status, { 'Content-Type': mime });
      res.end(data);
    };
    const method = req.method || '';
    const path = req.url || '';
    const host = req.headers.host;
    const requestOrigin = req.headers.origin;
    const expectedOrigin = 'http://' + host;
    if (
      !localHosts.has(host) ||
      (requestOrigin !== undefined && requestOrigin !== expectedOrigin) ||
      req.headers['sec-fetch-site'] === 'cross-site' ||
      (method === 'POST' && requestOrigin !== expectedOrigin)
    ) {
      reply(403, 'text/plain', 'Origen no autorizado.');
      return;
    }
    try {
      const config = path === '/config.json' && method === 'GET';
      const directAddress = path === '/direct-ipv4.json' && method === 'GET';
      const proxy = apiRoutes[method]?.some((rule) => rule.test(path));
      const pageGateway = req.headers['x-luxy-viewer-gateway'];
      if ((directAddress || proxy || (config && pageGateway !== undefined)) && pageGateway !== origin) {
        res.setHeader('X-Luxy-Viewer-Stale', '1');
        reply(409, 'text/plain', 'Vuelve a abrir el visor desde Luxy.');
        return;
      }
      if (config) {
        reply(200, 'application/json', JSON.stringify({ gateway: origin }));
        return;
      }
      if (directAddress) {
        const address = await observe(origin);
        reply(200, 'application/json', JSON.stringify({ address }));
        return;
      }
      if (proxy) {
        if (method === 'POST' && req.headers['content-type'] !== 'application/json') {
          reply(415, 'text/plain', 'Se requiere JSON.');
          return;
        }
        const headers = {};
        for (const key of [
          'content-type',
          'x-luxy-device',
          'x-luxy-timestamp',
          'x-luxy-nonce',
          'x-luxy-signature',
        ]) {
          if (typeof req.headers[key] === 'string') headers[key] = req.headers[key];
        }
        const upstream = await fetchRemote(origin + path, {
          method,
          headers,
          redirect: 'error',
          signal: AbortSignal.timeout(15000),
          ...(method === 'POST' ? { body: await limitedBytes(req, 128 * 1024) } : {}),
        });
        if (!upstream.headers.get('content-type')?.toLowerCase().startsWith('application/json'))
          throw new Error();
        const body = upstream.body ? await limitedBytes(upstream.body, 512 * 1024) : '';
        reply(upstream.status, 'application/json', body);
        return;
      }
      if (method !== 'GET' || (path !== '/' && !/^\/assets\/[\w.-]+\.(js|css)$/.test(path))) {
        reply(404, 'text/plain', 'Ruta desconocida.');
        return;
      }
      const name = path === '/' ? 'index.html' : path.slice(1);
      const mime = name.endsWith('.js')
        ? 'application/javascript'
        : name.endsWith('.css')
          ? 'text/css'
          : 'text/html';
      const asset = await readFile(resolve(assetsRoot, name));
      // El documento fija su gateway antes de cualquier petición de JavaScript.
      const content = path === '/'
        ? asset.toString('utf8').replace('<head>', '<head><meta name="luxy-viewer-gateway" content="' + origin + '">')
        : asset;
      reply(200, mime + '; charset=utf-8', content);
    } catch {
      reply(502, 'text/plain', 'No se pudo obtener la respuesta solicitada.');
    }
  });
  server.requestTimeout = 20000;
  return server;
}

async function listenOnLoopback(gateway, address, assetsRoot) {
  const server = createViewerServer(gateway, undefined, assetsRoot);
  return new Promise((ready, reject) => {
    server.once('error', reject);
    server.listen({ port, host: address, ipv6Only: address === '::1' }, () => {
      server.off('error', reject);
      ready(server);
    });
  });
}

export async function stopViewerServers(servers) {
  await Promise.all(servers.map(server => new Promise((done, reject) => {
    server.close(error => error ? reject(error) : done());
    server.closeAllConnections();
  })));
}

export async function startViewerServers(gateway, assetsRoot = root) {
  const ipv4 = await listenOnLoopback(gateway, loopback, assetsRoot);
  try {
    return [ipv4, await listenOnLoopback(gateway, '::1', assetsRoot)];
  } catch (error) {
    if (['EAFNOSUPPORT', 'EADDRNOTAVAIL', 'EPROTONOSUPPORT'].includes(error.code)) return [ipv4];
    // Si otro proceso ocupa ::1, no anunciar localhost ni dejar una apertura parcial.
    await stopViewerServers([ipv4]);
    throw error;
  }
}

async function runCli() {
  try {
    await startViewerServers(process.argv[2]);
    console.log('Visor de Luxy en http://localhost:' + port + ' y http://' + loopback + ':' + port);
  } catch (error) {
    console.error(
      error.code === 'EADDRINUSE'
        ? 'El puerto del visor ya está en uso en este equipo.'
        : 'Comprueba el puerto local y el argumento HTTPS: node serve.mjs https://gateway-de-luxy',
    );
    process.exitCode = 1;
  }
}

if (!process.versions.electron && process.argv[1] && pathToFileURL(resolve(process.argv[1])).href === import.meta.url) {
  void runCli();
}

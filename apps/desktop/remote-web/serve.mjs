import { createServer } from 'node:http';
import { Buffer } from 'node:buffer';
import process from 'node:process';
import console from 'node:console';
import { URL } from 'node:url';
/* global fetch, AbortSignal */
import { readFile } from 'node:fs/promises';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { resolve } from 'node:path';

const loopback = '127.0.0.1';
const port = 47831;
const localOrigin = 'http://' + loopback + ':' + port;
const root = fileURLToPath(new URL('.', import.meta.url));
const apiRoutes = {
  GET: [/^\/api\/remote\/pair\/\d{8}\/state$/],
  POST: [/^\/api\/remote\/pair\/(claim|confirm)$/, /^\/api\/remote\/signaling\/ticket$/],
};

export function gatewayOrigin(value) {
  const url = new URL(value);
  if (
    url.protocol !== 'https:' ||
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

export function createViewerServer(gateway, fetchRemote = fetch) {
  const origin = gatewayOrigin(gateway);
  const server = createServer(async (req, res) => {
    res.setHeader(
      'Content-Security-Policy',
      "default-src 'none'; script-src 'self'; style-src 'self'; media-src 'self' blob:; connect-src 'self' " +
        origin.replace('https:', 'wss:') +
        "; frame-ancestors 'none'; base-uri 'none'; form-action 'none'",
    );
    res.setHeader('Referrer-Policy', 'no-referrer');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Cache-Control', 'no-store');
    const reply = (status, mime, data) => {
      res.writeHead(status, { 'Content-Type': mime });
      res.end(data);
    };
    const method = req.method || '';
    const path = req.url || '';
    if (
      req.headers.host !== loopback + ':' + port ||
      (req.headers.origin && req.headers.origin !== localOrigin) ||
      req.headers['sec-fetch-site'] === 'cross-site' ||
      (method === 'POST' && req.headers.origin !== localOrigin)
    ) {
      reply(403, 'text/plain', 'Origen no autorizado.');
      return;
    }
    try {
      if (path === '/config.json' && method === 'GET') {
        reply(200, 'application/json', JSON.stringify({ gateway: origin }));
        return;
      }
      if (apiRoutes[method]?.some((rule) => rule.test(path))) {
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
      const asset = await readFile(resolve(root, name));
      reply(200, mime + '; charset=utf-8', asset);
    } catch {
      reply(502, 'text/plain', 'No se pudo obtener la respuesta solicitada.');
    }
  });
  server.requestTimeout = 20000;
  return server;
}

if (process.argv[1] && pathToFileURL(resolve(process.argv[1])).href === import.meta.url) {
  try {
    const server = createViewerServer(process.argv[2]);
    server.once('error', () => {
      console.error('No se pudo abrir el puerto local del visor.');
      process.exitCode = 1;
    });
    server.listen(port, loopback, () => console.log('Visor de Luxy: ' + localOrigin));
  } catch {
    console.error('Uso: node serve.mjs https://gateway-de-luxy');
    process.exitCode = 1;
  }
}

import { createServer } from 'node:http';
import { randomBytes, randomUUID, createHash } from 'node:crypto';
import { Buffer } from 'node:buffer';
import process from 'node:process';
import console from 'node:console';
import { readFile } from 'node:fs/promises';
import { URL, pathToFileURL } from 'node:url';
import { resolve } from 'node:path';
import { z } from 'zod';
import { WebAuthnDiagnostic } from '../dist/webauthn-diagnostic.js';

const base64 = (max) =>
  z
    .string()
    .min(1)
    .max(max)
    .regex(/^[A-Za-z0-9_-]+$/);
const registrationSchema = z
  .object({
    credentialId: base64(1364),
    spki: base64(256),
    algorithm: z.literal(-7),
    clientDataJSON: base64(8192),
    authenticatorData: base64(8192),
  })
  .strict();
const assertionSchema = z.object({ id: z.string().uuid(), assertion: z.unknown() }).strict();
const registrationClient = z.object({
  type: z.literal('webauthn.create'),
  challenge: base64(64),
  origin: z.string().max(512),
  crossOrigin: z.literal(false).optional(),
  topOrigin: z.never().optional(),
});
const leaf = new Map([
  ['/', 'index.html'],
  ['/diagnostic.js', 'diagnostic.js'],
]);

function bytes(value) {
  const decoded = Buffer.from(value, 'base64url');
  if (decoded.toString('base64url') !== value) throw new Error('Dato inválido.');
  return decoded;
}
async function parseBody(request) {
  const chunks = [];
  let size = 0;
  for await (const chunk of request) {
    size += chunk.length;
    if (size > 24 * 1024) throw new Error('Petición demasiado grande.');
    chunks.push(chunk);
  }
  return JSON.parse(Buffer.concat(chunks).toString('utf8'));
}

/** Sólo ancla una credencial declarada por el navegador local para una prueba de firma. */
export function createDiagnostic(origin) {
  const factor = new WebAuthnDiagnostic(origin);
  const host = new URL(origin).host;
  const scope = {
    host: randomUUID(),
    controller: randomUUID(),
    session: randomUUID(),
    action: 'diagnosticar-autenticador',
  };
  let pin = null;
  let registration = null;
  return async (req, res) => {
    const reply = (status, value, mime = 'application/json; charset=utf-8') => {
      res.writeHead(status, {
        'Content-Type': mime,
        'Cache-Control': 'no-store',
        'X-Content-Type-Options': 'nosniff',
        'Referrer-Policy': 'no-referrer',
        'Cross-Origin-Resource-Policy': 'same-origin',
        'Content-Security-Policy':
          "default-src 'none'; script-src 'self'; connect-src 'self'; frame-ancestors 'none'; base-uri 'none'; form-action 'none'",
      });
      res.end(mime.startsWith('application/json') ? JSON.stringify(value) : value);
    };
    if (
      req.headers.host !== host ||
      req.headers['sec-fetch-site'] === 'cross-site' ||
      (req.headers.origin !== undefined && req.headers.origin !== origin) ||
      (req.method === 'POST' && req.headers.origin !== origin)
    ) {
      reply(403, { ok: false });
      return;
    }
    try {
      const name = leaf.get(req.url);
      if (req.method === 'GET' && name) {
        reply(
          200,
          await readFile(new URL(name, import.meta.url)),
          name.endsWith('.js') ? 'text/javascript; charset=utf-8' : 'text/html; charset=utf-8',
        );
        return;
      }
      if (req.method !== 'POST') {
        reply(404, { ok: false });
        return;
      }
      if (req.headers['content-type'] !== 'application/json') {
        reply(415, { ok: false });
        return;
      }
      const body = await parseBody(req);
      switch (req.url) {
        case '/start': {
          factor.cancel();
          pin = null;
          registration = {
            challenge: randomBytes(32).toString('base64url'),
            expires: Date.now() + 60000,
          };
          reply(200, {
            challenge: registration.challenge,
            user: randomBytes(16).toString('base64url'),
          });
          return;
        }
        case '/register': {
          const expected = registration;
          registration = null;
          const data = registrationSchema.parse(body);
          if (!expected || Date.now() >= expected.expires) {
            reply(409, { ok: false });
            return;
          }
          const client = registrationClient.parse(
            JSON.parse(bytes(data.clientDataJSON).toString('utf8')),
          );
          const auth = bytes(data.authenticatorData);
          const id = bytes(data.credentialId);
          // Formato de alta básico, sin extensiones solicitadas: RP, UP, UV, AT y rawId.
          if (
            client.challenge !== expected.challenge ||
            client.origin !== origin ||
            auth.length < 56 + id.length ||
            !auth.subarray(0, 32).equals(createHash('sha256').update('localhost').digest()) ||
            (auth[32] & 0x45) !== 0x45 ||
            auth.readUInt16BE(53) !== id.length ||
            !auth.subarray(55, 55 + id.length).equals(id)
          ) {
            reply(400, { ok: false });
            return;
          }
          // getPublicKey() expone SPKI desde el navegador. No se verifica una cadena de atestación.
          pin = { credentialId: data.credentialId, spki: data.spki };
          reply(200, { ok: true });
          return;
        }
        case '/challenge':
          if (!pin) {
            reply(409, { ok: false });
            return;
          }
          reply(200, { ...factor.issue(scope, pin), credentialId: pin.credentialId });
          return;
        case '/verify': {
          const attempt = assertionSchema.parse(body);
          const ok = await factor.check(attempt.id, scope, attempt.assertion);
          reply(ok ? 200 : 400, { ok });
          return;
        }
        case '/clear':
          factor.cancel();
          pin = null;
          registration = null;
          reply(200, { ok: true });
          return;
        default:
          reply(404, { ok: false });
      }
    } catch {
      reply(400, { ok: false });
    }
  };
}

async function listen(server, address, port) {
  return new Promise((yes, no) => {
    server.once('error', no);
    server.listen({ host: address, port, ipv6Only: address === '::1' }, () => {
      server.off('error', no);
      yes();
    });
  });
}
export async function startLocalDiagnostic() {
  // Las dos direcciones reciben la misma aplicación y exigen el mismo Host con puerto.
  let handler;
  const make = () =>
    createServer((req, res) => {
      if (!handler) {
        res.writeHead(503);
        res.end();
        return;
      }
      void handler(req, res);
    });
  const ipv4 = make();
  const ipv6 = make();
  await listen(ipv4, '127.0.0.1', 0);
  const port = ipv4.address().port;
  try {
    await listen(ipv6, '::1', port);
  } catch (error) {
    if (!['EADDRNOTAVAIL', 'EAFNOSUPPORT', 'EPROTONOSUPPORT'].includes(error.code)) {
      ipv4.close();
      ipv4.closeAllConnections();
      throw error;
    }
  }
  const origin = 'http://localhost:' + port;
  handler = createDiagnostic(origin);
  return {
    origin,
    close: () => {
      for (const server of [ipv4, ipv6])
        if (server.listening) {
          server.close();
          server.closeAllConnections();
        }
    },
  };
}
if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  try {
    const local = await startLocalDiagnostic();
    console.log('Diagnóstico local del autenticador: ' + local.origin);
    console.log('Ctrl+C cierra el diagnóstico y descarta los datos de esta ejecución.');
  } catch {
    console.error('No se pudo abrir el diagnóstico en loopback.');
    process.exitCode = 1;
  }
}

// LA-079. Comprueba la identidad del servicio y que la ruta de tickets está desplegada.
import process from 'node:process';
import console from 'node:console';
import { URL } from 'node:url';
/* global fetch, AbortSignal */

async function checkGateway(raw) {
  const origin = new URL(raw);
  const local = ['localhost', '127.0.0.1', '[::1]'].includes(origin.hostname);
  if ((origin.protocol !== 'https:' && !(local && origin.protocol === 'http:')) ||
      origin.username || origin.password || origin.search || origin.hash || origin.pathname !== '/') {
    throw new Error('Indica el origen HTTPS del gateway.');
  }
  const request = (path, init = {}) => fetch(new URL(path, origin), {
    ...init, redirect: 'error', signal: AbortSignal.timeout(15_000),
  });
  const health = await request('/health');
  const state = await health.json();
  if (health.status !== 200 || state?.service !== 'luxy-gateway' ||
      state.status !== 'ok' || state.configured !== true) {
    throw new Error('El gateway no ha confirmado la salud y la configuración de Luxy.');
  }
  const ticket = await request('/api/remote/signaling/ticket', {
    method: 'POST', headers: { 'content-type': 'application/json' }, body: '{}',
  });
  const result = await ticket.json();
  if (ticket.status !== 400 || result?.error?.code !== 'malformed') {
    throw new Error('La ruta de Remote debe devolver HTTP 400 y el código malformed.');
  }
  console.log('Salud: 200. Configurado: sí. Ticket sin firma: 400 (malformed).');
}
try {
  await checkGateway(process.argv[2]);
} catch (error) {
  console.error('Comprobación fallida.', error instanceof Error ? error.message : '');
  process.exitCode = 1;
}

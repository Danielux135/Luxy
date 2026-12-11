import { readFileSync } from 'node:fs';
import { afterEach, expect, it, vi } from 'vitest';
import { generateIdentity, signLocalCutReceipt, toBase64Url } from '@luxy/remote-crypto';
import { attachFullscreenControls, attachQualityForm } from './viewer-form-fixture.js';
import {
  signalingMessage,
  type SignalingListener,
  type SignalingMessage,
} from '@luxy/remote-protocol';

const host = generateIdentity();
const pair = {
  hostId: crypto.randomUUID(),
  deviceId: crypto.randomUUID(),
  hostKey: toBase64Url(host.publicKey),
  name: 'Casa',
};
const wire = vi.hoisted(() => ({
  request: vi.fn<(message: SignalingMessage) => Promise<void>>(),
  listener: null as SignalingListener | null,
}));

vi.mock('./store.js', async (original) => ({
  ...(await original<Record<string, unknown>>()),
  viewerIdentity: async () => ({ publicKey: 'local' }),
  loadPairing: async () => pair,
}));
vi.mock('@luxy/remote-protocol', async (original) => ({
  ...(await original<Record<string, unknown>>()),
  GatewaySignalingTransport: class {
    sendRequest = wire.request;
    async open() {
      return {
        close: async () => {},
        subscribe: (listener: SignalingListener) => {
          wire.listener = listener;
        },
      };
    }
  },
}));

afterEach(() => vi.unstubAllGlobals());

it('el visor abierto desde main conserva la sesión tras terminar y verifica el comprobante pegado', async () => {
  const html = readFileSync(new URL('./index.html', import.meta.url), 'utf8');
  const node = () => ({
    value: '',
    hidden: true,
    textContent: '',
    onclick: () => {},
    addEventListener: () => {},
    querySelector: () => ({ disabled: false }),
  });
  const nodes = new Map(
    [...html.matchAll(/ id="([^"]+)"/g)].map((match) => [match[1]!, node()] as const),
  );
  const get = (id: string) => nodes.get(id)!;
  attachQualityForm(get);
  attachFullscreenControls(get);
  vi.stubGlobal('document', {
    getElementById: (id: string) => nodes.get(id),
    querySelector: () => ({ content: 'https://gateway.test' }),
    addEventListener: () => {},
  });
  vi.stubGlobal('window', { addEventListener: () => {} });
  const fetch = vi.fn(async () => Response.json({ gateway: 'https://gateway.test' }));
  vi.stubGlobal('fetch', fetch);
  await import('./main.js');
  await vi.waitFor(() => expect(get('status').textContent).toContain('Equipo emparejado'));
  get('connect').onclick();
  await vi.waitFor(() => expect(wire.request).toHaveBeenCalledOnce());
  const sessionId = wire.request.mock.calls[0]![0].sessionId;
  wire.listener!(
    signalingMessage('session.end', sessionId, pair.hostId, { cause: 'user_ended_local' }),
  );
  await vi.waitFor(() => expect(get('status').textContent).toContain('El host ha terminado'));
  expect(get('connection-diagnostic').hidden).toBe(false);
  expect(get('connection-report').textContent).toContain('El host cerró la sesión');
  const fields = {
    hostId: pair.hostId,
    peerId: pair.deviceId,
    at: 1700000000000,
    input: 'pending',
    capture: 'closed',
  } as const;
  const paste = (sid: string) => {
    get('cut-receipt').value = JSON.stringify(
      signLocalCutReceipt({ ...fields, sessionId: sid }, host.privateKey),
    );
    get('check-cut-receipt').onclick();
    return get('receipt-result').textContent;
  };
  expect(paste(crypto.randomUUID())).toContain('No se ha podido verificar');
  expect(paste(sessionId)).toContain('Corte local verificado para la última sesión');
  expect(get('receipt-result').textContent).toContain('pendiente de liberar');
  expect(fetch.mock.calls).toHaveLength(1);
  expect(fetch).toHaveBeenCalledWith('/config.json', expect.anything());
});

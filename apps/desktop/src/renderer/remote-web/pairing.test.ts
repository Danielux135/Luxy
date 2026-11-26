import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  buildQrPayload,
  fromBase64Url,
  generateIdentity,
  pairConfirmParts,
  toBase64Url,
  verify,
} from '@luxy/remote-crypto';
import { api, claimInvitation, finishPairing, loadViewerGateway, signedPost } from './gateway.js';
import type { ViewerIdentity } from './store.js';

const host = generateIdentity();
const gateway = 'https://gateway.test';
const hostId = crypto.randomUUID();
const deviceId = crypto.randomUUID();
const code = '57683421';
const hostKey = toBase64Url(host.publicKey);
const claimed = {
  state: 'claimed',
  hostPublicKey: hostKey,
  hostDeviceId: hostId,
  hostName: 'Casa',
};
const confirmed = { state: 'confirmed', deviceId, hostDeviceId: hostId, hostPublicKey: hostKey };
const qr = buildQrPayload({
  gatewayUrl: gateway,
  code,
  desktopPublicKey: host.publicKey,
  desktopName: 'Casa',
});
const json = (value: unknown) => new Response(JSON.stringify(value));
let identity: ViewerIdentity;

beforeAll(async () => {
  const key = await crypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, false, [
    'sign',
    'verify',
  ]);
  identity = {
    privateKey: key.privateKey,
    publicKey: toBase64Url(new Uint8Array(await crypto.subtle.exportKey('raw', key.publicKey))),
  };
});
beforeEach(() => {
  vi.stubGlobal('document', { querySelector: () => ({ content: gateway }) });
});
afterEach(() => {
  vi.unstubAllGlobals();
});

describe('emparejamiento del navegador', () => {
  it('el documento fija el destino en configuración, consulta y POST incluso ante una cabecera distinta', async () => {
    const remote = vi.fn<typeof fetch>().mockImplementation(async () => json({ gateway }));
    vi.stubGlobal('fetch', remote);
    expect(await loadViewerGateway()).toBe(gateway);
    await api('/api/remote/pair/12345678/state');
    await api('/api/remote/pair/claim', {}, { 'x-luxy-viewer-gateway': 'https://otro.test' });
    expect(remote).toHaveBeenCalledTimes(3);
    for (const [, options] of remote.mock.calls) {
      expect(new Headers(options?.headers).get('x-luxy-viewer-gateway')).toBe(gateway);
    }
    remote.mockResolvedValueOnce(json({ gateway: 'https://otro.test' }));
    await expect(loadViewerGateway()).rejects.toThrow();
  });

  it('falla antes del envío sin gateway en la página y distingue un cambio local de un conflicto de API', async () => {
    const remote = vi.fn<typeof fetch>();
    vi.stubGlobal('fetch', remote);
    remote.mockResolvedValueOnce(new Response(null, { status: 409, headers: { 'x-luxy-viewer-stale': '1' } }));
    await expect(loadViewerGateway()).rejects.toThrow('vuelve a abrir');
    remote.mockResolvedValueOnce(new Response(null, { status: 409 }));
    await expect(api('/api/remote/pair/claim', {})).rejects.toThrow('HTTP 409');
    vi.stubGlobal('document', { querySelector: () => null });
    await expect(api('/api/remote/pair/claim', {})).rejects.toThrow('vuelve a abrir');
    expect(remote).toHaveBeenCalledTimes(2);
  });

  it('firma el claim de tipo web y la confirmación con la identidad no extraíble', async () => {
    const fetcher = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(json(claimed))
      .mockResolvedValueOnce(json(confirmed));
    vi.stubGlobal('fetch', fetcher);
    const pending = await claimInvitation(code, 'Portátil', gateway, identity);
    const pair = await finishPairing(pending, identity, true);
    const request = (index: number) => JSON.parse(String(fetcher.mock.calls[index]?.[1]?.body));
    expect(request(0).kind).toBe('web');
    expect(
      verify(
        fromBase64Url(identity.publicKey),
        'luxy.pair.claim.v1',
        [code, identity.publicKey],
        fromBase64Url(request(0).signature),
      ),
    ).toBe(true);
    expect(
      verify(
        fromBase64Url(identity.publicKey),
        'luxy.pair.confirm.v1',
        pairConfirmParts(code, hostKey, identity.publicKey, true),
        fromBase64Url(request(1).signature),
      ),
    ).toBe(true);
    expect(identity.privateKey.extractable).toBe(false);
    expect(pair).toEqual({ deviceId, hostId, hostKey, name: 'Casa' });
  });

  it('no empareja tras una sustitución de la clave del QR o del identificador del host', async () => {
    const fetcher = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(
        json({ ...claimed, hostPublicKey: toBase64Url(generateIdentity().publicKey) }),
      )
      .mockResolvedValueOnce(json(claimed))
      .mockResolvedValueOnce(json({ ...confirmed, hostDeviceId: crypto.randomUUID() }));
    vi.stubGlobal('fetch', fetcher);
    await expect(claimInvitation(qr, 'Portátil', gateway, identity)).rejects.toThrow();
    const pending = await claimInvitation(qr, 'Portátil', gateway, identity);
    await expect(finishPairing(pending, identity, true)).rejects.toThrow();
  });

  it('verifica la clave local al resolver una confirmación que llegó después', async () => {
    const fetcher = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(json(claimed))
      .mockResolvedValueOnce(json({ state: 'claimed' }))
      .mockResolvedValueOnce(json({ ...confirmed, claimantPublicKey: identity.publicKey }));
    vi.stubGlobal('fetch', fetcher);
    const pending = await claimInvitation(code, 'Portátil', gateway, identity);
    const pair = await finishPairing(pending, identity, true);
    expect(fetcher.mock.calls[2]?.[0]).toBe('/api/remote/pair/' + code + '/state');
    expect(pair?.deviceId).toBe(deviceId);
  });

  it('rechazar las palabras termina la invitación local', async () => {
    const fetcher = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(json(claimed))
      .mockResolvedValueOnce(json({ state: 'rejected' }));
    vi.stubGlobal('fetch', fetcher);
    const pending = await claimInvitation(code, 'Portátil', gateway, identity);
    expect(await finishPairing(pending, identity, false)).toBeNull();
  });

  it('emite peticiones autenticadas con un nonce distinto en cada reintento', async () => {
    const fetcher = vi.fn<typeof fetch>().mockImplementation(async () => json({}));
    vi.stubGlobal('fetch', fetcher);
    const path = '/api/remote/signaling/ticket';
    await signedPost(identity, deviceId, path, { peerDeviceId: hostId, sessionId: null });
    await signedPost(identity, deviceId, path, { peerDeviceId: hostId, sessionId: null });
    const headers = fetcher.mock.calls.map((call) => new Headers(call[1]?.headers));
    expect(headers[0]?.get('x-luxy-device')).toBe(deviceId);
    expect(headers[0]?.get('x-luxy-nonce')).not.toBe(headers[1]?.get('x-luxy-nonce'));
  });
});

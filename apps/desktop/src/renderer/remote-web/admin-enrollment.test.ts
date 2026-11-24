import { readFileSync } from 'node:fs';
import { p256 } from '@noble/curves/nist.js';
import {
  ADMIN_ENROLLMENT_ORIGIN,
  AdminEnrollment,
  generateIdentity,
  toBase64Url,
} from '@luxy/remote-crypto';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { bindAdminEnrollment } from './admin-enrollment.js';

type Click = () => Promise<void> | void;
function node() {
  return {
    value: '',
    textContent: '',
    hidden: true,
    disabled: false,
    maxLength: 0,
    addEventListener: () => {},
    querySelector: () => ({ disabled: false }),
    onclick: (() => {}) as Click,
    oninput: () => {},
    oncopy: (_event: { preventDefault: () => void }) => {},
  };
}

async function fixture(bind = true) {
  const host = generateIdentity();
  const keys = await crypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, false, [
    'sign',
    'verify',
  ]);
  const identity = {
    privateKey: keys.privateKey,
    publicKey: toBase64Url(new Uint8Array(await crypto.subtle.exportKey('raw', keys.publicKey))),
  };
  const pair = {
    hostId: crypto.randomUUID(),
    deviceId: crypto.randomUUID(),
    name: 'Casa',
    hostKey: toBase64Url(host.publicKey),
  };
  let paired = true;
  const pins = {
    hostId: pair.hostId,
    peerId: pair.deviceId,
    hostKey: pair.hostKey,
    peerKey: identity.publicKey,
    controllerOrigin: ADMIN_ENROLLMENT_ORIGIN,
    gatewayOrigin: 'https://gateway.test',
  };
  const issuer = new AdminEnrollment();
  const challenge = issuer.issue(pins, host.privateKey);
  const factor = await crypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, false, [
    'sign',
    'verify',
  ]);
  const spki = await crypto.subtle.exportKey('spki', factor.publicKey);
  const rawId = crypto.getRandomValues(new Uint8Array(24)).buffer;
  const registration = {
    type: 'public-key',
    rawId,
    response: {
      getPublicKey: () => spki,
      getPublicKeyAlgorithm: () => -7,
    },
  };
  const create = vi.fn(async (_opts: CredentialCreationOptions) => registration);
  const get = vi.fn(async (options: CredentialRequestOptions) => {
    const request = options.publicKey!;
    const clientDataJSON = new TextEncoder().encode(
      JSON.stringify({
        type: 'webauthn.get',
        challenge: toBase64Url(new Uint8Array(request.challenge as ArrayBuffer)),
        origin: ADMIN_ENROLLMENT_ORIGIN,
        crossOrigin: false,
      }),
    );
    const authenticatorData = new Uint8Array(37);
    authenticatorData.set(
      new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(request.rpId))),
    );
    authenticatorData[32] = 5;
    const data = new Uint8Array(69);
    data.set(authenticatorData);
    data.set(new Uint8Array(await crypto.subtle.digest('SHA-256', clientDataJSON)), 37);
    const sig = await crypto.subtle.sign(
      { name: 'ECDSA', hash: 'SHA-256' },
      factor.privateKey,
      data,
    );
    const signature = p256.Signature.fromBytes(new Uint8Array(sig), 'compact').toBytes('der');
    return {
      type: 'public-key',
      rawId,
      response: { clientDataJSON, authenticatorData, signature },
    };
  });
  const nodes = new Map<string, ReturnType<typeof node>>();
  function element(id: string) {
    if (!nodes.has(id)) nodes.set(id, node());
    return nodes.get(id)!;
  }
  vi.stubGlobal('navigator', { credentials: { create, get } });
  vi.stubGlobal('window', { isSecureContext: true, addEventListener: vi.fn() });
  vi.stubGlobal('location', new URL(ADMIN_ENROLLMENT_ORIGIN));
  const fetch = vi.fn();
  vi.stubGlobal('fetch', fetch);
  if (bind)
    bindAdminEnrollment(
      <T extends HTMLElement>(id: string) => element(id) as unknown as T,
      pins.gatewayOrigin,
      identity,
      () => (paired ? pair : null),
    );
  element('admin-challenge').value = JSON.stringify(challenge);
  return {
    get,
    create,
    element,
    challenge,
    host,
    issuer,
    pins,
    pair,
    rawId,
    fetch,
    registration,
    identity,
    unpair: () => {
      paired = false;
    },
    start: () => element('admin-create').onclick(),
    finish: () => element('admin-confirm').onclick(),
    answer: () => element('admin-response').value,
  };
}

afterEach(() => {
  vi.unstubAllGlobals();
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe('acreditación manual en el visor emparejado', () => {
  it('usa dos gestos y nonces firmados, crea ES256 y el host real acepta la prueba UV y la firma del par una sola vez', async () => {
    const f = await fixture();
    await f.start();
    expect(f.get).not.toHaveBeenCalled();
    const options = f.create.mock.calls[0]![0].publicKey!;
    expect(toBase64Url(new Uint8Array(options.challenge as ArrayBuffer))).toBe(
      f.challenge.createChallenge,
    );
    expect(options).toMatchObject({
      rp: { id: 'localhost' },
      pubKeyCredParams: [{ type: 'public-key', alg: -7 }],
      authenticatorSelection: { userVerification: 'required' },
      attestation: 'none',
    });
    expect(f.element('admin-confirm').hidden).toBe(false);
    await f.finish();
    const request = f.get.mock.calls[0]![0].publicKey!;
    expect(request.userVerification).toBe('required');
    expect(toBase64Url(new Uint8Array(request.challenge as ArrayBuffer))).toBe(
      f.challenge.getChallenge,
    );
    expect(request.allowCredentials).toEqual([{ type: 'public-key', id: new Uint8Array(f.rawId) }]);
    const raw = JSON.parse(f.answer());
    expect(await f.issuer.check(raw, () => f.pins)).toMatchObject({
      role: 'cut_revoke',
      peerId: f.pins.peerId,
      credentialId: toBase64Url(new Uint8Array(f.rawId)),
    });
    expect(await f.issuer.check(raw, () => f.pins)).toBeNull();
    expect(f.fetch).not.toHaveBeenCalled();
    expect(f.element('admin-status').textContent).toContain('confirmar el alta');
    f.element('admin-cancel').onclick();
  });

  it('prepara e importa la respuesta desde los controles del visor real sin enviarla por red', async () => {
    const f = await fixture(false);
    const html = readFileSync(new URL('./index.html', import.meta.url), 'utf8');
    const ids = new Set([...html.matchAll(/ id="([^"]+)"/g)].map((match) => match[1]));
    vi.stubGlobal('document', {
      getElementById: (id: string) => (ids.has(id) ? f.element(id) : null),
      addEventListener: () => {},
    });
    vi.doMock('./store.js', async (original) => ({
      ...(await original<Record<string, unknown>>()),
      loadPairing: async () => f.pair,
      viewerIdentity: async () => f.identity,
    }));
    const fetch = vi.fn(async () => Response.json({ gateway: f.pins.gatewayOrigin }));
    vi.stubGlobal('fetch', fetch);
    try {
      await import('./main.js');
      await vi.waitFor(() =>
        expect(f.element('status').textContent).toContain('Equipo emparejado'),
      );
      await f.start();
      await f.finish();
      expect(await f.issuer.check(JSON.parse(f.answer()), () => f.pins)).toMatchObject({
        role: 'cut_revoke',
      });
      expect(fetch).toHaveBeenCalledOnce();
      expect(fetch).toHaveBeenCalledWith('/config.json', expect.anything());
    } finally {
      f.element('admin-cancel').onclick();
      vi.doUnmock('./store.js');
    }
  });

  it.each(['legacy', 'gateway', 'pin', 'changed', 'oversize', 'unpaired'] as const)(
    'no abre el autenticador con el contexto %s',
    async (fault) => {
      const f = await fixture();
      if (fault === 'legacy') vi.stubGlobal('location', new URL('http://127.0.0.1:47831'));
      if (fault === 'gateway')
        f.element('admin-challenge').value = JSON.stringify(
          f.issuer.issue({ ...f.pins, gatewayOrigin: 'https://otro.test' }, f.host.privateKey),
        );
      if (fault === 'pin') f.pair.hostKey = toBase64Url(generateIdentity().publicKey);
      if (fault === 'changed')
        f.element('admin-challenge').value = JSON.stringify({
          ...f.challenge,
          id: crypto.randomUUID(),
        });
      if (fault === 'oversize')
        f.element('admin-challenge').value = JSON.stringify(f.challenge).padEnd(4097);
      if (fault === 'unpaired') f.unpair();
      await f.start();
      expect(f.create).not.toHaveBeenCalled();
      expect(f.answer()).toBe('');
    },
  );

  it('no firma cuando cambia el par, se cancela el autenticador o devuelve otra credencial', async () => {
    for (const fault of ['unpaired', 'cancel', 'other', 'algorithm']) {
      const f = await fixture();
      if (fault === 'algorithm') f.registration.response.getPublicKeyAlgorithm = () => -257;
      await f.start();
      if (fault === 'unpaired') f.unpair();
      if (fault === 'cancel')
        f.get.mockRejectedValueOnce(new DOMException('Cancelado', 'NotAllowedError'));
      if (fault === 'other') {
        const orig = f.get.getMockImplementation()!;
        f.get.mockImplementationOnce(async (options) => ({
          ...(await orig(options)),
          rawId: new Uint8Array(12).buffer,
        }));
      }
      await f.finish();
      expect(f.answer()).toBe('');
      expect(f.element('admin-result').hidden).toBe(true);
      if (fault === 'algorithm' || fault === 'unpaired') expect(f.get).not.toHaveBeenCalled();
      f.element('admin-cancel').onclick();
    }
  });

  it('cancela un diálogo en vuelo y descarta la respuesta tardía aunque el autenticador ignore abort', async () => {
    const f = await fixture();
    let resolve!: (entry: typeof f.registration) => void;
    f.create.mockImplementationOnce(
      () =>
        new Promise((r) => {
          resolve = r;
        }),
    );
    const first = f.start();
    await f.start();
    expect(f.create).toHaveBeenCalledOnce();
    const signal = f.create.mock.calls[0]![0].signal!;
    f.element('admin-cancel').onclick();
    expect(signal.aborted).toBe(true);
    resolve(f.registration);
    await first;
    expect(f.element('admin-confirm').hidden).toBe(true);
    expect(f.answer()).toBe('');
  });

  it('comprueba caducidad al firmar y al copiar incluso con el temporizador de la pestaña suspendido', async () => {
    vi.useFakeTimers();
    const f = await fixture();
    await f.start();
    const original = f.get.getMockImplementation()!;
    f.get.mockImplementationOnce(async (options) => {
      const result = await original(options);
      vi.setSystemTime(f.challenge.expiresAt);
      return result;
    });
    await f.finish();
    expect(f.answer()).toBe('');
    const other = await fixture();
    await other.start();
    await other.finish();
    expect(other.answer()).not.toBe('');
    vi.setSystemTime(other.challenge.expiresAt);
    const preventDefault = vi.fn();
    other.element('admin-response').oncopy({ preventDefault });
    expect(preventDefault).toHaveBeenCalledOnce();
    expect(other.answer()).toBe('');
  });

  it('usa también el tiempo transcurrido si se retrasa el reloj del visor', async () => {
    const clock = vi.spyOn(performance, 'now').mockReturnValue(0);
    const f = await fixture();
    await f.start();
    clock.mockReturnValue(120000);
    await f.finish();
    expect(f.get).not.toHaveBeenCalled();
    expect(f.answer()).toBe('');
  });

  it('invalidar o editar el reto retira una respuesta ya preparada', async () => {
    const f = await fixture();
    await f.start();
    await f.finish();
    expect(f.answer()).not.toBe('');
    f.element('admin-challenge').oninput();
    expect(f.answer()).toBe('');
    expect(f.element('admin-result').hidden).toBe(true);
  });
});

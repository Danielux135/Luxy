import { afterEach, describe, expect, it, vi } from 'vitest';
import { generateIdentity, toBase64Url } from '@luxy/remote-crypto';
import { fixture, openViewer } from './enrollment-test-fixture.js';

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
    const fetch = vi.fn(async () => Response.json({ gateway: f.pins.gatewayOrigin }));
    try {
      await openViewer(f, fetch);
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

import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import { describe, expect, it, vi } from 'vitest';

const source = readFileSync(new URL('./diagnostic.js', import.meta.url), 'utf8');
const registeredId = Uint8Array.of(251, 255, 17, 3);
const firstChallenge = Uint8Array.of(31, 41, 59);
const nextChallenge = Uint8Array.of(26, 53, 58);
const encoded = (bytes: Uint8Array) => Buffer.from(bytes).toString('base64url');
interface Button {
  disabled: boolean;
  onclick?: () => unknown;
  textContent: string;
}

function page(platformAvailable: boolean | 'sin consulta') {
  const elements = new Map<string, Button>(
    ['register-platform', 'register', 'verify', 'clear', 'status'].map((id) => [
      id,
      { disabled: id === 'verify' || id === 'clear', textContent: '' },
    ]),
  );
  const state = { attachment: 'platform', browserId: registeredId, serverId: registeredId };
  const probe = vi.fn(async () => platformAvailable === true);
  const create = vi.fn(async (_options: CredentialCreationOptions) => ({
    rawId: state.browserId.buffer,
    authenticatorAttachment: state.attachment,
    response: {
      getPublicKey: () => Uint8Array.of(1).buffer,
      getPublicKeyAlgorithm: () => -7,
      getAuthenticatorData: () => Uint8Array.of(2).buffer,
      clientDataJSON: Uint8Array.of(3).buffer,
    },
  }));
  const get = vi.fn(async (_options: CredentialRequestOptions) => ({
    rawId: state.browserId.buffer,
    authenticatorAttachment: state.attachment,
    response: {
      authenticatorData: Uint8Array.of(2).buffer,
      clientDataJSON: Uint8Array.of(3).buffer,
      signature: Uint8Array.of(4).buffer,
    },
  }));
  const post = vi.fn(async (path: string, init: { body: string }) => {
    const body = JSON.parse(init.body);
    let response: unknown;
    switch (path) {
      case '/start':
        response = { user: 'AQID', challenge: encoded(firstChallenge) };
        break;
      case '/register':
        expect(body.credentialId).toBe(encoded(registeredId));
        response = { ok: true };
        break;
      case '/challenge':
        response = {
          id: 'fresh-attempt',
          challenge: encoded(nextChallenge),
          credentialId: encoded(state.serverId),
        };
        break;
      case '/verify':
        expect(body.id).toBe('fresh-attempt');
        expect(body.assertion.credentialId).toBe(encoded(registeredId));
        response = { ok: true };
        break;
      case '/clear':
        response = { ok: true };
        break;
      default:
        throw new Error('Ruta inesperada del diagnóstico: ' + path);
    }
    return { ok: true, json: async () => response };
  });
  const document = { getElementById: (id: string) => elements.get(id) ?? null };
  runInNewContext(
    source,
    {
      document,
      navigator: { credentials: { create, get } },
      fetch: post,
      PublicKeyCredential:
        platformAvailable === 'sin consulta'
          ? {}
          : { isUserVerifyingPlatformAuthenticatorAvailable: probe },
      location: { hostname: 'localhost' },
      btoa,
      atob,
      Uint8Array,
    },
    { filename: 'diagnostic.js' },
  );
  async function click(id: string) {
    const button = elements.get(id);
    if (!button?.onclick) throw new Error('El diagnóstico no ha conectado el botón ' + id);
    if (!button.disabled) await button.onclick();
  }
  return { click, elements, probe, create, get, post, state };
}

describe('página del diagnóstico del autenticador', () => {
  it('el botón de Windows Hello crea sólo en la plataforma y verifica sólo esa credencial interna, con UV obligatoria', async () => {
    const ui = page(true);
    await ui.click('register-platform');
    expect(ui.probe).toHaveBeenCalledOnce();
    expect(ui.create).toHaveBeenCalledOnce();
    const creation = ui.create.mock.calls[0]![0].publicKey!;
    expect(creation.authenticatorSelection).toMatchObject({
      authenticatorAttachment: 'platform',
      userVerification: 'required',
    });
    expect(creation.challenge).toEqual(firstChallenge);
    expect(ui.elements.get('verify')?.disabled).toBe(false);
    await ui.click('verify');
    expect(ui.get).toHaveBeenCalledOnce();
    const assertion = ui.get.mock.calls[0]![0].publicKey!;
    expect(assertion).toMatchObject({ rpId: 'localhost', userVerification: 'required' });
    expect(assertion.allowCredentials).toEqual([
      { type: 'public-key', id: registeredId, transports: ['internal'] },
    ]);
    expect(assertion.challenge).toEqual(nextChallenge);
    expect(ui.post.mock.calls.map(([path]) => path)).toEqual([
      '/start',
      '/register',
      '/challenge',
      '/verify',
    ]);
  });

  it('si Windows no ofrece autenticador de plataforma, no intenta crear otra credencial ni permite verificar', async () => {
    const ui = page(false);
    await ui.click('register-platform');
    expect(ui.probe).toHaveBeenCalledOnce();
    expect(ui.create).not.toHaveBeenCalled();
    expect(ui.post).not.toHaveBeenCalled();
    expect(ui.elements.get('verify')?.disabled).toBe(true);
    await ui.click('verify');
    expect(ui.get).not.toHaveBeenCalled();
  });

  it('un sondeo negativo de Windows Hello conserva la credencial genérica que ya podía verificar y borrar', async () => {
    const ui = page(false);
    await ui.click('register');
    await ui.click('register-platform');
    expect(ui.create).toHaveBeenCalledOnce();
    expect(ui.probe).toHaveBeenCalledOnce();
    expect(ui.elements.get('verify')?.disabled).toBe(false);
    expect(ui.elements.get('clear')?.disabled).toBe(false);
    await ui.click('verify');
    expect(ui.get.mock.calls[0]![0].publicKey?.allowCredentials).toEqual([
      { type: 'public-key', id: registeredId },
    ]);
    await ui.click('clear');
    expect(ui.post.mock.calls.map(([path]) => path)).toEqual([
      '/start',
      '/register',
      '/challenge',
      '/verify',
      '/clear',
    ]);
    expect(ui.elements.get('verify')?.disabled).toBe(true);
  });

  it('cancelar la creación en la plataforma no activa un segundo método', async () => {
    const ui = page(true);
    ui.create.mockRejectedValueOnce(new DOMException('Cancelado en la prueba', 'NotAllowedError'));
    await ui.click('register-platform');
    expect(ui.create).toHaveBeenCalledOnce();
    expect(ui.create.mock.calls[0]![0].publicKey?.authenticatorSelection).toMatchObject({
      authenticatorAttachment: 'platform',
      userVerification: 'required',
    });
    expect(ui.post.mock.calls.map(([path]) => path)).toEqual(['/start']);
    expect(ui.elements.get('verify')?.disabled).toBe(true);
    expect(ui.get).not.toHaveBeenCalled();
  });

  it('sin la API de disponibilidad conserva la restricción de plataforma y el transporte interno', async () => {
    const ui = page('sin consulta');
    await ui.click('register-platform');
    expect(ui.create.mock.calls[0]![0].publicKey?.authenticatorSelection).toMatchObject({
      authenticatorAttachment: 'platform',
      userVerification: 'required',
    });
    await ui.click('verify');
    expect(ui.get.mock.calls[0]![0].publicKey?.allowCredentials).toEqual([
      { type: 'public-key', id: registeredId, transports: ['internal'] },
    ]);
  });

  it('rechaza una credencial que el navegador declara externa durante la creación integrada', async () => {
    const ui = page(true);
    ui.state.attachment = 'cross-platform';
    await ui.click('register-platform');
    expect(ui.create).toHaveBeenCalledOnce();
    expect(ui.post.mock.calls.map(([path]) => path)).toEqual(['/start']);
    expect(ui.elements.get('verify')?.disabled).toBe(true);
  });

  it('rechaza una aserción que el navegador declara externa, aunque su ID coincida', async () => {
    const ui = page(true);
    await ui.click('register-platform');
    ui.state.attachment = 'cross-platform';
    await ui.click('verify');
    expect(ui.get).toHaveBeenCalledOnce();
    expect(ui.post.mock.calls.map(([path]) => path)).toEqual(['/start', '/register', '/challenge']);
  });

  it('un ID ajeno en el reto del proceso local no abre el autenticador', async () => {
    const ui = page(true);
    await ui.click('register-platform');
    ui.state.serverId = Uint8Array.of(10, 20, 30);
    await ui.click('verify');
    expect(ui.get).not.toHaveBeenCalled();
    expect(ui.post.mock.calls.map(([path]) => path)).toEqual(['/start', '/register', '/challenge']);
  });

  it('un ID ajeno devuelto por el navegador no llega al verificador', async () => {
    const ui = page(true);
    await ui.click('register-platform');
    ui.state.browserId = Uint8Array.of(10, 20, 30);
    await ui.click('verify');
    expect(ui.get).toHaveBeenCalledOnce();
    expect(ui.post.mock.calls.map(([path]) => path)).toEqual(['/start', '/register', '/challenge']);
  });

  it('la opción genérica sigue siendo una elección explícita y mantiene la verificación obligatoria', async () => {
    const ui = page(false);
    await ui.click('register');
    expect(ui.probe).not.toHaveBeenCalled();
    expect(ui.create).toHaveBeenCalledOnce();
    const creation = ui.create.mock.calls[0]![0].publicKey!;
    expect(creation.authenticatorSelection?.userVerification).toBe('required');
    expect(creation.authenticatorSelection?.authenticatorAttachment).toBeUndefined();
    await ui.click('verify');
    expect(ui.get).toHaveBeenCalledOnce();
    const assertion = ui.get.mock.calls[0]![0].publicKey!;
    expect(assertion.userVerification).toBe('required');
    expect(assertion.allowCredentials).toEqual([{ type: 'public-key', id: registeredId }]);
  });
});

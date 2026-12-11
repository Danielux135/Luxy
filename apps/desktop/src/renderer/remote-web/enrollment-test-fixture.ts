import { readFileSync } from 'node:fs';
import { p256 } from '@noble/curves/nist.js';
import {
  ADMIN_ENROLLMENT_ORIGIN,
  AdminEnrollment,
  generateIdentity,
  toBase64Url,
} from '@luxy/remote-crypto';
import { expect, vi } from 'vitest';
import { bindAdminEnrollment } from './admin-enrollment.js';
import { attachFullscreenControls, attachQualityForm } from './viewer-form-fixture.js';

type Click = () => Promise<void> | void;
function node() {
  const listeners = new Map<string, (() => void)[]>();
  return {
    value: '',
    textContent: '',
    hidden: true,
    disabled: false,
    maxLength: 0,
    addEventListener: (type: string, task: () => void) => {
      listeners.set(type, [...(listeners.get(type) ?? []), task]);
    },
    dispatchEvent(event: Event) {
      if (event.type === 'input') this.oninput();
      for (const task of listeners.get(event.type) ?? []) task();
    },
    querySelector: () => ({ disabled: false }),
    onclick: (() => {}) as Click,
    oninput: () => {},
    oncopy: (_event: { preventDefault: () => void }) => {},
  };
}

export async function fixture(bind = true) {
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
  vi.stubGlobal('document', { querySelector: () => ({ content: pins.gatewayOrigin }) });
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

export async function openViewer(
  f: Awaited<ReturnType<typeof fixture>>,
  fetch: typeof globalThis.fetch,
  pairedStatus = 'Equipo emparejado',
) {
  vi.resetModules();
  const html = readFileSync(new URL('./index.html', import.meta.url), 'utf8');
  const ids = new Set([...html.matchAll(/ id="([^"]+)"/g)].map((match) => match[1]));
  attachQualityForm(id => ids.has(id) ? f.element(id) : undefined);
  attachFullscreenControls(id => ids.has(id) ? f.element(id) : undefined);
  vi.stubGlobal('document', {
    getElementById: (id: string) => (ids.has(id) ? f.element(id) : null),
    querySelector: () => ({ content: f.pins.gatewayOrigin }),
    addEventListener: () => {},
  });
  vi.doMock('./store.js', async (original) => ({
    ...(await original<Record<string, unknown>>()),
    loadPairing: async () => f.pair,
    viewerIdentity: async () => f.identity,
  }));
  vi.stubGlobal('fetch', fetch);
  await import('./main.js');
  await vi.waitFor(() => expect(f.element('status').textContent).toContain(pairedStatus));
}

import { describe, expect, it, vi } from 'vitest';
import { buildQrPayload, generateIdentity, signSdp, toBase64Url } from '@luxy/remote-crypto';
import { bindInput, picturePoint, translateKey } from './input.js';
import { readHostNotice, trustedOffer } from './session.js';
import { readInvitation } from './gateway.js';

const sid = 'ac732599-56b0-4165-882f-38cc00c42001';
const host = generateIdentity();
const key = toBase64Url(host.publicKey);
const gateway = 'https://gateway.test';
const qr = buildQrPayload({
  gatewayUrl: gateway,
  code: '12345678',
  desktopPublicKey: host.publicKey,
  desktopName: 'Casa',
});
const offerSdp = 'v=0\r\na=fingerprint:sha-256 ' + Array(32).fill('AB').join(':') + '\r\n';
const offer = signSdp(host.privateKey, 'offer', sid, offerSdp);
const keys = { ctrlKey: false, altKey: false, shiftKey: false, metaKey: false, isComposing: false };
const box = { left: 50, top: 50, width: 200, height: 200 };

describe('visor web atendido', () => {
  it('F6 libera la entrada antes de volver a los controles aunque el sistema no entregue blur', () => {
    const video = new EventTarget();
    const send = vi.fn(() => true);
    const focusLocal = vi.fn();
    vi.stubGlobal('window', new EventTarget());
    vi.stubGlobal('document', new EventTarget());
    try {
      bindInput(video as HTMLVideoElement, send, focusLocal);
      const f6 = Object.assign(new Event('keydown', { cancelable: true }), { key: 'F6' });
      video.dispatchEvent(f6);
      expect(f6.defaultPrevented).toBe(true);
      expect(send.mock.calls).toEqual([[{ type: 'input.release_all' }]]);
      expect(send.mock.invocationCallOrder[0]).toBeLessThan(focusLocal.mock.invocationCallOrder[0]!);
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it('ancla la invitación al origen autorizado', () => {
    expect(readInvitation(qr, gateway).desktopName).toBe('Casa');
    expect(() => readInvitation(qr, 'https://otro.test')).toThrow();
  });
  it('verifica las identidades y la sesión antes de entregar una oferta', () => {
    expect(trustedOffer(offer, sid, key, []).sdp).toBe(offerSdp);
    expect(() => trustedOffer(offer, sid, toBase64Url(generateIdentity().publicKey), [])).toThrow();
    expect(() => trustedOffer(offer, crypto.randomUUID(), key, [])).toThrow();
  });
  it('mantiene la huella DTLS durante la renegociación', () => {
    expect(() => trustedOffer(offer, sid, key, ['otra huella'])).toThrow();
  });
  it('solo ofrece monitores válidos y seleccionables', () => {
    const monitors = [{ id: '1', label: 'Principal' }];
    const data = { type: 'monitors', monitors, selectedId: '1' };
    expect(readHostNotice(JSON.stringify(data))).toEqual(data);
    expect(readHostNotice(JSON.stringify({ ...data, selectedId: '2' }))).toBeNull();
    expect(
      readHostNotice(JSON.stringify({ ...data, monitors: [...monitors, ...monitors] })),
    ).toBeNull();
    expect(readHostNotice('x'.repeat(16400))).toBeNull();
  });
  it('normaliza el área real del vídeo y excluye las franjas', () => {
    expect(picturePoint(150, 150, box, 200, 100)).toEqual({ x: 0.5, y: 0.5 });
    expect(picturePoint(150, 60, box, 200, 100)).toBeNull();
    expect(picturePoint(50, 100, box, 200, 100)).toEqual({ x: 0, y: 0 });
    expect(picturePoint(150, 150, box, 0, 0)).toBeNull();
  });
  it('distingue Unicode, teclas especiales y combinaciones no admitidas', () => {
    expect(translateKey({ ...keys, key: 'ñ' })).toEqual({ type: 'key.text', text: 'ñ' });
    expect(translateKey({ ...keys, key: 'ArrowLeft', ctrlKey: true })).toEqual({
      type: 'key.press',
      key: 'left',
      modifiers: ['ctrl'],
    });
    expect(translateKey({ ...keys, key: 'c', ctrlKey: true })).toBeNull();
    for (const key of ['A', 'C', 'V', 'Z']) {
      expect(translateKey({ ...keys, key: key.toLowerCase(), code: 'Key' + key, ctrlKey: true }))
        .toEqual({ type: 'key.press', key: 'Key' + key, modifiers: ['ctrl'] });
    }
    expect(translateKey({ ...keys, key: 'z', code: 'KeyW', altKey: true, shiftKey: true }))
      .toEqual({ type: 'key.press', key: 'KeyW', modifiers: ['alt', 'shift'] });
    expect(translateKey({ ...keys, key: '2', code: 'Digit2', metaKey: true }))
      .toEqual({ type: 'key.press', key: 'Digit2', modifiers: ['meta'] });
    expect(translateKey({ ...keys, key: 'a', code: 'KeyQ' })).toEqual({ type: 'key.text', text: 'a' });
    expect(
      translateKey({
        ...keys,
        key: '@',
        code: 'KeyQ',
        ctrlKey: true,
        altKey: true,
        getModifierState: (key) => key === 'AltGraph',
      }),
    ).toEqual({ type: 'key.text', text: '@' });
    expect(
      translateKey({
        ...keys,
        key: '@',
        ctrlKey: true,
        altKey: true,
        getModifierState: () => false,
      }),
    ).toBeNull();
    expect(
      translateKey({
        ...keys,
        key: '€',
        ctrlKey: true,
        altKey: true,
        metaKey: true,
        getModifierState: () => true,
      }),
    ).toBeNull();
    expect(translateKey({ ...keys, key: 'a', isComposing: true })).toBeNull();
  });
});

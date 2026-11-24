import { afterEach, describe, expect, it, vi } from 'vitest';
import { generateIdentity, signLocalCutReceipt, toBase64Url } from '@luxy/remote-crypto';
import { bindReceiptCheck } from './receipt.js';
import type { Pairing } from './store.js';

const host = generateIdentity();
const pair = {
  hostId: crypto.randomUUID(),
  deviceId: crypto.randomUUID(),
  hostKey: toBase64Url(host.publicKey),
  name: 'Casa',
};
const fields = {
  hostId: pair.hostId,
  peerId: pair.deviceId,
  sessionId: crypto.randomUUID(),
  at: 1700000000000,
  input: 'pending',
  capture: 'unknown',
} as const;
const receipt = signLocalCutReceipt(fields, host.privateKey);

function panel(knownPair: Pairing | null = pair) {
  const text = { value: '', maxLength: 0, oninput: () => {} };
  const button = { onclick: () => {} };
  const output = { textContent: '' };
  const expectSession = bindReceiptCheck(
    text as unknown as HTMLTextAreaElement,
    button as unknown as HTMLButtonElement,
    output as HTMLElement,
    () => knownPair,
  );
  function paste(raw: string) {
    text.value = raw;
    text.oninput();
    button.onclick();
    return output.textContent;
  }
  return { text, output, expectSession, paste };
}

afterEach(() => vi.unstubAllGlobals());

describe('verificación local al pegar el comprobante en el visor', () => {
  it('conserva el SID después del corte y distingue resultados parciales sin transmitir el texto', () => {
    const fetch = vi.fn();
    vi.stubGlobal('fetch', fetch);
    const view = panel();
    view.expectSession(fields.sessionId);
    const result = view.paste(JSON.stringify(receipt));
    expect(result).toContain('Corte local verificado para la última sesión');
    expect(result).toContain('pendiente de liberar');
    expect(result).toContain('Cierre de captura sin confirmar');
    expect(fetch).not.toHaveBeenCalled();
    view.text.oninput();
    expect(view.output.textContent).toBe('');
    view.paste(JSON.stringify(receipt));
    view.expectSession(crypto.randomUUID());
    expect(view.text.value).toBe('');
    expect(view.output.textContent).toBe('');
    expect(view.paste(JSON.stringify(receipt))).toMatch(/^No se ha podido verificar/);
  });

  it('al abrir otra pestaña sólo acredita el resultado histórico firmado', () => {
    const result = panel().paste(
      JSON.stringify(
        signLocalCutReceipt(
          {
            ...fields,
            input: 'clear',
            capture: 'closed',
          },
          host.privateKey,
        ),
      ),
    );
    expect(result).toContain('Comprobante histórico');
    expect(result).toContain('entrada liberada');
    expect(result).toContain('cerró la captura');
  });

  it.each([
    ['no_control', 'Sesión sin control de entrada.'],
    ['unknown', 'no pudo confirmar la liberación'],
  ] as const)('distingue la observación de entrada %s', (input, message) => {
    expect(
      panel().paste(JSON.stringify(signLocalCutReceipt({ ...fields, input }, host.privateKey))),
    ).toContain(message);
  });

  it('rechaza otro par, la clave extraída del propio texto y un documento alterado', () => {
    const raw = JSON.stringify(receipt);
    for (const known of [
      null,
      { ...pair, hostKey: '??' },
      { ...pair, hostKey: toBase64Url(generateIdentity().publicKey) },
      { ...pair, hostId: crypto.randomUUID() },
      { ...pair, deviceId: crypto.randomUUID() },
    ]) {
      expect(panel(known).paste(raw)).toMatch(/^No se ha podido verificar/);
    }
    expect(panel().paste(JSON.stringify({ ...receipt, hostKey: pair.hostKey }))).toMatch(
      /^No se ha podido verificar/,
    );
    expect(panel().paste(JSON.stringify({ ...receipt, capture: 'closed' }))).toMatch(
      /^No se ha podido verificar/,
    );
  });

  it('acota la entrada antes de analizar JSON y borra el éxito anterior al fallar', () => {
    const view = panel();
    const raw = JSON.stringify(receipt);
    expect(view.text.maxLength).toBe(2048);
    expect(view.paste(raw.padEnd(2048))).toContain('Comprobante histórico');
    expect(view.paste(raw.padEnd(2049))).toMatch(/^No se ha podido verificar/);
    expect(view.paste('[')).toMatch(/^No se ha podido verificar/);
  });
});

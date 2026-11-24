import { z } from 'zod';
import { fromBase64Url, timingSafeEqualBytes, toBase64Url } from './identity.js';
import { signatureForWire } from './web-signature.js';

const encoded = (limit: number) =>
  z
    .string()
    .min(1)
    .max(limit)
    .regex(/^[A-Za-z0-9_-]+$/);
const clientSchema = z.object({
  type: z.string(),
  challenge: encoded(64),
  origin: z.string().max(512),
  crossOrigin: z.boolean().optional(),
  topOrigin: z.string().optional(),
});
export const localFactorAssertionSchema = z
  .object({
    credentialId: encoded(1364),
    authenticatorData: encoded(64),
    clientDataJSON: encoded(8192),
    signature: encoded(128),
  })
  .strict();
const scopeSchema = z
  .object({
    host: z.string().uuid(),
    controller: z.string().uuid(),
    session: z.string().uuid(),
    action: z.string().min(1).max(64),
  })
  .strict();
export type DiagnosticFactorScope = z.infer<typeof scopeSchema>;
export interface DiagnosticFactorPin {
  credentialId: string;
  spki: string;
}
interface Attempt {
  id: string;
  challenge: string;
  expires: number;
  scope: DiagnosticFactorScope;
  pin: DiagnosticFactorPin;
}

function decode(value: string): Uint8Array<ArrayBuffer> {
  const bytes = Uint8Array.from(fromBase64Url(value));
  if (toBase64Url(bytes) !== value) throw new Error('Codificación no canónica.');
  return bytes;
}
function hash(bytes: Uint8Array<ArrayBuffer>) {
  return crypto.subtle.digest('SHA-256', bytes).then((value) => new Uint8Array(value));
}
const utf8 = new TextDecoder('utf-8', { fatal: true });

export function requireLocalDiagnosticOrigin(origin: string): void {
  const url = new URL(origin);
  if (url.origin !== origin || url.hostname !== 'localhost' || url.protocol !== 'http:') {
    throw new Error('El diagnóstico requiere un origen HTTP local con nombre localhost.');
  }
}

/** Sólo para un diagnóstico local, sin emisión de tickets ni permisos de acceso. */
export class WebAuthnDiagnostic {
  private current: Attempt | null = null;
  private generation = 0;
  constructor(
    private readonly origin: string,
    private readonly now: () => number = Date.now,
  ) {
    requireLocalDiagnosticOrigin(origin);
  }

  cancel(): void {
    this.current = null;
    this.generation++;
  }

  issue(scope: DiagnosticFactorScope, pin: DiagnosticFactorPin): { id: string; challenge: string } {
    const boundScope = scopeSchema.parse(scope);
    const boundPin = z
      .object({ credentialId: encoded(1364), spki: encoded(256) })
      .strict()
      .parse(pin);
    const challenge = toBase64Url(crypto.getRandomValues(new Uint8Array(32)));
    const id = crypto.randomUUID();
    this.generation++;
    this.current = { id, challenge, scope: boundScope, pin: boundPin, expires: this.now() + 60000 };
    return { id, challenge };
  }

  /** Consume el intento antes del primer await. Un segundo envío no puede reutilizarlo. */
  async check(id: string, scope: DiagnosticFactorScope, input: unknown): Promise<boolean> {
    const attempt = this.current;
    if (!attempt || id !== attempt.id) return false;
    this.current = null;
    const generation = this.generation;
    const bound = scopeSchema.safeParse(scope);
    if (!bound.success || this.now() >= attempt.expires) return false;
    if (
      bound.data.host !== attempt.scope.host ||
      bound.data.controller !== attempt.scope.controller ||
      bound.data.session !== attempt.scope.session ||
      bound.data.action !== attempt.scope.action
    )
      return false;
    const verified = await verifyLocalFactorAssertion(
      this.origin,
      attempt.challenge,
      attempt.pin,
      input,
    );
    return verified && this.generation === generation && this.now() < attempt.expires;
  }
}

/** Aserción básica ES256 del visor local, con RP localhost y coincidencia exacta del origen. */
export async function verifyLocalFactorAssertion(
  origin: string,
  challenge: string,
  pin: DiagnosticFactorPin,
  input: unknown,
  distinctFrom?: string,
): Promise<boolean> {
  const parsed = localFactorAssertionSchema.safeParse(input);
  if (!parsed.success || parsed.data.credentialId !== pin.credentialId) return false;
  try {
    requireLocalDiagnosticOrigin(origin);
    const data = parsed.data;
    const clientBytes = decode(data.clientDataJSON);
    const client = clientSchema.parse(JSON.parse(utf8.decode(clientBytes)));
    if (
      client.type !== 'webauthn.get' ||
      client.challenge !== challenge ||
      client.origin !== origin ||
      client.crossOrigin === true ||
      client.topOrigin !== undefined
    )
      return false;
    const auth = decode(data.authenticatorData);
    // No se han pedido extensiones. El diagnóstico admite la aserción básica de 37 bytes.
    if (auth.length !== 37) return false;
    const flags = auth[32]!;
    if (
      (flags & 0x05) !== 0x05 ||
      (flags & 0xc0) !== 0 ||
      ((flags & 0x10) !== 0 && (flags & 0x08) === 0)
    )
      return false;
    if (
      !timingSafeEqualBytes(auth.subarray(0, 32), await hash(new TextEncoder().encode('localhost')))
    )
      return false;
    const signature = Uint8Array.from(signatureForWire(decode(data.signature), 'der'));
    const key = await crypto.subtle.importKey(
      'spki',
      decode(pin.spki),
      { name: 'ECDSA', namedCurve: 'P-256' },
      distinctFrom !== undefined,
      ['verify'],
    );
    if (distinctFrom !== undefined) {
      const raw = new Uint8Array(await crypto.subtle.exportKey('raw', key));
      if (toBase64Url(raw) === distinctFrom) return false;
    }
    const material = new Uint8Array(69);
    material.set(auth);
    material.set(await hash(clientBytes), 37);
    const verified = await crypto.subtle.verify(
      { name: 'ECDSA', hash: 'SHA-256' },
      key,
      signature,
      material,
    );
    return verified;
  } catch {
    return false;
  }
}

export const verifyDiagnosticFactor = verifyLocalFactorAssertion;

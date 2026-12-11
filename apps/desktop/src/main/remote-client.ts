// cliente del gateway para el control remoto, desde el proceso principal.
//
// POR QUE VIVE EN EL MAIN Y NO EN EL RENDERER: aqui esta la clave privada. El
// renderer NUNCA la ve ni la puede pedir; solo recibe el texto del QR ya hecho y
// las palabras de confirmacion. Si la firma ocurriera en el renderer, cualquier
// fallo de aislamiento de contexto expondria la identidad del ordenador.
import { z } from 'zod';
import { randomUUID } from 'node:crypto';
import {
  signRequest,
  hashBody,
  buildQrPayload,
  confirmationWords,
  fromBase64Url,
  toBase64Url,
  sign,
  pairStartParts,
  pairConfirmParts,
  canonicalPublicKey,
  adminEnrollmentOfferSchema,
  adminEnrollmentEnvelopeSchema,
  type AdminEnrollmentOffer,
  adminRequestSchema,
  adminRequestSeenSchema,
  type AdminRequestSeen,
} from '@luxy/remote-crypto';
import { DEVICE_KINDS, realtimeTicketSchema, type Capability, type DeviceKind } from '@luxy/remote-protocol';
import type { RemoteIdentityStore } from './remote-identity.js';

export interface RemoteClientOptions {
  gatewayUrl: string;
  identity: RemoteIdentityStore;
  machineName: string;
  /** inyectable para poder probar sin red */
  fetchImpl?: typeof fetch;
}

export class RemoteClientError extends Error {
  constructor(
    message: string,
    readonly code: string,
    readonly status: number | null = null,
  ) {
    super(message);
    this.name = 'RemoteClientError';
  }
}

export interface PairingInvitation {
  code: string;
  qrPayload: string;
  expiresAt: number;
  hostDeviceId: string;
}

export interface PairingProgress {
  state: 'waiting' | 'claimed' | 'confirmed' | 'rejected' | 'expired';
  /** palabras que hay que comparar con la pantalla del movil */
  words: string[] | null;
  claimantName: string | null;
  claimantKind: DeviceKind | null;
  /** clave del movil en crudo; hace falta para firmar la confirmacion */
  claimantPublicKey: string | null;
  deviceId: string | null;
}

const confirmationSchema = z.discriminatedUnion('paired', [
  z.object({ paired: z.literal(true), deviceId: z.string().uuid() }),
  z.object({ paired: z.literal(false), deviceId: z.null().optional() }),
]);

const pairingStateSchema = z.object({
  state: z.enum(['waiting', 'claimed', 'confirmed', 'rejected', 'expired']),
  claimantPublicKey: z.string().nullable(),
  claimantName: z.string().min(1).max(64).nullable(),
  claimantKind: z.enum(DEVICE_KINDS).nullable().default(null),
  deviceId: z.string().uuid().nullable(),
});

const enrollmentPath = '/api/remote/enrollment/mailbox';
const adminRequestsPath = '/api/remote/admin/requests';
const adminRequestRead = z.object({
  packet: z.object({ request: adminRequestSchema, seen: adminRequestSeenSchema.nullable() }).strict().nullable(),
}).strict();
const mailboxOk = z.object({ ok: z.literal(true) }).strict();
const enrollmentPacket = z
  .object({
    id: z.string().uuid(),
    expiresAt: z.number().int(),
    challenge: adminEnrollmentOfferSchema,
    reply: adminEnrollmentEnvelopeSchema.nullable(),
  })
  .strict();
const enrollmentRead = z.object({ packet: enrollmentPacket.nullable() }).strict();
export type EnrollmentMailboxPacket = z.infer<typeof enrollmentPacket>;

async function readMailboxBody(response: Response): Promise<string> {
  const reader = response.body?.getReader();
  if (!reader) return '';
  const chunks: Uint8Array[] = [];
  let received = 0;
  try {
    for (;;) {
      const chunk = await reader.read();
      if (chunk.done) break;
      received += chunk.value.byteLength;
      if (received > 32 * 1024) {
        void reader.cancel().catch(() => {});
        throw new RemoteClientError('respuesta del buzón demasiado grande', 'bad_response');
      }
      chunks.push(chunk.value);
    }
    return Buffer.concat(chunks).toString('utf8');
  } finally {
    reader.releaseLock();
  }
}

export class RemoteClient {
  private readonly fetchImpl: typeof fetch;
  private readonly accessWrites = new Map<string, Promise<void>>();
  private hostDeviceId: string | null = null;
  private hostRegistrationVersion = 0;

  constructor(private readonly options: RemoteClientOptions) {
    this.fetchImpl = options.fetchImpl ?? fetch;
  }

  /** id que el gateway asigno a este ordenador; null hasta el primer emparejamiento */
  currentHostDeviceId(): string | null {
    return this.hostDeviceId;
  }

  // ---------------------------------------------------------------------------
  // emparejamiento
  // ---------------------------------------------------------------------------

  /**
   * abre una invitacion de emparejamiento y devuelve el QR listo para pintar.
   *
   * NO lleva firma de dispositivo: el ordenador puede no estar registrado
   * todavia. La proteccion del paso es el codigo, que caduca en tres minutos y
   * es de un solo uso.
   */
  async startPairing(): Promise<PairingInvitation> {
    // se firma para demostrar que se posee la clave privada del ordenador. Sin
    // esto, cualquiera con la clave PUBLICA -que va dentro del QR- podia pedir
    // codigos en nombre de este PC y completar un emparejamiento el solo.
    const clave = this.options.identity.publicKeyBase64();
    const timestamp = Date.now();
    const firma = sign(
      this.options.identity.privateKey(),
      'luxy.pair.start.v1',
      pairStartParts(clave, this.options.machineName, timestamp),
    );

    const respuesta = await this.call('POST', '/api/remote/pair/start', {
      hostPublicKey: clave,
      hostName: this.options.machineName,
      timestamp,
      signature: toBase64Url(firma),
    });

    const datos = respuesta as { code: string; expiresAt: number; hostDeviceId: string };
    this.adoptHostDeviceId(datos.hostDeviceId);

    return {
      code: datos.code,
      expiresAt: datos.expiresAt,
      hostDeviceId: datos.hostDeviceId,
      qrPayload: buildQrPayload({
        gatewayUrl: this.options.gatewayUrl,
        code: datos.code,
        desktopPublicKey: this.options.identity.publicKey(),
        desktopName: this.options.machineName,
        ttlMs: datos.expiresAt - Date.now(),
      }),
    };
  }

  /**
   * consulta como va el emparejamiento.
   *
   * Las palabras se calculan AQUI, en local, a partir de las dos claves
   * publicas. No se piden al gateway a proposito: si el gateway las dictara,
   * podria enviar las mismas a los dos lados tras haber sustituido una clave, y
   * la confirmacion del usuario no valdria de nada.
   */
  async pairingProgress(code: string): Promise<PairingProgress> {
    const parsed = pairingStateSchema.safeParse(await this.call('GET', `/api/remote/pair/${code}/state`, null));
    if (!parsed.success) throw new RemoteClientError('estado de emparejamiento no valido', 'bad_response');
    const { state, claimantPublicKey, claimantName, claimantKind, deviceId } = parsed.data;
    if (claimantPublicKey !== null && canonicalPublicKey(claimantPublicKey) !== claimantPublicKey) {
      throw new RemoteClientError('la clave del dispositivo no es valida', 'bad_key');
    }
    const words = claimantPublicKey === null ? null
      : confirmationWords(this.options.identity.publicKey(), fromBase64Url(claimantPublicKey));
    return { state, claimantPublicKey, claimantName, claimantKind, deviceId, words };
  }

  /**
   * confirma o rechaza desde el lado del ordenador.
   *
   * La firma incluye LAS DOS claves publicas: eso ata la confirmacion a las
   * mismas claves que produjeron las palabras que el usuario acaba de comparar.
   * Si un gateway sustituyera una despues, la firma dejaria de verificar.
   */
  async confirmPairing(
    code: string,
    accepted: boolean,
    claimantPublicKey: string,
  ): Promise<{ paired: boolean; deviceId: string | null }> {
    const firma = sign(
      this.options.identity.privateKey(),
      'luxy.pair.confirm.v1',
      pairConfirmParts(code, this.options.identity.publicKeyBase64(), claimantPublicKey, accepted),
    );

    const parsed = confirmationSchema.safeParse(await this.call('POST', '/api/remote/pair/confirm', {
      code,
      side: 'host',
      accepted,
      signature: toBase64Url(firma),
    }));
    if (!parsed.success) throw new RemoteClientError('confirmación no válida', 'bad_response');
    return { paired: parsed.data.paired, deviceId: parsed.data.deviceId ?? null };
  }

  // ---------------------------------------------------------------------------
  // dispositivos (peticiones firmadas)
  // ---------------------------------------------------------------------------

  async signalingTicket(peerDeviceId: string, sessionId: string | null) {
    const ticket = await this.callSigned('POST', '/api/remote/signaling/ticket', { peerDeviceId, sessionId });
    return realtimeTicketSchema.parse(ticket);
  }

  async publishEnrollment(peerDeviceId: string, offer: AdminEnrollmentOffer): Promise<void> {
    const { id, expiresAt } = offer.challenge;
    mailboxOk.parse(
      await this.callSigned('POST', enrollmentPath, {
        peerDeviceId,
        op: 'publish',
        id,
        expiresAt,
        challenge: offer,
      }),
    );
  }

  async readEnrollment(peerDeviceId: string): Promise<EnrollmentMailboxPacket | null> {
    const data = await this.callSigned('POST', enrollmentPath, { peerDeviceId, op: 'read' });
    return enrollmentRead.parse(data).packet;
  }

  async clearEnrollment(peerDeviceId: string, id: string): Promise<void> {
    mailboxOk.parse(
      await this.callSigned('POST', enrollmentPath, { peerDeviceId, op: 'clear', id }),
    );
  }

  async readAdminRequest(peerDeviceId: string, stillAuthorized: () => boolean) {
    const data = await this.callSigned('POST', adminRequestsPath, { peerDeviceId, op: 'read' }, stillAuthorized);
    return adminRequestRead.parse(data).packet;
  }

  async markAdminRequestSeen(
    peerDeviceId: string,
    id: string,
    seen: AdminRequestSeen,
    stillAuthorized: () => boolean,
  ): Promise<void> {
    mailboxOk.parse(
      await this.callSigned('POST', adminRequestsPath, { peerDeviceId, op: 'seen', id, seen }, stillAuthorized),
    );
  }

  async listDevices(): Promise<unknown> {
    return this.callSigned('GET', '/api/remote/devices', null);
  }

  async setAccess(
    deviceId: string,
    values: { permissions?: Capability[]; unattended?: boolean; requireBiometrics?: boolean },
  ): Promise<unknown> {
    const { gatewayUrl, identity } = this.options;
    const hostRegistrationVersion = this.hostRegistrationVersion;
    const hostKey = identity.publicKeyBase64();
    const patch = { ...values };
    if (patch.permissions) patch.permissions = [...patch.permissions];

    const previous = this.accessWrites.get(deviceId) ?? Promise.resolve();
    const result = previous.then(() => this.callSigned('POST', `/api/remote/devices/${deviceId}/access`, patch,
      () => this.hostRegistrationVersion === hostRegistrationVersion &&
        this.options.gatewayUrl === gatewayUrl && this.options.identity === identity &&
        identity.publicKeyBase64() === hostKey,
    ));
    // La siguiente escritura debe continuar aunque falle la anterior.
    const settled = result.then(() => undefined, () => undefined);
    this.accessWrites.set(deviceId, settled);
    try {
      return await result;
    } finally {
      if (this.accessWrites.get(deviceId) === settled) this.accessWrites.delete(deviceId);
    }
  }

  async revokeDevice(deviceId: string, stillAuthorized?: () => boolean): Promise<unknown> {
    return this.callSigned('POST', `/api/remote/devices/${deviceId}/revoke`, null, stillAuthorized);
  }

  // ---------------------------------------------------------------------------
  // transporte
  // ---------------------------------------------------------------------------

  private async call(method: string, path: string, body: unknown): Promise<unknown> {
    return this.send(method, path, body, {});
  }

  /**
   * peticion firmada con la clave privada del ordenador.
   *
   * El nonce es un UUID aleatorio por peticion: reutilizarlo haria que el
   * gateway rechazara la segunda como replay, que es exactamente lo que debe
   * pasar si alguien reenvia una capturada.
   */
  private async callSigned(method: string, path: string, body: unknown, stillAuthorized?: () => boolean): Promise<unknown> {
    const self = this.hostDeviceId;
    if (self === null) {
      throw new RemoteClientError(
        'este ordenador todavia no esta registrado en el gateway',
        'not_registered',
      );
    }

    const texto = body === null ? '' : JSON.stringify(body);
    const bodyHash = await hashBody(texto);
    if (this.hostDeviceId !== self || (stillAuthorized && !stillAuthorized())) {
      throw new RemoteClientError('La autorización local ha cambiado.', 'not_authorized');
    }
    const headers = signRequest({
      privateKey: this.options.identity.privateKey(),
      deviceId: self,
      method,
      path,
      bodyHash,
      nonce: randomUUID(),
    });

    return this.send(method, path, body, {
      'x-luxy-device': headers.deviceId,
      'x-luxy-timestamp': String(headers.timestamp),
      'x-luxy-nonce': headers.nonce,
      'x-luxy-signature': headers.signature,
    });
  }

  private async send(
    method: string,
    path: string,
    body: unknown,
    extraHeaders: Record<string, string>,
  ): Promise<unknown> {
    const url = `${this.options.gatewayUrl.replace(/\/+$/, '')}${path}`;
    const respuesta = await this.fetchImpl(url, {
      method,
      redirect: 'error',
      signal: AbortSignal.timeout(12_000),
      headers: { 'content-type': 'application/json', ...extraHeaders },
      ...(body === null ? {} : { body: JSON.stringify(body) }),
    });

    const texto =
      path === enrollmentPath || path === adminRequestsPath
        ? await readMailboxBody(respuesta)
        : await respuesta.text();
    let datos: unknown = null;
    if (texto.length > 0) {
      try {
        datos = JSON.parse(texto);
      } catch {
        throw new RemoteClientError(
          `el gateway respondio algo que no es JSON (${respuesta.status})`,
          'bad_response',
          respuesta.status,
        );
      }
    }

    if (!respuesta.ok) {
      const error = (datos as { error?: { code?: string; detail?: string } })?.error;
      throw new RemoteClientError(
        error?.detail ?? `el gateway respondio ${respuesta.status}`,
        error?.code ?? 'http_error',
        respuesta.status,
      );
    }

    return datos;
  }

  /** deja constancia del id del ordenador tras cargar la identidad */
  adoptHostDeviceId(id: string | null): void {
    if (this.hostDeviceId !== id) this.hostRegistrationVersion++;
    this.hostDeviceId = id;
  }
}

/** palabras que este ordenador mostraria frente a una clave concreta */
export function wordsAgainst(identity: RemoteIdentityStore, peerPublicKey: string): string[] {
  return confirmationWords(identity.publicKey(), fromBase64Url(peerPublicKey));
}

/** solo para diagnostico: nunca sale del proceso principal */
export function describeIdentity(identity: RemoteIdentityStore): {
  publicKey: string;
  fingerprint: string;
} {
  return {
    publicKey: toBase64Url(identity.publicKey()),
    fingerprint: identity.fingerprint(),
  };
}

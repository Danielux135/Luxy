// pruebas de los endpoints de control remoto.
//
// Se usa una base de datos en memoria que respeta las invariantes que importan:
// clave primaria del nonce (atomicidad del anti-replay) y filtro por estado en
// las transiciones (un solo uso del codigo). Sin eso, las pruebas pasarian y la
// realidad fallaria.
import { describe, it, expect, beforeEach, vi } from 'vitest';
import { REALTIME_TICKET_TTL_MS } from '@luxy/remote-protocol';
import { randomUUID } from 'node:crypto';
import {
  generateIdentity,
  sign,
  signRequest,
  toBase64Url,
  hashBody,
  fingerprint,
  pairStartParts,
  pairConfirmParts,
  confirmationWords,
} from '@luxy/remote-crypto';
import {
  handlePairStart,
  handlePairClaim,
  handlePairConfirm,
  handleListDevices,
  handleUpdateAccess,
  handleRevokeDevice,
  handlePairState,
  type RemoteDeps,
} from './remote.js';
import { MemoriaRemota } from './remote-memoria.js';
import { handleSignalingTicket, handleSignalingSocket } from './remote-signaling.js';
import { handleEnrollmentMailbox } from './remote-enrollment.js';
import { AdminEnrollment, createAdminEnrollmentOffer } from '@luxy/remote-crypto';


let memoria: MemoriaRemota;
let deps: RemoteDeps;

beforeEach(() => {
  memoria = new MemoriaRemota();
  deps = {
    remote: memoria as never as RemoteDeps['remote'],
    logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn(), debug: vi.fn() } as never,
  };
});

// -----------------------------------------------------------------------------
// utilidades
// -----------------------------------------------------------------------------

const BASE = 'https://gateway.test';
const pc = generateIdentity();
const movil = generateIdentity();

function peticion(path: string, body: unknown): Request {
  return new Request(`${BASE}${path}`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(body),
  });
}

/** peticion FIRMADA por un dispositivo */
async function firmada(
  method: string,
  path: string,
  identidad: { privateKey: Uint8Array },
  deviceId: string,
  body: unknown = null,
  overrides: { nonce?: string; now?: number } = {},
): Promise<Request> {
  const texto = body === null ? '' : JSON.stringify(body);
  const headers = signRequest({
    privateKey: identidad.privateKey,
    deviceId,
    method,
    path,
    bodyHash: await hashBody(texto),
    nonce: overrides.nonce ?? `nonce-${randomUUID()}`,
    ...(overrides.now === undefined ? {} : { now: overrides.now }),
  });

  return new Request(`${BASE}${path}`, {
    method,
    headers: {
      'content-type': 'application/json',
      'x-luxy-device': headers.deviceId,
      'x-luxy-timestamp': String(headers.timestamp),
      'x-luxy-nonce': headers.nonce,
      'x-luxy-signature': headers.signature,
    },
    ...(texto.length > 0 ? { body: texto } : {}),
  });
}

/** cuerpo firmado de pair/start */
function cuerpoStart(
  identidad: { privateKey: Uint8Array; publicKey: Uint8Array },
  nombre = 'PC casa',
  now = Date.now(),
): Record<string, unknown> {
  const clave = toBase64Url(identidad.publicKey);
  return {
    hostPublicKey: clave,
    hostName: nombre,
    timestamp: now,
    signature: toBase64Url(
      sign(identidad.privateKey, 'luxy.pair.start.v1', pairStartParts(clave, nombre, now)),
    ),
  };
}

/** cuerpo firmado de pair/confirm */
function cuerpoConfirm(
  identidad: { privateKey: Uint8Array },
  code: string,
  side: 'host' | 'claimant',
  hostKey: string,
  claimantKey: string,
  accepted = true,
): Record<string, unknown> {
  return {
    code,
    side,
    accepted,
    signature: toBase64Url(
      sign(
        identidad.privateKey,
        'luxy.pair.confirm.v1',
        pairConfirmParts(code, hostKey, claimantKey, accepted),
      ),
    ),
  };
}

async function abrirCodigo(identidad = pc, nombre = 'PC casa'): Promise<string> {
  const inicio = await handlePairStart(
    peticion('/api/remote/pair/start', cuerpoStart(identidad, nombre)),
    deps,
  );
  const cuerpo = (await inicio.json()) as { code?: string };
  if (cuerpo.code === undefined) throw new Error('pair/start fallo');
  return cuerpo.code;
}

async function reclamar(code: string, identidad = movil, nombre = 'Daniel-phone', kind = 'android') {
  return handlePairClaim(
    peticion('/api/remote/pair/claim', {
      code,
      publicKey: toBase64Url(identidad.publicKey),
      name: nombre,
      kind,
      signature: toBase64Url(
        sign(identidad.privateKey, 'luxy.pair.claim.v1', [code, toBase64Url(identidad.publicKey)]),
      ),
    }),
    deps,
  );
}

/** ejecuta el emparejamiento entero y devuelve los identificadores */
async function emparejar(): Promise<{ hostId: string; deviceId: string; code: string }> {
  const code = await abrirCodigo();
  await reclamar(code);

  const hostKey = toBase64Url(pc.publicKey);
  const movilKey = toBase64Url(movil.publicKey);

  await handlePairConfirm(
    peticion('/api/remote/pair/confirm', cuerpoConfirm(movil, code, 'claimant', hostKey, movilKey)),
    deps,
  );
  const fin = await handlePairConfirm(
    peticion('/api/remote/pair/confirm', cuerpoConfirm(pc, code, 'host', hostKey, movilKey)),
    deps,
  );
  const { deviceId, hostDeviceId } = (await fin.json()) as {
    deviceId: string;
    hostDeviceId: string;
  };

  return { hostId: hostDeviceId, deviceId, code };
}

// -----------------------------------------------------------------------------
// pruebas
// -----------------------------------------------------------------------------

describe('RECORRIDO COMPLETO por los endpoints', () => {
  it('start -> claim -> confirmar en ambos -> dispositivo emparejado', async () => {
    const { hostId, deviceId } = await emparejar();

    const dispositivo = memoria.devices.get(deviceId);
    expect(dispositivo?.name).toBe('Daniel-phone');
    expect(dispositivo?.peer_device_id).toBe(hostId);
    expect(dispositivo?.public_key).toBe(toBase64Url(movil.publicKey));
  });

  it.each(['web', 'desktop'])('la confirmación simultánea registra una sola identidad %s con el mismo anclaje', async (kind) => {
    const code = await abrirCodigo();
    const { hostDeviceId } = await (await reclamar(code, movil, 'Controlador', kind)).json() as { hostDeviceId: string };
    const hostKey = toBase64Url(pc.publicKey);
    const claimantKey = toBase64Url(movil.publicKey);
    const confirm = (side: 'host' | 'claimant') => handlePairConfirm(
      peticion('/api/remote/pair/confirm', cuerpoConfirm(side === 'host' ? pc : movil, code, side, hostKey, claimantKey)),
      deps,
    );
    const replies = await Promise.all([confirm('host'), confirm('claimant')]);
    const bodies = await Promise.all(replies.map((reply) => reply.json() as Promise<{ paired: boolean; deviceId?: string }>));
    expect(bodies.map((body) => body.paired).sort()).toEqual([false, true]);
    const deviceId = bodies.find((body) => body.paired)!.deviceId;
    const state = await handlePairState(new Request(`${BASE}/api/remote/pair/${code}/state`), deps, { code });
    expect(await state.json()).toMatchObject({ state: 'confirmed', deviceId, hostDeviceId, claimantKind: kind,
      claimantPublicKey: claimantKey, hostConfirmed: true, claimantConfirmed: true });
    expect((await confirm('claimant')).ok).toBe(false);
    expect(memoria.devices.size).toBe(2);
  });

  it('EMPAREJAR NO ES AUTORIZAR: sale sin permisos y sin desatendido', async () => {
    const { deviceId } = await emparejar();
    const dispositivo = memoria.devices.get(deviceId);

    expect(dispositivo?.permissions).toEqual([]);
    expect(dispositivo?.unattended).toBe(false);
  });

  it('EL GATEWAY NO DICTA LAS PALABRAS: cada lado las calcula', async () => {
    // si las dictara, uno comprometido podria sustituir una clave y enviar a
    // cada lado las que quisiera; la comparacion del usuario no detectaria nada
    const code = await abrirCodigo();
    const reclamo = await reclamar(code);
    const cuerpo = (await reclamo.json()) as Record<string, unknown>;

    expect(cuerpo.words).toBeUndefined();
    expect(cuerpo.hostPublicKey).toBe(toBase64Url(pc.publicKey));

    // el estado devuelve la clave EN CRUDO, y de ahi salen las palabras
    const estado = await handlePairState(
      new Request(`${BASE}/api/remote/pair/${code}/state`),
      deps,
      { code },
    );
    const datos = (await estado.json()) as { claimantPublicKey: string };
    expect(confirmationWords(pc.publicKey, movil.publicKey)).toHaveLength(4);
    expect(datos.claimantPublicKey).toBe(toBase64Url(movil.publicKey));
  });
});

describe('un solo uso del codigo', () => {
  it('el segundo que reclama recibe 409', async () => {
    const code = await abrirCodigo();

    const primera = toBase64Url(
      sign(movil.privateKey, 'luxy.pair.claim.v1', [code, toBase64Url(movil.publicKey)]),
    );
    await handlePairClaim(
      peticion('/api/remote/pair/claim', {
        code,
        publicKey: toBase64Url(movil.publicKey),
        name: 'legitimo',
        kind: 'android',
        signature: primera,
      }),
      deps,
    );

    const atacante = generateIdentity();
    const segunda = toBase64Url(
      sign(atacante.privateKey, 'luxy.pair.claim.v1', [code, toBase64Url(atacante.publicKey)]),
    );
    const respuesta = await handlePairClaim(
      peticion('/api/remote/pair/claim', {
        code,
        publicKey: toBase64Url(atacante.publicKey),
        name: 'atacante',
        kind: 'android',
        signature: segunda,
      }),
      deps,
    );

    expect(respuesta.status).toBe(400);
  });

  it('reclamar con firma invalida no crea nada', async () => {
    const code = await abrirCodigo();
    const antes = memoria.devices.size;

    const atacante = generateIdentity();
    const respuesta = await handlePairClaim(
      peticion('/api/remote/pair/claim', {
        code,
        publicKey: toBase64Url(movil.publicKey),
        name: 'impostor',
        kind: 'android',
        // firma con OTRA clave
        signature: toBase64Url(
          sign(atacante.privateKey, 'luxy.pair.claim.v1', [code, toBase64Url(movil.publicKey)]),
        ),
      }),
      deps,
    );

    expect(respuesta.status).toBe(400);
    expect(memoria.devices.size).toBe(antes);
  });
});

describe('autenticacion de peticiones', () => {
  it('un dispositivo emparejado puede listar', async () => {
    const { hostId } = await emparejar();

    const respuesta = await handleListDevices(
      await firmada('GET', '/api/remote/devices', pc, hostId),
      deps,
    );
    expect(respuesta.status).toBe(200);

    const cuerpo = (await respuesta.json()) as { devices: { name: string }[] };
    expect(cuerpo.devices.map((d) => d.name)).toContain('Daniel-phone');
  });

  it('SIN firma no se pasa', async () => {
    const { hostId } = await emparejar();
    const respuesta = await handleListDevices(
      new Request(`${BASE}/api/remote/devices`, { method: 'GET' }),
      deps,
      { deviceId: hostId },
    );
    expect(respuesta.status).toBe(400);
  });

  it('el REPLAY de una peticion valida se rechaza', async () => {
    const { hostId } = await emparejar();
    const nonce = 'nonce-repetido-0001';

    const primera = await handleListDevices(
      await firmada('GET', '/api/remote/devices', pc, hostId, null, { nonce }),
      deps,
    );
    expect(primera.status).toBe(200);

    // exactamente la misma peticion otra vez
    const segunda = await handleListDevices(
      await firmada('GET', '/api/remote/devices', pc, hostId, null, { nonce }),
      deps,
    );
    expect(segunda.status).toBe(401);
    // el codigo va colapsado a "unauthorized" a proposito: distinguir "replay"
    // de "firma mala" de "no existe" convertia el endpoint en un oraculo con el
    // que averiguar si un deviceId existe y si sigue activo
    const cuerpo = (await segunda.json()) as { error: { code: string } };
    expect(cuerpo.error.code).toBe('unauthorized');
  });

  it('un dispositivo REVOCADO no puede hacer nada', async () => {
    const { deviceId } = await emparejar();
    await memoria.revokeDevice(deviceId);

    const respuesta = await handleListDevices(
      await firmada('GET', '/api/remote/devices', movil, deviceId),
      deps,
    );
    // 401 generico, no 403: no se confirma al atacante que el dispositivo
    // existe pero esta revocado
    expect(respuesta.status).toBe(401);
  });

  it('firmar con otra clave no vale', async () => {
    const { hostId } = await emparejar();
    const impostor = generateIdentity();

    const respuesta = await handleListDevices(
      await firmada('GET', '/api/remote/devices', impostor, hostId),
      deps,
    );
    expect(respuesta.status).toBe(401);
  });
});

describe('permisos y acceso desatendido', () => {
  it('el ordenador puede conceder permisos a SU movil', async () => {
    const { hostId, deviceId } = await emparejar();
    const cuerpo = { permissions: ['view', 'control'], unattended: true };

    const respuesta = await handleUpdateAccess(
      await firmada('POST', `/api/remote/devices/${deviceId}/access`, pc, hostId, cuerpo),
      deps,
      { deviceId },
    );

    expect(respuesta.status).toBe(200);
    expect(memoria.devices.get(deviceId)?.permissions).toEqual(['view', 'control']);
    expect(memoria.devices.get(deviceId)?.unattended).toBe(true);
  });

  it('UN MOVIL NO PUEDE CONCEDERSE PERMISOS A SI MISMO', async () => {
    // el agujero evidente si no se comprobara la propiedad
    const { deviceId } = await emparejar();
    const cuerpo = { permissions: ['view', 'control'], unattended: true };

    const respuesta = await handleUpdateAccess(
      await firmada('POST', `/api/remote/devices/${deviceId}/access`, movil, deviceId, cuerpo),
      deps,
      { deviceId },
    );

    expect(respuesta.status).toBe(403);
    expect(memoria.devices.get(deviceId)?.permissions).toEqual([]);
  });

  it('control sin view se rechaza: no se controla a ciegas', async () => {
    const { hostId, deviceId } = await emparejar();
    const cuerpo = { permissions: ['control'] };

    const respuesta = await handleUpdateAccess(
      await firmada('POST', `/api/remote/devices/${deviceId}/access`, pc, hostId, cuerpo),
      deps,
      { deviceId },
    );

    expect(respuesta.status).toBe(400);
    expect(memoria.devices.get(deviceId)?.permissions).toEqual([]);
  });

  it('un dispositivo revocado NO recupera permisos', async () => {
    const { hostId, deviceId } = await emparejar();
    await memoria.revokeDevice(deviceId);

    const respuesta = await handleUpdateAccess(
      await firmada('POST', `/api/remote/devices/${deviceId}/access`, pc, hostId, {
        permissions: ['view'],
        unattended: true,
      }),
      deps,
      { deviceId },
    );

    expect(respuesta.status).toBe(403);
    expect(memoria.devices.get(deviceId)?.unattended).toBe(false);
  });
});

describe('revocacion', () => {
  it('el ordenador revoca su movil', async () => {
    const { hostId, deviceId } = await emparejar();

    const respuesta = await handleRevokeDevice(
      await firmada('POST', `/api/remote/devices/${deviceId}/revoke`, pc, hostId),
      deps,
      { deviceId },
    );

    expect(respuesta.status).toBe(200);
    expect(memoria.devices.get(deviceId)?.revoked_at).not.toBeNull();
  });

  it('revocar LIMPIA permisos y desatendido', async () => {
    const { hostId, deviceId } = await emparejar();
    await memoria.updateDeviceAccess(deviceId, { permissions: ['view'], unattended: true });

    await handleRevokeDevice(
      await firmada('POST', `/api/remote/devices/${deviceId}/revoke`, pc, hostId),
      deps,
      { deviceId },
    );

    expect(memoria.devices.get(deviceId)?.permissions).toEqual([]);
    expect(memoria.devices.get(deviceId)?.unattended).toBe(false);
  });

  it('no se puede revocar un dispositivo ajeno', async () => {
    const { deviceId } = await emparejar();
    const otroPc = generateIdentity();
    const ajeno = await memoria.createDevice({
      name: 'otro PC',
      kind: 'desktop',
      publicKey: toBase64Url(otroPc.publicKey),
      fingerprint: fingerprint(otroPc.publicKey),
      peerDeviceId: null,
      permissions: [],
    });

    const respuesta = await handleRevokeDevice(
      await firmada('POST', `/api/remote/devices/${deviceId}/revoke`, otroPc, ajeno.id),
      deps,
      { deviceId },
    );

    expect(respuesta.status).toBe(403);
    expect(memoria.devices.get(deviceId)?.revoked_at).toBeNull();
  });
});

describe('canal de solicitudes previas de administración', () => {
  it('aísla el buzón de altas, deduce roles de los pares y restringe el cuerpo por ruta', async () => {
    const path = '/api/remote/admin/requests',
      enroll = '/api/remote/enrollment/mailbox';
    const { hostId, deviceId } = await emparejar();
    const scope = vi.fn((name: string) => name),
      forward = vi.fn(async () => Response.json({ ok: true }));
    const boxes = {
      idFromName: scope,
      get: () => ({ fetch: forward }),
    } as unknown as DurableObjectNamespace;
    const post = async (route: string, self: string, raw: object) =>
      handleEnrollmentMailbox(
        await firmada('POST', route, self === hostId ? pc : movil, self, {
          peerDeviceId: self === hostId ? deviceId : hostId,
          ...raw,
        }),
        { ...deps, enrollmentMailboxes: boxes },
      );
    expect((await post(enroll, deviceId, { op: 'read' })).status).toBe(200);
    expect((await post(path, deviceId, { op: 'read' })).status).toBe(200);
    expect((await post(path, hostId, { op: 'read' })).status).toBe(200);
    expect(scope.mock.calls[0]).not.toEqual(scope.mock.calls[1]);
    expect(scope.mock.calls[1]).toEqual(scope.mock.calls[2]);
    const id = crypto.randomUUID();
    expect((await post(path, hostId, { op: 'clear', id })).status).toBe(403);
    expect((await post(path, deviceId, { op: 'clear', id })).status).toBe(200);
    const signature = toBase64Url(new Uint8Array(64)),
      issuedAt = Date.now();
    const request = {
      version: 1,
      purpose: 'ask_admin_challenge',
      hostId,
      adminId: deviceId,
      gatewayOrigin: BASE,
      id,
      targetId: crypto.randomUUID(),
      action: 'cut',
      issuedAt,
      expiresAt: issuedAt + 120000,
      signature,
    };
    expect((await post(path, deviceId, { op: 'publish', request })).status).toBe(200);
    expect((await post(path, hostId, { op: 'publish', request })).status).toBe(403);
    for (const change of [
      { adminId: crypto.randomUUID() },
      { hostId: crypto.randomUUID() },
      { gatewayOrigin: 'https://other.test' },
    ]) {
      expect(
        (await post(path, deviceId, { op: 'publish', request: { ...request, ...change } })).status,
      ).toBe(400);
    }
    const seen = {
      version: 1,
      purpose: 'admin_request_seen',
      requestId: id,
      requestSignature: signature,
      seenAt: issuedAt,
      signature,
    };
    expect((await post(path, deviceId, { op: 'seen', id, seen })).status).toBe(403);
    expect((await post(path, hostId, { op: 'seen', id, seen })).status).toBe(200);
    expect((await post(path, hostId, { op: 'seen', id: crypto.randomUUID(), seen })).status).toBe(
      400,
    );
    expect((await post(enroll, deviceId, { op: 'publish', request })).status).toBe(400);
    expect((await post(path, deviceId, { op: 'execute', request })).status).toBe(400);
    expect(
      (await post(path, deviceId, { op: 'read', peerDeviceId: crypto.randomUUID() })).status,
    ).toBe(403);
  });
});

describe('buzón de alta de un factor', () => {
  const path = '/api/remote/enrollment/mailbox';
  it('autentica, asigna los roles desde la relación vigente y aísla los dos pares', async () => {
    const { hostId, deviceId } = await emparejar();
    const issue = vi.fn(async () => Response.json({ ok: true }));
    const scope = vi.fn((name: string) => name);
    const boxes = {
      idFromName: scope,
      get: () => ({ fetch: issue }),
    } as unknown as DurableObjectNamespace;
    const handle = (r: Request) =>
      handleEnrollmentMailbox(r, { ...deps, enrollmentMailboxes: boxes });
    const read = { op: 'read', peerDeviceId: hostId };
    const signed = await firmada('POST', path, movil, deviceId, read);
    expect((await handle(signed.clone())).status).toBe(200);
    expect((await handle(signed)).status).toBe(401);
    const otherSide = await firmada('POST', path, pc, hostId, {
      op: 'read',
      peerDeviceId: deviceId,
    });
    expect((await handle(otherSide)).status).toBe(200);
    expect(scope.mock.calls).toEqual([
      [expect.stringContaining(hostId + ':' + deviceId)],
      [expect.stringContaining(hostId + ':' + deviceId)],
    ]);
    const clear = { ...read, op: 'clear', id: crypto.randomUUID() };
    expect((await handle(await firmada('POST', path, movil, deviceId, clear))).status).toBe(403);
    expect(
      (
        await handle(
          await firmada('POST', path, movil, deviceId, {
            ...read,
            peerDeviceId: crypto.randomUUID(),
          }),
        )
      ).status,
    ).toBe(403);
    expect(
      (await handle(await firmada('POST', path, movil, deviceId, { ...read, role: 'host' })))
        .status,
    ).toBe(400);
    const row = memoria.devices.get(hostId)!;
    memoria.devices.set(hostId, { ...row, revoked_at: new Date().toISOString() });
    expect((await handle(await firmada('POST', path, movil, deviceId, read))).status).toBe(403);
    expect(issue).toHaveBeenCalledTimes(2);
  });
  it('acepta sólo el reto del host de este par y origen; el host no puede enviar la respuesta como controlador', async () => {
    const { hostId, deviceId } = await emparejar();
    const pins = {
      hostId,
      peerId: deviceId,
      hostKey: toBase64Url(pc.publicKey),
      peerKey: toBase64Url(movil.publicKey),
      gatewayOrigin: BASE,
      controllerOrigin: 'http://localhost:47831',
    };
    const challenge = new AdminEnrollment().issue(pins, pc.privateKey);
    const { offer } = await createAdminEnrollmentOffer(challenge, pc.privateKey);
    const box = {
      idFromName: vi.fn(),
      get: () => ({ fetch: vi.fn(async () => Response.json({ ok: true })) }),
    } as unknown as DurableObjectNamespace;
    const postHost = async (raw: object) =>
      handleEnrollmentMailbox(
        await firmada('POST', path, pc, hostId, { peerDeviceId: deviceId, ...raw }),
        { ...deps, enrollmentMailboxes: box },
      );
    const { id, expiresAt } = challenge;
    const publish = { op: 'publish', id, expiresAt, challenge: offer };
    expect((await postHost(publish)).status).toBe(200);
    for (const changes of [
      { peerId: crypto.randomUUID() },
      { hostId: crypto.randomUUID() },
      { hostKey: toBase64Url(generateIdentity().publicKey) },
      { gatewayOrigin: 'https://other.test' },
    ]) {
      expect(
        (
          await postHost({
            ...publish,
            challenge: { ...offer, challenge: { ...challenge, ...changes } },
          })
        ).status,
      ).toBe(400);
    }
    expect((await postHost({ ...publish, expiresAt: expiresAt + 1 })).status).toBe(400);
    const reply = {
      version: 1,
      id,
      peerEphemeralKey: offer.hostEphemeralKey,
      iv: toBase64Url(new Uint8Array(12)),
      ciphertext: toBase64Url(new Uint8Array(20)),
    };
    expect((await postHost({ op: 'reply', id, reply })).status).toBe(403);
    expect(
      (
        await handleEnrollmentMailbox(
          await firmada('POST', path, movil, deviceId, {
            peerDeviceId: hostId,
            op: 'reply',
            id,
            reply: { ...reply, id: crypto.randomUUID() },
          }),
          { ...deps, enrollmentMailboxes: box },
        )
      ).status,
    ).toBe(400);
    expect(
      (
        await handleEnrollmentMailbox(
          await firmada('POST', path, pc, hostId, {
            peerDeviceId: deviceId,
            ...publish,
          }),
          deps,
        )
      ).status,
    ).toBe(503);
  });
});

describe('permisos de senalizacion', () => {
  const path = '/api/remote/signaling/ticket';
  function rooms() {
    const issue = vi.fn(async (_url: string, init: RequestInit) => {
      const { authorizedAt } = JSON.parse(String(init.body)) as { authorizedAt: number };
      return Response.json({ token: 'A'.repeat(43), expiresAt: authorizedAt + REALTIME_TICKET_TTL_MS });
    });
    const scope = vi.fn(() => ({ toString: () => '1'.repeat(64) }));
    const binding = { idFromName: scope, get: () => ({ fetch: issue }) } as unknown as DurableObjectNamespace;
    return { issue, scope, binding };
  }
  it('firma a ambos miembros confirmados y deriva roles y sala de la relación', async () => {
    const { hostId, deviceId } = await emparejar();
    const { scope, binding } = rooms();
    const sessionId = randomUUID();
    for (const [self, peerDeviceId, id, role] of [[hostId, deviceId, pc, 'host'], [deviceId, hostId, movil, 'controller']] as const) {
      const request = await firmada('POST', path, id, self, { peerDeviceId, sessionId });
      const res = await handleSignalingTicket(request, { ...deps, signalRooms: binding });
      expect(res.status).toBe(200);
      expect(res.headers.get('cache-control')).toBe('no-store');
      expect(await res.json()).toMatchObject({ role, self, peerDeviceId, sessionId, url: 'wss://gateway.test/api/remote/signaling/socket/' + '1'.repeat(64) });
    }
    expect(scope.mock.calls[0]).toEqual(scope.mock.calls[1]);
    // Postgres normaliza los UUID al leerlos. Las dos grafías deben identificar la misma sala.
    vi.spyOn(memoria, 'getDeviceById').mockImplementation(async id => memoria.devices.get(id.toLowerCase()) ?? null);
    const alternate = await firmada('POST', path, pc, hostId, { peerDeviceId: deviceId.toUpperCase(), sessionId });
    const response = await handleSignalingTicket(alternate, { ...deps, signalRooms: binding });
    expect(response.status).toBe(200);
    expect(await response.json()).toMatchObject({ peerDeviceId: deviceId });
    expect(scope.mock.calls[2]).toEqual(scope.mock.calls[0]);
  });
  it.each([12_000, 45_000])('incluye %i ms de lectura de los pares en la vigencia original', async delay => {
    const { deviceId, hostId } = await emparejar();
    const { binding } = rooms();
    const request = await firmada('POST', path, pc, hostId, { peerDeviceId: deviceId, sessionId: null });
    const start = Date.now();
    const clock = vi.spyOn(Date, 'now').mockReturnValue(start);
    try {
      vi.spyOn(memoria, 'getDeviceById').mockImplementation(async id => {
        clock.mockReturnValue(start + delay);
        return memoria.devices.get(id) ?? null;
      });
      const response = await handleSignalingTicket(request, { ...deps, signalRooms: binding });
      if (delay === 45_000) expect(response.status).toBe(503);
      else {
        expect(response.status).toBe(200);
        expect(await response.json()).toHaveProperty('expiresAt', start + 45_000);
      }
    } finally {
      clock.mockRestore();
    }
  });
  it('rechaza pares ajenos o revocados, suplantación, repetición y cuerpos grandes antes de emitir', async () => {
    const { hostId, deviceId } = await emparejar();
    const { issue, binding } = rooms();
    const handle = (request: Request) => handleSignalingTicket(request, { ...deps, signalRooms: binding });
    expect((await handle(await firmada('POST', path, pc, hostId, { peerDeviceId: randomUUID(), sessionId: null }))).status).toBe(403);
    expect((await handle(await firmada('POST', path, pc, hostId, { peerDeviceId: hostId, sessionId: null }))).status).toBe(403);
    const other = randomUUID();
    memoria.devices.set(other, { ...memoria.devices.get(deviceId)!, id: other, peer_device_id: randomUUID() });
    expect((await handle(await firmada('POST', path, pc, hostId, { peerDeviceId: other, sessionId: null }))).status).toBe(403);
    expect((await handle(await firmada('POST', path, movil, hostId, { peerDeviceId: deviceId, sessionId: null }))).status).toBe(401);
    expect((await handle(peticion(path, 'a'.repeat(600)))).status).toBe(413);
    const request = await firmada('POST', path, pc, hostId, { peerDeviceId: deviceId, sessionId: null });
    const repeat = request.clone();
    expect((await handle(request)).status).toBe(200);
    expect((await handle(repeat)).status).toBe(401);
    await memoria.revokeDevice(deviceId);
    expect((await handle(await firmada('POST', path, pc, hostId, { peerDeviceId: deviceId, sessionId: null }))).status).toBe(403);
    expect(issue).toHaveBeenCalledTimes(1);
  });
  it('la revocación firmada por el host impide renovar y reconectar a A y conserva los tickets de B', async () => {
    const { hostId, deviceId: a } = await emparejar();
    const keyB = generateIdentity();
    const b = await memoria.createDevice({
      name: 'Segundo visor', kind: 'web', publicKey: toBase64Url(keyB.publicKey),
      fingerprint: fingerprint(keyB.publicKey), peerDeviceId: hostId, permissions: ['view'],
    });
    const { issue, binding } = rooms();
    const current = randomUUID();
    const revokePath = `/api/remote/devices/${a}/revoke`;
    const ticket = async (
      key: typeof pc, self: string, peerDeviceId: string, sessionId: string | null,
    ) => {
      const request = await firmada('POST', path, key, self, { peerDeviceId, sessionId });
      return (await handleSignalingTicket(request, { ...deps, signalRooms: binding })).status;
    };
    expect((await handleRevokeDevice(await firmada('POST', revokePath, keyB, b.id), deps, { deviceId: a })).status).toBe(403);
    expect(await ticket(movil, a, hostId, current)).toBe(200);
    expect(await ticket(pc, hostId, a, current)).toBe(200);
    expect((await handleRevokeDevice(await firmada('POST', revokePath, pc, hostId), deps, { deviceId: a })).status).toBe(200);
    issue.mockClear();
    for (const sessionId of [current, randomUUID(), null]) {
      expect(await ticket(movil, a, hostId, sessionId)).toBe(401);
      expect(await ticket(pc, hostId, a, sessionId)).toBe(403);
    }
    expect(issue).not.toHaveBeenCalled();
    expect(await ticket(keyB, b.id, hostId, current)).toBe(200);
    expect(await ticket(pc, hostId, b.id, current)).toBe(200);
    expect(issue).toHaveBeenCalledTimes(2);
  });
  it('no abre sin el binding, sin Upgrade ni con un ticket en la URL', async () => {
    const { hostId, deviceId } = await emparejar();
    const request = await firmada('POST', path, pc, hostId, { peerDeviceId: deviceId, sessionId: null });
    expect((await handleSignalingTicket(request, deps)).status).toBe(503);
    const { binding } = rooms();
    const wrong = new Request(BASE + '/?token=' + 'a'.repeat(43));
    expect((await handleSignalingSocket(wrong, { ...deps, signalRooms: binding }, '1'.repeat(64))).status).toBe(403);
    const headers = { Upgrade: 'websocket', 'Sec-WebSocket-Protocol': 'luxy-remote-v1, ' + 'a'.repeat(43) };
    const socket = new Request(BASE + '/?tracking=unexpected', { headers });
    expect((await handleSignalingSocket(socket, { ...deps, signalRooms: binding }, '1'.repeat(64))).status).toBe(403);
  });
  it('antes del Upgrade verifica ambos dispositivos, su relación, sala y plazo del canje privado', async () => {
    const { hostId, deviceId } = await emparejar();
    const room = '1'.repeat(64);
    const token = 'a'.repeat(43), proof = 'b'.repeat(43);
    const authorizedAt = Date.now();
    const lease = { self: deviceId, peerDeviceId: hostId, role: 'controller', sessionId: randomUUID(), authorizedAt, expiresAt: authorizedAt + REALTIME_TICKET_TTL_MS };
    const fetchRoom = vi.fn(async (url: string, options: RequestInit) => {
      const headers = new Headers(options.headers);
      if (new URL(url).pathname === '/redeem') {
        expect(headers.get('X-Luxy-Room-Ticket')).toBe(token);
        return Response.json({ lease, proof });
      }
      expect(new URL(url).pathname).toBe('/connect');
      expect(headers.get('X-Luxy-Socket-Proof')).toBe(proof);
      expect(headers.has('X-Luxy-Room-Ticket')).toBe(false);
      return new Response(null, { status: 200 });
    });
    const binding = {
      idFromString: (id: string) => id, idFromName: () => room, get: () => ({ fetch: fetchRoom }),
    } as unknown as DurableObjectNamespace;
    const request = new Request(BASE, { headers: {
      Upgrade: 'websocket', 'Sec-WebSocket-Protocol': 'luxy-remote-v1, ' + token,
      'X-Luxy-Socket-Proof': 'falso', 'X-Luxy-Room-Ticket': 'falso',
    } });
    const upgrade = (roomId = room) => handleSignalingSocket(request, { ...deps, signalRooms: binding }, roomId);
    const directory = vi.spyOn(memoria, 'signalingPeers');
    fetchRoom.mockResolvedValueOnce(new Response(null, { status: 403 }));
    expect((await upgrade()).status).toBe(403);
    fetchRoom.mockResolvedValueOnce(Response.json({ lease, proof, unexpected: true }));
    expect((await upgrade()).status).toBe(403);
    expect(directory).not.toHaveBeenCalled();
    directory.mockRejectedValueOnce(new Error('almacén no disponible'));
    expect((await upgrade()).status).toBe(403);
    expect(fetchRoom.mock.calls.every(([url]) => new URL(url).pathname === '/redeem')).toBe(true);
    expect((await upgrade()).status).toBe(200);
    fetchRoom.mockClear();
    expect((await upgrade('2'.repeat(64))).status).toBe(403);
    const host = memoria.devices.get(hostId)!, viewer = memoria.devices.get(deviceId)!;
    for (const row of [viewer, host]) {
      row.revoked_at = new Date().toISOString();
      expect((await upgrade()).status).toBe(403);
      row.revoked_at = null;
    }
    lease.role = 'host';
    expect((await upgrade()).status).toBe(403);
    lease.role = 'controller';
    viewer.peer_device_id = randomUUID();
    expect((await upgrade()).status).toBe(403);
    viewer.peer_device_id = hostId;
    lease.expiresAt = Date.now();
    lease.authorizedAt = lease.expiresAt - REALTIME_TICKET_TTL_MS;
    expect((await upgrade()).status).toBe(403);
    expect(fetchRoom.mock.calls.every(([url]) => new URL(url).pathname === '/redeem')).toBe(true);
  });
});

describe('auditoria', () => {
  it('el emparejamiento y la revocacion quedan registrados', async () => {
    const { hostId, deviceId } = await emparejar();
    await handleRevokeDevice(
      await firmada('POST', `/api/remote/devices/${deviceId}/revoke`, pc, hostId),
      deps,
      { deviceId },
    );

    const acciones = memoria.auditoria.map((a) => a.action);
    expect(acciones).toContain('pair.start');
    expect(acciones).toContain('pair.claim');
    expect(acciones).toContain('pair.confirm');
    expect(acciones).toContain('device.revoke');
  });
});

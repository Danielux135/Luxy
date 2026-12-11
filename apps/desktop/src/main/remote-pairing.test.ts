// pruebas del coordinador de emparejamiento y del contraste con lo local.
//
// LO QUE SE PROTEGE: que el gateway deje de ser la unica fuente de verdad. Todo
// el diseno declara que el gateway no es de fiar, y sin anclar la clave del par
// en disco esa afirmacion era falsa despues del emparejamiento.
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { randomUUID } from 'node:crypto';
import {
  generateIdentity,
  toBase64Url,
  fingerprint,
  verifySignedRequest,
  hashBody,
} from '@luxy/remote-crypto';
import {
  RemoteIdentityStore,
  remoteIdentityPath,
  type EncryptionBackend,
  type PairedDevice,
} from './remote-identity.js';
import {
  PairingCoordinator,
  PairingError,
  checkDeviceDirectory,
  compareWithLocal,
  localDeviceLabels,
  describeDiscrepancy,
  type GatewayDeviceView,
} from './remote-pairing.js';
import { RemoteClient } from './remote-client.js';

function backendFalso(): EncryptionBackend {
  return {
    isEncryptionAvailable: () => true,
    encryptString: (p) => Buffer.from(p).reverse(),
    decryptString: (e) => Buffer.from(e).reverse().toString(),
  };
}

let raiz: string;
let store: RemoteIdentityStore;
const movil = generateIdentity();
const MOVIL_KEY = toBase64Url(movil.publicKey);
const DEVICE_ID = '44444444-4444-4444-8444-444444444444';

beforeEach(() => {
  raiz = mkdtempSync(join(tmpdir(), 'luxy-pairing-'));
  store = new RemoteIdentityStore(remoteIdentityPath(raiz), backendFalso());
  store.load();
});

afterEach(() => {
  rmSync(raiz, { recursive: true, force: true });
});

/** cliente falso con el flujo completo */
function clienteFalso(overrides: Partial<Record<string, unknown>> = {}) {
  return {
    startPairing: vi.fn(async () => ({
      code: '12345678',
      qrPayload: '{}',
      expiresAt: Date.now() + 180_000,
      hostDeviceId: 'host-1',
    })),
    pairingProgress: vi.fn(async () => ({
      state: 'claimed' as const,
      words: ['gato', 'luna', 'roble', 'sal'],
      claimantName: 'Daniel-phone',
      claimantKind: 'android',
      claimantPublicKey: MOVIL_KEY,
      deviceId: null,
    })),
    confirmPairing: vi.fn(async () => ({ paired: true, deviceId: DEVICE_ID })),
    ...overrides,
  } as unknown as RemoteClient;
}

describe('coordinador', () => {
  it('si cambia el anfitrión mientras vuelve la confirmación no guarda el par', async () => {
    let current = true;
    let reply!: (value: { paired: boolean; deviceId: string }) => void;
    const client = clienteFalso({ confirmPairing: () => new Promise(resolve => { reply = resolve; }) });
    const coordinator = new PairingCoordinator(client, store, () => current);
    await coordinator.invite();
    await coordinator.poll();
    const confirmed = coordinator.confirm(true);
    current = false;
    reply({ paired: true, deviceId: DEVICE_ID });
    await expect(confirmed).rejects.toThrow(/cambiado/);
    expect(store.listDevices()).toEqual([]);
  });
  it('comprueba la capacidad local antes de crear una invitación en el gateway', async () => {
    const client = clienteFalso();
    vi.spyOn(store, 'ensurePairingCapacity').mockImplementation(() => { throw Error('64 aparatos'); });
    await expect(new PairingCoordinator(client, store).invite()).rejects.toThrow(/64/);
    expect(client.startPairing).not.toHaveBeenCalled();
  });
  it('ANCLA la clave del movil en disco al confirmar', async () => {
    // sin esto, la unica fuente sobre "con quien estoy emparejado" era el
    // gateway, al que el diseno declara no confiable
    const coord = new PairingCoordinator(clienteFalso(), store);
    await coord.invite();
    await coord.poll();

    const resultado = await coord.confirm(true);

    expect(resultado.paired).toBe(true);
    const guardado = store.findDevice(DEVICE_ID);
    expect(guardado?.publicKey).toBe(MOVIL_KEY);
    expect(guardado?.fingerprint).toBe(fingerprint(movil.publicKey));
  });

  it.each(['desktop', 'web'] as const)('conserva el tipo %s y ancla cuando el host confirma primero', async (kind) => {
    const claimed = { state: 'claimed', words: ['gato', 'luna', 'roble', 'sal'], claimantName: 'Cliente',
      claimantKind: kind, claimantPublicKey: MOVIL_KEY, deviceId: null };
    const pairingProgress = vi.fn().mockResolvedValueOnce(claimed)
      .mockResolvedValueOnce({ ...claimed, state: 'confirmed', deviceId: DEVICE_ID });
    const coord = new PairingCoordinator(clienteFalso({ pairingProgress,
      confirmPairing: vi.fn(async () => ({ paired: false, deviceId: null })) }), store);
    await coord.invite();
    await coord.poll();
    expect(await coord.confirm(true)).toEqual({ paired: false, device: null });
    expect(store.listDevices()).toHaveLength(0);
    const result = await coord.poll();
    expect(result.device).toMatchObject({ id: DEVICE_ID, publicKey: MOVIL_KEY, kind, permissions: [] });
    expect((await coord.poll()).device).toEqual(result.device);
    expect(store.listDevices()).toHaveLength(1);
  });

  it('detecta sustitución tras aceptar las palabras y no ancla una confirmación unilateral', async () => {
    const claimed = { state: 'claimed', words: ['a', 'b', 'c', 'd'], claimantName: 'Cliente',
      claimantKind: 'web', claimantPublicKey: MOVIL_KEY, deviceId: null };
    const confirmed = { ...claimed, state: 'confirmed', deviceId: DEVICE_ID };
    const pairingProgress = vi.fn().mockResolvedValueOnce(confirmed).mockResolvedValueOnce(claimed)
      .mockResolvedValueOnce({ ...confirmed, claimantPublicKey: toBase64Url(generateIdentity().publicKey) });
    const coord = new PairingCoordinator(clienteFalso({ pairingProgress,
      confirmPairing: vi.fn(async () => ({ paired: false, deviceId: null })) }), store);
    await coord.invite();
    await expect(coord.poll()).rejects.toThrow(/confirmación local/);
    await coord.invite();
    await coord.poll();
    await coord.confirm(true);
    await expect(coord.poll()).rejects.toThrow(/cambió/);
    expect(store.listDevices()).toEqual([]);
  });

  it('no inventa un UUID si el gateway omite el identificador definitivo', async () => {
    const coord = new PairingCoordinator(clienteFalso({
      confirmPairing: vi.fn(async () => ({ paired: true, deviceId: null })) }), store);
    await coord.invite();
    await coord.poll();
    await expect(coord.confirm(true)).rejects.toThrow(/identificador/);
    expect(store.listDevices()).toEqual([]);
  });

  it('el anclaje SOBREVIVE al reinicio', async () => {
    const coord = new PairingCoordinator(clienteFalso(), store);
    await coord.invite();
    await coord.poll();
    await coord.confirm(true);

    const otro = new RemoteIdentityStore(remoteIdentityPath(raiz), backendFalso());
    otro.load();
    expect(otro.findDevice(DEVICE_ID)?.publicKey).toBe(MOVIL_KEY);
  });

  it('emparejar NO concede permisos ni desatendido', async () => {
    const coord = new PairingCoordinator(clienteFalso(), store);
    await coord.invite();
    await coord.poll();
    await coord.confirm(true);

    const guardado = store.findDevice(DEVICE_ID);
    expect(guardado?.permissions).toEqual([]);
    expect(guardado?.unattended).toBe(false);
  });

  it('rechazar NO ancla nada', async () => {
    const coord = new PairingCoordinator(
      clienteFalso({ confirmPairing: vi.fn(async () => ({ paired: false, deviceId: null })) }),
      store,
    );
    await coord.invite();
    await coord.poll();

    const resultado = await coord.confirm(false);
    expect(resultado.paired).toBe(false);
    expect(store.listDevices()).toHaveLength(0);
  });

  it('si el gateway falla al confirmar, NO queda nada anclado', async () => {
    // al reves quedaria un dispositivo local que el gateway no reconoce, y el
    // usuario lo veria en su lista sin poder conectarse nunca
    const coord = new PairingCoordinator(
      clienteFalso({
        confirmPairing: vi.fn(async () => {
          throw new Error('el gateway respondio 500');
        }),
      }),
      store,
    );
    await coord.invite();
    await coord.poll();

    await expect(coord.confirm(true)).rejects.toThrow();
    expect(store.listDevices()).toHaveLength(0);
  });

  it('no se puede confirmar sin que nadie haya reclamado', async () => {
    const coord = new PairingCoordinator(
      clienteFalso({
        pairingProgress: vi.fn(async () => ({
          state: 'waiting' as const,
          words: null,
          claimantName: null,
          claimantPublicKey: null,
          deviceId: null,
        })),
      }),
      store,
    );
    await coord.invite();
    await coord.poll();

    await expect(coord.confirm(true)).rejects.toThrow(PairingError);
  });

  it('no se puede confirmar sin invitacion abierta', async () => {
    const coord = new PairingCoordinator(clienteFalso(), store);
    await expect(coord.confirm(true)).rejects.toThrow(/no hay ningun emparejamiento/);
  });

  it('una clave de movil no canonica se rechaza en vez de anclarse', async () => {
    const coord = new PairingCoordinator(
      clienteFalso({
        pairingProgress: vi.fn(async () => ({
          state: 'claimed' as const,
          words: ['a', 'b', 'c', 'd'],
          claimantName: 'raro',
          claimantPublicKey: 'no-es-una-clave',
          deviceId: null,
        })),
      }),
      store,
    );
    await coord.invite();
    await expect(coord.poll()).rejects.toThrow(PairingError);
    expect(store.listDevices()).toHaveLength(0);
  });
});

// -----------------------------------------------------------------------------

describe('contraste con lo anclado en local', () => {
  function local(overrides: Partial<PairedDevice> = {}): PairedDevice {
    return {
      id: DEVICE_ID,
      name: 'Daniel-phone',
      kind: 'android',
      publicKey: MOVIL_KEY,
      fingerprint: fingerprint(movil.publicKey),
      pairedAt: new Date().toISOString(),
      lastSeenAt: null,
      permissions: ['view'],
      unattended: false,
      requireBiometrics: false,
      revokedAt: null,
      ...overrides,
    };
  }

  function remoto(overrides: Partial<GatewayDeviceView> = {}): GatewayDeviceView {
    return { id: DEVICE_ID, name: 'Daniel-phone', publicKey: MOVIL_KEY, revoked: false, ...overrides };
  }

  it('sin discrepancias no dice nada', () => {
    expect(compareWithLocal([remoto()], [local()])).toEqual([]);
  });

  it('DETECTA un dispositivo que el gateway se inventa', () => {
    // un gateway comprometido anuncia un movil que este ordenador nunca confirmo
    const discrepancias = compareWithLocal([remoto({ id: randomUUID(), name: 'no soy yo' })], []);
    expect(discrepancias).toHaveLength(1);
    expect(discrepancias[0]?.kind).toBe('unknown_device');
  });

  it('DETECTA que el gateway cambio la clave de un dispositivo real', () => {
    // el ataque directo contra el modelo: sustituir la identidad del movil por
    // una que controle el atacante, conservando el nombre y el id
    const impostor = generateIdentity();
    const discrepancias = compareWithLocal(
      [remoto({ publicKey: toBase64Url(impostor.publicKey) })],
      [local()],
    );

    expect(discrepancias).toHaveLength(1);
    expect(discrepancias[0]?.kind).toBe('key_mismatch');
    expect(describeDiscrepancy(discrepancias[0]!)).toContain('No te conectes');
  });

  it('DETECTA que el gateway resucita un dispositivo revocado aqui', () => {
    const discrepancias = compareWithLocal(
      [remoto({ revoked: false })],
      [local({ revokedAt: new Date().toISOString() })],
    );
    expect(discrepancias[0]?.kind).toBe('revoked_locally');
  });

  it('DETECTA que el gateway hizo desaparecer un dispositivo', () => {
    const discrepancias = compareWithLocal([], [local()]);
    expect(discrepancias[0]?.kind).toBe('missing_locally');
  });

  it('un revocado que el gateway tampoco menciona no es discrepancia', () => {
    const discrepancias = compareWithLocal([], [local({ revokedAt: new Date().toISOString() })]);
    expect(discrepancias).toEqual([]);
  });

  const hostId = randomUUID();
  const hostKey = toBase64Url(generateIdentity().publicKey);
  const self = { id: hostId, name: 'Casa', publicKey: hostKey, revoked: false };

  it('muestra la revocación remota pendiente con el nombre anclado y conserva la autoridad local', () => {
    const trusted = local();
    const before = structuredClone(trusted);
    const row = remoto({ name: 'Nombre del gateway', revoked: true });
    const result = checkDeviceDirectory({ self, devices: [row] }, hostId, hostKey, [trusted]);
    expect(result).toEqual([
      { kind: 'revoked_remotely', deviceId: trusted.id, name: trusted.name },
    ]);
    expect(describeDiscrepancy(result[0]!)).toContain('Cortar y dejar de recibir');
    expect(trusted).toEqual(before);
    expect(
      checkDeviceDirectory({ self, devices: [row] }, hostId, hostKey, [
        local({ revokedAt: 'hoy' }),
      ]),
    ).toEqual([]);
  });

  it('verifica la firma real del GET del host y contrasta una respuesta sin modificar el registro en disco', async () => {
    const original = local();
    store.addDevice(original);
    const gatewayUrl = 'https://gateway.invalid';
    const fetchImpl = vi.fn<typeof fetch>(async (url, init) => {
      const request = new Request(url, init);
      expect(request.url).toBe(gatewayUrl + '/api/remote/devices');
      expect(request.method).toBe('GET');
      expect(request.body).toBeNull();
      const headers = request.headers;
      const deviceId = headers.get('x-luxy-device');
      expect(deviceId).toBe(hostId);
      const signature = verifySignedRequest({
        headers: {
          deviceId,
          nonce: headers.get('x-luxy-nonce'),
          timestamp: Number(headers.get('x-luxy-timestamp')),
          signature: headers.get('x-luxy-signature'),
        },
        method: request.method,
        path: new URL(request.url).pathname,
        bodyHash: await hashBody(await request.text()),
        revoked: false,
        publicKey: store.publicKey(),
        nonceSeen: false,
      });
      expect(signature.ok).toBe(true);
      return Response.json({
        self: { ...self, publicKey: store.publicKeyBase64() },
        devices: [remoto({ revoked: true })],
      });
    });
    const client = new RemoteClient({
      identity: store,
      gatewayUrl,
      machineName: 'Casa',
      fetchImpl,
    });
    client.adoptHostDeviceId(hostId);
    const result = checkDeviceDirectory(
      await client.listDevices(),
      hostId,
      store.publicKeyBase64(),
      store.listDevices(),
    );
    expect(fetchImpl).toHaveBeenCalledOnce();
    expect(result.map((row) => row.kind)).toEqual(['revoked_remotely']);
    const reloaded = new RemoteIdentityStore(remoteIdentityPath(raiz), backendFalso());
    reloaded.load();
    expect(reloaded.listDevices()).toEqual([original]);
  });

  it('no reasigna por nombre ni muestra el nombre publicado de un aparato sin ancla', () => {
    const otro = remoto({
      id: randomUUID(),
      name: 'NO_PUBLICAR',
      publicKey: toBase64Url(generateIdentity().publicKey),
    });
    const localConIgualNombre = local({ name: otro.name });
    const result = checkDeviceDirectory({ self, devices: [otro] }, hostId, hostKey, [
      localConIgualNombre,
    ]);
    expect(result.map((d) => d.kind)).toEqual(['unknown_device', 'missing_locally']);
    expect(describeDiscrepancy(result[0]!)).not.toContain(otro.name);
  });

  it('desambigua las etiquetas locales después de limpiar saltos de línea y marcas bidireccionales', () => {
    const a = { id: '11111111-1111-4111-8111-1111aaaaaaaa', name: 'Casa\u202e' };
    const b = { id: '22222222-2222-4222-8222-2222aaaaaaaa', name: 'Casa\n' };
    const c = { id: randomUUID(), name: 'Móvil' };
    expect([...localDeviceLabels([a, b, c]).values()]).toEqual([
      'Casa (1aaaaaaaa)',
      'Casa (2aaaaaaaa)',
      'Móvil',
    ]);
  });

  it('reserva los nombres literales al generar etiquetas y mantiene la elección al reordenar', () => {
    const a = { id: '11111111-1111-4111-8111-1111aaaaaaaa', name: 'Casa' };
    const b = { id: '22222222-2222-4222-8222-2222bbbbbbbb', name: 'Casa' };
    const literal = { id: randomUUID(), name: 'Casa (aaaaaaaa)' };
    const otroLiteral = { id: randomUUID(), name: 'Casa (1aaaaaaaa)' };
    const devices = [a, b, literal, otroLiteral];
    const labels = localDeviceLabels(devices);
    expect(new Set(labels.values()).size).toBe(devices.length);
    expect(labels.get(b.id)).toBe('Casa (bbbbbbbb)');
    expect(labels.get(literal.id)).toBe(literal.name);
    expect(labels.get(otroLiteral.id)).toBe(otroLiteral.name);
    expect(localDeviceLabels([...devices].reverse())).toEqual(labels);
  });

  it.each([
    ['id de otro host', { self: { ...self, id: randomUUID() }, devices: [] }],
    ['clave de otro host', { self: { ...self, publicKey: MOVIL_KEY }, devices: [] }],
    ['host revocado', { self: { ...self, revoked: true }, devices: [] }],
    ['lista ausente', { self }],
    ['revocación sin tipo', { self, devices: [{ ...remoto(), revoked: 'false' }] }],
    ['UUID inválido', { self, devices: [{ ...remoto(), id: 'nombre' }] }],
    [
      'clave inválida',
      { self, devices: [{ ...remoto(), publicKey: Buffer.alloc(65).toString('base64url') }] },
    ],
    ['clave no canónica', { self, devices: [{ ...remoto(), publicKey: MOVIL_KEY + '=' }] }],
    [
      'UUID duplicado',
      {
        self,
        devices: [remoto(), remoto({ publicKey: toBase64Url(generateIdentity().publicKey) })],
      },
    ],
    ['clave repetida', { self, devices: [remoto(), remoto({ id: randomUUID() })] }],
    ['UUID del propio host', { self, devices: [remoto({ id: hostId })] }],
    ['clave del propio host', { self, devices: [remoto({ publicKey: hostKey })] }],
  ])('descarta el listado completo ante %s', (_reason, response) => {
    expect(() => checkDeviceDirectory(response, hostId, hostKey, [local()])).toThrow(PairingError);
  });

  it('cada discrepancia dice QUE HACER, no solo que pasa', () => {
    const casos = [
      compareWithLocal([remoto({ id: randomUUID() })], []),
      compareWithLocal([remoto({ publicKey: toBase64Url(generateIdentity().publicKey) })], [local()]),
      compareWithLocal([remoto()], [local({ revokedAt: new Date().toISOString() })]),
      compareWithLocal([], [local()]),
    ].flat();

    for (const caso of casos) {
      const texto = describeDiscrepancy(caso);
      expect(texto.length).toBeGreaterThan(40);
      expect(/revoca|vuelve a emparejar|no te conectes/i.test(texto)).toBe(true);
    }
  });
});

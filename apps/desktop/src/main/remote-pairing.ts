// Ancla en disco la clave cuyas palabras aceptó el usuario del host.
import { fingerprint, fromBase64Url, canonicalPublicKey } from '@luxy/remote-crypto';
import type { RemoteIdentityStore, PairedDevice } from './remote-identity.js';
import type { RemoteClient, PairingProgress } from './remote-client.js';

export class PairingError extends Error {
  constructor(
    message: string,
    readonly code: string,
  ) {
    super(message);
    this.name = 'PairingError';
  }
}

export interface PairingInvitationView {
  code: string;
  qrPayload: string;
  expiresAt: number;
}

export interface PairingPendingView {
  state: PairingProgress['state'];
  /** palabras que el usuario debe comparar con la pantalla del movil */
  words: string[] | null;
  claimantName: string | null;
  /** true cuando ya se puede pulsar "confirmar" */
  readyToConfirm: boolean;
  /** Anclaje completado, también cuando la otra parte confirma después. */
  device: PairedDevice | null;
}

interface ActivePairing {
  code: string;
  expiresAt: number;
  peer: Pick<PairedDevice, 'name' | 'publicKey' | 'kind'> | null;
  accepted: boolean;
  confirming: boolean;
  device: PairedDevice | null;
}

export class PairingCoordinator {
  private active: ActivePairing | null = null;
  private generation = 0;

  constructor(
    private readonly client: RemoteClient,
    private readonly identity: RemoteIdentityStore,
  ) {}

  async invite(): Promise<PairingInvitationView> {
    this.cancel();
    const generation = this.generation;
    const { code, qrPayload, expiresAt } = await this.client.startPairing();
    if (this.generation !== generation) throw new PairingError('la invitación ha cambiado', 'no_pairing');
    this.active = { code, expiresAt, peer: null, accepted: false, confirming: false, device: null };
    return { code, qrPayload, expiresAt };
  }

  async poll(): Promise<PairingPendingView> {
    const active = this.current();
    if (active.device !== null) return this.completed(active.device);
    const progress = await this.client.pairingProgress(active.code);
    this.requireActive(active);
    if (active.device !== null) return this.completed(active.device);
    if (progress.state === 'confirmed' && !active.accepted) {
      this.cancel();
      throw new PairingError('faltó la confirmación local', 'not_accepted');
    }
    if (progress.state === 'expired' || progress.state === 'rejected') {
      this.cancel();
      return { state: progress.state, words: null, claimantName: null, readyToConfirm: false, device: null };
    }
    if (active.peer !== null && (progress.claimantPublicKey !== active.peer.publicKey ||
        progress.claimantKind !== active.peer.kind)) {
      this.cancel();
      throw new PairingError('el dispositivo cambió después de mostrar sus palabras', 'peer_changed');
    }
    if (progress.state === 'claimed' || progress.state === 'confirmed') {
      const key = progress.claimantPublicKey;
      if (key === null || canonicalPublicKey(key) !== key || progress.words === null) {
        throw new PairingError('la clave del dispositivo no es válida', 'bad_key');
      }
      if (!progress.claimantKind) {
        throw new PairingError('el gateway no indica el tipo de dispositivo; actualiza el gateway', 'missing_kind');
      }
      active.peer ??= { publicKey: key, name: progress.claimantName ?? 'dispositivo', kind: progress.claimantKind };
    }
    if (progress.state === 'confirmed') {
      this.pin(active, progress.deviceId);
    }
    return {
      state: progress.state,
      words: progress.words,
      claimantName: active.peer?.name ?? null,
      readyToConfirm: progress.state === 'claimed' && !active.accepted && !active.confirming,
      device: active.device,
    };
  }

  async confirm(accepted: boolean): Promise<{ paired: boolean; device: PairedDevice | null }> {
    const active = this.current();
    if (active.device !== null) return { paired: true, device: active.device };
    if (!active.peer) throw new PairingError('todavía no ha reclamado ningún dispositivo', 'not_claimed');
    if (active.confirming) throw new PairingError('hay una confirmación en curso', 'in_progress');
    active.confirming = true;
    // Conservamos la decisión si se pierde la respuesta. El estado final permite recuperarla.
    active.accepted = accepted;
    try {
      const result = await this.client.confirmPairing(active.code, accepted, active.peer.publicKey);
      this.requireActive(active);
      if (!accepted) this.cancel();
      else if (result.paired) this.pin(active, result.deviceId);
      return { paired: active.device !== null, device: active.device };
    } finally {
      active.confirming = false;
    }
  }

  private completed(device: PairedDevice): PairingPendingView {
    return { state: 'confirmed', words: null, claimantName: device.name, readyToConfirm: false, device };
  }

  private pin(active: ActivePairing, id: string | null): void {
    if (active.device !== null) {
      if (id !== active.device.id) throw new PairingError('el identificador del dispositivo cambió', 'peer_changed');
      return;
    }
    if (!id || !active.peer) throw new PairingError('falta el identificador del dispositivo', 'bad_response');
    const device: PairedDevice = {
      ...active.peer,
      id,
      fingerprint: fingerprint(fromBase64Url(active.peer.publicKey)),
      pairedAt: new Date().toISOString(),
      lastSeenAt: null,
      permissions: [],
      unattended: false,
      requireBiometrics: false,
      revokedAt: null,
    };
    this.identity.addDevice(device);
    active.device = device;
  }

  private current(): ActivePairing {
    if (this.active === null) throw new PairingError('no hay ningun emparejamiento en curso', 'no_pairing');
    this.requireActive(this.active);
    return this.active;
  }

  private requireActive(active: ActivePairing): void {
    if (this.active !== active) throw new PairingError('la invitación ha cambiado', 'no_pairing');
    if (!active.device && Date.now() >= active.expiresAt) {
      this.cancel();
      throw new PairingError('el código ha caducado', 'expired');
    }
  }

  cancel(): void {
    this.active = null;
    this.generation++;
  }
}

// -----------------------------------------------------------------------------
// contraste con lo anclado en local
// -----------------------------------------------------------------------------

export type DeviceDiscrepancy =
  | { kind: 'unknown_device'; deviceId: string; name: string }
  | { kind: 'key_mismatch'; deviceId: string; name: string }
  | { kind: 'missing_locally'; deviceId: string; name: string }
  | { kind: 'revoked_locally'; deviceId: string; name: string };

export interface GatewayDeviceView {
  id: string;
  name: string;
  publicKey: string;
  revoked: boolean;
}

/**
 * contrasta la lista que devuelve el gateway con la anclada en disco.
 *
 * Esto es lo que convierte al gateway en un simple mensajero. Sin este contraste
 * podria: inventarse un dispositivo emparejado, cambiar la clave publica de uno
 * real por otra que el atacante controle, o hacer desaparecer uno revocado para
 * que el usuario crea que ya no tiene acceso.
 *
 * NO decide nada por su cuenta: devuelve las discrepancias para que la interfaz
 * las muestre. Un dispositivo que el gateway anuncia y que no esta anclado aqui
 * NO debe poder abrir una sesion, y eso lo aplica quien acepta la sesion.
 */
export function compareWithLocal(
  remotos: readonly GatewayDeviceView[],
  locales: readonly PairedDevice[],
): DeviceDiscrepancy[] {
  const porId = new Map(locales.map((d) => [d.id, d]));
  const discrepancias: DeviceDiscrepancy[] = [];

  for (const remoto of remotos) {
    const local = porId.get(remoto.id);

    if (local === undefined) {
      // el gateway anuncia un dispositivo que este ordenador nunca confirmo
      discrepancias.push({ kind: 'unknown_device', deviceId: remoto.id, name: remoto.name });
      continue;
    }

    if (local.publicKey !== remoto.publicKey) {
      // la clave cambio: o el gateway miente, o alguien sustituyo la identidad
      discrepancias.push({ kind: 'key_mismatch', deviceId: remoto.id, name: remoto.name });
      continue;
    }

    if (local.revokedAt !== null && !remoto.revoked) {
      // se revoco aqui pero el gateway lo da por activo
      discrepancias.push({ kind: 'revoked_locally', deviceId: remoto.id, name: remoto.name });
    }
  }

  // anclados aqui que el gateway ya no menciona
  const idsRemotos = new Set(remotos.map((r) => r.id));
  for (const local of locales) {
    if (local.revokedAt === null && !idsRemotos.has(local.id)) {
      discrepancias.push({ kind: 'missing_locally', deviceId: local.id, name: local.name });
    }
  }

  return discrepancias;
}

/** texto para la interfaz; cada discrepancia dice que hacer, no solo que pasa */
export function describeDiscrepancy(d: DeviceDiscrepancy): string {
  switch (d.kind) {
    case 'unknown_device':
      return `"${d.name}" aparece en el servidor pero este ordenador nunca lo confirmo. No podra conectarse. Si no lo reconoces, revocalo.`;
    case 'key_mismatch':
      return `la identidad de "${d.name}" NO coincide con la que se guardo al emparejar. No te conectes: vuelve a emparejarlo desde cero.`;
    case 'revoked_locally':
      return `"${d.name}" esta revocado en este ordenador pero el servidor lo da por activo. Revocalo de nuevo.`;
    case 'missing_locally':
      return `"${d.name}" esta emparejado en este ordenador pero el servidor no lo conoce, asi que no podra conectarse. Vuelve a emparejarlo, o revocalo si ya no lo usas.`;
  }
}

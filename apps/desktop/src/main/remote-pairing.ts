// Ancla en disco la clave cuyas palabras aceptó el usuario del host.
import { fingerprint, fromBase64Url, canonicalPublicKey } from '@luxy/remote-crypto';
import { z } from 'zod';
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
    private readonly contextCurrent: () => boolean = () => true,
  ) {}

  async invite(): Promise<PairingInvitationView> {
    this.cancel();
    this.identity.ensurePairingCapacity();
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
    if (!this.contextCurrent() || this.active !== active) throw new PairingError('la invitación ha cambiado', 'no_pairing');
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
  | { kind: 'revoked_locally'; deviceId: string; name: string }
  | { kind: 'revoked_remotely'; deviceId: string; name: string };

export interface GatewayDeviceView {
  id: string;
  name: string;
  publicKey: string;
  revoked: boolean;
}

const directoryDevice = z.object({
  id: z.string().uuid(),
  name: z.string().min(1).max(64),
  publicKey: z
    .string()
    .max(90)
    .refine((key) => canonicalPublicKey(key) === key),
  revoked: z.boolean(),
});
const directory = z.object({ self: directoryDevice, devices: z.array(directoryDevice) });

/** El GET incluye datos descriptivos adicionales. Sólo entran en la comparación las identidades verificadas. */
export function checkDeviceDirectory(
  raw: unknown,
  selfId: string,
  selfKey: string,
  local: readonly PairedDevice[],
) {
  const parsed = directory.safeParse(raw);
  if (
    !parsed.success ||
    parsed.data.self.id !== selfId ||
    parsed.data.self.publicKey !== selfKey ||
    parsed.data.self.revoked
  ) {
    throw new PairingError(
      'La lista no identifica a este host activo o contiene datos inválidos.',
      'bad_directory',
    );
  }
  const ids = new Set([selfId]);
  const keys = new Set([selfKey]);
  for (const peer of parsed.data.devices) {
    if (ids.has(peer.id) || keys.has(peer.publicKey))
      throw new PairingError('La lista contiene identidades repetidas.', 'bad_directory');
    ids.add(peer.id);
    keys.add(peer.publicKey);
  }
  return compareWithLocal(parsed.data.devices, local);
}

function cleanName(name: string): string {
  return name.replace(/[\p{Cc}\p{Cf}\p{Zl}\p{Zp}]/gu, ' ').trim() || 'Aparato';
}

/** Una etiqueta duplicada debe poder distinguirse en el informe y en la acción local. */
export function localDeviceLabels(
  devices: readonly Pick<PairedDevice, 'id' | 'name'>[],
): Map<string, string> {
  const groups = new Map<string, string[]>();
  for (const { id, name } of devices) {
    const label = cleanName(name);
    const group = groups.get(label);
    if (group) group.push(id);
    else groups.set(label, [id]);
  }
  const labels = new Map<string, string>();
  for (const [label, ids] of groups) {
    for (const id of ids) {
      if (ids.length === 1) {
        labels.set(id, label);
        continue;
      }
      let length = 8;
      while (
        length < id.length &&
        ids.some((other) => other !== id && other.slice(-length) === id.slice(-length))
      )
        length++;
      let suffix = id.slice(-length);
      // Un tercer aparato puede llamarse literalmente así, incluso con el UUID completo.
      while (groups.has(`${label} (${suffix})`)) {
        suffix = suffix.length < id.length ? id.slice(-suffix.length - 1) : '#' + suffix;
      }
      labels.set(id, `${label} (${suffix})`);
    }
  }
  return labels;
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
  const labels = localDeviceLabels(locales);

  for (const remoto of remotos) {
    const local = porId.get(remoto.id);

    if (local === undefined) {
      // el gateway anuncia un dispositivo que este ordenador nunca confirmo
      discrepancias.push({
        kind: 'unknown_device',
        deviceId: remoto.id,
        name: cleanName(remoto.name),
      });
      continue;
    }

    const name = labels.get(local.id) ?? cleanName(local.name);
    if (local.publicKey !== remoto.publicKey) {
      // la clave cambio: o el gateway miente, o alguien sustituyo la identidad
      discrepancias.push({ kind: 'key_mismatch', deviceId: local.id, name });
      continue;
    }

    if (local.revokedAt !== null && !remoto.revoked) {
      // se revoco aqui pero el gateway lo da por activo
      discrepancias.push({ kind: 'revoked_locally', deviceId: local.id, name });
    } else if (local.revokedAt === null && remoto.revoked) {
      discrepancias.push({ kind: 'revoked_remotely', deviceId: local.id, name });
    }
  }

  // anclados aqui que el gateway ya no menciona
  const idsRemotos = new Set(remotos.map((r) => r.id));
  for (const local of locales) {
    if (local.revokedAt === null && !idsRemotos.has(local.id)) {
      discrepancias.push({
        kind: 'missing_locally',
        deviceId: local.id,
        name: labels.get(local.id) ?? cleanName(local.name),
      });
    }
  }

  return discrepancias;
}

/** texto para la interfaz; cada discrepancia dice que hacer, no solo que pasa */
export function describeDiscrepancy(d: DeviceDiscrepancy): string {
  switch (d.kind) {
    case 'unknown_device':
      return (
        'El gateway anuncia un aparato sin clave emparejada en este PC (ID ' +
        d.deviceId +
        '). Comprueba de quién es. Sólo si lo reconoces, vuelve a emparejar ese aparato desde este PC.'
      );
    case 'key_mismatch':
      return (
        'La clave publicada para «' +
        d.name +
        '» difiere de la que aceptaste. No te conectes. Elige «Cortar y dejar de recibir» y revisa el emparejamiento.'
      );
    case 'revoked_locally':
      return (
        '«' +
        d.name +
        '» está revocado en este PC y figura activo en el gateway. Elige «Revocar un aparato o reintentar» para repetir su revocación.'
      );
    case 'revoked_remotely':
      return (
        '«' +
        d.name +
        '» figura revocado en el gateway y activo en el registro local. Si está conectado, elige «Cortar y dejar de recibir». Para revocarlo aquí, elige «Revocar un aparato o reintentar».'
      );
    case 'missing_locally':
      return (
        '«' +
        d.name +
        '» sigue en el registro local y falta en el gateway. Revisa el gateway configurado. Si ya no lo usas, elige «Revocar un aparato o reintentar».'
      );
  }
}

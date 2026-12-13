// identidad remota de ESTE ordenador, y los dispositivos que tiene emparejados.
//
// DONDE VIVE CADA COSA:
//
//   clave privada  -> cifrada con safeStorage (DPAPI en Windows), en disco local
//   clave publica  -> en claro, no es secreta
//   dispositivos   -> en claro: solo claves publicas, nombres y permisos
//
// La clave privada NUNCA sale de este archivo sin cifrar, NUNCA se sube al
// gateway y NUNCA se escribe en un log. Es la unica cosa que demuestra que este
// ordenador es este ordenador.
import { existsSync, mkdirSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { createHash, randomUUID } from 'node:crypto';
import { dirname, join } from 'node:path';
import { z } from 'zod';
import {
  generateIdentity,
  publicKeyOf,
  fingerprint,
  toBase64Url,
  fromBase64Url,
  isValidPublicKey,
  sign, verify,
  type Identity,
} from '@luxy/remote-crypto';
import { DEVICE_KINDS, type Capability } from '@luxy/remote-protocol';

const rememberedSchema = z.object({
  version: z.literal(1),
  grantId: z.string().uuid(),
  origin: z.string().url(),
  hostId: z.string().uuid(),
  hostKey: z.string().min(80).max(100),
  peerId: z.string().uuid(),
  peerKey: z.string().min(80).max(100),
  // Factor Hello del grant. Ausentes en una reconexión por sólo-clave (sin Hello):
  // el par se autentica con su clave ya emparejada, verificada en el canal.
  credentialId: z.string().min(1).max(1364).regex(/^[A-Za-z0-9_-]+$/).optional(),
  spki: z.string().min(1).max(256).regex(/^[A-Za-z0-9_-]+$/).optional(),
  permissions: z.array(z.enum(['view', 'control', 'audio'])).min(1).max(3),
  // Control de ventanas de administrador sin aceptación. Solo es true si en el
  // alta, con Luxy elevado, se confirmó físicamente ese permiso (D-118). Va
  // dentro de lo firmado, así que no se puede elevar un grant ya guardado. Sólo
  // se escribe cuando es true: una Luxy anterior no conoce el campo y, sin él,
  // sigue leyendo el archivo y reconociendo la firma de un permiso con Hello.
  elevatedControl: z.boolean().optional(),
  signature: z.string().regex(/^[A-Za-z0-9_-]{86}$/),
}).strict();
export type RememberedAccess = z.infer<typeof rememberedSchema>;
type GrantBody = Omit<RememberedAccess, 'signature'>;
const grantContext = 'luxy.local.remembered-access.v1';
function grantParts(g: GrantBody): string[] {
  return [String(g.version), g.grantId, g.origin, g.hostId, g.hostKey, g.peerId, g.peerKey,
    g.credentialId ?? '', g.spki ?? '', ...(g.elevatedControl === undefined ? [] : [String(g.elevatedControl)]),
    ...g.permissions];
}

/** lo minimo que hace falta de safeStorage, para poder probar sin Electron */
export interface EncryptionBackend {
  isEncryptionAvailable(): boolean;
  encryptString(plain: string): Buffer;
  decryptString(encrypted: Buffer): string;
}

export const pairedDeviceSchema = z.object({
  id: z.string().uuid(),
  name: z.string().min(1).max(64),
  kind: z.enum(DEVICE_KINDS),
  publicKey: z.string().min(80).max(100),
  fingerprint: z.string().length(64),
  pairedAt: z.string(),
  lastSeenAt: z.string().nullable().default(null),
  /** lo que este dispositivo puede pedir. Vacio = no puede hacer nada */
  permissions: z.array(z.string()).default([]),
  /**
   * acceso sin confirmacion local.
   *
   * DESACTIVADO POR DEFECTO, y a proposito: es la diferencia entre una
   * herramienta de control remoto y una puerta trasera. Se activa a mano, por
   * dispositivo, desde el ordenador.
   */
  unattended: z.boolean().default(false),
  remembered: rememberedSchema.optional(),
  /** exigir biometria en el movil antes de conectar */
  requireBiometrics: z.boolean().default(false),
  revokedAt: z.string().nullable().default(null),
});

export type PairedDevice = z.infer<typeof pairedDeviceSchema>;

const MAX_PAIRED_DEVICES = 64;
const storeSchema = z.object({
  version: z.literal(1),
  registration: z.object({ origin: z.string().url(), hostId: z.string().uuid() }).optional(),
  /** clave privada cifrada, en base64. Solo la puede abrir este usuario de Windows */
  encryptedPrivateKey: z.string().min(1),
  publicKey: z.string().min(80).max(100),
  devices: z.array(pairedDeviceSchema).max(MAX_PAIRED_DEVICES).default([]),
});

export class RemoteIdentityStore {
  private identity: Identity | null = null;
  private devices: PairedDevice[] = [];
  private publicKeyB64 = '';
  private readonly verifiedGrants = new WeakSet<RememberedAccess>();
  /** permisos ya retirados en memoria cuya retirada falta en el archivo principal */
  private readonly retiring = new Set<string>();
  private registration: { origin: string; hostId: string } | undefined;

  constructor(
    private readonly filePath: string,
    private readonly backend: EncryptionBackend,
  ) {}

  /**
   * carga la identidad, o la crea la primera vez.
   *
   * Si safeStorage no esta disponible NO se guarda la clave en claro como
   * alternativa: se falla. Una clave privada de control remoto en texto plano en
   * el disco es peor que no tener control remoto.
   */
  load(): void {
    if (!this.backend.isEncryptionAvailable()) {
      throw new Error(
        'el cifrado del sistema no esta disponible, asi que no se puede guardar la ' +
          'identidad remota de forma segura. Luxy no la guardara en claro.',
      );
    }

    if (!existsSync(this.filePath)) {
      this.create();
      return;
    }

    const parsed = storeSchema.safeParse(JSON.parse(readFileSync(this.filePath, 'utf8')));
    if (!parsed.success) {
      throw new Error('el almacen de identidad remota esta corrupto');
    }

    const privateKey = fromBase64Url(
      this.backend.decryptString(Buffer.from(parsed.data.encryptedPrivateKey, 'base64')),
    );
    const publicKey = publicKeyOf(privateKey);

    // la publica guardada tiene que coincidir con la derivada de la privada. Si
    // no, alguien manipulo el archivo, y seguir adelante significaria anunciar
    // una identidad que no se puede firmar.
    if (toBase64Url(publicKey) !== parsed.data.publicKey) {
      throw new Error('la identidad remota no es coherente: el archivo fue manipulado');
    }

    this.identity = { privateKey, publicKey };
    this.publicKeyB64 = parsed.data.publicKey;
    this.registration = parsed.data.registration;
    // Una marca sin borrar es una retirada que no llegó a este archivo: manda la marca.
    this.devices = parsed.data.devices.map((device) => {
      const grantId = device.remembered?.grantId;
      if (grantId === undefined || !existsSync(this.retiredMark(grantId))) return device;
      this.retiring.add(grantId);
      return { ...device, unattended: false, remembered: undefined };
    });
    this.settleRetirements();
  }

  private retiredMark(grantId: string): string {
    return this.filePath + '.retired-' + grantId;
  }

  /**
   * deja en disco las retiradas pendientes. Devuelve si sobrevivirán a un reinicio.
   *
   * Sustituir el archivo principal puede fallar mientras otro programa lo tiene
   * abierto, y al reabrir Luxy volvería a valer el permiso retirado. Por eso
   * antes se crea una marca aparte, que basta por sí sola.
   */
  settleRetirements(): boolean {
    if (this.retiring.size === 0) return true;
    let marked = true;
    for (const grantId of this.retiring) {
      try {
        writeFileSync(this.retiredMark(grantId), '', { mode: 0o600 });
      } catch {
        marked = false;
      }
    }
    try {
      this.persist();
      return true;
    } catch {
      return marked;
    }
  }

  private create(): void {
    const identity = generateIdentity();
    this.identity = identity;
    this.publicKeyB64 = toBase64Url(identity.publicKey);
    this.devices = [];
    this.persist();
  }

  private persist(devices = this.devices, registration = this.registration): void {
    if (this.identity === null) throw new Error('no hay identidad que guardar');

    mkdirSync(dirname(this.filePath), { recursive: true });
    const cifrada = this.backend
      .encryptString(toBase64Url(this.identity.privateKey))
      .toString('base64');

    const temporary = this.filePath + '.' + randomUUID() + '.tmp';
    const contents = JSON.stringify({
      version: 1,
      registration,
      encryptedPrivateKey: cifrada,
      publicKey: this.publicKeyB64,
      devices,
    }, null, 2);
    try {
      writeFileSync(temporary, contents, { encoding: 'utf8', mode: 0o600, flag: 'wx' });
      renameSync(temporary, this.filePath);
    } finally {
      rmSync(temporary, { force: true });
    }
    // this.devices ya no lleva los retirados, así que el archivo nuevo tampoco.
    for (const grantId of this.retiring) {
      try {
        rmSync(this.retiredMark(grantId), { force: true });
      } catch {
        /* una marca sobrante no afecta a nadie: cada permiso tiene su propio identificador */
      }
    }
    this.retiring.clear();
  }

  registeredHost(origin: string): string | null {
    return this.registration?.origin === origin ? this.registration.hostId : null;
  }

  rememberHost(origin: string, hostId: string): void {
    const registration = { origin, hostId: z.string().uuid().parse(hostId) };
    if (this.registration && (this.registration.origin !== origin || this.registration.hostId !== hostId)) {
      throw new Error('El registro del anfitrión no coincide con su identidad local.');
    }
    this.persist(this.devices, registration);
    this.registration = registration;
  }

  /** clave privada, solo para firmar. No se expone fuera del proceso principal */
  privateKey(): Uint8Array {
    if (this.identity === null) throw new Error('la identidad remota no esta cargada');
    return this.identity.privateKey;
  }

  publicKey(): Uint8Array {
    if (this.identity === null) throw new Error('la identidad remota no esta cargada');
    return this.identity.publicKey;
  }

  publicKeyBase64(): string {
    return this.publicKeyB64;
  }

  fingerprint(): string {
    return fingerprint(this.publicKey());
  }

  listDevices(): PairedDevice[] {
    return this.devices.map((device) => ({ ...device }));
  }

  /** solo los que pueden conectarse ahora mismo */
  activeDevices(): PairedDevice[] {
    return this.listDevices().filter((device) => device.revokedAt === null);
  }

  findDevice(id: string): PairedDevice | null {
    return this.devices.find((device) => device.id === id) ?? null;
  }

  ensurePairingCapacity(): void {
    if (this.devices.length >= MAX_PAIRED_DEVICES) {
      throw new Error('Se ha alcanzado el límite de 64 aparatos de este anfitrión.');
    }
  }

  /**
   * guarda un dispositivo emparejado.
   *
   * Se valida la clave publica contra la curva ANTES de guardarla: unos bytes
   * con la forma correcta pero fuera de la curva dejarian un emparejamiento que
   * nunca podria verificar una firma, y el fallo aparaceria mucho despues.
   */
  addDevice(device: PairedDevice): void {
    this.ensurePairingCapacity();
    if (!isValidPublicKey(fromBase64Url(device.publicKey))) {
      throw new Error('la clave publica del dispositivo no es valida');
    }
    if (this.devices.some((existing) => existing.publicKey === device.publicKey)) {
      throw new Error('ese dispositivo ya esta emparejado');
    }
    if (this.findDevice(device.id) !== null) throw new Error('ese identificador ya pertenece a otro dispositivo');
    const devices = [...this.devices, pairedDeviceSchema.parse(device)];
    this.persist(devices);
    this.devices = devices;
  }

  /**
   * revoca un dispositivo.
   *
   * NO se borra la fila: se marca. Borrarla dejaria sin rastro de que ese
   * dispositivo existio, y el registro de quien tuvo acceso y hasta cuando es
   * justo lo que hace falta despues de perder un movil.
   */
  revokeDevice(id: string, now = new Date()): boolean {
    const device = this.devices.find((entry) => entry.id === id);
    if (device === undefined || device.revokedAt !== null) return false;

    const devices = this.devices.map((entry) =>
      entry.id === id
        ? { ...entry, revokedAt: now.toISOString(), unattended: false, remembered: undefined, permissions: [] }
        : entry,
    );
    this.persist(devices);
    this.devices = devices;
    return true;
  }

  /** cambia los permisos de un dispositivo */
  setPermissions(id: string, permissions: readonly Capability[]): boolean {
    const device = this.devices.find((entry) => entry.id === id);
    if (device === undefined || device.revokedAt !== null) return false;

    const saved = this.rememberedAccess(id);
    const allowed = saved?.permissions.filter(p => permissions.includes(p));
    const remembered = saved && allowed?.includes('view')
      ? this.signGrant({ ...saved, permissions: allowed,
          elevatedControl: saved.elevatedControl && allowed.includes('control') ? true : undefined })
      : undefined;
    this.replaceDevice({ ...device, permissions: [...permissions], remembered,
      unattended: device.remembered ? !!remembered : device.unattended });
    return true;
  }

  private replaceDevice(device: PairedDevice): void {
    const devices = this.devices.map(current => current.id === device.id ? device : current);
    this.persist(devices);
    this.devices = devices;
  }

  private signGrant(grant: GrantBody): RememberedAccess {
    const signature = toBase64Url(sign(this.privateKey(), grantContext, grantParts(grant)));
    return rememberedSchema.parse({ ...grant, signature });
  }

  rememberedAccess(id: string): RememberedAccess | null {
    const device = this.findDevice(id);
    const saved = device?.remembered;
    if (!device || !saved || !device.unattended || device.revokedAt !== null ||
      saved.peerId !== device.id || saved.peerKey !== device.publicKey ||
      saved.hostKey !== this.publicKeyB64 || saved.hostId !== this.registration?.hostId ||
      saved.origin !== this.registration.origin || !saved.permissions.includes('view') ||
      !saved.permissions.every(p => device.permissions.includes(p))) return null;
    if (!this.verifiedGrants.has(saved)) {
      if (!verify(this.publicKey(), grantContext, grantParts(saved), fromBase64Url(saved.signature))) return null;
      Object.freeze(saved.permissions);
      Object.freeze(saved);
      this.verifiedGrants.add(saved);
    }
    return { ...saved, permissions: [...saved.permissions] };
  }

  rememberAccess(id: string, factor: { credentialId: string; spki: string } | null, grants: readonly Capability[],
    elevatedControl = false): void {
    const device = this.findDevice(id);
    const registration = this.registration;
    if (!registration || !device || device.revokedAt !== null || this.rememberedAccess(id) ||
      !grants.includes('view') || !grants.every(p => device.permissions.includes(p)))
      throw new Error('El permiso o la identidad del aparato han cambiado.');
    const permissions = grants.filter((p): p is 'view' | 'control' | 'audio' => p === 'view' || p === 'control' || p === 'audio');
    if (permissions.length !== grants.length) throw new Error('El permiso recordado sólo admite pantalla, control y sonido.');
    // El control de administrador sin aceptación no existe sin control corriente.
    const elevated = elevatedControl && permissions.includes('control');
    const remembered = this.signGrant({ version: 1, grantId: randomUUID(),
      ...registration, hostKey: this.publicKeyB64, peerId: id, peerKey: device.publicKey,
      ...(factor ? { credentialId: factor.credentialId, spki: factor.spki } : {}),
      ...(elevated ? { elevatedControl: true } : {}), permissions: [...new Set(permissions)] });
    // Sin factor Hello, la reconexión no pide biometría: autentica con la clave del par.
    this.replaceDevice({ ...device, remembered, unattended: true, requireBiometrics: factor !== null });
  }

  /**
   * activa o desactiva el acceso desatendido.
   *
   * Un dispositivo revocado no puede recuperarlo: hay que volver a emparejarlo.
   *
   * Retirar un permiso guardado vale desde ya aunque falle el disco; quien lo
   * retira consulta settleRetirements() para saber si ha quedado guardado.
   */
  setUnattended(id: string, enabled: boolean): boolean {
    const device = this.devices.find((entry) => entry.id === id);
    if (device === undefined || device.revokedAt !== null) return false;

    if (!enabled && device.remembered) {
      this.retiring.add(device.remembered.grantId);
      this.devices = this.devices.map((entry) =>
        entry.id === id ? { ...entry, unattended: false, remembered: undefined } : entry);
      this.settleRetirements();
      return true;
    }
    this.replaceDevice({ ...device, unattended: enabled, remembered: enabled ? device.remembered : undefined });
    return true;
  }

  rename(id: string, name: string): boolean {
    const device = this.devices.find((entry) => entry.id === id);
    if (device === undefined) return false;
    device.name = name.slice(0, 64);
    this.persist();
    return true;
  }

  markSeen(id: string, now = new Date()): void {
    const device = this.devices.find((entry) => entry.id === id);
    if (device === undefined) return;
    device.lastSeenAt = now.toISOString();
    this.persist();
  }
}

/** ruta del almacen dentro de los datos de usuario de Luxy */
export function remoteIdentityPath(userDataPath: string, origin?: string): string {
  const legacy = join(userDataPath, 'remote-identity.json');
  if (origin === undefined) return legacy;
  const url = new URL(origin);
  if (url.protocol !== 'https:' || url.origin !== origin) throw new Error('Origen del gateway no válido.');
  const profile = join(userDataPath, 'remote-identity-' + createHash('sha256').update(origin).digest('hex') + '.json');
  if (!existsSync(profile) && existsSync(legacy)) {
    const previous = storeSchema.parse(JSON.parse(readFileSync(legacy, 'utf8')));
    if (previous.registration?.origin === origin) return legacy;
  }
  return profile;
}

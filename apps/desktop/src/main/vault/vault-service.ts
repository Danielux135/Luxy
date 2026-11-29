// servicio de la boveda. Vive SOLO en el proceso principal.
//
// Es el unico objeto de todo Luxy que llega a tener la llave maestra en claro,
// y la tiene unicamente en memoria. Las reglas que lo gobiernan:
//
//   1. la llave maestra NUNCA se devuelve. Ni al renderer, ni al agente, ni a
//      otro modulo del main. Lo unico que sale son subclaves derivadas para un
//      dominio y un objeto concretos;
//   2. `status()` es lo unico que puede cruzar el IPC, y no contiene material
//      criptografico de ningun tipo;
//   3. al bloquear, la llave se sobreescribe y toda lectura posterior falla.
//      No es "ocultar la seccion": es no poder descifrar.
import {
  ARGON2_PARAMS,
  KEY_BYTES,
  VaultCryptoError,
  deriveAuthHash,
  deriveSubkey,
  deriveVaultId,
  generateMasterKey,
  generateRecoveryKey,
  isValidRecoveryKey,
  passwordCredentialsForMasterKey,
  randomBytes,
  registrationForMasterKey,
  toBase64Url,
  fromBase64Url,
  unwrapMasterKey,
  unwrapMasterKeyFromDevice,
  wipe,
  wrapMasterKey,
  wrapMasterKeyForDevice,
  type AccountPasswordCredentials,
  type AccountRegistration,
  type Argon2Params,
  type KeyDomain,
} from '@luxy/vault-crypto';
import {
  AUTO_LOCK_MINUTES,
  DEFAULT_AUTO_LOCK_MINUTES,
  createVaultKeyFile,
  findWrap,
  readVaultKeyFile,
  removeWrap,
  upsertWrap,
  writeVaultKeyFile,
  VaultFileError,
  type AutoLockMinutes,
  type VaultKeyFile,
} from './key-file.js';
import { existsSync, readdirSync, renameSync } from 'node:fs';
import { basename, dirname, join } from 'node:path';
import type { VaultLockReason, VaultUnlockVia } from '../../shared/vault-lock.js';
import { LOCAL_VAULT_CONFLICT } from '../../shared/vault-local-conflict.js';
import type { TrashAccessIssue } from '../../shared/trash-access.js';
import { SyncAnchorStore, syncAnchorFilePath } from './sync-anchor-store.js';

export { LOCAL_VAULT_CONFLICT };

/** hay algun archivo dentro, a cualquier profundidad */
function holdsAnyFile(directory: string): boolean {
  for (const entry of readdirSync(directory, { withFileTypes: true })) {
    if (entry.isFile()) return true;
    if (entry.isDirectory() && holdsAnyFile(join(directory, entry.name))) return true;
  }
  return false;
}

/**
 * tope de una espera del usuario, medido con el reloj de pared.
 *
 * Un turno local se corta a los 30 minutos (`LOCAL_TURN_TIMEOUT_MS`) y aqui se
 * le dan 5 de margen. Existe para que una espera que un fallo deje sin soltar no
 * apague el cierre automatico para siempre (`D-106`).
 */
export const MAX_USER_WAIT_MS = 35 * 60_000;

/**
 * que espera el usuario.
 *
 * Las tres mantienen abierta la boveda por inactividad. Win+L solo lo aplaza un
 * ENVIO suyo, que tiene dos tramos: `reply` mientras llega la respuesta y
 * `turn-image` mientras se genera la imagen de ese mismo turno, ya cobrada al
 * arrancar (`D-106`). Cada tramo con su tope. Generar o aprobar una imagen desde
 * el panel (`image`) no aplaza nada: la pidio mirando, puede repetirla, y la
 * llave no se queda en memoria con Windows bloqueado por ella.
 */
export type UserWaitKind = 'reply' | 'turn-image' | 'image';

/** lo que reciben quienes escuchan el cierre. Solo el hecho: enteros y un motivo */
export interface VaultLockEvent {
  reason: VaultLockReason;
  /** `false` si ya estaba cerrada: hay que seguir avisando, pero no es un cierre nuevo */
  wasUnlocked: boolean;
  /** cuanto estuvo abierta; `null` si no lo estaba */
  openMs: number | null;
  /** cuantas subclaves se derivaron desde que se abrio */
  derivations: number;
}

export class VaultError extends Error {
  constructor(
    message: string,
    readonly hint: string | null = null,
    readonly trashIssue?: TrashAccessIssue,
  ) {
    super(message);
    this.name = 'VaultError';
  }
}

/**
 * custodia de la llave del equipo.
 *
 * se inyecta en vez de usar SecretStore directamente para poder probar el
 * servicio sin Electron, igual que hace SecretStore con su cifrado.
 */
export interface DeviceKeyStore {
  get(): string | undefined;
  set(value: string): void;
  delete(): void;
}

/** lo unico que puede cruzar el IPC. Ni una llave, ni un sobre, ni una sal */
export interface VaultStatus {
  /** false mientras no exista bóveda en este equipo */
  configured: boolean;
  unlocked: boolean;
  /** que formas de abrirla hay configuradas */
  methods: { password: boolean; recovery: boolean; device: boolean };
  /** 0 significa que no se cierra sola */
  autoLockMinutes: number;
  /** milisegundos que quedan para el bloqueo automatico; null si no aplica */
  lockingInMs: number | null;
}

export interface VaultServiceOptions {
  /** inyectable para probar el bloqueo automatico sin esperar de verdad */
  now?: () => number;
  /**
   * coste de Argon2id. Por defecto el real (D-040).
   *
   * Se inyecta SOLO para las pruebas: con los parametros reales cada creacion
   * cuesta ~5 s y la suite entera se iria a varios minutos. Nadie debe pasarlo
   * en produccion, y una prueba verifica que el valor por defecto es el bueno.
   *
   * Bajarlo no debilita una boveda ya creada: cada envoltura guarda los suyos y
   * se abre con ellos.
   */
  argon2Params?: Argon2Params;
}

export class VaultService {
  private readonly lockListeners = new Set<(event: VaultLockEvent) => void>();
  private readonly unlockListeners = new Set<(via: VaultUnlockVia) => void>();

  private masterKey: Uint8Array | null = null;
  private sessionRevision = 0;
  private unlockMethod: VaultUnlockVia | null = null;
  private lastActivityAt = 0;
  /** cuando se abrio esta sesion; `null` con la boveda cerrada */
  private unlockedAt: number | null = null;
  /**
   * subclaves derivadas en esta sesion.
   *
   * Leer ya no cuenta como actividad (`D-106`), asi que un lector que se relea
   * solo deja de mantener viva la boveda sin que nadie lo vea. Este numero, en
   * la linea de cierre, es lo que lo delata.
   */
  private derivations = 0;
  /** esperas del usuario en curso, con cuando empezaron */
  private readonly userWaits = new Map<symbol, { startedAt: number; kind: UserWaitKind }>();
  private readonly now: () => number;
  private readonly argon2Params: Argon2Params;

  constructor(
    private readonly file: string,
    private readonly deviceKeys: DeviceKeyStore,
    options: VaultServiceOptions = {},
  ) {
    this.now = options.now ?? (() => Date.now());
    this.argon2Params = options.argon2Params ?? ARGON2_PARAMS;
  }

  // ---------------------------------------------------------------------------
  // estado
  // ---------------------------------------------------------------------------

  private contents(): VaultKeyFile | null {
    return readVaultKeyFile(this.file);
  }

  /**
   * subclaves derivadas desde que se abrio esta sesion, solo para medir
   * (`INV-LLAVE-001`).
   *
   * La linea de cierre da el total y nada mas, asi que no distinguia una rafaga
   * de un lector continuo, y una sesion que acaba sin `lock()` lo perdia. Con
   * esta cifra en las lineas de cada turno y de cada trabajo de fondo, restar
   * dos seguidas dice cuanto costo lo de en medio. Es solo LECTURA: no toca la
   * actividad ni el temporizador (`D-106`), y con la boveda cerrada vale 0.
   */
  get derivationCount(): number {
    return this.derivations;
  }

  status(): VaultStatus {
    let contents: VaultKeyFile | null = null;
    try {
      contents = this.contents();
    } catch (error) {
      // un archivo dañado no debe impedir que la aplicacion arranque: se
      // informa como "no configurada" y el error real sale al intentar abrirla
      if (!(error instanceof VaultFileError)) throw error;
    }

    return {
      configured: contents !== null,
      unlocked: this.isUnlocked(),
      methods: {
        password: contents !== null && findWrap(contents, 'password') !== undefined,
        recovery: contents !== null && findWrap(contents, 'recovery') !== undefined,
        device: contents !== null && findWrap(contents, 'device') !== undefined,
      },
      autoLockMinutes: this.autoLockMinutes(contents),
      lockingInMs: this.remainingLockMs(contents),
    };
  }

  /**
   * cuenta a la que pertenece la boveda de este equipo, si esta vinculada.
   *
   * se puede leer con la boveda cerrada: no es material criptografico, es la
   * etiqueta que dice de quien es el archivo.
   */
  boundAccount(): { email: string; vaultId: string } | null {
    try {
      return this.contents()?.account ?? null;
    } catch (error) {
      if (error instanceof VaultFileError) return null;
      throw error;
    }
  }

  isUnlocked(): boolean {
    return this.masterKey !== null;
  }

  /** una comprobación pendiente de contraseña no debe reabrir después de Win+L o de un cambio de sesión */
  guardSession(): () => void {
    const revision = this.sessionRevision;
    return () => {
      if (this.sessionRevision !== revision)
        throw new VaultError('La sesión de Privado ha cambiado. Vuelve a verificar tu identidad.');
    };
  }

  /** una sesión rápida de Windows no acredita a la persona ante la papelera */
  requirePersonalUnlock(): void {
    if (!this.isUnlocked() || this.unlockMethod === null || this.unlockMethod === 'device') {
      throw new VaultError('Confirma tu identidad con la contraseña o la clave de recuperación de Privado.', null, 'personal');
    }
  }

  /** minutos configurados; 0 significa que no se cierra sola */
  private autoLockMinutes(contents: VaultKeyFile | null): number {
    return contents?.settings.autoLockMinutes ?? DEFAULT_AUTO_LOCK_MINUTES;
  }

  private autoLockMs(contents: VaultKeyFile | null): number {
    return this.autoLockMinutes(contents) * 60_000;
  }

  private remainingLockMs(contents: VaultKeyFile | null): number | null {
    if (!this.isUnlocked()) return null;
    const limit = this.autoLockMs(contents);
    // sin bloqueo automatico no hay cuenta atras que mostrar
    if (limit === 0) return null;
    // mientras el espera una respuesta, la cuenta no corre: el limite empieza
    // cuando llega, y bajar hasta cero en pantalla seria anunciar un cierre que
    // no va a ocurrir
    if (this.activeUserWaits() > 0) return limit;
    return Math.max(0, this.lastActivityAt + limit - this.now());
  }

  /**
   * cambia el bloqueo automatico.
   *
   * exige la boveda abierta: si no, cualquiera que se siente delante podria
   * desactivarlo y dejarla abierta indefinidamente para la proxima vez.
   */
  setAutoLockMinutes(minutes: AutoLockMinutes): void {
    if (this.masterKey === null) {
      throw new VaultError('abre la boveda antes de cambiar su bloqueo automatico');
    }
    if (!AUTO_LOCK_MINUTES.includes(minutes)) {
      throw new VaultError('ese valor de bloqueo automatico no esta permitido');
    }
    const contents = this.requireContents();
    writeVaultKeyFile(this.file, { ...contents, settings: { autoLockMinutes: minutes } });
    this.touch();
  }

  // ---------------------------------------------------------------------------
  // creacion
  // ---------------------------------------------------------------------------

  /**
   * crea la boveda.
   *
   * devuelve la clave de recuperacion UNA sola vez. No se guarda en ningun
   * sitio en claro: si el usuario no la copia, deja de existir. Eso es
   * intencionado, y la interfaz debe decirlo antes de continuar.
   */
  async create(password: string): Promise<{ recoveryKey: string }> {
    if (this.contents() !== null) {
      throw new VaultError('ya existe una boveda en este equipo');
    }
    assertUsablePassword(password);

    const masterKey = generateMasterKey();
    const recoveryKey = generateRecoveryKey();
    try {
      const passwordWrap = await wrapMasterKey(masterKey, password, 'password', this.argon2Params);
      const recoveryWrap = await wrapMasterKey(
        masterKey,
        recoveryKey,
        'recovery',
        this.argon2Params,
      );
      writeVaultKeyFile(this.file, createVaultKeyFile([passwordWrap, recoveryWrap]));
      // se queda abierta: acabar de crearla y tener que escribir la contraseña
      // otra vez no aporta nada
      this.adopt(masterKey, 'create');
      return { recoveryKey };
    } catch (error) {
      wipe(masterKey);
      throw error;
    }
  }

  /**
   * abre la boveda con una llave maestra que llega de la cuenta.
   *
   * Es el cable que une los dos origenes de la misma llave. El servidor no
   * guarda la boveda de este equipo: guarda la llave maestra ENVUELTA, y quien
   * la abre es el cliente. Lo que hace este metodo es adoptar esa llave y
   * dejar en disco una copia local envuelta con la misma contraseña, para que
   * el siguiente arranque no dependa de la red.
   *
   * El archivo local pasa a ser una CACHE de la cuenta, no otra boveda: su
   * `vaultId` se deriva de la misma llave, asi que los dos origenes producen
   * el mismo identificador y la misma memoria descifrable.
   *
   * Si ya existia una boveda local de OTRA cuenta, no se pisa: el contenido
   * cifrado con la llave anterior quedaria ilegible sin aviso.
   */
  async adoptAccountKey(input: {
    masterKey: Uint8Array;
    /** ausente cuando se entro con la clave de recuperacion: no se conoce */
    password?: string;
    /** al registrarse, y al entrar con ella: envoltura local de recuperacion */
    recoveryKey?: string;
    account: { email: string; vaultId: string };
    /**
     * se entra en una cuenta que YA existia (no se crea). Con la carpeta de la
     * boveda vacia, este equipo es una replica desde ya (`SYNC-F1-07`)
     */
    joiningExistingAccount?: boolean;
  }, check = this.guardSession()): Promise<void> {
    if (input.masterKey.length !== KEY_BYTES) {
      throw new VaultError('la llave de la cuenta no es valida');
    }

    const existing = this.safeContents();
    if (existing !== null && existing.account !== undefined) {
      if (existing.account.vaultId !== input.account.vaultId) {
        throw new VaultError(
          'este equipo ya guarda la boveda de otra cuenta',
          `esta vinculado a ${existing.account.email}. Ciérrala y bórrala antes de usar otra.`,
        );
      }
    }
    // una boveda local SIN cuenta y con contenido no se pisa (`SYNC-F1-07`).
    // Hasta aqui se sustituia su vault.json por el de la cuenta: si la llave era
    // otra, todo lo que habia en la carpeta quedaba cifrado con una llave que ya
    // no estaba en ningun sitio. Solo se adopta si es la MISMA llave, y eso solo
    // se sabe con la boveda abierta
    if (existing !== null && existing.account === undefined && this.localContentExists()) {
      const sameKey =
        this.masterKey !== null && deriveVaultId(this.masterKey) === deriveVaultId(input.masterKey);
      if (!sameKey) throw new VaultError(LOCAL_VAULT_CONFLICT.message, LOCAL_VAULT_CONFLICT.hint);
    }

    if (input.password === undefined && input.recoveryKey === undefined) {
      throw new VaultError('no hay con que guardar la boveda en este equipo');
    }
    // se mira ANTES de escribir nada: despues la carpeta ya no estaria vacia
    const joinsAsReplica = input.joiningExistingAccount === true && !this.localContentExists();

    const wraps: unknown[] = [];
    if (input.password !== undefined) {
      wraps.push(
        await wrapMasterKey(input.masterKey, input.password, 'password', this.argon2Params),
      );
    }
    if (input.recoveryKey !== undefined) {
      wraps.push(
        await wrapMasterKey(input.masterKey, input.recoveryKey, 'recovery', this.argon2Params),
      );
    }

    // se conservan los ajustes y la envoltura de equipo de una cache anterior:
    // volver a entrar no deberia apagar el desbloqueo rapido ni el auto-cierre
    let contents = createVaultKeyFile(wraps, input.account);
    if (existing !== null) {
      contents = { ...contents, settings: existing.settings };
      const device = findWrap(existing, 'device');
      // la envoltura de equipo solo sirve si envuelve ESTA misma llave
      if (device !== undefined && existing.account?.vaultId === input.account.vaultId) {
        contents = upsertWrap(contents, device);
      }
      const recovery = findWrap(existing, 'recovery');
      if (recovery !== undefined && input.recoveryKey === undefined) {
        contents = upsertWrap(contents, recovery);
      }
      const password = findWrap(existing, 'password');
      if (password !== undefined && input.password === undefined) {
        contents = upsertWrap(contents, password);
      }
    }
    // un equipo que entra en una cuenta con la carpeta vacia es una replica: no
    // escribe turnos hasta tener las fichas y lo demas (F2), porque sin ellas
    // sellaria una memoria pobre que ganaria para siempre. Se apunta ANTES de
    // vault.json y fuera del estado sellado, para que no haya ningun momento en
    // que este equipo pueda escribir: ni antes de su primera pasada, ni despues
    // de perder ese estado (F1-R1-01). Si no se puede apuntar, no se entra
    check();
    const anchor = new SyncAnchorStore(syncAnchorFilePath(dirname(this.file)));
    if (joinsAsReplica) anchor.record('replica', 'account-login');
    try {
      writeVaultKeyFile(this.file, contents);
    } catch (error) {
      // sin vault.json no se ha entrado: el ancla recien apuntada se quita, o
      // una boveda local creada despues en esta carpeta naceria sin poder
      // escribir. La carpeta estaba vacia, asi que queda como estaba
      if (joinsAsReplica) anchor.remove();
      throw error;
    }
    this.adopt(input.masterKey, 'account');
  }

  /**
   * material con el que registrar en una cuenta la boveda que ya existe aqui.
   *
   * La llave maestra no sale: entra la contraseña y sale lo que el servidor
   * puede guardar sin poder abrirlo. Es lo que permite vincular una boveda
   * creada antes de que existieran las cuentas sin recifrar su contenido.
   */
  async accountRegistration(
    password: string,
    recoveryKey: string,
    params?: Argon2Params,
  ): Promise<AccountRegistration> {
    if (this.masterKey === null) {
      throw new VaultError('abre la boveda antes de vincularla a una cuenta');
    }
    assertUsablePassword(password);
    this.touch();
    return registrationForMasterKey(
      this.masterKey,
      password,
      recoveryKey,
      params ?? this.argon2Params,
    );
  }

  /**
   * la puerta de la contraseña, sola, para cambiarla en la cuenta.
   *
   * No toca la copia de recuperacion del servidor: la clave que el usuario
   * guardo en un papel sigue valiendo despues de cambiar la contraseña.
   */
  async accountPasswordCredentials(
    password: string,
    params?: Argon2Params,
  ): Promise<AccountPasswordCredentials> {
    if (this.masterKey === null) throw new VaultError('la boveda esta bloqueada');
    assertUsablePassword(password);
    this.touch();
    return passwordCredentialsForMasterKey(this.masterKey, password, params ?? this.argon2Params);
  }

  /**
   * sustituye la envoltura local de recuperacion.
   *
   * la usa vincular una boveda anterior a las cuentas: la clave de recuperacion
   * vieja se mostro una vez y ya no se conoce, asi que para poder subir una
   * copia de recuperacion al servidor hay que generar una nueva, y las dos
   * copias —la de aqui y la de alli— tienen que ser de la MISMA clave.
   */
  async rewrapLocalRecoveryKey(recoveryKey: string, params?: Argon2Params): Promise<void> {
    if (this.masterKey === null) throw new VaultError('la boveda esta bloqueada');
    const contents = this.requireContents();
    const renewed = await wrapMasterKey(
      this.masterKey,
      recoveryKey,
      'recovery',
      params ?? this.argon2Params,
    );
    writeVaultKeyFile(this.file, upsertWrap(contents, renewed));
    this.touch();
  }

  /**
   * comprueba una contraseña sin cambiar el estado de la boveda.
   *
   * Hace falta al vincular una boveda local a una cuenta: la envoltura que
   * sube tiene que abrirse con la MISMA contraseña que abre este equipo, o el
   * usuario acabaria con dos contraseñas distintas para la misma boveda sin
   * saberlo. Tener la boveda abierta no demuestra conocerla, igual que en
   * `changePassword`.
   */
  async verifyPassword(password: string): Promise<boolean> {
    const contents = this.requireContents();
    const wrap = findWrap(contents, 'password');
    if (wrap === undefined) throw new VaultError('esta boveda no se abre con contraseña');

    let candidate: Uint8Array | null = null;
    try {
      candidate = await unwrapMasterKey(wrap, password);
      return true;
    } catch (error) {
      if (error instanceof VaultCryptoError) return false;
      throw error;
    } finally {
      wipe(candidate);
    }
  }

  /**
   * prueba de que se conoce una contraseña, sin enviarla.
   *
   * Es la segunda vuelta de Argon2id sobre la llave maestra; el servidor la
   * compara con la que guarda. Sirve para demostrar la contraseña ACTUAL al
   * cambiarla, que es justo lo que no demuestra tener la boveda abierta.
   */
  async accountAuthHash(password: string, params: Argon2Params): Promise<string> {
    if (this.masterKey === null) throw new VaultError('la boveda esta bloqueada');
    this.touch();
    return deriveAuthHash(this.masterKey, password, params);
  }

  /**
   * sustituye la envoltura local por otra con la contraseña nueva.
   *
   * lo llama la cuenta DESPUES de que el servidor haya aceptado el cambio: si
   * se hiciera antes, un fallo de red dejaria este equipo abriendo con una
   * contraseña que ya no vale en ningun otro.
   */
  async rewrapLocalPassword(newPassword: string, params?: Argon2Params): Promise<void> {
    if (this.masterKey === null) throw new VaultError('la boveda esta bloqueada');
    assertUsablePassword(newPassword);
    const contents = this.requireContents();
    const renewed = await wrapMasterKey(
      this.masterKey,
      newPassword,
      'password',
      params ?? this.argon2Params,
    );
    writeVaultKeyFile(this.file, upsertWrap(contents, renewed));
    this.touch();
  }

  /** deja constancia de la cuenta en el archivo local, sin tocar las llaves */
  bindAccount(account: { email: string; vaultId: string }): void {
    const contents = this.requireContents();
    writeVaultKeyFile(this.file, { ...contents, account });
  }

  /** la carpeta de la boveda, al lado de vault.json */
  private vaultDirectory(): string {
    return join(dirname(this.file), 'vault');
  }

  /** la carpeta de la boveda tiene algun archivo: conversaciones, medios, fichas... */
  private localContentExists(): boolean {
    const directory = this.vaultDirectory();
    return existsSync(directory) && holdsAnyFile(directory);
  }

  /**
   * hay una boveda local sin cuenta y con contenido: entrar o crear una cuenta
   * aqui la pisaria. Se lee sin la llave.
   */
  hasUnlinkedLocalContent(): boolean {
    const existing = this.safeContents();
    return existing !== null && existing.account === undefined && this.localContentExists();
  }

  /**
   * aparta la boveda local sin cuenta: la RENOMBRA, nunca la borra.
   *
   * Es la salida que ofrece la negativa de `adoptAccountKey`. Primero se cierra
   * —lo que hubiera descifrado en memoria se va con el cierre—, despues se
   * renombra vault.json y por ultimo la carpeta. Si la carpeta no se puede
   * mover (un archivo abierto), vault.json vuelve a su sitio: una carpeta
   * apartada sin su llave al lado seria ilegible.
   *
   * Devuelve los nombres con que quedaron, sin la ruta.
   */
  setAsideLocalVault(now: Date = new Date()): { vaultFile: string; vaultDirectory: string | null } {
    const existing = this.safeContents();
    if (!existsSync(this.file)) throw new VaultError('no hay ninguna boveda local que apartar');
    if (existing?.account !== undefined) {
      throw new VaultError(
        'esta boveda ya pertenece a una cuenta',
        'no hace falta apartarla: entra en tu cuenta',
      );
    }
    if (this.isUnlocked()) this.lock('manual');

    const stamp = now.toISOString().replace(/[:.]/g, '-');
    const fileAside = `${this.file}.apartada-${stamp}`;
    const directory = this.vaultDirectory();
    const directoryAside = `${directory}-apartada-${stamp}`;
    if (existsSync(fileAside) || existsSync(directoryAside)) {
      throw new VaultError('ya hay una boveda apartada con esa fecha', 'espera un segundo y vuelve a intentarlo');
    }

    renameSync(this.file, fileAside);
    if (!existsSync(directory)) return { vaultFile: basename(fileAside), vaultDirectory: null };
    try {
      renameSync(directory, directoryAside);
    } catch {
      renameSync(fileAside, this.file);
      throw new VaultError(
        'no se ha podido apartar la carpeta de la boveda',
        'no se ha tocado nada. Cierra Luxy del todo y vuelve a intentarlo',
      );
    }
    return { vaultFile: basename(fileAside), vaultDirectory: basename(directoryAside) };
  }

  /** lee el archivo tratando uno dañado como inexistente */
  private safeContents(): VaultKeyFile | null {
    try {
      return this.contents();
    } catch (error) {
      if (error instanceof VaultFileError) return null;
      throw error;
    }
  }

  // ---------------------------------------------------------------------------
  // apertura y cierre
  // ---------------------------------------------------------------------------

  async unlock(password: string): Promise<void> {
    await this.unlockWith('password', password);
  }

  async unlockWithRecoveryKey(recoveryKey: string): Promise<void> {
    if (!isValidRecoveryKey(recoveryKey)) {
      throw new VaultError(
        'esa clave de recuperacion no tiene el formato correcto',
        'son ocho grupos de cuatro caracteres, por ejemplo ABCD-EFGH-...',
      );
    }
    await this.unlockWith('recovery', recoveryKey);
  }

  private async unlockWith(method: 'password' | 'recovery', secret: string): Promise<void> {
    const check = this.guardSession();
    const contents = this.requireContents();
    const wrap = findWrap(contents, method);
    if (wrap === undefined) {
      throw new VaultError(
        method === 'password'
          ? 'esta boveda no se abre con contraseña'
          : 'esta boveda no tiene clave de recuperacion',
      );
    }

    try {
      this.adopt(await unwrapMasterKey(wrap, secret), method, check);
    } catch (error) {
      if (error instanceof VaultCryptoError) {
        // no se distingue "contraseña incorrecta" de "archivo alterado": decirlo
        // ayudaria a quien este probando contraseñas
        throw new VaultError(
          method === 'password'
            ? 'contraseña incorrecta'
            : 'esa clave de recuperacion no abre esta boveda',
        );
      }
      throw error;
    }
  }

  /** desbloqueo rapido con la cuenta de Windows, si esta activado */
  async unlockWithDevice(): Promise<void> {
    const check = this.guardSession();
    const contents = this.requireContents();
    const wrap = findWrap(contents, 'device');
    const stored = this.deviceKeys.get();
    if (wrap === undefined || stored === undefined) {
      throw new VaultError(
        'este equipo no tiene activado el desbloqueo rapido',
        'abre la boveda con tu contraseña y activalo desde ajustes',
      );
    }

    const deviceKey = fromBase64Url(stored);
    try {
      this.adopt(await unwrapMasterKeyFromDevice(wrap, deviceKey), 'device', check);
    } catch (error) {
      if (error instanceof VaultCryptoError) {
        throw new VaultError(
          'el desbloqueo rapido de este equipo ya no es valido',
          'puede que se creara con otra cuenta de Windows. Abre con tu contraseña.',
        );
      }
      throw error;
    } finally {
      wipe(deviceKey);
    }
  }

  /**
   * avisa cuando la boveda se cierra, por el camino que sea.
   *
   * Lo necesita todo lo que mantenga contenido descifrado en memoria: una
   * boveda cerrada que siga teniendo su contenido accesible no esta cerrada.
   * Devuelve la funcion de baja.
   */
  onLock(listener: (event: VaultLockEvent) => void): () => void {
    this.lockListeners.add(listener);
    return () => this.lockListeners.delete(listener);
  }

  /** avisa cada vez que se abre, con la puerta por la que se abrio */
  onUnlock(listener: (via: VaultUnlockVia) => void): () => void {
    this.unlockListeners.add(listener);
    return () => this.unlockListeners.delete(listener);
  }

  /**
   * cierra la boveda.
   *
   * a partir de aqui los datos siguen en disco pero son indescifrables, tambien
   * para Luxy. Es la diferencia entre esconder una seccion y no poder leerla.
   *
   * El motivo es obligatorio para que el compilador encuentre cada sitio que
   * cierra: con un valor por defecto, salir de Luxy se habria registrado como un
   * cierre a mano.
   */
  lock(reason: VaultLockReason): void {
    this.sessionRevision += 1;
    const wasUnlocked = this.masterKey !== null;
    // se mide ANTES de borrar: despues ya no queda de cuando se abrio
    const event: VaultLockEvent = {
      reason,
      wasUnlocked,
      openMs:
        wasUnlocked && this.unlockedAt !== null ? Math.max(0, this.now() - this.unlockedAt) : null,
      derivations: wasUnlocked ? this.derivations : 0,
    };
    wipe(this.masterKey);
    this.masterKey = null;
    this.unlockMethod = null;
    this.lastActivityAt = 0;
    this.unlockedAt = null;
    this.derivations = 0;
    // una espera de esta sesion no puede mantener abierta la siguiente
    this.userWaits.clear();
    // se avisa DESDE AQUI y no desde cada sitio que cierra, porque cerrar
    // ocurre por muchos caminos y olvidar uno dejaria contenido descifrado en
    // memoria con la boveda cerrada. Se avisa a TODOS aunque uno falle: si el
    // del registro lanzara, los que vacian la memoria no se enteraban
    let failure: unknown = null;
    for (const listener of this.lockListeners) {
      try {
        listener(event);
      } catch (error) {
        failure ??= error;
      }
    }
    if (failure !== null) throw failure;
  }

  private adopt(masterKey: Uint8Array, via: VaultUnlockVia, check?: () => void): void {
    try { check?.(); } catch (error) {
      wipe(masterKey);
      throw error;
    }
    this.sessionRevision += 1;
    // si ya habia una abierta, la anterior se borra en vez de quedar suelta
    wipe(this.masterKey);
    this.masterKey = masterKey;
    this.unlockMethod = via;
    this.unlockedAt = this.now();
    this.derivations = 0;
    this.touch();
    // un oyente que falle no puede tumbar la apertura: `create` borra la llave
    // si algo lanza despues de adoptarla, y quedaria una boveda «abierta» con
    // una llave a ceros
    for (const listener of this.unlockListeners) {
      try {
        listener(via);
      } catch {
        // el oyente es el registro; perder una linea es mejor que la llave
      }
    }
  }

  private requireContents(): VaultKeyFile {
    const contents = this.contents();
    if (contents === null) {
      throw new VaultError('todavia no hay una boveda en este equipo');
    }
    return contents;
  }

  // ---------------------------------------------------------------------------
  // bloqueo automatico
  // ---------------------------------------------------------------------------

  /**
   * marca que hay alguien delante.
   *
   * NINGUNA lectura lo llama (`D-106`). Hasta el 25/09 lo hacia `subkeyFor`, la
   * unica puerta a cualquier contenido, y la propia pantalla, al releerse sola,
   * mantenia la boveda abierta hora y media sin nadie delante. Lo llaman abrir,
   * la presencia real en la pantalla Privado, las operaciones de cuenta que pide
   * el y el final de una espera suya.
   */
  touch(): void {
    if (this.isUnlocked()) this.lastActivityAt = this.now();
  }

  /**
   * el usuario espera algo que pidio el: una respuesta, una imagen.
   *
   * Mientras dure, la boveda no se cierra por inactividad: un modelo puede
   * tardar minutos, y quedarse mirando la pantalla sin tocarla no es irse. El
   * trabajo de fondo no la usa nunca. Soltarla cuenta como actividad, asi que
   * el limite empieza cuando llega lo que esperaba. Devuelve la funcion que la
   * suelta, y soltarla dos veces no hace nada.
   */
  beginUserWait(kind: UserWaitKind): () => void {
    // con la boveda cerrada no hay nada que mantener abierto, y guardarla haria
    // que la espera sobreviviera a la apertura siguiente
    if (!this.isUnlocked()) return () => undefined;
    const token = Symbol('espera');
    this.userWaits.set(token, { startedAt: this.now(), kind });
    return () => {
      // si se cerro entre medias, la espera ya no existe y no hay nada que tocar
      if (this.userWaits.delete(token)) this.touch();
    };
  }

  /**
   * esperas en curso; una de mas de `MAX_USER_WAIT_MS` ya no cuenta. Con `kind`,
   * solo las de esa clase: Win+L solo se aplaza por los dos tramos de un envio
   */
  activeUserWaits(kind?: UserWaitKind): number {
    const now = this.now();
    let active = 0;
    for (const wait of this.userWaits.values()) {
      if (kind !== undefined && wait.kind !== kind) continue;
      if (now - wait.startedAt < MAX_USER_WAIT_MS) active += 1;
    }
    return active;
  }

  /**
   * cierra la boveda si paso el tiempo de inactividad.
   *
   * se comprueba por reloj y no con un temporizador porque un temporizador no
   * se entera de que el equipo estuvo suspendido: al despertar seguiria
   * pendiente, y la boveda habria quedado abierta toda la noche.
   */
  tickAutoLock(): boolean {
    if (!this.isUnlocked()) return false;
    let contents: VaultKeyFile | null = null;
    try {
      contents = this.contents();
    } catch {
      // si el archivo no se puede leer se aplica el valor por defecto: quedarse
      // sin cerrar por un archivo dañado seria el peor fallo posible aqui
    }
    const limit = this.autoLockMs(contents);
    if (limit === 0) return false;
    // esperando una respuesta suya no esta inactivo. Tiene tope: ver
    // `activeUserWaits`
    if (this.activeUserWaits() > 0) return false;
    if (this.now() - this.lastActivityAt < limit) return false;
    this.lock('inactividad');
    return true;
  }

  // ---------------------------------------------------------------------------
  // material de trabajo
  // ---------------------------------------------------------------------------

  /**
   * la UNICA forma de obtener material criptografico de la boveda.
   *
   * devuelve una subclave derivada, jamas la llave maestra. Quien la reciba no
   * puede llegar desde ella a otras subclaves ni a la maestra: HKDF no se
   * invierte. Y esto sigue siendo del proceso principal: no cruza el IPC.
   */
  /**
   * identificador publico de esta boveda.
   *
   * Es lo unico derivado de la llave maestra que SI puede salir del equipo: se
   * obtiene con HKDF, que no se invierte, asi que el servidor puede agruparlo
   * sin aprender nada de la llave. Ver `deriveVaultId`.
   *
   * Exige la boveda abierta, como todo lo demas: sin llave no hay identificador
   * que derivar.
   */
  vaultId(): string {
    if (this.masterKey === null) {
      throw new VaultError('la boveda esta bloqueada');
    }
    return deriveVaultId(this.masterKey);
  }

  subkeyFor(domain: KeyDomain, context = ''): Uint8Array {
    if (this.masterKey === null) {
      throw new VaultError(
        'la boveda esta bloqueada',
        'introduce tu contraseña para volver a abrirla',
      );
    }
    // usar la llave NO es actividad (`D-106`): la pantalla, el catalogo y la
    // sincronizacion leen solos, y cualquier lector periodico apagaba el cierre
    // automatico en silencio. Solo se cuenta, para que el registro lo delate
    this.derivations += 1;
    return deriveSubkey(this.masterKey, domain, context);
  }

  // ---------------------------------------------------------------------------
  // gestion de metodos de apertura
  // ---------------------------------------------------------------------------

  /**
   * activa el desbloqueo rapido de este equipo.
   *
   * genera una llave aleatoria, la guarda en el almacen cifrado del sistema
   * (DPAPI, atado a la cuenta de Windows) y envuelve con ella la maestra.
   * Exige la boveda abierta: no se puede activar sin demostrar acceso.
   */
  async enableDeviceUnlock(): Promise<void> {
    if (this.masterKey === null) {
      throw new VaultError('abre la boveda antes de activar el desbloqueo rapido');
    }
    const contents = this.requireContents();

    const deviceKey = randomBytes(KEY_BYTES);
    try {
      const wrap = await wrapMasterKeyForDevice(this.masterKey, deviceKey);
      // primero el secreto y luego el archivo: si falla el segundo paso queda
      // una llave huerfana e inofensiva, no una envoltura que nada puede abrir
      this.deviceKeys.set(toBase64Url(deviceKey));
      writeVaultKeyFile(this.file, upsertWrap(contents, wrap));
    } finally {
      wipe(deviceKey);
    }
  }

  /** desactiva el desbloqueo rapido. la contraseña sigue funcionando */
  disableDeviceUnlock(): void {
    const contents = this.contents();
    if (contents !== null && findWrap(contents, 'device') !== undefined) {
      writeVaultKeyFile(this.file, removeWrap(contents, 'device'));
    }
    this.deviceKeys.delete();
  }

  /**
   * cambia la contraseña sin recifrar la boveda.
   *
   * exige la actual, aunque la boveda este abierta: tener la sesion abierta no
   * es lo mismo que demostrar que conoces la contraseña, y quien se siente
   * delante de un equipo desatendido no deberia poder cambiarla.
   */
  async changePassword(currentPassword: string, newPassword: string): Promise<void> {
    assertUsablePassword(newPassword);
    const contents = this.requireContents();
    if (contents.account !== undefined) {
      // cambiarla solo aqui dejaria el equipo abriendo con una contraseña que
      // el servidor no conoce: desde otro equipo seguiria valiendo la vieja
      throw new VaultError(
        'esta boveda pertenece a una cuenta',
        'cambia la contraseña de la cuenta: se aplica a todos tus equipos',
      );
    }
    const wrap = findWrap(contents, 'password');
    if (wrap === undefined) throw new VaultError('esta boveda no se abre con contraseña');

    let masterKey: Uint8Array | null = null;
    try {
      masterKey = await unwrapMasterKey(wrap, currentPassword);
      const renewed = await wrapMasterKey(masterKey, newPassword, 'password', this.argon2Params);
      writeVaultKeyFile(this.file, upsertWrap(contents, renewed));
    } catch (error) {
      if (error instanceof VaultCryptoError) throw new VaultError('contraseña incorrecta');
      throw error;
    } finally {
      wipe(masterKey);
    }
  }
}

/** requisito minimo de contraseña, en el unico sitio donde se decide */
export const MIN_PASSWORD_LENGTH = 10;

function assertUsablePassword(password: string): void {
  if (password.length < MIN_PASSWORD_LENGTH) {
    throw new VaultError(
      `la contraseña debe tener al menos ${MIN_PASSWORD_LENGTH} caracteres`,
      'una frase de varias palabras es mas facil de recordar y mas dificil de adivinar',
    );
  }
}

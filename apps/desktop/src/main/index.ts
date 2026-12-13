// proceso principal de Luxy Desktop.
//
// orden de arranque: instancia unica -> app lista -> CSP -> agente -> ventana y
// bandeja. Nada de esto abre una consola: cerrar la ventana deja Luxy en la
// bandeja y solo "Salir completamente" termina de verdad.
import {
  app,
  BrowserWindow,
  dialog,
  ipcMain,
  powerMonitor,
  safeStorage,
  screen,
  shell,
} from 'electron';
import { shouldShowDesktopNotification } from './notification-policy.js';
import { join } from 'node:path';
import { offerLocalAddresses } from './local-addresses.js';
import { IslandHost } from './island/host.js';
import { bindIslandWindow, readIslandWindow } from './island/capture.js';
import { createIslandCommands } from './island/command.js';
import { resolveStoredConfig } from '@luxy/shared';
import { AgentController, resolveAgentEntry } from './agent-controller.js';
import { AgentLogger } from '@luxy/agent/dist/logger.js';
import { ConfigStore, configFilePathFor } from './config-store.js';
import { MACHINE_TOKEN_SECRET, SecretStore, createSafeStorageBackend } from './secure-storage.js';
import { VaultService } from './vault/vault-service.js';
import { VaultLockCoordinator } from './vault/vault-lock-coordinator.js';
import { VaultAccountManager } from './vault/account-manager.js';
import { vaultFilePathFor } from './vault/key-file.js';
import {
  PrivateConversationStore,
  conversationsDirectory,
} from './vault/conversation-store.js';
import { PrivateMemory } from './vault/private-memory.js';
import { MemoryPreferences, memoryPreferencesPath } from './vault/memory-preferences.js';
import { CatalogStore, catalogFilePath } from './vault/catalog-store.js';
import { RelationStore, relationFilePath } from './vault/relation-store.js';
import {
  ConversationOwnerStore,
  conversationOwnersFilePath,
} from './vault/conversation-owner-store.js';
import { RecapStore, recapFilePath } from './vault/recap-store.js';
import { MemoryRelinkStore, memoryRelinkFilePath } from './vault/memory-relink-store.js';
import { SyncStateStore, syncStateFilePath } from './vault/sync-state-store.js';
import { SyncDeletedStore, syncDeletedFilePath } from './vault/sync-deleted-store.js';
import { SyncTrashHolds } from './vault/sync-trash-holds.js';
import { SyncAnchorStore, syncAnchorFilePath } from './vault/sync-anchor-store.js';
import { ImageAttemptStore, imageAttemptsDirectory } from './vault/image-attempt-store.js';
import { PrivateMediaStore, mediaIndexDirectory } from './vault/media-store.js';
import { VaultCharacterStore, charactersFilePath } from './vault/character-store.js';
import { LocalBlobStore, mediaDirectory } from './vault/blob-store.js';
import { VAULT_DEVICE_SECRET, VAULT_SESSION_SECRET } from '../shared/channels.js';
import { registerIpcHandlers, unregisterIpcHandlers } from './ipc/handlers.js';
import { LuxyTray } from './tray.js';
import { applyContentSecurityPolicy, createMainWindow, revealWindow } from './windows.js';
import { IPC_EVENT } from '../shared/ipc.js';
import { motionPatternMenu } from './remote-host/motion-pattern-window.js';
import { RemoteViewerWindow } from './remote-viewer-window.js';
import { readPackagedViewerOrigin, RemoteViewerLauncher, requestedDesktopWindow } from './remote-viewer-launcher.js';
import { HostStartupDiagnostics } from './remote-host/startup-diagnostics.js';
import { createWindowsDesktopStatus } from './remote-host/windows-desktop-status.js';
import { DirectAccess } from './remote-host/direct-access.js';
import { AttendedReceiver } from './remote-host/attended-receiver.js';
import { BorderlessHost } from './remote-host/borderless-host.js';
import { CaptureHost } from './remote-host/capture-window.js';
import { SessionHostSlot } from './remote-host/session-host.js';
import type { AgentEvent, AgentHostStatus } from '@luxy/shared';

const isDev = !app.isPackaged;
/** electron-vite publica aqui la URL del servidor de desarrollo */
const rendererUrl = process.env['ELECTRON_RENDERER_URL'];
/** el autoarranque con Windows pasa este argumento: solo bandeja, sin ventana */
const startHidden = process.argv.includes('--hidden');
const isWindowsPortable = process.platform === 'win32' && app.isPackaged && !!process.env['PORTABLE_EXECUTABLE_FILE'];
const launchRequest = { openPortableViewer: isWindowsPortable && !startHidden, startHidden };
const distributionOrigin = isWindowsPortable ? readPackagedViewerOrigin(process.resourcesPath) : null;
let initialWindow = requestedDesktopWindow(process.argv, launchRequest);

let mainWindow: BrowserWindow | null = null;
let island: IslandHost | null = null;
let tray: LuxyTray | null = null;
let controller: AgentController | null = null;
let configStore: ConfigStore | null = null;
let secretStore: SecretStore | null = null;
let vault: VaultService | null = null;
let vaultAccounts: VaultAccountManager | null = null;
let vaultCharacters: VaultCharacterStore | null = null;
let privateConversations: PrivateConversationStore | null = null;
let conversationOwners: ConversationOwnerStore | null = null;
let privateMemory: PrivateMemory | null = null;
let memoryPreferences: MemoryPreferences | null = null;
let catalogs: CatalogStore | null = null;
let relations: RelationStore | null = null;
let recaps: RecapStore | null = null;
let imageAttempts: ImageAttemptStore | null = null;
let privateMedia: PrivateMediaStore | null = null;
let vaultLocks: VaultLockCoordinator | null = null;
let captureHost: CaptureHost | null = null;
const remoteSessions = new SessionHostSlot();
let remoteReceiver: AttendedReceiver | null = null;
let startupDiagnostics: HostStartupDiagnostics | undefined;
let remoteViewer: RemoteViewerLauncher | null = null;
const stopRemoteOnLock = (): void => remoteReceiver?.lock();
const stopRemoteOnSuspend = (): void => remoteReceiver?.lock('system_suspend');
const allowAttendedRemote = (): void => remoteReceiver?.unlock();
const onRemoteResume = (): void => remoteReceiver?.resume();
/** distingue ocultar la ventana de salir de verdad */
let quitting = false;
let readyToQuit = false;

const onDisplaysChanged = (): void => {
  void remoteSessions.displaysChanged().catch((error: unknown) => {
    log('no se pudieron actualizar los monitores de la sesion remota', {
      error: String(error),
    });
  });
};

// una sola instancia: dos agentes de la misma maquina se pisarian los worktrees
// y competirian por los mismos trabajos
if (!app.requestSingleInstanceLock(launchRequest)) {
  app.quit();
} else {
  app.on('second-instance', (_event, args, _cwd, data) => {
    const target = requestedDesktopWindow(args, data);
    if (target === 'hidden') return;
    if (mainWindow === null) initialWindow = target;
    else if (target === 'viewer' && hasViewerConfiguration()) openViewerFromDesktop();
    else revealWindow(mainWindow);
  });
  void bootstrap();
}

/** carpeta de datos de Luxy, la misma que usa la CLI */
function luxyDataDir(): string {
  const localAppData = process.env['LOCALAPPDATA'];
  if (localAppData !== undefined && localAppData.length > 0) return join(localAppData, 'Luxy');
  return join(app.getPath('userData'), 'data');
}

function logsDirectory(): string {
  return join(luxyDataDir(), 'logs');
}

/** la misma raiz que usa el agente para escribir artefactos */
function artifactsDirectory(): string {
  return join(luxyDataDir(), 'artifacts');
}

/** la misma raiz que usa el agente para crear worktrees aislados */
function worktreesDirectory(): string {
  return join(luxyDataDir(), 'worktrees');
}

/** catalogos reales leidos de cada pasarela, con su fecha */
function catalogDirectory(): string {
  return join(luxyDataDir(), 'catalog');
}

/** carpeta de configuracion: la misma que usa la CLI */
function luxyConfigDir(): string {
  const appData = process.env['APPDATA'];
  if (appData !== undefined && appData.length > 0) return join(appData, 'Luxy');
  return app.getPath('userData');
}

/**
 * archivos en claro que pueden contener secretos de versiones anteriores.
 *
 * la lista es cerrada a proposito: el canal de borrado solo acepta rutas que
 * esten aqui, para que el renderer no pueda pedir borrar un archivo cualquiera.
 */
function migrationCandidateFiles(): string[] {
  const candidates = [join(app.getAppPath(), '..', '..', '..', '.env.providers')];
  const home = app.getPath('home');
  candidates.push(join(home, '.luxy', '.env.providers'));
  return candidates;
}

/**
 * carga configuracion y secretos y se los pasa al agente.
 *
 * es lo que hace que el proceso del agente exista de verdad: sin esto el
 * controlador nunca tendria configuracion que darle.
 */
async function reconfigureAgent(): Promise<void> {
  await remoteViewer?.configChanged();
  await remoteReceiver?.changedConfig();
  if (controller === null || configStore === null || secretStore === null) return;

  let stored;
  try {
    stored = configStore.load();
  } catch (error) {
    log('no se pudo leer la configuracion', { error: String(error) });
    return;
  }
  if (stored === null) {
    await controller.configure(null, {});
    return;
  }

  // el token puede venir del almacen cifrado o, en una instalacion antigua,
  // todavia del propio config.json
  let token: string | undefined;
  let secrets: Record<string, string> = {};
  try {
    if (secretStore.isEncryptionAvailable()) {
      secrets = secretStore.getAll();
      token = secrets[MACHINE_TOKEN_SECRET];
    }
  } catch (error) {
    log('no se pudieron leer los secretos', { error: String(error) });
  }

  // migracion silenciosa del token: si seguia en claro, se cifra y se borra
  if (token === undefined && stored.machineToken !== undefined) {
    try {
      secretStore.set(MACHINE_TOKEN_SECRET, stored.machineToken);
      configStore.save(stored);
      token = stored.machineToken;
      secrets = secretStore.getAll();
      log('el token de maquina se ha movido a secrets.enc');
    } catch (error) {
      // sin cifrado disponible se sigue usando el token en claro, pero se avisa
      token = stored.machineToken;
      log('no se pudo cifrar el token de maquina', { error: String(error) });
    }
  }

  const resolved = resolveStoredConfig(stored, token);
  await controller.configure(resolved, secrets);
}

/**
 * el log del proceso principal, en su propio archivo.
 *
 * ANTES ESTO NO ESCRIBIA EN NINGUN SITIO: era un `console.log` bajo `isDev`, y
 * electron.exe es un binario de subsistema grafico que no hereda consola, asi
 * que ni en desarrollo se veia. Todo el camino de imagenes de la boveda vive
 * aqui, en el proceso principal, y era invisible.
 *
 * Lo que costo: dos diagnosticos equivocados seguidos sobre por que un
 * personaje no mandaba una foto. La linea que lo habria resuelto en diez
 * segundos —si el turno podia ofrecer imagenes y cuantas habia— se calculaba y
 * se perdia.
 *
 * Archivo APARTE del agente, con su propio nombre base: comparten carpeta, y el
 * logger rota y BORRA los archivos que casan con su patron. Con el nombre
 * cableado, uno se habria llevado por delante los rotados del otro.
 */
const studioLogger = new AgentLogger('info', logsDirectory(), isDev, 'studio');

function log(message: string, fields: Record<string, unknown> = {}): void {
  // pasa por `redact()` dentro del logger, igual que el del agente: aqui solo
  // se escriben contadores y decisiones, nunca contenido de la boveda
  studioLogger.info(message, fields);
}

function notify(title: string, body: string, showWhenFocused = false): void {
  if (
    !showWhenFocused &&
    mainWindow !== null &&
    !mainWindow.isDestroyed() &&
    !shouldShowDesktopNotification({
      windowVisible: mainWindow.isVisible(),
      windowFocused: mainWindow.isFocused(),
    })
  ) {
    return;
  }
  tray?.notify(title, body);
}

/** reenvia un evento al renderer, si hay ventana viva */
function forwardToRenderer(event: AgentEvent): void {
  if (mainWindow === null || mainWindow.isDestroyed()) return;
  mainWindow.webContents.send(IPC_EVENT.agentEvent, event);
}

function onAgentEvent(event: AgentEvent): void {
  forwardToRenderer(event);

  switch (event.type) {
    case 'job.completed':
      notify('Trabajo terminado', `${event.shortId}: ${event.filesChanged} archivos modificados`);
      break;
    case 'job.failed':
      notify('Trabajo fallido', `${event.shortId}: ${event.errorMessage}`);
      break;
    case 'approval.pending':
      notify('Aprobacion pendiente', `${event.shortId} espera tu confirmacion (${event.action})`);
      break;
    case 'agent.error':
      notify('Error del agente', event.message);
      break;
    case 'status.updated':
      tray?.update(event.status);
      break;
    default:
      break;
  }
}

function refreshTray(status: AgentHostStatus): void {
  tray?.update(status);
}

async function bootstrap(): Promise<void> {
  // necesario en Windows para que las notificaciones se atribuyan a Luxy
  app.setAppUserModelId('com.luxy.desktop');

  /**
   * los volcados de fallo se quedan dentro de Luxy y no se envian a nadie.
   *
   * Un volcado del renderer contiene su memoria, y con la boveda abierta eso
   * incluye conversaciones descifradas. Chromium los escribe aunque no se active
   * el informador de fallos, asi que al menos acaban en una carpeta conocida,
   * bajo la cuenta del usuario, y no en una ruta compartida del sistema.
   *
   * NO se llama a crashReporter.start(): sin el no se sube nada a ningun
   * servidor. Un volcado que viajase seria contenido privado saliendo del PC.
   */
  app.setPath('crashDumps', join(luxyDataDir(), 'crash'));
  offerLocalAddresses(app.commandLine);

  await app.whenReady();
  applyContentSecurityPolicy(isDev);

  // CaptureHost vive con la aplicacion, pero no crea la ventana ni concede el
  // permiso hasta que la persona delante del ordenador acepta una sesion.
  const borderlessHost = new BorderlessHost();
  captureHost = new CaptureHost({
    captureExecutable: () => borderlessHost.executable,
    onMessage: (message) => void remoteSessions.handleCaptureMessage(message),
    onLog: log,
    rendererUrl,
  });
  captureHost.attachListener(ipcMain);
  screen.on('display-added', onDisplaysChanged);
  screen.on('display-removed', onDisplaysChanged);
  screen.on('display-metrics-changed', onDisplaysChanged);

  // safeStorage solo responde de forma fiable despues de whenReady()
  configStore = new ConfigStore(configFilePathFor(luxyConfigDir()));
  secretStore = new SecretStore(
    SecretStore.defaultPath(luxyConfigDir()),
    createSafeStorageBackend(safeStorage),
  );

  // la boveda guarda su llave de equipo en el mismo almacen cifrado que el resto
  // de secretos: en Windows eso es DPAPI, atado a esta cuenta.
  const store = secretStore;
  vault = new VaultService(vaultFilePathFor(luxyConfigDir()), {
    get: () => store.get(VAULT_DEVICE_SECRET),
    set: (value) => store.set(VAULT_DEVICE_SECRET, value),
    delete: () => store.delete(VAULT_DEVICE_SECRET),
  });

  // la cuenta es el otro origen de la misma llave maestra: en un equipo nuevo
  // la trae el servidor envuelta, y aqui la abre la contraseña. El token de
  // sesion se guarda cifrado, como el de maquina.
  vaultAccounts = new VaultAccountManager(
    vault,
    {
      get: () => store.get(VAULT_SESSION_SECRET),
      set: (value) => store.set(VAULT_SESSION_SECRET, value),
      delete: () => store.delete(VAULT_SESSION_SECRET),
    },
    { gatewayUrl: () => configStore?.load()?.gatewayUrl ?? null },
  );

  // los enganches a personaje, cifrados y solo en este equipo (`D-103`). El
  // almacen de conversaciones los lee para resolver el dueño: sin ellos, una
  // conversacion enganchada se veria sin personaje
  const trashHolds = new SyncTrashHolds(join(luxyConfigDir(), 'vault', 'trash-sync'), vault);
  const hiddenConversation = (id: string) => trashHolds.hidesConversation(id);
  conversationOwners = new ConversationOwnerStore(conversationOwnersFilePath(luxyConfigDir()), hiddenConversation);
  privateConversations = new PrivateConversationStore(
    conversationsDirectory(luxyConfigDir()),
    conversationOwners,
    trashHolds,
  );
  // la memoria de las enganchadas, reescrita con la ficha (`D-108`), tambien
  // cifrada y solo en este equipo. El `.jsonl` no se toca
  const memoryRelinks = new MemoryRelinkStore(memoryRelinkFilePath(luxyConfigDir()),
    (id, sequence) => hiddenConversation(id) || (sequence !== undefined && trashHolds.hidesMemory(id, sequence)));
  vaultCharacters = new VaultCharacterStore(
    charactersFilePath(luxyConfigDir()),
    new LocalBlobStore(mediaDirectory(luxyConfigDir())),
  );
  memoryPreferences = new MemoryPreferences(memoryPreferencesPath(luxyConfigDir()));
  catalogs = new CatalogStore(catalogFilePath(luxyConfigDir()), hiddenConversation);
  // al lado del catalogo y con la misma llave de dominio: los dos guardan lo que
  // un modelo leyo de las conversaciones, y los dos se cifran por eso
  relations = new RelationStore(relationFilePath(luxyConfigDir()), hiddenConversation);
  // hermano de los dos anteriores y con su misma llave de dominio, pero con un
  // contexto propio: dentro estan las aprobaciones de Daniel, que son lo unico
  // que decide si una ficha retroactiva entra en un prompt
  recaps = new RecapStore(recapFilePath(luxyConfigDir()), hiddenConversation);
  // el unico de los cuatro que NO va bajo la llave de identidad: guarda texto
  // verbatim de escena, asi que se cifra con la subclave de cada conversacion,
  // el mismo compartimento que sus turnos. Por eso tambien es un DIRECTORIO y no
  // un archivo: uno por conversacion, para que el borrado se lo pueda llevar
  imageAttempts = new ImageAttemptStore(imageAttemptsDirectory(luxyConfigDir()));
  privateMemory = new PrivateMemory(privateConversations, {
    excluded: () => memoryPreferences?.excluded() ?? new Set(),
    // el catalogo manda sobre la segmentacion por silencios cuando existe
    catalog: async () => (vault === null ? [] : ((await catalogs?.list(vault)) ?? [])),
  });
  // se engancha al cierre por los tres caminos —a mano, inactividad y salida—
  // desde dentro de `lock()`: aqui dentro hay historial descifrado
  privateMemory.attachTo(vault);
  privateMedia = new PrivateMediaStore(
    mediaIndexDirectory(luxyConfigDir()),
    new LocalBlobStore(mediaDirectory(luxyConfigDir())),
    trashHolds,
  );

  // quien cierra la boveda sin que nadie pulse el boton: la inactividad, Win+L,
  // suspender y la X de la ventana (`D-106`). Vive en su propio modulo para que
  // su temporizador lo cubran pruebas; aqui solo se le dan las piezas de Electron.
  // Al renderer viaja el motivo, un enumerado cerrado, y nada de su contenido
  vaultLocks = new VaultLockCoordinator({
    vault,
    power: powerMonitor,
    log,
    notifyRenderer: (reason) => {
      if (mainWindow === null || mainWindow.isDestroyed()) return;
      mainWindow.webContents.send(IPC_EVENT.vaultLocked, reason);
    },
  });
  vaultLocks.start();

  controller = new AgentController({
    entryPath: resolveAgentEntry({
      isPackaged: app.isPackaged,
      appPath: app.getAppPath(),
      resourcesPath: process.resourcesPath,
    }),
    // se resolvera de verdad en el onboarding; por ahora que lo busque el agente
    nodePath: null,
    onEvent: onAgentEvent,
    onLog: log,
  });

  remoteViewer = new RemoteViewerLauncher({
    gatewayUrl: () => configStore?.load()?.gatewayUrl ?? null,
    distributionOrigin,
    assetsRoot: join(app.getAppPath(), 'out', 'remote-web'),
    window: new RemoteViewerWindow(),
    openExternal: (url) => shell.openExternal(url),
  });
  const commands = createIslandCommands({ configStore, secretStore, controller, log });
  const helper = join(app.isPackaged ? process.resourcesPath : join(app.getAppPath(), 'out'), 'native', 'windows-capture.exe');
  island = new IslandHost({ vault, rendererUrl, preferences: join(luxyConfigDir(), 'island.json'),
    mainWindow: () => mainWindow, remote: () => remoteSessions.isViewing(), log,
    operations: { targets: () => commands.targets(), run: (input, signal) => commands.run(input, signal),
      bind: (signal) => bindIslandWindow(helper, signal),
      read: (target, kind, signal) => readIslandWindow(helper, target, kind, signal) } });
  registerIpcHandlers({
    controller,
    remoteViewer,
    configStore,
    secretStore,
    vault,
    accounts: vaultAccounts,
    characters: vaultCharacters,
    privateConversations,
    conversationOwners,
    memoryRelinks,
    privateMemory,
    memoryPreferences,
    catalogs,
    relations,
    recaps,
    imageAttempts,
    privateMedia,
    // lo que la sincronizacion guarda de este equipo (`SYNC-F1-05`): el estado
    // sellado y las lapidas sin sellar. Sin esto no hay lapida al borrar ni
    // guardia de replica, asi que va siempre (`index-wiring.test.ts`)
    syncLedger: {
      trashHolds,
      state: new SyncStateStore(syncStateFilePath(luxyConfigDir()), {
        onReset: () => log('estado de la sincronizacion ilegible: se empieza de cero'),
      }),
      deleted: new SyncDeletedStore(syncDeletedFilePath(luxyConfigDir())),
      // el papel fuera del estado sellado: la replica no se rebaja (F1-R1-01)
      anchor: new SyncAnchorStore(syncAnchorFilePath(luxyConfigDir())),
    },
    logsDirectory: logsDirectory(),
    artifactsDirectory: artifactsDirectory(),
    worktreesDirectory: worktreesDirectory(),
    catalogDirectory: catalogDirectory(),
    migrationCandidateFiles: migrationCandidateFiles(),
    getMainWindow: () => mainWindow,
    trustStudioSender: (event) => island?.ownsStudio(event) === true,
    log,
    reconfigureAgent,
  });

  startupDiagnostics = HostStartupDiagnostics.forPackage(app.isPackaged, process.resourcesPath, logsDirectory());
  const directAccess = new DirectAccess(() => configStore?.load()?.gatewayUrl ?? null);
  const reportRemote = (message: string): void => {
    void dialog.showMessageBox({ title: 'Luxy Remote', message, buttons: ['Cerrar'] })
      .catch(() => log('no se pudo mostrar el aviso local de Remote'));
  };
  const nativeDesktopReady = await createWindowsDesktopStatus();
  const rememberedDesktopReady = (): boolean => {
    const state = powerMonitor.getSystemIdleState(1);
    return (state === 'active' || state === 'idle') && nativeDesktopReady();
  };
  remoteReceiver = new AttendedReceiver(luxyConfigDir(), () => configStore?.load() ?? null,
    remoteSessions, captureHost, reportRemote, undefined, startupDiagnostics, () => directAccess.address(),
    () => directAccess.enabled, () => borderlessHost.prepare(), (active) => tray?.setRemoteActive(active), rememberedDesktopReady);
  if (process.platform === 'win32' && powerMonitor.getSystemIdleState(1) === 'locked') remoteReceiver.lock();
  powerMonitor.on('lock-screen', stopRemoteOnLock);
  powerMonitor.on('suspend', stopRemoteOnSuspend);
  powerMonitor.on('unlock-screen', allowAttendedRemote);
  // Sólo reanudar si el sistema confirma una sesión desbloqueada en Default.
  powerMonitor.on('resume', onRemoteResume);
  tray = new LuxyTray({
    islandMenuItems: () => process.platform === 'win32' && island ? [island.trayItem(), island.settingsTrayItem()] : [],
    remoteMenuItems: () => [{ label: 'Conectar con otro PC…', click: openViewerFromDesktop },
      ...(remoteReceiver?.menuItems() ?? []), directAccess.menuItem(reportRemote),
      motionPatternMenu(reportRemote)],
    holdRemoteInput: () => remoteReceiver?.holdForLocalMenu() ?? (() => {}),
    onOpen: () => {
      if (mainWindow === null || mainWindow.isDestroyed()) openMainWindow();
      else revealWindow(mainWindow);
    },
    onStart: () => void runTrayAction(() => controller?.start()),
    onStop: () => void runTrayAction(() => controller?.stop('peticion desde la bandeja')),
    onRestart: () => void runTrayAction(() => controller?.restart()),
    onOpenLogs: () => void shell.openPath(logsDirectory()),
    onQuit: () => void quitCompletely(),
  }, isWindowsPortable);
  tray.create();
  remoteReceiver.startRemembered();

  const startWithViewer = initialWindow === 'viewer' && hasViewerConfiguration();
  openMainWindow(initialWindow === 'hidden' || startWithViewer);
  if (startWithViewer) openViewerFromDesktop();
  if (process.platform === 'win32') island.start();

  // la configuracion se carga despues de abrir la ventana para que el arranque
  // se vea de inmediato; si esta configurada, el agente arranca solo
  await reconfigureAgent();
  if (configStore.exists()) {
    try {
      const status = await controller.start();
      refreshTray(status);
    } catch (error) {
      log('el agente no pudo arrancar automaticamente', { error: String(error) });
    }
  }

  // en macos reabrir desde el dock; en windows no estorba
  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) openMainWindow();
  });
}

async function runTrayAction(action: () => Promise<AgentHostStatus> | undefined): Promise<void> {
  try {
    const status = await action();
    if (status !== undefined) refreshTray(status);
  } catch (error) {
    notify('Luxy', error instanceof Error ? error.message : 'no se pudo completar la accion');
  }
}

function hasViewerConfiguration(): boolean {
  return !!configStore?.exists() || distributionOrigin !== null;
}

function openViewerFromDesktop(): void {
  void remoteViewer?.open('window').catch((error: unknown) => {
    revealWindow(mainWindow);
    notify('Luxy Remote', error instanceof Error ? error.message : 'No se pudo abrir el visor.', isWindowsPortable);
  });
}

function openMainWindow(hidden = startHidden): void {
  mainWindow = createMainWindow({
    isDev,
    rendererUrl,
    startHidden: hidden,
    // cerrar solo oculta, salvo que se este saliendo de verdad. Pero la boveda
    // SI se cierra: quien pulsa la X cree que ha cerrado, y desde la bandeja
    // cualquiera volveria a ver el contenido
    onCloseRequested: () => {
      if (quitting) return false;
      vaultLocks?.windowClosed();
      return true;
    },
  });
  mainWindow.on('closed', () => {
    mainWindow = null;
  });
}

async function quitCompletely(): Promise<void> {
  island?.dispose();
  island = null;
  // al salir se cierra la boveda explicitamente: no se deja la llave viva en
  // memoria esperando a que el proceso termine de morir
  vault?.lock('salida');
  if (quitting) return;
  quitting = true;
  try {
    screen.off('display-added', onDisplaysChanged);
    screen.off('display-removed', onDisplaysChanged);
    screen.off('display-metrics-changed', onDisplaysChanged);
    powerMonitor.off('lock-screen', stopRemoteOnLock);
    powerMonitor.off('suspend', stopRemoteOnSuspend);
    powerMonitor.off('unlock-screen', allowAttendedRemote);
    powerMonitor.off('resume', onRemoteResume);
    await remoteViewer?.dispose();
    await remoteReceiver?.stop('host_shutdown');
    await remoteSessions.end('host_shutdown');
    await captureHost?.dispose('host_shutdown');
    captureHost = null;
    await controller?.shutdown();
  } finally {
    // el temporizador se quita AQUI y no al principio: si uno de los tres await
    // de arriba no volviera nunca, la aplicacion seguiria viva, y reabrir la
    // boveda desde esa ventana la dejaba sin cierre automatico para siempre
    vaultLocks?.stop();
    vaultLocks = null;
    unregisterIpcHandlers();
    tray?.destroy();
    tray = null;
    try {
      if (startupDiagnostics) await startupDiagnostics.drain();
    } finally {
      readyToQuit = true;
      app.quit();
    }
  }
}

// cerrar todas las ventanas NO termina Luxy: sigue en la bandeja
app.on('window-all-closed', () => {
  // se deja vacio a proposito
});

app.on('before-quit', (event) => {
  if (readyToQuit || (quitting && !startupDiagnostics)) return;
  // alguien pidio salir por otra via (menu del sistema, cierre de sesion)
  event.preventDefault();
  void quitCompletely();
});

import { app, BrowserWindow, globalShortcut, ipcMain, powerMonitor, screen, type IpcMainInvokeEvent } from 'electron';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { z } from 'zod';
import { ISLAND_CHANNELS } from '../../shared/island-channels.js';
import { ISLAND_SHORTCUTS, islandActionSchema, islandConfigChangeSchema, islandPublicActivitySchema, type IslandActivity, type IslandSettings, type IslandState } from '../../shared/island.js';
import { revealWindow } from '../windows.js';
import { IslandSession, type IslandOperations } from './session.js';
import { islandBounds, islandCorner, islandPosition, islandPositionCorner } from './placement.js';
import { readIslandPreferences, saveIslandPreferences } from './preferences.js';
import { isWindowSender, islandDevRequestAllowed, sameIslandDocument } from './trusted-window.js';

interface Options {
  vault: {
    isUnlocked(): boolean;
    onUnlock(listener: () => void): () => void;
    onLock(listener: () => void): () => void;
  };
  operations: IslandOperations;
  mainWindow(): BrowserWindow | null;
  remote(): boolean;
  rendererUrl: string | undefined;
  preferences: string;
  log(message: string): void;
}

export class IslandHost {
  private window: BrowserWindow | null = null;
  private readonly session: IslandSession;
  private readonly page: string;
  private readonly mainPage: string;
  private preferences: ReturnType<typeof readIslandPreferences> = { enabled: false, visibility: 'shortcut', position: null };
  private shortcut: (typeof ISLAND_SHORTCUTS)[number] | undefined;
  private power: 'awake' | 'sleeping' | 'waking' = 'awake';
  private screenLocked = false;
  private nextShortcutAttempt = 0;
  private disposed = false;
  private publicActivity: z.infer<typeof islandPublicActivitySchema> = 'idle';
  private lastActivity: IslandActivity = 'idle';
  private monitorId: number | null = null;
  private ready = false;
  private hoverStarted: number | null = null;
  private suppressHover = false;
  private moving = false;
  private hiddenForSettings = false;
  private binding: number | null = null;
  private readonly clean: Array<() => void> = [];

  constructor(private readonly options: Options) {
    const base = join(app.getAppPath(), 'out', 'renderer');
    this.page = options.rendererUrl ? new URL('island.html', options.rendererUrl).href : pathToFileURL(join(base, 'island.html')).href;
    this.mainPage = options.rendererUrl ? new URL(options.rendererUrl).href : pathToFileURL(join(base, 'index.html')).href;
    this.session = new IslandSession(options.operations, () => this.allowed(), () => this.broadcast());
  }

  start(): void {
    try { this.preferences = readIslandPreferences(this.options.preferences); }
    catch { this.options.log('no se pudo leer la preferencia de la isla; queda desactivada'); }
    const locked = (): void => { this.screenLocked = true; this.sync(); };
    const unlocked = (): void => {
      this.screenLocked = false;
      if (this.power === 'waking') this.power = 'awake';
      this.sync();
    };
    const suspended = (): void => { this.power = 'sleeping'; this.sync(); };
    const resumed = (): void => { this.power = 'waking'; this.checkWake(); };
    this.clean.push(this.options.vault.onUnlock(() => this.sync()), this.options.vault.onLock(() => this.sync()));
    powerMonitor.on('lock-screen', locked).on('suspend', suspended).on('unlock-screen', unlocked).on('resume', resumed);
    this.clean.push(() => {
      powerMonitor.off('lock-screen', locked).off('suspend', suspended).off('unlock-screen', unlocked).off('resume', resumed);
    });
    const place = (): void => this.place();
    screen.on('display-added', place).on('display-removed', place).on('display-metrics-changed', place);
    this.clean.push(() => { screen.off('display-added', place).off('display-removed', place).off('display-metrics-changed', place); });
    this.handleChannels();
    const timer = setInterval(() => {
      this.checkWake();
      if (!this.shortcut && this.allowed() && Date.now() >= this.nextShortcutAttempt) this.sync();
      const next = this.activity();
      if (this.lastActivity !== next) this.broadcast();
    }, 1000);
    timer.unref();
    this.clean.push(() => clearInterval(timer));
    // Windows a veces retiene WM_MOUSEMOVE en una superficie transparente sin foco.
    // Consultar únicamente el punto del puntero mantiene el hover sin activar la ventana.
    const pointer = setInterval(() => this.trackPointer(), 80);
    pointer.unref();
    this.clean.push(() => clearInterval(pointer));
    this.screenLocked = powerMonitor.getSystemIdleState(1) === 'locked';
    this.sync();
  }

  private checkWake(): void {
    // Windows puede anunciar la reanudación antes de reconocer la primera entrada del usuario.
    if (this.power !== 'waking' || powerMonitor.getSystemIdleState(1) !== 'active') return;
    this.power = 'awake';
    this.sync();
  }

  private pausedBy(): IslandSettings['pausedBy'] {
    if (this.options.vault.isUnlocked()) return 'vault';
    return this.power !== 'awake' || this.screenLocked ? 'windows' : null;
  }

  private allowed(): boolean {
    return this.preferences.enabled && !this.disposed && !this.pausedBy();
  }

  private activity(): IslandActivity { return this.options.remote() ? 'remote' : this.publicActivity; }
  ownsStudio(event: IpcMainInvokeEvent): boolean { return isWindowSender(event, this.options.mainWindow(), this.mainPage); }
  trayItem() { return { label: 'Abrir la isla de Luxy', enabled: this.allowed(), click: () => { void this.open(false); } }; }
  settingsTrayItem() {
    return { label: 'Configurar la isla de Luxy', enabled: !this.disposed && !this.pausedBy(), click: () => this.openSettings() };
  }
  private openSettings(): void {
    if (this.disposed || this.pausedBy()) return;
    const main = this.options.mainWindow();
    if (!main || main.isDestroyed() || main.webContents.isDestroyed() || !sameIslandDocument(main.webContents.getURL(), this.mainPage)) return;
    if (this.session.state.mode === 'compose') {
      // el borrador sigue montado hasta que el usuario vuelve o la bóveda invalida la sesión.
      this.hiddenForSettings = true;
      this.window?.hide();
    } else if (this.session.state.mode === 'peek') this.compact();
    main.webContents.send(ISLAND_CHANNELS.showSettings);
    revealWindow(main);
  }
  private settings(): IslandSettings {
    return { enabled: this.preferences.enabled, visibility: this.preferences.visibility, positioned: !!this.preferences.position,
      corner: islandPositionCorner(this.preferences.position),
      shortcutAvailable: !!this.shortcut, shortcutLabel: this.shortcut?.label ?? '', pausedBy: this.pausedBy() };
  }
  private notifyStudio(): void {
    const main = this.options.mainWindow();
    if (main && !main.isDestroyed() && !main.webContents.isDestroyed() && sameIslandDocument(main.webContents.getURL(), this.mainPage))
      main.webContents.send(ISLAND_CHANNELS.settingsChanged, this.settings());
  }
  private snapshot(): IslandState {
    const { shortcutAvailable, shortcutLabel } = this.settings();
    return { ...this.session.state, shortcutAvailable, shortcutLabel, activity: this.activity() };
  }

  private broadcast(): void {
    if (!this.ready || !this.allowed()) return;
    const state = this.snapshot();
    if (state.activity !== this.lastActivity) {
      this.lastActivity = state.activity;
      if (state.mode === 'compact') this.place();
    }
    this.window?.webContents.send(ISLAND_CHANNELS.changed, state);
  }

  private destroyWindow(): void {
    this.hoverStarted = null;
    this.suppressHover = false;
    this.moving = false;
    this.hiddenForSettings = false;
    this.binding = null;
    this.session.discard();
    this.ready = false;
    const win = this.window;
    this.window = null;
    if (win && !win.isDestroyed()) win.destroy();
  }

  private unregisterShortcut(): void {
    if (this.shortcut) globalShortcut.unregister(this.shortcut.accelerator);
    this.shortcut = undefined;
  }

  private sync(): void {
    if (!this.allowed()) {
      this.unregisterShortcut();
      this.destroyWindow();
      this.publicActivity = 'idle';
      this.notifyStudio();
      return;
    }
    const toggle = (): void => {
      if (this.session.state.mode === 'compose' && this.window?.isFocused()) this.compact();
      else void this.open(true);
    };
    if (!this.shortcut) {
      this.shortcut = ISLAND_SHORTCUTS.find(({ accelerator }) => globalShortcut.register(accelerator, toggle));
      if (this.shortcut) this.options.log('Isla de Luxy: atajo registrado ' + this.shortcut.label);
    }
    this.nextShortcutAttempt = Date.now() + 15_000;
    if (this.preferences.visibility === 'always') {
      if (!this.window) this.createWindow();
      else if (!this.window.isVisible() && !this.hiddenForSettings && this.binding === null) this.present();
    } else if (this.window && this.session.state.mode !== 'compose') {
      this.session.state.mode = 'compact';
      this.window.hide();
    }
    this.broadcast();
    this.notifyStudio();
  }

  private place(): void {
    if (!this.window || this.window.isDestroyed() || this.moving) return;
    const position = this.preferences.position;
    const displays = screen.getAllDisplays();
    const monitor = displays.find(display => display.id === position?.displayId) ??
      displays.find(display => display.id === this.monitorId) ?? screen.getDisplayNearestPoint(screen.getCursorScreenPoint());
    this.monitorId = monitor.id;
    this.window.setBounds(islandBounds(this.session.state.mode, monitor.workArea, this.activity(), position));
  }

  private settingsDisplayId(): number {
    const saved = screen.getAllDisplays().find(display => display.id === this.preferences.position?.displayId);
    if (saved) return saved.id;
    const win = this.window ?? this.options.mainWindow();
    return win && !win.isDestroyed() ? screen.getDisplayMatching(win.getBounds()).id : screen.getDisplayNearestPoint(screen.getCursorScreenPoint()).id;
  }

  private finishMove(win: BrowserWindow): void {
    if (win !== this.window || !this.moving || !this.allowed()) return;
    this.moving = false;
    this.suppressHover = true;
    const bounds = win.getBounds();
    const monitor = screen.getDisplayMatching(bounds);
    this.monitorId = monitor.id;
    this.preferences = { ...this.preferences, position: islandPosition(bounds, monitor.workArea, monitor.id) };
    try { saveIslandPreferences(this.options.preferences, this.preferences); }
    catch {
      this.options.log('No se pudo guardar la posición de la isla.');
      this.session.state.error = 'No se pudo guardar esta posición para la próxima vez.';
      this.broadcast();
    }
    this.place();
    this.notifyStudio();
  }

  private trackPointer(): void {
    const win = this.window;
    const mode = this.session.state.mode;
    if (!win || !this.ready || !this.allowed() || this.moving || !win.isVisible() || mode === 'compose' || this.binding !== null) return;
    const point = screen.getCursorScreenPoint();
    const bounds = win.getBounds();
    const inside = point.x >= bounds.x && point.x < bounds.x + bounds.width &&
      point.y >= bounds.y && point.y < bounds.y + bounds.height;
    if (!inside) this.suppressHover = false;
    if (this.suppressHover || (mode === 'compact') !== inside) { this.hoverStarted = null; return; }
    const now = Date.now();
    this.hoverStarted ??= now;
    if (now - this.hoverStarted < (inside ? 120 : 180)) return;
    this.hoverStarted = null;
    this.session.state.mode = inside ? 'peek' : 'compact';
    this.place();
    this.broadcast();
  }

  private createWindow(): void {
    const win = new BrowserWindow({
      ...islandBounds('compact', screen.getDisplayNearestPoint(screen.getCursorScreenPoint()).workArea, this.activity()),
      title: 'Isla de Luxy', show: false, frame: false, transparent: true, backgroundColor: '#00000000',
      alwaysOnTop: true, focusable: false, resizable: false, maximizable: false, minimizable: false,
      fullscreenable: false, hasShadow: false, skipTaskbar: true, autoHideMenuBar: true,
      webPreferences: { preload: join(app.getAppPath(), 'out', 'island-preload', 'island.cjs'),
        partition: 'luxy-island', sandbox: true, contextIsolation: true, nodeIntegration: false,
        webSecurity: true, allowRunningInsecureContent: false, spellcheck: false, devTools: false },
    });
    this.window = win;
    this.ready = false;
    // will-move solo se emite en el arrastre nativo. setBounds también emite moved en algunas plataformas.
    win.on('will-move', () => {
      if (win !== this.window || !this.allowed()) return;
      this.moving = true;
      this.hoverStarted = null;
    });
    win.on('moved', () => this.finishMove(win));
    win.setContentProtection(true);
    win.setMenu(null);
    const contents = win.webContents;
    contents.setWindowOpenHandler(() => ({ action: 'deny' }));
    contents.on('will-navigate', (event) => event.preventDefault());
    contents.on('will-redirect', (event) => event.preventDefault());
    contents.on('will-frame-navigate', (event) => event.preventDefault());
    contents.on('will-attach-webview', (event) => event.preventDefault());
    const partition = contents.session;
    partition.setPermissionRequestHandler((_view, _permission, callback) => callback(false));
    partition.setPermissionCheckHandler(() => false);
    partition.webRequest.onBeforeRequest({ urls: ['http://*/*', 'https://*/*', 'ws://*/*', 'wss://*/*'] },
      (details, done) => done({ cancel: !islandDevRequestAllowed(this.options.rendererUrl, details.url) }));
    contents.once('did-finish-load', () => {
      if (win !== this.window || !this.allowed()) return;
      this.ready = true;
      this.present();
    });
    win.on('closed', () => {
      if (this.window === win) { this.window = null; this.destroyWindow(); }
    });
    void win.loadURL(this.page).catch(() => {
      if (this.window !== win) return;
      this.options.log('la isla no pudo cargar su interfaz local');
      this.destroyWindow();
    });
  }

  private present(): void {
    if (!this.window || !this.ready || !this.allowed() || this.hiddenForSettings || this.binding !== null) return;
    this.place();
    const compose = this.session.state.mode === 'compose';
    this.window.setFocusable(compose);
    if (compose) { this.window.show(); this.window.focus(); }
    else if (this.preferences.visibility === 'always') this.window.showInactive();
    else this.window.hide();
    this.broadcast();
  }

  private async open(bind: boolean, reuseSource = false): Promise<void> {
    if (!this.allowed()) return;
    const resumeDraft = this.hiddenForSettings && this.window && this.session.state.mode === 'compose';
    this.hiddenForSettings = false;
    if (resumeDraft) {
      this.present();
      return;
    }
    this.monitorId = screen.getDisplayNearestPoint(screen.getCursorScreenPoint()).id;
    const pending = this.session.compose(bind, reuseSource);
    // el enlace al primer plano termina antes de que el compositor reciba el foco.
    const started = this.session.state.session;
    this.binding = started;
    const target = await pending;
    if (this.binding === started) this.binding = null;
    if (started !== this.session.state.session || !this.allowed()) return;
    if (target?.point) this.monitorId = screen.getDisplayNearestPoint(screen.screenToDipPoint(target.point)).id;
    if (!this.window) this.createWindow();
    else this.present();
  }

  private compact(): void {
    this.suppressHover = true;
    this.hiddenForSettings = false;
    this.binding = null;
    this.hoverStarted = null;
    this.session.discard();
    this.present();
  }

  private handleChannels(): void {
    const register = (name: string, studio: boolean, handler: (raw: unknown) => unknown): void => {
      ipcMain.handle(name, async (event: IpcMainInvokeEvent, raw: unknown) => {
        const allowed = (): boolean => studio ? this.ownsStudio(event) : this.allowed() && isWindowSender(event, this.window, this.page);
        if (!allowed()) throw Error('Esta ventana no puede acceder a la isla.');
        const result = await handler(raw);
        if (!allowed()) throw Error('Se cerró la isla.');
        return result;
      });
      this.clean.push(() => ipcMain.removeHandler(name));
    };
    register(ISLAND_CHANNELS.settings, true, () => this.settings());
    register(ISLAND_CHANNELS.enable, true, (raw) => {
      const enabled = z.boolean().parse(raw);
      const next = { ...this.preferences, enabled };
      saveIslandPreferences(this.options.preferences, next);
      this.preferences = next;
      this.sync();
      return this.settings();
    });
    register(ISLAND_CHANNELS.configure, true, (raw) => {
      const change = islandConfigChangeSchema.parse(raw);
      const next = { ...this.preferences };
      if ('visibility' in change) next.visibility = change.visibility;
      else next.position = 'corner' in change ? islandCorner(change.corner, this.settingsDisplayId()) : null;
      saveIslandPreferences(this.options.preferences, next);
      this.preferences = next;
      if (!('visibility' in change)) { this.monitorId = null; this.place(); }
      this.sync();
      return this.settings();
    });
    register(ISLAND_CHANNELS.open, true, async () => {
      if (!this.allowed()) throw Error('Activa la isla y cierra la bóveda para abrir la barra.');
      await this.open(false);
      return this.settings();
    });
    register(ISLAND_CHANNELS.activity, true, (raw) => {
      const activity = islandPublicActivitySchema.parse(raw);
      if (!this.allowed()) return;
      this.publicActivity = activity;
      this.broadcast();
    });
    register(ISLAND_CHANNELS.state, false, () => this.snapshot());
    register(ISLAND_CHANNELS.action, false, async (raw) => {
      const action = islandActionSchema.parse(raw);
      switch (action.type) {
        case 'compose': {
          const nextRequest = this.session.state.mode === 'compose';
          await this.open(!nextRequest, nextRequest);
          break;
        }
        case 'collapse': this.compact(); break;
        case 'openSettings': this.openSettings(); break;
        case 'openActivity': {
          const jobId = this.session.state.result?.jobId;
          const activity = jobId ? 'work' : this.activity();
          const main = this.options.mainWindow();
          if (!main || main.isDestroyed()) throw Error('La ventana principal de Luxy no está disponible.');
          this.compact();
          revealWindow(main);
          main.webContents.send(ISLAND_CHANNELS.destination, activity, jobId);
          break;
        }
        default: await this.session.apply(action); break;
      }
      // el documento que inició la espera puede haberse destruido al abrir Privado.
      if (!this.allowed()) throw Error('Se cerró la isla.');
      return this.snapshot();
    });
  }

  dispose(): void {
    this.disposed = true;
    this.unregisterShortcut();
    this.destroyWindow();
    for (const cleanup of this.clean.splice(0)) cleanup();
  }
}

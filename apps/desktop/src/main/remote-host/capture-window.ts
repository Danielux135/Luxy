import { app, BrowserWindow, desktopCapturer, screen, session } from 'electron';
import { join } from 'node:path';
import { setTimeout as wait } from 'node:timers/promises';
import { NativeFrameReader, type NativeFrameSource } from './native-frame-reader.js';
import { deliverTexture } from './shared-texture.js';
import { TextureClock } from './texture-clock.js';
import { SystemAudioWindow } from './system-audio-window.js';
import { SYSTEM_AUDIO } from '../../shared/system-audio.js';
import { DIRECT_UDP_PORT } from './direct-candidate.js';
import type { PhysicalRect } from './monitors.js';
import {
  CAPTURE_CHANNEL,
  NATIVE_CAPTURE_MAX_FPS,
  NATIVE_TEXTURE_POLL_HZ,
  parseFromCapture,
  type FromCapture,
  type NativeFrameResult,
  type ToCapture,
} from '../../shared/capture-ipc.js';
import {
  correlateDisplays,
  sourceForMonitor,
  type CapturableDisplay,
} from './display-sources.js';

function outDir(...segments: string[]): string {
  return join(app.getAppPath(), 'out', ...segments);
}

function sameRectangle(a: PhysicalRect, b: PhysicalRect): boolean {
  return a.x === b.x && a.y === b.y && a.width === b.width && a.height === b.height;
}

// Los sobres empiezan en 0. La selección de inicio precede al primer sobre del visor.
const initialQualitySequence = -1;

export interface CaptureHostOptions {
  /** se invoca con cada mensaje ya validado que manda el renderer oculto */
  onMessage: (message: FromCapture) => void;
  onLog: (message: string, fields?: Record<string, unknown>) => void;
  /** URL del servidor de desarrollo de Vite, si lo hay */
  rendererUrl?: string | undefined;
  openFrameSource?: (rect: PhysicalRect) => NativeFrameSource;
  captureExecutable?: () => string | null;
}

/**
 * dueno del renderer oculto.
 *
 * Solo hay uno vivo a la vez. Dos ventanas de captura significarian dos
 * codificadores compitiendo por la GPU y dos sesiones que el usuario no puede
 * ver ni cortar por separado.
 */
export class CaptureHost {
  private captureAuthorized: () => boolean = () => false;
  private audioSession?: string;
  private muteHost: boolean | undefined;
  private audioWindow: SystemAudioWindow | undefined;
  private selected: () => string | null = () => null;
  private monitor: string | null = null;
  private source: NativeFrameSource | null = null;
  private sourceRect: PhysicalRect | null = null;
  private generation = 0;
  private reading = false;
  private pixelsOnly = false;
  private nextRead = 0;
  private texturePollHz = NATIVE_TEXTURE_POLL_HZ;
  private qualitySession = '';
  private lastRequestedQuality = initialQualitySequence;
  private lastApprovedFast = Number.NEGATIVE_INFINITY;
  private lastQualityReceipt = Number.NEGATIVE_INFINITY;
  private textureClock: TextureClock | null = null;
  private nextStatsLogAt = 0;
  private window: BrowserWindow | null = null;
  private directPort: typeof DIRECT_UDP_PORT | null = null;
  private displays: CapturableDisplay[] = [];
  /** true entre 'start' y 'stop': evita mandar ordenes a una ventana muerta */
  private activa = false;

  constructor(private readonly options: CaptureHostOptions) {}

  /**
   * lee los monitores y sus fuentes de captura.
   *
   * thumbnailSize a cero: la miniatura de cada pantalla se genera capturando un
   * fotograma completo y escalandolo. Pedirla cuando no se va a mostrar cuesta
   * una captura entera de cada monitor cada vez que se consulta la lista, y esta
   * lista se consulta al conectar y en cada cambio de monitores.
   */
  async refreshDisplays(): Promise<CapturableDisplay[]> {
    const fuentes = await desktopCapturer.getSources({
      types: ['screen'],
      thumbnailSize: { width: 0, height: 0 },
      fetchWindowIcons: false,
    });

    this.displays = correlateDisplays(
      screen.getAllDisplays().map((d) => ({
        id: d.id,
        label: d.label,
        bounds: d.bounds,
        scaleFactor: d.scaleFactor,
        rotation: d.rotation,
        internal: d.internal,
      })),
      fuentes.map((f) => ({ id: f.id, name: f.name, display_id: f.display_id })),
      screen.getPrimaryDisplay().id,
    );

    return this.displays;
  }

  currentDisplays(): readonly CapturableDisplay[] {
    return this.displays;
  }

  /** la fuente que corresponde a un monitor, o null si no se puede capturar */
  resolveSource(monitorId: string | null): CapturableDisplay | null {
    return sourceForMonitor(this.displays, monitorId);
  }

  /**
   * crea la ventana oculta si no existe.
   *
   * show:false y skipTaskbar: el usuario no debe ver una ventana vacia ni
   * encontrarsela en la barra de tareas. El aviso de que hay una sesion activa
   * lo da el indicador, que es visible a proposito: ver session-indicator.ts.
   */
  async ensureWindow(port?: typeof DIRECT_UDP_PORT): Promise<typeof DIRECT_UDP_PORT | null> {
    if (this.window !== null && !this.window.isDestroyed()) return this.directPort;

    const particion = session.fromPartition('luxy-capture');
    // El renderer sólo codifica los píxeles concedidos por main. Ninguna API de medios abre dispositivos.
    particion.setPermissionRequestHandler((_contents, _permission, callback) => callback(false));
    particion.setPermissionCheckHandler(() => false);
    particion.setDisplayMediaRequestHandler((_request, callback) => callback({}), { useSystemPicker: false });

    const ventana = new BrowserWindow({
      show: false,
      skipTaskbar: true,
      // 1x1 en vez de 0: una ventana de tamano cero puede hacer que Chromium
      // suspenda su compositor, y con el suspendido el codificador se queda sin
      // fotogramas
      width: 1,
      height: 1,
      webPreferences: {
        preload: outDir('preload', 'capture.cjs'),
        session: particion,
        contextIsolation: true,
        nodeIntegration: false,
        sandbox: true,
        webSecurity: true,
        // el trabajo real ocurre aqui aunque la ventana no se vea: sin esto
        // Chromium reduce los temporizadores de las ventanas ocultas y la
        // captura baja a unos pocos fotogramas por segundo
        backgroundThrottling: false,
      },
    });

    this.directPort = null;
    if (port === DIRECT_UDP_PORT) {
      try {
        ventana.webContents.setWebRTCUDPPortRange({ min: port, max: port });
        this.directPort = port;
      } catch { /* Las candidatas normales siguen disponibles si Electron no admite el rango. */ }
    }

    // esta ventana no navega a ningun sitio, nunca
    ventana.webContents.on('will-navigate', (event) => event.preventDefault());
    ventana.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
    ventana.webContents.on('will-attach-webview', (event) => event.preventDefault());

    this.window = ventana;
    ventana.on('closed', () => {
      if (this.window !== ventana) return;
      this.closeAudio();
      this.invalidateSource();
      this.window = null;
      this.activa = false;
    });

    if (this.options.rendererUrl !== undefined) {
      await ventana.loadURL(`${this.options.rendererUrl}/capture.html`);
    } else {
      await ventana.loadFile(outDir('renderer', 'capture.html'));
    }

    return this.directPort;
  }

  bindCaptureSession(selected: () => string | null, authorized: () => boolean): void {
    this.closeAudio();
    this.invalidateSource();
    this.activa = false;
    this.selected = selected;
    this.captureAuthorized = authorized;
  }

  private closeAudio(): void {
    this.audioSession = undefined;
    this.muteHost = undefined;
    this.audioWindow?.close();
    this.audioWindow = undefined;
  }

  private async openAudio(event: Electron.IpcMainInvokeEvent, id: unknown): Promise<boolean> {
    const owner = this.window;
    const frame = event.senderFrame;
    if (typeof id !== 'string' || !owner || !frame || event.sender !== owner.webContents) return false;
    const allowed = () => process.platform === 'win32' && id === this.audioSession &&
      this.activa && this.captureAuthorized() && owner === this.window && !owner.isDestroyed() &&
      frame === owner.webContents.mainFrame;
    if (this.audioWindow || this.muteHost === undefined || !allowed()) return false;
    const page = this.options.rendererUrl ? join(app.getAppPath(), 'src', 'renderer', 'public', 'system-audio.html')
      : outDir('renderer', 'system-audio.html');
    const audio = new SystemAudioWindow(page, outDir('preload', 'capture.cjs'), allowed, this.muteHost);
    this.audioWindow = audio;
    try {
      if (await audio.connect(frame, id)) return true;
    } catch { /* La sesión de vídeo puede continuar si el dispositivo está ocupado. */ }
    audio.close();
    return false;
  }

  private invalidateSource(): void {
    this.generation++;
    this.textureClock?.close();
    this.textureClock = null;
    this.source?.close();
    this.source = null;
    this.sourceRect = null;
    this.monitor = null;
  }

  private physicalMonitor(): PhysicalRect | null {
    if (!this.activa || !this.captureAuthorized() || this.monitor === null) return null;
    const chosen = this.resolveSource(this.selected());
    if (!chosen || chosen.id !== this.monitor) return null;
    const live = screen.getAllDisplays().find(display => String(display.id) === chosen.id);
    if (!live) return null;
    return screen.dipToScreenRect(null, live.bounds);
  }

  protected waitForTextureRead(delayMs: number): Promise<void> {
    if (process.platform !== 'win32') return wait(Math.ceil(delayMs));
    this.textureClock ??= new TextureClock();
    return this.textureClock.wait(Math.ceil(delayMs));
  }

  private async readFrame(event: Electron.IpcMainInvokeEvent, args: unknown[], textures = false): Promise<NativeFrameResult | 'texture' | 'retry-pixels'> {
    const owner = this.window;
    const ownsFrame = () => owner !== null && owner === this.window && !owner.isDestroyed() &&
      event.sender === owner.webContents && event.senderFrame === owner.webContents.mainFrame;
    if (!ownsFrame() || args.length || this.reading) return null;
    this.reading = true;
    const generation = this.generation;
    try {
      if (!this.activa || !this.captureAuthorized()) {
        if (this.source) this.invalidateSource();
        return null;
      }
      const delay = this.nextRead - performance.now();
      if (delay > 0) {
        if (textures && !this.pixelsOnly) await this.waitForTextureRead(delay);
        else await wait(Math.ceil(delay));
      }
      if (!ownsFrame() || generation !== this.generation) return null;
      const rect = this.physicalMonitor();
      if (!rect) {
        if (this.source) this.invalidateSource();
        return null;
      }
      const interval = 1000 / (textures && !this.pixelsOnly ? this.texturePollHz : NATIVE_CAPTURE_MAX_FPS);
      const now = performance.now();
      this.nextRead = this.nextRead >= now - interval / 2 ? this.nextRead + interval : now + interval;
      if (this.sourceRect && !sameRectangle(this.sourceRect, rect)) {
        this.invalidateSource();
        return null;
      }
      if (!this.source) {
        if (this.options.openFrameSource) this.source = this.options.openFrameSource(rect);
        else {
          if (process.platform !== 'win32') return null;
          const alias = this.options.captureExecutable?.();
          const executable = alias ?? (app.isPackaged
            ? join(process.resourcesPath, 'native', 'windows-capture.exe')
            : outDir('native', 'windows-capture.exe'));
          this.source = NativeFrameReader.open(executable, rect, alias ? 'borderless' : 'standard');
        }
        this.sourceRect = rect;
      }
      const source = this.source;
      const frame = await source.read(textures && !this.pixelsOnly);
      const lease = frame && typeof frame === 'object' && 'kind' in frame ? frame : null;
      if (generation !== this.generation || !ownsFrame()) { lease?.release(); return null; }
      const after = this.physicalMonitor();
      if (!frame || !after || !sameRectangle(rect, after)) {
        lease?.release();
        this.invalidateSource();
        return null;
      }
      if (typeof frame === 'object' && 'kind' in frame) {
        const valid = () => {
          if (generation !== this.generation || !ownsFrame()) return false;
          const live = this.physicalMonitor();
          return !!live && sameRectangle(live, rect);
        };
        try {
          return await deliverTexture(frame, owner!.webContents.mainFrame, valid) ? 'texture' : null;
        } catch (error) {
          if (!valid()) return null;
          const stage = error instanceof Error && ['gpu_binding', 'gpu_handle', 'gpu_import', 'gpu_delivery'].includes(error.message)
            ? error.message : 'gpu_delivery';
          this.options.onLog('Captura por píxeles de compatibilidad', { stage });
          // Retry the first frame even on a still desktop if this GPU cannot import it.
          this.pixelsOnly = true;
          this.textureClock?.close();
          this.textureClock = null;
          this.source?.close();
          this.source = null;
          this.sourceRect = null;
          return 'retry-pixels';
        }
      }
      return frame;
    } catch {
      if (generation === this.generation) this.invalidateSource();
      return null;
    } finally {
      this.reading = false;
    }
  }

  /** escucha lo que manda el renderer oculto, validandolo antes de nada */
  attachListener(ipcMain: Electron.IpcMain): void {
    ipcMain.handle(CAPTURE_CHANNEL.readNativeFrame, (event, ...args: unknown[]) => this.readFrame(event, args));
    ipcMain.handle(CAPTURE_CHANNEL.readNativeTexture, (event, ...args: unknown[]) => this.readFrame(event, args, true));
    ipcMain.handle(SYSTEM_AUDIO.open, (event, id: unknown) => this.openAudio(event, id));
    ipcMain.on(CAPTURE_CHANNEL.fromCapture, (event, payload: unknown) => {
      // solo se acepta lo que venga de NUESTRA ventana: cualquier otro renderer
      // que conociera el nombre del canal podria hacerse pasar por ella
      if (this.window === null || event.sender !== this.window.webContents) return;

      const resultado = parseFromCapture(payload);
      if (!resultado.ok) {
        this.options.onLog('mensaje invalido del renderer de captura', {
          reason: resultado.reason,
        });
        return;
      }

      const message = resultado.message;
      if (message.type === 'quality.state') {
        if (!this.activa || message.sessionId !== this.qualitySession) return;
        const seq = message.requestSeq ?? initialQualitySequence;
        if (seq <= this.lastQualityReceipt || seq > this.lastRequestedQuality) return;
        this.lastQualityReceipt = seq;
        if (message.status === 'applied') {
          // Un acuse sólo habilita 144 Hz después de una petición validada para esa sesión.
          const fast = seq <= this.lastApprovedFast && message.effective?.preset === 'custom' &&
            (message.effective.maxFps ?? 0) > NATIVE_TEXTURE_POLL_HZ;
          this.texturePollHz = fast ? 144 : NATIVE_TEXTURE_POLL_HZ;
        }
        return;
      }
      if (this.activa && message.type === 'stats' && message.stats.codec && Date.now() >= this.nextStatsLogAt) {
        // El emisor muestrea cada dos segundos. Se conserva cada intervalo normal de la prueba.
        this.nextStatsLogAt = Date.now() + 1_500;
        const { codec, fps, width, height, rttMs, packetsLost } = message.stats;
        const { payloadBitrateKbps, ...video } = message.video ?? {};
        this.options.onLog('Rendimiento de vídeo de Luxy Remote', {
          codec, fps, width, height, bitrateKbps: payloadBitrateKbps,
          rttMs: video.remoteReportAgeMs === undefined ? undefined : rttMs,
          packetsLost: video.remoteReportAgeMs === undefined ? undefined : packetsLost,
          ...video,
        });
      }
      this.options.onMessage(message);
    });
    ipcMain.on(SYSTEM_AUDIO.close, (event, id: unknown) => {
      const owner = this.window;
      if (typeof id === 'string' && id === this.audioSession && owner && !owner.isDestroyed() &&
          event.sender === owner.webContents && event.senderFrame === owner.webContents.mainFrame) this.closeAudio();
    });
  }

  /** manda una orden al renderer oculto */
  send(message: ToCapture): void {
    if (this.window === null || this.window.isDestroyed()) return;
    if (message.type === 'start' || message.type === 'switch-monitor') {
      this.invalidateSource();
      this.monitor = message.monitorId;
      if (message.type === 'start') {
        this.closeAudio();
        if (message.audio === true) this.audioSession = message.sessionId;
        this.activa = true;
        this.pixelsOnly = false;
        this.nextStatsLogAt = 0;
        this.qualitySession = message.sessionId;
        this.texturePollHz = NATIVE_TEXTURE_POLL_HZ;
        this.lastRequestedQuality = initialQualitySequence;
        this.lastQualityReceipt = Number.NEGATIVE_INFINITY;
        this.lastApprovedFast = message.quality?.preset === 'custom' &&
          (message.quality.maxFps ?? 0) > NATIVE_TEXTURE_POLL_HZ ? initialQualitySequence : Number.NEGATIVE_INFINITY;
      }
    } else if (message.type === 'audio.start') {
      if (!this.activa || !this.audioSession || this.muteHost !== undefined || !this.captureAuthorized()) return;
      this.muteHost = message.muteHost;
    } else if (message.type === 'quality' && this.activa) {
      if (message.requestSeq !== undefined) {
        this.lastRequestedQuality = message.requestSeq;
        if (message.quality.preset === 'custom' && (message.quality.maxFps ?? 0) > NATIVE_TEXTURE_POLL_HZ) {
          this.lastApprovedFast = message.requestSeq;
        }
      }
    } else if (message.type === 'stop') {
      this.closeAudio();
      this.activa = false;
      this.invalidateSource();
    }
    this.window.webContents.send(CAPTURE_CHANNEL.toCapture, message);
  }

  isActive(): boolean {
    return this.activa;
  }

  /**
   * cierra la captura y destruye la ventana.
   *
   * El orden importa: primero se avisa al renderer para que pare las pistas -si
   * se destruyera la ventana sin mas, Windows puede tardar en soltar la captura
   * y el indicador de grabacion del sistema se queda encendido- y despues se
   * destruye.
   */
  async dispose(reason: string): Promise<void> {
    this.closeAudio();
    const owner = this.window;
    this.activa = false;
    this.invalidateSource();
    if (!owner || owner.isDestroyed()) return;
    try {
      this.send({ type: 'stop', reason });
      // Se da tiempo al renderer para soltar las pistas cuando todavía responde.
      await new Promise((resolve) => setTimeout(resolve, 150));
    } finally {
      if (!owner.isDestroyed()) owner.destroy();
      if (this.window === owner) this.window = null;
    }
  }
}

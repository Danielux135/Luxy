// icono de bandeja: es la forma normal de tener Luxy funcionando todo el dia.
import {
  Menu,
  Notification,
  Tray,
  nativeImage,
  type MenuItemConstructorOptions,
  type NativeImage,
  type Rectangle,
} from 'electron';
import type { AgentHostStatus } from '@luxy/shared';

export interface TrayActions {
  islandMenuItems?: () => MenuItemConstructorOptions[];
  onOpen: () => void;
  onStart: () => void;
  onStop: () => void;
  onRestart: () => void;
  onOpenLogs: () => void;
  remoteMenuItems: () => MenuItemConstructorOptions[];
  // Pausa la entrada remota mientras el menú está abierto y la reanuda con el disposer que devuelve.
  holdRemoteInput?: () => () => void;
  onQuit: () => void;
}

// Un menú de bandeja nunca vive tanto: el tope sólo libera la pausa si un cierre perdido no lo hiciera.
const MENU_INPUT_HOLD_LIMIT_MS = 60_000;

/**
 * icono generado en memoria.
 *
 * evita depender de un archivo en disco, que es la causa habitual de que la
 * bandeja quede vacia en un build empaquetado. Es un cuadrado con la marca de
 * Luxy; el .ico de la aplicacion se usa para la ventana y el instalador.
 */
function buildTrayIcon(connected: boolean, remoteActive: boolean): NativeImage {
  const size = 16;
  const buffer = Buffer.alloc(size * size * 4);
  // bgra. la sesión remota tiene prioridad sobre el estado del gateway.
  const [b, g, r] = remoteActive ? [65, 75, 235] : connected ? [120, 200, 90] : [60, 160, 230];
  for (let y = 0; y < size; y += 1) {
    for (let x = 0; x < size; x += 1) {
      const offset = (y * size + x) * 4;
      const border = x === 0 || y === 0 || x === size - 1 || y === size - 1;
      const alpha = border ? 0 : 255;
      buffer[offset] = b;
      buffer[offset + 1] = g;
      buffer[offset + 2] = r;
      buffer[offset + 3] = alpha;
    }
  }
  return nativeImage.createFromBuffer(buffer, { width: size, height: size });
}

function describeStatus(status: AgentHostStatus): string {
  switch (status.runState) {
    case 'running':
      return status.agent?.gatewayConnected === true
        ? 'Agente en marcha, gateway conectado'
        : 'Agente en marcha, sin gateway';
    case 'starting':
      return 'Arrancando el agente...';
    case 'stopping':
      return 'Deteniendo el agente...';
    default:
      return 'Agente detenido';
  }
}

function describeActiveJob(status: AgentHostStatus): string {
  const job = status.agent?.activeJob;
  if (job === null || job === undefined) return 'Sin trabajo activo';
  return `Trabajo ${job.shortId} (${job.projectAlias})`;
}

export class LuxyTray {
  private tray: Tray | null = null;
  private shownMenu: Menu | null = null;
  private status: AgentHostStatus = { runState: 'stopped', agent: null, lastError: null };
  private remoteActive = false;

  constructor(private readonly actions: TrayActions, private readonly portable = false) {}

  notify(title: string, body: string): void {
    if (this.portable) {
      // Even Notification.isSupported() registers the extracted executable for Windows toasts.
      this.tray?.displayBalloon({ title, content: body });
      return;
    }
    if (Notification.isSupported()) new Notification({ title, body, silent: false }).show();
  }

  create(): void {
    // se guarda en la instancia: si el recolector se lleva el Tray, el icono
    // desaparece de la bandeja sin mas explicacion
    this.tray = new Tray(buildTrayIcon(false, this.remoteActive));
    this.tray.on('double-click', () => this.actions.onOpen());
    // En Windows Electron entrega también WM_CONTEXTMENU del teclado como right-click.
    this.tray.on('right-click', (_event, bounds) => this.showMenu(bounds));
    this.update(this.status);
  }

  update(status: AgentHostStatus): void {
    this.status = status;
    this.refreshIcon();
  }

  setRemoteActive(active: boolean): void {
    if (this.remoteActive === active) return;
    this.remoteActive = active;
    this.refreshIcon();
  }

  private refreshIcon(): void {
    const tray = this.tray;
    if (tray === null) return;

    const connected = this.status.runState === 'running' && this.status.agent?.gatewayConnected === true;
    tray.setImage(buildTrayIcon(connected, this.remoteActive));
    tray.setToolTip(this.remoteActive ? 'Luxy Remote - Sesión remota activa' : `Luxy - ${describeStatus(this.status)}`);
  }

  private showMenu(bounds: Rectangle): void {
    const tray = this.tray;
    if (tray === null) return;
    const running = this.status.runState === 'running';
    const busy = this.status.runState === 'starting' || this.status.runState === 'stopping';
    const menu = Menu.buildFromTemplate([
      { label: 'Abrir Luxy', click: () => this.actions.onOpen() },
      ...(this.actions.islandMenuItems?.() ?? []),
      { type: 'separator' },
      { label: describeStatus(this.status), enabled: false },
      { label: describeActiveJob(this.status), enabled: false },
      { type: 'separator' },
      { label: 'Iniciar agente', enabled: !running && !busy, click: () => this.actions.onStart() },
      { label: 'Detener agente', enabled: running && !busy, click: () => this.actions.onStop() },
      {
        label: 'Reiniciar agente',
        enabled: running && !busy,
        click: () => this.actions.onRestart(),
      },
      { type: 'separator' },
      { label: 'Luxy Remote', submenu: this.actions.remoteMenuItems() },
      { label: 'Abrir carpeta de registros', click: () => this.actions.onOpenLogs() },
      { type: 'separator' },
      { label: 'Salir completamente', click: () => this.actions.onQuit() },
    ]);
    // La bandeja sólo recibe una referencia nativa débil al menú que se pasa por gesto.
    this.shownMenu = menu;
    // Mientras el menú está abierto, la entrada remota se pausa para que el control local lo opere.
    const release = this.actions.holdRemoteInput?.();
    const safety = release ? setTimeout(release, MENU_INPUT_HOLD_LIMIT_MS) : null;
    menu.once('menu-will-close', () => {
      if (this.shownMenu === menu) this.shownMenu = null;
      if (safety !== null) clearTimeout(safety);
      release?.();
    });
    if (bounds.width > 0 && bounds.height > 0) {
      tray.popUpContextMenu(menu, {
        x: Math.round(bounds.x + bounds.width / 2),
        y: Math.round(bounds.y + bounds.height / 2),
      });
    } else {
      tray.popUpContextMenu(menu);
    }
  }

  destroy(): void {
    this.tray?.destroy();
    this.tray = null;
    this.shownMenu = null;
  }
}

// aviso visible mientras alguien esta viendo o controlando el ordenador.
//
// POR QUE ESTO NO ES OPCIONAL NI CONFIGURABLE:
//
// Un programa que puede ver tu pantalla y mover tu raton sin que se note es,
// tecnicamente, lo mismo que un troyano. La unica diferencia entre Luxy Remote y
// uno es que aqui SIEMPRE se ve que hay una sesion y SIEMPRE se puede cortar
// desde el propio ordenador, sin depender del movil ni de la red.
//
// se puede plegar el detalle de la sesion, conservando el aviso y el corte.
//
// El texto y los datos se calculan en indicatorLabel, que es puro y tiene
// pruebas; aqui solo queda la ventana.
import { BrowserWindow, screen } from 'electron';

export interface IndicatorState {
  /** true si el remoto puede mover raton y teclado; false si solo mira */
  controlling: boolean;
  deviceName: string;
  since: number;
}

/**
 * texto del indicador.
 *
 * Se distingue mirar de controlar porque son cosas muy distintas para quien esta
 * delante del ordenador, y porque una sesion de solo visualizacion es lo normal
 * al conectar: si las dos dijeran lo mismo, el usuario dejaria de leerlo.
 */
export function indicatorLabel(state: IndicatorState, now: number): string {
  const minutos = Math.max(0, Math.floor((now - state.since) / 60_000));
  const tiempo = minutos < 1 ? 'hace menos de un minuto' : `desde hace ${minutos} min`;
  const verbo = state.controlling ? 'controla este equipo' : 'esta viendo esta pantalla';

  // el nombre del dispositivo lo eligio el usuario al emparejar, pero se acota:
  // un nombre larguisimo desbordaria el indicador y taparia el boton de cortar
  const nombre = state.deviceName.trim().slice(0, 32) || 'Un dispositivo emparejado';

  return `${nombre} ${verbo} ${tiempo}`;
}

const ANCHO = 370;
const ALTO = 52;
const ANCHO_PLEGADO = 212;
const ALTO_PLEGADO = 40;
const MARGEN = 16;

/**
 * ventanita siempre visible con el aviso y el boton de cortar.
 *
 * alwaysOnTop con nivel 'screen-saver' y visibleOnAllWorkspaces: si una
 * aplicacion a pantalla completa lo tapara, el aviso dejaria de cumplir su
 * unica funcion.
 */
export class SessionIndicator {
  private window: BrowserWindow | null = null;
  private state: IndicatorState | null = null;
  private compact = false;
  private loaded = false;

  constructor(private readonly onCut: () => void) {}

  show(state: IndicatorState): void {
    if (this.window === null || this.window.isDestroyed()) this.crear();
    this.update(state);
    this.window?.showInactive();
  }

  update(state: IndicatorState): void {
    this.state = state;
    if (this.window === null || this.window.isDestroyed() || !this.loaded) return;

    const texto = indicatorLabel(state, Date.now());
    // se pasa por JSON.stringify y no por interpolacion directa: el nombre del
    // dispositivo lo controla quien empareja, y sin escapar podria inyectar
    // codigo en esta ventana, que es privilegiada
    const carga = JSON.stringify({ texto, controlando: state.controlling, compact: this.compact });
    const current = this.window;
    void current.webContents.executeJavaScript(
      `(() => {const state = ${carga};
      const box = document.getElementById('caja');
      box.classList.toggle('controlando', state.controlando);
      box.classList.toggle('plegado', state.compact);
      document.getElementById('texto').textContent = state.texto;
      document.getElementById('resumen').textContent = state.controlando ? 'Control remoto' : 'Vista remota';
      const fold = document.getElementById('plegar');
      const label = state.compact ? 'Desplegar aviso' : 'Plegar aviso';
      fold.setAttribute('aria-label', label);
      fold.setAttribute('aria-expanded', String(!state.compact));
      fold.title = label;
      fold.onclick = () => history.replaceState(null, '', state.compact ? '#desplegar' : '#plegar');
      document.getElementById('cortar').onclick = () => history.replaceState(null, '', '#cortar');})()`,
    ).catch(() => { if (this.window === current) this.onCut(); });
  }

  hide(): void {
    if (this.window === null || this.window.isDestroyed()) return;
    const window = this.window;
    this.window = null;
    window.destroy();
  }

  private crear(): void {
    const zona = screen.getPrimaryDisplay().workArea;
    this.compact = false;
    this.loaded = false;

    const ventana = new BrowserWindow({
      width: ANCHO,
      height: ALTO,
      // arriba a la derecha: es donde Windows pone sus propios avisos de
      // grabacion y donde el usuario ya mira
      x: zona.x + zona.width - ANCHO - MARGEN,
      y: zona.y + MARGEN,
      frame: false,
      transparent: true,
      resizable: false,
      movable: true,
      minimizable: false,
      maximizable: false,
      skipTaskbar: true,
      alwaysOnTop: true,
      focusable: false,
      show: false,
      webPreferences: {
        // sin preload y sin node: el main observa los fragmentos de la url.
        contextIsolation: true,
        nodeIntegration: false,
        sandbox: true,
      },
    });

    ventana.setAlwaysOnTop(true, 'screen-saver');
    ventana.setVisibleOnAllWorkspaces(true, { visibleOnFullScreen: true });
    // no debe robar el foco al usuario que esta trabajando
    ventana.setFocusable(false);

    // las acciones usan el historial de la misma página porque chromium no permite
    // navegar con un enlace a un fragmento de una url data:.
    const source = `data:text/html;charset=utf-8,${encodeURIComponent(HTML)}`;
    const handleAction = (url: string) => {
      if (this.window !== ventana) return;
      if (url === `${source}#cortar`) this.onCut();
      if (url === `${source}#plegar`) this.resize(ventana, true);
      if (url === `${source}#desplegar`) this.resize(ventana, false);
    };
    ventana.webContents.on('will-navigate', (evento) => evento.preventDefault());

    ventana.webContents.on('did-navigate-in-page', (_event, url, mainFrame) => {
      if (mainFrame) handleAction(url);
    });
    ventana.on('closed', () => {
      if (this.window === ventana) { this.window = null; this.onCut(); }
    });
    this.window = ventana;
    ventana.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
    ventana.webContents.on('render-process-gone', () => { if (this.window === ventana) this.onCut(); });
    void ventana.loadURL(source).then(() => {
      if (this.window !== ventana) return;
      this.loaded = true;
      if (this.state) this.update(this.state);
    }).catch(() => { if (this.window === ventana) this.onCut(); });
  }

  private resize(window: BrowserWindow, compact: boolean): void {
    if (this.compact === compact || this.state === null) return;
    this.compact = compact;
    const current = window.getBounds();
    const area = screen.getDisplayMatching(current).workArea;
    const width = compact ? ANCHO_PLEGADO : ANCHO;
    const height = compact ? ALTO_PLEGADO : ALTO;
    window.setBounds({
      x: Math.max(area.x, Math.min(current.x + current.width - width, area.x + area.width - width)),
      y: Math.max(area.y, Math.min(current.y, area.y + area.height - height)),
      width,
      height,
    });
    this.update(this.state);
  }
}

/**
 * la ventana entera, en linea.
 *
 * Va como data: URL y no como archivo porque no tiene que existir en disco ni
 * pasar por el empaquetado: es un aviso de cincuenta lineas y asi no puede
 * faltar en una instalacion.
 */
const HTML = `<!doctype html><html lang="es"><head><meta charset="utf-8">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'">
<style>
  html,body{margin:0;height:100%;font-family:"Segoe UI",system-ui,sans-serif;
    -webkit-user-select:none;user-select:none;background:transparent}
  #caja{display:flex;align-items:center;gap:10px;height:100%;box-sizing:border-box;
    padding:0 12px;border-radius:10px;background:#101319f2;color:#e8ecf4;
    border:1px solid #2a3040;box-shadow:0 6px 20px #0009;-webkit-app-region:drag}
  #punto{width:9px;height:9px;border-radius:50%;background:#3fb950;flex:0 0 auto;
    animation:latir 2s ease-in-out infinite}
  #caja.controlando #punto{background:#f85149}
  @keyframes latir{0%,100%{opacity:1}50%{opacity:.35}}
  @media(prefers-reduced-motion:reduce){#punto{animation:none}}
  #texto,#resumen{flex:1;min-width:0;font-size:12px;line-height:1.25;overflow:hidden}
  #resumen{display:none;white-space:nowrap;font-weight:600}
  #plegar,#cortar{-webkit-app-region:no-drag;flex:0 0 auto;cursor:pointer;font:inherit;border:0}
  #plegar{display:grid;place-items:center;width:24px;height:24px;border-radius:6px;color:#e8ecf4;
    padding:0;background:transparent}
  #plegar:hover{background:#303746}
  #plegar::before{content:"";width:6px;height:6px;border:solid currentColor;border-width:2px 0 0 2px;
    transform:translateY(2px) rotate(45deg)}
  #cortar{font-size:12px;font-weight:600;
    color:#fff;background:#a1242c;border-radius:6px;padding:6px 10px;
    white-space:nowrap}
  #cortar:hover{background:#c9333c}
  #caja.plegado{gap:6px;padding:0 8px}
  #caja.plegado #texto{display:none}
  #caja.plegado #resumen{display:block}
  #caja.plegado #plegar::before{transform:translateY(-2px) rotate(225deg)}
  #caja.plegado #cortar{padding:4px 8px}
</style></head><body>
<div id="caja"><span id="punto" aria-hidden="true"></span><span id="texto">Sesión remota activa</span>
<span id="resumen">Sesión remota</span>
<button id="plegar" type="button" title="Plegar aviso" aria-label="Plegar aviso" aria-expanded="true" aria-controls="texto"></button>
<button id="cortar" type="button">Cortar</button></div>
</body></html>`;

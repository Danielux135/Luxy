// despacho de eventos de entrada al sistema.
//
// La capa que TOCA Windows esta detras de una interfaz, por dos razones:
//
//   1. Se empieza con koffi llamando a user32!SendInput y se migrara a un
//      auxiliar nativo en Rust cuando choquemos con el techo de DPI y UIPI.
//      Ver docs/adr/0005-host-windows.md. Con la interfaz, migrar es escribir
//      otra clase.
//   2. Toda la logica -que es donde estan los fallos- se puede probar sin
//      Windows, sin pantalla y sin mover el raton de nadie.
//
// LO QUE ESTE ARCHIVO RESUELVE Y NO ES OBVIO: el estado de las teclas. SendInput
// no reinicia el teclado. Si el canal se cae con Ctrl pulsado, la tecla se queda
// PEGADA en el ordenador y el usuario se encuentra la maquina haciendose cosas
// raras sin saber por que. Hay que llevar la cuenta de lo que esta pulsado y
// soltarlo.
import { WindowsInputPaused } from './windows-input-guard.js';
import type { ControlMessage, Modifier, MouseButton, SpecialKey } from '@luxy/remote-protocol';
import {
  resolveMonitor,
  toAbsolute,
  type AbsolutePoint,
  type DisplayInfo,
} from './monitors.js';

/** lo minimo que tiene que saber hacer la capa nativa */
export class InputAuthorizationExpired extends Error {}
export interface InputBackend {
  /** Cuenta los DOWN realmente entregados y permite soltar sólo esos, también tras el fin de sesión. */
  readonly ownedInput?: { count(): number; releaseAll(): void };
  moveTo(point: AbsolutePoint, authorized?: () => boolean): void;
  /**
   * point es NULL cuando se suelta a ciegas (releaseAll): ahi no se sabe donde
   * esta el cursor, y el backend NO debe moverlo. Si en ese caso se pasara un
   * punto cualquiera, cortar la sesion con un boton pulsado teletransportaria el
   * cursor del usuario a la esquina de la pantalla.
   */
  mouseButton(button: MouseButton, action: 'down' | 'up', point: AbsolutePoint | null, authorized?: () => boolean): void;
  scroll(point: AbsolutePoint, dx: number, dy: number, authorized?: () => boolean): void;
  keyDown(key: SpecialKey | Modifier, authorized?: () => boolean): void;
  keyUp(key: SpecialKey | Modifier, authorized?: () => boolean): void;
  typeText(text: string, authorized?: () => boolean): void;
}

export interface DispatchResult {
  ok: boolean;
  /** Windows ha impedido usar el escritorio de entrada ordinario. */
  protectedInput?: boolean;
  /** por que no se ejecuto, para poder decirselo al usuario */
  reason?: string;
}

/**
 * lleva el estado de lo pulsado y traduce mensajes a llamadas nativas.
 *
 * No comprueba permisos: eso ya lo hizo guardControlMessage, que es la puerta
 * unica. Aqui se asume que el mensaje esta autorizado, y se hace UNA cosa:
 * traducirlo bien.
 */
export class InputDispatcher {
  private releaseObserver: (() => void) | undefined;
  private readonly botonesPulsados = new Set<MouseButton>();
  private readonly teclasPulsadas = new Set<SpecialKey | Modifier>();
  private monitorActual: string | null = null;
  private releaseBeforeInput = false;
  private releaseRetry: ReturnType<typeof setTimeout> | null = null;

  constructor(
    private readonly backend: InputBackend,
    private displays: readonly DisplayInfo[],
  ) {}

  /** se llama cuando cambian los monitores en caliente */
  updateDisplays(displays: readonly DisplayInfo[]): void {
    this.displays = displays;
    // si el monitor elegido desaparecio, se vuelve al primario en vez de
    // quedarse apuntando a la nada
    if (this.monitorActual !== null && !displays.some((d) => d.id === this.monitorActual)) {
      this.monitorActual = null;
    }
  }

  currentMonitorId(): string | null {
    return this.monitorActual;
  }

  /** cuantas teclas y botones quedan pulsados; util para el diagnostico */
  pressedCount(): number {
    return this.backend.ownedInput?.count() ?? (this.botonesPulsados.size + this.teclasPulsadas.size);
  }

  /** Sólo una sesión puede tener control. La siguiente debe drenar primero estas liberaciones. */
  whenReleased(notify: () => void): void {
    if (this.pressedCount()) this.releaseObserver = notify;
    else notify();
  }

  /**
   * ejecuta un mensaje ya autorizado.
   *
   * NUNCA lanza. Un fallo de la capa nativa se informa como resultado, no como
   * excepcion: si se propagara, un solo clic fallido podria tumbar el manejador
   * de la sesion entera y cortar la conexion por nada.
   */
  dispatch(message: ControlMessage, authorized?: () => boolean): DispatchResult {
    try {
      if (authorized && !authorized()) throw new InputAuthorizationExpired();
      if (this.releaseBeforeInput && (message.type.startsWith('mouse.') || message.type.startsWith('key.'))) {
        const release = this.releasePending();
        if (!release.ok) return release;
        this.releaseBeforeInput = false;
        if (authorized && !authorized()) throw new InputAuthorizationExpired();
      }
      return this.ejecutar(message, authorized);
    } catch (error) {
      if (error instanceof WindowsInputPaused || this.pressedCount() > 0) this.releaseBeforeInput = true;
      this.scheduleRelease();
      return {
        ok: false,
        ...(error instanceof WindowsInputPaused ? { protectedInput: true } : {}),
        reason: error instanceof Error ? error.message : 'la capa de entrada fallo',
      };
    }
  }

  private ejecutar(message: ControlMessage, authorized?: () => boolean): DispatchResult {
    const monitor = resolveMonitor(this.displays, this.monitorActual);
    if (monitor === null) {
      return { ok: false, reason: 'no hay ningun monitor disponible' };
    }

    switch (message.type) {
      case 'mouse.move':
        this.backend.moveTo(this.punto(message.x, message.y, monitor), authorized);
        return { ok: true };

      case 'mouse.button': {
        const punto = this.punto(message.x, message.y, monitor);
        // press conserva las pulsaciones aceptadas y los fallos nativos parciales.
        if (message.action === 'down') {
          this.press(this.botonesPulsados, message.button, () => this.backend.mouseButton(message.button, 'down', punto, authorized));
        } else {
          this.backend.mouseButton(message.button, 'up', punto, authorized);
          this.botonesPulsados.delete(message.button);
        }
        return { ok: true };
      }

      case 'mouse.scroll':
        this.backend.scroll(this.punto(message.x, message.y, monitor), message.dx, message.dy, authorized);
        return { ok: true };

      case 'key.press':
        return this.pulsarCombinacion(message.key, message.modifiers, authorized);

      case 'key.text':
        this.backend.typeText(message.text, authorized);
        return { ok: true };

      case 'input.release_all':
        return this.releasePending();

      case 'monitor.select': {
        const existe = this.displays.some((d) => d.id === message.monitorId);
        if (!existe) return { ok: false, reason: 'ese monitor ya no existe' };
        this.monitorActual = message.monitorId;
        return { ok: true };
      }

      case 'quality.set':
      case 'audio.start':
        // no toca la entrada; lo aplica el renderer de captura
        return { ok: true };
    }
  }

  /**
   * pulsa una combinacion completa.
   *
   * Los modificadores se sueltan en ORDEN INVERSO, que es lo que hace un teclado
   * real: Ctrl+Shift+T suelta T, luego Shift, luego Ctrl. Soltarlos en el mismo
   * orden deja combinaciones intermedias que algunas aplicaciones interpretan.
   */
  private pulsarCombinacion(key: SpecialKey, modifiers: readonly Modifier[], authorized?: () => boolean): DispatchResult {
    for (const modificador of modifiers) {
      this.press(this.teclasPulsadas, modificador, () => this.backend.keyDown(modificador, authorized));
    }

    this.press(this.teclasPulsadas, key, () => this.backend.keyDown(key, authorized));
    this.backend.keyUp(key, authorized);
    this.teclasPulsadas.delete(key);

    for (const modificador of [...modifiers].reverse()) {
      this.backend.keyUp(modificador, authorized);
      this.teclasPulsadas.delete(modificador);
    }

    return { ok: true };
  }

  private press<T>(pressed: Set<T>, key: T, send: () => void): void {
    if (this.backend.ownedInput) return send();
    try {
      send();
      pressed.add(key);
    } catch (error) {
      // Las dos negativas explícitas son anteriores a SendInput. Un fallo nativo podría ser parcial.
      if (!(error instanceof WindowsInputPaused || error instanceof InputAuthorizationExpired)) pressed.add(key);
      throw error;
    }
  }

  /**
   * suelta TODO lo que quedara pulsado.
   *
   * Se llama al terminar la sesion, al perder el canal y cuando el cliente lo
   * pide. NO es opcional: sin esto, un corte de red con Ctrl pulsado deja la
   * tecla hundida en el ordenador.
   *
   * No lanza aunque el backend falle: si una tecla no se puede soltar, hay que
   * seguir intentandolo con las demas.
   */
  releaseAll(): void {
    this.releasePending();
  }

  private releasePending(): DispatchResult {
    let protectedInput = false;
    if (this.backend.ownedInput) {
      try { this.backend.ownedInput.releaseAll(); }
      catch (error) { protectedInput = error instanceof WindowsInputPaused; }
    } else {
      protectedInput = this.releaseTrackedInputs();
    }
    this.scheduleRelease();
    if (this.pressedCount() === 0) {
      this.releaseBeforeInput = false;
      const notify = this.releaseObserver;
      this.releaseObserver = undefined;
      notify?.();
      return { ok: true };
    }
    this.releaseBeforeInput = true;
    return { ok: false, reason: 'Windows no confirmó la liberación de toda la entrada.',
      ...(protectedInput ? { protectedInput: true } : {}) };
  }

  /** Los backends sin registro de entregas conservan el seguimiento del despachador. */
  private releaseTrackedInputs(): boolean {
    let protectedInput = false;
    for (const boton of this.botonesPulsados) {
      try {
        // null, no {dx:0,dy:0}: soltar a ciegas no debe mover el cursor
        this.backend.mouseButton(boton, 'up', null);
      } catch (error) {
        protectedInput ||= error instanceof WindowsInputPaused;
        continue;
      }
      this.botonesPulsados.delete(boton);
    }

    for (const tecla of this.teclasPulsadas) {
      try {
        this.backend.keyUp(tecla);
      } catch (error) {
        protectedInput ||= error instanceof WindowsInputPaused;
        continue;
      }
      this.teclasPulsadas.delete(tecla);
    }
    return protectedInput;
  }

  // Seguir intentando sólo las liberaciones sin confirmar, también tras cerrar la sesión.
  private scheduleRelease(): void {
    if (this.pressedCount() && this.releaseRetry === null) {
      this.releaseRetry = setTimeout(() => {
        this.releaseRetry = null;
        this.releaseAll();
      }, 1_000);
      this.releaseRetry.unref();
    } else if (!this.pressedCount() && this.releaseRetry !== null) {
      clearTimeout(this.releaseRetry);
      this.releaseRetry = null;
    }
  }

  private punto(x: number, y: number, monitor: DisplayInfo): AbsolutePoint {
    return toAbsolute(x, y, monitor, this.displays);
  }
}

// -----------------------------------------------------------------------------
// deteccion del fallo silencioso de UIPI
// -----------------------------------------------------------------------------

/**
 * SendInput FALLA EN SILENCIO contra ventanas elevadas.
 *
 * La documentacion de Microsoft lo dice sin rodeos: "neither GetLastError nor
 * the return value will indicate the failure was caused by UIPI blocking". El
 * usuario hace clic, la llamada devuelve exito y NO PASA NADA. Sin avisar,
 * parece que Luxy esta roto.
 *
 * No se puede detectar por el valor de retorno, asi que se detecta por otra via:
 * preguntando por la ventana en primer plano. Esa consulta la hace la capa
 * nativa; aqui esta la decision de que decirle al usuario.
 */
export interface ForegroundWindowInfo {
  title: string;
  elevated: boolean;
}

export function describeElevatedBlock(info: ForegroundWindowInfo | null): string | null {
  if (info === null || !info.elevated) return null;

  const nombre = info.title.trim().length > 0 ? `"${info.title}"` : 'la ventana activa';
  return (
    `${nombre} se ejecuta como administrador, asi que Windows bloquea el control remoto ` +
    'sobre ella. Tus clics y teclas no llegaran mientras esa ventana tenga el foco. ' +
    'No es un fallo de Luxy. Vuelve a una ventana de usuario para reanudar el control.'
  );
}

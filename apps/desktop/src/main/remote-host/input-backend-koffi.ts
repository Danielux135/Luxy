// implementacion real de InputBackend: user32!SendInput a traves de koffi.
//
// El host de usuario comprueba el escritorio activo y la elevación antes de cada
// lote. Windows conserva las barreras de escritorio y de integridad al entregarlo.
import type { Modifier, MouseButton, SpecialKey } from '@luxy/remote-protocol';
import { InputAuthorizationExpired, type InputBackend } from './input-dispatcher.js';
import {
  authorizeWindowsInput, canReleaseWindowsInput, canSendWindowsInput, hostRunsElevated,
  WindowsInputPaused, type InputDesktopApi, type WindowsInputScope, type WindowsInputTarget,
} from './windows-input-guard.js';
import { SENDINPUT_MAX, type AbsolutePoint } from './monitors.js';
import {
  INPUT_KEYBOARD,
  INPUT_MOUSE,
  KEYEVENTF,
  MOUSEEVENTF,
  planButton,
  planKey,
  planMove,
  planScroll,
  planText,
  type InputPlan,
} from './input-plan.js';

/** lo que se necesita de koffi, tipado a mano para no depender de sus tipos */
interface KoffiLike {
  struct(name: string, fields: Record<string, unknown>): unknown;
  union(name: string, fields: Record<string, unknown>): unknown;
  pointer(type: unknown): unknown;
  out(type: unknown): unknown;
  sizeof(type: unknown): number;
  address(value: unknown): bigint;
  decode(value: unknown, type: unknown): unknown;
  load(library: string): { func(...args: unknown[]): (...args: unknown[]) => unknown };
}

interface Union32 extends InputDesktopApi {
  SendInput(count: number, inputs: unknown[], size: number): number;
}

let cargado: { user32: Union32; inputSize: number } | null = null;
let errorDeCarga: string | null = null;

/**
 * carga koffi y declara las funciones. Se hace una sola vez y en perezoso.
 *
 * Es perezoso a proposito: si koffi no cargara, Luxy tiene que seguir
 * arrancando y limitarse a decir que el control remoto no esta disponible. Un
 * fallo aqui no puede impedir que el usuario abra la aplicacion.
 */
async function cargar(): Promise<{ user32: Union32; inputSize: number }> {
  if (cargado !== null) return cargado;
  if (errorDeCarga !== null) throw new Error(errorDeCarga);

  try {
    const modulo = (await import('koffi')) as unknown as { default: KoffiLike };
    const koffi = modulo.default;
    const { screen } = await import('electron');

    // LA DISPOSICION EN MEMORIA IMPORTA. En x64 INPUT mide 40 bytes: 4 de tipo,
    // 4 de relleno por alineacion a 8, y 32 de union. koffi calcula el relleno
    // solo a partir de los tipos, por eso dwExtraInfo va como uintptr y no como
    // uint32: en 32 bits mide 4 y en 64 mide 8, y ponerlo fijo desalinearia
    // toda la estructura en una de las dos arquitecturas.
    const MOUSEINPUT = koffi.struct('LUXY_MOUSEINPUT', {
      dx: 'int32',
      dy: 'int32',
      mouseData: 'uint32',
      dwFlags: 'uint32',
      time: 'uint32',
      dwExtraInfo: 'uintptr',
    });
    const KEYBDINPUT = koffi.struct('LUXY_KEYBDINPUT', {
      wVk: 'uint16',
      wScan: 'uint16',
      dwFlags: 'uint32',
      time: 'uint32',
      dwExtraInfo: 'uintptr',
    });
    const HARDWAREINPUT = koffi.struct('LUXY_HARDWAREINPUT', {
      uMsg: 'uint32',
      wParamL: 'uint16',
      wParamH: 'uint16',
    });
    // el HARDWAREINPUT no se usa, pero tiene que estar: la union mide lo que su
    // miembro mayor, y omitir uno podria cambiar el tamano que se pasa en cbSize
    const INPUT_UNION = koffi.union('LUXY_INPUT_UNION', {
      mi: MOUSEINPUT,
      ki: KEYBDINPUT,
      hi: HARDWAREINPUT,
    });
    const INPUT = koffi.struct('LUXY_INPUT', { type: 'uint32', u: INPUT_UNION });

    const lib = koffi.load('user32.dll');
    const kernel = koffi.load('kernel32.dll');
    const advapi = koffi.load('advapi32.dll');
    const objectInfo = lib.func('GetUserObjectInformationW', 'int', [
      'void *', 'int', 'void *', 'uint32', 'uint32 *',
    ]);
    const tokenInfo = advapi.func('GetTokenInformation', 'int', [
      'void *', 'int', 'void *', 'uint32', 'uint32 *',
    ]);
    const POINT = koffi.struct('LUXY_INPUT_POINT', { x: 'int32', y: 'int32' });
    const RECT = koffi.struct('LUXY_INPUT_RECT', { left: 'int32', top: 'int32', right: 'int32', bottom: 'int32' });
    const GUITHREADINFO = koffi.struct('LUXY_INPUT_GUITHREADINFO', {
      cbSize: 'uint32', flags: 'uint32', active: 'void *', focus: 'void *', capture: 'void *',
      menuOwner: 'void *', moveSize: 'void *', caret: 'void *', caretRect: RECT,
    });
    const getGuiThreadInfo = lib.func('GetGUIThreadInfo', 'int', ['uint32', 'void *']);
    const physicalCursor = lib.func('GetPhysicalCursorPos', 'int', ['void *']);
    const windowAt = lib.func('WindowFromPhysicalPoint', 'void *', [POINT]);

    function pointerWindows(point: AbsolutePoint | null): readonly unknown[] | undefined {
      if (point === null) {
        const cursor = new Int32Array(2);
        if (!physicalCursor(cursor)) return undefined;
        const window = windowAt({ x: cursor[0], y: cursor[1] });
        return window ? [window] : undefined;
      }
      const displays = screen.getAllDisplays().map(display => screen.dipToScreenRect(null, display.bounds));
      if (!displays.length || displays.some(display => display.width <= 0 || display.height <= 0)) return undefined;
      const left = Math.min(...displays.map(display => display.x));
      const top = Math.min(...displays.map(display => display.y));
      const width = Math.max(...displays.map(display => display.x + display.width)) - left;
      const height = Math.max(...displays.map(display => display.y + display.height)) - top;
      // Incluye el píxel contiguo si el redondeo de coordenadas absolutas no coincide.
      const pixels = (value: number, origin: number, extent: number) => new Set([
        origin + Math.round((value * (extent - 1)) / SENDINPUT_MAX),
        origin + Math.floor((value * extent) / (SENDINPUT_MAX + 1)),
      ]);
      const candidates = [...pixels(point.dx, left, width)].flatMap(x =>
        [...pixels(point.dy, top, height)].map(y => windowAt({ x, y })));
      return candidates.every(Boolean) ? candidates : undefined;
    }

    const user32 = {
      SendInput: lib.func('SendInput', 'uint32', [
        'uint32',
        koffi.pointer(INPUT),
        'int32',
      ]) as Union32['SendInput'],
      GetForegroundWindow: lib.func('GetForegroundWindow', 'void *', []) as never,
      GetCurrentThreadId: kernel.func('GetCurrentThreadId', 'uint32', []),
      GetThreadDesktop: lib.func('GetThreadDesktop', 'void *', ['uint32']),
      GetUserObjectInformationW: objectInfo,
      GetWindowThreadProcessId: lib.func('GetWindowThreadProcessId', 'uint32', [
        'void *', 'uint32 *',
      ]),
      GetCurrentProcess: kernel.func('GetCurrentProcess', 'void *', []),
      OpenProcess: kernel.func('OpenProcess', 'void *', ['uint32', 'int', 'uint32']),
      OpenProcessToken: advapi.func('OpenProcessToken', 'int', [
        'void *', 'uint32', koffi.out(koffi.pointer('void *')),
      ]),
      GetTokenInformation: tokenInfo,
      desktopName(desktop: unknown) {
        const value = Buffer.alloc(128);
        const used = new Uint32Array(1);
        if (!objectInfo(desktop, 2, value, value.length, used) ||
          used[0]! < 2 || used[0]! > value.length || used[0]! % 2 !== 0 || value.readUInt16LE(used[0]! - 2) !== 0)
          return undefined;
        return value.toString('utf16le', 0, used[0]! - 2).toLowerCase();
      },
      tokenSid(token: unknown, kind: number) {
        // TOKEN_USER y TOKEN_MANDATORY_LABEL comienzan por un puntero al SID.
        // Windows guarda ese SID dentro del mismo búfer de GetTokenInformation.
        const value = Buffer.alloc(96);
        const used = new Uint32Array(1);
        if (!tokenInfo(token, kind, value, value.length, used) || used[0]! < 16 || used[0]! > value.length)
          return undefined;
        const pointer = koffi.decode(value, 'void *');
        if (typeof pointer !== 'bigint') return undefined;
        const offset = Number(pointer - koffi.address(value));
        if (!Number.isSafeInteger(offset) || offset < koffi.sizeof('void *') * 2 || offset + 8 > used[0]!)
          return undefined;
        const length = 8 + value[offset + 1]! * 4;
        return value[offset] === 1 && length <= 68 && offset + length <= used[0]!
          ? value.subarray(offset, offset + length) : undefined;
      },
      inputWindows(foreground: unknown, target: WindowsInputTarget) {
        const value = Buffer.alloc(koffi.sizeof(GUITHREADINFO));
        value.writeUInt32LE(value.length);
        if (!getGuiThreadInfo(0, value)) return undefined;
        const info = koffi.decode(value, GUITHREADINFO) as {
          active: unknown; focus: unknown; capture: unknown; menuOwner: unknown; moveSize: unknown;
        };
        if (info.active !== foreground) return undefined;
        if (target === 'keyboard') return [info.focus, info.menuOwner, info.moveSize].filter(Boolean);
        if (target === 'mouse-release') return info.capture ? [info.capture] : pointerWindows(null);
        const destinations = pointerWindows(target.pointer);
        return destinations && [...destinations, ...[info.capture, info.menuOwner, info.moveSize].filter(Boolean)];
      },
      CloseHandle: kernel.func('CloseHandle', 'int', ['void *']) as never,
    } as unknown as Union32;

    cargado = { user32, inputSize: koffi.sizeof(INPUT) };
    return cargado;
  } catch (error) {
    errorDeCarga =
      'no se pudo cargar la capa de entrada nativa (koffi): ' +
      (error instanceof Error ? error.message : String(error));
    throw new Error(errorDeCarga);
  }
}

/** convierte el plan puro a la estructura que espera koffi */
function aEstructura(plan: InputPlan): Record<string, unknown> {
  if (plan.kind === 'mouse') {
    return {
      type: INPUT_MOUSE,
      u: {
        mi: {
          dx: plan.dx,
          dy: plan.dy,
          mouseData: plan.mouseData,
          dwFlags: plan.flags,
          // time a 0 = "ahora". Poner una marca propia hace que Windows
          // reordene los eventos si el reloj no coincide con el suyo.
          time: 0,
          dwExtraInfo: 0,
        },
      },
    };
  }

  return {
    type: INPUT_KEYBOARD,
    u: { ki: { wVk: plan.wVk, wScan: plan.wScan, dwFlags: plan.flags, time: 0, dwExtraInfo: 0 } },
  };
}

const MOUSE_UP_BY_DOWN = new Map<number, number>([
  [MOUSEEVENTF.LEFTDOWN, MOUSEEVENTF.LEFTUP],
  [MOUSEEVENTF.RIGHTDOWN, MOUSEEVENTF.RIGHTUP],
  [MOUSEEVENTF.MIDDLEDOWN, MOUSEEVENTF.MIDDLEUP],
]);
const MOUSE_UP_FLAGS = new Set(MOUSE_UP_BY_DOWN.values());

function trackedRelease(input: InputPlan): { id: string; down: boolean; release: InputPlan } | undefined {
  if (input.kind === 'key') {
    const flags = input.flags | KEYEVENTF.KEYUP;
    return {
      id: 'key/' + input.wVk + '/' + input.wScan + '/' + flags,
      down: flags !== input.flags,
      release: { ...input, flags },
    };
  }
  const up = MOUSE_UP_BY_DOWN.get(input.flags);
  const flags = up ?? input.flags;
  if (!MOUSE_UP_FLAGS.has(flags)) return undefined;
  return {
    id: 'mouse/' + flags,
    down: up !== undefined,
    release: { kind: 'mouse', flags, dx: 0, dy: 0, mouseData: 0 },
  };
}

/**
 * backend real. Se construye con create(), que ya ha cargado koffi.
 *
 * Todos los metodos LANZAN si SendInput no acepta los eventos, y eso es
 * correcto: InputDispatcher lo captura y lo convierte en un resultado, que es
 * donde se decidio que se maneja el fallo.
 */
class KoffiInputBackend implements InputBackend {
  private readonly pressed = new Map<string, { release: InputPlan; scope: WindowsInputScope }>();
  readonly ownedInput = {
    count: () => this.pressed.size,
    releaseAll: () => this.releaseOwnedInput(),
  };

  constructor(
    private readonly user32: Union32,
    private readonly inputSize: number,
    private readonly isElevatedControlAllowed?: () => boolean,
  ) {}

  private enviar(plan: InputPlan[], target: WindowsInputTarget, authorized?: () => boolean): void {
    if (plan.length === 0) return;

    const estructuras = plan.map(aEstructura);
    const scope = authorizeWindowsInput(this.user32, this.isElevatedControlAllowed, target);
    if (!scope) throw new WindowsInputPaused();
    if (authorized && !authorized()) throw new InputAuthorizationExpired();
    const aceptados = this.user32.SendInput(estructuras.length, estructuras, this.inputSize);

    // SendInput inserta los eventos en orden. Si aceptó sólo un prefijo,
    // las pulsaciones de ese prefijo siguen perteneciendo a este backend.
    const confirmed = aceptados >= 0 && aceptados <= plan.length ? aceptados : 0;
    for (const event of plan.slice(0, confirmed)) {
      const tracked = trackedRelease(event);
      if (!tracked) continue;
      if (tracked.down) {
        if (!this.pressed.has(tracked.id)) this.pressed.set(tracked.id, { release: tracked.release, scope });
      } else {
        this.pressed.delete(tracked.id);
      }
    }

    // UIPI continúa aplicándose si el foco cambia después de la comprobación.
    if (aceptados !== estructuras.length) {
      throw new Error(
        `SendInput solo acepto ${aceptados} de ${estructuras.length} eventos; ` +
          'la cola de entrada de Windows rechazo el bloque',
      );
    }
  }

  private releaseOwnedInput(): void {
    let failure: unknown;
    for (const [id, { release, scope }] of [...this.pressed].reverse()) {
      try {
        const structures = [aEstructura(release)];
        const target = release.kind === 'key' ? 'keyboard' : 'mouse-release';
        if (!canReleaseWindowsInput(this.user32, scope, target)) throw new WindowsInputPaused();
        if (this.user32.SendInput(1, structures, this.inputSize) !== 1)
          throw new Error('Windows rechazó la liberación de una pulsación de Luxy.');
        this.pressed.delete(id);
      } catch (error) {
        failure ??= error;
      }
    }
    if (failure !== undefined) throw failure;
  }

  moveTo(point: AbsolutePoint, authorized?: () => boolean): void {
    this.enviar(planMove(point), { pointer: point }, authorized);
  }

  mouseButton(button: MouseButton, action: 'down' | 'up', point: AbsolutePoint | null, authorized?: () => boolean): void {
    this.enviar(planButton(button, action, point), { pointer: point }, authorized);
  }

  scroll(point: AbsolutePoint, dx: number, dy: number, authorized?: () => boolean): void {
    this.enviar(planScroll(point, dx, dy), { pointer: point }, authorized);
  }

  keyDown(key: SpecialKey | Modifier, authorized?: () => boolean): void {
    this.enviar(planKey(key, 'down'), 'keyboard', authorized);
  }

  keyUp(key: SpecialKey | Modifier, authorized?: () => boolean): void {
    this.enviar(planKey(key, 'up'), 'keyboard', authorized);
  }

  typeText(text: string, authorized?: () => boolean): void {
    // por lotes: SendInput es atomica y un texto largo en una sola llamada
    // bloquea la cola de entrada del sistema mientras dura
    for (const lote of planText(text)) this.enviar(lote, 'keyboard', authorized);
  }

  inputAvailable(): boolean {
    return canSendWindowsInput(this.user32, this.isElevatedControlAllowed);
  }
}

/**
 * construye el backend real, o explica por que no se pudo.
 *
 * Devuelve el motivo en vez de lanzar para que el llamante pueda seguir con una
 * sesion de SOLO VISUALIZACION: ver la pantalla sin poder tocarla sigue siendo
 * util, y es mejor que no poder conectar.
 */
export async function createKoffiInputBackend(isElevatedControlAllowed?: () => boolean): Promise<
  { ok: true; hostElevated: boolean; backend: InputBackend & { inputAvailable(): boolean } } | { ok: false; reason: string }
> {
  if (process.platform !== 'win32') {
    return { ok: false, reason: 'el control de entrada solo esta implementado en Windows' };
  }

  try {
    const { user32, inputSize } = await cargar();
    return { ok: true, hostElevated: hostRunsElevated(user32), backend: new KoffiInputBackend(user32, inputSize, isElevatedControlAllowed) };
  } catch (error) {
    return { ok: false, reason: error instanceof Error ? error.message : String(error) };
  }
}

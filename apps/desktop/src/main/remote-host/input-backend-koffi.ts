// implementacion real de InputBackend: user32!SendInput a traves de koffi.
//
// El host de usuario comprueba el escritorio activo y la elevación antes de cada
// lote. Windows conserva las barreras de escritorio y de integridad al entregarlo.
import type { Modifier, MouseButton, SpecialKey } from '@luxy/remote-protocol';
import { InputAuthorizationExpired, type InputBackend } from './input-dispatcher.js';
import { canSendWindowsInput, hostRunsElevated, WindowsInputPaused, type InputDesktopApi } from './windows-input-guard.js';
import type { AbsolutePoint } from './monitors.js';
import {
  INPUT_KEYBOARD,
  INPUT_MOUSE,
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

    const user32 = {
      SendInput: lib.func('SendInput', 'uint32', [
        'uint32',
        koffi.pointer(INPUT),
        'int32',
      ]) as Union32['SendInput'],
      GetForegroundWindow: lib.func('GetForegroundWindow', 'void *', []) as never,
      GetCurrentThreadId: kernel.func('GetCurrentThreadId', 'uint32', []),
      GetThreadDesktop: lib.func('GetThreadDesktop', 'void *', ['uint32']),
      GetUserObjectInformationW: lib.func('GetUserObjectInformationW', 'int', [
        'void *', 'int', 'void *', 'uint32', 'uint32 *',
      ]),
      GetWindowThreadProcessId: lib.func('GetWindowThreadProcessId', 'uint32', [
        'void *', 'uint32 *',
      ]),
      GetCurrentProcess: kernel.func('GetCurrentProcess', 'void *', []),
      OpenProcess: kernel.func('OpenProcess', 'void *', ['uint32', 'int', 'uint32']),
      OpenProcessToken: advapi.func('OpenProcessToken', 'int', [
        'void *', 'uint32', koffi.out(koffi.pointer('void *')),
      ]),
      GetTokenInformation: advapi.func('GetTokenInformation', 'int', [
        'void *', 'int', 'void *', 'uint32', 'uint32 *',
      ]),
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

/**
 * backend real. Se construye con create(), que ya ha cargado koffi.
 *
 * Todos los metodos LANZAN si SendInput no acepta los eventos, y eso es
 * correcto: InputDispatcher lo captura y lo convierte en un resultado, que es
 * donde se decidio que se maneja el fallo.
 */
class KoffiInputBackend implements InputBackend {
  constructor(
    private readonly user32: Union32,
    private readonly inputSize: number,
  ) {}

  private enviar(plan: InputPlan[], authorized?: () => boolean): void {
    if (plan.length === 0) return;

    if (!this.inputAvailable()) throw new WindowsInputPaused();
    const estructuras = plan.map(aEstructura);
    if (authorized && !authorized()) throw new InputAuthorizationExpired();
    const aceptados = this.user32.SendInput(estructuras.length, estructuras, this.inputSize);

    // UIPI continúa aplicándose si el foco cambia después de la comprobación.
    if (aceptados !== estructuras.length) {
      throw new Error(
        `SendInput solo acepto ${aceptados} de ${estructuras.length} eventos; ` +
          'la cola de entrada de Windows rechazo el bloque',
      );
    }
  }

  moveTo(point: AbsolutePoint, authorized?: () => boolean): void {
    this.enviar(planMove(point), authorized);
  }

  mouseButton(button: MouseButton, action: 'down' | 'up', point: AbsolutePoint | null, authorized?: () => boolean): void {
    this.enviar(planButton(button, action, point), authorized);
  }

  scroll(point: AbsolutePoint, dx: number, dy: number, authorized?: () => boolean): void {
    this.enviar(planScroll(point, dx, dy), authorized);
  }

  keyDown(key: SpecialKey | Modifier, authorized?: () => boolean): void {
    this.enviar(planKey(key, 'down'), authorized);
  }

  keyUp(key: SpecialKey | Modifier, authorized?: () => boolean): void {
    this.enviar(planKey(key, 'up'), authorized);
  }

  typeText(text: string, authorized?: () => boolean): void {
    // por lotes: SendInput es atomica y un texto largo en una sola llamada
    // bloquea la cola de entrada del sistema mientras dura
    for (const lote of planText(text)) this.enviar(lote, authorized);
  }

  inputAvailable(): boolean {
    return canSendWindowsInput(this.user32);
  }
}

/**
 * construye el backend real, o explica por que no se pudo.
 *
 * Devuelve el motivo en vez de lanzar para que el llamante pueda seguir con una
 * sesion de SOLO VISUALIZACION: ver la pantalla sin poder tocarla sigue siendo
 * util, y es mejor que no poder conectar.
 */
export async function createKoffiInputBackend(): Promise<
  { ok: true; hostElevated: boolean; backend: InputBackend & { inputAvailable(): boolean } } | { ok: false; reason: string }
> {
  if (process.platform !== 'win32') {
    return { ok: false, reason: 'el control de entrada solo esta implementado en Windows' };
  }

  try {
    const { user32, inputSize } = await cargar();
    return { ok: true, hostElevated: hostRunsElevated(user32), backend: new KoffiInputBackend(user32, inputSize) };
  } catch (error) {
    return { ok: false, reason: error instanceof Error ? error.message : String(error) };
  }
}

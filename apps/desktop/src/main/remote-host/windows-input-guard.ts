/** Windows sólo recibe entrada remota en el escritorio interactivo de usuario. */
export interface InputDesktopApi {
  GetCurrentThreadId(): number;
  GetThreadDesktop(thread: number): unknown;
  GetUserObjectInformationW(
    desktop: unknown,
    index: number,
    value: Uint32Array,
    length: number,
    used: Uint32Array,
  ): number;
  GetCurrentProcess(): unknown;
  GetForegroundWindow(): unknown;
  GetWindowThreadProcessId(window: unknown, pid: Uint32Array): number;
  OpenProcess(access: number, inherit: number, pid: number): unknown;
  OpenProcessToken(process: unknown, access: number, token: unknown[]): number;
  GetTokenInformation(
    token: unknown,
    kind: number,
    value: Uint32Array,
    length: number,
    used: Uint32Array,
  ): number;
  CloseHandle(handle: unknown): number;
}

export class WindowsInputPaused extends Error {
  constructor() {
    super('Entrada en pausa por protección de Windows.');
  }
}

const UOI_IO = 6;
const TOKEN_QUERY = 0x0008;
const TOKEN_ELEVATION = 20;
const TOKEN_UI_ACCESS = 26;
const PROCESS_QUERY_LIMITED_INFORMATION = 0x1000;

function tokenFlagClear(api: InputDesktopApi, token: unknown, kind: number): boolean {
  const flag = new Uint32Array([1]);
  const used = new Uint32Array(1);
  return (
    Boolean(api.GetTokenInformation(token, kind, flag, flag.byteLength, used)) &&
    used[0] === flag.byteLength &&
    flag[0] === 0
  );
}

function ordinaryProcess(api: InputDesktopApi, process: unknown, host = false): boolean {
  const token = [null] as unknown[];
  if (!api.OpenProcessToken(process, TOKEN_QUERY, token) || !token[0]) return false;
  try {
    return (
      tokenFlagClear(api, token[0], TOKEN_ELEVATION) &&
      (!host || tokenFlagClear(api, token[0], TOKEN_UI_ACCESS))
    );
  } finally {
    api.CloseHandle(token[0]);
  }
}

/** Consulta el escritorio del propio hilo. Nunca abre ni cambia al escritorio seguro. */
export function canSendWindowsInput(api: InputDesktopApi): boolean {
  try {
    const desktop = api.GetThreadDesktop(api.GetCurrentThreadId());
    const receivesInput = new Uint32Array(1);
    const used = new Uint32Array(1);
    if (
      !desktop ||
      !api.GetUserObjectInformationW(
        desktop,
        UOI_IO,
        receivesInput,
        receivesInput.byteLength,
        used,
      ) ||
      used[0] !== receivesInput.byteLength ||
      !receivesInput[0]
    )
      return false;

    // También denegamos si el propio host fue lanzado como administrador: UIPI
    // debe seguir protegiendo un cambio de foco entre este sondeo y SendInput.
    if (!ordinaryProcess(api, api.GetCurrentProcess(), true)) return false;
    const window = api.GetForegroundWindow();
    const pid = new Uint32Array(1);
    if (!window || !api.GetWindowThreadProcessId(window, pid) || !pid[0]) return false;
    const process = api.OpenProcess(PROCESS_QUERY_LIMITED_INFORMATION, 0, pid[0]);
    if (!process) return false;
    try {
      return ordinaryProcess(api, process);
    } finally {
      api.CloseHandle(process);
    }
  } catch {
    return false;
  }
}

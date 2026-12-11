import type { AbsolutePoint } from './monitors.js';

export type WindowsInputTarget = { pointer: AbsolutePoint | null } | 'keyboard' | 'mouse-release';

export interface WindowsInputScope {
  desktop: unknown;
  elevated: boolean;
  user: Buffer;
  session: number;
  integrity: number;
}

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
  desktopName(desktop: unknown): string | undefined;
  tokenSid(token: unknown, kind: number): Buffer | undefined;
  inputWindows(foreground: unknown, target: WindowsInputTarget): readonly unknown[] | undefined;
  CloseHandle(handle: unknown): number;
}

export class WindowsInputPaused extends Error {
  constructor() {
    super('Entrada en pausa por protección de Windows.');
  }
}

const UOI_IO = 6;
const TOKEN_QUERY = 0x0008;
const TOKEN_USER = 1;
const TOKEN_SESSION_ID = 12;
const TOKEN_ELEVATION = 20;
const TOKEN_INTEGRITY_LEVEL = 25;
const TOKEN_UI_ACCESS = 26;
const HIGH_INTEGRITY = 0x3000;
const PROCESS_QUERY_LIMITED_INFORMATION = 0x1000;

function tokenDword(api: InputDesktopApi, token: unknown, kind: number): number | undefined {
  const flag = new Uint32Array(1);
  const used = new Uint32Array(1);
  if (!api.GetTokenInformation(token, kind, flag, flag.byteLength, used) || used[0] !== flag.byteLength)
    return undefined;
  return flag[0];
}

function readToken<T>(api: InputDesktopApi, process: unknown, read: (token: unknown) => T): T | undefined {
  const token = [null] as unknown[];
  if (!api.OpenProcessToken(process, TOKEN_QUERY, token) || !token[0]) return undefined;
  try {
    return read(token[0]);
  } finally {
    api.CloseHandle(token[0]);
  }
}

/** An unavailable query cannot justify telling the operator that Luxy is elevated. */
export function hostRunsElevated(api: InputDesktopApi): boolean {
  try { return readToken(api, api.GetCurrentProcess(), token => tokenDword(api, token, TOKEN_ELEVATION)) === 1; }
  catch { return false; }
}

function receivesInput(api: InputDesktopApi, desktop: unknown): boolean {
  const active = new Uint32Array(1);
  const used = new Uint32Array(1);
  return !!desktop && !!api.GetUserObjectInformationW(desktop, UOI_IO, active, active.byteLength, used) &&
    used[0] === active.byteLength && active[0] !== 0;
}

function ownerPid(api: InputDesktopApi, window: unknown): number {
  const pid = new Uint32Array(1);
  return window && api.GetWindowThreadProcessId(window, pid) ? pid[0]! : 0;
}

function readTarget<T>(api: InputDesktopApi, pid: number, read: (token: unknown) => T): T | undefined {
  if (!pid) return undefined;
  const process = api.OpenProcess(PROCESS_QUERY_LIMITED_INFORMATION, 0, pid);
  if (!process) return undefined;
  try { return readToken(api, process, read); }
  finally { api.CloseHandle(process); }
}

function account(api: InputDesktopApi, token: unknown) {
  const user = api.tokenSid(token, TOKEN_USER);
  const integrity = api.tokenSid(token, TOKEN_INTEGRITY_LEVEL);
  const session = tokenDword(api, token, TOKEN_SESSION_ID);
  // S-1-16-<RID> es la etiqueta obligatoria de integridad, no un SID de usuario.
  if (!user || !session || !integrity || integrity.byteLength !== 12 || integrity[0] !== 1 ||
    integrity[1] !== 1 || integrity.readUIntBE(2, 6) !== 16) return undefined;
  return { user, integrity: integrity.readUInt32LE(8), session };
}

function isUserAccount(sid: Buffer): boolean {
  if (sid.length !== 28 || sid[0] !== 1 || sid[1] !== 5) return false;
  const authority = sid.readUIntBE(2, 6);
  const category = sid.readUInt32LE(8);
  // Cuentas de Windows locales/de dominio y cuentas de Microsoft Entra.
  return (authority === 5 && category === 21) || (authority === 12 && category === 1);
}

function probeWindowsInput(
  api: InputDesktopApi,
  isElevatedControlAllowed: (() => boolean) | undefined,
  target?: WindowsInputTarget,
  recorded?: WindowsInputScope,
): WindowsInputScope | undefined {
  try {
    const desktop = api.GetThreadDesktop(api.GetCurrentThreadId());
    if (!receivesInput(api, desktop) || (recorded && desktop !== recorded.desktop)) return undefined;
    const host = readToken(api, api.GetCurrentProcess(), (token): WindowsInputScope | undefined => {
      if (tokenDword(api, token, TOKEN_UI_ACCESS) !== 0) return undefined;
      const elevated = tokenDword(api, token, TOKEN_ELEVATION);
      if (elevated !== 0 && (elevated !== 1 || api.desktopName(desktop) !== 'default' ||
        (!recorded && isElevatedControlAllowed?.() !== true))) return undefined;
      const identity = account(api, token);
      if (!identity || !isUserAccount(identity.user)) return undefined;
      if (elevated === 0 && identity.integrity < HIGH_INTEGRITY) return { desktop, elevated: false, ...identity };
      if (elevated !== 1 || identity.integrity !== HIGH_INTEGRITY) return undefined;
      return { desktop, elevated: true, ...identity };
    });
    if (!host || (recorded && (host.elevated !== recorded.elevated || host.session !== recorded.session ||
      host.integrity !== recorded.integrity || !host.user.equals(recorded.user)))) return undefined;

    const foreground = api.GetForegroundWindow();
    const foregroundPid = ownerPid(api, foreground);
    if (!host.elevated && !recorded) {
      return readTarget(api, foregroundPid, token =>
        tokenDword(api, token, TOKEN_ELEVATION) === 0 && tokenDword(api, token, TOKEN_UI_ACCESS) === 0) === true
        ? host : undefined;
    }

    const destinations = target ? api.inputWindows(foreground, target) : [];
    if (!foregroundPid || !destinations) return undefined;
    const windows = [foreground, ...destinations];
    const pids = windows.map(window => ownerPid(api, window));
    for (const pid of new Set(pids)) {
      const allowed = readTarget(api, pid, token => {
        if (tokenDword(api, token, TOKEN_UI_ACCESS) !== 0) return false;
        const identity = account(api, token);
        return !!identity && identity.session === host.session && identity.integrity <= host.integrity &&
          identity.user.equals(host.user);
      });
      if (!allowed) return undefined;
    }

    if (api.GetThreadDesktop(api.GetCurrentThreadId()) !== desktop ||
      !receivesInput(api, desktop) || api.GetForegroundWindow() !== foreground) return undefined;
    const current = target ? api.inputWindows(foreground, target) : [];
    return !!current && current.length === destinations.length &&
      current.every((window, index) => window === destinations[index]) &&
      windows.every((window, index) => ownerPid(api, window) === pids[index]) &&
      (recorded !== undefined || isElevatedControlAllowed?.() === true) ? host : undefined;
  } catch {
    return undefined;
  }
}

/** Revalida el destinatario antes de entrar en la cola global de Windows. */
export function authorizeWindowsInput(
  api: InputDesktopApi,
  isElevatedControlAllowed?: () => boolean,
  target?: WindowsInputTarget,
): WindowsInputScope | undefined {
  return probeWindowsInput(api, isElevatedControlAllowed, target);
}

export function canSendWindowsInput(
  api: InputDesktopApi,
  isElevatedControlAllowed?: () => boolean,
  target?: WindowsInputTarget,
): boolean {
  return !!authorizeWindowsInput(api, isElevatedControlAllowed, target);
}

/** La limpieza sólo continúa en el mismo contexto que ya recibió el DOWN. */
export function canReleaseWindowsInput(
  api: InputDesktopApi,
  scope: WindowsInputScope,
  target: 'keyboard' | 'mouse-release',
): boolean {
  return !!probeWindowsInput(api, undefined, target, scope);
}

interface DesktopStatusApi {
  ownSession(out: Uint32Array): number;
  sessionInfo(session: number, out: unknown[], bytes: Uint32Array): number;
  sessionHeader(buffer: unknown): readonly number[];
  releaseSessionInfo(buffer: unknown): void;
  inputDesktop(): unknown;
  desktopName(desktop: unknown, out: Buffer, bytes: Uint32Array): number;
  closeDesktop(desktop: unknown): void;
}

/** Misma condición que DesktopGuard.Validate del capturador Windows x64. */
export function verifyWindowsDesktop(api: DesktopStatusApi): boolean {
  try {
    const own = new Uint32Array(1);
    if (!api.ownSession(own) || !own[0]) return false;
    const info = [null] as unknown[];
    const bytes = new Uint32Array(1);
    if (!api.sessionInfo(own[0], info, bytes) || !info[0]) return false;
    try {
      if (bytes[0]! < 20) return false;
      const [level, , session, state, flags] = api.sessionHeader(info[0]);
      if (level !== 1 || session !== own[0] || state !== 0 || flags !== 1) return false;
    } finally { api.releaseSessionInfo(info[0]); }

    const desktop = api.inputDesktop();
    if (!desktop) return false;
    try {
      const name = Buffer.alloc(128);
      bytes[0] = 0;
      if (!api.desktopName(desktop, name, bytes) || !bytes[0] || bytes[0] > name.byteLength) return false;
      return name.toString('utf16le', 0, bytes[0]).split('\0', 1)[0]?.toLowerCase() === 'default';
    } finally { api.closeDesktop(desktop); }
  } catch { return false; }
}

/** Consulta sólo la sesión del proceso y el nombre del escritorio de entrada. */
export async function createWindowsDesktopStatus(): Promise<() => boolean> {
  if (process.platform !== 'win32' || process.arch !== 'x64') return () => false;
  try {
    const { default: koffi } = await import('koffi');
    const kernel = koffi.load('kernel32.dll');
    const user = koffi.load('user32.dll');
    const terminal = koffi.load('wtsapi32.dll');
    const sessionId = kernel.func('ProcessIdToSessionId', 'int', ['uint32', 'uint32 *']);
    const sessionInfo = terminal.func('WTSQuerySessionInformationW', 'int', [
      'void *', 'int', 'int', koffi.out(koffi.pointer('void *')), 'uint32 *',
    ]);
    const open = user.func('OpenInputDesktop', 'void *', ['uint32', 'int', 'uint32']);
    const name = user.func('GetUserObjectInformationW', 'int', ['void *', 'int', 'void *', 'uint32', 'uint32 *']);
    const api: DesktopStatusApi = {
      ownSession: out => sessionId(process.pid, out),
      sessionInfo: (session, out, bytes) => sessionInfo(null, session, 25, out, bytes),
      // WTSINFOEXW x64: DWORD Level, alineación a 8 y tres DWORD de SessionInfoExLevel1.
      sessionHeader: buffer => koffi.decode(buffer, 'uint32', 5) as number[],
      releaseSessionInfo: terminal.func('WTSFreeMemory', 'void', ['void *']),
      inputDesktop: () => open(0, 0, 1),
      desktopName: (desktop, out, bytes) => name(desktop, 2, out, out.byteLength, bytes),
      closeDesktop: user.func('CloseDesktop', 'int', ['void *']),
    };
    return () => verifyWindowsDesktop(api);
  } catch { return () => false; }
}

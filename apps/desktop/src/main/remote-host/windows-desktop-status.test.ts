import { expect, it, vi } from 'vitest';
import { verifyWindowsDesktop } from './windows-desktop-status.js';

function probe(header = [1, 0, 7, 0, 1], name = 'Default') {
  const sessionHandle = {};
  const desk = {};
  return {
    ownSession: (out: Uint32Array) => { out[0] = 7; return 1; },
    sessionInfo: (_session: number, out: unknown[], bytes: Uint32Array) => {
      out[0] = sessionHandle;
      bytes[0] = 20;
      return 1;
    },
    sessionHeader: () => header,
    releaseSessionInfo: vi.fn(),
    inputDesktop: vi.fn(() => desk),
    desktopName: (_desktop: unknown, out: Buffer, bytes: Uint32Array) => {
      bytes[0] = out.write(name, 'utf16le') + 2;
      return 1;
    },
    closeDesktop: vi.fn(),
  };
}

it('permite sólo el escritorio Default de la sesión WTS activa y desbloqueada', () => {
  const ready = probe();
  expect(verifyWindowsDesktop(ready)).toBe(true);
  expect(ready.releaseSessionInfo).toHaveBeenCalledOnce();
  expect(ready.closeDesktop).toHaveBeenCalledOnce();
  for (const header of [[0, 0, 7, 0, 1], [1, 0, 8, 0, 1], [1, 0, 7, 4, 1], [1, 0, 7, 0, 0], [1, 0, 7, 0, -1]]) {
    const denied = probe(header);
    expect(verifyWindowsDesktop(denied)).toBe(false);
    expect(denied.releaseSessionInfo).toHaveBeenCalledOnce();
    expect(denied.inputDesktop).not.toHaveBeenCalled();
  }
  const secure = probe(undefined, 'Winlogon');
  expect(verifyWindowsDesktop(secure)).toBe(false);
  expect(secure.closeDesktop).toHaveBeenCalledOnce();
});

it('rechaza consultas incompletas sin intentar abrir ni cambiar de escritorio', () => {
  const api = probe();
  const complete = api.sessionInfo;
  api.sessionInfo = (session, out, bytes) => {
    complete(session, out, bytes);
    bytes[0] = 19;
    return 1;
  };
  expect(verifyWindowsDesktop(api)).toBe(false);
  expect(api.releaseSessionInfo).toHaveBeenCalledOnce();
  expect(api.inputDesktop).not.toHaveBeenCalled();
});

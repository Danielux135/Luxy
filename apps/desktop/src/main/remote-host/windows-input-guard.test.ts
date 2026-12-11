import { describe, expect, it, vi } from 'vitest';
import {
  authorizeWindowsInput, canReleaseWindowsInput, canSendWindowsInput, hostRunsElevated, type InputDesktopApi,
} from './windows-input-guard.js';

function windows() {
  const api: InputDesktopApi = {
    GetCurrentThreadId: () => 10,
    GetThreadDesktop: () => 'own-desktop',
    GetUserObjectInformationW: (desktop, index, value, length, used) => {
      expect([desktop, index, length]).toEqual(['own-desktop', 6, 4]);
      value[0] = 1;
      used[0] = 4;
      return 1;
    },
    GetCurrentProcess: () => 'self',
    GetForegroundWindow: () => 'window',
    GetWindowThreadProcessId: (_, pid) => {
      pid[0] = 42;
      return 9;
    },
    OpenProcess: (access, inherit, pid) => {
      expect([access, inherit, pid]).toEqual([0x1000, 0, 42]);
      return 'foreground';
    },
    OpenProcessToken: (process, access, token) => {
      expect(access).toBe(8);
      token[0] = process + '-token';
      return 1;
    },
    GetTokenInformation: (_, kind, value, length, used) => {
      expect([12, 20, 26]).toContain(kind);
      expect(length).toBe(4);
      value[0] = kind === 12 ? 1 : 0;
      used[0] = 4;
      return 1;
    },
    desktopName: () => 'default',
    tokenSid: (_, kind) => kind === 1 ? sid(5, 21, 100, 200, 300, 1000)
      : kind === 25 ? sid(16, 0x2000) : undefined,
    inputWindows: () => [],
    CloseHandle: vi.fn(() => 1),
  };
  return api;
}

function sid(authority: number, ...subauthorities: number[]): Buffer {
  const value = Buffer.alloc(8 + 4 * subauthorities.length);
  value[0] = 1;
  value[1] = subauthorities.length;
  value.writeUIntBE(authority, 2, 6);
  subauthorities.forEach((valuePart, index) => value.writeUInt32LE(valuePart, 8 + 4 * index));
  return value;
}

function elevatedWindows() {
  const api = windows();
  const facts = {
    hostUser: sid(5, 21, 100, 200, 300, 1000),
    targetUser: sid(5, 21, 100, 200, 300, 1000),
    hostIntegrity: 0x3000, targetIntegrity: 0x3000,
    hostSession: 1, targetSession: 1,
    hostUiAccess: 0, targetUiAccess: 0,
  };
  api.GetTokenInformation = (token, kind, value, _, used) => {
    const host = token === 'self-token';
    const answer = kind === 20 ? 1 :
      kind === 26 ? (host ? facts.hostUiAccess : facts.targetUiAccess) :
      kind === 12 ? (host ? facts.hostSession : facts.targetSession) : undefined;
    if (answer === undefined) return 0;
    value[0] = answer;
    used[0] = 4;
    return 1;
  };
  api.tokenSid = (token, kind) => {
    const host = token === 'self-token';
    if (kind === 1) return host ? facts.hostUser : facts.targetUser;
    if (kind === 25) return sid(16, host ? facts.hostIntegrity : facts.targetIntegrity);
    return undefined;
  };
  return { api, facts };
}

describe('puerta de entrada del host Windows', () => {
  it('sólo avisa de elevación si Windows la confirma en el token de Luxy', () => {
    const api = windows();
    expect(hostRunsElevated(api)).toBe(false);
    api.GetTokenInformation = (token, kind, flag, length, used) => {
      expect([token,kind]).toEqual(['self-token',20]); flag[0]=1; used[0]=length; return 1;
    };
    expect(hostRunsElevated(api)).toBe(true);
    api.GetTokenInformation = () => 1;
    expect(hostRunsElevated(api)).toBe(false);
    api.OpenProcessToken = () => 0;
    expect(hostRunsElevated(api)).toBe(false);
  });
  it('autoriza sólo escritorio interactivo, host ordinario y aplicación ordinaria', () => {
    const api = windows();
    expect(canSendWindowsInput(api)).toBe(true);
    expect(vi.mocked(api.CloseHandle).mock.calls).toEqual([
      ['self-token'],
      ['foreground-token'],
      ['foreground'],
    ]);
  });

  it.each(['self-token', 'foreground-token'])(
    'detiene la entrada si %s está elevado',
    (elevated) => {
      const api = windows();
      api.GetTokenInformation = (token, _, value, __, used) => {
        value[0] = Number(token === elevated);
        used[0] = 4;
        return 1;
      };
      expect(canSendWindowsInput(api)).toBe(false);
    },
  );

  it('rehúsa entrada desde un host con privilegio UIAccess', () => {
    const api = windows();
    api.GetTokenInformation = (_, kind, value, __, used) => {
      value[0] = Number(kind === 26);
      used[0] = 4;
      return 1;
    };
    expect(canSendWindowsInput(api)).toBe(false);
  });

  it.each(['inactivo', 'consulta fallida', 'respuesta truncada'])(
    'deniega escritorio %s',
    (failure) => {
      const api = windows();
      api.GetUserObjectInformationW = (_, __, result, ___, used) => {
        result[0] = Number(failure !== 'inactivo');
        used[0] = failure === 'respuesta truncada' ? 3 : 4;
        return Number(failure !== 'consulta fallida');
      };
      expect(canSendWindowsInput(api)).toBe(false);
      expect(api.CloseHandle).not.toHaveBeenCalled();
    },
  );

  it.each([
    'GetThreadDesktop',
    'GetForegroundWindow',
    'GetWindowThreadProcessId',
    'OpenProcess',
    'OpenProcessToken',
    'GetTokenInformation',
  ] as const)('deniega si %s falla', (operation) => {
    const api = windows();
    api[operation] = () => 0;
    expect(canSendWindowsInput(api)).toBe(false);
  });

  it('rechaza un identificador de token vacío aun si Windows notificó éxito', () => {
    const api = windows();
    api.OpenProcessToken = () => 1;
    expect(canSendWindowsInput(api)).toBe(false);
    expect(api.CloseHandle).not.toHaveBeenCalled();
  });

  it('rechaza el PID vacío o una respuesta parcial del token', () => {
    const api = windows();
    api.GetWindowThreadProcessId = () => 12;
    const open = vi.spyOn(api, 'OpenProcess');
    expect(canSendWindowsInput(api)).toBe(false);
    expect(open).not.toHaveBeenCalled();
    const partial = windows();
    partial.GetTokenInformation = (_, __, result) => {
      result[0] = 0;
      return 1;
    };
    expect(canSendWindowsInput(partial)).toBe(false);
  });

  it('cierra los handles aun cuando falle el sondeo del proceso en primer plano', () => {
    const api = windows();
    const normal = api.GetTokenInformation;
    api.GetTokenInformation = (...args) => {
      if (args[0] === 'foreground-token') throw new Error('denegado');
      return normal(...args);
    };
    expect(canSendWindowsInput(api)).toBe(false);
    expect(vi.mocked(api.CloseHandle).mock.calls).toEqual([
      ['self-token'],
      ['foreground-token'],
      ['foreground'],
    ]);
  });

  it('un host elevado ordinario exige consentimiento actual y comprueba el foco antes de cada lote', () => {
    const { api, facts } = elevatedWindows();
    const inputWindows = vi.spyOn(api, 'inputWindows').mockReturnValue(['child']);
    const readToken = vi.spyOn(api, 'tokenSid');
    expect(canSendWindowsInput(api, undefined, 'keyboard')).toBe(false);
    expect(readToken).not.toHaveBeenCalled();
    expect(inputWindows).not.toHaveBeenCalled();
    expect(canSendWindowsInput(api, () => true, 'keyboard')).toBe(true);
    expect(inputWindows).toHaveBeenCalledTimes(2);
    facts.targetIntegrity = 0x2000;
    expect(canSendWindowsInput(api, () => true, 'keyboard')).toBe(true);
  });

  it.each([
    ['cuenta de destino distinta', { targetUser: sid(5, 21, 100, 200, 300, 1001) }],
    ['sesión de destino distinta', { targetSession: 2 }],
    ['sesión de servicios', { hostSession: 0, targetSession: 0 }],
    ['cuenta SYSTEM', { hostUser: sid(5, 18), targetUser: sid(5, 18), hostIntegrity: 0x4000 }],
    ['nivel de integridad SYSTEM', { hostIntegrity: 0x4000 }],
    ['usuario SYSTEM con etiqueta alta', { hostUser: sid(5, 18), targetUser: sid(5, 18) }],
    ['integridad de destino superior', { targetIntegrity: 0x4000 }],
    ['host con UIAccess', { hostUiAccess: 1 }],
    ['destino con UIAccess', { targetUiAccess: 1 }],
  ])('mantiene bloqueado el control elevado ante %s', (_, changes) => {
    const { api, facts } = elevatedWindows();
    Object.assign(facts, changes);
    expect(canSendWindowsInput(api, () => true, 'keyboard')).toBe(false);
  });

  it('rechaza otro escritorio interactivo, las consultas incompletas y las ventanas que cambian', () => {
    const { api } = elevatedWindows();
    const name = vi.spyOn(api, 'desktopName').mockReturnValueOnce('winlogon').mockReturnValueOnce(undefined);
    expect(canSendWindowsInput(api, () => true)).toBe(false);
    expect(canSendWindowsInput(api, () => true)).toBe(false);
    name.mockReturnValue('default');
    vi.spyOn(api, 'inputWindows').mockReturnValueOnce(['hover']).mockReturnValueOnce(['other-target']);
    expect(canSendWindowsInput(api, () => true, { pointer: null })).toBe(false);
    const lease = vi.fn<() => boolean>().mockReturnValueOnce(true).mockReturnValueOnce(false);
    expect(canSendWindowsInput(api, lease)).toBe(false);
    vi.spyOn(api, 'tokenSid').mockReturnValue(undefined);
    expect(canSendWindowsInput(api, () => true)).toBe(false);
  });

  it('verifica también el proceso bajo el puntero aunque el primer plano esté permitido', () => {
    const { api } = elevatedWindows();
    api.GetWindowThreadProcessId = (window, pid) => {
      pid[0] = window === 'hover' ? 77 : 42;
      return 9;
    };
    api.OpenProcess = (_, __, pid) => pid === 77 ? 'different-user' : 'foreground';
    const originalSid = api.tokenSid;
    api.tokenSid = (token, kind) => token === 'different-user-token' && kind === 1
      ? sid(5, 21, 100, 200, 300, 2000) : originalSid(token, kind);
    api.inputWindows = () => ['hover'];
    expect(canSendWindowsInput(api, () => true)).toBe(true);
    expect(canSendWindowsInput(api, () => true, { pointer: null })).toBe(false);
  });

  it('tras caducar el permiso sólo autoriza una liberación dentro del contexto ya registrado', () => {
    const { api, facts } = elevatedWindows();
    const scope = authorizeWindowsInput(api, () => true, { pointer: null });
    expect(scope).toBeDefined();
    expect(canSendWindowsInput(api)).toBe(false);
    expect(canReleaseWindowsInput(api, scope!, 'mouse-release')).toBe(true);

    vi.spyOn(api, 'GetThreadDesktop').mockReturnValueOnce('other-desktop');
    expect(canReleaseWindowsInput(api, scope!, 'mouse-release')).toBe(false);
    vi.spyOn(api, 'desktopName').mockReturnValueOnce('winlogon');
    expect(canReleaseWindowsInput(api, scope!, 'mouse-release')).toBe(false);
    facts.hostSession = 2;
    expect(canReleaseWindowsInput(api, scope!, 'keyboard')).toBe(false);
    facts.hostSession = 1;
    facts.hostUser = sid(5, 21, 100, 200, 300, 1001);
    expect(canReleaseWindowsInput(api, scope!, 'keyboard')).toBe(false);
    facts.hostUser = facts.targetUser;
    facts.targetIntegrity = 0x4000;
    expect(canReleaseWindowsInput(api, scope!, 'mouse-release')).toBe(false);
    facts.targetIntegrity = 0x3000;
    facts.targetUiAccess = 1;
    expect(canReleaseWindowsInput(api, scope!, 'keyboard')).toBe(false);
  });
});

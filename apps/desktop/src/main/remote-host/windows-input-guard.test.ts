import { describe, expect, it, vi } from 'vitest';
import { canSendWindowsInput, hostRunsElevated, type InputDesktopApi } from './windows-input-guard.js';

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
      expect([20, 26]).toContain(kind);
      expect(length).toBe(4);
      value[0] = 0;
      used[0] = 4;
      return 1;
    },
    CloseHandle: vi.fn(() => 1),
  };
  return api;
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
});

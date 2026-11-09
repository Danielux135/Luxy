import { describe, expect, it, vi } from 'vitest';
import type { CliAccountStatus, CliLoginUpdate, LocalCliProvider } from '@luxy/shared';
import type { CliLoginHandle, CliLoginResult } from '@luxy/agent/dist/cli-account.js';
import { CliAccountsService, describeLoginEnd, type CliAccountsDeps } from './cli-accounts.js';

function account(
  provider: LocalCliProvider,
  session: CliAccountStatus['session'],
): CliAccountStatus {
  return {
    provider,
    installed: true,
    version: '1.0.0',
    session,
    configuredModel: null,
    configuredModelKnown: null,
    catalog: null,
    checkedAt: '2026-11-09T15:00:00.000Z',
  };
}

/** un inicio de sesion de mentira que se termina desde la prueba */
function fakeLogin(): {
  handle: CliLoginHandle;
  codes: string[];
  end: (result: Partial<CliLoginResult>) => void;
  cancel: ReturnType<typeof vi.fn>;
} {
  const codes: string[] = [];
  let resolve: (result: CliLoginResult) => void = () => undefined;
  const finished = new Promise<CliLoginResult>((done) => {
    resolve = done;
  });
  const cancel = vi.fn(() => resolve({ exitCode: null, timedOut: false, cancelled: true }));
  return {
    handle: {
      submitCode: (code) => {
        codes.push(code);
        return true;
      },
      cancel,
      finished,
    },
    codes,
    end: (result) => resolve({ exitCode: 0, timedOut: false, cancelled: false, ...result }),
    cancel,
  };
}

function setup(options: { session?: CliAccountStatus['session']; handle?: CliLoginHandle | null }) {
  const updates: CliLoginUpdate[] = [];
  let output: ((text: string) => void) | null = null;
  let session = options.session ?? 'subscription';
  const deps: CliAccountsDeps = {
    readStatus: vi.fn(async (provider: LocalCliProvider) => account(provider, session)),
    startLogin: vi.fn(async (_provider, onOutput) => {
      output = onOutput;
      return options.handle === undefined ? fakeLogin().handle : options.handle;
    }),
    refreshAgent: vi.fn(async () => undefined),
    emit: (update) => updates.push(update),
    log: vi.fn(),
  };
  return {
    service: new CliAccountsService(deps),
    deps,
    updates,
    print: (text: string) => output?.(text),
    setSession: (next: CliAccountStatus['session']) => {
      session = next;
    },
  };
}

const flush = (): Promise<void> => new Promise((done) => setTimeout(done, 0));

describe('CliAccountsService', () => {
  it('mira los dos CLI y solo renueva el agente si se pide', async () => {
    const { service, deps } = setup({});
    const sinRenovar = await service.snapshot(false);
    expect(sinRenovar.accounts.map((entry) => entry.provider)).toEqual(['claude', 'codex']);
    expect(sinRenovar.agentRefreshed).toBeNull();
    expect(deps.refreshAgent).not.toHaveBeenCalled();

    const renovado = await service.snapshot(true);
    expect(renovado.agentRefreshed).toBe(true);
  });

  it('si el agente no puede renovar lo dice como false, sin lanzar', async () => {
    const { service, deps } = setup({});
    vi.mocked(deps.refreshAgent).mockRejectedValueOnce(new Error('sin agente'));
    expect((await service.snapshot(true)).agentRefreshed).toBe(false);
  });

  it('ensena el enlace de la pagina y pide el codigo cuando el CLI lo pide', async () => {
    const login = fakeLogin();
    const { service, updates, print } = setup({ handle: login.handle });
    await service.start('claude');
    print('If the browser did not open, visit: https://claude.com/cai/oauth/authorize?x=1\n');
    print('Paste code here if prompted > ');
    const ultima = updates.at(-1);
    expect(ultima?.phase).toBe('needs-code');
    expect(ultima?.url).toBe('https://claude.com/cai/oauth/authorize?x=1');
  });

  it('el codigo va al CLI y no se publica en ningun aviso', async () => {
    const login = fakeLogin();
    const { service, updates } = setup({ handle: login.handle });
    await service.start('claude');
    expect(service.submitCode('claude', 'codigo-secreto')).toBe(true);
    expect(login.codes).toEqual(['codigo-secreto']);
    expect(JSON.stringify(updates)).not.toContain('codigo-secreto');
  });

  it('el codigo de otro CLI, o sin inicio de sesion, no se acepta', async () => {
    const login = fakeLogin();
    const { service } = setup({ handle: login.handle });
    expect(service.submitCode('claude', 'abcd')).toBe(false);
    await service.start('claude');
    expect(service.submitCode('codex', 'abcd')).toBe(false);
  });

  it('con la sesion guardada termina bien y renueva el agente', async () => {
    const login = fakeLogin();
    const { service, deps, updates } = setup({ handle: login.handle, session: 'subscription' });
    await service.start('codex');
    login.end({ exitCode: 0 });
    await flush();
    await flush();
    expect(updates.at(-1)?.phase).toBe('succeeded');
    expect(deps.refreshAgent).toHaveBeenCalledTimes(1);
  });

  it('salir con 0 sin sesion guardada es un fallo, y no renueva nada', async () => {
    const login = fakeLogin();
    const { service, deps, updates } = setup({ handle: login.handle, session: 'none' });
    await service.start('claude');
    login.end({ exitCode: 0 });
    await flush();
    await flush();
    expect(updates.at(-1)?.phase).toBe('failed');
    expect(updates.at(-1)?.message).toContain('no ha guardado ninguna sesión');
    expect(deps.refreshAgent).not.toHaveBeenCalled();
  });

  it('solo hay un inicio de sesion a la vez', async () => {
    const login = fakeLogin();
    const { service } = setup({ handle: login.handle });
    expect((await service.start('claude')).started).toBe(true);
    const segundo = await service.start('codex');
    expect(segundo.started).toBe(false);
    expect(segundo.reason).toContain('Claude Code');
  });

  it('cancelar corta el proceso y deja libre el siguiente', async () => {
    const login = fakeLogin();
    const { service, updates } = setup({ handle: login.handle });
    await service.start('claude');
    expect(service.cancel('claude')).toBe(true);
    await flush();
    expect(login.cancel).toHaveBeenCalled();
    expect(updates.at(-1)?.phase).toBe('cancelled');
    expect((await service.start('claude')).started).toBe(true);
  });

  it('una version sin inicio de sesion falla diciendo que hacer', async () => {
    const { service, updates } = setup({ handle: null });
    const resultado = await service.start('codex');
    expect(resultado.started).toBe(false);
    expect(updates.at(-1)?.phase).toBe('failed');
    expect(updates.at(-1)?.message).toContain('Actualízala');
  });

  it('al cerrar Luxy se corta el inicio de sesion abierto', async () => {
    const login = fakeLogin();
    const { service } = setup({ handle: login.handle });
    await service.start('claude');
    service.dispose();
    expect(login.cancel).toHaveBeenCalled();
  });
});

describe('describeLoginEnd', () => {
  const ok: CliLoginResult = { exitCode: 0, timedOut: false, cancelled: false };

  it('con la suscripcion no hay nada que decir', () => {
    expect(describeLoginEnd('claude', ok, 'subscription')).toBeNull();
  });

  it('el tiempo agotado se dice como tal', () => {
    expect(describeLoginEnd('claude', { ...ok, timedOut: true }, 'none')).toContain(
      'Se acabó el tiempo',
    );
  });

  it('una clave que sigue ahi se nombra, porque iniciar sesion no la quita', () => {
    expect(describeLoginEnd('claude', ok, 'api_key')).toContain('clave de API');
  });

  it('sin poder lanzarlo, dice que se compruebe la instalacion', () => {
    expect(describeLoginEnd('codex', { ...ok, exitCode: null }, null)).toContain(
      'No se pudo lanzar',
    );
  });
});

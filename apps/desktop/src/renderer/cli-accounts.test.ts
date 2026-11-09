import { describe, expect, it } from 'vitest';
import type { CliAccountStatus, CliLoginUpdate } from '@luxy/shared';
import {
  canStartLogin,
  catalogFor,
  cliAccountWarning,
  describeCliSession,
  loginHintProvider,
  loginInProgress,
  loginShortcutFor,
} from './cli-accounts.js';

function account(patch: Partial<CliAccountStatus> = {}): CliAccountStatus {
  return {
    provider: 'claude',
    installed: true,
    version: '2.1.314 (Claude Code)',
    session: 'subscription',
    configuredModel: null,
    configuredModelKnown: null,
    catalog: null,
    checkedAt: '2026-11-09T15:00:00.000Z',
    ...patch,
  };
}

function login(phase: CliLoginUpdate['phase']): CliLoginUpdate {
  return { provider: 'claude', phase, url: null, message: null };
}

describe('describeCliSession', () => {
  it('cada sesion se dice con su tono', () => {
    expect(describeCliSession(account()).tone).toBe('ok');
    expect(describeCliSession(account({ provider: 'codex' })).text).toContain('ChatGPT');
    expect(describeCliSession(account({ session: 'api_key' })).tone).toBe('fault');
    expect(describeCliSession(account({ session: 'none' })).text).toBe('Sin sesión');
    expect(describeCliSession(account({ session: 'unknown' })).tone).toBe('idle');
  });

  it('sin instalar no se habla de sesion', () => {
    expect(describeCliSession(account({ installed: false, session: 'none' })).text).toContain(
      'No está instalado',
    );
  });
});

describe('cliAccountWarning', () => {
  it('una clave en Claude dice donde quitarla', () => {
    expect(cliAccountWarning(account({ session: 'api_key' }))).toContain('settings.json');
  });

  it('el modelo de config.toml que la version no ofrece se nombra', () => {
    const aviso = cliAccountWarning(
      account({ provider: 'codex', configuredModel: 'gpt-6-sol', configuredModelKnown: false }),
    );
    expect(aviso).toContain('gpt-6-sol');
  });

  it('sin catalogo con el que comprobarlo no se avisa', () => {
    expect(
      cliAccountWarning(
        account({ provider: 'codex', configuredModel: 'gpt-6-sol', configuredModelKnown: null }),
      ),
    ).toBeNull();
  });

  it('todo en orden no avisa', () => {
    expect(cliAccountWarning(account())).toBeNull();
  });
});

describe('loginInProgress y canStartLogin', () => {
  it('solo las fases abiertas cuentan como en marcha', () => {
    expect(loginInProgress(login('starting'))).toBe(true);
    expect(loginInProgress(login('needs-code'))).toBe(true);
    expect(loginInProgress(login('succeeded'))).toBe(false);
    expect(loginInProgress(login('failed'))).toBe(false);
    expect(loginInProgress(null)).toBe(false);
  });

  it('no se puede empezar otro con uno abierto, ni sin el CLI instalado', () => {
    expect(canStartLogin(account(), login('waiting'))).toBe(false);
    expect(canStartLogin(account({ installed: false }), null)).toBe(false);
    expect(canStartLogin(account(), login('cancelled'))).toBe(true);
  });
});

describe('catalogFor', () => {
  it('da el catalogo del proveedor pedido, o null', () => {
    const catalogo = { models: [], efforts: ['low' as const] };
    const cuentas = [account({ catalog: catalogo })];
    expect(catalogFor(cuentas, 'claude')).toBe(catalogo);
    expect(catalogFor(cuentas, 'codex')).toBeNull();
    expect(catalogFor(null, 'claude')).toBeNull();
  });
});

describe('loginShortcutFor', () => {
  const hint = { provider: 'claude' as const, error: 'sin sesion' };

  it('sale mientras el error que se ve es el del fallo de sesion', () => {
    expect(loginShortcutFor(hint, 'sin sesion')).toBe('claude');
  });

  it('se va solo cuando el error cambia o se borra', () => {
    expect(loginShortcutFor(hint, 'otro fallo')).toBeNull();
    expect(loginShortcutFor(hint, null)).toBeNull();
    expect(loginShortcutFor(null, 'sin sesion')).toBeNull();
  });
});

describe('loginHintProvider', () => {
  it('solo un fallo de sesion de un CLI local', () => {
    expect(loginHintProvider('claude', 'auth')).toBe('claude');
    expect(loginHintProvider('codex', 'auth')).toBe('codex');
    expect(loginHintProvider('claude', 'rate_limit')).toBeNull();
    expect(loginHintProvider('deepseek', 'auth')).toBeNull();
    expect(loginHintProvider(null, 'auth')).toBeNull();
  });
});

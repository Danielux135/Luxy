import { describe, expect, it } from 'vitest';
import { cliLoginArgs } from './cli-account.js';

// lineas de uso reales del 2026-11-09: claude 2.1.314 y codex-cli 0.154.0
const CLAUDE_LOGIN_HELP = [
  'Usage: claude auth login [options]',
  '',
  'Sign in to your Anthropic account',
  '',
  'Options:',
  '  --claudeai       Use Claude subscription (default)',
  '  --console        Use Anthropic Console (API usage billing) instead of Claude',
].join('\n');
const CODEX_LOGIN_HELP = 'Manage login\n\nUsage: codex login [OPTIONS] [COMMAND]\n';

describe('cliLoginArgs', () => {
  it('Claude pide la suscripcion de forma explicita si la version lo admite', () => {
    expect(cliLoginArgs('claude', CLAUDE_LOGIN_HELP)).toEqual(['auth', 'login', '--claudeai']);
  });

  it('nunca pide --console, que factura por la API', () => {
    expect(cliLoginArgs('claude', CLAUDE_LOGIN_HELP)).not.toContain('--console');
  });

  it('una version sin --claudeai inicia sesion a secas', () => {
    expect(cliLoginArgs('claude', 'Usage: claude auth login [options]')).toEqual(['auth', 'login']);
  });

  it('Codex usa codex login', () => {
    expect(cliLoginArgs('codex', CODEX_LOGIN_HELP)).toEqual(['login']);
  });

  it('sin la linea de uso del subcomando no se lanza nada', () => {
    // la ayuda GENERAL de una version sin `auth`: lanzar `auth login` seria un prompt
    expect(cliLoginArgs('claude', 'Usage: claude [options] [command] [prompt]')).toBeNull();
    expect(cliLoginArgs('codex', 'Usage: codex [OPTIONS] [PROMPT]')).toBeNull();
    expect(cliLoginArgs('claude', null)).toBeNull();
  });
});

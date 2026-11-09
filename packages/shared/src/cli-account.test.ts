import { describe, expect, it } from 'vitest';
import {
  asksForLoginCode,
  cliAccountStatusSchema,
  cliLoginCodeSchema,
  codexSessionFromStatus,
  extractLoginUrl,
  parseClaudeAuthSession,
  parseClaudeHelpCatalog,
  parseCodexConfigModel,
  parseCodexModelCatalog,
} from './cli-account.js';

describe('parseClaudeAuthSession', () => {
  it('sin sesion es none, aunque el CLI salga con 1', () => {
    // salida real de 2.1.314 el 2026-11-09, tras quitar la clave
    const salida = JSON.stringify({ loggedIn: false, authMethod: 'none', apiProvider: 'firstParty' });
    expect(parseClaudeAuthSession(salida)).toBe('none');
  });

  it('una clave de API no es la suscripcion aunque diga loggedIn', () => {
    const salida = JSON.stringify({
      loggedIn: true,
      authMethod: 'api_key',
      apiKeySource: 'ANTHROPIC_API_KEY',
    });
    expect(parseClaudeAuthSession(salida)).toBe('api_key');
  });

  it('basta con apiKeySource para contarla como clave', () => {
    expect(parseClaudeAuthSession('{"loggedIn":true,"apiKeySource":"settings"}')).toBe('api_key');
  });

  it('con sesion y sin clave es la suscripcion', () => {
    expect(parseClaudeAuthSession('{"loggedIn":true,"authMethod":"claude.ai"}')).toBe(
      'subscription',
    );
  });

  it('lo que no es ese JSON es null', () => {
    expect(parseClaudeAuthSession('Usage: claude auth status')).toBeNull();
    expect(parseClaudeAuthSession('{roto')).toBeNull();
    expect(parseClaudeAuthSession('{"authMethod":"none"}')).toBeNull();
  });
});

describe('codexSessionFromStatus', () => {
  it('ChatGPT con 0 es la suscripcion', () => {
    expect(codexSessionFromStatus(0, 'Logged in using ChatGPT\n')).toBe('subscription');
  });

  it('con 0 y API key es una clave', () => {
    expect(codexSessionFromStatus(0, 'Logged in using an API key - sk-***')).toBe('api_key');
  });

  it('con 0 y un texto que no se reconoce no se sabe: nunca una clave', () => {
    // asi salio el 2026-11-09 leyendo solo stdout, que llega vacio
    expect(codexSessionFromStatus(0, '')).toBe('unknown');
  });

  it('otro codigo es sin sesion, y sin codigo no se sabe', () => {
    expect(codexSessionFromStatus(1, 'Not logged in')).toBe('none');
    expect(codexSessionFromStatus(null, '')).toBe('unknown');
  });
});

describe('parseCodexModelCatalog', () => {
  const catalogo = JSON.stringify({
    models: [
      {
        slug: 'gpt-5.6-sol',
        display_name: 'GPT-5.6-Sol',
        visibility: 'list',
        default_reasoning_level: 'low',
        supported_reasoning_levels: [
          { effort: 'low', description: 'x' },
          { effort: 'ultra', description: 'y' },
          { effort: 'inventado', description: 'z' },
        ],
      },
      { slug: 'gpt-reserve', display_name: 'GPT-Reserve', visibility: 'hide' },
      'roto',
      { display_name: 'sin slug', visibility: 'list' },
    ],
  });

  it('ofrece solo los visibles y conoce tambien los ocultos', () => {
    const lectura = parseCodexModelCatalog(catalogo);
    expect(lectura?.catalog.models.map((model) => model.id)).toEqual(['gpt-5.6-sol']);
    expect(lectura?.knownModels).toEqual(['gpt-5.6-sol', 'gpt-reserve']);
  });

  it('lee los esfuerzos de cada modelo y aparta los que no conoce', () => {
    const modelo = parseCodexModelCatalog(catalogo)?.catalog.models[0];
    expect(modelo?.efforts).toEqual(['low', 'ultra']);
    expect(modelo?.defaultEffort).toBe('low');
  });

  it('aparta las entradas rotas y sigue con las demas', () => {
    expect(parseCodexModelCatalog(catalogo)?.skipped).toBe(2);
  });

  it('lo que no es el catalogo es null', () => {
    expect(parseCodexModelCatalog('no es json')).toBeNull();
    expect(parseCodexModelCatalog('{"otra":1}')).toBeNull();
  });
});

describe('parseClaudeHelpCatalog', () => {
  // trozo real de `claude --help` de 2.1.314, con sus saltos de linea
  const ayuda = [
    '  --effort <level>                      Effort level for the current session',
    '                                        (low, medium, high, xhigh, max)',
    '  --model <model>                       Model for the current session. Provide',
    "                                        an alias for the latest model (e.g.",
    "                                        'fable', 'opus', or 'sonnet') or a",
    "                                        model's full name.",
  ].join('\n');

  it('lee los niveles de --effort y los alias de ejemplo', () => {
    const catalogo = parseClaudeHelpCatalog(ayuda);
    expect(catalogo.efforts).toEqual(['low', 'medium', 'high', 'xhigh', 'max']);
    expect(catalogo.models.map((model) => model.id)).toEqual(['fable', 'opus', 'sonnet']);
  });

  it('sin esas lineas no se inventa nada', () => {
    expect(parseClaudeHelpCatalog('Usage: claude [options]')).toEqual({ models: [], efforts: [] });
  });
});

describe('parseCodexConfigModel', () => {
  it('lee el model de primer nivel', () => {
    expect(parseCodexConfigModel('model = "gpt-5.6-sol"\nmodel_reasoning_effort = "ultra"\n')).toBe(
      'gpt-5.6-sol',
    );
  });

  it('el de un perfil no es el de por defecto', () => {
    expect(parseCodexConfigModel('[profiles.x]\nmodel = "otro"\n')).toBeNull();
  });

  it('acepta un comentario detras y CRLF', () => {
    expect(parseCodexConfigModel('model = "gpt-6-astra" # nuevo\r\n')).toBe('gpt-6-astra');
  });
});

describe('extractLoginUrl', () => {
  it('saca la pagina de Claude de la salida del CLI', () => {
    const salida =
      "Opening browser to sign in…\nIf the browser didn't open, visit: https://claude.com/cai/oauth/authorize?code=true&client_id=abc\nPaste code here if prompted > ";
    expect(extractLoginUrl(salida)).toBe('https://claude.com/cai/oauth/authorize?code=true&client_id=abc');
  });

  it('acepta subdominios de los dominios permitidos', () => {
    expect(extractLoginUrl('ve a https://auth.openai.com/oauth/authorize?x=1')).toBe(
      'https://auth.openai.com/oauth/authorize?x=1',
    );
  });

  it('no ensena un enlace de otro dominio ni uno sin https', () => {
    expect(extractLoginUrl('https://claude.com.example.net/robo')).toBeNull();
    expect(extractLoginUrl('http://claude.com/login')).toBeNull();
  });
});

describe('asksForLoginCode', () => {
  it('reconoce la peticion de codigo de Claude', () => {
    expect(asksForLoginCode('Paste code here if prompted > ')).toBe(true);
    expect(asksForLoginCode('Opening browser to sign in…')).toBe(false);
  });
});

describe('cliLoginCodeSchema', () => {
  it('acepta una palabra y le quita los espacios de los bordes', () => {
    expect(cliLoginCodeSchema.parse('  abcd#efgh_123  ')).toBe('abcd#efgh_123');
  });

  it('rechaza un salto de linea o un espacio dentro', () => {
    expect(cliLoginCodeSchema.safeParse('abcd\nefgh').success).toBe(false);
    expect(cliLoginCodeSchema.safeParse('abcd efgh').success).toBe(false);
    expect(cliLoginCodeSchema.safeParse('abc').success).toBe(false);
  });
});

describe('cliAccountStatusSchema', () => {
  it('valida un estado completo', () => {
    expect(
      cliAccountStatusSchema.safeParse({
        provider: 'codex',
        installed: true,
        version: 'codex-cli 0.154.0',
        session: 'subscription',
        configuredModel: 'gpt-5.6-sol',
        configuredModelKnown: true,
        catalog: { models: [], efforts: [] },
        checkedAt: '2026-11-09T15:00:00.000Z',
      }).success,
    ).toBe(true);
  });
});

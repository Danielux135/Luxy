// que las pruebas de pago de live.test.ts se SALTEN de verdad cuando no se
// piden, no solo que la condicion salga bien.
//
// live-gate.test.ts prueba liveTestsEnabled con entornos escritos a mano, pero
// no mira que suite registra live.test.ts con ella: si alguien dejara alli
// `const suite = describe`, la condicion seguiria en verde y `npm test`
// llamaria a la API con la clave que hubiera en el entorno (D-006).
//
// Por eso aqui se carga el modulo de verdad, pero con un vitest falso que solo
// apunta lo que se registra y un fetch que cuenta y rechaza. Nada llega al
// vitest real, nada sale a la red y no se ejecuta ningun cuerpo de prueba: lo
// que vitest correria es justo lo que queda en `active`, y tiene que salir
// vacio. Una forma nueva de registrar (`it.each`, `describe.skipIf`...) no la
// conoce el doble y rompe la carga: se anade aqui, no se esquiva.
import { describe, it, expect, vi, afterEach } from 'vitest';
import type * as VitestModule from 'vitest';
import type { LiveTestEnvironment } from './live-gate.js';

/** lo que live.test.ts deja registrado al cargarse */
interface LiveRegistration {
  /** lo que vitest ejecutaria: suites, pruebas y ganchos fuera de un skip */
  active: string[];
  /** las suites registradas con describe.skip */
  skippedSuites: string[];
  /** llamadas a fetch mientras se cargaba el modulo */
  fetchCalls: number;
}

const KEY_AND_BASE = {
  LUXY_API_KEY: 'clave-de-mentira',
  LUXY_BASE_URL: 'https://api.example.invalid/v1',
};

async function loadLiveTests(env: LiveTestEnvironment): Promise<LiveRegistration> {
  const registration: LiveRegistration = { active: [], skippedSuites: [], fetchCalls: 0 };
  // como en vitest, lo que cuelga de un describe.skip queda saltado aunque se
  // registre con describe o it a secas
  let insideSkip = false;

  const suite =
    (skipped: boolean) =>
    (name: string, body?: () => void): void => {
      if (skipped || insideSkip) registration.skippedSuites.push(name);
      else registration.active.push(`describe ${name}`);
      const outer = insideSkip;
      insideSkip = outer || skipped;
      try {
        // vitest tambien recorre el cuerpo de un describe.skip para recoger sus
        // pruebas; las de dentro solo se apuntan, nunca se ejecutan
        body?.();
      } finally {
        insideSkip = outer;
      }
    };
  const test = (name: string): void => {
    if (!insideSkip) registration.active.push(`it ${name}`);
  };
  const hook = (kind: string) => (): void => {
    if (!insideSkip) registration.active.push(kind);
  };

  const fetchMock = vi.fn(() =>
    Promise.reject(new Error('live.test.ts intento llamar a la red sin pedirlo')),
  );
  vi.stubGlobal('fetch', fetchMock);
  // el entorno de quien ejecuta npm test puede traer clave y base de verdad: se
  // borran las tres antes de poner las del caso
  vi.stubEnv('LUXY_LIVE_TESTS', undefined);
  vi.stubEnv('LUXY_API_KEY', undefined);
  vi.stubEnv('LUXY_BASE_URL', undefined);
  for (const [name, value] of Object.entries(env)) vi.stubEnv(name, value);

  // live.test.ts decide la suite al cargarse: cada caso necesita un modulo nuevo
  vi.resetModules();
  vi.doMock('vitest', async (importOriginal) => ({
    ...(await importOriginal<typeof VitestModule>()),
    describe: Object.assign(suite(false), { skip: suite(true) }),
    it: test,
    test,
    beforeAll: hook('beforeAll'),
    beforeEach: hook('beforeEach'),
    afterAll: hook('afterAll'),
    afterEach: hook('afterEach'),
  }));
  try {
    await import('./live.test.js');
  } finally {
    vi.doUnmock('vitest');
  }

  registration.fetchCalls = fetchMock.mock.calls.length;
  return registration;
}

afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  vi.resetModules();
});

describe('las pruebas en vivo se saltan de verdad', () => {
  it.each<[string, LiveTestEnvironment]>([
    ['sin nada en el entorno', {}],
    ['con clave y base, pero sin pedirlas', KEY_AND_BASE],
    ['pedidas sin clave', { ...KEY_AND_BASE, LUXY_LIVE_TESTS: '1', LUXY_API_KEY: undefined }],
    ['pedidas sin base', { ...KEY_AND_BASE, LUXY_LIVE_TESTS: '1', LUXY_BASE_URL: undefined }],
    // solo '1' las pide, y una clave vacia es no tener clave: una condicion que
    // mirara si la variable existe, o que no sea undefined, las lanzaria aqui
    ['con LUXY_LIVE_TESTS a 0', { ...KEY_AND_BASE, LUXY_LIVE_TESTS: '0' }],
    ['con LUXY_LIVE_TESTS a true', { ...KEY_AND_BASE, LUXY_LIVE_TESTS: 'true' }],
    ['pedidas con la clave vacia', { ...KEY_AND_BASE, LUXY_LIVE_TESTS: '1', LUXY_API_KEY: '' }],
  ])(
    '%s, todas sus suites quedan saltadas y no llama a nadie',
    async (_label, env) => {
      const registration = await loadLiveTests(env);

      expect(registration.active).toEqual([]);
      expect(registration.fetchCalls).toBe(0);
      // sin esto, un doble que no interceptara nada tambien dejaria `active` vacio
      expect(registration.skippedSuites.length).toBeGreaterThan(0);
    },
    30_000,
  );

  it('pedidas y con clave y base, las registra activas', async () => {
    // el contrapunto: el mismo doble ve la diferencia cuando de verdad se piden
    const registration = await loadLiveTests({ ...KEY_AND_BASE, LUXY_LIVE_TESTS: '1' });

    expect(registration.active).toContain('describe pruebas contra la API real');
    expect(registration.skippedSuites).toEqual([]);
    // cargar no llama: las llamadas viven dentro de las pruebas, que aqui no corren
    expect(registration.fetchCalls).toBe(0);
  }, 30_000);
});

// la condicion que decide si live.test.ts llama a la API real. Se prueba con
// entornos escritos a mano, sin cargar live.test.ts ni tocar la red. Que
// live.test.ts la use de verdad para saltar sus suites lo mira
// live-suites.test.ts.
import { describe, it, expect } from 'vitest';
import { liveTestsEnabled } from './live-gate.js';

const enabledEnvironment = {
  LUXY_LIVE_TESTS: '1',
  LUXY_API_KEY: 'clave-de-mentira',
  LUXY_BASE_URL: 'https://api.example.invalid/v1',
};

describe('cuando se ejecutan las pruebas en vivo', () => {
  it('se saltan por defecto para que npm test no gaste dinero', () => {
    expect(liveTestsEnabled({})).toBe(false);
  });

  it('con clave y base, pero sin pedirlas, tampoco', () => {
    expect(liveTestsEnabled({ ...enabledEnvironment, LUXY_LIVE_TESTS: undefined })).toBe(false);
    // solo '1' las pide: cualquier otro valor se lee como que no
    expect(liveTestsEnabled({ ...enabledEnvironment, LUXY_LIVE_TESTS: 'true' })).toBe(false);
  });

  it('pedidas sin clave o sin base se saltan, porque no hay a donde llamar', () => {
    expect(liveTestsEnabled({ LUXY_LIVE_TESTS: '1' })).toBe(false);
    expect(liveTestsEnabled({ ...enabledEnvironment, LUXY_API_KEY: '' })).toBe(false);
    expect(liveTestsEnabled({ ...enabledEnvironment, LUXY_BASE_URL: undefined })).toBe(false);
  });

  it('pedidas y con clave y base, se ejecutan', () => {
    expect(liveTestsEnabled(enabledEnvironment)).toBe(true);
  });
});

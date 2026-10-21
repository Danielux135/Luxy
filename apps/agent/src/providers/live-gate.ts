// cuando se ejecutan las pruebas contra la API real de live.test.ts.
//
// Vive aparte para poder probar la condicion sin cargar live.test.ts: importarlo
// registra sus suites, y con el entorno encendido lanzaria llamadas de pago.

/** variables de entorno tal como llegan; process.env tiene esta forma */
export type LiveTestEnvironment = Readonly<Record<string, string | undefined>>;

/**
 * solo se ejecutan si se piden con LUXY_LIVE_TESTS=1 y hay clave y base: sin
 * ellas no hay a donde llamar, y `npm test` no puede gastar dinero (D-006).
 */
export function liveTestsEnabled(env: LiveTestEnvironment): boolean {
  return (
    env['LUXY_LIVE_TESTS'] === '1' &&
    (env['LUXY_API_KEY'] ?? '').length > 0 &&
    (env['LUXY_BASE_URL'] ?? '').length > 0
  );
}

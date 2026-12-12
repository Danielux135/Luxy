// Margen para comparar el reloj de DOS equipos en la validez de un reto o una orden
// recordada.
//
// El emisor sella `issuedAt` con su reloj y otro equipo lo verifica con el suyo. Si el
// emisor va por delante, el verificador —con el reloj algo por detrás— vería el sello en
// su futuro y rechazaría un reto recién emitido. Este margen absorbe ese desfase, y SÓLO
// en el límite inferior: nunca se aplica a la caducidad, porque alargarla ampliaría la
// ventana de reinyección. No se usa donde un mismo host pone las dos horas, porque allí
// sólo aflojaría el control sin resolver ningún desfase real.
//
// 10 s cubre con holgura el desvío entre dos relojes de consumo y queda muy por debajo
// de la vida de un reto, una petición o una orden (>= 120 s).
export const CLOCK_SKEW_TOLERANCE_MS = 10_000;

/**
 * Cierto si el instante `now` ha alcanzado `mark`, tolerando que el reloj que produjo
 * `now` vaya hasta CLOCK_SKEW_TOLERANCE_MS por detrás del que produjo `mark`. Es para el
 * límite inferior de una validez entre equipos; la caducidad se compara sin margen.
 */
export function clockReached(now: number, mark: number): boolean {
  return now >= mark - CLOCK_SKEW_TOLERANCE_MS;
}

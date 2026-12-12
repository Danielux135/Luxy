// Toda entrada inyectada por Luxy atraviesa esta puerta, también si el visor
// local está recibiendo un archivo mientras el mismo PC actúa como anfitrión.
let prompts = 0;
const releaseInput = new Set<() => boolean>();
export const fileConsentVisible = (): boolean => prompts !== 0;
export function registerFileInputGuard(release: () => boolean): () => void {
  releaseInput.add(release);
  return () => {
    releaseInput.delete(release);
  };
}
export async function withLocalFileConsent<T>(fallback: T, show: () => Promise<T>): Promise<T> {
  if (prompts) return fallback;
  return withLocalInputPaused(fallback, show);
}
/** Una revocación local puede coincidir con otra gestión. Ambas mantienen pausada la entrada. */
export async function withLocalInputPaused<T>(fallback: T, show: () => Promise<T>): Promise<T> {
  prompts++;
  try {
    for (const release of releaseInput) if (!release()) return fallback;
    return await show();
  } finally {
    prompts--;
  }
}
/**
 * Pausa manual para algo local que no envuelve una promesa: el menú de bandeja, que abre y cierra
 * por eventos. Suelta las teclas en curso y bloquea la entrada mientras viva. El disposer es
 * idempotente para que el cierre del menú y su tope de seguridad no resten dos veces.
 */
export function pauseLocalInput(): () => void {
  prompts++;
  for (const release of releaseInput) release();
  let released = false;
  return () => {
    if (released) return;
    released = true;
    prompts--;
  };
}

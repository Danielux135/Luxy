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
  prompts++;
  try {
    for (const release of releaseInput) if (!release()) return fallback;
    return await show();
  } finally {
    prompts--;
  }
}

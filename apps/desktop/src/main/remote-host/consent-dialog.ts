import { dialog, type MessageBoxOptions } from 'electron';

export async function showConsentDialog(options: MessageBoxOptions, signal?: AbortSignal) {
  if (!signal) return dialog.showMessageBox(options);
  const cancelled = { response: options.cancelId ?? 0, checkboxChecked: false };
  if (signal.aborted) return cancelled;

  // Electron conserva su listener de abort incluso después de cerrar el cuadro.
  // Así sólo la ventana actual recibe la cancelación si hay un segundo diálogo.
  const pending = new AbortController();
  const cancel = () => pending.abort();
  signal.addEventListener('abort', cancel, { once: true });
  try {
    const result = await dialog.showMessageBox({ ...options, signal: pending.signal });
    return signal.aborted ? cancelled : result;
  } finally {
    signal.removeEventListener('abort', cancel);
  }
}

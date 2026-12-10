import { Buffer } from 'node:buffer';

let api;

/** Un temporizador relativo por fuente. La espera bloqueante ocurre en un hilo de Koffi. */
export async function openWindowsFrameTimer() {
  const { default: koffi } = await import('koffi');
  if (!api) {
    const kernel = koffi.load('kernel32.dll');
    api = {
      create: kernel.func('uintptr_t CreateWaitableTimerExW(void *, void *, uint32_t, uint32_t)'),
      arm: kernel.func('int SetWaitableTimer(uintptr_t, void *, int32_t, void *, void *, int)'),
      wait: kernel.func('uint32_t WaitForSingleObject(uintptr_t, uint32_t)'),
      close: kernel.func('int CloseHandle(uintptr_t)'),
    };
  }
  // CREATE_WAITABLE_TIMER_HIGH_RESOLUTION, SYNCHRONIZE | TIMER_MODIFY_STATE.
  const handle = api.create(null, null, 2, 0x100002);
  if (!handle) throw new Error('Temporizador de alta resolución no disponible.');
  const due = Buffer.alloc(8);
  let busy = false, closed = false;
  return {
    async wait(delayMs) {
      if (closed || busy || !Number.isFinite(delayMs) || delayMs <= 0) throw new Error('Espera de captura inválida.');
      due.writeBigInt64LE(-BigInt(Math.ceil(delayMs * 10_000)));
      if (!api.arm(handle, due, 0, null, null, 0)) throw new Error('No se pudo programar la espera.');
      busy = true;
      try {
        await new Promise((resolve, reject) => {
          api.wait.async(handle, 250, (error, code) => {
            if (error || code !== 0) reject(error ?? new Error('No se pudo completar la espera.'));
            else resolve();
          });
        });
      } finally {
        busy = false;
        if (closed) api.close(handle);
      }
    },
    close() {
      if (closed) return;
      closed = true;
      if (!busy) { api.close(handle); return; }
      // CancelWaitableTimer no despierta a un consumidor. Señalar ahora y soltar el
      // handle al volver del hilo evita cerrarlo durante WaitForSingleObject.
      due.writeBigInt64LE(-1n);
      api.arm(handle, due, 0, null, null, 0);
    },
  };
}

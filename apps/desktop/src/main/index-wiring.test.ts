// que el cierre automatico de la boveda siga enganchado en el arranque (`D-106`).
//
// `main/index.ts` carga Electron y ninguna prueba lo importa. El `setInterval`
// que cerraba la boveda vivia ahi, sin cubrir, y un verde en `tickAutoLock` era
// compatible con que el temporizador no existiera. Ahora vive en
// `VaultLockCoordinator`, que si se prueba; esto fija que index.ts lo use y que
// el temporizador no vuelva a esconderse aqui.
//
// Prueba ESTATICA sobre el texto, como `packaging.test.ts`: un cambio de formato
// puede darle un falso rojo, nunca un falso verde.
import { describe, it, expect, vi } from 'vitest';
import { runInNewContext } from 'node:vm';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const source = readFileSync(fileURLToPath(new URL('./index.ts', import.meta.url)), 'utf8');

describe('el arranque engancha el cierre de la boveda', () => {
  it('crea y arranca el coordinador con el powerMonitor de Electron', () => {
    expect(source).toContain('new VaultLockCoordinator(');
    expect(source).toContain('power: powerMonitor');
    expect(source).toContain('vaultLocks.start()');
  });

  it('cerrar la ventana y salir cierran la boveda', () => {
    expect(source).toContain('vaultLocks?.windowClosed()');
    expect(source).toContain("vault?.lock('salida')");
  });

  it('el temporizador se quita en el finally de la salida, no antes de los await', () => {
    const quit = source.slice(source.indexOf('async function quitCompletely'));
    const stopAt = quit.indexOf('vaultLocks?.stop()');
    expect(stopAt).toBeGreaterThan(quit.indexOf('} finally {'));
    expect(stopAt).toBeGreaterThan(quit.indexOf('await controller?.shutdown()'));
  });

  it('no queda ningun temporizador propio en index.ts', () => {
    expect(source).not.toContain('setInterval(');
    expect(source).not.toContain('tickAutoLock');
  });
});

describe('salida del anfitrión con el diagnóstico local', () => {
  it('drena el diagnóstico después de detener la sesión y antes de terminar Electron', () => {
    const quit = source.slice(source.indexOf('async function quitCompletely'), source.indexOf("app.on('window-all-closed'"));
    const end = quit.indexOf("await remoteSessions.end('host_shutdown')");
    const drain = quit.indexOf('if (startupDiagnostics) await startupDiagnostics.drain()');
    const ready = quit.indexOf('readyToQuit = true');
    expect(end).toBeGreaterThan(-1);
    expect(drain).toBeGreaterThan(end);
    expect(ready).toBeGreaterThan(drain);
    expect(quit.indexOf('app.quit()')).toBeGreaterThan(ready);
  });

  it.each([
    { packagedDiagnostic: false, quitting: false, readyToQuit: false, intercepted: true },
    { packagedDiagnostic: false, quitting: true, readyToQuit: false, intercepted: false },
    { packagedDiagnostic: true, quitting: false, readyToQuit: false, intercepted: true },
    { packagedDiagnostic: true, quitting: true, readyToQuit: false, intercepted: true },
    { packagedDiagnostic: true, quitting: true, readyToQuit: true, intercepted: false },
  ])('before-quit con marcador=$packagedDiagnostic, salida=$quitting y lista=$readyToQuit', ({ packagedDiagnostic, quitting, readyToQuit, intercepted }) => {
    const hook = source.match(/^app\.on\('before-quit',[\s\S]*?^\}\);/m)?.[0];
    expect(hook).toBeDefined();
    const event = { preventDefault: vi.fn() };
    const quitCompletely = vi.fn();
    const app = { on: (_event: string, callback: (input: typeof event) => void) => callback(event) };
    runInNewContext(hook!, {
      app, quitting, readyToQuit, startupDiagnostics: packagedDiagnostic ? {} : undefined, quitCompletely,
    });
    expect(event.preventDefault).toHaveBeenCalledTimes(intercepted ? 1 : 0);
    expect(quitCompletely).toHaveBeenCalledTimes(intercepted ? 1 : 0);
  });
});

describe('el arranque engancha la sincronizacion (SYNC-F1-07)', () => {
  it('pasa el estado y las lapidas a los handlers', () => {
    // sin ellas no hay lapida al borrar ni guardia de replica: una conversacion
    // borrada volveria con la siguiente pasada
    const registro = source.slice(source.indexOf('registerIpcHandlers({'));
    expect(registro).toContain('syncLedger: {');
    expect(registro).toContain('new SyncStateStore(syncStateFilePath(luxyConfigDir())');
    expect(registro).toContain('new SyncDeletedStore(syncDeletedFilePath(luxyConfigDir()))');
    // y el ancla del papel: sin ella, una replica cuyo estado sellado no abre
    // volvia a escribir (F1-R1-01)
    expect(registro).toContain('new SyncAnchorStore(syncAnchorFilePath(luxyConfigDir()))');
  });
});

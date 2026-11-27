import { app, dialog } from 'electron';
import { spawn } from 'node:child_process';
import { join } from 'node:path';

export function captureAlias(local: string, family: string): string {
  if (!/^Luxy\.RemoteCapture\.Test_[0-9a-z]{13}$/.test(family)) throw new Error('Identidad de captura no válida.');
  return join(local, 'Microsoft', 'WindowsApps', family, 'luxy-remote-capture.exe');
}

async function run(executable: string, args: string[], timeout: number): Promise<{ code: number; output: string }> {
  return new Promise((resolve) => {
    const child = spawn(executable, args, { shell: false, windowsHide: true, stdio: ['ignore', 'pipe', 'ignore'] });
    let output = '';
    const timer = timeout > 0 ? setTimeout(() => child.kill(), timeout) : undefined;
    child.stdout.setEncoding('utf8');
    child.stdout.on('data', (data: string) => {
      output += data;
      if (output.length > 256) child.kill();
    });
    const finish = (code: number) => { clearTimeout(timer); resolve({ code, output: output.trim() }); };
    child.once('error', () => finish(-1));
    child.once('close', (code) => finish(code ?? -1));
  });
}

export class BorderlessHost {
  executable: string | null = null;
  private preparing: Promise<void> | null = null;

  prepare(): Promise<void> {
    this.preparing ??= this.prepareLocal().finally(() => { this.preparing = null; });
    return this.preparing;
  }

  private async prepareLocal(): Promise<void> {
    this.executable = null;
    const root = process.env['SystemRoot'];
    const local = process.env['LOCALAPPDATA'];
    if (!root || !local) throw new Error('La captura sin borde requiere Windows 11.');
    const nativeDir = app.isPackaged ? join(process.resourcesPath, 'native') : join(app.getAppPath(), 'out', 'native');
    const ps = join(root, 'System32', 'WindowsPowerShell', 'v1.0', 'powershell.exe');
    const args = ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'RemoteSigned', '-File', join(nativeDir, 'register-capture.ps1')];
    let selected = await run(ps, [...args, '-Mode', 'Inspect'], 20_000);
    if (selected.code === 10) {
      const { response } = await dialog.showMessageBox({
        title: 'Preparar captura sin borde', message: 'Instalar el capturador de Luxy Remote en este PC',
        detail: 'Windows pedirá autorización para instalar el paquete de prueba local y luego permiso para capturar sin borde. La sesión conservará el aviso de Luxy y el botón Cortar.',
        buttons: ['Cancelar', 'Instalar capturador'], defaultId: 0, cancelId: 0,
      });
      if (response !== 1) throw new Error('Preparación cancelada. Puedes repetirla al recibir solicitudes.');
      // A Windows consent prompt can remain open while the owner checks the package.
      selected = await run(ps, [...args, '-Mode', 'Install'], 0);
    }
    if (selected.code === 13) throw new Error('El paquete se instaló con otra cuenta. Windows requiere registrarlo para el usuario que ejecuta Luxy.');
    if (selected.code === 1) throw new Error('Windows no pudo ejecutar el preparador del paquete. Si descargaste el ZIP de ensayo, comprueba su SHA-256 y la opción Desbloquear en las propiedades del ZIP antes de extraerlo.');
    if (selected.code !== 0) throw new Error('Windows no registró esta versión del capturador para el usuario actual. Revisa el permiso de instalación del paquete de prueba y vuelve a intentarlo.');
    const exe = captureAlias(local, selected.output);
    const status = await run(exe, ['--border-status'], 8_000);
    const code = status.code === 21 ? (await run(exe, ['--prepare-borderless'], 0)).code : status.code;
    if (code !== 0) throw new Error(code === 21
      ? 'Windows requiere tu permiso de captura sin borde. Revisa los permisos de capturas de pantalla de Windows y vuelve a intentarlo.'
      : 'La captura sin borde no está disponible. Comprueba el alias del capturador de Luxy y los permisos de capturas de pantalla de Windows.');
    this.executable = exe;
  }
}

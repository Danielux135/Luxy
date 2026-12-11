import { app } from 'electron';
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
    // Choosing the optional alias must never prevent standard WGC from starting.
    this.preparing ??= this.prepareLocal().catch(() => { this.executable = null; })
      .finally(() => { this.preparing = null; });
    return this.preparing;
  }

  private async prepareLocal(): Promise<void> {
    this.executable = null;
    const root = process.env['SystemRoot'];
    const local = process.env['LOCALAPPDATA'];
    if (!root || !local) return;
    const nativeDir = app.isPackaged ? join(process.resourcesPath, 'native') : join(app.getAppPath(), 'out', 'native');
    const ps = join(root, 'System32', 'WindowsPowerShell', 'v1.0', 'powershell.exe');
    const args = ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'RemoteSigned', '-File', join(nativeDir, 'register-capture.ps1')];
    const selected = await run(ps, [...args, '-Mode', 'Inspect'], 20_000);
    if (selected.code !== 0) return;
    const exe = captureAlias(local, selected.output);
    const status = await run(exe, ['--border-status'], 8_000);
    if (status.code === 0) this.executable = exe;
  }
}

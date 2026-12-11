import { spawnSync } from 'node:child_process';
import { mkdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import process from 'node:process';
import { fileURLToPath, URL } from 'node:url';

if (process.platform === 'win32') {
  const compiler = join(process.env.SystemRoot, 'Microsoft.NET/Framework64/v4.0.30319/csc.exe');
  const source = fileURLToPath(new URL('./ConfirmControl.cs', import.meta.url));
  const output = fileURLToPath(new URL('../../out/native/luxy-confirm-control.exe', import.meta.url));
  mkdirSync(dirname(output), { recursive: true });
  const result = spawnSync(compiler, [
    '/nologo', '/target:winexe', '/platform:x64', '/optimize+',
    '/r:System.Windows.Forms.dll', '/r:System.Drawing.dll', '/out:' + output, source,
  ], { stdio: 'inherit', windowsHide: true });
  if (result.error) throw result.error;
  process.exitCode = result.status ?? 1;
}

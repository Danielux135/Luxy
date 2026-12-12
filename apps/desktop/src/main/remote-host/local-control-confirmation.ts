import { spawn } from 'node:child_process';
import { join } from 'node:path';
import { app } from 'electron';

type LocalDecision = 'reject' | 'view' | 'control';
type LocalRequest = {
  peerName: string;
  signal: AbortSignal;
  // Alta recordada: el diálogo avisa de que el permiso queda guardado, no sólo esta sesión.
  saved?: boolean;
};

/** Every invocation owns its helper and reply. A closed or expired attempt cannot approve another. */
export async function chooseLocalControl({ peerName, signal, saved }: LocalRequest): Promise<LocalDecision> {
  if (process.platform !== 'win32' || signal.aborted) return 'reject';
  const label = peerName.replace(/\p{C}/gu, ' ').trim().slice(0, 80) || 'Equipo emparejado';
  const dir = app.isPackaged ? join(process.resourcesPath, 'native') : join(app.getAppPath(), 'out', 'native');
  return new Promise<LocalDecision>((resolve) => {
    const child = spawn(join(dir, 'luxy-confirm-control.exe'), saved ? [label, 'saved'] : [label], {
      // This is an ordinary GUI-subsystem executable, and its consent window must be visible.
      windowsHide: false, stdio: ['ignore', 'pipe', 'ignore'],
    });
    let reply = '';
    const cancel = () => { child.kill(); resolve('reject'); };
    const deadline = setTimeout(cancel, 32_000);
    signal.addEventListener('abort', cancel, { once: true });
    child.stdout.setEncoding('ascii');
    child.stdout.on('data', (data: string) => {
      reply += data;
      if (reply.length > 32) cancel();
    });
    child.once('error', () => resolve('reject'));
    child.once('close', code => {
      clearTimeout(deadline);
      signal.removeEventListener('abort', cancel);
      const decision = reply.trimEnd();
      resolve(code === 0 && !signal.aborted && (decision === 'view' || decision === 'control') ? decision : 'reject');
    });
    if (signal.aborted) cancel();
  });
}

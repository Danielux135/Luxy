import { dialog } from 'electron';
import { FILE_LIMIT_LABEL } from '../../shared/remote-file-wire.js';
import type { Capability } from '@luxy/remote-protocol';

export async function chooseFilePermissions(
  base: readonly Capability[],
  available: readonly Capability[],
  opted: boolean,
): Promise<Capability[]> {
  if (!opted || !base.includes('view')) return [...base];
  const entries: { label: string; grant: Capability[] }[] = [{ label: 'Sin archivos', grant: [] }];
  if (available.includes('file_receive'))
    entries.push({ label: 'Recibir en este PC', grant: ['file_receive'] });
  if (available.includes('file_send'))
    entries.push({ label: 'Enviar desde este PC', grant: ['file_send'] });
  if (entries.length === 3)
    entries.push({ label: 'Enviar y recibir', grant: ['file_receive', 'file_send'] });
  if (entries.length === 1) return [...base];
  const choice = await dialog.showMessageBox({
    title: 'Permisos de archivos',
    message: '¿Qué transferencias se permiten en este PC?',
    detail:
      'Cada archivo requiere una elección o aceptación local. Máximo de ' +
      FILE_LIMIT_LABEL +
      ' por archivo.',
    buttons: entries.map((entry) => entry.label),
    defaultId: 0,
    cancelId: 0,
  });
  return [...base, ...(entries[choice.response]?.grant ?? [])];
}

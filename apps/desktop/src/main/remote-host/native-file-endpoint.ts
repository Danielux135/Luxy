import { app, dialog, type BrowserWindow } from 'electron';
import { join } from 'node:path';
import { RemoteFileEndpoint } from './remote-file-endpoint.js';
import { withLocalFileConsent } from './file-consent.js';
import type { FileDirection, FileFrame, FileProgress } from '../../shared/remote-file-wire.js';

export function nativeFileEndpoint(
  allowed: (direction: FileDirection) => boolean,
  send: (frame: FileFrame) => void,
  status: (progress: FileProgress) => void,
  owner?: BrowserWindow,
) {
  const directory = join(app.getPath('downloads'), 'Luxy');
  return new RemoteFileEndpoint({
    directory,
    allowed,
    send,
    status,
    pick: () =>
      withLocalFileConsent(null as string | null, async () => {
        const options: Electron.OpenDialogOptions = {
          title: 'Elige un archivo para enviar al equipo conectado',
          buttonLabel: 'Enviar este archivo',
          properties: ['openFile'],
        };
        const result = owner
          ? await dialog.showOpenDialog(owner, options)
          : await dialog.showOpenDialog(options);
        return result.canceled ? null : (result.filePaths[0] ?? null);
      }),
    accept: (name, size) =>
      withLocalFileConsent(false, async () => {
        const options: Electron.MessageBoxOptions = {
          type: 'question',
          title: 'Recibir archivo de Luxy',
          message: '¿Guardar «' + name + '»?',
          detail: size.toLocaleString('es-ES') + ' bytes · ' + directory,
          buttons: ['Rechazar', 'Guardar archivo'],
          defaultId: 0,
          cancelId: 0,
        };
        const result = owner
          ? await dialog.showMessageBox(owner, options)
          : await dialog.showMessageBox(options);
        return result.response === 1;
      }),
  });
}

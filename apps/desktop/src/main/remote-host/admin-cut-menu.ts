import { clipboard, dialog, type MenuItemConstructorOptions } from 'electron';
import { sameAdminEnrollmentPins, type AdminEnrollmentPins } from '@luxy/remote-crypto';
import { HostCutEnrollment } from './admin-cut-enrollment.js';
import type { AdminCutStore } from './admin-cut-store.js';

export interface EnrollmentPeer {
  id: string;
  label: string;
  active: boolean;
  pins(activeOnly: boolean): AdminEnrollmentPins | null;
}

export class AdminCutMenu {
  readonly ceremony: HostCutEnrollment;
  constructor(
    private readonly store: AdminCutStore,
    private readonly report: (message: string) => void,
  ) {
    this.ceremony = new HostCutEnrollment(store);
  }

  item(
    peers: EnrollmentPeer[],
    key: () => Uint8Array,
    run: (fn: () => Promise<void>) => void,
  ): MenuItemConstructorOptions {
    const attempt = this.ceremony.current();
    const owner = peers.find((peer) => peer.id === attempt?.peerId);
    return {
      label: 'Acreditación para cortes y revocaciones',
      enabled: peers.length > 0,
      submenu: [
        {
          label: 'Iniciar alta para',
          enabled: peers.some((p) => p.active) && !attempt,
          submenu: peers
            .filter((p) => p.active)
            .map((p) => ({
              label: p.label,
              click: () => run(() => this.start(p, key)),
            })),
        },
        {
          label: 'Importar respuesta del portapapeles…',
          enabled: !!owner && !!attempt && !attempt.busy,
          click: () => {
            if (owner && attempt) run(() => this.finish(owner, attempt.token));
          },
        },
        {
          label: 'Cancelar reto pendiente',
          enabled: !!attempt,
          click: () => {
            if (attempt && this.ceremony.current()?.token === attempt.token) {
              this.ceremony.cancel(attempt.token);
              this.report('Reto de acreditación cancelado.');
            }
          },
        },
        {
          label: 'Consultar o retirar credencial',
          enabled: peers.length > 0,
          submenu: peers.map((p) => ({ label: p.label, click: () => run(() => this.inspect(p)) })),
        },
      ],
    };
  }

  private async start(peer: EnrollmentPeer, key: () => Uint8Array): Promise<void> {
    const pins = peer.pins(true);
    if (!pins) return;
    if (this.store.inspect(pins)) {
      this.report(
        'Ya hay una credencial guardada para este aparato. Usa «Consultar o retirar credencial».',
      );
      return;
    }
    const { response } = await dialog.showMessageBox({
      title: 'Alta de credencial de corte',
      message: '¿Preparar un reto para «' + peer.label + '»?',
      detail:
        'El visor debe estar emparejado desde http://localhost:47831. Lleva el reto al visor para crear la credencial. Dispones de dos minutos.',
      buttons: ['Cancelar', 'Copiar reto'],
      defaultId: 0,
      cancelId: 0,
    });
    const current = peer.pins(true);
    if (response !== 1 || !current || !sameAdminEnrollmentPins(pins, current)) return;
    const challenge = this.ceremony.begin(current, key());
    try {
      clipboard.writeText(challenge.text);
    } catch {
      this.ceremony.cancel(challenge.token);
      throw new Error(
        'No se pudo copiar el reto. Inicia otro cuando esté disponible el portapapeles.',
      );
    }
    this.report(
      'Reto copiado. En el visor abre «Preparar acreditación para cortes y revocaciones». Copia su respuesta y usa «Importar respuesta del portapapeles…» en este PC.',
    );
  }

  private async finish(peer: EnrollmentPeer, token: symbol): Promise<void> {
    const saved = await this.ceremony.finish(
      token,
      () => clipboard.readText(),
      () => peer.pins(true),
      async () => {
        const result = await dialog.showMessageBox({
          title: 'Confirmar alta de credencial',
          message:
            '¿Guardar en este PC la credencial de «' + peer.label + '» para cortes y revocaciones?',
          detail:
            'Se verificaron la firma del aparato emparejado y la firma de su autenticador con verificación del usuario. La credencial queda registrada para este host.',
          buttons: ['Cancelar', 'Guardar credencial'],
          defaultId: 0,
          cancelId: 0,
        });
        return result.response === 1;
      },
    );
    this.report(
      saved
        ? 'Credencial de corte y revocación guardada en este PC para «' + peer.label + '».'
        : 'El alta no se completó. Puedes iniciar un reto nuevo para ese aparato.',
    );
  }

  private async inspect(peer: EnrollmentPeer): Promise<void> {
    const pins = peer.pins(false);
    if (!pins) return;
    const stored = this.store.inspect(pins);
    if (!stored) {
      this.report('No hay credencial de corte guardada para «' + peer.label + '».');
      return;
    }
    const message = !stored.matches
      ? 'La credencial guardada corresponde a una clave anterior de este aparato.'
      : !peer.pins(true)
        ? 'El aparato está revocado en este PC.'
        : 'Credencial de corte y revocación registrada en este PC.';
    const { response } = await dialog.showMessageBox({
      title: 'Credencial de «' + peer.label + '»',
      message,
      detail: 'Retirar la credencial de este PC requiere una nueva alta para volver a registrarla.',
      buttons: ['Cerrar', 'Retirar credencial local'],
      defaultId: 0,
      cancelId: 0,
    });
    const current = peer.pins(false);
    if (response !== 1 || !current || !sameAdminEnrollmentPins(pins, current)) return;
    this.report(
      this.store.remove(current, stored.grant.grantId)
        ? 'Credencial de «' + peer.label + '» retirada de este PC.'
        : 'El registro ha cambiado. Vuelve a consultarlo.',
    );
  }
}

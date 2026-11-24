import { clipboard, dialog, type MenuItemConstructorOptions } from 'electron';
import {
  sameAdminEnrollmentPins,
  signAdminRequestSeen,
  verifyAdminRequest,
  verifyAdminRequestSeen,
  type AdminCutGrant,
  type AdminRequestSeen,
} from '@luxy/remote-crypto';
import type { RemoteClient } from '../remote-client.js';
import type { AdminCutStore } from './admin-cut-store.js';
import type { EnrollmentPeer } from './admin-cut-menu.js';

type RequestMailbox = Pick<RemoteClient, 'readAdminRequest' | 'markAdminRequestSeen'>;

export class AdminRequestMenu {
  private review = 0;
  constructor(
    private readonly store: AdminCutStore,
    private readonly report: (msg: string) => void,
  ) {}

  private grant(actor: EnrollmentPeer): AdminCutGrant | null {
    const pins = actor.pins(true);
    if (!pins) return null;
    try {
      const record = this.store.inspect(pins);
      return record?.matches ? record.grant : null;
    } catch {
      return null;
    }
  }

  item(
    peers: EnrollmentPeer[],
    key: () => Uint8Array,
    port: RequestMailbox,
    run: (fn: () => Promise<void>) => void,
  ): MenuItemConstructorOptions {
    const active = peers.filter((p) => p.active);
    const admins = active.filter((p) => this.grant(p));
    return {
      label: 'Peticiones de administración',
      enabled: active.length > 0,
      submenu: [
        {
          label: 'Revisar petición de',
          enabled: admins.length > 0,
          submenu: admins.map((actor) => ({
            label: actor.label,
            click: () => run(() => this.open(actor, active, key, port)),
          })),
        },
        {
          label: 'Copiar referencia de destino',
          enabled: active.length > 0,
          submenu: active.map((peer) => ({
            label: peer.label,
            click: () => {
              if (peer.pins(true)) {
                clipboard.writeText(peer.id);
                this.report('Referencia de «' + peer.label + '» copiada.');
              }
            },
          })),
        },
      ],
    };
  }

  private async open(
    actor: EnrollmentPeer,
    peers: EnrollmentPeer[],
    key: () => Uint8Array,
    port: RequestMailbox,
  ): Promise<void> {
    const first = this.grant(actor);
    if (!first) return;
    const serial = ++this.review;
    const current = () => {
      const grant = this.grant(actor);
      return (
        serial === this.review &&
        !!grant &&
        grant.grantId === first.grantId &&
        grant.credentialId === first.credentialId &&
        grant.spki === first.spki &&
        sameAdminEnrollmentPins(grant, first)
      );
    };
    let packet: Awaited<ReturnType<RequestMailbox['readAdminRequest']>>;
    try {
      packet = await port.readAdminRequest(actor.id, current);
    } catch {
      if (current())
        this.report(
          'No se pudo consultar la petición. Comprueba el gateway y vuelve a elegir el administrador.',
        );
      return;
    }
    if (!current()) return;
    if (!packet) {
      this.report('No hay petición pendiente de «' + actor.label + '».');
      return;
    }
    const request = verifyAdminRequest(packet.request, first);
    const target = peers.find((p) => p.id === request?.targetId);
    const targetPins = target?.pins(true);
    if (
      !request ||
      !target ||
      !targetPins ||
      target.id === actor.id ||
      target.id === first.hostId ||
      targetPins.peerKey === first.peerKey ||
      targetPins.peerKey === first.hostKey
    ) {
      this.report('La petición o el aparato de destino no se han podido verificar.');
      return;
    }
    const live = () => {
      const pins = target.pins(true);
      return (
        current() &&
        !!pins &&
        sameAdminEnrollmentPins(pins, targetPins) &&
        !!verifyAdminRequest(request, first)
      );
    };
    if (packet.seen) {
      this.report(
        verifyAdminRequestSeen(packet.seen, request, first)
          ? 'Este PC ya acusó recibo de la petición de «' +
              actor.label +
              '» para «' +
              target.label +
              '».'
          : 'El acuse recibido no ha superado la verificación de este PC.',
      );
      return;
    }
    const action = request.action === 'cut' ? 'cortar una sesión de' : 'revocar';
    const answer = await dialog.showMessageBox({
      title: 'Petición de «' + actor.label + '»',
      message: 'Solicita ' + action + ' «' + target.label + '».',
      detail:
        'La referencia del destino es ' +
        target.id +
        '. Marcar como recibida enviará al administrador un acuse firmado por este PC.',
      buttons: ['Cerrar', 'Marcar como recibida'],
      defaultId: 0,
      cancelId: 0,
    });
    if (answer.response !== 1 || !live()) return;
    let seen: AdminRequestSeen;
    try {
      seen = signAdminRequestSeen(request, first, key());
      await port.markAdminRequestSeen(actor.id, request.id, seen, live);
    } catch {
      if (current())
        this.report('No se pudo confirmar la recepción. Vuelve a revisar la petición.');
      return;
    }
    if (live()) this.report('Acuse de recepción firmado por este PC y entregado al gateway.');
  }
}

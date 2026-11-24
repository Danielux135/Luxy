import { dialog, Menu, clipboard, safeStorage } from 'electron';
import { setTimeout as delay } from 'node:timers/promises';
import { fromBase64Url } from '@luxy/remote-crypto';
import {
  GatewaySignalingTransport,
  type Capability,
  type SignalingChannel,
  type SignalingMessage,
} from '@luxy/remote-protocol';
import { RemoteClient } from '../remote-client.js';
import { RemoteIdentityStore, remoteIdentityPath, type PairedDevice } from '../remote-identity.js';
import { PairingCoordinator } from '../remote-pairing.js';
import { InputDispatcher } from './input-dispatcher.js';
import { createKoffiInputBackend } from './input-backend-koffi.js';
import { SessionHost, type SessionHostSlot, type CaptureHostPort } from './session-host.js';
import { SessionIndicator } from './session-indicator.js';
import { attendedRequest, sessionChoices } from './attended-access.js';

interface Config {
  gatewayUrl: string;
  machineName: string;
}

/** El host sólo escucha al par elegido desde la bandeja de la sesión local. */
export class AttendedReceiver {
  private readonly identity: RemoteIdentityStore;
  private context: { origin: string; client: RemoteClient } | null = null;
  private inbox: SignalingChannel | null = null;
  private generation = 0;
  private pairing: PairingCoordinator | null = null;
  private starting = false;
  private sessionId: string | null = null;
  private locked = false;

  constructor(
    dataDir: string,
    private readonly config: () => Config | null,
    private readonly slot: SessionHostSlot,
    private readonly capture: CaptureHostPort,
    private readonly report: (message: string) => void,
  ) {
    this.identity = new RemoteIdentityStore(remoteIdentityPath(dataDir), safeStorage);
  }

  showMenu(): void {
    try {
      const client = this.client();
      const peers = this.identity.activeDevices();
      Menu.buildFromTemplate([
        {
          label: 'Emparejar un aparato…',
          enabled: !this.pairing,
          click: () => this.run(() => this.pair(client)),
        },
        {
          label: 'Recibir solicitudes de',
          enabled: peers.length > 0,
          submenu: peers.map((peer) => ({
            label: peer.name,
            click: () => this.run(() => this.listen(client, peer)),
          })),
        },
        { label: 'Cortar y dejar de recibir', click: () => this.run(() => this.stop()) },
        {
          label: 'Revocar un aparato',
          enabled: peers.length > 0,
          submenu: peers.map((peer) => ({
            label: peer.name,
            click: () => this.run(() => this.revoke(client, peer)),
          })),
        },
      ]).popup();
    } catch (error) {
      this.report(error instanceof Error ? error.message : 'Remote no disponible');
    }
  }

  private run(action: () => Promise<void>): void {
    void action().catch((error: unknown) =>
      this.report(error instanceof Error ? error.message : 'Error de Remote'),
    );
  }

  private client(): RemoteClient {
    const config = this.config();
    if (!config) throw new Error('Configura el gateway de Luxy antes de abrir Remote.');
    const url = new URL(config.gatewayUrl);
    if (
      url.protocol !== 'https:' ||
      url.username ||
      url.password ||
      url.origin !== config.gatewayUrl.replace(/\/$/, '')
    ) {
      throw new Error('Remote requiere el origen HTTPS del gateway configurado.');
    }
    if (this.context?.origin !== url.origin) {
      this.identity.load();
      const client = new RemoteClient({
        identity: this.identity,
        gatewayUrl: url.origin,
        machineName: config.machineName,
      });
      client.adoptHostDeviceId(this.identity.registeredHost(url.origin));
      this.context = { origin: url.origin, client };
    }
    return this.context.client;
  }

  async changedConfig(): Promise<void> {
    if (this.context && this.config()?.gatewayUrl.replace(/\/$/, '') !== this.context.origin) {
      await this.stop();
      this.context = null;
    }
  }

  private async pair(client: RemoteClient): Promise<void> {
    if (this.pairing || this.locked) return;
    const generation = this.generation;
    const pairing = new PairingCoordinator(client, this.identity);
    this.pairing = pairing;
    try {
      const invite = await pairing.invite();
      const context = this.context;
      const id = client.currentHostDeviceId();
      if (generation !== this.generation || context?.client !== client || !id) return;
      this.identity.rememberHost(context.origin, id);
      const ask = await dialog.showMessageBox({
        title: 'Emparejar con Luxy',
        message: 'Lleva la invitación al otro aparato.',
        detail:
          'Copia la invitación y pégala en el visor de Luxy del otro aparato. Después compara las palabras en ambas pantallas.',
        buttons: ['Cancelar', 'Copiar invitación'],
        defaultId: 0,
        cancelId: 0,
      });
      if (ask.response !== 1 || generation !== this.generation) return;
      clipboard.writeText(invite.qrPayload);
      let confirmedLocally = false;
      while (Date.now() < invite.expiresAt && this.generation === generation) {
        const progress = await pairing.poll();
        if (this.generation !== generation) return;
        if (progress.device) {
          this.report('Aparato emparejado. Elige «Recibir solicitudes de» en Luxy Remote.');
          return;
        }
        if (progress.state === 'expired' || progress.state === 'rejected') break;
        if (!confirmedLocally && progress.readyToConfirm && progress.words) {
          const answer = await dialog.showMessageBox({
            title: 'Comprobar el otro aparato',
            message: progress.words.join(' · '),
            detail: 'Confirma sólo si coinciden en el otro aparato.',
            buttons: ['Rechazar', 'Coinciden'],
            defaultId: 0,
            cancelId: 0,
          });
          if (this.generation !== generation) return;
          const result = await pairing.confirm(answer.response === 1);
          if (answer.response !== 1) return;
          if (result.paired) {
            this.report('Aparato emparejado. Elige «Recibir solicitudes de» en Luxy Remote.');
            return;
          }
          confirmedLocally = true;
        }
        await delay(1200);
      }
      if (generation === this.generation)
        this.report('La invitación ha caducado o se ha rechazado.');
    } catch (error) {
      if (generation === this.generation) throw error;
    } finally {
      pairing.cancel();
      if (this.pairing === pairing) this.pairing = null;
    }
  }

  private async listen(client: RemoteClient, peer: PairedDevice): Promise<void> {
    const stopping = this.stop();
    const generation = this.generation;
    await stopping;
    if (generation !== this.generation) return;
    const self = client.currentHostDeviceId();
    if (
      !self ||
      this.locked ||
      this.identity.findDevice(peer.id)?.revokedAt !== null ||
      this.context?.client !== client
    ) {
      throw new Error('Elige un par válido desde la sesión abierta de Windows.');
    }
    const choices = sessionChoices(['view', 'control']);
    const cap = await dialog.showMessageBox({
      title: 'Permitir solicitudes',
      message: 'Permiso máximo para ' + peer.name,
      detail: 'Se te pedirá confirmación también al comenzar cada sesión.',
      buttons: ['Cancelar', 'Solo ver', 'Ver y controlar'],
      defaultId: 0,
      cancelId: 0,
    });
    const ceiling = choices[cap.response]?.granted ?? [];
    if (!ceiling.length || generation !== this.generation) return;
    await client.setAccess(peer.id, { permissions: ceiling });
    if (generation !== this.generation || this.identity.findDevice(peer.id)?.revokedAt !== null)
      return;
    this.identity.setPermissions(peer.id, ceiling);
    const gatewayUrl = this.context?.origin;
    if (!gatewayUrl || this.context?.client !== client) return;
    const transport = new GatewaySignalingTransport({
      gatewayUrl,
      self,
      peerDeviceId: peer.id,
      issueTicket: (sid) => client.signalingTicket(peer.id, sid),
      onDisconnect: (sid) => {
        if (generation !== this.generation || (sid !== null && sid !== this.sessionId)) return;
        this.run(() => this.stop());
        this.report(
          'La conexión de Remote se ha cerrado. Puedes volver a recibir desde la bandeja.',
        );
      },
    });
    const inbox = await transport.listenRequests((message) => {
      this.run(() => this.request(message, peer, self, transport, generation, ceiling));
    });
    if (generation !== this.generation) {
      await inbox.close();
      return;
    }
    this.inbox = inbox;
    this.report('Esperando solicitudes de ' + peer.name + '. Cada sesión requiere tu aceptación.');
  }

  private async request(
    message: SignalingMessage,
    peer: PairedDevice,
    self: string,
    signaling: GatewaySignalingTransport,
    generation: number,
    ceiling: Capability[],
  ): Promise<void> {
    const request = attendedRequest(message, peer.id, Date.now());
    const active = () => {
      const pinned = this.identity.findDevice(peer.id);
      return (
        this.generation === generation &&
        !this.locked &&
        pinned?.revokedAt === null &&
        pinned.publicKey === peer.publicKey
      );
    };
    if (!request || !active() || this.starting) return;
    this.starting = true;
    try {
      const input = await createKoffiInputBackend();
      if (!input.ok) throw new Error(input.reason);
      if (!active()) return;
      const host = new SessionHost({
        hostDeviceId: self,
        deviceName: peer.name,
        policy: { deviceActive: true, devicePermissions: ceiling, unattended: false },
        privateKey: this.identity.privateKey(),
        pinnedPublicKey: fromBase64Url(peer.publicKey),
        signaling,
        captureHost: this.capture,
        dispatcher: new InputDispatcher(input.backend, []),
        indicator: new SessionIndicator(() => this.run(() => this.slot.end('user_ended_local'))),
        isDeviceActive: active,
        askUser: async (_, available) => {
          const choices = sessionChoices(available);
          const pick = await dialog.showMessageBox({
            title: 'Solicitud de Luxy Remote',
            message: peer.name + ' solicita acceso a este PC.',
            detail: 'El permiso se aplica sólo a esta sesión.',
            buttons: choices.map((c) => c.label),
            defaultId: 0,
            cancelId: 0,
          });
          const granted = active() ? (choices[pick.response]?.granted ?? []) : [];
          return { accepted: granted.length > 0, granted };
        },
      });
      if (!this.slot.adopt(host)) return;
      this.sessionId = request.sessionId;
      const result = await host.start(request);
      if (!result.ok && active()) this.report(result.reason);
    } finally {
      this.starting = false;
    }
  }

  private async revoke(client: RemoteClient, peer: PairedDevice): Promise<void> {
    const answer = await dialog.showMessageBox({
      title: 'Revocar aparato',
      message: '¿Revocar ' + peer.name + '?',
      detail: 'Se cortará el acceso y hará falta volver a emparejar.',
      buttons: ['Cancelar', 'Revocar'],
      defaultId: 0,
      cancelId: 0,
    });
    if (answer.response !== 1) return;
    this.identity.revokeDevice(peer.id);
    await this.stop();
    await client.revokeDevice(peer.id);
  }

  async stop(): Promise<void> {
    this.generation++;
    this.pairing?.cancel();
    this.pairing = null;
    this.sessionId = null;
    const inbox = this.inbox;
    this.inbox = null;
    try {
      await this.slot.end('user_ended_local');
    } finally {
      await inbox?.close();
    }
  }

  lock(): void {
    this.locked = true;
    this.run(() => this.stop());
  }
  unlock(): void {
    this.locked = false;
  }
}

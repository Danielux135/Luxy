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
import {
  PairingCoordinator,
  checkDeviceDirectory,
  describeDiscrepancy,
  localDeviceLabels,
} from '../remote-pairing.js';
import { InputDispatcher } from './input-dispatcher.js';
import { createKoffiInputBackend } from './input-backend-koffi.js';
import { SessionHost, type SessionHostSlot, type CaptureHostPort } from './session-host.js';
import { SessionIndicator } from './session-indicator.js';
import { attendedRequest, sessionChoices } from './attended-access.js';
import {
  SessionAudit,
  describeAuditEntry,
  type AuditEndCause,
  type AuditEvent,
} from './session-audit.js';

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
  private directoryCheck = 0;
  private pairing: PairingCoordinator | null = null;
  private starting = false;
  private sessionId: string | null = null;
  private listeningDeviceId: string | null = null;
  private locked = false;
  private readonly denied = new Set<string>();
  private auditProblem = false;
  private dispatcher: InputDispatcher | null = null;

  constructor(
    dataDir: string,
    private readonly config: () => Config | null,
    private readonly slot: SessionHostSlot,
    private readonly capture: CaptureHostPort,
    private readonly report: (message: string) => void,
    private readonly audit = new SessionAudit(dataDir),
  ) {
    this.identity = new RemoteIdentityStore(remoteIdentityPath(dataDir), safeStorage);
  }

  showMenu(): void {
    const history = {
      label: 'Historial local de Remote…',
      click: () => this.run(() => this.showHistory()),
    };
    try {
      const client = this.client();
      const peers = this.identity.activeDevices().filter((peer) => !this.denied.has(peer.id));
      const known = this.identity.listDevices();
      const labels = localDeviceLabels(known);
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
            label: labels.get(peer.id) ?? peer.name,
            click: () => this.run(() => this.listen(client, peer)),
          })),
        },
        { label: 'Cortar y dejar de recibir', click: () => this.run(() => this.stop()) },
        {
          label: 'Revocar un aparato o reintentar',
          enabled: known.length > 0,
          submenu: known.map((peer) => ({
            label:
              (labels.get(peer.id) ?? peer.name) +
              (peer.revokedAt !== null || this.denied.has(peer.id) ? ' (reintentar)' : ''),
            click: () => this.run(() => this.revoke(client, peer)),
          })),
        },
        history,
        {
          label: 'Comprobar aparatos con el gateway…',
          click: () => this.run(() => this.checkDirectory(client)),
        },
      ]).popup();
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Remote no disponible';
      Menu.buildFromTemplate([
        history,
        { label: 'Estado de Remote…', click: () => this.report(message) },
      ]).popup();
    }
  }

  private async checkDirectory(client: RemoteClient): Promise<void> {
    const epoch = this.generation;
    const current = () =>
      this.generation === epoch &&
      !this.locked &&
      this.context?.client === client &&
      this.context.origin === this.config()?.gatewayUrl.replace(/\/$/, '');
    if (!current()) return;
    const run = ++this.directoryCheck;
    const active = () => this.directoryCheck === run && current();
    const self = client.currentHostDeviceId();
    if (!self) {
      this.report(
        'Este PC aún no está registrado en el gateway seleccionado. Abre «Emparejar un aparato…» para registrarlo.',
      );
      return;
    }
    let raw: unknown;
    try {
      raw = await client.listDevices();
    } catch {
      if (active())
        this.report(
          'No se pudo completar la consulta firmada de aparatos. Comprueba la conexión y el gateway configurado, y vuelve a elegir «Comprobar aparatos con el gateway…».',
        );
      return;
    }
    if (!active() || client.currentHostDeviceId() !== self) return;
    const local = this.identity.listDevices();
    let differences;
    try {
      differences = checkDeviceDirectory(raw, self, this.identity.publicKeyBase64(), local);
    } catch {
      this.report(
        'La respuesta del gateway no permite verificar las identidades de este PC. Revisa el origen configurado antes de volver a comprobar.',
      );
      return;
    }
    if (!differences.length) {
      this.report(
        local.length
          ? 'Las claves y revocaciones de los aparatos coinciden con el registro local.'
          : 'Este PC y el gateway no tienen aparatos emparejados.',
      );
      return;
    }
    const pageSize = 4;
    let offset = 0;
    while (active() && client.currentHostDeviceId() === self) {
      const buttons = ['Cerrar'];
      if (offset + pageSize < differences.length) buttons.push('Siguientes');
      if (offset > 0) buttons.push('Anteriores');
      const { response } = await dialog.showMessageBox({
        title: 'Comprobar aparatos con el gateway',
        message: 'Diferencias entre el gateway y este PC (' + differences.length + ')',
        detail: differences
          .slice(offset, offset + pageSize)
          .map(describeDiscrepancy)
          .join('\n\n'),
        buttons,
        defaultId: 0,
        cancelId: 0,
      });
      if (buttons[response] === 'Siguientes') offset += pageSize;
      else if (buttons[response] === 'Anteriores') offset -= pageSize;
      else return;
    }
  }

  private record(event: AuditEvent): void {
    try {
      this.audit.record(event);
      this.auditProblem = false;
    } catch {
      if (!this.auditProblem) this.report('No se pudo escribir el historial local de Remote.');
      this.auditProblem = true;
      throw new Error('Historial local de Remote no disponible.');
    }
  }

  private async showHistory(): Promise<void> {
    let entries;
    try {
      entries = this.audit.read().reverse();
    } catch {
      this.report('No se pudo leer el historial local de Remote.');
      return;
    }
    // Los nombres se consultan en el almacén del usuario sólo para mostrarlos. El historial conserva el UUID.
    const names = new Map(this.identity.listDevices().map((device) => [device.id, device.name]));
    const pageSize = 8;
    let offset = 0;
    for (;;) {
      const buttons = ['Cerrar'];
      if (offset + pageSize < entries.length) buttons.push('Anteriores');
      if (offset > 0) buttons.push('Más recientes');
      const { response } = await dialog.showMessageBox({
        title: 'Historial local de Remote',
        message: entries.length
          ? 'Actividad de Luxy Remote en este PC'
          : 'Todavía no hay actividad registrada.',
        detail: entries
          .slice(offset, offset + pageSize)
          .map((entry) => {
            const name = names
              .get(entry.event.deviceId)
              ?.replace(/[\p{Cc}\p{Cf}]/gu, ' ')
              .trim();
            return describeAuditEntry(entry) + (name ? ' (' + name + ')' : '');
          })
          .join('\n'),
        buttons,
        defaultId: 0,
        cancelId: 0,
      });
      if (buttons[response] === 'Anteriores') offset += pageSize;
      else if (buttons[response] === 'Más recientes') offset -= pageSize;
      else return;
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
      await this.stop('config_changed');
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
      this.denied.has(peer.id) ||
      this.identity.findDevice(peer.id)?.revokedAt !== null ||
      this.context?.client !== client
    ) {
      throw new Error('Elige un par válido desde la sesión abierta de Windows.');
    }
    this.listeningDeviceId = peer.id;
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
        this.run(() => this.stop('transport_failed'));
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
        !this.denied.has(peer.id) &&
        pinned?.revokedAt === null &&
        pinned.publicKey === peer.publicKey
      );
    };
    if (!request || !active() || this.starting) return;
    this.starting = true;
    try {
      if (!this.dispatcher) {
        const input = await createKoffiInputBackend();
        if (!input.ok) throw new Error(input.reason);
        if (!active()) return;
        this.dispatcher = new InputDispatcher(input.backend, []);
      }
      const dispatcher = this.dispatcher;
      const host: SessionHost = new SessionHost({
        hostDeviceId: self,
        deviceName: peer.name,
        policy: { deviceActive: true, devicePermissions: ceiling, unattended: false },
        privateKey: this.identity.privateKey(),
        pinnedPublicKey: fromBase64Url(peer.publicKey),
        signaling,
        captureHost: this.capture,
        dispatcher,
        indicator: new SessionIndicator(() => this.run(() => host.end('user_ended_local'))),
        isDeviceActive: active,
        onAudit: (deviceId, sessionId, event) => this.record({ deviceId, sessionId, ...event }),
        askUser: async (_, available) => {
          // Las liberaciones pendientes pertenecen al teclado físico, incluso entre sesiones.
          if (available.includes('control')) dispatcher.releaseAll();
          const choices = sessionChoices(
            dispatcher.pressedCount()
              ? available.filter((capability) => capability !== 'control')
              : available,
          );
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
      dispatcher.updateDisplays([]);
      this.sessionId = request.sessionId;
      const result = await host.start(request);
      if (!result.ok && active() && !this.auditProblem) this.report(result.reason);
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
    const affectedSession = this.slot.activeIdFor(peer.id);
    this.denied.add(peer.id);
    const stopping =
      this.listeningDeviceId !== null && this.listeningDeviceId !== peer.id
        ? Promise.resolve()
        : this.stop('device_revoked');
    const cutOutcome = stopping.then(() => true, () => false);
    let local = false;
    let gateway = false;
    try { this.record({ kind: 'revocation_veto', deviceId: peer.id, sessionId: affectedSession }); }
    catch { /* La revocación sigue aunque el historial no se pueda escribir. */ }
    try {
      local = this.identity.revokeDevice(peer.id) || !!this.identity.findDevice(peer.id)?.revokedAt;
    } catch {
      /* El veto sigue en memoria y la revocación del gateway se intenta igualmente. */
    }
    try {
      const response = await client.revokeDevice(peer.id);
      if (response && typeof response === 'object') {
        gateway = ('revoked' in response && response.revoked === true) ||
          ('alreadyRevoked' in response && response.alreadyRevoked === true);
      }
    } catch { /* El registro del gateway sigue pendiente. El veto local ya está aplicado. */ }
    try {
      this.record({ kind: 'revocation', deviceId: peer.id, sessionId: affectedSession, local, gateway });
    } catch {
      /* La indisponibilidad del historial ya se mostró localmente. */
    }
    const cutCompleted = await cutOutcome;
    if (!local || !gateway || !cutCompleted) {
      this.report(
        'Revocación: ' +
          (local ? 'guardada en este PC' : 'pendiente de guardar en este PC') +
          ', ' +
          (gateway ? 'confirmada por el gateway' : 'pendiente en el gateway') +
          (!cutCompleted ? '. El corte local informó de un error' : '') +
          '. Vuelve a elegir el aparato en «Revocar un aparato o reintentar».',
      );
    }
  }

  async stop(cause: AuditEndCause = 'user_ended_local'): Promise<void> {
    this.generation++;
    this.pairing?.cancel();
    this.pairing = null;
    this.sessionId = null;
    this.listeningDeviceId = null;
    const inbox = this.inbox;
    this.inbox = null;
    try {
      const wireCause =
        cause === 'system_lock' || cause === 'system_suspend' || cause === 'config_changed'
          ? 'user_ended_local'
          : cause;
      await this.slot.end(wireCause, cause);
    } finally {
      await inbox?.close();
    }
  }

  lock(cause: 'system_lock' | 'system_suspend' = 'system_lock'): void {
    this.locked = true;
    this.run(() => this.stop(cause));
  }
  unlock(): void {
    this.locked = false;
  }
}

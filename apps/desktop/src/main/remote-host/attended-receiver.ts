import { dialog, Menu, clipboard, safeStorage, type MenuItemConstructorOptions } from 'electron';
import { existsSync } from 'node:fs';
import { setTimeout as delay } from 'node:timers/promises';
import { ADMIN_ENROLLMENT_ORIGIN, RemoteAccessVerifier, fromBase64Url, sameAdminEnrollmentPins, type AdminOrderIntent, type AdminOrderAuthority, type AdminOrderResult } from '@luxy/remote-crypto';
import {
  GatewaySignalingTransport,
  signalingMessage,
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
import { AdminCutMenu, type EnrollmentPeer } from './admin-cut-menu.js';
import { AdminRequestMenu } from './admin-request-menu.js';
import { AdminCutStore } from './admin-cut-store.js';
import { LocalAdminOrders } from './admin-orders.js';
import type { SessionCutEvidence } from './session-host.js';
import { createKoffiInputBackend } from './input-backend-koffi.js';
import { SessionHost, type SessionHostSlot, type CaptureHostPort } from './session-host.js';
import type { HostStartupDiagnostics } from './startup-diagnostics.js';
import { chooseFilePermissions } from './file-permissions.js';
import { showConsentDialog } from './consent-dialog.js';
import { fileConsentVisible, pauseLocalInput, withLocalFileConsent, withLocalInputPaused } from './file-consent.js';
import { chooseLocalControl } from './local-control-confirmation.js';
import { nativeFileEndpoint } from './native-file-endpoint.js';
import { FILE_PERMISSIONS, type FileProgress } from '../../shared/remote-file-wire.js';
import { SessionIndicator } from './session-indicator.js';
import { attendedRequest, confirmsRememberedAccess, describeAttendedPermissions, describeControlLimit, sessionChoices } from './attended-access.js';
import { RememberedListening } from './remembered-listening.js';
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

/** El host escucha a un único par que el propietario eligió o autorizó a recordar. */
export class AttendedReceiver {
  private fileProgress: FileProgress | null = null;
  private activeIndicator: SessionIndicator | null = null;
  private identity: RemoteIdentityStore;
  private context: { origin: string; client: RemoteClient } | null = null;
  private inbox: SignalingChannel | null = null;
  private generation = 0;
  private listenEpoch: { generation: number; peerId: string } | null = null;
  private directoryCheck = 0;
  private pairing: PairingCoordinator | null = null;
  private startingGeneration: number | null = null;
  private sessionId: string | null = null;
  private listeningDeviceId: string | null = null;
  private rememberedInboxPeerId: string | null = null;
  private stoppingReception = 0;
  private readonly rememberedListening = new RememberedListening(
    () => this.rememberedCandidates(),
    () => !!this.inbox || this.stoppingReception > 0 || this.listenEpoch?.generation === this.generation,
    (peerId, current) => this.openRemembered(peerId, current),
  );
  private locked = false;
  private readonly denied = new Set<string>();
  private readonly retiredGrants = new Set<string>();
  private refusing = false;
  private auditProblem = false;
  private dispatcher: InputDispatcher | null = null;
  private hostElevated = false;
  private elevatedControlAllowed: (() => boolean) | null = null;
  private readonly cutCredentials: AdminCutMenu;
  private readonly cutStore: AdminCutStore;
  private readonly adminRequests: AdminRequestMenu;
  private orders: LocalAdminOrders | null = null;

  constructor(
    private readonly dataDir: string,
    private readonly config: () => Config | null,
    private readonly slot: SessionHostSlot,
    private readonly capture: CaptureHostPort,
    private readonly report: (message: string) => void,
    private readonly audit = new SessionAudit(dataDir),
    private readonly diagnostics?: Pick<HostStartupDiagnostics, 'newAttempt' | 'describe'>,
    private readonly getDirectAddress?: () => Promise<string | null>,
    private readonly useFixedPort?: () => boolean,
    private readonly prepareCapture?: () => Promise<void>,
    private readonly onRemoteActiveChange?: (active: boolean) => void,
    private readonly rememberedDesktopReady: () => boolean = () => false,
  ) {
    this.identity = new RemoteIdentityStore(remoteIdentityPath(dataDir), safeStorage);
    this.cutStore = new AdminCutStore(dataDir, safeStorage);
    this.cutCredentials = new AdminCutMenu(this.cutStore, report);
    this.adminRequests = new AdminRequestMenu(this.cutStore, report);
  }

  menuItems(): MenuItemConstructorOptions[] {
    const history = {
      label: 'Historial local de Remote…',
      click: () => this.run(() => this.showHistory()),
    };
    const activeItems = this.activeIndicator?.menuItems() ?? [];
    const localItems: MenuItemConstructorOptions[] = [history];
    const diagnostics = this.diagnostics;
    if (diagnostics) {
      localItems.push({
        label: 'Diagnóstico del último arranque…',
        click: () => this.run(async () => this.report(await diagnostics.describe())),
      });
    }
    try {
      const client = this.client();
      const peers = this.identity.activeDevices().filter((peer) => !this.denied.has(this.denyKey(peer.id)));
      const known = this.identity.listDevices();
      const labels = localDeviceLabels(known);
      const receiving = this.inbox && this.listeningDeviceId ? labels.get(this.listeningDeviceId) : undefined;
      const rememberedState = this.rememberedListening.status();
      const receivingStatus = receiving ? 'Recibiendo solicitudes de ' + receiving
        : rememberedState?.state === 'choosing' ? 'Hay varios aparatos emparejados. Elige de cuál recibir solicitudes.'
          : rememberedState ? (rememberedState.state === 'retrying' ? 'Reintentando con ' : 'Preparando recepción de ') +
            (labels.get(rememberedState.peerId) ?? 'el aparato recordado') : undefined;
      const self = client.currentHostDeviceId();
      const hostKey = this.identity.publicKeyBase64();
      const generation = this.generation;
      const enrollmentPeers: EnrollmentPeer[] = known.map((peer) => ({
        id: peer.id,
        label: labels.get(peer.id) ?? peer.name,
        active: peers.some((p) => p.id === peer.id),
        pins: (activeOnly) => {
          const origin = this.context?.origin;
          if (
            generation !== this.generation ||
            !origin ||
            !self ||
            !this.currentPeer(client, self, peer) ||
            this.identity.publicKeyBase64() !== hostKey
          )
            return null;
          if (
            activeOnly &&
            (this.denied.has(this.denyKey(peer.id)) ||
              this.identity.findDevice(peer.id)?.revokedAt !== null)
          )
            return null;
          return {
            hostId: self,
            peerId: peer.id,
            hostKey,
            peerKey: peer.publicKey,
            gatewayOrigin: origin,
            controllerOrigin: ADMIN_ENROLLMENT_ORIGIN,
          };
        },
      }));
      return [
        ...activeItems,
        ...(receivingStatus ? [{ label: receivingStatus, enabled: false }] : []),
        {
          label: 'Emparejar un aparato…',
          enabled: !this.pairing,
          click: () => this.runLocalManagement(() => this.pair(client)),
        },
        {
          label: 'Recibir solicitudes de',
          enabled: peers.length > 0,
          submenu: peers.map((peer) => ({
            label: labels.get(peer.id) ?? peer.name,
            click: () => this.run(() => this.listen(client, peer)),
          })),
        },
        ...(this.slot.canOfferFile() ? [{ label: 'Enviar un archivo al visor…', click: () => this.slot.offerFile() }] : []),
        ...(this.fileProgress ? [{
          label: this.fileProgress.busy ? 'Archivo en curso…' : 'Última transferencia…',
          click: () => this.runLocalManagement(async () => {
            const info = this.fileProgress;
            const transfer = this.slot.fileInProgress();
            if (!info) return;
            const pick = await dialog.showMessageBox({ title: 'Archivos de Luxy Remote', message: info.message,
              detail: info.bytes.toLocaleString('es-ES') + ' / ' + info.size.toLocaleString('es-ES') + ' bytes',
              buttons: info.busy ? ['Cerrar', 'Cancelar transferencia'] : ['Cerrar'], defaultId: 0, cancelId: 0 });
            if (pick.response === 1 && transfer) this.slot.cancelFile(transfer);
          }),
        }] : []),
        { label: 'Cortar y dejar de recibir', click: () => this.run(() => this.stop()) },
        {
          label: 'Acceso recordado',
          enabled: peers.length > 0,
          submenu: peers.map(peer => {
            const grant = this.identity.rememberedAccess(peer.id);
            const permissions = grant?.permissions.map(p => ({ view: 'ver', control: 'controlar', audio: 'escuchar' })[p]);
            return { label: (labels.get(peer.id) ?? peer.name) + ' · ' + (permissions ? 'guardado: ' + permissions.join(', ') : 'preguntar siempre'),
              click: () => this.runLocalManagement(async () => {
                if (!this.currentPeer(client, self, peer)) return;
                if (!grant) {
                  this.report('En el visor, elige «Solicitar acceso recordado». Cuando llegue el alta a este PC, elige los permisos y marca «Recordar este permiso».');
                  return;
                }
                const admin = grant.elevatedControl
                  ? 'Incluye el control del escritorio con permisos de administrador: cada reconexión entra sin confirmar mientras este PC esté desbloqueado y con Luxy abierto. '
                  : grant.permissions.includes('control')
                    ? 'Si Luxy se ejecuta como administrador, el teclado y el ratón requieren una asistencia puntual confirmada en este PC. '
                    : '';
                const pick = await dialog.showMessageBox({ title: 'Acceso recordado', message: labels.get(peer.id) ?? peer.name,
                  detail: (grant.credentialId !== undefined
                      ? 'Acceso guardado con PIN o biometría en el visor: '
                      : 'Acceso guardado para reconectar con un clic, sin Windows Hello: ') + permissions!.join(', ') + '. ' +
                    admin + 'Retirar el permiso conserva el emparejamiento para solicitar asistencia puntual.',
                  buttons: ['Cerrar', 'Retirar permiso recordado'], defaultId: 0, cancelId: 0 });
                if (pick.response !== 1 || !this.currentPeer(client, self, peer) ||
                    this.identity.rememberedAccess(peer.id)?.grantId !== grant.grantId) return;
                this.retiredGrants.add(grant.grantId);
                const closing = this.slot.activeIdFor(peer.id) ? this.stop() : Promise.resolve();
                try {
                  this.identity.setUnattended(peer.id, false);
                  this.rememberedAccessChanged(peer.id);
                  this.settleRetirement(this.identity);
                } finally {
                  // El veto local ya es efectivo. La sincronización de este aparato
                  // no debe mantener en pausa la entrada de otro tras cerrar el cuadro.
                  this.run(async () => {
                    await Promise.all([closing, client.setAccess(peer.id, { unattended: false }).catch((error: unknown) => {
                      throw new Error('El permiso ya está retirado en este PC y el visor no puede usarlo. No se pudo avisar al gateway: ' +
                        (error instanceof Error ? error.message : 'sin respuesta'), { cause: error });
                    })]);
                  });
                }
              }) };
          }),
        },
        {
          label: 'Revocar un aparato o reintentar',
          enabled: known.length > 0,
          submenu: known.map((peer) => ({
            label:
              (labels.get(peer.id) ?? peer.name) +
              (peer.revokedAt !== null || this.denied.has(this.denyKey(peer.id)) ? ' (reintentar)' : ''),
            click: () => this.runLocalManagement(() => this.revoke(client, peer)),
          })),
        },
        ...localItems,
        {
          label: 'Comprobar aparatos con el gateway…',
          click: () => this.run(() => this.checkDirectory(client)),
        },
        this.cutCredentials.item(
          enrollmentPeers,
          () => this.identity.privateKey(),
          (action) => this.runLocalManagement(action),
          client,
        ),
        this.adminRequests.item(
          enrollmentPeers,
          () => this.identity.privateKey(),
          client,
          (action) => this.runLocalManagement(action),
        ),
      ];
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Remote no disponible';
      return [
        ...activeItems,
        ...localItems,
        { label: 'Estado de Remote…', click: () => this.report(message) },
      ];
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
    // El historial cubre todos los gateways. Un UUID por sí solo no identifica un nombre entre perfiles.
    const pageSize = 8;
    let offset = 0;
    for (;;) {
      const page = entries.slice(offset, offset + pageSize);
      const receipts = page.flatMap(({ event }) => event.kind === 'cleanup' && event.receipt ? [event.receipt] : []);
      const buttons = ['Cerrar'];
      if (receipts.length) buttons.push('Copiar un recibo…');
      if (offset + pageSize < entries.length) buttons.push('Anteriores');
      if (offset > 0) buttons.push('Más recientes');
      const { response } = await dialog.showMessageBox({
        title: 'Historial local de Remote',
        message: entries.length
          ? 'Actividad de Luxy Remote en este PC'
          : 'Todavía no hay actividad registrada.',
        detail: page.map(describeAuditEntry).join('\n'),
        buttons,
        defaultId: 0,
        cancelId: 0,
      });
      if (buttons[response] === 'Copiar un recibo…') {
        Menu.buildFromTemplate(receipts.map((receipt) => ({
          label: new Date(receipt.at).toLocaleString('es-ES') + ' · aparato ' + receipt.peerId + ' · sesión ' + receipt.sessionId,
          click: () => clipboard.writeText(JSON.stringify(receipt)),
        }))).popup();
        return;
      }
      if (buttons[response] === 'Anteriores') offset += pageSize;
      else if (buttons[response] === 'Más recientes') offset -= pageSize;
      else return;
    }
  }

  /** Pausa la entrada remota mientras el menú de bandeja está abierto, para que el control local pueda operarlo. */
  holdForLocalMenu(): () => void {
    return pauseLocalInput();
  }

  private run(action: () => Promise<void>): void {
    void action().catch((error: unknown) =>
      this.report(error instanceof Error ? error.message : 'Error de Remote'),
    );
  }

  /** Reintenta guardar una retirada: en memoria ya es efectiva, pero un reinicio la perdería. */
  private settleRetirement(identity: RemoteIdentityStore, retrying = false): void {
    if (identity.settleRetirements()) {
      if (retrying) this.report('La retirada del permiso recordado ya está guardada. Puedes cerrar Luxy.');
      return;
    }
    if (!retrying) this.report('El permiso ya está retirado y el visor no puede usarlo, pero no se ha podido guardar en el disco. ' +
      'Luxy lo está reintentando: no lo cierres hasta que avise, porque al abrirlo de nuevo el permiso podría volver.');
    setTimeout(() => this.settleRetirement(identity, true), 5000).unref();
  }

  private runLocalManagement(action: () => Promise<void>): void {
    this.run(async () => {
      const completed = await withLocalInputPaused(false, async () => { await action(); return true; });
      if (!completed) this.report('Windows tiene entrada remota pendiente de liberar. Usa «Cortar y dejar de recibir» antes de cambiar los permisos.');
    });
  }

  private denyKey(deviceId: string): string {
    return this.context?.origin + '/' + deviceId;
  }

  private currentClient(client: RemoteClient): boolean {
    return !this.locked && this.context?.client === client &&
      this.context.origin === this.config()?.gatewayUrl.replace(/\/$/, '');
  }

  private currentPeer(client: RemoteClient, hostId: string | null, peer: PairedDevice): boolean {
    const origin = this.context?.origin;
    return !!origin && !!hostId && this.currentClient(client) &&
      client.currentHostDeviceId() === hostId && this.identity.registeredHost(origin) === hostId &&
      this.identity.findDevice(peer.id)?.publicKey === peer.publicKey;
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
      this.cutCredentials.ceremony.cancel();
      this.orders?.cancel();
      const identity = new RemoteIdentityStore(remoteIdentityPath(this.dataDir, url.origin), safeStorage);
      identity.load();
      const client = new RemoteClient({
        identity,
        gatewayUrl: url.origin,
        machineName: config.machineName,
      });
      client.adoptHostDeviceId(identity.registeredHost(url.origin));
      this.identity = identity;
      this.context = { origin: url.origin, client };
    }
    return this.context.client;
  }

  async changedConfig(): Promise<void> {
    if (this.context && this.config()?.gatewayUrl.replace(/\/$/, '') !== this.context.origin) {
      this.cutCredentials.ceremony.cancel();
      this.context = null;
      await this.stop('config_changed');
      this.rememberedListening.resetScope();
    }
    this.startRemembered();
  }

  startRemembered(): void {
    if (!this.locked) this.rememberedListening.start();
  }

  rememberedAccessChanged(peerId: string): void {
    if (!this.identity.rememberedAccess(peerId)) {
      this.rememberedListening.forget(peerId);
      if (this.rememberedInboxPeerId === peerId && !this.slot.activeIdFor(peerId))
        this.run(() => this.stop());
      return;
    }
    if (this.inbox && this.listeningDeviceId !== peerId) return;
    this.rememberedListening.select(peerId);
    this.startRemembered();
  }

  private rememberedCandidates(): string[] {
    if (this.locked) return [];
    try {
      if (!this.rememberedDesktopReady()) return [];
      const config = this.config();
      if (!config) return [];
      const origin = new URL(config.gatewayUrl).origin;
      if (!this.context && !existsSync(remoteIdentityPath(this.dataDir, origin))) return [];
      const client = this.client();
      const self = client.currentHostDeviceId();
      const paired = this.identity.activeDevices().filter(peer => this.currentPeer(client, self, peer) &&
        !this.denied.has(this.denyKey(peer.id)) && peer.permissions.includes('view'));
      const remembered = paired.filter(peer => this.identity.rememberedAccess(peer.id));
      // Opening the inbox accepts requests only. request() still verifies the
      // pinned identity and requires attended consent unless a saved grant exists.
      return (remembered.length ? remembered : paired).map(peer => peer.id);
    } catch { return []; }
  }

  private async openRemembered(peerId: string, current: () => boolean): Promise<boolean> {
    const client = this.context?.client;
    const gatewayUrl = this.context?.origin;
    const self = client?.currentHostDeviceId();
    const peer = this.identity.findDevice(peerId);
    if (!client || !gatewayUrl || !self || !peer || !current() || this.inbox) return false;
    const generation = this.generation;
    const eligible = () => generation === this.generation && current() && this.currentPeer(client, self, peer);
    // Las solicitudes atendidas de este buzón conservan el techo anterior. El
    // permiso recordado se limita por separado con el factor en request().
    const ceiling = (['view', 'control', 'audio', ...FILE_PERMISSIONS] as const)
      .filter(permission => peer.permissions.includes(permission));
    if (!ceiling.includes('view')) return false;
    this.listeningDeviceId = peerId;
    try {
      if (this.prepareCapture) {
        await this.prepareCapture();
        if (!eligible() || this.inbox) return false;
      }
      const transport = new GatewaySignalingTransport({
        gatewayUrl, self, peerDeviceId: peerId,
        issueTicket: sid => client.signalingTicket(peerId, sid),
        onDisconnect: sid => this.listenDisconnected(generation, peerId, sid),
      });
      const inbox = await transport.listenRequests(message => {
        if (eligible()) this.run(() => this.request(message, peer, self, client, transport, generation, ceiling));
      });
      if (!eligible() || this.inbox) {
        await inbox.close();
        return false;
      }
      this.inbox = inbox;
      this.rememberedInboxPeerId = peerId;
      return true;
    } finally {
      if (generation === this.generation && this.listeningDeviceId === peerId && !this.inbox)
        this.listeningDeviceId = null;
    }
  }

  private listenDisconnected(generation: number, peerId: string, sid: string | null): void {
    if (generation !== this.generation || (sid !== null && sid !== this.sessionId)) return;
    const retry = this.rememberedListening.expects(peerId);
    const stopping = this.stop('transport_failed');
    const after = this.generation;
    this.run(async () => {
      try { await stopping; }
      finally {
        if (retry && after === this.generation) this.rememberedListening.retry(peerId);
      }
    });
    if (!retry) this.report('La conexión de Remote se ha cerrado. Puedes volver a recibir desde la bandeja.');
  }

  private async pair(client: RemoteClient): Promise<void> {
    if (this.pairing || !this.currentClient(client)) return;
    const generation = this.generation;
    let registered: string | null = null;
    const current = () => this.generation === generation && this.currentClient(client) &&
      (registered === null || (client.currentHostDeviceId() === registered &&
        this.identity.registeredHost(this.context!.origin) === registered));
    const pairing = new PairingCoordinator(client, this.identity, current);
    this.pairing = pairing;
    try {
      const invite = await pairing.invite();
      const context = this.context;
      const id = client.currentHostDeviceId();
      if (generation !== this.generation || !context || !this.currentClient(client) || !id) return;
      this.identity.rememberHost(context.origin, id);
      registered = id;
      const ask = await dialog.showMessageBox({
        title: 'Emparejar con Luxy',
        message: 'Lleva la invitación al otro aparato.',
        detail:
          'Copia la invitación y pégala en el visor de Luxy del otro aparato. Después compara las palabras en ambas pantallas.',
        buttons: ['Cancelar', 'Copiar invitación'],
        defaultId: 0,
        cancelId: 0,
      });
      if (ask.response !== 1 || !current()) return;
      clipboard.writeText(invite.qrPayload);
      let confirmedLocally = false;
      while (Date.now() < invite.expiresAt && current()) {
        const progress = await pairing.poll();
        if (!current()) return;
        if (progress.device) {
          this.pairingCompleted();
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
          if (!current()) return;
          const result = await pairing.confirm(answer.response === 1);
          if (answer.response !== 1) return;
          if (result.paired) {
            this.pairingCompleted();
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

  private pairingCompleted(): void {
    this.startRemembered();
    this.report('Aparato emparejado. Puedes consultar la recepción o elegir un aparato desde Luxy Remote.');
  }

  private async listen(client: RemoteClient, peer: PairedDevice): Promise<void> {
    if (this.listenEpoch?.generation === this.generation && this.listenEpoch.peerId === peer.id) return;
    const self = client.currentHostDeviceId();
    const current = () => this.currentPeer(client, self, peer) &&
      !this.denied.has(this.denyKey(peer.id)) && this.identity.findDevice(peer.id)?.revokedAt === null;
    if (!self || !current()) throw new Error('Esta opción ya no está disponible. Vuelve a abrir el menú de Luxy Remote.');
    const label = localDeviceLabels(this.identity.listDevices()).get(peer.id) ?? peer.name;
    const closingPrevious = this.inbox !== null || this.sessionId !== null;
    const stopping = this.stop();
    const generation = this.generation;
    const attempt = { generation, peerId: peer.id };
    this.listenEpoch = attempt;
    const eligible = () => generation === this.generation && current();
    try {
      if (closingPrevious) this.report('Cerrando la recepción anterior antes de preparar la nueva.');
      await stopping;
      if (!eligible()) return;
      this.listeningDeviceId = peer.id;
      const choices = sessionChoices(['view', 'control', 'audio']);
      const cap = await dialog.showMessageBox({
        title: 'Permitir solicitudes',
        message: 'Permiso máximo para ' + label,
        detail: 'Este límite se aplica a las siguientes solicitudes del aparato. Elige «Ver y controlar» o «Ver, escuchar y controlar» para poder autorizar el ratón y el teclado. Si reduces el límite, también se recortan los permisos que el aparato tenga recordados.\n\nCada solicitud atendida requiere tu aceptación. Windows puede tardar unos segundos en preparar la captura.',
        buttons: choices.map((choice, index) => index === 0 ? 'Cancelar' : choice.label),
        checkboxLabel: 'Configurar también permisos de archivos', checkboxChecked: false,
        defaultId: 0,
        cancelId: 0,
      });
      if (!eligible()) return;
      const ceiling = await chooseFilePermissions(choices[cap.response]?.granted ?? [], FILE_PERMISSIONS, cap.checkboxChecked === true);
      if (!ceiling.length || !eligible()) return;

      if (this.prepareCapture) {
        await this.prepareCapture();
        if (!eligible()) return;
      }
      await client.setAccess(peer.id, { permissions: ceiling });
      if (!eligible()) return;
      this.identity.setPermissions(peer.id, ceiling);
      const gatewayUrl = this.context?.origin;
      if (!gatewayUrl || this.context?.client !== client) return;
      this.rememberedListening.select(peer.id);
      const transport = new GatewaySignalingTransport({
        gatewayUrl,
        self,
        peerDeviceId: peer.id,
        issueTicket: (sid) => client.signalingTicket(peer.id, sid),
        onDisconnect: sid => this.listenDisconnected(generation, peer.id, sid),
      });
      const inbox = await transport.listenRequests((message) => {
        this.run(() => this.request(message, peer, self, client, transport, generation, ceiling));
      }).catch((error: unknown) => {
        if (eligible()) this.rememberedListening.retry(peer.id);
        throw error;
      });
      if (!eligible()) {
        await inbox.close();
        return;
      }
      this.inbox = inbox;
      const explanation = this.identity.rememberedAccess(peer.id)
        ? 'Las solicitudes atendidas te pedirán confirmación. El acceso recordado se verifica en el visor.'
        : 'Cada sesión requiere tu aceptación.';
      this.report('Esperando solicitudes de ' + label + '. El permiso máximo permite ' + describeAttendedPermissions(ceiling) + '. ' + explanation);
    } finally {
      if (this.listenEpoch === attempt) this.listenEpoch = null;
      if (this.generation === generation && this.listeningDeviceId === peer.id && !this.inbox)
        this.listeningDeviceId = null;
    }
  }

  /** Sin permiso guardado no hay nada que preguntar aquí: se le dice al visor para que no agote su plazo. */
  private async refuseRemembered(sessionId: string, self: string, signaling: GatewaySignalingTransport): Promise<void> {
    if (this.refusing) return;
    this.refusing = true;
    try {
      const channel = await signaling.open(sessionId, self);
      try {
        await channel.send(signalingMessage('session.deny', sessionId, self, { reason: 'unattended_disabled' }));
      } finally {
        await channel.close();
      }
    } catch {
      /* Sólo se pierde el aviso: el visor termina por su plazo y este PC sigue sin aceptar la solicitud. */
    } finally {
      this.refusing = false;
    }
  }

  private async request(
    message: SignalingMessage,
    peer: PairedDevice,
    self: string,
    client: RemoteClient,
    signaling: GatewaySignalingTransport,
    generation: number,
    ceiling: Capability[],
  ): Promise<void> {
    const saved = this.identity.rememberedAccess(peer.id);
    const request = attendedRequest(message, peer.id, Date.now(), !!saved);
    const remembered = request?.mode === 'unattended';
    const active = () => {
      const pinned = this.identity.findDevice(peer.id);
      const current = remembered ? this.identity.rememberedAccess(peer.id) : null;
      return (
        this.generation === generation && !this.locked &&
        this.context?.client === client && client.currentHostDeviceId() === self &&
        !this.denied.has(this.denyKey(peer.id)) &&
        pinned?.revokedAt === null &&
        pinned.publicKey === peer.publicKey &&
        (!remembered || (!!saved && !this.retiredGrants.has(saved.grantId) && current?.grantId === saved.grantId &&
          saved.permissions.every(p => current.permissions.includes(p))))
      );
    };
    if (!request && !saved && attendedRequest(message, peer.id, Date.now(), true)?.mode === 'unattended' &&
        this.generation === generation && !this.locked && this.currentPeer(client, self, peer) &&
        !this.denied.has(this.denyKey(peer.id))) {
      await this.refuseRemembered(message.sessionId, self, signaling);
      return;
    }
    if (!request || !active() || this.startingGeneration === generation) return;
    this.startingGeneration = generation;
    try {
      const remoteAllows = !remembered || (!!saved && confirmsRememberedAccess(
        await client.listDevices().catch(() => null), self, this.identity.publicKeyBase64(),
        peer.id, peer.publicKey, saved.permissions, saved.credentialId !== undefined,
      ));
      if (!active()) return;
      if (!this.dispatcher) {
        const input = await createKoffiInputBackend(() => !fileConsentVisible() && this.elevatedControlAllowed?.() === true);
        if (!input.ok) throw new Error(input.reason);
        if (!active()) return;
        this.dispatcher = new InputDispatcher(input.backend, []);
        this.hostElevated = input.hostElevated;
      }
      const dispatcher = this.dispatcher;
      let confirmedLocalControl = false;
      // Alta sólo-clave (sin Hello) del control elevado: la fija el consentimiento cuando Daniel
      // confirma el control físicamente y marca recordar. El verifier emite entonces connect+null.
      let enrollDevice = false;
      // Un recordado con control de administrador habilita la entrada elevada sin
      // aceptación, atado a la sesión viva igual que la confirmación atendida.
      const rememberedElevated = remembered && !!saved?.elevatedControl;
      const indicator = new SessionIndicator(() => this.run(() => host.cutFromIndicator()), (visible) => {
        if (visible) {
          this.activeIndicator = indicator;
          this.elevatedControlAllowed = (confirmedLocalControl || rememberedElevated) ? () =>
            this.activeIndicator === indicator && this.sessionId === request.sessionId &&
            this.slot.activeIdFor(peer.id) === request.sessionId && host.hasLiveControl() : null;
        } else if (this.activeIndicator === indicator) {
          this.activeIndicator = null;
          this.elevatedControlAllowed = null;
        } else return;
        this.onRemoteActiveChange?.(visible);
      }, remembered ? undefined : () => {
        if (this.activeIndicator === indicator && this.sessionId === request.sessionId &&
            this.slot.activeIdFor(peer.id) === request.sessionId) host.withdrawControl();
      });
      const devicePermissions = remembered && saved
        ? ceiling.filter(cap => saved.permissions.some(p => p === cap) &&
            !(cap === 'control' && this.hostElevated && !saved.elevatedControl))
        : ceiling;
      const host: SessionHost = new SessionHost({
        hostDeviceId: self,
        deviceName: peer.name,
        policy: { deviceActive: true, devicePermissions, unattended: remembered && remoteAllows },
        privateKey: this.identity.privateKey(),
        pinnedPublicKey: fromBase64Url(peer.publicKey),
        signaling,
        diagnostic: this.diagnostics?.newAttempt(),
        createFiles: (allowed, send) => nativeFileEndpoint(allowed, send, progress => { this.fileProgress = progress; }),
        captureHost: this.capture,
        getDirectAddress: this.getDirectAddress,
        useFixedPort: this.useFixedPort?.() ?? false,
        dispatcher,
        indicator,
        isDeviceActive: active,
        onAudit: (deviceId, sessionId, event) => this.record({ deviceId, sessionId, ...event }),
        remembered: {
          verifier: (attempt, granted, enrolling) => new RemoteAccessVerifier(() => {
            if (!active() || !this.rememberedDesktopReady() || !this.currentPeer(client, self, peer) ||
                this.slot.activeIdFor(peer.id) !== attempt.sessionId ||
                !this.context || !granted.includes('view') ||
                !granted.every(cap => ceiling.includes(cap) && ['view', 'control', 'audio'].includes(cap)) ||
                (granted.includes('control') && dispatcher.pressedCount() > 0)) return null;
            const current = this.identity.rememberedAccess(peer.id);
            if (enrolling ? (remembered || !!current) : (!remembered || !current)) return null;
            return {
              scope: { sessionId: attempt.sessionId, hostId: self, peerId: peer.id,
                gatewayOrigin: this.context.origin, hostKey: this.identity.publicKeyBase64(), peerKey: peer.publicKey,
                mode: enrolling && !enrollDevice ? 'enroll' : 'connect', requested: [...attempt.requested], ceiling: [...granted] },
              // Un grant sin factor Hello (sólo-clave) reconecta sin aserción.
              factor: current?.credentialId !== undefined && current.spki !== undefined
                ? { credentialId: current.credentialId, spki: current.spki } : null,
            };
          }),
          enroll: async (factor, granted, consume) => {
            await client.setAccess(peer.id, { unattended: true, requireBiometrics: factor !== null });
            try {
              if (!consume()) return false;
              this.identity.rememberAccess(peer.id, factor, granted, confirmedLocalControl);
              this.rememberedAccessChanged(peer.id);
              return true;
            } finally {
              if (this.currentPeer(client, self, peer) && !this.identity.rememberedAccess(peer.id))
                await client.setAccess(peer.id, { unattended: false });
            }
          },
        },
        askUser: async (_, available, signal) => {
          // Las liberaciones pendientes pertenecen al teclado físico, incluso entre sesiones.
          if (available.includes('control')) dispatcher.releaseAll();
          const releasePending = available.includes('control') && dispatcher.pressedCount() > 0;
          const current = () => !signal.aborted && active() && this.currentPeer(client, self, peer) &&
            this.slot.activeIdFor(peer.id) === request.sessionId;
          const confirmControl = (saved = false) => withLocalFileConsent('reject', () => chooseLocalControl({ peerName: peer.name, signal, saved }))
            .catch(() => 'reject' as const);
          if (this.hostElevated && available.includes('control') && !releasePending &&
              !request.rememberable && request.requested.every(cap => cap === 'view' || cap === 'control')) {
            const choice = await confirmControl();
            if (!current() || (choice !== 'view' && choice !== 'control')) return { accepted: false, granted: [] };
            confirmedLocalControl = choice === 'control';
            return { accepted: true, granted: confirmedLocalControl ? ['view', 'control'] : ['view'] };
          }
          const filesRequested = available.some(p => p === 'file_send' || p === 'file_receive');
          const canEnroll = request.rememberable === true && !filesRequested && !this.identity.rememberedAccess(peer.id);
          const choices = sessionChoices(releasePending ? available.filter(cap => cap !== 'control') : available);
          const details = [
            'El visor solicita ' + describeAttendedPermissions(request.requested) + '.',
            'El permiso máximo de este aparato permite ' + describeAttendedPermissions(ceiling) + '.',
          ];
          const controlLimit = describeControlLimit(request.requested, ceiling, releasePending);
          if (controlLimit) details.push(controlLimit);
          const elevatedControlOffer = this.hostElevated && available.includes('control') && !releasePending;
          if (elevatedControlOffer) {
            details.push('Luxy se ejecuta como administrador. Para controlar las aplicaciones del escritorio abierto con los permisos de tu cuenta, confirmarás el control en este PC.');
            if (filesRequested) details.push('El control administrativo sólo está disponible sin autorizar archivos en la misma sesión.');
          }
          details.push(!canEnroll
            ? 'El permiso se aplica sólo a esta sesión.'
            : elevatedControlOffer
              ? 'Si marcas recordar y confirmas el control, cada reconexión entrará con un clic, sin Windows Hello, mientras este PC esté desbloqueado y con Luxy abierto. Un permiso recordado de sólo pantalla o sonido pediría PIN o biometría en el visor.'
              : 'Puedes guardar el permiso que elijas para este aparato. Cada nueva conexión pedirá su PIN o biometría en el visor mientras este PC esté desbloqueado.');
          if (available.includes('audio'))
            details.push('Si autorizas el sonido, el visor puede silenciar temporalmente la salida de este PC.');
          const pick = await showConsentDialog({
            title: 'Solicitud de Luxy Remote',
            message: peer.name + ' solicita acceso a este PC.',
            detail: details.join('\n\n'),
            ...(filesRequested ? { checkboxLabel: 'Permitir archivos en esta sesión', checkboxChecked: false } :
                canEnroll ? { checkboxLabel: 'Recordar este permiso', checkboxChecked: false } : {}),
            buttons: choices.map((c) => c.label),
            defaultId: 0,
            cancelId: 0,
          }, signal);
          const selected = await chooseFilePermissions(
            choices[pick.response]?.granted ?? [], available, filesRequested && pick.checkboxChecked === true, signal,
          );
          const enroll = canEnroll && pick.checkboxChecked === true;
          let granted = selected;
          if (current() && this.hostElevated && selected.includes('control')) {
            if (selected.some(cap => cap === 'file_send' || cap === 'file_receive')) {
              // El control de administrador no se mezcla con archivos en la misma sesión.
              granted = selected.filter(cap => cap !== 'control');
            } else {
              const choice = await confirmControl(enroll);
              if (choice !== 'view' && choice !== 'control') return { accepted: false, granted: [] };
              confirmedLocalControl = choice === 'control';
              // Recordar el control elevado = reconexión sólo-clave, atada a esta confirmación física.
              if (!confirmedLocalControl) granted = ['view'];
              else if (enroll) enrollDevice = true;
            }
          }
          if (!current()) return { accepted: false, granted: [] };
          return { accepted: granted.length > 0, granted, enroll };
        },
      });
      if (!this.slot.adopt(host)) return;
      dispatcher.updateDisplays([]);
      this.sessionId = request.sessionId;
      const result = await host.start(request);
      if (!result.ok && active() && !this.auditProblem) this.report(result.reason);
    } finally {
      if (this.startingGeneration === generation) this.startingGeneration = null;
    }
  }

  /** Punto de entrada en proceso para el ensayo aislado. La aplicación no lo publica por IPC ni red. */
  localAdminOrders(): LocalAdminOrders {
    this.client();
    this.orders ??= new LocalAdminOrders({
      authority: (intent) => this.orderAuthority(intent),
      hostKey: () => this.identity.privateKey(),
      apply: (intent, authority) => this.applyOrder(intent, authority),
    });
    return this.orders;
  }

  private orderAuthority(intent: AdminOrderIntent): AdminOrderAuthority | null {
    const context = this.context;
    const hostId = context?.client.currentHostDeviceId();
    const actor = this.identity.findDevice(intent.adminId),
      target = this.identity.findDevice(intent.targetId);
    if (
      !context ||
      !hostId ||
      !actor ||
      !target ||
      actor.id === target.id ||
      hostId === target.id ||
      hostId === actor.id ||
      actor.revokedAt !== null ||
      this.denied.has(this.denyKey(actor.id)) ||
      !this.currentPeer(context.client, hostId, actor) ||
      !this.currentPeer(context.client, hostId, target)
    )
      return null;
    const activeSessionId = this.slot.activeIdFor(target.id);
    if (
      intent.action === 'cut' &&
      (target.revokedAt !== null ||
        this.denied.has(this.denyKey(target.id)) ||
        activeSessionId !== intent.sessionId)
    )
      return null;
    try {
      const record = this.cutStore.inspect({
        hostId,
        hostKey: this.identity.publicKeyBase64(),
        peerId: actor.id,
        peerKey: actor.publicKey,
        gatewayOrigin: context.origin,
        controllerOrigin: ADMIN_ENROLLMENT_ORIGIN,
      });
      if (!record?.matches) return null;
      return {
        grant: record.grant,
        targetId: target.id,
        targetKey: target.publicKey,
        activeSessionId,
      };
    } catch {
      return null;
    }
  }

  private async applyOrder(
    intent: AdminOrderIntent,
    expected: AdminOrderAuthority,
  ): Promise<AdminOrderResult | null> {
    const client = this.context?.client;
    const peer = this.identity.findDevice(intent.targetId);
    const live = () => {
      const current = this.orderAuthority(intent);
      return (
        !!current &&
        this.context?.client === client &&
        current.targetKey === expected.targetKey &&
        current.targetId === expected.targetId &&
        current.grant.grantId === expected.grant.grantId &&
        current.grant.credentialId === expected.grant.credentialId &&
        current.grant.spki === expected.grant.spki &&
        sameAdminEnrollmentPins(current.grant, expected.grant)
      );
    };
    if (!client || !peer || !live()) return null;
    if (intent.action === 'cut') {
      const cut = this.slot.cutExact(peer.id, intent.sessionId, 'user_ended_local');
      if (!cut) return null;
      return {
        sessionId: intent.sessionId,
        veto: 'applied',
        ...(await cut),
        localRevocation: 'not_applicable',
        gatewayRevocation: 'not_applicable',
      };
    }
    const sessionId = this.slot.activeIdFor(peer.id);
    const cut = async () => {
      const cleanup = sessionId ? this.slot.cutExact(peer.id, sessionId, 'device_revoked') : null;
      if (this.listeningDeviceId === peer.id) {
        this.generation++;
        this.listeningDeviceId = null;
        this.sessionId = null;
        const inbox = this.inbox;
        this.inbox = null;
        if (inbox) void inbox.close().catch(() => {});
      }
      return cleanup ?? Promise.resolve(null);
    };
    const result = await this.revokePinned(client, peer, sessionId, live, cut, () =>
      client.revokeDevice(peer.id, live),
    );
    if (!result) return null;
    const evidence = sessionId
      ? (result.evidence ?? { input: 'unknown' as const, capture: 'unknown' as const })
      : { input: 'not_applicable' as const, capture: 'not_applicable' as const };
    return {
      sessionId,
      veto: 'applied',
      ...evidence,
      localRevocation: result.local ? 'saved' : 'pending',
      gatewayRevocation: result.gateway ? 'confirmed' : 'pending',
    };
  }

  private async revoke(client: RemoteClient, peer: PairedDevice): Promise<void> {
    const self = client.currentHostDeviceId();
    const generation = this.generation;
    if (!this.currentPeer(client, self, peer)) return;
    const answer = await dialog.showMessageBox({
      title: 'Revocar aparato',
      message: '¿Revocar ' + peer.name + '?',
      detail: 'Se cortará el acceso y hará falta volver a emparejar.',
      buttons: ['Cancelar', 'Revocar'],
      defaultId: 0,
      cancelId: 0,
    });
    if (
      answer.response !== 1 ||
      generation !== this.generation ||
      !this.currentPeer(client, self, peer)
    )
      return;
    const affectedSession = this.slot.activeIdFor(peer.id);
    const result = await this.revokePinned(
      client,
      peer,
      affectedSession,
      () => this.currentPeer(client, self, peer),
      async () => {
        if (this.listeningDeviceId === peer.id ||
            (this.listeningDeviceId === null && !this.rememberedListening.expectsAnother(peer.id)))
          await this.stop('device_revoked');
        return null;
      },
    );
    if (!result) return;
    const { local, gateway, cutCompleted } = result;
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

  private async revokePinned(
    client: RemoteClient,
    peer: PairedDevice,
    affectedSession: string | null,
    live: () => boolean,
    cut: () => Promise<SessionCutEvidence | null>,
    send = () => client.revokeDevice(peer.id),
  ) {
    if (!live()) return null;
    this.denied.add(this.denyKey(peer.id));
    this.rememberedListening.forget(peer.id);
    const enrollment = this.cutCredentials.ceremony.current();
    if (enrollment?.peerId === peer.id) this.cutCredentials.ceremony.cancel(enrollment.token);
    const cutOutcome = cut().then(
      (evidence) => ({ completed: true, evidence }),
      () => ({ completed: false, evidence: null }),
    );
    let local = false;
    let gateway = false;
    try {
      this.record({ kind: 'revocation_veto', deviceId: peer.id, sessionId: affectedSession });
    } catch {
      /* La revocación sigue aunque el historial no se pueda escribir. */
    }
    try {
      if (live())
        local =
          this.identity.revokeDevice(peer.id) || !!this.identity.findDevice(peer.id)?.revokedAt;
    } catch {
      /* El veto sigue en memoria y la revocación del gateway se intenta igualmente. */
    }
    try {
      const response = live() ? await send() : null;
      if (response && typeof response === 'object') {
        gateway =
          ('revoked' in response && response.revoked === true) ||
          ('alreadyRevoked' in response && response.alreadyRevoked === true);
      }
    } catch {
      /* El registro del gateway sigue pendiente. El veto local ya está aplicado. */
    }
    try {
      this.record({
        kind: 'revocation',
        deviceId: peer.id,
        sessionId: affectedSession,
        local,
        gateway,
      });
    } catch {
      /* La indisponibilidad del historial ya se mostró localmente. */
    }
    const outcome = await cutOutcome;
    return { local, gateway, cutCompleted: outcome.completed, evidence: outcome.evidence };
  }

  async stop(cause: AuditEndCause = 'user_ended_local'): Promise<void> {
    if (cause === 'user_ended_local' || cause === 'host_shutdown') this.rememberedListening.pause();
    else this.rememberedListening.suspend();
    this.stoppingReception++;
    this.generation++;
    this.elevatedControlAllowed = null;
    this.cutCredentials.ceremony.cancel();
    this.orders?.cancel();
    this.pairing?.cancel();
    this.pairing = null;
    this.sessionId = null;
    this.listeningDeviceId = null;
    this.rememberedInboxPeerId = null;
    const inbox = this.inbox;
    this.inbox = null;
    try {
      const wireCause =
        cause === 'system_lock' || cause === 'system_suspend' || cause === 'config_changed'
          ? 'user_ended_local'
          : cause;
      await this.slot.end(wireCause, cause);
    } finally {
      try { await inbox?.close(); }
      finally {
        this.stoppingReception--;
        if (cause === 'system_lock' || cause === 'system_suspend') this.startRemembered();
      }
    }
  }

  lock(cause: 'system_lock' | 'system_suspend' = 'system_lock'): void {
    this.locked = true;
    this.cutCredentials.ceremony.cancel();
    this.run(() => this.stop(cause));
  }
  unlock(): void {
    this.locked = false;
    this.startRemembered();
  }

  resume(): void {
    if (this.rememberedDesktopReady()) this.unlock();
  }
}

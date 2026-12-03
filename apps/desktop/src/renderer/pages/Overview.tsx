// Inicio y Trabajos.
import { useState, type JSX } from 'react';
import type { AgentHostStatus } from '@luxy/shared';
import type { IpcResult, RemoteViewerOpenResult, RemoteViewerOrigin } from '../../shared/ipc.js';
import { callBridge } from '../bridge-call.js';
import { Empty, Notice, Panel, Readout, Tag } from '../ui/primitives.js';
import { RUN_STATE_LABEL } from '../ui/StatusRail.js';
import { Workbench } from './Workbench.js';
import { Icon } from '../ui/Icon.js';
import { ButterflyPerch } from '../butterfly/ButterflyPerch.js';
import { CliAccountsPanel } from '../ui/CliAccountsPanel.js';
import type { ActivityLine, PendingJob } from '../useAgent.js';

function hora(iso: string): string {
  const date = new Date(iso);
  return Number.isNaN(date.getTime())
    ? '--:--'
    : date.toLocaleTimeString('es-ES', { hour12: false });
}

function desde(iso: string | null): string {
  if (iso === null) return 'nunca';
  const seconds = Math.round((Date.now() - Date.parse(iso)) / 1000);
  if (Number.isNaN(seconds)) return 'nunca';
  if (seconds < 60) return `hace ${seconds} s`;
  if (seconds < 3600) return `hace ${Math.round(seconds / 60)} min`;
  return `hace ${Math.round(seconds / 3600)} h`;
}

const TONO_EVENTO: Record<string, 'ok' | 'fault' | 'busy' | undefined> = {
  'job.completed': 'ok',
  'gateway.connected': 'ok',
  'job.failed': 'fault',
  'agent.error': 'fault',
  'gateway.disconnected': 'fault',
  'job.claimed': 'busy',
  'job.tool.requested': 'busy',
};

type ViewerAttempt = {
  origin: RemoteViewerOrigin;
  result: IpcResult<RemoteViewerOpenResult> | null;
};

export function RemoteViewerPanel({
  hasGateway,
  onOpenSetup,
}: {
  hasGateway: boolean;
  onOpenSetup: () => void;
}): JSX.Element {
  const [attempt, setAttempt] = useState<ViewerAttempt | null>(null);
  const busy = attempt?.result === null;
  const result = attempt?.result;

  async function open(origin: RemoteViewerOrigin): Promise<void> {
    if (!hasGateway || busy) return;
    setAttempt({ origin, result: null });
    const response = await callBridge(() => window.luxy.openRemoteViewer(origin));
    if (response.ok && response.value?.url !== `http://${origin === 'window' ? 'localhost' : origin}:47831`) {
      setAttempt({
        origin,
        result: {
          ok: false,
          error: 'Luxy no pudo confirmar la dirección local del visor.',
          hint: null,
        },
      });
      return;
    }
    setAttempt({ origin, result: response });
  }

  if (!hasGateway) {
    return (
      <Panel title="Escritorio remoto">
        <div className="stack">
          <p>Configura el gateway de Luxy para abrir el visor en este equipo.</p>
          <div className="row">
            <button className="btn" onClick={onOpenSetup}>
              Abrir el asistente
            </button>
          </div>
        </div>
      </Panel>
    );
  }

  return (
    <section className="remote-launch" aria-label="Elegir dónde abrir el visor">
      <div className="remote-launch__main">
        <div className="remote-route" data-launch={busy ? 'opening' : result?.ok ? 'opened' : 'ready'} aria-hidden="true">
          <Icon name="computer" size={32}/><i/><Icon name="computer" size={32}/>
        </div>
        <h2>Visor de Luxy</h2>
        <p>Se abre una ventana de Luxy Remote. El otro PC te pedirá permiso para conectar.</p>
        <button className="btn btn--primary" disabled={busy} onClick={() => void open('window')}>
          {result?.ok === false && attempt?.origin === 'window'
            ? 'Reintentar'
            : 'Controlar otro PC'}
        </button>
      </div>
      <div className="remote-launch__legacy">
        <Icon name="connections" size={24}/>
        <h3>Emparejamiento guardado</h3>
        <details>
          <summary>Ya tenía este PC emparejado en un navegador</summary>
          <p>Abre la dirección que usabas con el mismo perfil. Para pasar a la ventana de Luxy, empareja el PC una vez con una invitación nueva.</p>
          <div className="tool-actions">
          <button className="btn" disabled={busy} onClick={() => void open('localhost')}>
            {result?.ok === false && attempt?.origin === 'localhost'
              ? 'Reintentar con localhost'
              : 'Abrir con localhost'}
          </button>
          <button className="btn" disabled={busy} onClick={() => void open('127.0.0.1')}>
            {result?.ok === false && attempt?.origin === '127.0.0.1'
              ? 'Reintentar con 127.0.0.1'
              : 'Abrir con 127.0.0.1'}
          </button></div>
        </details>
      </div>
      <div className="remote-launch__result">
        {busy && <p role="status">Abriendo el visor…</p>}
        {result?.ok === false && (
          <Notice tone="fault">
            {result.error}
            {result.hint && ` ${result.hint}`}
          </Notice>
        )}
        {result?.ok && (
          <p role="status">
            {attempt?.origin === 'window'
              ? 'Visor abierto en Luxy Remote.'
              : <>Visor abierto en el navegador. Usa <code>{result.value.url}</code> con el perfil que emparejaste.</>}
          </p>
        )}
      </div>
    </section>
  );
}

export function HomePage({
  status,
  activity,
  busy,
  error,
  onStart,
  onStop,
  onRestart,
  onOpenHistory,
  onNewConversation,
  onNewJob,
  onOpenJobs,
  onOpenProjects,
  onOpenLogs,
  configured,
  gatewayUrl,
  onOpenSetup,
  pending,
  onApprove,
  agentHint,
}: {
  status: AgentHostStatus;
  activity: ActivityLine[];
  pending: PendingJob[];
  onApprove: (
    job: PendingJob,
    action: 'commit' | 'discard' | 'push',
    confirmedTwice?: boolean,
  ) => void;
  busy: boolean;
  error: string | null;
  onStart: () => void;
  onStop: () => void;
  onRestart: () => void;
  onOpenHistory: (id?: string, turnId?: string) => void;
  onNewConversation: () => void;
  onNewJob: () => void;
  onOpenJobs: (id?: string) => void;
  onOpenProjects: () => void;
  onOpenLogs: () => void;
  configured: boolean;
  gatewayUrl: string | null;
  onOpenSetup: () => void;
  /** pista accionable cuando el agente no arranca */
  agentHint: string | null;
}): JSX.Element {
  const agent = status.agent;
  const [equipmentOpen, setEquipmentOpen] = useState(false);
  const running = status.runState === 'running';
  const connected = agent?.gatewayConnected ?? false;

  return (
    <>
      {error !== null && <Notice tone="fault">{error}</Notice>}
      {status.lastError !== null && <Notice tone="fault">{status.lastError}</Notice>}
      {agentHint !== null && <Notice tone="warn">{agentHint}</Notice>}
      {!configured && (
        <Notice tone="warn">
          Registra este equipo desde Ajustes para completar la configuración.
        </Notice>
      )}

      <Workbench key={`mesa:${gatewayUrl ?? ''}`} configured={configured && Boolean(gatewayUrl)} agent={agent} pending={pending}
        onHistory={onOpenHistory} onNewConversation={onNewConversation} onNewJob={onNewJob} onJobs={onOpenJobs} onProjects={onOpenProjects}/>
      {pending.length > 0 && <div className="desk-approvals" id="desk-approvals" tabIndex={-1} aria-label="Cambios pendientes">
        <PendingApprovals pending={pending} busy={busy} onApprove={onApprove} />
      </div>}

      <details className="orbit-equipment" onToggle={(event) => setEquipmentOpen(event.currentTarget.open)}>
        <summary><Icon name="computer" size={17}/><span>Equipo y conexiones</span><small>{agent?.machineName ?? 'Equipo local'}</small></summary>
        {equipmentOpen && <div className="orbit-equipment__body">
      <button type="button" className="btn btn--quiet" onClick={onOpenLogs}><Icon name="logs" size={15}/>Consultar registros</button>
      <Panel
        title="Estado del equipo"
        actions={
          <>
            <button className="btn btn--primary" onClick={onStart} disabled={busy || running}>
              Iniciar
            </button>
            <button className="btn" onClick={onStop} disabled={busy || !running}>
              Detener
            </button>
            <button className="btn" onClick={onRestart} disabled={busy || !running}>
              Reiniciar
            </button>
          </>
        }
      >
        <Readout
          items={[
            {
              label: 'Agente',
              value: RUN_STATE_LABEL[status.runState] ?? status.runState,
              tone: running ? 'ok' : 'idle',
            },
            {
              label: 'Gateway',
              value: connected ? 'Conectado' : 'Sin conexión',
              tone: connected ? 'ok' : 'fault',
            },
            { label: 'Último latido', value: desde(agent?.lastHeartbeatAt ?? null), tone: 'idle' },
            {
              label: 'Telegram',
              value: connected ? 'Alcanzable' : 'No alcanzable',
              tone: connected ? 'ok' : 'idle',
            },
            {
              label: 'Proveedores',
              value:
                agent === null ? 'Sin datos' : agent.providers.length === 0
                  ? 'ninguno'
                  : agent.providers.join(', '),
              tone: (agent?.providers.length ?? 0) > 0 ? 'ok' : 'idle',
            },
            {
              label: 'Eventos en cola',
              value: agent ? String(agent.pendingEvents) : 'Sin datos',
              tone: (agent?.pendingEvents ?? 0) > 0 ? 'busy' : 'idle',
            },
          ]}
        />
      </Panel>

      <div className="home-activity">
        <Panel title="Trabajo activo">
          {agent?.activeJob == null ? (
            <Empty title="Nada en curso">
              Puedes crear una tarea desde Trabajos.
            </Empty>
          ) : (
            <Readout
              items={[
                { label: 'Identificador', value: agent.activeJob.shortId, tone: 'busy' },
                { label: 'Proveedor', value: agent.activeJob.provider },
                { label: 'Proyecto', value: agent.activeJob.projectAlias },
                { label: 'Desde', value: desde(agent.activeJob.startedAt) },
              ]}
            />
          )}
        </Panel>

        <Panel title="Actividad reciente" flush>
          {activity.length === 0 ? (
            <Empty title="Sin actividad">
              Aquí aparecerán los eventos del agente cuando reciba un trabajo.
            </Empty>
          ) : (
            <ul className="stream">
              {activity
                .slice()
                .reverse()
                .map((line) => (
                  <li key={line.id} data-tone={TONO_EVENTO[line.type]}>
                    <time>{hora(line.at)}</time>
                    <span>{line.text}</span>
                  </li>
                ))}
            </ul>
          )}
        </Panel>
      </div>
      <RemoteViewerPanel
        key={gatewayUrl}
        hasGateway={Boolean(gatewayUrl)}
        onOpenSetup={onOpenSetup}
      />
      <CliAccountsPanel />
        </div>}
      </details>
    </>
  );
}

/**
 * cambios pendientes de decidir.
 *
 * el push pide confirmacion DOS veces, igual que en Telegram. Y el agente la
 * vuelve a exigir: pulsar aqui no garantiza que se haga.
 */
export function PendingApprovals({
  pending,
  busy,
  onApprove,
}: {
  pending: PendingJob[];
  busy: boolean;
  onApprove: (
    job: PendingJob,
    action: 'commit' | 'discard' | 'push',
    confirmedTwice?: boolean,
  ) => void;
}): JSX.Element | null {
  const [confirmingDiscard, setConfirmingDiscard] = useState<string | null>(null);
  const [confirmingPush, setConfirmingPush] = useState<string | null>(null);

  if (pending.length === 0) return null;

  return (
    <Panel title={`Cambios pendientes de decidir (${pending.length})`} flush>
      <ul className="list">
        {pending.map((job) => (
          <li key={job.jobId} id={'desk-approval-' + job.jobId} tabIndex={-1}>
            {!job.committed && <ButterflyPerch place="approval" job={job.jobId}/>}
            <div className="list__main">
              <div className="list__name">
                {job.shortId} · {job.projectAlias}
              </div>
              <div className="list__meta">
                {job.filesChanged} archivos
                {job.testsFailed > 0
                  ? ` · ${job.testsFailed} pruebas fallidas`
                  : ' · pruebas en verde'}
              </div>
              <div className="list__meta mono scroller">{job.branch}</div>
              {job.lastAction !== null && (
                <div className="list__meta" data-tone={job.lastAction.ok ? 'ok' : 'fault'}>
                  <Tag tone={job.lastAction.ok ? 'ok' : 'fault'}>{job.lastAction.action}</Tag>{' '}
                  {job.lastAction.message}
                </div>
              )}
            </div>

            {confirmingDiscard === job.jobId ? (
              <>
                <span>Podrás recuperar los archivos en Privado → Papelera durante siete días.</span>
                <button className="btn btn--danger" disabled={busy} onClick={() => {
                  setConfirmingDiscard(null);
                  onApprove(job, 'discard', true);
                }}>Mover a la papelera</button>
                <button className="btn" onClick={() => setConfirmingDiscard(null)}>Cancelar</button>
              </>
            ) : confirmingPush === job.jobId ? (
              <>
                <Tag tone="fault">¿seguro?</Tag>
                <button
                  className="btn btn--danger"
                  disabled={busy}
                  onClick={() => {
                    // segunda confirmacion: es la que el agente exige de verdad
                    onApprove(job, 'push', true);
                    setConfirmingPush(null);
                  }}
                >
                  Sí, publicar
                </button>
                <button className="btn btn--quiet" onClick={() => setConfirmingPush(null)}>
                  Cancelar
                </button>
              </>
            ) : (
              <>
                <button
                  className="btn btn--primary"
                  disabled={busy || job.committed}
                  onClick={() => onApprove(job, 'commit')}
                >
                  {job.committed ? 'Confirmado' : 'Confirmar'}
                </button>
                <button
                  className="btn btn--danger btn--quiet"
                  disabled={busy}
                  onClick={() => setConfirmingDiscard(job.jobId)}
                >
                  Mover a la papelera
                </button>
                <button
                  className="btn"
                  disabled={busy}
                  onClick={() => setConfirmingPush(job.jobId)}
                >
                  Publicar
                </button>
              </>
            )}
          </li>
        ))}
      </ul>
    </Panel>
  );
}

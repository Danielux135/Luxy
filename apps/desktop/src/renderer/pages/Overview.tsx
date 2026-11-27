// Inicio y Trabajos.
import { useState, type JSX } from 'react';
import type { AgentHostStatus } from '@luxy/shared';
import type { IpcResult, RemoteViewerOpenResult, RemoteViewerOrigin } from '../../shared/ipc.js';
import { callBridge } from '../bridge-call.js';
import { Empty, Notice, Panel, Readout, Tag } from '../ui/primitives.js';
import { RUN_STATE_LABEL } from '../ui/StatusRail.js';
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
    <Panel
      title="Escritorio remoto"
      actions={
        <button className="btn btn--primary" disabled={busy} onClick={() => void open('window')}>
          {result?.ok === false && attempt?.origin === 'window'
            ? 'Reintentar'
            : 'Controlar otro PC'}
        </button>
      }
    >
      <div className="stack">
        <p>Se abre una ventana de Luxy Remote. El otro PC te pedirá permiso para conectar.</p>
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
        <details>
          <summary>Ya tenía este PC emparejado en un navegador</summary>
          <p>Para usar la ventana de Luxy, empareja el PC una vez con una invitación nueva.
            Para continuar con el emparejamiento anterior, abre la dirección que usabas en ese navegador.</p>
          <button className="btn" disabled={busy} onClick={() => void open('localhost')}>
            {result?.ok === false && attempt?.origin === 'localhost'
              ? 'Reintentar con localhost'
              : 'Abrir con localhost'}
          </button>
          <button className="btn" disabled={busy} onClick={() => void open('127.0.0.1')}>
            {result?.ok === false && attempt?.origin === '127.0.0.1'
              ? 'Reintentar con 127.0.0.1'
              : 'Abrir con 127.0.0.1'}
          </button>
        </details>
      </div>
    </Panel>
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
  configured: boolean;
  gatewayUrl: string | null;
  onOpenSetup: () => void;
  /** pista accionable cuando el agente no arranca */
  agentHint: string | null;
}): JSX.Element {
  const agent = status.agent;
  const running = status.runState === 'running';
  const connected = agent?.gatewayConnected ?? false;

  return (
    <>
      <div className="page__head">
        <h1 className="page__title">Inicio</h1>
      </div>
      <p className="page__lede">Estado de la maquina y de lo que esta haciendo ahora mismo.</p>

      {error !== null && <Notice tone="fault">{error}</Notice>}
      {status.lastError !== null && <Notice tone="fault">{status.lastError}</Notice>}
      {agentHint !== null && <Notice tone="warn">{agentHint}</Notice>}
      {!configured && (
        <Notice tone="warn">
          Esta maquina todavia no esta registrada. Ve a Ajustes para completar la configuracion.
        </Notice>
      )}

      <RemoteViewerPanel
        key={gatewayUrl}
        hasGateway={Boolean(gatewayUrl)}
        onOpenSetup={onOpenSetup}
      />

      <Panel
        title="Maquina"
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
              value: connected ? 'Conectado' : 'Sin conexion',
              tone: connected ? 'ok' : 'fault',
            },
            { label: 'Ultimo latido', value: desde(agent?.lastHeartbeatAt ?? null), tone: 'idle' },
            {
              label: 'Telegram',
              value: connected ? 'Alcanzable' : 'No alcanzable',
              tone: connected ? 'ok' : 'idle',
            },
            {
              label: 'Proveedores',
              value:
                agent === null || agent.providers.length === 0
                  ? 'ninguno'
                  : agent.providers.join(', '),
              tone: (agent?.providers.length ?? 0) > 0 ? 'ok' : 'idle',
            },
            {
              label: 'Eventos en cola',
              value: String(agent?.pendingEvents ?? 0),
              tone: (agent?.pendingEvents ?? 0) > 0 ? 'busy' : 'idle',
            },
          ]}
        />
      </Panel>

      <CliAccountsPanel />

      <PendingApprovals pending={pending} busy={busy} onApprove={onApprove} />

      <Panel title="Trabajo activo">
        {agent?.activeJob == null ? (
          <Empty title="Nada en curso">
            Crea una tarea en la seccion Trabajos. Telegram sigue disponible como canal secundario.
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
            Aqui apareceran las fases, herramientas y resultados en cuanto el agente reciba trabajo.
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
  const [confirmingPush, setConfirmingPush] = useState<string | null>(null);

  if (pending.length === 0) return null;

  return (
    <Panel title={`Cambios pendientes de decidir (${pending.length})`} flush>
      <ul className="list">
        {pending.map((job) => (
          <li key={job.jobId}>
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

            {confirmingPush === job.jobId ? (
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
                  onClick={() => onApprove(job, 'discard')}
                >
                  Descartar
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

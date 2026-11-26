// shell de Luxy Desktop: barra de estado permanente, navegacion y panel.
import { useState, type JSX } from 'react';
import { StatusRail } from './ui/StatusRail.js';
import { ErrorBoundary } from './ui/ErrorBoundary.js';
import { useAgent } from './useAgent.js';
import { useConfig } from './useConfig.js';
import { HomePage } from './pages/Overview.js';
import { ConversationsPage } from './pages/Conversations.js';
import { StudioPage } from './pages/Studio.js';
import { ConnectionsPage, ModelsPage, ProjectsPage } from './pages/Config.js';
import { LogsPage, SettingsPage } from './pages/System.js';
import { SetupPage } from './pages/Setup.js';
import { LaboratoryPage } from './pages/Laboratory.js';
import { VaultPage } from './pages/Vault.js';
import { useDetectedCatalog } from './useCatalog.js';
import { useVault } from './useVault.js';
import { projectDisplayLabel } from './project-context.js';

const SECCIONES = [
  { id: 'inicio', label: 'Inicio', short: 'IN' },
  { id: 'conversaciones', label: 'Conversaciones', short: 'CV' },
  { id: 'trabajos', label: 'Trabajos', short: 'TR' },
  { id: 'proyectos', label: 'Proyectos', short: 'PR' },
  { id: 'conexiones', label: 'Conexiones', short: 'CX' },
  { id: 'modelos', label: 'Modelos', short: 'MD' },
  { id: 'laboratorio', label: 'Laboratorio', short: 'LB' },
  { id: 'privado', label: 'Privado', short: 'PV' },
  { id: 'registros', label: 'Registros', short: 'RG' },
  { id: 'ajustes', label: 'Ajustes', short: 'AJ' },
] as const;

type SeccionId = (typeof SECCIONES)[number]['id'];

export function App(): JSX.Element {
  const { status, activity, pending, approve, busy, error, hint, start, stop, restart } =
    useAgent();
  const { summary, loading, save, setSecret, deleteSecret, reload } = useConfig();
  // el catalogo se lee de la conexion, asi que va DESPUES de la configuracion
  const catalogo = useDetectedCatalog(summary);
  const vault = useVault();
  const [seccion, setSeccion] = useState<SeccionId>('inicio');
  const [projectScope, setProjectScope] = useState<string | null>(null);
  // el onboarding se abre solo la primera vez, y a mano desde Ajustes
  const [setupAbierto, setSetupAbierto] = useState(false);

  const mostrarSetup = setupAbierto || (!loading && !summary.configured);

  if (mostrarSetup) {
    return (
      <SetupPage
        summary={summary}
        onSave={save}
        onSetSecret={setSecret}
        onFinish={() => {
          setSetupAbierto(false);
          void reload();
          setProjectScope(null);
          setSeccion('inicio');
        }}
        onCancel={() => setSetupAbierto(false)}
      />
    );
  }

  const trabajosActivos = status.agent?.activeJob == null ? 0 : 1;
  const seccionLabel = SECCIONES.find((entrada) => entrada.id === seccion)?.label ?? seccion;
  const projectLabel =
    projectScope === null
      ? ''
      : projectDisplayLabel(projectScope, summary.config?.projects[projectScope]);

  const navigateGlobal = (next: SeccionId): void => {
    setProjectScope(null);
    setSeccion(next);
  };

  const openProject = (alias: string, destination: 'conversaciones' | 'trabajos'): void => {
    setProjectScope(alias);
    setSeccion(destination);
  };

  return (
    <div className="app">
      <StatusRail status={status} configuredMachine={summary.config?.machineName ?? null} />

      <nav className="nav" aria-label="Secciones">
        {SECCIONES.map((entrada) => (
          <button
            key={entrada.id}
            className="nav__item"
            data-short={entrada.short}
            aria-current={seccion === entrada.id ? 'page' : undefined}
            onClick={() => navigateGlobal(entrada.id)}
          >
            {entrada.label}
            {entrada.id === 'trabajos' && trabajosActivos > 0 && (
              <span className="nav__count">{trabajosActivos}</span>
            )}
            {/* candado abierto o cerrado. Nunca un recuento: eso ya diria algo */}
            {entrada.id === 'privado' && vault.status.configured && (
              <span className="nav__count">{vault.status.unlocked ? '○' : '●'}</span>
            )}
          </button>
        ))}
        <div className="nav__foot">
          {summary.secrets.encryptionAvailable ? 'Secretos cifrados' : 'Sin cifrado'}
        </div>
      </nav>

      <main className="main">
        {/*
          una seccion rota se lleva por delante la seccion, no la ventana: la
          navegacion y la barra de estado quedan fuera de la barrera y siguen
          vivas, asi que se puede uno ir a otra parte. El `key` la reinicia al
          cambiar de seccion, para que un fallo en Modelos no deje un panel de
          error pegado en Inicio
        */}
        <ErrorBoundary
          key={seccion}
          what={`No se pudo pintar ${seccionLabel}`}
          onReset={() => navigateGlobal('inicio')}
        >
          {seccion === 'inicio' && (
            <HomePage
              status={status}
              activity={activity}
              busy={busy}
              error={error}
              onStart={() => void start()}
              onStop={() => void stop()}
              onRestart={() => void restart()}
              configured={summary.configured}
              gatewayUrl={summary.config?.gatewayUrl ?? null}
              onOpenSetup={() => setSetupAbierto(true)}
              pending={pending}
              onApprove={(job, action, confirmedTwice) => void approve(job, action, confirmedTwice)}
              agentHint={hint}
            />
          )}
          {seccion === 'conversaciones' && (
            <ConversationsPage
              key={projectScope ?? 'global'}
              summary={summary}
              projectScope={projectScope}
              projectLabel={projectLabel}
              onClearProjectScope={() => setProjectScope(null)}
            />
          )}
          {seccion === 'trabajos' && (
            <StudioPage
              key={projectScope ?? 'global'}
              projectScope={projectScope}
              projectLabel={projectLabel}
              onClearProjectScope={() => setProjectScope(null)}
              localMachineId={summary.config?.machineId ?? null}
            />
          )}
          {seccion === 'proyectos' && (
            <ProjectsPage summary={summary} onSave={save} onOpenProject={openProject} />
          )}
          {seccion === 'conexiones' && (
            <ConnectionsPage
              summary={summary}
              onSave={save}
              onSetSecret={setSecret}
              onDeleteSecret={deleteSecret}
            />
          )}
          {seccion === 'modelos' && <ModelsPage summary={summary} />}
          {seccion === 'laboratorio' && <LaboratoryPage summary={summary} />}
          {seccion === 'privado' && (
            <VaultPage
              vault={vault}
              summary={summary}
              providers={status.agent?.providers ?? []}
              models={catalogo.models}
            />
          )}
          {seccion === 'registros' && <LogsPage />}
          {seccion === 'ajustes' && (
            <SettingsPage
              summary={summary}
              onSave={save}
              onDeleteSecret={deleteSecret}
              onOpenSetup={() => setSetupAbierto(true)}
            />
          )}
        </ErrorBoundary>
      </main>
    </div>
  );
}

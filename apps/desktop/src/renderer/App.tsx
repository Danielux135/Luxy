// shell de Luxy Desktop: barra de estado permanente, navegacion y panel.
import { useEffect, useMemo, useReducer, useRef, useState, type JSX } from 'react';
import { DesktopNavigation } from './ui/DesktopNavigation.js';
import { desktopSections, initialNavigation, islandSettingsLocation, updateNavigation, type DesktopLocation, type DesktopSection } from './desktop-navigation.js';
import { IslandSettings } from './ui/IslandSettings.js';
import { StudioDialog } from './ui/StudioDialog.js';
import { addDeskClip, composeClips, moveDeskClip, type ClipSource, type DeskClip } from './clips.js';
import { ClipDesk } from './ui/ClipDesk.js';
import { queueNewChatDraft } from './pages/chat-draft-key.js';
import type { PromptPart } from '@luxy/shared';
import { StatusRail } from './ui/StatusRail.js';
import { ErrorBoundary } from './ui/ErrorBoundary.js';
import { useAgent } from './useAgent.js';
import { useConfig } from './useConfig.js';
import { HomePage, RemoteViewerPanel } from './pages/Overview.js';
import { ConversationsPage } from './pages/Conversations.js';
import { StudioDraftReviews } from './studio-draft-review.js';
import { StudioPage } from './pages/Studio.js';
import { ConnectionsPage, ModelsPage, ProjectsPage } from './pages/Config.js';
import { SettingsPage } from './pages/System.js';
import { LogsPage } from './pages/LogJournal.js';
import { SetupPage } from './pages/Setup.js';
import { LaboratoryPage } from './pages/Laboratory.js';
import { VaultPage } from './pages/Vault.js';
import { useVerifiedTrashOwner } from './pages/vault/StudioTrashPanel.js';
import { ModelCatalogContext } from './provider-catalog.js';
import { Notice } from './ui/primitives.js';
import { useDetectedCatalog } from './useCatalog.js';
import { useVault } from './useVault.js';
import { projectDisplayLabel } from './project-context.js';
import { observeIslandJobs } from './island-activity.js';
import { parseConversationMetadata } from './conversation.js';

import { Butterfly } from './butterfly/Butterfly.js';
import { ButterflyTitle } from './butterfly/ButterflyPerch.js';
import { ButterflyActivity } from './butterfly/activity.js';

export function App(): JSX.Element {
  const { summary, loading, save, setSecret, deleteSecret, reload } = useConfig();
  const origin = JSON.stringify([summary.config?.gatewayUrl, summary.config?.machineId]);
  const machine = summary.config?.machineId ?? null;
  const butterfly = useMemo(() => new ButterflyActivity(machine), [machine, origin]);
  const { status, activity, pending, approve, busy, error, hint, start, stop, restart } =
    useAgent(butterfly);
  // el catalogo se lee de la conexion, asi que va DESPUES de la configuracion
  const catalogo = useDetectedCatalog(summary);
  const vault = useVault(butterfly);
  const [navigation, dispatch] = useReducer(updateNavigation, initialNavigation);
  const { section: seccion, projectScope, recordId } = navigation.current;
  const activeOrigin = useRef<string | null>(null);
  const direction = useRef<'forward' | 'back'>('forward');
  const trashAccess = useVerifiedTrashOwner(vault, origin);
  const draftCache = useMemo(() => new Map<string,string>(), [origin]);
  const sourceReviews = useMemo(() => new StudioDraftReviews(draftCache), [draftCache]);
  const [desk, setDesk] = useState<{ origin: string; items: DeskClip[]; notice: string }>({ origin, items: [], notice: '' });
  const [deskOpen, setDeskOpen] = useState(false);
  const [entryEpoch, returnToEntry] = useReducer((n: number) => n + 1, 0);
  useEffect(() => {
    // la primera lectura identifica esta sesión. El usuario ya puede navegar mientras llega.
    if (loading || activeOrigin.current === origin) return;
    if (activeOrigin.current !== null) dispatch('reset');
    activeOrigin.current = origin;
    setDesk({ origin, items: [], notice: '' });
    setDeskOpen(false);
  }, [loading, origin]);
  useEffect(() => {
    if (!desk.notice) return;
    const timer = window.setTimeout(() => setDesk((value) => ({ ...value, notice: '' })), 4500);
    return () => window.clearTimeout(timer);
  }, [desk.notice, desk.items]);
  const mainPanel = useRef<HTMLElement>(null);
  // el onboarding se abre solo la primera vez, y a mano desde Ajustes
  const [setupAbierto, setSetupAbierto] = useState(false);
  const closeIslandPreferences = useRef<HTMLButtonElement>(null);
  const islandPreferencesOpen = navigation.current.section === 'ajustes' && navigation.current.intent === 'island';
  useEffect(() => window.luxy.onIslandSettingsOpen?.(() => {
    setDeskOpen(false);
    returnToEntry();
    dispatch(islandSettingsLocation);
    requestAnimationFrame(() => {
      mainPanel.current?.focus({ preventScroll: true });
      mainPanel.current?.scrollTo(0, 0);
    });
  }), []);

  const mostrarSetup = setupAbierto || (!loading && !summary.configured);
  const islandPaused = vault.status.unlocked || seccion === 'privado' || mostrarSetup;
  useEffect(() => {
    const bridge = window.luxy;
    if (!bridge.setIslandActivity) return;
    // también admite el preload antiguo mientras se actualiza una instalación abierta.
    const report = (): void => console.warn('La isla no pudo actualizar su indicador de actividad.');
    const jobs = observeIslandJobs(async (id) => {
      try {
        const result = await bridge.getStudioJob(id);
        return result.ok ? parseConversationMetadata(result.value.job)?.conversationId ?? null : null;
      } catch { report(); return null; }
    }, (activity) => { void bridge.setIslandActivity(activity).catch(report); });
    void bridge.setIslandActivity('idle').catch(report);
    const stop = islandPaused ? undefined : bridge.onAgentEvent(jobs.event);
    const unlink = bridge.onIslandActivityOpen((activity, id) => dispatch(jobs.location(activity, id)));
    return () => { jobs.dispose(); stop?.(); unlink(); };
  }, [origin, islandPaused]);

  if (mostrarSetup) {
    return (
      <Butterfly activity={butterfly} route="setup"><SetupPage
        summary={summary}
        onSave={save}
        onSetSecret={setSecret}
        onFinish={() => {
          setSetupAbierto(false);
          void reload();
          dispatch('reset');
        }}
        onCancel={() => setSetupAbierto(false)}
      />
        {islandPreferencesOpen && <StudioDialog className="studio-dialog" labelledBy="island-setup-settings"
          initialFocus={closeIslandPreferences} onCancel={() => dispatch('back')}>
          <h2 id="island-setup-settings">Ajustes</h2>
          <IslandSettings />
          <button type="button" className="btn" ref={closeIslandPreferences} onClick={() => dispatch('back')}>Volver a la configuración inicial</button>
        </StudioDialog>}
      </Butterfly>
    );
  }

  const seccionLabel = desktopSections.find((entrada) => entrada.id === seccion)?.label ?? seccion;
  const projectLabel =
    projectScope === null
      ? ''
      : projectDisplayLabel(projectScope, summary.config?.projects[projectScope]);

  const focusPage = (): void => {
    // se espera al nuevo panel y al cierre del diálogo nativo antes de trasladar el foco
    requestAnimationFrame(() => {
      mainPanel.current?.focus({ preventScroll: true });
      mainPanel.current?.scrollTo(0, 0);
    });
  };
  const navigate = (target: DesktopLocation): void => {
    direction.current = 'forward';
    if (navigation.current.section === target.section && (target.intent || target.turnId)) returnToEntry();
    dispatch(target);
    if (!target.intent && !target.turnId) focusPage();
  };
  const travel = (offset: number): void => {
    direction.current = offset < 0 ? 'back' : 'forward';
    dispatch({ offset });
    focusPage();
  };
  const navigateGlobal = (section: DesktopSection, id?: string): void => navigate({ section, projectScope: null, recordId: id ?? null });
  const openProject = (alias: string, section: 'conversaciones' | 'trabajos'): void => {
    navigate({ section, projectScope: alias, recordId: null });
  };
  const clip = (source: ClipSource): void => {
    const id = crypto.randomUUID();
    setDesk((value) => {
      const result = addDeskClip(value.origin === origin ? value.items : [], source, id);
      return { origin, items: result.clips, notice: result.message };
    });
  };
  const items = desk.origin === origin ? desk.items : [];
  const openDesk = (): void => { setDeskOpen(true); setDesk((value) => ({ ...value, notice: '' })); };

  return (
    <Butterfly activity={butterfly} route={seccion} location={navigation.current}><div className="app flow-window">
      <DesktopNavigation key={JSON.stringify([origin, entryEpoch])} current={seccion} navigate={navigate} projects={summary.config?.projects ?? {}}
        connected={Boolean(summary.config?.gatewayUrl)} previous={navigation.previous.at(-1)?.section} next={navigation.next.at(-1)?.section}
        history={navigation} travel={travel} back={() => travel(-1)} forward={() => travel(1)}
        clipCount={items.length} openClips={openDesk} clipNotice={desk.origin===origin ? desk.notice : ''}/>
      <StatusRail status={status} configuredMachine={summary.config?.machineName ?? null}
        encrypted={summary.secrets.encryptionAvailable} unlocked={vault.status.unlocked}/>
      {deskOpen && <ClipDesk clips={items} close={() => setDeskOpen(false)}
        move={(id,step) => setDesk((value) => ({ ...value, items: moveDeskClip(value.items,id,step) }))}
        remove={(id) => setDesk((value) => ({ ...value, items: value.items.filter((item) => item.id!==id) }))}
        openSource={(item) => {setDeskOpen(false);navigate({section:'conversaciones', recordId:item.conversationId, turnId:item.turnId, projectScope:null});}}
        draft={(verified) => {
          const parts: PromptPart[] = [];
          if (!queueNewChatDraft(draftCache,null,composeClips(verified, parts), parts)) return false;
          setDeskOpen(false); navigate({ section:'conversaciones', recordId:null, projectScope:null, intent:'compose' });
          return true;
        }}/>}
      <ModelCatalogContext.Provider value={{ summary, catalog: catalogo, agent: status.agent }}>
      <main id="workspace" key={seccion} data-place={seccion} data-direction={direction.current} className="main" ref={mainPanel} tabIndex={-1} aria-label={seccionLabel}>
        {catalogo.error && ['conversaciones', 'trabajos', 'laboratorio', 'privado'].includes(seccion) && (
          <Notice tone="fault">{catalogo.error}</Notice>
        )}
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
              onOpenHistory={(id, turnId) => navigate({ section:'conversaciones', projectScope:null, recordId:id ?? null, ...(turnId ? {turnId} : {}) })}
              onNewConversation={() => navigate({ section:'conversaciones', projectScope:null, recordId:null, intent:'compose' })}
              onNewJob={() => navigate({ section:'trabajos', projectScope:null, recordId:null, intent:'compose' })}
              onOpenJobs={(id) => navigateGlobal('trabajos', id)}
              onOpenProjects={() => navigateGlobal('proyectos')}
              onOpenLogs={() => navigateGlobal('registros')}
              configured={summary.configured}
              gatewayUrl={summary.config?.gatewayUrl ?? null}
              onOpenSetup={() => setSetupAbierto(true)}
              pending={pending}
              onApprove={(job, action, confirmedTwice) => void approve(job, action, confirmedTwice)}
              agentHint={hint}
            />
          )}
          {seccion === 'remoto' && (
            <>
              <div className="page__head"><ButterflyTitle>Escritorio remoto</ButterflyTitle></div>
              <RemoteViewerPanel hasGateway={Boolean(summary.config?.gatewayUrl)} onOpenSetup={() => setSetupAbierto(true)} />
            </>
          )}
          {seccion === 'conversaciones' && (
            <ConversationsPage
              key={JSON.stringify([origin,projectScope,recordId,navigation.current.intent,navigation.current.turnId,entryEpoch])}
              summary={summary}
              initialConversationId={recordId}
              initialArchived={navigation.current.intent === 'archive'}
              initialTurnId={navigation.current.turnId ?? null} initialNew={navigation.current.intent==='compose'} draftCache={draftCache} sourceReviews={sourceReviews}
              onClip={clip} onTrashed={(id) => setDesk((value) => ({...value,notice:'',items:value.items.filter((item) => item.conversationId!==id)}))}
              trashAccess={trashAccess}
              onOpenPrivate={() => navigate({ section: 'privado', projectScope: null, recordId: null, intent: 'trash' })}
              projectScope={projectScope}
              projectLabel={projectLabel}
              onClearProjectScope={() => navigateGlobal(seccion)}
            />
          )}
          {seccion === 'trabajos' && (
            <StudioPage
              key={JSON.stringify([projectScope,recordId,navigation.current.intent,entryEpoch])} initialCompose={navigation.current.intent==='compose'}
              projectScope={projectScope}
              projectLabel={projectLabel}
              onClearProjectScope={() => navigateGlobal(seccion)}
              initialJobId={recordId}
              localMachineId={summary.config?.machineId ?? null}
            />
          )}
          {seccion === 'proyectos' && (
            <ProjectsPage summary={summary} onSave={save} onOpenProject={openProject} />
          )}
          {seccion === 'conexiones' && (
            <ConnectionsPage
              summary={summary}
              onOpenCatalog={(origin) => navigateGlobal('modelos', origin)}
              onSave={save}
              onSetSecret={setSecret}
              onDeleteSecret={deleteSecret}
            />
          )}
          {seccion === 'modelos' && <ModelsPage key={recordId} summary={summary} initialOriginKey={recordId} />}
          {seccion === 'laboratorio' && <LaboratoryPage summary={summary} />}
          {seccion === 'privado' && (
            <>
              <div className="page__head home-heading"><ButterflyTitle>Privado</ButterflyTitle></div>
              <VaultPage
                key={JSON.stringify([navigation.current.intent, entryEpoch])}
                initialTrash={navigation.current.intent === 'trash'}
                vault={vault}
                trashAccess={trashAccess}
                summary={summary}
                providers={status.agent?.providers ?? []}
              />
            </>
          )}
          {seccion === 'registros' && <LogsPage />}
          {seccion === 'ajustes' && (
            <SettingsPage
              key={JSON.stringify([navigation.current.intent, entryEpoch])}
              initialIsland={islandPreferencesOpen}
              summary={summary}
              onSave={save}
              onDeleteSecret={deleteSecret}
              onOpenSetup={() => setSetupAbierto(true)}
            />
          )}
        </ErrorBoundary>
      </main>
      </ModelCatalogContext.Provider>
    </div></Butterfly>
  );
}

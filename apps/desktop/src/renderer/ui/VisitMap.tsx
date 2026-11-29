import { useEffect, useMemo, useRef, useState, type JSX } from 'react';
import type { ProjectConfig } from '@luxy/shared';
import { callBridge } from '../bridge-call.js';
import { STUDIO_LIBRARY_LIMIT } from '../conversation.js';
import { desktopSections, orderedVisits, type DesktopLocation, type DesktopSection, type NavigationHistory } from '../desktop-navigation.js';
import { indexWorkspace, type WorkspaceHit } from '../workspace-search.js';
import { StudioDialog } from './StudioDialog.js';
import { Icon } from './Icon.js';
import './visit-map.css';

function sectionInfo(id: DesktopSection): (typeof desktopSections)[number] {
  const found = desktopSections.find((item) => item.id === id);
  if (!found) throw new Error('No se reconoce la sección del recorrido.');
  return found;
}

/** los nombres de los registros se vuelven a leer al abrir; la navegación sólo guarda destinos */
export function visitCaption(visit: DesktopLocation, hits: WorkspaceHit[], projects: Record<string, ProjectConfig>): string {
  if (visit.section === 'privado') return visit.intent === 'trash' ? 'Papelera de la bóveda' : 'Entrada a la bóveda';
  if (visit.intent === 'archive') return 'Conversaciones archivadas';
  if (visit.intent === 'compose') return visit.section === 'trabajos' ? 'Preparar una tarea' : 'Escribir un mensaje';
  if (visit.recordId) {
    const hit = hits.find(({target}) => target.section === visit.section && target.recordId === visit.recordId && target.turnId === visit.turnId);
    if (hit) return hit.label;
    if (visit.section === 'modelos') return 'Catálogo · ' + visit.recordId;
    return visit.turnId ? 'Turno seleccionado' : visit.section === 'trabajos' ? 'Ficha del trabajo' : 'Hilo seleccionado';
  }
  if (visit.projectScope) return projects[visit.projectScope]?.displayName || visit.projectScope;
  return sectionInfo(visit.section).detail;
}

export function VisitMap({ history, projects, connected, close, travel, explore }: {
  history: NavigationHistory; projects: Record<string, ProjectConfig>; connected: boolean;
  close: () => void; travel: (offset: number) => void; explore: () => void;
}): JSX.Element {
  const visits = useMemo(() => orderedVisits(history), [history]);
  const current = history.previous.length;
  const [selected, select] = useState(current);
  const closeButton = useRef<HTMLButtonElement>(null);
  const [hits, setHits] = useState<WorkspaceHit[]>([]);
  const [failure, setFailure] = useState('');
  const hasRecords = visits.some((visit) => visit.recordId && (visit.section === 'conversaciones' || visit.section === 'trabajos'));
  useEffect(() => {
    if (!connected || !hasRecords) return;
    let active = true;
    void callBridge(() => window.luxy.listStudioJobs({ limit: STUDIO_LIBRARY_LIMIT })).then((reply) => {
      if (!active) return;
      if (reply.ok) setHits(indexWorkspace(reply.value.jobs, {}).map((entry) => entry.hit));
      else setFailure(reply.error);
    });
    return () => { active = false; };
  }, [connected, hasRecords]);
  const first = Math.max(0, Math.min(selected - 2, visits.length - 5));
  const place = visits[selected]!;
  const section = sectionInfo(place.section);
  const jump = (): void => { close(); if (selected !== current) travel(selected - current); };
  return <StudioDialog className="visit-map" labelledBy="visit-title" initialFocus={closeButton} onCancel={close}>
    <header><h2 id="visit-title">Tu recorrido</h2><button ref={closeButton} className="flow-icon" type="button" aria-label="Cerrar recorrido" onClick={close}><Icon name="close"/></button></header>
    <div className="visit-projection">
      <div className="visit-crease" aria-label="Paradas del recorrido">
        {visits.slice(first, first + 5).map((visit, index) => {
          const position = first + index;
          const destination = sectionInfo(visit.section);
          return <button key={position} type="button" className="visit-panel" data-side={index % 2 ? 'right' : 'left'}
            aria-pressed={position === selected} aria-label={'Visita ' + (position + 1) + ' · ' + destination.label}
            onClick={() => select(position)}>
            <span className="visit-station"><Icon name={destination.icon} size={24}/></span>
            <span className="visit-section">{destination.label}</span>
            <small>{position === current ? 'Estás aquí' : position + 1}</small>
          </button>;
        })}
      </div>
    </div>
    {visits.length > 1 && <div className="visit-scrub">
      <button type="button" className="flow-icon" aria-label="Vista anterior del recorrido" disabled={selected === 0} onClick={() => select(selected - 1)}><Icon name="back"/></button>
      <label><span>Visita {selected + 1} de {visits.length}</span><input type="range" aria-label="Elegir visita" min={1} max={visits.length} value={selected + 1} onChange={(event) => select(event.currentTarget.valueAsNumber - 1)}/></label>
      <button type="button" className="flow-icon forward" aria-label="Vista siguiente del recorrido" disabled={selected === visits.length - 1} onClick={() => select(selected + 1)}><Icon name="back"/></button>
    </div>}
    <footer><div aria-live="polite"><strong>{section.label}</strong><p>{visitCaption(place,hits,projects)}</p></div>
      {visits.length === 1 ? <button type="button" className="btn" onClick={explore}>Explorar otros espacios</button>
        : <button type="button" className="btn btn--primary" onClick={jump}>{selected === current ? 'Seguir aquí' : 'Ir a esta visita'}</button>}
    </footer>
    {failure && <p role="status" className="visit-error">No se pudieron leer los títulos de Studio. {failure}</p>}
  </StudioDialog>;
}

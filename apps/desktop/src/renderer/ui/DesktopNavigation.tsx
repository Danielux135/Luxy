import { useEffect, useState, type JSX } from 'react';
import type { ProjectConfig } from '@luxy/shared';
import { desktopSections, type DesktopLocation, type DesktopSection, type NavigationHistory } from '../desktop-navigation.js';
import { Icon } from './Icon.js';
import { WorkspaceFinder } from './WorkspaceFinder.js';
import { VisitMap } from './VisitMap.js';
import { ButterflyPerch } from '../butterfly/ButterflyPerch.js';

type Projects = Record<string, ProjectConfig>;

export function DesktopNavigation({ current, previous, next, back, forward, navigate, projects, connected, history, travel,
  clipCount, openClips, clipNotice }: {
  current: DesktopSection; previous?: DesktopSection; next?: DesktopSection; back: () => void; forward: () => void;
  navigate: (to: DesktopLocation) => void; projects: Projects; connected: boolean;
  clipCount: number; openClips: () => void; clipNotice: string;
  history: NavigationHistory; travel: (offset: number) => void;
}): JSX.Element {
  const [picker, setPicker] = useState<'pointer' | 'keyboard' | null>(null);
  const [routeOpen, setRouteOpen] = useState(false);
  const section = desktopSections.find((entry) => entry.id === current);
  useEffect(() => {
    function shortcuts(event: KeyboardEvent): void {
      if (event.repeat || event.defaultPrevented || event.isComposing || event.shiftKey || event.metaKey ||
          document.querySelector('dialog[open], [role="dialog"][aria-modal="true"]')) return;
      if (event.ctrlKey && !event.altKey && event.key.toLowerCase()==='k') { event.preventDefault(); setPicker('keyboard'); }
      if (event.altKey && !event.ctrlKey && event.key==='ArrowLeft' && previous) { event.preventDefault(); back(); }
      if (event.altKey && !event.ctrlKey && event.key==='ArrowRight' && next) { event.preventDefault(); forward(); }
    }
    window.addEventListener('keydown', shortcuts);
    return () => window.removeEventListener('keydown', shortcuts);
  }, [previous, next, back, forward]);
  const compose = (): void => navigate({ section:'conversaciones', projectScope:null, recordId:null, intent:'compose' });
  return <header className="flow-bar">
    <a className="flow-skip" href="#workspace">Ir al contenido</a>
    <div className="flow-path">
      <ButterflyPerch place="header"/>
      <button className="flow-brand" type="button" aria-label="Luxy · Inicio" onClick={() => navigate({section:'inicio',projectScope:null,recordId:null})}>
        <span className="luxy-prism" aria-hidden="true"><i/><i/><i/></span><b>Luxy</b></button>
      <button type="button" className="flow-route-trigger" aria-haspopup="dialog" aria-label={'Ver recorrido · ' + section?.label}
        title="Ver tu recorrido por Luxy" onClick={() => setRouteOpen(true)}><span>{section?.label}</span><Icon name="chevron" size={12}/></button>
    </div>
    <button type="button" className="flow-launch" aria-haspopup="dialog" aria-keyshortcuts="Control+K"
      onClick={() => setPicker('pointer')}><Icon name="explore" size={17}/><strong>Explorar</strong><kbd>Ctrl K</kbd></button>
    <div className="flow-tools">
      {previous && <button className="flow-icon flow-history" type="button" aria-label="Volver" title="Volver (Alt + ←)" onClick={back}><Icon name="back" size={16}/></button>}
      {next && <button className="flow-icon flow-history forward" type="button" aria-label="Adelante" title="Adelante (Alt + →)" onClick={forward}><Icon name="back" size={16}/></button>}
      <button className="flow-clips" type="button" aria-label={`Mesa de recortes (${clipCount})`} title="Mesa de recortes" onClick={openClips}>
        <Icon name="clips" size={17}/><span>Recortes</span>{clipCount>0 && <b key={clipCount}>{clipCount}</b>}</button>
      <button className="flow-clips" type="button" title="Ajustes de Luxy" aria-label="Ajustes de Luxy" aria-current={current === 'ajustes' ? 'page' : undefined}
        onClick={() => navigate({ section: 'ajustes', projectScope: null, recordId: null })}>
        <Icon name="settings" size={17}/><span>Ajustes</span></button>
      <button className="flow-write" type="button" title="Escribir un mensaje" aria-label="Escribir un mensaje" onClick={compose}>
        <Icon name="edit" size={16}/><span>Escribir</span></button>
    </div>
    {clipNotice && <div role="status" className="flow-toast">{clipNotice} <button type="button" onClick={openClips}>Ver mesa</button></div>}
    {picker && <WorkspaceFinder projects={projects} connected={connected} keyboard={picker==='keyboard'} close={() => setPicker(null)} navigate={navigate}/>}
    {routeOpen && <VisitMap history={history} projects={projects} connected={connected} close={() => setRouteOpen(false)}
      travel={travel} explore={() => {setRouteOpen(false);setPicker('pointer');}}/>}
  </header>;
}

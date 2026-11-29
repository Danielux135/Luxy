import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { initialNavigation, updateNavigation, type DesktopLocation } from '../desktop-navigation.js';
import type { WorkspaceHit } from '../workspace-search.js';
import { VisitMap, visitCaption } from './VisitMap.js';

const target: DesktopLocation = { section: 'conversaciones', projectScope: null, recordId: 'hilo', turnId: 'turno' };
const hit: WorkspaceHit = { key: 'turno', kind: 'Pregunta', label: 'Pregunta de ejemplo', detail: '', target, icon: 'chat' };

describe('recorrido de la sesión', () => {
  it('identifica el turno exacto y distingue los destinos privados sin usar sus títulos', () => {
    expect(visitCaption(target,[hit],{})).toBe(hit.label);
    expect(visitCaption({...target,turnId:'otro'},[hit],{})).toBe('Turno seleccionado');
    const privateTarget: DesktopLocation = { ...target, section:'privado', intent:'trash' };
    expect(visitCaption(privateTarget,[{...hit,target:privateTarget}],{})).toBe('Papelera de la bóveda');
  });
  it('representa sólo las visitas realizadas y conserva la posición actual al volver', () => {
    const end = updateNavigation(updateNavigation(initialNavigation,target),{...target,section:'trabajos'});
    const history = updateNavigation(end,'back');
    const markup = renderToStaticMarkup(createElement(VisitMap,{ history, projects:{}, connected:false,
      close:() => {}, travel:() => {}, explore:() => {} }));
    expect(markup).toContain('Visita 2 · Conversaciones');
    expect(markup).toContain('Visita 3 · Trabajos');
    expect(markup).toContain('value="2"');
    expect(markup).not.toContain(hit.label);
  });
});

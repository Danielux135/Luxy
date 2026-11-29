import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import type { ConversationSummary } from '../conversation.js';
import { ConversationFileDeck, filePosition, fileSwipe } from './ConversationFileDeck.js';

const date = '2026-01-11T00:00:00Z';
function thread(index: number): ConversationSummary {
  return { id: String(index), title: 'Apunte ' + index, jobs: [], archivedAt: null, updatedAt: date, libraryUpdatedAt: date };
}
describe('fichero de conversaciones', () => {
  it('conserva la ficha si sigue en el filtro y usa la abierta o la primera si cambia el resultado', () => {
    const items = [thread(5), thread(4), thread(2)];
    expect(filePosition(items, '2', '4')).toBe(2);
    expect(filePosition(items, '1', '4')).toBe(1);
    expect(filePosition(items, '1', '6')).toBe(0);
    expect(filePosition([], null, null)).toBe(-1);
  });
  it.each([[33,0,300,0],[34,0,300,-1],[-34,2,300,1],[59,0,900,0],[60,0,900,-1],[-60,55,900,0],[0,70,390,0]])(
    'interpreta desplazamiento horizontal %i y vertical %i a ancho %i', (dx,dy,width,step) => {
      expect(fileSwipe(dx,dy,width)).toBe(step);
    },
  );
  it('sólo prepara la ficha y dos vecinas por lado incluso con un historial largo', () => {
    const items = Array.from({ length: 500 }, (_,i) => thread(i));
    const details = vi.fn(() => ({ date, turns:'2 turnos', open:false, drafted:true, excerpt:'Texto encontrado en el hilo' }));
    const onOpen = vi.fn();
    const render = (rows: ConversationSummary[], id: string) => renderToStaticMarkup(createElement(ConversationFileDeck, {
      items: rows, previewId: id, selectedId: null, stageRef: { current: null }, details, busy: false, onOpen, onPreview: vi.fn(),
    }));
    const html = render(items, '275');
    expect(details).toHaveBeenCalledTimes(5);
    expect(html).toContain('Apunte 273');
    expect(html).toContain('Apunte 277');
    expect(html).not.toContain('Apunte 278');
    expect(html).toContain('Texto encontrado en el hilo');
    expect(html).toContain('Abrir conversación');
    expect(onOpen).not.toHaveBeenCalled();
    const only = render([thread(0)], '0');
    expect(only).toMatch(/aria-label="Ficha anterior" disabled/);
    expect(only).toMatch(/aria-label="Ficha siguiente" disabled/);
    expect(render([], '0')).toBe('');
  });
});

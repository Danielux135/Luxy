import { describe, expect, it } from 'vitest';
import { desktopSections, initialNavigation, searchSections, updateNavigation, type DesktopLocation } from './desktop-navigation.js';

describe('índice de secciones', () => {
  it('muestra todos los destinos con una búsqueda vacía y filtra por grupo y etiqueta', () => {
    expect(searchSections('   ')).toEqual(desktopSections);
    expect(searchSections('   REMÓTO  mi ').map(({ id }) => id)).toEqual(['remoto']);
    expect(searchSections('sistema').map(({ id }) => id)).toEqual(['registros', 'ajustes']);
    expect(searchSections('universo')).toEqual([]);
    expect(searchSections('cambiar color').map(({ id }) => id)).toEqual(['ajustes']);
    expect(searchSections('otro ordenador').map(({ id }) => id)).toEqual(['remoto']);
  });
});

describe('historial de navegación', () => {
  const project: DesktopLocation = { section: 'trabajos', projectScope: 'manual', recordId: null };
  const record: DesktopLocation = { section: 'trabajos', projectScope: null, recordId: 'trabajo-2' };
  it('salta varias visitas y conserva el camino para avanzar hasta el mismo turno', () => {
    const first = updateNavigation(initialNavigation, project);
    const second = updateNavigation(first, record);
    const end = updateNavigation(second, { section: 'conversaciones', projectScope: null, recordId: 'h', turnId: 't' });
    const returned = updateNavigation(end, { offset: -3 });
    expect(returned.current).toBe(initialNavigation.current);
    expect(updateNavigation(returned, { offset: 1 }).current).toBe(project);
    expect(updateNavigation(returned, { offset: 3 })).toEqual(end);
    for (const offset of [-4, 1, 0, -0.5, NaN]) expect(updateNavigation(end, { offset })).toBe(end);
  });
  it('distingue entradas globales, proyectos y trabajos concretos, y recupera el contexto al volver', () => {
    const scoped = updateNavigation(initialNavigation, project);
    const selected = updateNavigation(scoped, record);
    expect(updateNavigation(selected, record)).toBe(selected);
    expect(updateNavigation(selected, 'back').current).toEqual(scoped.current);
    expect(updateNavigation(scoped, 'back').current).toEqual(initialNavigation.current);
    expect(updateNavigation(updateNavigation(selected, 'back'), 'forward')).toEqual(selected);
    expect(updateNavigation(initialNavigation, 'back')).toBe(initialNavigation);
    expect(updateNavigation(selected, 'reset')).toBe(initialNavigation);
  });
  it('conserva el turno exacto y sustituye el camino de avance al abrir otro destino', () => {
    const chat: DesktopLocation = { section: 'conversaciones', recordId: 'hilo', projectScope: null, turnId: 'uno' };
    const one = updateNavigation(initialNavigation, chat);
    const two = updateNavigation(one, { ...chat, turnId: 'dos' });
    const back = updateNavigation(two, 'back');
    expect(back.current.turnId).toBe('uno');
    expect(updateNavigation(back, 'forward').current.turnId).toBe('dos');
    expect(updateNavigation(back, project).next).toEqual([]);
  });
  it('conserva las últimas treinta y dos visitas al superar el límite', () => {
    let history = initialNavigation;
    for (let i = 1; i <= 33; i++) history = updateNavigation(history, { ...record, recordId: String(i) });
    expect(history.previous).toHaveLength(32);
    expect(history.previous[0]?.recordId).toBe('1');
    expect(history.previous.at(-1)?.recordId).toBe('32');
  });
});

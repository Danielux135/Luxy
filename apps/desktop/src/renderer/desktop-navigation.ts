export const desktopSections = [
  { id: 'inicio', label: 'Inicio', icon: 'home', group: 'Mi espacio', detail: 'Retomar hilos, revisiones y tareas desde la mesa de trabajo' },
  { id: 'conversaciones', label: 'Conversaciones', icon: 'chat', group: 'Mi espacio', detail: 'Abrir un hilo y continuar una conversación' },
  { id: 'trabajos', label: 'Trabajos', icon: 'tasks', group: 'Mi espacio', detail: 'Revisar cambios, pruebas y tareas en curso' },
  { id: 'proyectos', label: 'Proyectos', icon: 'folder', group: 'Mi espacio', detail: 'Consultar carpetas y permisos' },
  { id: 'privado', label: 'Privado', icon: 'lock', group: 'Mi espacio', detail: 'Abrir la bóveda de chats, fotos y archivos' },
  { id: 'remoto', label: 'Escritorio remoto', icon: 'computer', group: 'Mi espacio', detail: 'Ver y controlar otro ordenador' },
  { id: 'conexiones', label: 'Conexiones', icon: 'connections', group: 'Herramientas', detail: 'Configurar proveedores y credenciales' },
  { id: 'modelos', label: 'Modelos', icon: 'models', group: 'Herramientas', detail: 'Consultar el catálogo y el muestreo' },
  { id: 'laboratorio', label: 'Laboratorio', icon: 'lab', group: 'Herramientas', detail: 'Comparar modelos y consultar evaluaciones' },
  { id: 'registros', label: 'Registros', icon: 'logs', group: 'Sistema', detail: 'Investigar errores y eventos del agente' },
  { id: 'ajustes', label: 'Ajustes', icon: 'settings', group: 'Sistema', detail: 'Cambiar el tema, color, letra y movimiento' },
] as const;

export type DesktopSection = typeof desktopSections[number]['id'];

export interface DesktopLocation {
  section: DesktopSection;
  projectScope: string | null;
  recordId: string | null;
  turnId?: string;
  intent?: 'compose' | 'archive' | 'trash' | 'island';
}

export const islandSettingsLocation: DesktopLocation = { section: 'ajustes', projectScope: null, recordId: null, intent: 'island' };

export interface NavigationHistory {
  current: DesktopLocation;
  previous: DesktopLocation[];
  next: DesktopLocation[];
}

export const initialNavigation: NavigationHistory = {
  current: { section: 'inicio', projectScope: null, recordId: null }, previous: [], next: [],
};

const historyLimit = 32;

/** next funciona como una pila. Sólo se invierte la copia que se usa para enseñar el recorrido */
export function orderedVisits(state: NavigationHistory): DesktopLocation[] {
  return [...state.previous, state.current, ...[...state.next].reverse()];
}

function travel(state: NavigationHistory, offset: number): NavigationHistory {
  if (!Number.isInteger(offset) || !offset || offset < -state.previous.length || offset > state.next.length) return state;
  const visits = orderedVisits(state);
  const index = state.previous.length + offset;
  return { current: visits[index]!, previous: visits.slice(0, index), next: visits.slice(index + 1).reverse() };
}

/** volver conserva el proyecto y el destino explícito incluso si la sección coincide */
export function updateNavigation(
  state: NavigationHistory,
  action: DesktopLocation | { offset: number } | 'back' | 'forward' | 'reset',
): NavigationHistory {
  if (action === 'reset') return initialNavigation;
  if (action === 'back' || action === 'forward') return travel(state, action === 'back' ? -1 : 1);
  if ('offset' in action) return travel(state, action.offset);
  const { current } = state;
  if (action.section === current.section && action.projectScope === current.projectScope &&
      action.recordId === current.recordId && action.turnId === current.turnId && action.intent === current.intent) return state;
  return { current: action, previous: [...state.previous, current].slice(-historyLimit), next: [] };
}

function searchText(value: string): string {
  return value.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().trim();
}

/** el índice sólo conoce destinos públicos; los títulos de la bóveda nunca se indexan */
export function searchSections(query: string): (typeof desktopSections[number])[] {
  const terms = searchText(query).split(/\s+/);
  return desktopSections.filter(({ label, group, detail }) => {
    const entry = searchText(label + ' ' + group + ' ' + detail);
    return terms.every((term) => entry.includes(term));
  });
}

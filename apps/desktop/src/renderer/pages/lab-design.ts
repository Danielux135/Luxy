export const DESIGN_STEPS = [
  { id: 'trial', title: 'Prueba' },
  { id: 'models', title: 'Modelos' },
  { id: 'review', title: 'Revisar y ejecutar' },
] as const;

export type DesignStep = (typeof DESIGN_STEPS)[number]['id'];
export type ResultStation = 'pairs' | 'history';

/** quien ya eligió una colección vuelve a ella; la primera visita abre la que tiene resultados */
export function resultStation(saved: ResultStation | null, pairs: number, individual: number): ResultStation {
  if (saved !== null) return saved;
  return pairs === 0 && individual > 0 ? 'history' : 'pairs';
}

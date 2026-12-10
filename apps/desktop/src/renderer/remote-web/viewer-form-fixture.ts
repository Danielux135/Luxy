import { vi } from 'vitest';

/** Da a los controles del visor simulado el comportamiento del formulario que usa main. */
export function attachQualityForm(get: (id: string) => object | undefined) {
  vi.stubGlobal('Option', class {
    constructor(readonly text: string, readonly value: string) {}
  });
  const root = get('quality-panel');
  if (!root) throw new Error('Falta el panel de calidad en el HTML del visor.');
  Object.assign(root, {
    querySelector(selector: string) {
      const field = get(selector.slice(1));
      return field ? Object.assign(field, { validity: { valid: true }, replaceChildren() {} }) : null;
    },
  });
}

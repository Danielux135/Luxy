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

export function attachFullscreenControls(get: (id: string) => object | undefined) {
  const root = get('remote-screen');
  if (!root) throw new Error('Falta la pantalla remota en el HTML del visor.');
  Object.assign(root, {
    ownerDocument: { fullscreenEnabled: false, fullscreenElement: null, addEventListener() {} },
    querySelector(selector: string) {
      const field = get(selector.slice(1));
      return field ? Object.assign(field, {
        classList: { toggle() {} }, setAttribute() {}, removeAttribute() {},
      }) : null;
    },
  });
}

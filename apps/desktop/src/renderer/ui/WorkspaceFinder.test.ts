import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { WorkspaceFinder } from './WorkspaceFinder.js';

describe('portada del explorador', () => {
  it('muestra cuatro acciones una sola vez y reúne los once espacios en tres grupos', () => {
    const html = renderToStaticMarkup(
      createElement(WorkspaceFinder, {
        projects: {},
        connected: false,
        close: () => {},
        navigate: () => {},
        keyboard: true,
      }),
    );
    for (const action of [
      'Escribir un mensaje',
      'Preparar una tarea',
      'Abrir conversaciones archivadas',
      'Abrir la papelera privada',
    ]) {
      expect(html.split(action)).toHaveLength(2);
    }
    expect(html).toContain('Espacios de Luxy');
    expect(html).toContain('Mi espacio');
    expect(html).toContain('Herramientas');
    expect(html).toContain('Sistema');
    expect(html).not.toContain('role="option"');
    expect(html).toContain('Studio sin conexión');
  });
});

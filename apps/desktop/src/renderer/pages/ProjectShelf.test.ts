import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { expect, it } from 'vitest';
import { projectConfigSchema } from '@luxy/shared';
import { ProjectShelf } from './ProjectShelf.js';

it('muestra el alcance real de la ficha y sus dos destinos de proyecto', () => {
  const project = projectConfigSchema.parse({
    path: '/example', type: 'other', allowEdits: false, allowCommit: false,
    allowPush: true, allowHostChecks: false, displayName: 'Proyecto de ensayo', testCommands: [],
  });
  const html = renderToStaticMarkup(createElement(ProjectShelf, {
    projects: [['example', project]], open: () => {}, edit: () => {}, trash: () => {},
  }));
  for (const expected of ['Proyecto de ensayo', 'Solo lectura', 'Con dos confirmaciones', 'Conversaciones', 'Trabajos']) {
    expect(html).toContain(expected);
  }
});

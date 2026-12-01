import { buildCatalogSnapshot } from '@luxy/shared';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { expect, it } from 'vitest';
import { catalogDirectory } from './catalog-directory.js';
import { modelComparison, ModelComparison } from './ModelComparison.js';

it('compara bajo el mismo origen y muestra los campos sin declaración como desconocidos', () => {
  const snapshot = buildCatalogSnapshot({
    connectionId: 'prueba', fetchedAt: '2026-11-29T10:00:00Z', pricingPayload: null,
    modelsPayload: { data: [{ id: 'primero' }, { id: 'segundo' }] },
  });
  const [first, second] = catalogDirectory(snapshot.models, []);
  const left = { ...first!, served: { ...first!.served!, declaredContext: 4096 } };
  expect(modelComparison(left, second!)).toContainEqual({
    label: 'Contexto en tokens', values: [(4096).toLocaleString('es-ES'), 'Sin dato'],
  });
  expect(modelComparison(left, second!)).toContainEqual({
    label: 'Disponibilidad en este equipo', values: ['Fuera del registro de Luxy', 'Fuera del registro de Luxy'],
  });
  const html = renderToStaticMarkup(createElement(ModelComparison, {
    reference: left, current: second!, origin: { source: 'connection', id: 'prueba', displayName: 'Fuente de prueba', family: null }, date: null, close: () => {},
  }));
  expect(html).toContain('Fuente de prueba · Fecha sin comprobar');
  expect(html.indexOf('Probar estos dos modelos')).toBeGreaterThan(0);
  expect(html.indexOf('Probar estos dos modelos')).toBeLessThan(html.indexOf('Solo diferencias'));
  expect(html).not.toContain('<dialog');
  expect(html).toContain('data-different="true"');
  expect(html).toContain('data-different="false"');
});

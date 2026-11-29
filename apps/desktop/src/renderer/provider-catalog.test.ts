// recorre el catálogo y el selector que montan Conversaciones, Privado y Trabajos.
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { buildCatalogForConnection, storedAgentConfigSchema } from '@luxy/shared';
import {
  executionCatalog,
  ModelCatalogContext,
  savedModelChoice,
  useProviderCatalog,
} from './provider-catalog.js';
import { ProviderModelField } from './ui/ProviderModelField.js';

const config = storedAgentConfigSchema.parse({
  machineName: 'local',
  gatewayUrl: 'https://example.com',
  projects: {},
  connections: [{ id: 'familias', displayName: 'Familias', baseUrl: 'https://example.com/v1' }],
  providers: {
    http: [
      {
        id: 'deepseek',
        displayName: 'Personal',
        baseUrl: 'https://example.com/v1',
        model: 'propio',
        apiKeyEnv: 'MODEL_API_KEY',
        enabled: true,
      },
    ],
  },
});
const summary = {
  config,
  configured: true,
  configPath: '',
  secrets: {
    encryptionAvailable: true,
    configured: { MODEL_API_KEY: true, 'connection:familias': true },
  },
};
const registered = ['deepseek'];
const models = [
  ...buildCatalogForConnection('familias', ['DeepSeek-V4-Pro']),
  ...buildCatalogForConnection('deepseek', ['equipo/modelo-1', 'equipo/modelo-2'], 'deepseek'),
];

function Selector({ custom }: { custom: boolean }) {
  const catalog = useProviderCatalog('deepseek', registered);
  return createElement(ProviderModelField, {
    catalog,
    value: custom ? 'histórico' : '',
    allowCustom: custom,
    label: 'Modelo A',
    onChange: () => {},
  });
}

describe('catálogo de ejecución', () => {
  it('si desaparece la elección al actualizar, la conserva visible y pide elegir antes de enviar', () => {
    const model = 'equipo/modelo-2';
    const list = { provider: 'deepseek', models, loading: false };
    expect(savedModelChoice(list, model)).toEqual({ model, issue: null });
    const removed = { ...list, models: models.filter((entry) => entry.apiModel !== model) };
    expect(savedModelChoice(removed, model)).toEqual({ model, issue: expect.any(String) });
    expect(savedModelChoice(removed, '')).toEqual({ model: '', issue: null });
    expect(savedModelChoice({ ...list, loading: true }, model).issue).not.toBeNull();
    expect(savedModelChoice({ ...list, models: [] }, 'modelo-manual').issue).toBeNull();
  });

  it('la sonda y el Laboratorio excluyen el origen que perdió la familia', () => {
    const visible = executionCatalog(models, summary, registered);
    expect(visible.map((model) => model.apiModel)).toEqual(['equipo/modelo-1', 'equipo/modelo-2']);
    expect(executionCatalog(models, summary, [])).toEqual(models);
  });

  it.each([true, false])(
    'un nombre manual o guardado sólo cuenta cuando entra en la lista (manual: %s)',
    (custom) => {
      const selected = 'nombre-exacto';
      const names = Array.from({ length: 48 }, (_, i) => `modelo-${i}`);
      const render = (ids: string[], loading = false) => {
        const entries = buildCatalogForConnection('deepseek', ids, 'deepseek');
        const catalog = {
          provider: 'deepseek',
          origin: null,
          models: entries,
          pins: new Set<string>(),
          loading,
        };
        return renderToStaticMarkup(
          createElement(ProviderModelField, {
            catalog,
            value: selected,
            allowCustom: custom,
            issue: custom ? null : savedModelChoice(catalog, selected).issue,
            onChange: () => {},
          }),
        );
      };
      const outside = render(names);
      expect(outside).toContain('Buscar entre 48 modelos');
      expect(outside).toContain(
        'value="nombre-exacto" selected="">nombre-exacto · fuera de la lista</option>',
      );
      const present = render([...names, selected]);
      expect(present).toContain('Buscar entre 49 modelos');
      expect(present.match(/value="nombre-exacto"/g)).toHaveLength(1);
      expect(present).toContain('value="nombre-exacto" selected="">nombre-exacto</option>');
      expect(render([], true)).toContain('nombre-exacto · pendiente de comprobar');
    },
  );

  it.each([true, false])(
    'pinta búsqueda, refresco y la elección exacta en el control real (personalizable: %s)',
    (custom) => {
      const html = renderToStaticMarkup(
        createElement(
          ModelCatalogContext.Provider,
          {
            value: { summary, agent: null, catalog: { models, loading: false, error: null } },
          },
          createElement(Selector, { custom }),
        ),
      );
      expect(html).toContain('aria-label="Buscar modelo A"');
      expect(html).toContain('Actualizar modelos');
      expect(html).toContain('equipo/modelo-2');
      expect(html).not.toContain('DeepSeek-V4-Pro');
      expect(html.includes('Escribir nombre exacto')).toBe(custom);
      expect(html.includes('value="histórico" selected')).toBe(custom);
    },
  );
});

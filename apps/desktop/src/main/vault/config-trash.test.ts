import { expect, it } from 'vitest';
import { storedAgentConfigSchema } from '@luxy/shared';
import { removedConfigItems, recoverConfigItems } from './config-trash.js';

it('restaura fichas y comandos por identidad sin copiar tokens ni pisar otras preferencias', () => {
  const before = storedAgentConfigSchema.parse({
    machineName: 'portatil',
    gatewayUrl: 'https://gw.example',
    machineToken: 's'.repeat(64),
    projects: {
      uno: { path: 'C:/uno' },
      dos: { path: 'C:/dos', testCommands: [['npm', ['test']]] },
    },
    providers: {
      http: [
        {
          id: 'ejemplo',
          displayName: 'Ejemplo',
          model: 'simple',
          baseUrl: 'https://ejemplo.test',
          apiKeyEnv: 'EXAMPLE_KEY',
        },
      ],
    },
  });
  const after = structuredClone(before);
  delete after.projects['uno'];
  after.projects['dos']!.testCommands = [];
  after.providers.http = [];
  const rows = removedConfigItems(before, after);
  expect(JSON.stringify(rows)).not.toContain(before.machineToken);
  const recovered = recoverConfigItems({ ...after, machineName: 'segundo' }, rows);
  expect(recovered).toEqual({ ...before, machineName: 'segundo' });
  expect(recoverConfigItems(recovered, rows)).toEqual(recovered);
  recovered.projects['uno']!.path = 'C:/otro';
  expect(() => recoverConfigItems(recovered, rows)).toThrow('Ya hay otra ficha');
});

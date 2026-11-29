import { isDeepStrictEqual } from 'node:util';
import { z } from 'zod';
import { storedAgentConfigSchema, type StoredAgentConfig } from '@luxy/shared';
import { RESERVED_SECRET_NAMES } from '../../shared/channels.js';
import { VaultError } from './vault-service.js';

const field = z.enum(['modelSampling', 'modelOutputCaps', 'modelTools', 'modelToolSteps']);
const record = z.discriminatedUnion('type', [
  z.object({ type: z.literal('project'), id: z.string(), value: z.unknown() }),
  z.object({
    type: z.literal('command'),
    id: z.string(),
    value: z.tuple([z.string(), z.array(z.string())]),
  }),
  z.object({ type: z.literal('connection'), id: z.string(), value: z.unknown() }),
  z.object({ type: z.literal('provider'), id: z.string(), value: z.unknown() }),
  z.object({
    type: z.literal('setting'),
    id: z.string(),
    owner: z.enum(['connection', 'provider']),
    field,
    model: z.string(),
    value: z.unknown(),
  }),
]);
type RecordItem = z.infer<typeof record>;
const conflict = (): never => {
  throw new VaultError(
    'Ya hay otra ficha con ese nombre o falta su perfil. Se conserva la copia en la papelera.',
  );
};
type Profiles = StoredAgentConfig['connections'] | StoredAgentConfig['providers']['http'];

export function removedConfigItems(
  previous: StoredAgentConfig,
  next: StoredAgentConfig,
): RecordItem[] {
  const result: RecordItem[] = [];
  for (const [id, value] of Object.entries(previous.projects)) {
    const replacement = next.projects[id];
    if (!replacement) result.push({ type: 'project', id, value });
    else
      for (const command of value.testCommands) {
        if (!replacement.testCommands.some((item) => isDeepStrictEqual(command, item)))
          result.push({ type: 'command', id, value: command });
      }
  }
  function compare(owner: 'connection' | 'provider', before: Profiles, after: Profiles): void {
    for (const value of before) {
      const id = value.id;
      const replacement = after.find((item) => item.id === id);
      if (!replacement) {
        result.push({ type: owner, id, value });
        continue;
      }
      for (const name of field.options) {
        const entries: unknown = Reflect.get(value, name);
        if (!entries || typeof entries !== 'object') continue;
        const current: unknown = Reflect.get(replacement, name);
        for (const [model, old] of Object.entries(entries)) {
          if (!current || !Object.hasOwn(current, model))
            result.push({ type: 'setting', owner, id, field: name, model, value: old });
        }
      }
    }
  }
  compare('provider', previous.providers.http, next.providers.http);
  compare('connection', previous.connections, next.connections);
  return result;
}

/** Merge by identity so recovering a profile never rolls back unrelated preferences. */
export function recoverConfigItems(
  current: StoredAgentConfig,
  manifest: unknown,
): StoredAgentConfig {
  const items = z.array(record).nonempty().parse(manifest);
  const config = structuredClone(current);
  for (const item of items) {
    if (['__proto__', 'constructor', 'prototype'].includes(item.id)) conflict();
    if (item.type === 'command') {
      const project = config.projects[item.id];
      if (!project) return conflict();
      if (!project.testCommands.some((command) => isDeepStrictEqual(command, item.value)))
        project.testCommands.push(item.value);
    } else if (item.type === 'project') {
      if (config.projects[item.id] && !isDeepStrictEqual(config.projects[item.id], item.value))
        conflict();
      Object.defineProperty(config.projects, item.id, {
        value: item.value,
        writable: true,
        configurable: true,
        enumerable: true,
      });
    } else {
      const type = item.type === 'setting' ? item.owner : item.type;
      const profiles: unknown[] = type === 'provider' ? config.providers.http : config.connections;
      const profile = profiles.find(
        (p) => typeof p === 'object' && p !== null && Reflect.get(p, 'id') === item.id,
      );
      if (item.type === 'setting') {
        if (!profile || typeof profile !== 'object') return conflict();
        const map = z.record(z.unknown()).parse(Reflect.get(profile, item.field) ?? {});
        if (Object.hasOwn(map, item.model) && !isDeepStrictEqual(map[item.model], item.value))
          conflict();
        Reflect.set(profile, item.field, { ...map, [item.model]: item.value });
      } else if (profile === undefined) {
        profiles.push(item.value);
      } else if (!isDeepStrictEqual(profile, item.value)) conflict();
    }
  }
  const restored = storedAgentConfigSchema.parse(config);
  if (restored.providers.http.some((p) => RESERVED_SECRET_NAMES.includes(p.apiKeyEnv))) conflict();
  return restored;
}

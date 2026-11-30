import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';
import { islandPreferencesSchema, type IslandPreferences } from '../../shared/island.js';

export function readIslandPreferences(file: string): IslandPreferences {
  if (!existsSync(file)) return islandPreferencesSchema.parse({ enabled: true });
  return islandPreferencesSchema.parse(JSON.parse(readFileSync(file, 'utf8')));
}

export function saveIslandPreferences(file: string, preferences: IslandPreferences): void {
  const snapshot = islandPreferencesSchema.parse(preferences);
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(file + '.tmp', JSON.stringify(snapshot), 'utf8');
  renameSync(file + '.tmp', file);
}

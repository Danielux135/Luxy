import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';
import { z } from 'zod';

const preference = z.object({ enabled: z.boolean() }).strict();
export function islandEnabled(file: string): boolean {
  if (!existsSync(file)) return true;
  return preference.parse(JSON.parse(readFileSync(file, 'utf8'))).enabled;
}

export function saveIslandEnabled(file: string, enabled: boolean): void {
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(file + '.tmp', JSON.stringify({ enabled }), 'utf8');
  renameSync(file + '.tmp', file);
}

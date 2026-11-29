import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, expect, it } from 'vitest';
import { islandEnabled, saveIslandEnabled } from './preferences.js';

let directory: string;
beforeEach(() => { directory = mkdtempSync(join(tmpdir(), 'luxy-isla-')); });
afterEach(() => { rmSync(directory, { recursive: true, force: true }); });
it('guarda únicamente si la isla debe aparecer y respeta el ajuste tras otro arranque', () => {
  const file = join(directory, 'preferences.json');
  expect(islandEnabled(file)).toBe(true);
  saveIslandEnabled(file, false);
  expect(JSON.parse(readFileSync(file, 'utf8'))).toEqual({ enabled: false });
  expect(islandEnabled(file)).toBe(false);
  saveIslandEnabled(file, true);
  expect(islandEnabled(file)).toBe(true);
});
it('una preferencia dañada no se interpreta como consentimiento', () => {
  const file = join(directory, 'preferences.json');
  writeFileSync(file, '{"enabled":"false"}');
  expect(() => islandEnabled(file)).toThrow();
});

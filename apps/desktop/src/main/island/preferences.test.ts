import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, expect, it } from 'vitest';
import { readIslandPreferences, saveIslandPreferences } from './preferences.js';

let directory: string;
beforeEach(() => { directory = mkdtempSync(join(tmpdir(), 'luxy-isla-')); });
afterEach(() => { rmSync(directory, { recursive: true, force: true }); });
it('inicia oculta y conserva la elección y el monitor después de reiniciar', () => {
  const file = join(directory, 'preferences.json');
  expect(readIslandPreferences(file)).toEqual({ enabled: true, visibility: 'shortcut', position: null });
  const prefs = { enabled: false, visibility: 'always' as const, position: { displayId: -4, x: .52, y: .08 } };
  saveIslandPreferences(file, prefs);
  expect(JSON.parse(readFileSync(file, 'utf8'))).toEqual(prefs);
  expect(readIslandPreferences(file)).toEqual(prefs);
});
it.each([true, false])('migra el interruptor anterior %s sin dejar la isla siempre en pantalla', (enabled) => {
  const file = join(directory, 'preferences.json');
  writeFileSync(file, JSON.stringify({enabled}));
  expect(readIslandPreferences(file)).toEqual({enabled, visibility:'shortcut', position:null});
});
it('una preferencia dañada no se interpreta como consentimiento', () => {
  const file = join(directory, 'preferences.json');
  writeFileSync(file, '{"enabled":"false"}');
  expect(() => readIslandPreferences(file)).toThrow();
  writeFileSync(file, '{"enabled":true,"position":{"displayId":1,"x":1.01,"y":0}}');
  expect(() => readIslandPreferences(file)).toThrow();
});

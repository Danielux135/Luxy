import { describe, expect, it } from 'vitest';
import { WORKSITE_LIMITS, worksiteRecordingSchema } from './worksite.js';

const source = { version: 1, catalog: ['src/tinta.ts'], catalogOmitted: 0, frames: [], limited: false };
describe('diario local de la obra', () => {
  it('sólo admite rutas relativas con separadores de proyecto', () => {
    expect(worksiteRecordingSchema.parse(source)).toEqual(source);
    for (const path of ['../fuera', 'src/./tipo.ts', '/tmp/externo', 'X:/ruta', 'src\\otro', '.git/config', 'a//b', 'a' + String.fromCharCode(0) + 'b']) {
      expect(worksiteRecordingSchema.safeParse({ ...source, catalog: [path] }).success).toBe(false);
    }
  });
  it('valida tanto los límites de la grabación como el contenido de cada fotograma', () => {
    const change = { path: 'src/tinta.ts', patch: 'a'.repeat(WORKSITE_LIMITS.patch), added: 1, removed: 0 };
    const frame = { kind: 'edit', label: 'Ajuste de tinta', at: '2026-11-29T10:01:01Z', changes: [change] };
    expect(worksiteRecordingSchema.safeParse({ ...source, frames: Array(WORKSITE_LIMITS.frames).fill(frame) }).success).toBe(true);
    for (const frames of [Array(WORKSITE_LIMITS.frames + 1).fill(frame), [{ ...frame, at: 'ayer' }], [{ ...frame, changes: [{ ...change, patch: change.patch + 'b' }] }]]) {
      expect(worksiteRecordingSchema.safeParse({ ...source, frames }).success).toBe(false);
    }
  });
});

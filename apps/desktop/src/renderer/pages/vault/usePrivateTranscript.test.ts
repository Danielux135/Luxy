import { describe, expect, it } from 'vitest';
import { nearTranscriptEnd } from './usePrivateTranscript.js';

describe('posición de lectura de Privado', () => {
  it('sigue una respuesta en el extremo y conserva la lectura anterior fuera de él', () => {
    expect(nearTranscriptEnd(0, 300, 120)).toBe(true);
    expect(nearTranscriptEnd(668, 300, 1000)).toBe(true);
    expect(nearTranscriptEnd(667, 300, 1000)).toBe(false);
    expect(nearTranscriptEnd(0, 300, 1000)).toBe(false);
  });
});

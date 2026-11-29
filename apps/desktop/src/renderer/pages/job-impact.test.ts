import { describe, expect, it } from 'vitest';
import { filesInStat, recordedCount } from './job-impact.js';

describe('filesInStat', () => {
  it('ordena por la cifra de Git, conserva nombres y lee binarios y renombrados sin líneas', () => {
    expect(filesInStat(' p | q.ts | 18 ++-\r\n img.png | Bin 0 -> 32 bytes\n {a => b}.ts | 0\n rich.ts | 1350 ++++\n 4 files changed, 500 insertions(+)')).toEqual([
      { path: 'rich.ts', lines: 1350, binary: null },
      { path: 'p | q.ts', lines: 18, binary: null },
      { path: '{a => b}.ts', lines: 0, binary: null },
      { path: 'img.png', lines: null, binary: '0 → 32 bytes' },
    ]);
  });
  it('separa las filas incompletas sin ocultar las siguientes', () => {
    expect(filesInStat(' x.ts | …\n b.ts | 2 +-\n 1 file changed\n')).toEqual([
      { path: 'b.ts', lines: 2, binary: null },
    ]);
  });
});

it('distingue los ceros declarados de recuentos ausentes o dañados', () => {
  expect([undefined, null, '0', -1, 1.5, Infinity, 0, 2].map(recordedCount))
    .toEqual([null, null, null, null, null, null, 0, 2]);
});

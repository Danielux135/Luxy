// pruebas de la huella de manifiestos.
//
// un manifiesto que existe y no se deja leer no dice que siga igual: dice que no
// se ha podido mirar. Eso tiene que bloquear las comprobaciones como un cambio.
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { mkdtempSync, mkdirSync, writeFileSync, rmSync } from 'node:fs';
import type * as NodeFs from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { detectManifestChanges, snapshotManifests } from './manifest-guard.js';

/**
 * lecturas que fallan a proposito.
 *
 * Un EACCES o un EPERM de verdad exige cambiar permisos del equipo, y eso no lo
 * hace una prueba; asi que se simula aqui. Sin entradas, `readFileSync` es el de
 * verdad.
 */
const lecturasQueFallan = vi.hoisted(() => [] as Array<{ ruta: string; codigo: string }>);
vi.mock('node:fs', async (importOriginal) => {
  const real = await importOriginal<typeof NodeFs>();
  const { resolve } = await import('node:path');
  const comparable = (ruta: string): string => {
    const absoluta = resolve(ruta);
    return process.platform === 'win32' ? absoluta.toLowerCase() : absoluta;
  };
  return {
    ...real,
    default: real,
    readFileSync: (...args: Parameters<typeof real.readFileSync>) => {
      const [ruta] = args;
      const fallo =
        typeof ruta === 'string'
          ? lecturasQueFallan.find((entrada) => comparable(entrada.ruta) === comparable(ruta))
          : undefined;
      if (fallo !== undefined) {
        throw Object.assign(new Error(`${fallo.codigo}: simulado, '${String(ruta)}'`), {
          code: fallo.codigo,
        });
      }
      return real.readFileSync(...args);
    },
  };
});

let root: string;

beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), 'luxy-manifiestos-'));
});

afterEach(() => {
  lecturasQueFallan.length = 0;
  rmSync(root, { recursive: true, force: true });
});

describe('manifiestos que no se dejan leer', () => {
  it('bloquea si un manifiesto no se deja leer en ninguna de las dos huellas', () => {
    // su contenido cambia entre las dos huellas y ninguna de ellas lo ve
    const manifiesto = join(root, 'package.json');
    writeFileSync(manifiesto, '{"scripts":{"test":"vitest run"}}');
    lecturasQueFallan.push({ ruta: manifiesto, codigo: 'EACCES' });
    const antes = snapshotManifests(root);
    writeFileSync(manifiesto, '{"scripts":{"test":"node otra-cosa.js"}}');
    expect(detectManifestChanges(root, antes)).toEqual([
      { file: 'package.json', kind: 'ilegible' },
    ]);
  });

  it('dice ilegible, no borrado, si un manifiesto legible deja de poder leerse', () => {
    // el archivo sigue ahi: «borrado» mandaria a buscar algo que no ha pasado
    const manifiesto = join(root, 'package.json');
    writeFileSync(manifiesto, '{}');
    const antes = snapshotManifests(root);
    lecturasQueFallan.push({ ruta: manifiesto, codigo: 'EPERM' });
    expect(detectManifestChanges(root, antes)).toEqual([
      { file: 'package.json', kind: 'ilegible' },
    ]);
  });

  it('dice ilegible si la huella inicial no pudo leer un manifiesto que luego si se lee', () => {
    // sin la primera lectura no hay con que comparar la segunda
    const manifiesto = join(root, 'package.json');
    writeFileSync(manifiesto, '{}');
    lecturasQueFallan.push({ ruta: manifiesto, codigo: 'EBUSY' });
    const antes = snapshotManifests(root);
    lecturasQueFallan.length = 0;
    expect(detectManifestChanges(root, antes)).toEqual([
      { file: 'package.json', kind: 'ilegible' },
    ]);
  });

  it('cuenta como creada una carpeta que aparece con nombre de manifiesto', () => {
    // error de lectura real, sin simular: leer una carpeta da EISDIR
    const antes = snapshotManifests(root);
    mkdirSync(join(root, 'pyproject.toml'));
    expect(detectManifestChanges(root, antes)).toEqual([
      { file: 'pyproject.toml', kind: 'creado' },
    ]);
  });

  it('no ve cambios si los manifiestos siguen igual', () => {
    writeFileSync(join(root, 'package.json'), '{}');
    writeFileSync(join(root, 'Cargo.toml'), '[package]\n');
    const antes = snapshotManifests(root);
    expect(detectManifestChanges(root, antes)).toEqual([]);
  });
});

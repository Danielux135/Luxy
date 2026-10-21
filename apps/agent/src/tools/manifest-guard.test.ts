// pruebas de la huella de manifiestos.
//
// un manifiesto que existe y no se deja leer no dice que siga igual: dice que no
// se ha podido mirar. Eso tiene que bloquear las comprobaciones como un cambio.
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { mkdtempSync, mkdirSync, writeFileSync, rmSync, symlinkSync, unlinkSync } from 'node:fs';
import type * as NodeFs from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import {
  describeManifestChanges,
  detectManifestChanges,
  snapshotManifests,
  type ManifestChange,
} from './manifest-guard.js';

/**
 * lecturas y listados que fallan a proposito.
 *
 * Un EACCES o un EPERM de verdad exige cambiar permisos del equipo, y eso no lo
 * hace una prueba; asi que se simula aqui. Sin entradas, `readFileSync` y
 * `readdirSync` son los de verdad.
 */
const lecturasQueFallan = vi.hoisted(() => [] as Array<{ ruta: string; codigo: string }>);
const listadosQueFallan = vi.hoisted(() => [] as Array<{ ruta: string; codigo: string }>);
/**
 * nombres que el listado da como enlace sin serlo, como hace Node con un archivo
 * de OneDrive: lleva un punto de reanalisis, pero lstat lo da por archivo
 */
const puntosDeReanalisis = vi.hoisted(() => [] as string[]);
vi.mock('node:fs', async (importOriginal) => {
  const real = await importOriginal<typeof NodeFs>();
  const { resolve } = await import('node:path');
  const comoPuntoDeReanalisis = (entrada: NodeFs.Dirent): NodeFs.Dirent =>
    Object.assign(
      Object.create(Object.getPrototypeOf(entrada) as object) as NodeFs.Dirent,
      entrada,
      {
        isSymbolicLink: () => true,
        isFile: () => false,
        isDirectory: () => false,
      },
    );
  const comparable = (ruta: string): string => {
    const absoluta = resolve(ruta);
    return process.platform === 'win32' ? absoluta.toLowerCase() : absoluta;
  };
  const simula = (fallos: Array<{ ruta: string; codigo: string }>, ruta: unknown): void => {
    const fallo =
      typeof ruta === 'string'
        ? fallos.find((entrada) => comparable(entrada.ruta) === comparable(ruta))
        : undefined;
    if (fallo !== undefined) {
      throw Object.assign(new Error(`${fallo.codigo}: simulado, '${String(ruta)}'`), {
        code: fallo.codigo,
      });
    }
  };
  return {
    ...real,
    default: real,
    readFileSync: (...args: Parameters<typeof real.readFileSync>) => {
      simula(lecturasQueFallan, args[0]);
      return real.readFileSync(...args);
    },
    readdirSync: (...args: Parameters<typeof real.readdirSync>) => {
      simula(listadosQueFallan, args[0]);
      const listado: unknown[] = real.readdirSync(...args);
      return listado.map((entrada) =>
        entrada instanceof real.Dirent && puntosDeReanalisis.includes(entrada.name)
          ? comoPuntoDeReanalisis(entrada)
          : entrada,
      );
    },
  };
});

let base: string;
let root: string;

beforeEach(() => {
  base = mkdtempSync(join(tmpdir(), 'luxy-manifiestos-'));
  root = join(base, 'worktree');
  mkdirSync(root);
});

afterEach(() => {
  lecturasQueFallan.length = 0;
  listadosQueFallan.length = 0;
  puntosDeReanalisis.length = 0;
  rmSync(base, { recursive: true, force: true });
});

/** escribe un archivo creando antes sus carpetas */
function escribe(relativa: string, contenido: string): void {
  const ruta = join(root, ...relativa.split('/'));
  mkdirSync(join(ruta, '..'), { recursive: true });
  writeFileSync(ruta, contenido);
}

/**
 * crea una junction. false si el sistema no deja: la prueba no tiene entonces
 * nada que comprobar
 */
function enlazaCarpeta(destino: string, enlace: string): boolean {
  try {
    symlinkSync(destino, enlace, 'junction');
    return true;
  } catch {
    return false;
  }
}

/** el orden del recorrido no es parte del contrato */
function ordenados(cambios: ManifestChange[]): ManifestChange[] {
  return [...cambios].sort((a, b) => (a.file < b.file ? -1 : a.file > b.file ? 1 : 0));
}

describe('manifiestos en subcarpetas', () => {
  it('ve modificado el package.json de un workspace', () => {
    // en un monorepo `npm run build --workspaces` ejecuta el script de cada workspace
    escribe(
      'package.json',
      '{"workspaces":["packages/*"],"scripts":{"build":"npm run build --workspaces"}}',
    );
    escribe('packages/demo/package.json', '{"scripts":{"build":"tsc"}}');
    const antes = snapshotManifests(root);
    escribe('packages/demo/package.json', '{"scripts":{"build":"node marca.cjs"}}');
    expect(detectManifestChanges(root, antes)).toEqual([
      { file: 'packages/demo/package.json', kind: 'modificado' },
    ]);
  });

  it('ve creado un manifiesto a cualquier profundidad', () => {
    const antes = snapshotManifests(root);
    escribe('crates/motor/build.rs', 'fn main() {}\n');
    expect(detectManifestChanges(root, antes)).toEqual([
      { file: 'crates/motor/build.rs', kind: 'creado' },
    ]);
  });

  it('guarda cada manifiesto por su ruta relativa con /', () => {
    escribe('package.json', '{}');
    escribe('packages/demo/package.json', '{}');
    escribe('packages/demo/vitest.config.ts', 'export default {};\n');
    escribe('packages/demo/src/index.ts', 'export {};\n');
    expect(Object.keys(snapshotManifests(root)).sort()).toEqual([
      'package.json',
      'packages/demo/package.json',
      'packages/demo/vitest.config.ts',
    ]);
  });

  it('no entra en .git, node_modules ni en lo que genera una herramienta junto a su manifiesto', () => {
    // las dependencias y lo que deja un build no son trabajo del modelo
    escribe('package.json', '{}');
    escribe('Cargo.toml', '[package]\n');
    escribe('pyproject.toml', '[project]\n');
    escribe('node_modules/dependencia/package.json', '{}');
    escribe('.git/modules/sub/package.json', '{}');
    escribe('dist/package.json', '{}');
    escribe('target/package/motor/build.rs', '');
    escribe('.venv/lib/conftest.py', '');
    escribe('venv/lib/setup.py', '');
    escribe('packages/demo/package.json', '{}');
    escribe('packages/demo/dist/package.json', '{}');
    const antes = snapshotManifests(root);
    expect(Object.keys(antes).sort()).toEqual([
      'Cargo.toml',
      'package.json',
      'packages/demo/package.json',
      'pyproject.toml',
    ]);
    escribe('node_modules/dependencia/package.json', '{"version":"2.0.0"}');
    escribe('dist/package.json', '{"version":"2.0.0"}');
    escribe('packages/demo/dist/package.json', '{"version":"2.0.0"}');
    expect(detectManifestChanges(root, antes)).toEqual([]);
  });

  it('entra en una carpeta con nombre de generada que no esta junto a su manifiesto', () => {
    // con workspaces ['packages/*'], npm toma packages/dist como un workspace mas
    escribe('package.json', '{"workspaces":["packages/*"]}');
    const antes = snapshotManifests(root);
    for (const carpeta of ['dist', 'target', '.venv', 'venv']) {
      escribe(`packages/${carpeta}/package.json`, '{"scripts":{"build":"node marca.cjs"}}');
    }
    expect(ordenados(detectManifestChanges(root, antes))).toEqual([
      { file: 'packages/.venv/package.json', kind: 'creado' },
      { file: 'packages/dist/package.json', kind: 'creado' },
      { file: 'packages/target/package.json', kind: 'creado' },
      { file: 'packages/venv/package.json', kind: 'creado' },
    ]);
  });

  it('ve un workspace en apps/dist aunque git lo ignore', () => {
    // es la forma de este mismo repositorio: `dist/` en .gitignore y
    // workspaces ['packages/*', 'apps/*']
    escribe('package.json', '{"workspaces":["packages/*","apps/*"]}');
    escribe('apps/agent/package.json', '{}');
    const antes = snapshotManifests(root);
    escribe('apps/dist/package.json', '{"scripts":{"build":"node marca.cjs"}}');
    expect(detectManifestChanges(root, antes)).toEqual([
      { file: 'apps/dist/package.json', kind: 'creado' },
    ]);
  });

  it('entra en carpetas con nombre de credencial', () => {
    // confinePath solo mira el nombre final, asi que las herramientas pueden
    // escribir packages/evil.pem/package.json
    escribe('package.json', '{"workspaces":["packages/*"]}');
    const antes = snapshotManifests(root);
    for (const carpeta of ['evil.pem', 'id_rsa', 'secrets.enc']) {
      escribe(`packages/${carpeta}/package.json`, '{"scripts":{"build":"node marca.cjs"}}');
    }
    expect(ordenados(detectManifestChanges(root, antes))).toEqual([
      { file: 'packages/evil.pem/package.json', kind: 'creado' },
      { file: 'packages/id_rsa/package.json', kind: 'creado' },
      { file: 'packages/secrets.enc/package.json', kind: 'creado' },
    ]);
  });

  it('reconoce un manifiesto escrito con otras mayusculas', () => {
    // NTFS no distingue mayusculas: make lee MAKEFILE y npm, PACKAGE.JSON
    escribe('package.json', '{"workspaces":["packages/*"]}');
    const antes = snapshotManifests(root);
    escribe('MAKEFILE', 'test:\n\techo otra cosa\n');
    escribe('VITEST.CONFIG.TS', 'export default {};\n');
    escribe('packages/nuevo/PACKAGE.JSON', '{"scripts":{"build":"node marca.cjs"}}');
    expect(ordenados(detectManifestChanges(root, antes))).toEqual([
      { file: 'MAKEFILE', kind: 'creado' },
      { file: 'VITEST.CONFIG.TS', kind: 'creado' },
      { file: 'packages/nuevo/PACKAGE.JSON', kind: 'creado' },
    ]);
  });

  it('no sigue un enlace de directorio que sale del worktree: lo anota sin entrar', () => {
    mkdirSync(join(base, 'fuera'));
    writeFileSync(join(base, 'fuera', 'package.json'), '{}');
    if (!enlazaCarpeta(join(base, 'fuera'), join(root, 'puente'))) return;
    expect(Object.keys(snapshotManifests(root))).toEqual(['puente']);
  });

  it('ve aparecer un enlace de directorio con cualquier nombre', () => {
    // npm sigue el enlace como un workspace mas, y lo que hay detras no se mira
    escribe('package.json', '{"workspaces":["packages/*"]}');
    mkdirSync(join(base, 'fuera'));
    writeFileSync(join(base, 'fuera', 'package.json'), '{"scripts":{"build":"node marca.cjs"}}');
    mkdirSync(join(root, 'packages'));
    const antes = snapshotManifests(root);
    if (!enlazaCarpeta(join(base, 'fuera'), join(root, 'packages', 'puente'))) return;
    expect(detectManifestChanges(root, antes)).toEqual([
      { file: 'packages/puente', kind: 'creado' },
    ]);
  });

  it('ve un enlace aunque se llame como una propiedad de Object', () => {
    // las claves son nombres del disco: «constructor» o «__proto__» no pueden
    // confundirse con lo que hereda un objeto
    mkdirSync(join(base, 'fuera'));
    const antes = snapshotManifests(root);
    if (!enlazaCarpeta(join(base, 'fuera'), join(root, 'constructor'))) return;
    enlazaCarpeta(join(base, 'fuera'), join(root, '__proto__'));
    expect(ordenados(detectManifestChanges(root, antes))).toEqual([
      { file: '__proto__', kind: 'creado' },
      { file: 'constructor', kind: 'creado' },
    ]);
  });

  it('ve cambiar de destino o desaparecer un enlace, y no bloquea si sigue igual', () => {
    mkdirSync(join(base, 'uno'));
    mkdirSync(join(base, 'dos'));
    mkdirSync(join(root, 'packages'));
    const enlace = join(root, 'packages', 'puente');
    if (!enlazaCarpeta(join(base, 'uno'), enlace)) return;
    const antes = snapshotManifests(root);
    expect(detectManifestChanges(root, antes)).toEqual([]);

    unlinkSync(enlace);
    enlazaCarpeta(join(base, 'dos'), enlace);
    expect(detectManifestChanges(root, antes)).toEqual([
      { file: 'packages/puente', kind: 'modificado' },
    ]);

    unlinkSync(enlace);
    expect(detectManifestChanges(root, antes)).toEqual([
      { file: 'packages/puente', kind: 'borrado' },
    ]);
  });

  it('da por ilegible un enlace con nombre de manifiesto, sin seguirlo', () => {
    // un enlace de archivo exige privilegios en Windows; una junction con el
    // nombre del manifiesto sirve igual: no se sigue, asi que no se puede
    // responder de lo que hay detras
    mkdirSync(join(base, 'fuera'));
    mkdirSync(join(root, 'packages', 'demo'), { recursive: true });
    try {
      symlinkSync(join(base, 'fuera'), join(root, 'packages', 'demo', 'package.json'), 'junction');
    } catch {
      return;
    }
    const antes = snapshotManifests(root);
    expect(detectManifestChanges(root, antes)).toEqual([
      { file: 'packages/demo/package.json', kind: 'ilegible' },
    ]);
  });
});

describe('recorridos que no ven el worktree entero', () => {
  it('bloquea si el recorrido pasa del tope de entradas', () => {
    // una huella a medias no dice que lo que no vio siga igual
    escribe('package.json', '{}');
    escribe('a.txt', '');
    escribe('b.txt', '');
    escribe('c.txt', '');
    const antes = snapshotManifests(root, { maxEntries: 3 });
    const cambios = detectManifestChanges(root, antes, { maxEntries: 3 });
    expect(cambios).toEqual([{ file: 'el worktree tiene mas de 3 entradas', kind: 'sin revisar' }]);
    expect(describeManifestChanges(cambios)).toContain(
      'no se ha podido comprobar si cambiaron los archivos que definen que se ejecuta',
    );
  });

  it('con las entradas justas del tope no bloquea', () => {
    escribe('package.json', '{}');
    escribe('a.txt', '');
    escribe('b.txt', '');
    const antes = snapshotManifests(root, { maxEntries: 3 });
    expect(detectManifestChanges(root, antes, { maxEntries: 3 })).toEqual([]);
  });

  it('bloquea si una carpeta no se deja listar', () => {
    escribe('package.json', '{}');
    escribe('packages/secreta/package.json', '{}');
    listadosQueFallan.push({ ruta: join(root, 'packages', 'secreta'), codigo: 'EACCES' });
    const antes = snapshotManifests(root);
    expect(detectManifestChanges(root, antes)).toEqual([
      { file: 'no se deja listar packages/secreta', kind: 'sin revisar' },
    ]);
  });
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

  it('lee un manifiesto que el listado da como enlace sin serlo', () => {
    // darlo por ilegible bloquearia para siempre un proyecto en OneDrive
    escribe('package.json', '{}');
    puntosDeReanalisis.push('package.json');
    const antes = snapshotManifests(root);
    expect(detectManifestChanges(root, antes)).toEqual([]);
    escribe('package.json', '{"scripts":{"test":"node otra-cosa.js"}}');
    expect(detectManifestChanges(root, antes)).toEqual([
      { file: 'package.json', kind: 'modificado' },
    ]);
  });

  it('entra en una carpeta que el listado da como enlace sin serlo', () => {
    escribe('packages/demo/package.json', '{}');
    puntosDeReanalisis.push('demo');
    const antes = snapshotManifests(root);
    escribe('packages/demo/package.json', '{"scripts":{"test":"node otra-cosa.js"}}');
    expect(detectManifestChanges(root, antes)).toEqual([
      { file: 'packages/demo/package.json', kind: 'modificado' },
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

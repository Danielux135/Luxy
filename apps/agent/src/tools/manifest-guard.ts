// proteccion del vector "npm run".
//
// EL PROBLEMA. Los comandos de comprobacion salen de config.json y pasan por una
// lista blanca, asi que el modelo no puede inventarse un comando. Pero se
// ejecutan con cwd = el worktree que el modelo acaba de editar, y `npm test`
// ejecuta lo que ponga package.json:scripts. Escribiendo un archivo, el modelo
// consigue ejecucion de codigo nativo en cuanto corren las pruebas.
//
// Lo mismo vale para Makefile (make), build.rs (cargo), conftest.py (pytest) y
// pyproject.toml.
//
// LA MITIGACION. Se toma huella de esos archivos ANTES de que el modelo trabaje.
// Si alguno cambio, los comandos de comprobacion no se ejecutan solos: hacen
// falta ojos humanos. No se bloquea la edicion -cambiar package.json es
// legitimo-, se bloquea ejecutarlo sin que nadie lo haya visto.
//
// La huella no se queda en la raiz: en un monorepo `npm run build --workspaces`
// ejecuta el package.json de cada workspace, y un vitest.workspace.ts carga la
// configuracion de cada paquete. Recorre el worktree salvo .git, node_modules y
// las salidas que una herramienta deja junto a su propio manifiesto, y anota
// cada enlace que encuentra, porque npm lo sigue como un workspace mas.
import { createHash } from 'node:crypto';
import { lstatSync, readdirSync, readFileSync, readlinkSync, type Dirent } from 'node:fs';
import { join } from 'node:path';
import { confinePath } from './confine.js';

/** archivos cuyo contenido acaba ejecutandose al lanzar una comprobacion */
export const EXECUTABLE_MANIFESTS = [
  'package.json',
  'Makefile',
  'makefile',
  'build.rs',
  'conftest.py',
  'pyproject.toml',
  'Cargo.toml',
  'pubspec.yaml',
  'vitest.config.ts',
  'vitest.workspace.ts',
  'jest.config.js',
  'jest.config.ts',
  'vite.config.ts',
  'playwright.config.ts',
  'tox.ini',
  'setup.py',
] as const;

type ManifestName = Lowercase<(typeof EXECUTABLE_MANIFESTS)[number]>;

/**
 * en minusculas: NTFS no las distingue, y make y npm cargan igual MAKEFILE o
 * PACKAGE.JSON. Donde si se distinguen, mirar de mas solo puede bloquear.
 */
const MANIFEST_NAMES: ReadonlySet<string> = new Set(
  EXECUTABLE_MANIFESTS.map((name) => name.toLowerCase()),
);

/** carpetas en las que no se entra nunca: la regla de canVisit del ejecutor */
const SKIPPED_DIRECTORIES: ReadonlySet<string> = new Set(['.git', 'node_modules']);

const PYTHON_MANIFESTS: readonly ManifestName[] = ['pyproject.toml', 'setup.py', 'tox.ini'];

/**
 * salidas de compilacion y entornos de Python, con los manifiestos junto a los
 * que se saltan. Ahi los llena un build, y vigilarlos bloquearia las pruebas
 * por lo que deja. En otro sitio son una carpeta mas: con workspaces
 * ['packages/*'], npm toma packages/dist como cualquier otro workspace.
 *
 * Solo valen manifiestos vigilados: crear uno para esconder la carpeta de al
 * lado ya cuenta como cambio.
 */
const GENERATED_DIRECTORIES: ReadonlyMap<string, readonly ManifestName[]> = new Map([
  ['dist', ['package.json']],
  ['target', ['cargo.toml']],
  ['.venv', PYTHON_MANIFESTS],
  ['venv', PYTHON_MANIFESTS],
]);

/**
 * entradas que mira una huella como mucho. El worktree de Luxy tiene unas 1.800
 * fuera de esas carpetas y se recorre en unos 30 ms, asi que el tope deja margen
 * a proyectos mucho mayores sin que una carpeta desmesurada pare al agente.
 */
const MAX_SCANNED_ENTRIES = 50_000;

export type ManifestSnapshot = Record<string, string>;

/**
 * marca de una entrada que existe y de la que no se puede responder. Un sha256
 * en hex nunca da este texto, asi que no se confunde con una huella.
 */
const UNREADABLE = 'ilegible';

/** prefijo de la huella de un enlace, que es la de su destino y no la de su contenido */
const LINK = 'enlace:';

/**
 * clave de una huella que no ha visto el worktree entero; su valor dice por que.
 * No choca con ninguna entrada: sus claves son nombres unidos con `/`, y ningun
 * nombre de archivo puede empezar por `/`.
 */
const INCOMPLETE = '/';

export interface ManifestScanOptions {
  /** entradas que se miran como mucho; las pruebas lo bajan para alcanzarlo */
  maxEntries?: number;
}

function hash(content: string): string {
  return createHash('sha256').update(content).digest('hex');
}

/** true si la carpeta ya no esta: no esconde nada, a diferencia de una ilegible */
function isGone(error: unknown): boolean {
  if (typeof error !== 'object' || error === null || !('code' in error)) return false;
  return error.code === 'ENOENT' || error.code === 'ENOTDIR';
}

/** huella de un manifiesto, o la marca de ilegible si no se puede responder de el */
function digestOf(root: string, relativePath: string, absolute: string): string {
  try {
    // el recorrido no sigue enlaces; confinePath lo confirma componente a
    // componente antes de abrir nada
    confinePath({ root, candidate: relativePath });
    return hash(readFileSync(absolute, 'utf8'));
  } catch {
    // omitirlo lo dejaria igual en las dos huellas mientras siga ilegible, y
    // su contenido podria cambiar entre una y otra sin que nadie lo viera
    return UNREADABLE;
  }
}

/** huella del destino de un enlace, sin seguirlo */
function linkDigestOf(absolute: string): string {
  try {
    return `${LINK}${hash(readlinkSync(absolute))}`;
  } catch {
    return UNREADABLE;
  }
}

type EntryKind = 'file' | 'directory' | 'link' | 'other';

/**
 * tipo de una entrada, sin seguirla. Al listar, Node da por enlace cualquier
 * punto de reanalisis, tambien un archivo de OneDrive; lstat solo lo da en los
 * enlaces simbolicos y las junctions, que son los que llevan a otra ruta.
 * null si la entrada ya no esta.
 */
function kindOf(entry: Dirent, absolute: string): EntryKind | null {
  if (!entry.isSymbolicLink()) {
    if (entry.isDirectory()) return 'directory';
    return entry.isFile() ? 'file' : 'other';
  }
  try {
    const stats = lstatSync(absolute);
    if (stats.isSymbolicLink()) return 'link';
    if (stats.isDirectory()) return 'directory';
    return stats.isFile() ? 'file' : 'other';
  } catch (error) {
    // sin saber que es, se trata como un enlace: queda anotado y no se entra
    return isGone(error) ? null : 'link';
  }
}

/** true si la carpeta es la salida de una herramienta cuyo manifiesto esta al lado */
function isGeneratedOutput(name: string, filesAlongside: ReadonlySet<string>): boolean {
  const owners = GENERATED_DIRECTORIES.get(name);
  return owners !== undefined && owners.some((owner) => filesAlongside.has(owner));
}

/**
 * huella de los manifiestos ejecutables de un worktree, a cualquier profundidad.
 *
 * la clave es la ruta relativa con `/`. Un enlace o una junction no se siguen
 * nunca: si llevan nombre de manifiesto quedan como ilegibles, porque sin
 * seguirlos no se sabe que hay detras; con cualquier otro nombre se anota su
 * destino, para que aparecer, desaparecer o cambiar de destino cuente como
 * cambio.
 */
export function snapshotManifests(
  root: string,
  options: ManifestScanOptions = {},
): ManifestSnapshot {
  const maxEntries = options.maxEntries ?? MAX_SCANNED_ENTRIES;
  // sin prototipo: las claves son nombres del disco, y un enlace llamado
  // __proto__ no se guardaria en un objeto normal
  const snapshot = Object.create(null) as ManifestSnapshot;
  // pila y no recursion: un anidamiento absurdo agotaria la pila de llamadas
  const pending: Array<{ absolute: string; relative: string }> = [{ absolute: root, relative: '' }];
  let scanned = 0;

  for (let current = pending.pop(); current !== undefined; current = pending.pop()) {
    let entries: Dirent[];
    try {
      entries = readdirSync(current.absolute, { withFileTypes: true });
    } catch (error) {
      if (isGone(error)) continue;
      // lo que no se deja listar puede esconder un manifiesto cambiado
      return { [INCOMPLETE]: `no se deja listar ${current.relative || '.'}` };
    }

    const seen: Array<{ name: string; absolute: string; kind: EntryKind }> = [];
    for (const entry of entries) {
      scanned += 1;
      // una huella parcial daria por intacto lo que no llego a ver
      if (scanned > maxEntries) {
        return { [INCOMPLETE]: `el worktree tiene mas de ${maxEntries} entradas` };
      }
      if (SKIPPED_DIRECTORIES.has(entry.name)) continue;
      const absolute = join(current.absolute, entry.name);
      const kind = kindOf(entry, absolute);
      if (kind !== null) seen.push({ name: entry.name, absolute, kind });
    }
    const filesHere = new Set(
      seen.filter((item) => item.kind === 'file').map((item) => item.name.toLowerCase()),
    );

    for (const { name, absolute, kind } of seen) {
      const relative = current.relative === '' ? name : `${current.relative}/${name}`;
      if (MANIFEST_NAMES.has(name.toLowerCase())) {
        snapshot[relative] = kind === 'file' ? digestOf(root, relative, absolute) : UNREADABLE;
      } else if (kind === 'link') {
        snapshot[relative] = linkDigestOf(absolute);
      }
      if (kind === 'directory' && !isGeneratedOutput(name, filesHere)) {
        pending.push({ absolute, relative });
      }
    }
  }
  return snapshot;
}

export interface ManifestChange {
  /** ruta relativa con `/`; con «sin revisar», la parte del worktree que no se pudo ver */
  file: string;
  kind: 'modificado' | 'creado' | 'borrado' | 'ilegible' | 'sin revisar';
}

/** compara la huella inicial con el estado actual */
export function detectManifestChanges(
  root: string,
  before: ManifestSnapshot,
  options: ManifestScanOptions = {},
): ManifestChange[] {
  const after = snapshotManifests(root, options);

  // si una de las dos huellas no vio todo, lo que falte en ella no dice nada:
  // ni que se haya borrado ni que siga igual
  const unseen = new Set<string>();
  for (const reason of [before[INCOMPLETE], after[INCOMPLETE]]) {
    if (reason !== undefined) unseen.add(reason);
  }
  if (unseen.size > 0) {
    return [...unseen].map((reason): ManifestChange => ({ file: reason, kind: 'sin revisar' }));
  }

  const changes: ManifestChange[] = [];

  // Object.hasOwn y no `in` ni el corchete a secas: «constructor» o «toString»
  // tambien son nombres de archivo, y un objeto normal ya los tiene heredados
  for (const [file, digest] of Object.entries(before)) {
    const current = Object.hasOwn(after, file) ? after[file] : undefined;
    if (current === undefined) {
      changes.push({ file, kind: 'borrado' });
    } else if (current === UNREADABLE || digest === UNREADABLE) {
      // dos marcas de ilegible coinciden como texto, pero no dicen que el
      // contenido sea el mismo: sin leerlo no se puede dar por intacto
      changes.push({ file, kind: 'ilegible' });
    } else if (current !== digest) {
      changes.push({ file, kind: 'modificado' });
    }
  }
  for (const file of Object.keys(after)) {
    if (!Object.hasOwn(before, file)) changes.push({ file, kind: 'creado' });
  }
  return changes;
}

/** mensaje para el modelo y para el usuario cuando hay cambios */
export function describeManifestChanges(changes: readonly ManifestChange[]): string {
  if (changes.some((change) => change.kind === 'sin revisar')) {
    const reasons = changes.map((change) => change.file).join(', ');
    return (
      'no se ejecutan las comprobaciones porque no se ha podido comprobar si cambiaron los ' +
      `archivos que definen que se ejecuta (${reasons}). ` +
      'Revisa el diff y lanza las pruebas tu mismo si el cambio es correcto.'
    );
  }
  const detalle = changes.map((change) => `${change.file} (${change.kind})`).join(', ');
  return (
    `no se ejecutan las comprobaciones porque han cambiado archivos que definen que se ejecuta: ${detalle}. ` +
    'Revisa el diff y lanza las pruebas tu mismo si el cambio es correcto.'
  );
}

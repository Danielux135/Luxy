// operaciones de git y gestion de worktrees aislados
import { randomUUID } from 'node:crypto';
import {
  copyFileSync,
  cpSync,
  mkdirSync,
  existsSync,
  realpathSync,
  statSync,
  unlinkSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve, sep } from 'node:path';
import { buildBranchName, isPathInside, containsTraversal } from '@luxy/shared';
import { runProcess } from './process.js';
import { worktreesDir } from './paths.js';
import { confinePath } from './tools/confine.js';

export class GitError extends Error {
  constructor(
    message: string,
    readonly hint?: string,
  ) {
    super(message);
    this.name = 'GitError';
  }
}

const GIT_TIMEOUT_MS = 120_000;

const DEFAULT_GITIGNORE = [
  '# secretos locales',
  '.env',
  '.env.*',
  '!.env.example',
  '',
  '# dependencias y salidas generadas',
  'node_modules/',
  'dist/',
  'out/',
  'build/',
  'release/',
  '',
  '# archivos temporales',
  '*.log',
  '.DS_Store',
  'Thumbs.db',
  '',
].join('\n');

/** ejecuta git con argumentos separados, nunca por shell */
async function git(
  args: string[],
  cwd: string,
  timeoutMs = GIT_TIMEOUT_MS,
): Promise<{ stdout: string; stderr: string; exitCode: number | null }> {
  const result = await runProcess({ executable: 'git', args, cwd, timeoutMs });
  return { stdout: result.stdout, stderr: result.stderr, exitCode: result.exitCode };
}

/**
 * identidad de respaldo para confirmar cuando el equipo no tiene ninguna.
 *
 * un Windows recien instalado no trae user.name ni user.email, y entonces
 * `git commit` falla con "unable to auto-detect email address". Luxy no puede
 * quedarse sin poder confirmar el trabajo del modelo por eso.
 */
const FALLBACK_IDENTITY_ARGS = [
  '-c',
  'user.name=Luxy',
  '-c',
  'user.email=luxy@local.invalid',
] as const;

/**
 * indica si git puede resolver una identidad de autor en esta ruta.
 *
 * se pregunta a git en vez de leer la configuracion a mano porque la identidad
 * puede venir de cuatro sitios distintos (variables de entorno, config local,
 * global o de sistema) y solo git conoce la precedencia real.
 */
async function hasCommitIdentity(cwd: string): Promise<boolean> {
  const result = await git(['var', 'GIT_COMMITTER_IDENT'], cwd, 20_000);
  return result.exitCode === 0;
}

/**
 * comprueba si una ruta esta dentro del arbol de trabajo de un repositorio git.
 * vale una subcarpeta: no exige que sea la raiz.
 */
export async function isGitRepository(path: string): Promise<boolean> {
  if (!existsSync(path)) return false;
  const result = await git(['rev-parse', '--is-inside-work-tree'], path, 20_000);
  return result.exitCode === 0 && result.stdout.trim() === 'true';
}

/** prepara un proyecto editable que todavía no tiene repositorio Git. */
export async function ensureGitRepository(
  path: string,
): Promise<{ initialized: boolean; createdGitignore: boolean }> {
  if (!existsSync(path)) {
    throw new GitError(
      `la carpeta del proyecto no existe: "${path}"`,
      'corrige la ruta del proyecto en Ajustes y vuelve a intentarlo',
    );
  }
  if (!statSync(path).isDirectory()) {
    throw new GitError(
      `la ruta del proyecto no es una carpeta: "${path}"`,
      'elige una carpeta de proyecto en Ajustes y vuelve a intentarlo',
    );
  }
  if (await isGitRepository(path)) return { initialized: false, createdGitignore: false };

  const gitignorePath = join(path, '.gitignore');
  const createdGitignore = !existsSync(gitignorePath);
  if (createdGitignore) writeFileSync(gitignorePath, DEFAULT_GITIGNORE, 'utf8');

  const init = await git(['init', '--initial-branch=main'], path, 60_000);
  if (init.exitCode !== 0) {
    throw new GitError(
      `no se pudo inicializar el repositorio Git: ${init.stderr.trim() || init.stdout.trim()}`,
      'comprueba que la carpeta del proyecto permite escritura',
    );
  }

  const add = await git(['add', '-A'], path, 120_000);
  if (add.exitCode !== 0) {
    throw new GitError(
      `no se pudo preparar el estado inicial de Git: ${add.stderr.trim() || add.stdout.trim()}`,
    );
  }

  const commit = await git(
    [
      // el commit de arranque lo crea Luxy, no el usuario: aqui la identidad de
      // respaldo se usa siempre, no solo cuando falta la del equipo.
      ...FALLBACK_IDENTITY_ARGS,
      '-c',
      'commit.gpgsign=false',
      '-c',
      'core.hooksPath=',
      'commit',
      '--no-verify',
      '--allow-empty',
      '-m',
      'estado inicial',
    ],
    path,
    120_000,
  );
  if (commit.exitCode !== 0) {
    throw new GitError(
      `no se pudo crear el commit inicial: ${commit.stderr.trim() || commit.stdout.trim()}`,
    );
  }

  return { initialized: true, createdGitignore };
}

/** comprueba que el repositorio tiene HEAD, es decir, algun commit */
export async function hasHead(path: string): Promise<boolean> {
  const result = await git(['rev-parse', '--verify', 'HEAD'], path, 20_000);
  return result.exitCode === 0;
}

export async function status(path: string): Promise<string> {
  const result = await git(['status', '--porcelain=v1'], path);
  return result.stdout;
}

/** lista los archivos modificados a partir de git status --porcelain */
export function parseModifiedFiles(porcelain: string): string[] {
  return porcelain
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter((line) => line.length > 0)
    // el formato es "XY ruta"; se descartan los dos caracteres de estado
    .map((line) => line.slice(2).trim())
    // los renombrados aparecen como "origen -> destino"
    .map((path) => (path.includes(' -> ') ? path.split(' -> ')[1]!.trim() : path))
    .filter((path) => path.length > 0);
}

export interface Worktree {
  path: string;
  branch: string;
  baseRepository: string;
}

/** ramas que crea Luxy: buildBranchName da "luxy/" mas id y slug en minusculas */
const LUXY_BRANCH_PATTERN = /^luxy\/[a-z0-9-]{1,180}$/;

/**
 * crea un worktree aislado dentro de la carpeta local de luxy.
 * la carpeta principal del proyecto NUNCA se toca.
 */
export async function createWorktree(
  repositoryPath: string,
  shortId: string,
  prompt: string,
  baseDirectory: string = worktreesDir(),
): Promise<Worktree> {
  if (!(await isGitRepository(repositoryPath))) {
    throw new GitError(
      `"${repositoryPath}" no es un repositorio git`,
      'inicializalo con: git init && git add -A && git commit -m "inicial"',
    );
  }
  const branch = buildBranchName(shortId, prompt);
  const folderName = `${shortId.toLowerCase()}-${Date.now()}`;
  const worktreePath = resolve(join(baseDirectory, folderName));

  // el worktree debe quedar dentro de la carpeta de luxy, sin excepcion
  if (containsTraversal(worktreePath) || !isPathInside(worktreePath, resolve(baseDirectory))) {
    throw new GitError('la ruta calculada para el worktree no es segura');
  }

  mkdirSync(baseDirectory, { recursive: true });

  const hasInitialCommit = await hasHead(repositoryPath);
  // Un repositorio vacio puede entrar en el flujo aislado: la rama huerfana
  // nace sin historia y el commit aprobado sera su primer commit.
  const worktreeArgs = hasInitialCommit
    ? ['worktree', 'add', '-b', branch, worktreePath, 'HEAD']
    : ['worktree', 'add', '--orphan', '-b', branch, worktreePath];
  const result = await git(worktreeArgs, repositoryPath, 180_000);
  if (result.exitCode !== 0) {
    throw new GitError(
      `no se pudo crear el worktree: ${result.stderr.trim() || result.stdout.trim()}`,
      'comprueba que no exista ya una rama con ese nombre',
    );
  }

  if (!hasInitialCommit) {
    // Un repositorio sin historial puede tener archivos sin seguimiento. Se
    // copian al worktree aislado para que el primer commit represente el
    // proyecto real; `.git` nunca cruza a la rama huérfana.
    cpSync(repositoryPath, worktreePath, {
      recursive: true,
      filter: (source) => source === repositoryPath || !source.split(sep).includes('.git'),
    });
  }

  return { path: worktreePath, branch, baseRepository: repositoryPath };
}

/**
 * recupera un worktree anterior sin crear otra rama ni copiar el proyecto.
 * se le exige lo mismo que a una aprobacion (verifyLuxyWorktree), porque lo que
 * se haga en el acabara confirmado o publicado desde esa misma carpeta.
 */
export async function resumeWorktree(
  repositoryPath: string,
  worktreePath: string,
  baseDirectory: string,
): Promise<Worktree> {
  if (containsTraversal(worktreePath)) {
    throw new GitError('el worktree anterior no esta dentro de la carpeta segura de Luxy');
  }
  // comparar el texto de la ruta deja pasar una junction de la base que lleve a
  // un worktree luxy/ del mismo repositorio fuera de ella, y verifyLuxyWorktree
  // lo da por bueno. Se confina en el disco y cualquier error deniega. El
  // destino resuelto queda dentro de la base AL COMPROBARLO; una carpeta o
  // un enlace puede cambiar entre la comprobacion y el uso, y el CLI trabaja
  // sobre una ruta, no sobre una carpeta ya abierta.
  let real: string;
  try {
    real = confinePath({ root: baseDirectory, candidate: worktreePath });
  } catch {
    throw new GitError('el worktree anterior no esta dentro de la carpeta segura de Luxy');
  }
  if (!existsSync(real)) {
    throw new GitError('el worktree anterior no esta dentro de la carpeta segura de Luxy');
  }
  if (!(await isGitRepository(repositoryPath))) {
    throw new GitError('el proyecto base ya no es un repositorio Git');
  }

  let verified: Worktree;
  try {
    verified = await verifyLuxyWorktree(repositoryPath, real);
  } catch (error) {
    if (!(error instanceof GitError)) throw error;
    throw new GitError(`el worktree anterior no se puede reanudar: ${error.message}`);
  }
  // se comprueba la ruta real, pero se devuelve la que llego: Studio compara por
  // texto la del trabajo con la del espacio elegido («En uso») y con las
  // descartadas, y con la base detras de una junction la real no casaria con
  // ninguna. La ruta recibida puede cruzar enlaces tambien dentro de la base:
  // se exige que su destino resuelto quede dentro al comprobarlo.
  // Se resuelve contra la base, como la resolvio confinePath: contra la carpeta
  // del proceso, una relativa seria otra carpeta que nadie ha comprobado
  return { ...verified, path: resolve(baseDirectory, worktreePath) };
}

/**
 * forma comparable de una ruta: la que da realpathSync.native, con las
 * mayusculas reales del disco y los nombres largos, comparada letra a letra.
 * Pasarla a minusculas igualaria letras que NTFS distingue, como el signo
 * Kelvin y la k (cabecera de tools/confine.ts), y una carpeta hermana del
 * worktree registrado con su mismo .git pasaria por el.
 */
function comparablePath(value: string): string {
  const absolute = resolve(value);
  try {
    return realpathSync.native(absolute);
  } catch {
    // una ruta que ya no existe se compara por su texto: si no coincide, deniega
    return absolute;
  }
}

/** ruta y rama de cada entrada de `git worktree list --porcelain`, en orden */
function parseWorktreeList(porcelain: string): Array<{ path: string; branch: string | null }> {
  const entries: Array<{ path: string; branch: string | null }> = [];
  for (const line of porcelain.split(/\r?\n/)) {
    if (line.startsWith('worktree ')) {
      entries.push({ path: line.slice('worktree '.length), branch: null });
      continue;
    }
    const last = entries.at(-1);
    if (line.startsWith('branch ') && last !== undefined) {
      last.branch = line.slice('branch '.length);
    }
  }
  return entries;
}

/**
 * carpeta comun de git (objetos, ramas y config) que usa una ruta, o null si no
 * esta en un repositorio. Desde la carpeta principal o una subcarpeta suya git
 * la da relativa a la ruta, y desde un worktree enlazado, absoluta.
 */
export async function gitCommonDirectory(path: string): Promise<string | null> {
  const result = await git(['rev-parse', '--git-common-dir'], path, 20_000);
  const value = result.stdout.trim();
  if (result.exitCode !== 0 || value.length === 0) return null;
  return comparablePath(resolve(path, value));
}

/**
 * comprueba que una ruta es la raiz de un worktree de Luxy registrado en el
 * repositorio del proyecto y devuelve su rama real. Lanza GitError si no.
 *
 * ata una aprobacion o una reanudacion al REPOSITORIO del proyecto: sin esto,
 * el permiso de un proyecto se aplicaria al worktree de otro repositorio, y
 * push o descarte actuarian sobre la rama que dijera la peticion (main, o una
 * rama del usuario). No la ata al trabajo ni al alias: un worktree preparado o
 * reutilizado lleva la rama de otro shortId, y dos alias sobre el mismo
 * repositorio (uno en la raiz y otro en una subcarpeta) ven los mismos
 * worktrees, porque git no guarda que alias creo cada uno.
 *
 * cada comprobacion lee de un sitio distinto, y ninguna cubre a otra:
 * - la carpeta comun: el .git de un worktree es un archivo de la propia carpeta
 *   y puede llevar a otro repositorio, que es donde escribirian commit y push;
 * - la rama, leida a traves de ese .git con symbolic-ref y no con rev-parse,
 *   porque en un worktree huerfano sin commits (createWorktree --orphan) HEAD
 *   todavia no resuelve y su primer commit tiene que poder aprobarse;
 * - la lista de worktrees del proyecto, que exige la raiz exacta (una
 *   subcarpeta no figura) y da la rama que el repositorio guarda para esa ruta:
 *   si no es la leida, el .git apunta a la carpeta de control de otro trabajo.
 */
export async function verifyLuxyWorktree(
  repositoryPath: string,
  worktreePath: string,
): Promise<Worktree> {
  const target = comparablePath(worktreePath);

  const [own, expected] = await Promise.all([
    gitCommonDirectory(worktreePath),
    gitCommonDirectory(repositoryPath),
  ]);
  if (expected === null) {
    throw new GitError('el proyecto no es un repositorio de git');
  }
  if (own === null) {
    throw new GitError('la carpeta no es un worktree de git');
  }
  if (own !== expected) {
    throw new GitError('la carpeta usa otro repositorio, no el del proyecto');
  }

  const head = await git(['symbolic-ref', '--quiet', '--short', 'HEAD'], worktreePath, 20_000);
  const branch = head.stdout.trim();
  if (head.exitCode !== 0 || !LUXY_BRANCH_PATTERN.test(branch)) {
    throw new GitError('la rama del worktree no es una rama de Luxy');
  }

  const listed = await git(['worktree', 'list', '--porcelain'], repositoryPath, 20_000);
  if (listed.exitCode !== 0) {
    throw new GitError('no se pudo leer la lista de worktrees del proyecto');
  }
  // la primera entrada es la carpeta principal del proyecto: es la del usuario,
  // no un worktree aislado, y ni una aprobacion ni una reanudacion la tocan
  const registered = parseWorktreeList(listed.stdout)
    .slice(1)
    .find((entry) => comparablePath(entry.path) === target);
  if (registered === undefined) {
    throw new GitError('el worktree no esta registrado en el repositorio del proyecto');
  }
  if (registered.branch !== `refs/heads/${branch}`) {
    throw new GitError('el worktree esta registrado en el proyecto con otra rama');
  }

  return { path: worktreePath, branch, baseRepository: repositoryPath };
}

/**
 * elimina un worktree. exige que no queden cambios, salvo que se fuerce
 * explicitamente tras una aprobacion del usuario.
 */
export async function removeWorktree(
  worktree: Worktree,
  options: { force: boolean },
): Promise<void> {
  const dirty = (await status(worktree.path)).trim().length > 0;
  if (dirty && !options.force) {
    throw new GitError(
      'el worktree tiene cambios sin guardar',
      'aprueba el descarte desde telegram si quieres eliminarlo',
    );
  }

  const args = ['worktree', 'remove', worktree.path];
  if (options.force) args.push('--force');
  const result = await git(args, worktree.baseRepository);
  if (result.exitCode !== 0) {
    throw new GitError(`no se pudo eliminar el worktree: ${result.stderr.trim()}`);
  }

  // la rama solo se borra si se descarto el trabajo entero
  if (options.force) {
    await git(['branch', '-D', worktree.branch], worktree.baseRepository).catch(() => undefined);
  }
}

export interface DiffSummary {
  statusPorcelain: string;
  diffStat: string;
  diff: string;
  modifiedFiles: string[];
  filesChanged: number;
}

/** ultimos mensajes de commit de la rama del worktree */
export async function gitLog(worktreePath: string, count = 5): Promise<string> {
  const result = await git(['log', `-${count}`, '--oneline'], worktreePath);
  return result.stdout;
}

/**
 * recoge el estado de una carpeta: al cerrar el trabajo, siempre sobre su
 * worktree, y desde la herramienta git_diff, cuya raiz es la carpeta del propio
 * proyecto en un trabajo sin allowEdits. el diff completo se recorta: telegram
 * no puede con diffs enormes.
 *
 * con markNewFiles, que es lo predeterminado, ESCRIBE en el indice: marca los
 * archivos nuevos con `add --intent-to-add` para que salgan en el diff. Solo
 * debe pedirse donde el indice es el de un worktree de Luxy; con false, el diff
 * deja fuera lo que no tiene seguimiento y el indice no se toca.
 */
export async function collectDiff(
  worktreePath: string,
  maxDiffBytes = 60_000,
  options: { markNewFiles?: boolean } = {},
): Promise<DiffSummary> {
  if (options.markNewFiles !== false) {
    await git(['add', '-A', '--intent-to-add'], worktreePath).catch(() => undefined);
  }

  const diffBase = (await hasHead(worktreePath)) ? ['HEAD'] : [];
  const [statusResult, statResult, diffResult] = await Promise.all([
    git(['status', '--porcelain=v1'], worktreePath),
    git(['diff', '--stat', ...diffBase], worktreePath),
    git(['diff', ...diffBase], worktreePath),
  ]);

  const modifiedFiles = parseModifiedFiles(statusResult.stdout);
  let diff = diffResult.stdout;
  if (diff.length > maxDiffBytes) {
    diff = `${diff.slice(0, maxDiffBytes)}\n\n[diff recortado: ${diff.length} bytes en total]`;
  }

  return {
    statusPorcelain: statusResult.stdout,
    diffStat: statResult.stdout.trim(),
    diff,
    modifiedFiles,
    filesChanged: modifiedFiles.length,
  };
}

/** el arbol vacio de git: lo que tiene una rama sin ningun commit */
const EMPTY_TREE = '4b825dc642cb6eb9a060e54bf8d69288fbee4904';

/**
 * la huella del estado de un worktree: el arbol de git de TODO lo que hay en
 * la carpeta, sin lo ignorado. Cambia si cambia cualquier archivo modificado,
 * nuevo o borrado. `dirty` dice si difiere del ultimo commit.
 *
 * Se calcula con un indice TEMPORAL —una copia del de verdad, para que git no
 * tenga que leer otra vez los archivos que no cambiaron—: `git add -A` sobre
 * el y `git write-tree`. El indice del worktree no se toca. Lo unico que queda
 * son los objetos de los archivos cambiados, que git recoge solo.
 *
 * POR QUE ASI, tras dos intentos que la revision del 22/10 tumbo:
 *  - el texto del diff: `runProcess` guarda solo los ultimos 200.000
 *    caracteres, y en un diff grande un cambio del principio no se veia;
 *  - la lista de `git status` y el contenido de cada archivo: `runProcess`
 *    pasa la salida por `redact()`, y una ruta que parece un secreto llegaba
 *    tapada; y un renombrado en la segunda columna descolocaba la lista.
 * Aqui la salida es un hash de 40 caracteres: ni se recorta ni se tapa.
 *
 * Null si git falla: entonces quien la usa no puede comparar.
 */
export async function worktreeFingerprint(
  worktreePath: string,
): Promise<{ fingerprint: string; dirty: boolean } | null> {
  const temporal = join(tmpdir(), `luxy-huella-${randomUUID()}`);
  try {
    const rutaIndice = await git(['rev-parse', '--git-path', 'index'], worktreePath);
    if (rutaIndice.exitCode !== 0) return null;
    const indice = resolve(worktreePath, rutaIndice.stdout.trim());
    if (existsSync(indice)) copyFileSync(indice, temporal);

    const conIndice = { GIT_INDEX_FILE: temporal };
    const add = await runProcess({
      executable: 'git',
      args: ['add', '-A'],
      cwd: worktreePath,
      timeoutMs: GIT_TIMEOUT_MS,
      extraEnv: conIndice,
    });
    if (add.exitCode !== 0) return null;
    const arbol = await runProcess({
      executable: 'git',
      args: ['write-tree'],
      cwd: worktreePath,
      timeoutMs: GIT_TIMEOUT_MS,
      extraEnv: conIndice,
    });
    const huella = arbol.stdout.trim();
    if (arbol.exitCode !== 0 || !/^[0-9a-f]{40,64}$/.test(huella)) return null;

    const head = await git(['rev-parse', '--verify', '--quiet', 'HEAD^{tree}'], worktreePath);
    const deHead = head.exitCode === 0 ? head.stdout.trim() : EMPTY_TREE;
    return { fingerprint: huella, dirty: huella !== deHead };
  } catch {
    return null;
  } finally {
    try {
      unlinkSync(temporal);
    } catch {
      // no se llego a crear, o ya no esta
    }
  }
}

/**
 * crea un commit en el worktree. solo se llama tras una aprobacion explicita.
 * el mensaje se pasa como argumento separado, nunca por shell.
 */
export async function commitWorktree(
  worktreePath: string,
  message: string,
): Promise<{ ok: boolean; output: string }> {
  const add = await git(['add', '-A'], worktreePath);
  if (add.exitCode !== 0) return { ok: false, output: add.stderr };

  // este commit es trabajo del usuario, asi que su identidad manda. La de Luxy
  // solo entra cuando el equipo no tiene ninguna, para no borrar la autoria.
  const identity = (await hasCommitIdentity(worktreePath)) ? [] : [...FALLBACK_IDENTITY_ARGS];

  const commit = await git(
    [
      ...identity,
      // se desactiva la firma para que no bloquee esperando una passphrase
      '-c',
      'commit.gpgsign=false',
      // y se anulan los hooks: viven en .git/hooks del worktree, que es
      // territorio que el modelo puede haber tocado. Un pre-commit escrito por
      // el modelo seria ejecucion de codigo justo aqui.
      '-c',
      'core.hooksPath=',
      'commit',
      '--no-verify',
      '-m',
      message,
    ],
    worktreePath,
  );
  return { ok: commit.exitCode === 0, output: `${commit.stdout}\n${commit.stderr}`.trim() };
}

/**
 * empuja la rama del worktree a su remoto.
 *
 * es la unica funcion de todo Luxy que puede publicar algo, y por eso:
 *   - el remoto y la rama se pasan explicitos, nunca salen de un modelo
 *   - se prohiben las opciones que convierten un push en otra cosa
 *   - sin hooks, por la misma razon que en el commit
 *
 * quien la llama DEBE haber comprobado antes allowPush y la doble confirmacion.
 * Esta funcion no sabe de politicas: solo ejecuta.
 */
export async function pushWorktree(
  worktreePath: string,
  branch: string,
  remote = 'origin',
): Promise<{ ok: boolean; output: string }> {
  if (!/^[a-zA-Z0-9._/-]{1,200}$/.test(branch) || branch.startsWith('-')) {
    throw new GitError(`nombre de rama no valido: ${branch}`);
  }
  if (!/^[a-zA-Z0-9._-]{1,100}$/.test(remote) || remote.startsWith('-')) {
    throw new GitError(`nombre de remoto no valido: ${remote}`);
  }

  const result = await git(
    ['-c', 'core.hooksPath=', 'push', '--no-verify', remote, `${branch}:${branch}`],
    worktreePath,
    300_000,
  );
  return { ok: result.exitCode === 0, output: `${result.stdout}
${result.stderr}`.trim() };
}

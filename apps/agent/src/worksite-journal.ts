import { randomUUID } from 'node:crypto';
import {
  closeSync, constants, fstatSync, lstatSync, openSync, readSync, readdirSync, realpathSync,
  renameSync, unlinkSync, writeFileSync,
} from 'node:fs';
import { opendir } from 'node:fs/promises';
import { basename, dirname, isAbsolute, join, relative, resolve } from 'node:path';
import { WORKSITE_LIMITS, worksiteRecordingSchema, type WorksiteRecording } from '@luxy/shared';
import { z } from 'zod';
import { gitCommonDirectory } from './git.js';
import { worktreesDir } from './paths.js';
import { confinePath } from './tools/confine.js';

export const WORKSITE_JOURNAL_RETENTION = 24;
const MAX_CANDIDATES = 64;
const GIT_POINTER_BYTES = 32 * 1024;
const prefix = 'luxy-worksite-';
const uuid = z.string().uuid().transform((id) => id.toLowerCase());
const envelope = z.object({ jobId: uuid, recording: worksiteRecordingSchema }).strict();
const absolute = z.string().refine((path) => isAbsolute(path) && !path.split(/[\\/]/).includes('..'), 'Se requiere una ruta absoluta sin retrocesos.');
const lookup = z.object({
  worktreesDirectory: absolute, repositoryPath: absolute, jobId: uuid,
  shortId: z.string().regex(/^[a-z0-9][a-z0-9-]{0,63}$/i), worktreePath: absolute.optional(),
}).strict();
type Lookup = z.input<typeof lookup>;
const absent = (error: unknown): boolean => error instanceof Error && 'code' in error && error.code === 'ENOENT';

function unsafe(): never { throw Error('El directorio administrativo Git no pertenece a este worktree de Luxy.'); }

function directDirectory(path: string): string {
  const stat = lstatSync(path);
  if (!stat.isDirectory() || stat.isSymbolicLink()) unsafe();
  return realpathSync.native(path);
}

function readLimited(file: string, limit: number): string {
  const before = lstatSync(file);
  if (!before.isFile() || before.nlink !== 1) unsafe();
  const fd = openSync(file, constants.O_RDONLY | (constants.O_NOFOLLOW ?? 0));
  try {
    const stat = fstatSync(fd);
    if (!stat.isFile() || stat.nlink !== 1 || stat.dev !== before.dev || stat.ino !== before.ino) unsafe();
    if (stat.size > limit) throw Error('El archivo de la grabación supera el límite de lectura.');
    const buffer = Buffer.alloc(stat.size + 1);
    let count = 0;
    while (count < buffer.length) {
      const read = readSync(fd, buffer, count, buffer.length - count, count);
      if (read === 0) break;
      count += read;
    }
    if (count !== stat.size) throw Error('El archivo cambió durante su lectura.');
    try { return new TextDecoder('utf-8', { fatal: true, ignoreBOM: true }).decode(buffer.subarray(0, count)); }
    catch { throw Error('El archivo de la grabación contiene texto UTF-8 dañado.'); }
  } finally { closeSync(fd); }
}

/** el proyecto puede apuntar a una subcarpeta o a otro worktree del mismo repositorio. */
async function adminRoot(project: string): Promise<string> {
  const dot = join(project, '.git');
  const dir = lstatSync(dot, { throwIfNoEntry: false });
  if (dir?.isSymbolicLink()) unsafe();
  const common = dir?.isDirectory() ? directDirectory(dot) : await gitCommonDirectory(project);
  if (!common) throw Error('El proyecto no es un repositorio Git.');
  return join(realpathSync.native(common), 'worktrees');
}

function pointerPath(file: string, gitFile = false): string {
  const value = readLimited(file, GIT_POINTER_BYTES).replace(/\r?\n$/, '');
  if (value.includes(String.fromCharCode(0))) unsafe();
  const parsed = (gitFile ? /^gitdir: ([^\r\n]+)$/ : /^([^\r\n]+)$/).exec(value);
  if (!parsed?.[1]) unsafe();
  return resolve(dirname(file), parsed[1]);
}

function checkTreeLocation(base: string, tree: string): void {
  if (relative(base, dirname(tree)) !== '' && relative(realpathSync.native(base), dirname(tree)) !== '') unsafe();
}

function checkedAdmin(base: string, tree: string, root: string): string {
  checkTreeLocation(base, tree);
  const safeTree = confinePath({ root: base, candidate: tree });
  if (dirname(safeTree) !== realpathSync.native(base) || directDirectory(tree) !== safeTree) unsafe();
  const worktreeGit = join(safeTree, '.git');
  const requested = pointerPath(worktreeGit, true);
  // se descarta una ruta ajena antes de resolver su destino, incluso si fuese una ruta de red.
  if (relative(root, dirname(requested)) !== '') unsafe();
  const registrations = directDirectory(root);
  if (registrations !== root) unsafe();
  const admin = directDirectory(join(registrations, basename(requested)));
  if (dirname(admin) !== registrations || realpathSync.native(requested) !== admin) unsafe();
  const backlink = pointerPath(join(admin, 'gitdir'));
  if (relative(worktreeGit, backlink) !== '' || realpathSync.native(backlink) !== realpathSync.native(worktreeGit)) unsafe();
  const common = pointerPath(join(admin, 'commondir'));
  if (relative(dirname(root), common) !== '' || realpathSync.native(common) !== dirname(registrations)) unsafe();
  return admin;
}

function journalName(jobId: string): string { return prefix + jobId + '.json'; }

function retention(directory: string, current: string): void {
  const others = readdirSync(directory, { withFileTypes: true })
    .filter((entry) => entry.name !== current && entry.isFile() && entry.name.startsWith(prefix) &&
      entry.name.endsWith('.json') && uuid.safeParse(entry.name.substring(prefix.length, entry.name.length - 5)).success)
    .map((entry) => ({ name: entry.name, stat: lstatSync(join(directory, entry.name)) }))
    .filter(({ stat }) => stat.isFile() && stat.nlink === 1)
    .sort((a, b) => b.stat.mtimeMs - a.stat.mtimeMs || a.name.localeCompare(b.name));
  for (const { name } of others.slice(WORKSITE_JOURNAL_RETENTION - 1)) unlinkSync(join(directory, name));
}

/** Git retira estos archivos al descartar el worktree. Si se reutiliza, conserva sus diarios más recientes. */
export async function openWorksiteJournal(worktreePath: string, jobId: string, repositoryPath?: string, worktreesDirectory = worktreesDir()) {
  const id = uuid.parse(jobId);
  const project = absolute.parse(repositoryPath);
  const tree = absolute.parse(worktreePath);
  const base = absolute.parse(worktreesDirectory);
  const root = await adminRoot(project);
  const initial = checkedAdmin(base, tree, root);
  const identity = lstatSync(initial);
  const fileName = journalName(id);
  return {
    async save(recording: WorksiteRecording): Promise<void> {
      const content = JSON.stringify(envelope.parse({ jobId: id, recording }));
      if (Buffer.byteLength(content) > WORKSITE_LIMITS.bytes) throw Error('La grabación supera el límite por trabajo.');
      // un descarte mientras el proveedor esperaba no vuelve a crear la carpeta.
      const directory = checkedAdmin(base, tree, root);
      const current = lstatSync(directory);
      if (directory !== initial || current.dev !== identity.dev || current.ino !== identity.ino) unsafe();
      const file = join(directory, fileName);
      const previous = lstatSync(file, { throwIfNoEntry: false });
      if (previous && (!previous.isFile() || previous.nlink !== 1)) unsafe();
      const temp = join(directory, fileName + '.' + randomUUID() + '.tmp');
      const fd = openSync(temp, 'wx', 0o600);
      try {
        try { writeFileSync(fd, content, 'utf8'); } finally { closeSync(fd); }
        renameSync(temp, file);
      } catch (error) {
        try { unlinkSync(temp); } catch (cleanup) { if (!absent(cleanup)) throw new AggregateError([error, cleanup], 'No se pudo retirar la escritura temporal.'); }
        throw error;
      }
      retention(directory, fileName);
    },
  };
}

export function decodeWorksiteJournal(text: string, id: string): WorksiteRecording {
  if (Buffer.byteLength(text) > WORKSITE_LIMITS.bytes) throw Error('La grabación supera el límite por trabajo.');
  try {
    const parsed = envelope.parse(JSON.parse(text));
    if (parsed.jobId !== id) throw Error();
    return parsed.recording;
  } catch { throw Error('La grabación local está dañada o pertenece a otro trabajo.'); }
}

function readOne(base: string, tree: string, root: string, id: string): WorksiteRecording | null {
  if (!lstatSync(tree, { throwIfNoEntry: false })) return null;
  const file = join(checkedAdmin(base, tree, root), journalName(id));
  if (!lstatSync(file, { throwIfNoEntry: false })) return null;
  return decodeWorksiteJournal(readLimited(file, WORKSITE_LIMITS.bytes), id);
}

/** la papelera necesita todos los UUID del worktree compartido antes de que Git lo retire. */
export async function archiveWorksiteJournals(worktreesDirectory: string, repositoryPath: string, worktreePath: string) {
  const directory = checkedAdmin(absolute.parse(worktreesDirectory), absolute.parse(worktreePath), await adminRoot(absolute.parse(repositoryPath)));
  const snapshots: { jobId: string; bytes: Buffer }[] = [];
  for (const name of readdirSync(directory).sort()) {
    if (!name.startsWith(prefix) || !name.endsWith('.json')) continue;
    const id = uuid.safeParse(name.substring(prefix.length, name.length - 5));
    if (!id.success || journalName(id.data) !== name) continue;
    if (snapshots.length >= WORKSITE_JOURNAL_RETENTION) throw Error('Hay más grabaciones de las que admite una copia de este worktree.');
    const text = readLimited(join(directory, name), WORKSITE_LIMITS.bytes);
    decodeWorksiteJournal(text, id.data);
    snapshots.push({ jobId: id.data, bytes: Buffer.from(text, 'utf8') });
  }
  return snapshots;
}

export async function readWorksiteJournal(input: Lookup): Promise<WorksiteRecording | null> {
  const { worktreesDirectory: base, repositoryPath, jobId, shortId, worktreePath } = lookup.parse(input);
  if (!lstatSync(base, { throwIfNoEntry: false })) return null;
  if (worktreePath) {
    checkTreeLocation(base, worktreePath);
    if (!lstatSync(worktreePath, { throwIfNoEntry: false })) return null;
    return readOne(base, worktreePath, await adminRoot(repositoryPath), jobId);
  }
  const prefixOfJob = shortId.toLowerCase() + '-';
  let inspected = 0, root: string | undefined;
  let issue: unknown;
  for await (const entry of await opendir(base)) {
    if (!entry.name.toLowerCase().startsWith(prefixOfJob) || !entry.isDirectory()) continue;
    if (++inspected > MAX_CANDIDATES) throw Error('La búsqueda local alcanzó el límite de carpetas con este identificador. Abre el trabajo con su ruta de worktree.');
    try {
      root ??= await adminRoot(repositoryPath);
      const result = readOne(base, join(base, entry.name), root, jobId);
      if (result) return result;
    } catch (error) { issue ??= error; }
  }
  if (issue) throw issue;
  return null;
}

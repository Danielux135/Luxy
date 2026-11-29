import { createHash, randomUUID } from 'node:crypto';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import {
  lstat,
  mkdir,
  mkdtemp,
  readFile,
  readdir,
  realpath,
  rename,
  rm,
  writeFile,
} from 'node:fs/promises';
import { basename, dirname, join, relative, resolve, sep } from 'node:path';
import { verifyLuxyWorktree } from '@luxy/agent/dist/git.js';
import type { studioJobActionResponseSchema, StudioJob } from '@luxy/shared';
import { z } from 'zod';
import { resolveWorktreeDirectory } from '../worktree-directory.js';
import type { HandlerContext } from '../ipc/handlers.js';
import { ContentTrash } from './content-trash.js';
import { VaultError } from './vault-service.js';
import { withTrashSession, type TrashContext } from './trash-session.js';
import { captureWorksiteBackup, checkedWorksiteBlobs, journalRefs, recoverWorksiteFiles } from './worksite-trash.js';

const run = promisify(execFile);
const item = z.object({
  name: z.string().min(1),
  digest: z
    .string()
    .regex(/^[a-f0-9]{64}$/)
    .nullable(),
});
const backup = z.object({
  jobId: z.string().uuid(),
  files: z.array(item),
  journals: journalRefs.optional(),
  staged: z
    .string()
    .regex(/^[a-f0-9]{64}$/)
    .optional(),
});
type Entry = z.infer<typeof item>;
const sha = (data: Buffer | string): string => createHash('sha256').update(data).digest('hex');
const moving = new Set<string>();

function component(name: string): boolean {
  return (
    !!name &&
    Array.from(name).every((c) => c.charCodeAt(0) >= 32) &&
    !/[<>:"/\\|?*]/.test(name) &&
    !/[. ]$/.test(name) &&
    !/^\.git$/i.test(name) &&
    !/^(con|prn|aux|nul|com[1-9]|lpt[1-9])(\.|$)/i.test(name)
  );
}

async function capture(
  path: string,
  keepBytes: boolean,
): Promise<{ files: Entry[]; blobs: Buffer[] }> {
  const files: Entry[] = [];
  const blobs: Buffer[] = [];
  const root = await realpath(path);
  async function walk(relativeName: string): Promise<void> {
    for (const name of (await readdir(join(path, relativeName))).sort()) {
      if (relativeName === '' && name === '.git') continue;
      if (!component(name))
        throw new VaultError(
          'El trabajo contiene una ruta que Luxy no puede recuperar de forma segura.',
        );
      const entry = relativeName ? relativeName + '/' + name : name;
      const full = join(path, entry);
      const stat = await lstat(full);
      if (stat.isSymbolicLink() || (await realpath(full)) !== join(root, entry)) {
        throw new VaultError('El trabajo contiene un enlace. Se conserva la carpeta original.');
      }
      if (stat.isDirectory()) {
        files.push({ name: entry, digest: null });
        await walk(entry);
      } else if (stat.isFile()) {
        const bytes = await readFile(full);
        files.push({ name: entry, digest: sha(bytes) });
        if (keepBytes) blobs.push(bytes);
      } else
        throw new VaultError(
          'El trabajo contiene un archivo especial. Se conserva la carpeta original.',
        );
    }
  }
  await walk('');
  return { files, blobs };
}

async function stagedChanges(directory: string): Promise<Buffer> {
  const result = await run(
    'git',
    ['diff', '--cached', '--binary', '--full-index', '--no-ext-diff', '--no-textconv', '--'],
    {
      cwd: directory,
      windowsHide: true,
      encoding: 'buffer',
      maxBuffer: 64 * 1024 * 1024,
      timeout: 60_000,
    },
  );
  return result.stdout;
}

export async function trashWorktree(
  context: HandlerContext,
  access: TrashContext,
  job: StudioJob,
): Promise<z.infer<typeof studioJobActionResponseSchema>> {
  access.accounts.personalTrashToken();
  const config = context.configStore.load();
  const project = config?.projects[job.projectAlias];
  const candidate = job.metadata['worktreePath'];
  const owningMachine = job.claimedBy;
  if (
    !project ||
    !config?.machineId ||
    config.machineId !== owningMachine ||
    typeof candidate !== 'string'
  ) {
    throw new VaultError(
      'Abre Trabajos en el equipo que guarda los archivos para moverlos a la papelera.',
    );
  }
  const directory = resolveWorktreeDirectory(candidate, context.worktreesDirectory);
  if (directory === (await realpath(context.worktreesDirectory)) || moving.has(directory)) {
    throw new VaultError('Esta carpeta de trabajo no está disponible.');
  }
  moving.add(directory);
  try {
    const verified = await verifyLuxyWorktree(project.path, directory);
    if (job.metadata['branch'] !== verified.branch)
      throw new VaultError('La rama ha cambiado. Actualiza el trabajo.');
    const original = await capture(directory, true);
    const staged = await stagedChanges(directory);
    const journals = await captureWorksiteBackup(context.worktreesDirectory, project.path, directory);
    const itemId = await new ContentTrash(access).save(
      'worktree',
      'Archivos de ' + job.shortId,
      { jobId: job.id, files: original.files, ...(staged.length ? { staged: sha(staged) } : {}),
        ...(journals.refs.length ? { journals: journals.refs } : {}) },
      [...original.blobs, ...(staged.length ? [staged] : []), ...journals.blobs],
      sha('worktree:' + job.id),
    );
    const parked = join(dirname(directory), '.luxy-papelera-' + randomUUID());
    const git = (...args: string[]) =>
      run('git', args, { cwd: verified.baseRepository, windowsHide: true, timeout: 60_000 });
    await git('worktree', 'move', '--', directory, parked);
    try {
      const parkedJournals = await captureWorksiteBackup(context.worktreesDirectory, project.path, parked);
      if (
        JSON.stringify((await capture(parked, false)).files) !== JSON.stringify(original.files) ||
        JSON.stringify(parkedJournals.refs) !== JSON.stringify(journals.refs) ||
        !(await stagedChanges(parked)).equals(staged)
      ) {
        throw new VaultError('Los archivos o sus grabaciones cambiaron durante la copia. Se conserva el trabajo.');
      }
      await withTrashSession(access, async ({ post }) =>
        z.object({ status: z.literal('discarded'), jobId: z.literal(job.id) }).parse(
          await post('/api/studio/jobs/' + job.id + '/discard-backed', {
            itemId,
            confirmed: true,
          }),
        ),
      );
      await git('worktree', 'remove', '--force', '--', parked);
      return { approvalId: itemId, job };
    } catch (error) {
      await git('worktree', 'move', '--', parked, directory);
      throw error;
    }
  } finally {
    moving.delete(directory);
  }
}

export async function restoreWorktree(
  artifacts: string,
  manifest: unknown,
  blobs: Buffer[],
  checkLive: () => void = () => undefined,
): Promise<void> {
  checkLive();
  const { jobId, files, staged, journals = [] } = backup.parse(manifest);
  const fileCount = files.filter((entry) => entry.digest !== null).length;
  const dataCount = fileCount + (staged ? 1 : 0);
  if (blobs.length !== dataCount + journals.length) throw new VaultError('La lista de archivos no coincide con la copia.');
  const evidence = checkedWorksiteBlobs(journals, blobs.slice(dataCount));
  const root = resolve(artifacts);
  await mkdir(root, { recursive: true });
  const parent = join(root, jobId);
  await mkdir(parent, { recursive: true });
  if (relative(await realpath(root), await realpath(parent)) !== jobId)
    throw new VaultError('La carpeta de artefactos no es segura.');
  if (staged) {
    const bytes = blobs[fileCount];
    if (!bytes || sha(bytes) !== staged)
      throw new VaultError('Los cambios preparados están incompletos.');
    checkLive();
    const patchFile = join(parent, 'Cambios preparados.patch');
    try {
      await writeFile(patchFile, bytes, { flag: 'wx', flush: true });
    } catch (error) {
      if (
        (error as NodeJS.ErrnoException).code !== 'EEXIST' ||
        !(await lstat(patchFile)).isFile() ||
        (await realpath(patchFile)) !== join(await realpath(parent), 'Cambios preparados.patch') ||
        !(await readFile(patchFile)).equals(bytes)
      )
        throw new VaultError('Ya hay otra copia de los cambios preparados.');
    }
  }
  const dest = join(parent, 'Archivos recuperados');
  if (
    await lstat(dest).catch((err: NodeJS.ErrnoException) =>
      err.code === 'ENOENT' ? null : Promise.reject(err),
    )
  ) {
    if (
      (await realpath(dest)) === join(await realpath(parent), basename(dest)) &&
      JSON.stringify((await capture(dest, false)).files) === JSON.stringify(files)
    ) {
      await recoverWorksiteFiles(parent, evidence, checkLive);
      return;
    }
    throw new VaultError(
      'Ya hay otros archivos recuperados en este trabajo. Se conserva la copia en la papelera.',
    );
  }
  const stage = await mkdtemp(join(parent, '.recuperando-'));
  try {
    let index = 0;
    for (const entry of files) {
      checkLive();
      if (!entry.name.split('/').every(component))
        throw new VaultError('La copia contiene una ruta no válida.');
      const file = join(stage, ...entry.name.split('/'));
      if (!file.startsWith(stage + sep))
        throw new VaultError('La copia contiene una ruta externa.');
      if (entry.digest === null) await mkdir(file);
      else {
        const bytes = blobs[index++];
        if (!bytes || sha(bytes) !== entry.digest)
          throw new VaultError('Faltan datos en la copia del trabajo.');
        await writeFile(file, bytes, { flag: 'wx', flush: true });
      }
    }
    if (index !== fileCount)
      throw new VaultError('La lista de archivos no coincide con la copia.');
    checkLive();
    await rename(stage, dest);
    await recoverWorksiteFiles(parent, evidence, checkLive);
  } finally {
    await rm(stage, { recursive: true, force: true });
  }
}

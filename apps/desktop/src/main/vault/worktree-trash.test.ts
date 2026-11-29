import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { openWorksiteJournal } from '@luxy/agent/dist/worksite-journal.js';
import { existsSync } from 'node:fs';
import { mkdtemp, mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { StudioJob } from '@luxy/shared';
import { afterEach, expect, it, vi } from 'vitest';
import type { HandlerContext } from '../ipc/handlers.js';
import { restoreWorktree, trashWorktree } from './worktree-trash.js';
import { ContentTrash } from './content-trash.js';
import type { TrashContext } from './trash-session.js';

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});
it('salva bytes, archivos sin seguimiento y carpetas vacías antes de retirar el trabajo, y los recupera en otro destino', async () => {
  const root = await mkdtemp(join(tmpdir(), 'luxy-worktree-trash-test-'));
  try {
    const repo = join(root, 'repo');
    const trees = join(root, 'trees');
    const tree = join(trees, 'prueba');
    await mkdir(repo);
    await mkdir(trees);
    const git = (...args: string[]) =>
      execFileSync('git', args, { cwd: repo, windowsHide: true, stdio: 'pipe' });
    git('init');
    git(
      '-c',
      'user.name=Luxy',
      '-c',
      'user.email=prueba@example.test',
      'commit',
      '--allow-empty',
      '-m',
      'base',
    );
    git('worktree', 'add', '-b', 'luxy/prueba', tree);
    await mkdir(join(tree, 'vacía'));
    await writeFile(join(tree, 'foto.bin'), Buffer.from([0, 255, 8, 4]));
    await writeFile(join(tree, 'cambios.txt'), 'contenido preparado');
    execFileSync('git', ['add', '--', 'cambios.txt'], { cwd: tree, windowsHide: true });
    await writeFile(join(tree, 'cambios.txt'), 'contenido posterior');
    const jobId = '55555555-5555-4555-8555-555555555555';
    const earlierJob = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
    const firstRecording = { version: 1 as const, limited: false, catalog: ['cambios.txt'], catalogOmitted: 0, frames: [] };
    const journal = await openWorksiteJournal(tree, jobId, repo, trees);
    await journal.save(firstRecording);
    await (await openWorksiteJournal(tree, earlierJob, repo, trees)).save(firstRecording);
    const job = {
      id: jobId,
      projectAlias: 'p',
      shortId: 'prueba',
      claimedBy: 'máquina',
      metadata: { worktreePath: tree, branch: 'luxy/prueba' },
    } as unknown as StudioJob;
    const ctx = {
      configStore: { load: () => ({ machineId: 'máquina', projects: { p: { path: repo } } }) },
      worktreesDirectory: trees,
    } as unknown as HandlerContext;
    const access = {
      gatewayUrl: 'https://gateway.example',
      accounts: { personalTrashToken: () => 'session' },
      machineToken: () => 'machine',
      vault: { onLock: () => () => undefined, onUnlock: () => () => undefined },
    } as unknown as TrashContext;
    let saved: unknown;
    let files: Buffer[] = [];
    let changeDuringBackup = true;
    const id = '99999999-9999-4999-8999-999999999999';
    const store = vi
      .spyOn(ContentTrash.prototype, 'save')
      .mockImplementation(async (kind, _title, manifest, blobs, binding) => {
        expect(existsSync(tree)).toBe(true);
        expect(kind).toBe('worktree');
        expect(binding).toBe(
          createHash('sha256')
            .update('worktree:' + jobId)
            .digest('hex'),
        );
        saved = manifest;
        files = [...(blobs ?? [])];
        if (changeDuringBackup) {
          changeDuringBackup = false;
          await journal.save({ ...firstRecording, limited: true });
        }
        return id;
      });
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => Response.json({ status: 'discarded', jobId })),
    );
    await expect(
      trashWorktree(ctx, access, { ...job, targetMachineId: job.claimedBy, claimedBy: null }),
    ).rejects.toThrow('equipo');
    expect(store).not.toHaveBeenCalled();
    expect(existsSync(tree)).toBe(true);
    await expect(trashWorktree(ctx, access, job)).rejects.toThrow('grabaciones cambiaron');
    expect(fetch).not.toHaveBeenCalled();
    expect(existsSync(tree)).toBe(true);
    await trashWorktree(ctx, access, job);
    expect(existsSync(tree)).toBe(false);
    expect(store).toHaveBeenCalledTimes(2);
    const artifacts = join(root, 'segundo-pc');
    await restoreWorktree(artifacts, saved, files);
    const dest = join(artifacts, jobId, 'Archivos recuperados');
    expect(await readFile(join(dest, 'foto.bin'))).toEqual(Buffer.from([0, 255, 8, 4]));
    expect(existsSync(join(dest, 'vacía'))).toBe(true);
    expect(await readFile(join(dest, 'cambios.txt'), 'utf8')).toBe('contenido posterior');
    expect(await readFile(join(artifacts, jobId, 'Cambios preparados.patch'), 'utf8')).toContain(
      'contenido preparado',
    );
    const journalFile = join(artifacts, jobId, 'Grabaciones de obra', jobId + '.json');
    expect(JSON.parse(await readFile(journalFile, 'utf8'))).toEqual({ jobId, recording: { ...firstRecording, limited: true } });
    expect(JSON.parse(await readFile(join(artifacts, jobId, 'Grabaciones de obra', earlierJob + '.json'), 'utf8'))).toEqual({
      jobId: earlierJob, recording: firstRecording,
    });
    expect(existsSync(join(dest, 'Grabaciones de obra'))).toBe(false);
    expect(existsSync(tree)).toBe(false);
    await restoreWorktree(artifacts, saved, files);
    const originalJournal = await readFile(journalFile);
    await writeFile(journalFile, 'edición posterior');
    await expect(restoreWorktree(artifacts, saved, files)).rejects.toThrow('otras grabaciones');
    expect(await readFile(journalFile, 'utf8')).toBe('edición posterior');
    await writeFile(journalFile, originalJournal);
    await writeFile(join(dest, 'foto.bin'), 'una versión nueva');
    await expect(restoreWorktree(artifacts, saved, files)).rejects.toThrow('otros archivos');
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

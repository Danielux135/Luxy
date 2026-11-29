// recorre los enlaces administrativos y la retirada de un worktree de Git real, además del formato del diario.
import { randomUUID } from 'node:crypto';
import {
  existsSync, linkSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, renameSync, rmSync,
  symlinkSync, unlinkSync, utimesSync, writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { WORKSITE_LIMITS, type WorksiteRecording } from '@luxy/shared';
import { createWorktree, ensureGitRepository, removeWorktree, status } from './git.js';
import { openWorksiteJournal, readWorksiteJournal } from './worksite-journal.js';

let temp: string, base: string, project: string, tree: string, admin: string, id: string;
const short = 'LUX-TEST';
const recording: WorksiteRecording = { version: 1, catalog: ['src/main.ts'], catalogOmitted: 0, frames: [], limited: false };
function fileFor(jobId: string): string { return join(admin, 'luxy-worksite-' + jobId + '.json'); }
function fakeTree() {
  mkdirSync(tree, { recursive: true }); mkdirSync(admin, { recursive: true });
  writeFileSync(join(tree, '.git'), 'gitdir: ' + admin + '\n');
  writeFileSync(join(admin, 'gitdir'), join(tree, '.git') + '\n');
  writeFileSync(join(admin, 'commondir'), '../..\n');
}
function reader(worktreePath?: string, jobId = id) {
  return readWorksiteJournal({ repositoryPath: project, worktreesDirectory: base, jobId, shortId: short,
    ...(worktreePath ? { worktreePath } : {}) });
}
function writer(jobId = id) { return openWorksiteJournal(tree, jobId, project, base); }
beforeEach(() => {
  temp = mkdtempSync(join(tmpdir(), 'luxy-obra-'));
  base = join(temp, 'worktrees'); project = join(temp, 'project'); tree = join(base, 'lux-test-100');
  admin = join(project, '.git', 'worktrees', 'lux-test-100'); id = randomUUID();
});
afterEach(() => rmSync(temp, { recursive: true, force: true }));

describe('diario local de la obra', () => {
  it('Git no ve cambios en el árbol y al retirarlo elimina el diario', async () => {
    mkdirSync(project); writeFileSync(join(project, 'README.md'), 'ejemplo');
    await ensureGitRepository(project);
    const worktree = await createWorktree(project, short, 'ejemplo', base);
    const journal = await openWorksiteJournal(worktree.path, id, project, base);
    expect(await reader()).toBeNull();
    await journal.save(recording);
    expect(await status(worktree.path)).toBe('');
    expect(await reader()).toEqual(recording);
    await removeWorktree(worktree, { force: false });
    expect(await reader(worktree.path)).toBeNull();
    expect(await reader()).toBeNull();
    await expect(journal.save(recording)).rejects.toThrow();
    expect(existsSync(worktree.path)).toBe(false);
  }, 30_000);

  it('distingue los UUID en un worktree reutilizado y busca sólo el prefijo solicitado si falta la ruta', async () => {
    fakeTree(); const second = randomUUID();
    const other: WorksiteRecording = { ...recording, limited: true };
    await (await writer()).save(recording); await (await writer(second)).save(other);
    expect(await reader(tree, second)).toEqual(other);
    expect(await reader(tree)).toEqual(recording);
    const input = { worktreesDirectory: base, repositoryPath: project, jobId: second, shortId: 'LUX-OTRO' };
    expect(await readWorksiteJournal(input)).toBeNull();
    expect(await readWorksiteJournal({ ...input, worktreePath: tree })).toEqual(other);
    expect(await reader(tree, randomUUID())).toBeNull();
    await expect(writer('../otra-carpeta')).rejects.toThrow();
  });

  it('rechaza otro proyecto, un puntero Git ajeno, una vuelta incorrecta y una junction', async () => {
    fakeTree(); const journal = await writer();
    const other = join(temp, 'other'); mkdirSync(join(other, '.git'), { recursive: true });
    await expect(openWorksiteJournal(tree, id, other, base)).rejects.toThrow();
    const alias = join(base, 'alias'); symlinkSync(tree, alias, 'junction');
    await expect(openWorksiteJournal(alias, id, project, base)).rejects.toThrow();
    writeFileSync(join(admin, 'gitdir'), join(temp, 'other', '.git'));
    await expect(journal.save(recording)).rejects.toThrow();
    writeFileSync(join(admin, 'gitdir'), join(tree, '.git'));
    writeFileSync(join(admin, 'commondir'), other);
    await expect(reader(tree)).rejects.toThrow();
    writeFileSync(join(admin, 'commondir'), '../..');
    writeFileSync(join(tree, '.git'), 'gitdir: ' + other);
    await expect(journal.save(recording)).rejects.toThrow();
    expect(readdirSync(other)).toEqual(['.git']);
  });

  it('un enlace en la carpeta administrativa no redirige una escritura', async () => {
    fakeTree(); const journal = await writer();
    const outside = join(temp, 'fuera'); renameSync(admin, outside); symlinkSync(outside, admin, 'junction');
    await expect(journal.save(recording)).rejects.toThrow();
    await expect(reader(tree)).rejects.toThrow();
    expect(readdirSync(outside).sort()).toEqual(['commondir', 'gitdir']);
  });

  it('rechaza hardlinks, un registro dañado y un UUID que no coincide con el nombre', async () => {
    fakeTree(); const journal = await writer();
    await journal.save(recording);
    const file = fileFor(id);
    const other = join(temp, 'original'); writeFileSync(other, 'intacto');
    unlinkSync(file); linkSync(other, file);
    await expect(reader(tree)).rejects.toThrow(); await expect(journal.save(recording)).rejects.toThrow();
    expect(readFileSync(other, 'utf8')).toBe('intacto');
    unlinkSync(file); writeFileSync(file, '{');
    await expect(reader(tree)).rejects.toThrow('dañada');
    writeFileSync(file, JSON.stringify({ jobId: randomUUID(), recording }));
    await expect(reader(tree)).rejects.toThrow('otro trabajo');
    writeFileSync(file, Buffer.from([0xff]));
    await expect(reader(tree)).rejects.toThrow('UTF-8');
  });

  it('lee y guarda un MiB exacto y rechaza el byte que lo excede sin reemplazar el diario válido', async () => {
    fakeTree(); const journal = await writer();
    const frames = Array.from({ length: 12 }, () => ({ kind: 'edit' as const, label: 'Edición', at: '2026-01-01T00:00:00Z',
      changes: Array.from({ length: WORKSITE_LIMITS.changes }, () => ({ path: 'src/main.ts', patch: '', added: 1, removed: 0 })) }));
    const large: WorksiteRecording = { ...recording, frames };
    let left = WORKSITE_LIMITS.bytes - Buffer.byteLength(JSON.stringify({ jobId: id, recording: large }));
    for (const frame of frames) for (const change of frame.changes) {
      const size = Math.min(WORKSITE_LIMITS.patch, left); change.patch = 'a'.repeat(size); left -= size;
    }
    expect(left).toBe(0);
    await journal.save(large); expect((await reader(tree))?.frames).toHaveLength(frames.length);
    const file = fileFor(id);
    expect(readFileSync(file).length).toBe(WORKSITE_LIMITS.bytes);
    const last = frames[frames.length - 1]!.changes;
    last[last.length - 1]!.patch += 'x';
    await expect(journal.save(large)).rejects.toThrow('límite');
    expect(readFileSync(file).length).toBe(WORKSITE_LIMITS.bytes);
    writeFileSync(file, Buffer.alloc(WORKSITE_LIMITS.bytes + 1));
    await expect(reader(tree)).rejects.toThrow('límite');
  });

  it('conserva los 24 diarios más recientes de un worktree reutilizado y respeta los demás archivos de Git', async () => {
    fakeTree();
    const ids: string[] = [];
    writeFileSync(join(admin, 'index'), 'índice de prueba');
    writeFileSync(join(admin, 'luxy-worksite-otro.json'), 'ajeno');
    for (let i = 0; i < 25; i++) {
      const key = randomUUID(); ids.push(key);
      await (await writer(key)).save(recording);
      utimesSync(fileFor(key), 1000 + i, 1000 + i);
    }
    expect(await reader(tree, ids[0])).toBeNull();
    expect(await reader(tree, ids[1])).toEqual(recording);
    expect(await reader(tree, ids[24])).toEqual(recording);
    expect(readdirSync(admin).filter((name) => ids.some((key) => name.includes(key)))).toHaveLength(24);
    expect(readFileSync(join(admin, 'index'), 'utf8')).toBe('índice de prueba');
    expect(readFileSync(join(admin, 'luxy-worksite-otro.json'), 'utf8')).toBe('ajeno');
  });

  it('una carpeta dañada con el mismo prefijo no oculta un diario válido y el límite del rastreo se anuncia', async () => {
    fakeTree(); await (await writer()).save(recording);
    mkdirSync(join(base, 'lux-test-000'));
    expect(await reader()).toEqual(recording);
    for (let i = 0; i < 65; i++) mkdirSync(join(base, 'lux-test-alterno-' + i));
    await expect(reader(undefined, randomUUID())).rejects.toThrow('límite');
  });
});

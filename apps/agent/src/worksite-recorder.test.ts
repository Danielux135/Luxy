// recorre un directorio de Git real, el ejecutor y el registro en memoria con archivos sintéticos.
import { mkdtempSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, expect, it, vi } from 'vitest';
import { WORKSITE_LIMITS, modelLimitsSchema, projectConfigSchema, worksiteRecordingSchema } from '@luxy/shared';
import type { WorksiteRecording } from '@luxy/shared';
import { runProcess } from './process.js';
import { WorksiteRecorder } from './worksite-recorder.js';
import { ToolExecutor } from './tools/executor.js';

const roots: string[] = [];
afterEach(() => { for (const path of roots.splice(0)) rmSync(path, { recursive: true, force: true }); });

async function git(cwd: string, ...args: string[]): Promise<string> {
  const result = await runProcess({ executable: 'git', args, cwd, timeoutMs: 10000 });
  if (result.exitCode !== 0) throw new Error(result.stderr);
  return result.stdout;
}

async function linkedWorktree() {
  const directory = mkdtempSync(join(tmpdir(), 'luxy-obra-'));
  roots.push(directory);
  const repo = join(directory, 'repo'), root = join(directory, 'worktree');
  mkdirSync(repo);
  await git(repo, 'init', '--quiet');
  writeFileSync(join(repo, 'pieza.ts'), 'en HEAD\n');
  writeFileSync(join(repo, '.gitignore'), 'ignorado*\n');
  writeFileSync(join(repo, 'neutro.md'), 'sin cambios\n');
  await git(repo, 'add', 'pieza.ts', '.gitignore', 'neutro.md');
  await git(repo, '-c', 'user.name=Prueba', '-c', 'user.email=ejemplo@example.test', 'commit', '--quiet', '-m', 'base');
  await git(repo, 'worktree', 'add', '--detach', root, 'HEAD');
  return root;
}

async function open(root: string) {
  const snapshots: WorksiteRecording[] = [];
  const failure = vi.fn();
  let time = Date.UTC(2026, 0, 1);
  const recorder = await WorksiteRecorder.open(root, async (recording) => {
    snapshots.push(worksiteRecordingSchema.parse(recording));
  }, failure, () => new Date(time += 1000));
  return { snapshots, failure, recorder };
}

it('graba dos ediciones intermedias y la reversión respecto al inicio real, conserva la lectura y los archivos neutros', async () => {
  const root = await linkedWorktree();
  const file = join(root, 'pieza.ts');
  writeFileSync(file, 'heredado de otro trabajo\n');
  const baseline = await git(root, 'diff', '--cached');
  const { snapshots, recorder, failure } = await open(root);
  try {
    const executor = new ToolExecutor({
      root, project: projectConfigSchema.parse({ path: root, allowEdits: true }),
      limits: modelLimitsSchema.parse({}), allowedTools: ['read_file', 'write_file', 'apply_patch'],
      signal: new AbortController().signal, onInvocation: () => undefined,
      onFileAction: (kind, path) => recorder.tool(kind, path),
    });
    expect((await executor.execute('read_file', { path: 'pieza.ts' })).ok).toBe(true);
    expect((await executor.execute('write_file', { path: 'pieza.ts', content: 'primera edición\n' })).ok).toBe(true);
    expect((await executor.execute('apply_patch', {
      path: 'pieza.ts', find: 'primera edición\n', replace: 'segunda edición\ny otra línea\n',
    })).ok).toBe(true);
    writeFileSync(file, 'heredado de otro trabajo\n');
    recorder.note('test', 'Comprobación superada');
  } finally { await recorder.close(false); }
  const final = snapshots.at(-1)!;
  expect(failure).not.toHaveBeenCalled();
  expect(final.catalog).toContain('neutro.md');
  expect(final.frames.filter(f => f.kind === 'read')).toEqual([expect.objectContaining({ path: 'pieza.ts' })]);
  const changes = final.frames.flatMap(f => f.changes ?? []);
  expect(changes).toHaveLength(3);
  expect(changes[0]).toMatchObject({ path: 'pieza.ts', added: 1, removed: 1 });
  expect(changes[0]?.patch).toContain('-heredado de otro trabajo\n+primera edición');
  expect(changes[1]?.patch).toContain('-heredado de otro trabajo\n+segunda edición\n+y otra línea');
  expect(changes[2]).toEqual({ path: 'pieza.ts', added: 0, removed: 0, patch: '' });
  expect(final.frames.at(-1)?.kind).toBe('finish');
  expect(final.limited).toBe(false);
  expect(await git(root, 'diff', '--cached')).toBe(baseline);
}, 30000);

it('excluye rutas ignoradas, secretos y salidas privadas, incluso en el catálogo y en las lecturas confirmadas', async () => {
  const root = await linkedWorktree();
  for (const name of ['.env', 'ignorado.txt', 'ignorado-versionado.txt']) writeFileSync(join(root, name), 'valor ficticio');
  await git(root, 'add', '--force', 'ignorado-versionado.txt');
  const { recorder, snapshots } = await open(root);
  try {
    for (const path of ['.env', 'ignorado.txt', 'ignorado-versionado.txt', '../externo']) await recorder.tool('read', path);
    writeFileSync(join(root, 'nueva.ts'), 'const password = "nunca-al-diario";\n');
    await recorder.tool('edit', 'nueva.ts');
  } finally { await recorder.close(true); }
  const last = snapshots.at(-1)!;
  expect(last.catalog).not.toContain('.env');
  expect(last.catalog).not.toContain('nueva.ts');
  expect(last.catalog).not.toContain('ignorado.txt');
  expect(last.catalog).not.toContain('ignorado-versionado.txt');
  expect(last.frames.some(f => f.kind === 'read')).toBe(false);
  expect(JSON.stringify(last)).not.toContain('nunca-al-diario');
  expect(last.frames.flatMap(f => f.changes ?? [])).toEqual([{
    path: 'nueva.ts', added: null, removed: null, patch: null,
  }]);
  expect(last.frames.at(-1)?.label).toContain('cancelación');
}, 30000);

it('conserva los límites y un fin explícito cuando la actividad supera la capacidad', async () => {
  const root = await linkedWorktree();
  for (let n = 0; n < WORKSITE_LIMITS.catalog; n++) writeFileSync(join(root, 'archivo-' + n), '');
  const { recorder, snapshots } = await open(root);
  try {
    for (let n = 0; n <= WORKSITE_LIMITS.frames; n++) recorder.note('phase', 'Fase confirmada');
  } finally { await recorder.close(false); }
  const last = snapshots.at(-1)!;
  expect(last.catalog).toHaveLength(WORKSITE_LIMITS.catalog);
  expect(last.catalogOmitted).toBe(3);
  expect(last.frames).toHaveLength(WORKSITE_LIMITS.frames);
  expect(last.frames.at(-1)?.kind).toBe('finish');
  expect(last.limited).toBe(true);
}, 30000);

it('observa una escritura externa mientras el CLI está en marcha sin atribuirle lecturas', async () => {
  const root = await linkedWorktree();
  vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval'] });
  const frames: WorksiteRecording[] = [];
  let witnessed!: () => void;
  const changed = new Promise<void>((resolve) => { witnessed = resolve; });
  let recorder: WorksiteRecorder | undefined;
  try {
    recorder = await WorksiteRecorder.open(root, async (recording) => {
      frames.push(worksiteRecordingSchema.parse(recording));
      if (recording.frames.at(-1)?.kind === 'edit') witnessed();
    }, () => undefined);
    writeFileSync(join(root, 'pieza.ts'), 'observada en vivo\n');
    await vi.advanceTimersByTimeAsync(5000);
    await changed;
    const live = frames.at(-1)!;
    expect(live.frames.map(frame => frame.kind)).toEqual(['start', 'edit']);
    expect(live.frames[1]?.changes?.[0]?.patch).toContain('+observada en vivo');
    expect(live.frames[1]?.path).toBeUndefined();
  } finally { await recorder?.close(false); vi.useRealTimers(); }
}, 30000);

it('asocia fallos de Vitest, pytest y TypeScript a sus archivos confirmados y conserva los generales sin ruta', async () => {
  const root = await linkedWorktree();
  writeFileSync(join(root, 'prueba.py'), 'pass\n');
  const { recorder, snapshots } = await open(root);
  try {
    await recorder.check(false, ' FAIL  pieza.ts > detalle reservado\n FAIL  ausente.ts > fallo\n', '');
    await recorder.check(false, 'FAILED prueba.py::test_privado - detalle reservado', '');
    await recorder.check(false, '', 'pieza.ts(7,2): error TS1005: detalle reservado\npieza.ts:3:1 - error TS1122: detalle reservado');
    await recorder.check(false, 'FAILED ../no-permitido.ts::caso\nFAIL ignorado.txt\nsin ruta', '');
    await recorder.check(true, 'FAIL pieza.ts', '');
  } finally { await recorder.close(false); }
  const last = snapshots.at(-1)!;
  expect(last.frames.filter(frame => frame.kind === 'error').map(frame => frame.path)).toEqual(['pieza.ts', 'prueba.py', 'pieza.ts', undefined]);
  expect(last.frames.filter(frame => frame.kind === 'test')).toHaveLength(1);
  const saved = JSON.stringify(last);
  for (const value of ['TS1122', 'detalle reservado', 'test_privado', 'ausente.ts', 'no-permitido']) expect(saved).not.toContain(value);
}, 30000);

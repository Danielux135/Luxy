import { createHash, randomUUID } from 'node:crypto';
import { existsSync } from 'node:fs';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { WORKSITE_LIMITS } from '@luxy/shared';
import { afterEach, beforeEach, expect, it } from 'vitest';
import { checkedWorksiteBlobs, journalRefs } from './worksite-trash.js';
import { restoreWorktree } from './worktree-trash.js';

const id = '2573d5a0-9f5a-4eec-9349-ec5af1368777';
const other = '992e3431-bc09-4082-bc32-ce597034ad14';
const recording = { version: 1, catalog: [], catalogOmitted: 0, frames: [], limited: false };
const envelope = Buffer.from(JSON.stringify({ jobId: id, recording }));
const digest = (bytes: Buffer) => createHash('sha256').update(bytes).digest('hex');
const ref = { jobId: id, digest: digest(envelope) };
let directory: string;
beforeEach(async () => { directory = await mkdtemp(join(tmpdir(), 'luxy-recupera-')); });
afterEach(async () => { await rm(directory, { recursive: true, force: true }); });

it('acepta una copia antigua sin grabaciones con archivos y su parche en el orden original', async () => {
  const file = Buffer.from('archivo'); const patch = Buffer.from('parche');
  await restoreWorktree(directory, { jobId: id, files: [{ name: 'prueba.txt', digest: digest(file) }], staged: digest(patch) }, [file, patch]);
  expect(await readFile(join(directory,id,'Archivos recuperados','prueba.txt'))).toEqual(file);
  expect(await readFile(join(directory,id,'Cambios preparados.patch'))).toEqual(patch);
  expect(existsSync(join(directory,id,'Grabaciones de obra'))).toBe(false);
});

it('rechaza duplicados, cantidad, tamaño, huella y UUID antes de escribir artefactos', async () => {
  expect(journalRefs.safeParse([ref,ref]).success).toBe(false);
  const distinct = Array.from({ length: 25 }, () => ({ jobId: randomUUID(), digest: ref.digest }));
  expect(journalRefs.safeParse(distinct.slice(0, 24)).success).toBe(true);
  expect(journalRefs.safeParse(distinct).success).toBe(false);
  expect(() => checkedWorksiteBlobs([ref], [])).toThrow('número');
  expect(() => checkedWorksiteBlobs([ref], [Buffer.from('cambiado')])).toThrow('incompleta');
  const large = Buffer.alloc(WORKSITE_LIMITS.bytes + 1);
  expect(() => checkedWorksiteBlobs([{ jobId:id,digest:digest(large) }], [large])).toThrow('incompleta');
  const manifest = { jobId: id, files: [], journals: [{ jobId: other, digest: ref.digest }] };
  await expect(restoreWorktree(directory, manifest, [envelope])).rejects.toThrow('otro trabajo');
  expect(existsSync(join(directory, id))).toBe(false);
});

import { createHash } from 'node:crypto';
import { lstat, mkdir, mkdtemp, readFile, readdir, realpath, rename, rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { archiveWorksiteJournals, decodeWorksiteJournal, WORKSITE_JOURNAL_RETENTION } from '@luxy/agent/dist/worksite-journal.js';
import { WORKSITE_LIMITS } from '@luxy/shared';
import { z } from 'zod';
import { VaultError } from './vault-service.js';

const reference = z.object({ jobId: z.string().uuid().toLowerCase(), digest: z.string().regex(/^[a-f0-9]{64}$/) }).strict();
export const journalRefs = z.array(reference).max(WORKSITE_JOURNAL_RETENTION).refine(
  (refs) => new Set(refs.map((ref) => ref.jobId)).size === refs.length, 'Se repite una grabación en la copia.',
);
const hash = (bytes: Buffer): string => createHash('sha256').update(bytes).digest('hex');

export async function captureWorksiteBackup(base: string, project: string, tree: string) {
  const records = await archiveWorksiteJournals(base, project, tree);
  return { refs: records.map(({ jobId, bytes }) => ({ jobId, digest: hash(bytes) })), blobs: records.map(({ bytes }) => bytes) };
}

/** se validan todos los blobs antes de escribir ningún artefacto recuperado. */
export function checkedWorksiteBlobs(refs: z.infer<typeof journalRefs>, blobs: Buffer[]) {
  if (refs.length !== blobs.length) throw new VaultError('La copia contiene un número incorrecto de grabaciones.');
  return refs.map(({ jobId, digest }, index) => {
    const bytes = blobs[index]!;
    if (bytes.length > WORKSITE_LIMITS.bytes || hash(bytes) !== digest) throw new VaultError('Una grabación del trabajo está incompleta.');
    decodeWorksiteJournal(new TextDecoder('utf-8', { fatal: true, ignoreBOM: true }).decode(bytes), jobId);
    return { name: jobId + '.json', bytes };
  });
}

export async function recoverWorksiteFiles(parent: string, records: ReturnType<typeof checkedWorksiteBlobs>, checkLive: () => void): Promise<void> {
  if (!records.length) return;
  checkLive();
  const folder = 'Grabaciones de obra';
  const dest = join(parent, folder);
  const existing = await lstat(dest).catch((error: NodeJS.ErrnoException) => error.code === 'ENOENT' ? null : Promise.reject(error));
  if (existing) {
    const conflict = () => new VaultError('Ya hay otras grabaciones recuperadas. Se conserva la copia en la papelera.');
    if (!existing.isDirectory() || await realpath(dest) !== join(await realpath(parent), folder)) throw conflict();
    const names = new Set(await readdir(dest));
    if (names.size !== records.length) throw conflict();
    for (const { name, bytes } of records) {
      checkLive();
      if (!names.has(name)) throw conflict();
      const file = join(dest, name);
      const stat = await lstat(file);
      if (!stat.isFile() || stat.nlink !== 1 || stat.size !== bytes.length || !(await readFile(file)).equals(bytes)) throw conflict();
    }
    return;
  }
  await mkdir(parent, { recursive: true });
  const stage = await mkdtemp(join(parent, '.recuperando-obra-'));
  try {
    for (const { name, bytes } of records) {
      checkLive();
      await writeFile(join(stage, name), bytes, { flag: 'wx', mode: 0o600, flush: true });
    }
    checkLive();
    await rename(stage, dest);
  } finally { await rm(stage, { recursive: true, force: true }); }
}

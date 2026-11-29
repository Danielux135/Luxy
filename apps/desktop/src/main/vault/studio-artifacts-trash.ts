import { createHash } from 'node:crypto';
import { lstat, mkdir, readFile, realpath, unlink, writeFile } from 'node:fs/promises';
import { join, relative } from 'node:path';
import { z } from 'zod';
import { jobArtifactSchema } from '@luxy/shared';
import { VaultError } from './vault-service.js';

const entry = z.object({ jobId: z.string().uuid(), artifact: jobArtifactSchema });
type Entry = z.infer<typeof entry>;
const digest = (bytes: Buffer): string => createHash('sha256').update(bytes).digest('hex');
export function studioArtifactEntries(snapshot: string): Entry[] {
  const { jobs } = z
    .object({
      jobs: z.array(
        z.object({
          id: z.string().uuid().optional(),
          metadata: z.object({ artifact: jobArtifactSchema.nullish() }),
        }),
      ),
    })
    .parse(JSON.parse(snapshot));
  return jobs.flatMap((job) =>
    job.metadata.artifact ? [entry.parse({ jobId: job.id, artifact: job.metadata.artifact })] : [],
  );
}
async function fileFor(root: string, row: Entry, create = false): Promise<string> {
  const directory = join(root, row.jobId);
  if (create) await mkdir(directory, { recursive: true });
  if (
    relative(await realpath(root), await realpath(directory)) !== row.jobId ||
    /^(con|prn|aux|nul|com[1-9]|lpt[1-9])(\.|$)/i.test(row.artifact.fileName) ||
    /[. ]$/.test(row.artifact.fileName)
  ) {
    throw new VaultError('La ruta del documento no pertenece a este trabajo.');
  }
  const file = join(directory, row.artifact.fileName);
  const stat = await lstat(file).catch((error: NodeJS.ErrnoException) =>
    error.code === 'ENOENT' ? null : Promise.reject(error),
  );
  if (stat && (!stat.isFile() || stat.isSymbolicLink()))
    throw new VaultError('El documento ya no es un archivo normal.');
  return file;
}
export async function readStudioArtifacts(root: string, entries: Entry[]): Promise<Buffer[]> {
  const blobs: Buffer[] = [];
  for (const row of entries) {
    let bytes: Buffer;
    try {
      bytes = await readFile(await fileFor(root, row));
    } catch {
      throw new VaultError(
        'Abre esta conversación en el PC que guarda sus documentos para moverla a la papelera.',
      );
    }
    if (bytes.length !== row.artifact.bytes || digest(bytes) !== row.artifact.sha256)
      throw new VaultError('El archivo original ha cambiado. Se conserva la conversación.');
    blobs.push(bytes);
  }
  return blobs;
}
export async function removeStudioArtifacts(root: string, entries: Entry[]): Promise<void> {
  await readStudioArtifacts(root, entries);
  for (const row of entries) await unlink(await fileFor(root, row));
}
export async function recoverStudioArtifacts(
  root: string,
  expected: Entry[],
  manifest: unknown,
  blobs: Buffer[],
): Promise<void> {
  const entries = z.array(entry).parse(manifest);
  if (JSON.stringify(entries) !== JSON.stringify(expected) || blobs.length !== entries.length)
    throw new VaultError('Los documentos no corresponden a esta conversación.');
  for (const [index, row] of entries.entries()) {
    const bytes = blobs[index]!;
    if (digest(bytes) !== row.artifact.sha256) throw new VaultError('El documento está dañado.');
    const file = await fileFor(root, row, true);
    try {
      await writeFile(file, bytes, { flag: 'wx', flush: true });
    } catch (error) {
      if (
        (error as NodeJS.ErrnoException).code !== 'EEXIST' ||
        !(await readFile(file)).equals(bytes)
      )
        throw new VaultError(
          'No se pudo recuperar el documento en su carpeta. Se conserva la copia.',
        );
    }
  }
}

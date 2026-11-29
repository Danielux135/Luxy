import { createHash } from 'node:crypto';
import { closeSync, constants, fstatSync, lstatSync, openSync, readSync, realpathSync } from 'node:fs';
import { join, relative, resolve, sep } from 'node:path';
import { WORKSITE_LIMITS, redact } from '@luxy/shared';
import { runProcess } from './process.js';
import { confinePath, isForbiddenName } from './tools/confine.js';

const GIT_OUTPUT_LIMIT = 256 * 1024;
const FILE_BYTES = 24 * 1024;
const MAX_CANDIDATES = 2000;
const excluded = /^(?:\.git|node_modules|\.ssh|\.gnupg|\.aws|\.azure|\.codex|\.claude|\.wrangler|\.dev\.vars(?:\..*)?|vault|privado|secrets?|credentials?(?:\..*)?|wrangler\.toml)$/i;
const sensitiveAssignment = /(?:["']?[\w-]*(?:password|passwd|secret|credential|api[_-]?key|access[_-]?token|private[_-]?key)["']?\s*[:=]\s*["']?[\w+/.-]{4,}|-----BEGIN [A-Z ]*PRIVATE KEY-----|(?:authorization|cookie|set-cookie)\s*:)/i;

export interface FileObservation { stamp: string; fingerprint: string; text: string | null; }
export const absentFile: FileObservation = { stamp: 'absent', fingerprint: 'absent', text: '' };

async function git(root: string, args: string[], signal: AbortSignal, stdin?: string) {
  return runProcess({ executable: 'git', args: ['--no-optional-locks', '-c', 'core.fsmonitor=false', ...args], cwd: root,
    signal, timeoutMs: 2000, maxCaptureBytes: GIT_OUTPUT_LIMIT, ...(stdin !== undefined ? { stdin } : {}) });
}

function controls(value: string, allowWhitespace: boolean): boolean {
  for (let i = 0; i < value.length; i++) {
    const code = value.charCodeAt(i);
    if (code === 127 || (code < 32 && !(allowWhitespace && (code === 9 || code === 10 || code === 13)))) return true;
  }
  return false;
}

function named(path: string): boolean {
  return path.length > 0 && path.length <= WORKSITE_LIMITS.path && !controls(path, false) && !/[\\:]/.test(path)
    && redact(path) === path && !path.includes('[REDACTADO]') && path.split('/').every((part) =>
      !!part && part !== '.' && part !== '..' && !excluded.test(part) && !isForbiddenName(part));
}

export function localWorksitePath(root: string, candidate: string): string | null {
  try {
    const clean = relative(root, confinePath({ root, candidate })).split(sep).join('/');
    if (!named(clean)) return null;
    // comprueba también la ruta léxica: un enlace que vuelve dentro tampoco es una fuente.
    const expected = candidate.replaceAll('\\', '/');
    if (expected !== clean && !sameAbsolutePath(root, candidate, clean)) return null;
    let current = root;
    for (const piece of clean.split('/')) {
      current = join(current, piece);
      if (lstatSync(current, { throwIfNoEntry: false })?.isSymbolicLink()) return null;
    }
    return clean;
  } catch { return null; }
}

function sameAbsolutePath(root: string, raw: string, clean: string): boolean {
  return relative(root, resolve(root, raw)).split(sep).join('/') === clean;
}

/** git decide las exclusiones; ni los filtros de diff ni el índice intervienen al observar. */
export async function worksitePaths(root: string, signal: AbortSignal, only?: string): Promise<{ paths: string[]; limited: boolean }> {
  const files = await git(root, ['--literal-pathspecs', 'ls-files', '--cached', '--others', '--exclude-standard', '-z', ...(only ? ['--', only] : [])], signal);
  if (files.exitCode !== 0 || files.cancelled) throw new Error('No se pudo leer el catálogo Git.');
  const raw = files.stdout.split('\u0000');
  let limited = files.stdout.length >= GIT_OUTPUT_LIMIT;
  if (limited) raw.shift(); // el proceso conserva la cola, el primer nombre podría estar incompleto.
  const names = [...new Set(raw.filter(named))];
  if (names.length > MAX_CANDIDATES) limited = true;
  const candidates = names.slice(0, MAX_CANDIDATES);
  if (!candidates.length) return { paths: [], limited };
  // --no-index también excluye una credencial que alguien hubiera versionado a la fuerza.
  const ignored = await git(root, ['check-ignore', '--no-index', '-z', '--stdin'], signal, candidates.join('\u0000') + '\u0000');
  if (ignored.cancelled || (ignored.exitCode !== 0 && ignored.exitCode !== 1) || ignored.stdout.length >= GIT_OUTPUT_LIMIT) {
    throw new Error('No se pudieron verificar las exclusiones Git.');
  }
  const skip = new Set(ignored.stdout.split('\u0000'));
  return { paths: candidates.filter((name) => !skip.has(name)), limited };
}

/** la huella de stat ahorra leer otra vez un archivo igual; un enlace duro tampoco dona sus bytes. */
export function observeFile(root: string, path: string, previous?: FileObservation): FileObservation | undefined {
  if (localWorksitePath(root, path) !== path) return undefined;
  const absolute = join(root, path);
  try {
    const stat = lstatSync(absolute, { bigint: true, throwIfNoEntry: false });
    if (!stat) return absentFile;
    if (!stat.isFile() || stat.nlink !== 1n) return undefined;
    const stamp = [stat.dev, stat.ino, stat.size, stat.mtimeNs, stat.ctimeNs].join(':');
    if (previous?.stamp === stamp) return previous;
    const opaque = { stamp, fingerprint: stamp, text: null };
    if (stat.size > BigInt(FILE_BYTES)) return opaque;
    const descriptor = openSync(absolute, constants.O_RDONLY | (constants.O_NOFOLLOW ?? 0));
    try {
      const opened = fstatSync(descriptor, { bigint: true });
      if (opened.dev !== stat.dev || opened.ino !== stat.ino || opened.nlink !== 1n || !opened.isFile() ||
          opened.size !== stat.size || realpathSync.native(absolute) !== confinePath({ root, candidate: path })) return undefined;
      const bytes = Buffer.alloc(Number(opened.size));
      let read = 0;
      while (read < bytes.length) {
        const count = readSync(descriptor, bytes, read, bytes.length - read, read);
        if (!count) return undefined;
        read += count;
      }
      const after = fstatSync(descriptor, { bigint: true });
      if (after.size !== opened.size || after.ctimeNs !== opened.ctimeNs || after.mtimeNs !== opened.mtimeNs) return undefined;
      const fingerprint = createHash('sha256').update(bytes).digest('hex');
      let text: string | null = null;
      if (!bytes.includes(0)) {
        try {
          const decoded = new TextDecoder('utf-8', { fatal: true }).decode(bytes);
          if (!controls(decoded, true) && !sensitiveAssignment.test(decoded)
            && redact(decoded) === decoded) text = decoded;
        } catch { /* los parches solo representan texto UTF-8 válido. */ }
      }
      return { stamp, fingerprint, text };
    } finally { closeSync(descriptor); }
  } catch { return undefined; }
}

import { WORKSITE_LIMITS } from '@luxy/shared';
import type { WorksiteFrame } from '@luxy/shared';
import { absentFile, type FileObservation } from './worksite-source.js';

type Change = NonNullable<WorksiteFrame['changes']>[number];
const CELL_LIMIT = 60_000;

/** diff de líneas LCS acotado. Una zona demasiado grande queda marcada sin parche. */
export function worksiteChange(path: string, base: FileObservation, current: FileObservation): Change {
  const unknown = { path, patch: null, added: null, removed: null };
  if (base.fingerprint === current.fingerprint) return { path, patch: '', added: 0, removed: 0 };
  if (base.text === null || current.text === null) return unknown;
  // conservamos los terminadores: quitar el salto final también produce una edición.
  const before = base.text.match(/[^\n]*\n|[^\n]+$/g) ?? [];
  const after = current.text.match(/[^\n]*\n|[^\n]+$/g) ?? [];
  let start = 0;
  while (start < before.length && start < after.length && before[start] === after[start]) start++;
  let endA = before.length, endB = after.length;
  while (endA > start && endB > start && before[endA - 1] === after[endB - 1]) { endA--; endB--; }
  const rows = endA - start, cols = endB - start;
  if ((rows + 1) * (cols + 1) > CELL_LIMIT) return unknown;
  const stride = cols + 1;
  const cells = new Uint16Array((rows + 1) * stride);
  for (let i = rows - 1; i >= 0; i--) {
    for (let j = cols - 1; j >= 0; j--) {
      const here = i * stride + j;
      cells[here] = before[start + i] === after[start + j] ? 1 + cells[here + stride + 1]! :
        Math.max(cells[here + stride]!, cells[here + 1]!);
    }
  }
  const parts = ['--- ' + (base === absentFile ? '/dev/null' : 'a/' + path),
    '+++ ' + (current === absentFile ? '/dev/null' : 'b/' + path),
    `@@ -${start + (rows ? 1 : 0)},${rows} +${start + (cols ? 1 : 0)},${cols} @@`];
  let i = 0, j = 0, added = 0, removed = 0, bytes = parts.join('\n').length;
  const append = (sign: string, line: string): void => {
    const rendered = sign + line.replace(/\r?\n$/, '') + (line.endsWith('\n') ? '' : '\n\\ No newline at end of file');
    bytes += rendered.length + 1;
    if (bytes <= WORKSITE_LIMITS.patch) parts.push(rendered);
  };
  while (i < rows || j < cols) {
    if (i < rows && j < cols && before[start + i] === after[start + j]) {
      append(' ', before[start + i]!); i++; j++;
    } else if (i < rows && (j === cols || cells[(i + 1) * stride + j]! >= cells[i * stride + j + 1]!)) {
      append('-', before[start + i++]!); removed++;
    } else { append('+', after[start + j++]!); added++; }
  }
  return { path, patch: bytes <= WORKSITE_LIMITS.patch ? parts.join('\n') : null, added, removed };
}

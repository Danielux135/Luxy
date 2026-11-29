import { z } from 'zod';
import type { PrivateTrashItem } from '../../shared/ipc.js';

interface Page {
  items: PrivateTrashItem[];
  nextCursor: string | null;
}
type Load = (cursor: string | null) => Promise<Page>;
const position = z.union([z.string().uuid(), z.literal('-'), z.literal('+')]);
const pair = z.tuple([position, position]);
const empty: Page = { items: [], nextCursor: null };

function newer(left: PrivateTrashItem, right: PrivateTrashItem): boolean {
  const ms = Date.parse(left.deletedAt) - Date.parse(right.deletedAt);
  if (ms) return ms > 0;
  const micros = (date: string): string =>
    (date.match(/\.(\d+)/)?.[1] ?? '').padEnd(6, '0').slice(0, 6);
  const a = micros(left.deletedAt),
    b = micros(right.deletedAt);
  return a === b ? left.id > right.id : a > b;
}

/** Each source keeps its own position when the other contributes newer records. */
export async function listTrashPage(
  cursor: string | null,
  studio: Load,
  content: Load,
): Promise<Page> {
  let [first, second] = cursor === null ? (['+', '+'] as const) : pair.parse(cursor.split('|'));
  const load = (source: Load, at: string): Promise<Page> =>
    at === '-' ? Promise.resolve(empty) : source(at === '+' ? null : at);
  const after = (page: Page, consumed: number, previous: string): string => {
    if (consumed === page.items.length) return page.nextCursor ?? '-';
    return consumed > 0 ? page.items[consumed - 1]!.id : previous;
  };
  for (;;) {
    const [threads, records] = await Promise.all([load(studio, first), load(content, second)]);
    let i = 0,
      j = 0;
    const items: PrivateTrashItem[] = [];
    while (i + j < 30 && (i < threads.items.length || j < records.items.length)) {
      const left = threads.items[i],
        right = records.items[j];
      const row =
        left && (!right || newer(left, right)) ? threads.items[i++]! : records.items[j++]!;
      if (row.kind !== 'studio-artifacts') items.push(row);
    }
    const a = after(threads, i, first),
      b = after(records, j, second);
    const nextCursor = a === '-' && b === '-' ? null : [a, b].join('|');
    if (items.length || nextCursor === null) return { items, nextCursor };
    if (a === first && b === second) throw new Error('No se pudo avanzar en la papelera.');
    first = a;
    second = b;
  }
}

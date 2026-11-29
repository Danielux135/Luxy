import { expect, it } from 'vitest';
import type { PrivateTrashItem } from '../../shared/ipc.js';
import { listTrashPage } from './trash-page.js';

it('los elementos recientes de ambas fuentes aparecen primero sin saltar entradas en páginas posteriores', async () => {
  const row = (n: number, kind?: string): PrivateTrashItem => ({
    id: '00000000-0000-4000-8000-' + String(n).padStart(12, '0'),
    title: String(n),
    archived: false,
    deletedAt: '2026-11-29T12:00:00.' + String(n).padStart(6, '0') + 'Z',
    expiresAt: '2026-12-06T12:00:00Z',
    ...(kind ? { kind } : {}),
  });
  const values = Array.from({ length: 100 }, (_, i) =>
    row(100 - i, i === 4 ? 'studio-artifacts' : undefined),
  );
  const source = (rows: PrivateTrashItem[]) => async (cursor: string | null) => {
    const start = cursor ? rows.findIndex((x) => x.id === cursor) + 1 : 0;
    const items = rows.slice(start, start + 30);
    return { items, nextCursor: rows.length > start + 30 ? items.at(-1)!.id : null };
  };
  let cursor: string | null = null;
  const result: PrivateTrashItem[] = [];
  do {
    const page = await listTrashPage(
      cursor,
      source(values.filter((_, i) => i % 3 === 0)),
      source(values.filter((_, i) => i % 3 !== 0)),
    );
    result.push(...page.items);
    cursor = page.nextCursor;
  } while (cursor);
  expect(result).toEqual(values.filter((row) => !row.kind));
});

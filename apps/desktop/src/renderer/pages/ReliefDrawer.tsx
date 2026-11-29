import type { CSSProperties, JSX } from 'react';
import { Icon } from '../ui/Icon.js';
import { reliefDate, reliefDrawerPage, type reliefArchive } from './relief-desk.js';

type Shelf = ReturnType<typeof reliefArchive>[number];
type Item = Shelf['items'][number];

export function ReliefDrawer({ shelf, index, select, open, label, empty, emptyAction, onEmpty }: {
  shelf: Shelf; index: number; select: (key: string) => void; open: (item: Item) => void; label: string;
  empty: string; emptyAction: string; onEmpty: () => void;
}): JSX.Element {
  const page = reliefDrawerPage(shelf.items, index);
  return <section className="relief-drawer" data-zone={shelf.id} aria-label={'Fichas de ' + label}>
    <div className="relief-drawer-header"><strong>{label}</strong>
      {page.rows.length > 0 && <span>{page.start + 1}–{page.start + page.rows.length} de {shelf.items.length}</span>}</div>
    {page.rows.length > 0 ? <ol className="relief-tickets" key={shelf.id + page.start}>
      {page.rows.map((item, i) => <li className="relief-ticket" key={item.key} data-selected={page.start + i === index}
        style={{ '--order': i } as CSSProperties}>
        <button type="button" className="relief-ticket-select" aria-pressed={page.start + i === index}
          onClick={() => select(item.key)}><strong>{item.title}</strong><small>{item.project} · {reliefDate(item.at)}</small></button>
        <button type="button" className="relief-ticket-open" aria-label={'Abrir ' + item.title} title={'Abrir ' + item.title}
          onClick={() => open(item)}><Icon name="chevron" size={14}/></button>
      </li>)}
    </ol> : <div className="relief-drawer-empty"><p>{empty}</p><button type="button" onClick={onEmpty}>{emptyAction}<Icon name="chevron" size={14}/></button></div>}
    {(page.previous || page.next) && <div className="relief-drawer-pages">
      <button type="button" disabled={!page.previous} onClick={() => { if (page.previous) select(page.previous.key); }}>Anteriores</button>
      <button type="button" disabled={!page.next} onClick={() => { if (page.next) select(page.next.key); }}>Siguientes</button>
    </div>}
  </section>;
}

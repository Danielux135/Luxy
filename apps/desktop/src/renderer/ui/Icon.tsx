import type { JSX } from 'react';

const paths = {
  close: 'm6 6 12 12 M18 6 6 18',
  explore: 'm12 2 4 7-4 3-4-3z M2 14l6-3 3 4-3 6z M22 14l-6-3-3 4 3 6z',
  clips: 'm3 6 10-3 3 10-10 3z M10 11h11v10H10z',
  home: 'm3 10 9-7 9 7v10h-6v-6H9v6H3z',
  chat: 'M21 12a7 7 0 0 1-7 7H8l-5 3V9a6 6 0 0 1 6-6h5a7 7 0 0 1 7 7z M7.5 9h9 M7.5 13h6',
  tasks: 'M8 6V4h8v2 M3 7h18v13H3z M3 11q9 5 18 0 M10 13h4',
  folder: 'M3 7V5h6l2 3h10v11H3z',
  connections: 'm7 7 10 10 M8 8l-3 3a5.7 5.7 0 0 0 8 8l3-3 M6 18l-4 4 M14 12l6-6 M11 9l6-6',
  models: 'm12 3 9 5-9 5-9-5z M3 12l9 5 9-5 M3 16l9 5 9-5',
  lab: 'M9 3h6 M10 3v6l-6 9a2 2 0 0 0 2 3h12a2 2 0 0 0 2-3l-6-9V3 M7.5 14h9',
  lock: 'M7 10V8a5 5 0 0 1 10 0v2 M5 10h14v11H5z M12 14v3',
  logs: 'M5 3h14v18H5z M8 8h8 M8 12h8 M8 16h5',
  settings: 'M3 6h5m4 0h9 M3 12h11m4 0h3 M3 18h3m4 0h11 M8 4h4v4H8z M14 10h4v4h-4z M6 16h4v4H6z',
  menu: 'M3 6h18 M3 12h18 M3 18h18',
  computer: 'M3 4h18v13H3z M8 21h8 M12 17v4',
  search: 'M17 10a7 7 0 1 1-14 0 7 7 0 0 1 14 0z M15.5 15.5 21 21',
  archive: 'M3 4h18v5H3z M5 9v11h14V9 M9 13h6',
  trash: 'M3 6h18 M9 6V3h6v3 M6 6l1 15h10l1-15 M10 10v7 M14 10v7',
  plus: 'M12 4v16 M4 12h16',
  back: 'm10 5-7 7 7 7 M4 12h17',
  restore: 'M3 9h6 M3 9V3 M4 9a8 8 0 1 1-1 6',
  edit: 'm14 5 5 5 M4 20l1-6L16 3a2 2 0 0 1 3 0l2 2a2 2 0 0 1 0 3L10 19z',
  send: 'm3 3 18 9-18 9 3-9z M6 12h15',
  chevron: 'm9 5 7 7-7 7',
  list: 'M8 6h13 M8 12h13 M8 18h13 M3 6h.5 M3 12h.5 M3 18h.5',
} as const;

export function Icon({ name, size = 18 }: { name: keyof typeof paths; size?: number }): JSX.Element {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor"
      strokeWidth="1.65" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" focusable="false">
      <path d={paths[name]} />
    </svg>
  );
}

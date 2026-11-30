import type { JSX } from 'react';

export function IslandHandle(): JSX.Element {
  return <span className="isl-handle" role="img" aria-label="Arrastra para mover la isla" title="Arrastra para mover la isla">
    <span aria-hidden="true"/>
  </span>;
}

export function IslandSettingsButton({open, compact = false}: { open: () => void; compact?: boolean }): JSX.Element {
  return <button type="button" className="isl-settings-btn" aria-label="Ajustes de la isla"
    title="Ajustes de la isla" onClick={open}>
    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.65"
      strokeLinejoin="round" aria-hidden="true" focusable="false">
      <path d="m9.6 3.1.6-1h3.6l.6 2.4 1.7 1 2.4-.7 1.8 3.1-1.8 1.7v2l1.8 1.7-1.8 3.1-2.4-.7-1.7 1-.6 2.4h-3.6l-.6-2.4-1.7-1-2.4.7-1.8-3.1 1.8-1.7v-2L3.7 8l1.8-3.1 2.4.7 1.7-1z" transform="translate(0 1.25)"/>
      <circle cx="12" cy="12" r="3.1"/>
    </svg>
    {!compact && <span>Ajustes</span>}
  </button>;
}

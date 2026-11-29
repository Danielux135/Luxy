import type { JSX } from 'react';
import type { IslandActivity } from '../../shared/island.js';

/** las paredes de la cinta y el corte central conservan la silueta del símbolo al reducirlo. */
export function IslandMark(): JSX.Element {
  return <span className="isl-mark" aria-hidden="true">
    <svg viewBox="0 0 48 44" fill="none" focusable="false">
      <path className="isl-shadow" d="M6 32 25 40 43 24 35 21 17 30Z"/>
      <path className="isl-edge" d="m7 27 12-22 10-4-12 23 16-6 9 4-26 12-9-3z"/>
      <path className="isl-ridge" d="M7 27 19 5l7 3-11 22z"/>
      <path className="isl-face" d="m15 30 11-22 5-3-9 19 12-5 8 3-26 12z"/>
      <path className="isl-cut" d="m7 31 9 3 26-12-4 7-23 11-10-5z"/>
      <path className="isl-seam" d="m15 30 11-22m-10 26 26-12"/>
    </svg>
  </span>;
}

export function ActivitySignal(): JSX.Element {
  return <span className="isl-signal" aria-hidden="true"><i/><i/><i/><i/><i/></span>;
}

/** el relieve cambia de objeto según el origen de la actividad. La cola no insinúa un porcentaje. */
export function ActivityRelief({activity}: {activity: IslandActivity}): JSX.Element {
  return <svg className="isl-relief" viewBox="0 0 100 80" fill="none" aria-hidden="true" focusable="false">
    <path className="isl-grid" d="m0 56 46 20 54-18M4 46l53 23 41-15M12 40l62 23 25-9M26 34l60 23M13 66l56-27m-43 35 55-28m-37 29 48-23"/>
    {activity === 'work' ? <g className="isl-glyph">
      <path d="m17 46 43-15 25 12-44 17z"/><path d="m17 46 24 14 44-17v5L41 65 17 51z" className="isl-side"/>
      <path d="m17 36 43-15 25 12-44 17z"/><path d="m17 36 24 14 44-17v5L41 55 17 41z" className="isl-side"/>
      <g className="isl-working-slab"><path d="m17 26 43-15 25 12-44 17z"/><path d="m17 26 24 14 44-17v5L41 45 17 31z" className="isl-side"/>
      <path className="isl-etch" d="m31 26 26-9m-17 13 19-7"/></g>
    </g> : activity === 'remote' ? <g className="isl-glyph"><path d="m12 25 37 8v26l-37-9z"/><path d="m17 30 27 6v15l-27-6z" className="isl-side"/>
      <path d="m45 15 37-6v31l-32 7v-14l-5-1z"/><path className="isl-side" d="m51 19 26-5v21l-26 6z"/>
      <path className="isl-etch" d="m23 55 15 3m25-14 6 4 13-3m-28 7 9 4 13-4"/>
    </g> : activity === 'reply' ? <g className="isl-glyph"><path className="isl-side" d="m24 28 25-13 30 12-2 27-25 10-27-11z"/>
      <path d="m19 35 32-15 30 10-3 29-27 12-31-11z"/><path className="isl-side" d="m19 35 32 10 30-15-3 29-27 12-31-11z"/>
      <path className="isl-etch" d="M19 35 48 54l33-24M22 58l19-9m15 3 20 5"/>
    </g> : <g className="isl-glyph"><path className="isl-side" d="m15 49 42-17 27 9-42 18z"/>
      <path d="m22 42 15-26 13-4-10 19 22-8 15 6-39 18z"/>
      <path className="isl-side" d="m22 42 16 5 39-18-4 8-34 16-20-7z"/>
      <path className="isl-etch" d="m26 38 11-19"/>
    </g>}
  </svg>;
}

import { useMemo, useState, type JSX } from 'react';
import type { StudioJobEvent } from '@luxy/shared';
import { visibleStudioEvents } from '../studio-detail.js';
import type { StudioDetail } from '../useStudio.js';
import { filesInStat, recordedCount } from './job-impact.js';
import './job-review.css';

const eventNames: Record<StudioJobEvent['type'], string> = {
  phase: 'Fase', log: 'Registro', provider_output: 'Respuesta', test_result: 'Prueba',
  diff_summary: 'Cambios', warning: 'Aviso', error: 'Error',
};

function EventList({ events }: { events: StudioJobEvent[] }): JSX.Element {
  return <ol className="review-events">{events.map((event) =>
    <li key={event.sequence} data-kind={event.type}>
      <div><strong>{eventNames[event.type]}</strong><time dateTime={event.createdAt}>
        {new Date(event.createdAt).toLocaleTimeString('es-ES')}
      </time></div>
      <p>{event.message}</p>
    </li>)}</ol>;
}

export function JobReview({ detail }: { detail: StudioDetail }): JSX.Element {
  const [section, setSection] = useState<'Cambios' | 'Pruebas' | 'Cronología'>('Cambios');
  const [query, setQuery] = useState('');
  const [issuesOnly, setIssuesOnly] = useState(false);
  const meta = detail.job.metadata;
  const stat = typeof meta['diffStat'] === 'string' ? meta['diffStat'] : '';
  const files = useMemo(() => filesInStat(stat), [stat]);
  const events = useMemo(() => visibleStudioEvents(detail.events), [detail.events]);
  const queryLower = query.trim().toLocaleLowerCase();
  const visibleFiles = files.filter((file) => file.path.toLocaleLowerCase().includes(queryLower));
  const count = recordedCount(meta['filesChanged']);
  const passed = recordedCount(meta['testsPassed']);
  const failed = recordedCount(meta['testsFailed']);
  const filteredEvents = section === 'Pruebas'
    ? events.filter((event) => event.type === 'test_result')
    : events.filter((event) => !issuesOnly || event.type === 'warning' || event.type === 'error');
  return <section className="job-review" aria-label="Cuaderno de revisión">
    <header className="job-review__heading"><h2>Cuaderno de revisión</h2><span>{detail.job.shortId}</span></header>
    <div className="job-review__switch" role="group" aria-label="Evidencias del trabajo">
      {(['Cambios', 'Pruebas', 'Cronología'] as const).map((name) =>
        <button key={name} type="button" aria-pressed={section === name}
          onClick={() => setSection(name)}>{name}</button>)}
    </div>
    {section === 'Cambios' ? <div className="job-review__paper">
      <h3>{count === null ? 'Impacto por archivo' : count === 1 ? '1 archivo modificado' : `${count} archivos modificados`}</h3>
      {files.length > 0 && <>
        <p>Las barras comparan cuántas líneas cambiaron en cada archivo.</p>
        {files.length > 1 && <label className="review-search">Buscar un archivo
          <input type="search" value={query} onChange={(event) => setQuery(event.target.value)} />
        </label>}
        <ol className="review-files">{visibleFiles.map((file, index) =>
          <li key={file.path + ':' + index}><span>{file.path}</span><strong>{file.binary ?? `${file.lines} lín.`}</strong>
            {file.lines !== null && <meter aria-hidden="true" min={0} max={Math.max(1, files[0]?.lines ?? 1)} value={file.lines} />}
          </li>)}</ol>
        {visibleFiles.length === 0 && <p role="status">Ningún archivo coincide con la búsqueda.</p>}
      </>}
      {files.length === 0 && <p>{count === 0 ? 'El agente terminó sin cambios en los archivos.' :
        stat ? 'Consulta la salida de Git para ver el detalle disponible.' : 'El agente no ha registrado el desglose por archivo.'}</p>}
      {stat && <details><summary>Ver la salida de Git</summary><pre>{stat}</pre></details>}
    </div> : section === 'Pruebas' ? <div className="job-review__paper">
      <h3>Resultados de comprobación</h3>
      <dl className="review-totals"><div><dt>Superadas</dt><dd>{passed ?? 'Sin datos'}</dd></div>
        <div><dt>Fallidas</dt><dd>{failed ?? 'Sin datos'}</dd></div></dl>
      {filteredEvents.length ? <EventList events={filteredEvents} /> :
        <p>{passed === 0 && failed === 0 ? 'El agente registró cero comprobaciones.' : 'El registro no incluye resultados individuales.'}</p>}
    </div> : <div className="job-review__paper"><h3>Secuencia del trabajo</h3>
      <label className="review-issues"><input type="checkbox" checked={issuesOnly}
        onChange={(event) => setIssuesOnly(event.target.checked)} /> Solo avisos y errores</label>
      {filteredEvents.length ? <EventList events={filteredEvents} /> :
        <p>{issuesOnly ? 'Sin avisos ni errores en los eventos recibidos.' : 'Aún no hay eventos registrados.'}</p>}
    </div>}
  </section>;
}

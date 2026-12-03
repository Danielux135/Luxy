import { useCallback, useEffect, useMemo, useRef, useState, type JSX } from 'react';
import { callBridge } from '../bridge-call.js';
import { ButterflyTitle } from '../butterfly/ButterflyPerch.js';
import { useButterflyRequest } from '../butterfly/use-butterfly-jobs.js';
import { ChoiceRail } from '../ui/ChoiceRail.js';
import { Icon } from '../ui/Icon.js';
import { StudioDialog } from '../ui/StudioDialog.js';
import { Notice, Skeleton } from '../ui/primitives.js';
import { journalEntry, journalMatches, logLevels, surroundingEvents, type JournalEntry, type LogLevel } from './log-journal.js';

const names = { todos:'Todo', error:'Errores', warn:'Avisos', info:'Información', debug:'Depuración' };

function EventContext({ records, start, close }: { records: JournalEntry[]; start: number; close: () => void }): JSX.Element {
  const [index, select] = useState(start);
  const back = useRef<HTMLButtonElement>(null);
  const item = records[index]!;
  return <StudioDialog className="event-inspector" labelledBy="inspected-event" initialFocus={back} onCancel={close}>
    <header><h2 id="inspected-event">Contexto del evento</h2><button className="flow-icon" ref={back} aria-label="Cerrar contexto" onClick={close}><Icon name="close"/></button></header>
    <div className="event-neighbours">{surroundingEvents(records,index).map((entry) => <button key={entry.index} type="button" aria-pressed={index === entry.index} onClick={() => select(entry.index)}>
      <time>{entry.time || 'Hora sin dato'}</time><strong>{entry.message}</strong><small>{entry.level}</small>
    </button>)}</div>
    <div className="event-detail desk-reveal" key={index}><h3>Datos del evento</h3><p>{item.fields || 'Esta línea no incluye campos adicionales.'}</p>
      <details><summary>Ver línea original</summary><pre>{item.raw}</pre></details></div>
    <footer><button className="btn" disabled={!index} onClick={() => select(index-1)}>Anterior</button>
      <span>{index+1} de {records.length}</span><button className="btn" disabled={index===records.length-1} onClick={() => select(index+1)}>Siguiente</button></footer>
  </StudioDialog>;
}

export function LogsPage(): JSX.Element {
  const [lines, setLines] = useState<string[] | null>(null);
  const [level, setLevel] = useState<LogLevel>('todos');
  const [query, setQuery] = useState('');
  const [failure, setFailure] = useState('');
  const [folderError, setFolderError] = useState('');
  const [live, setLive] = useState(false);
  const [selected, setSelected] = useState<{ rows: JournalEntry[]; index: number } | null>(null);
  const request = useRef(0);
  const loading = useRef(false);
  const track = useButterflyRequest();
  const reload = useCallback(async (manual = false) => {
    if (loading.current) return;
    loading.current = true;
    const turn = ++request.current;
    const read = () => callBridge(() => window.luxy.tailLogs(300));
    const result = await (manual ? track(read) : read());
    if (turn !== request.current) return;
    loading.current = false;
    setFailure(result.ok ? '' : [result.error, result.hint].filter(Boolean).join(' '));
    if (result.ok) setLines(result.value.lines);
  }, [track]);
  useEffect(() => {
    void reload();
    return () => { ++request.current; loading.current = false; };
  }, [reload]);
  useEffect(() => {
    if (!live || selected) return;
    const refresh = (): void => { if (document.visibilityState === 'visible') void reload(); };
    const timer = window.setInterval(refresh, 5000);
    document.addEventListener('visibilitychange', refresh);
    return () => { window.clearInterval(timer); document.removeEventListener('visibilitychange', refresh); };
  }, [live, selected, reload]);
  const rows = useMemo(() => lines?.map(journalEntry) ?? [], [lines]);
  const matches = useMemo(() => journalMatches(rows, level, query), [rows, level, query]);
  const levels = useMemo(() => logLevels.map((id) => ({id, label:names[id] + (lines === null ? '' : ' · ' + (id==='todos' ? rows.length : rows.filter(row=>row.level===id).length))})), [lines, rows]);
  const folder = async (): Promise<void> => {
    const result = await callBridge(() => window.luxy.openLogsFolder());
    setFolderError(result.ok ? result.value.opened ? '' : 'Windows no ha abierto la carpeta de registros.' : result.error);
  };
  return <section className="log-journal">
    <header className="tool-page-head"><div><ButterflyTitle className="" scene={level}>Registros</ButterflyTitle><p>Lee un incidente junto a lo que ocurrió antes y después.</p></div>
      <div className="tool-actions"><button className="btn" onClick={() => void folder()}>Abrir carpeta</button><button className="btn" onClick={() => void reload(true)}>Actualizar</button></div></header>
    <div className="journal-tools"><label className="source-search">Buscar en el registro<input type="search" placeholder="Mensaje, trabajo o modelo" value={query} onChange={(e)=>setQuery(e.target.value)}/></label>
      <label className="check"><input type="checkbox" checked={live} onChange={(e)=>setLive(e.target.checked)}/>Seguir en directo</label></div>
    <ChoiceRail label="Nivel del registro" options={levels} value={level} change={setLevel}/>
    {failure && <Notice tone="fault">{failure}</Notice>}{folderError && <Notice tone="fault">{folderError}</Notice>}
    {lines === null ? !failure && <Skeleton rows={4}/> : matches.length ? <>
      <p className="journal-caption">{matches.length} eventos · Más recientes primero</p>
      <ol className="journal-rows">{matches.map((item) => <li key={item.index}><button type="button" data-level={item.level} onClick={() => setSelected({ rows, index:item.index })}>
        <time>{item.time || 'Sin hora'}</time><span className="journal-level">{item.level}</span><strong>{item.message}</strong><Icon name="chevron" size={15}/></button></li>)}</ol>
      </> : <p role="status">{rows.length ? 'Ningún evento coincide con el filtro.' : 'El agente todavía no ha escrito eventos.'}</p>}
    {selected && <EventContext records={selected.rows} start={selected.index} close={() => setSelected(null)}/>}
  </section>;
}

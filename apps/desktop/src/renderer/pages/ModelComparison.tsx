import { useState, type JSX } from 'react';
import { modelAvailability, type DirectoryRow } from './catalog-directory.js';
import { CatalogPairTests } from './CatalogPairTests.js';
import { ButterflyPerch } from '../butterfly/ButterflyPerch.js';
import { catalogOriginKey, type CatalogOrigin } from '../useCatalog.js';

type Spec = { label: string; values: [string, string] };
const tokens = (value: number | undefined): string => value === undefined ? 'Sin dato' : value.toLocaleString('es-ES');

export function modelComparison(left: DirectoryRow, right: DirectoryRow): Spec[] {
  const fields: [string, (row: DirectoryRow) => string][] = [
    ['Familia', (row) => row.family],
    ['Contexto en tokens', (row) => tokens(row.served?.declaredContext)],
    ['Salida máxima en tokens', (row) => tokens(row.served?.declaredOutputCap)],
    ['Capacidades declaradas', (row) => row.served?.declaredCapabilities?.join(', ') || 'Sin dato'],
    ['Niveles de razonamiento declarados', (row) => row.served?.reasoningEfforts?.join(', ') || 'Sin dato'],
    ['Registro en Luxy', (row) => row.resolved ? 'Registrado' : 'Fuera del registro'],
    ['Disponibilidad en este equipo', modelAvailability],
  ];
  return fields.map(([label, read]) => ({ label, values: [read(left), read(right)] }));
}

export function ModelComparison({ reference, current, origin, date, close }: {
  reference: DirectoryRow; current: DirectoryRow; origin: CatalogOrigin; date: string | null; close: () => void;
}): JSX.Element {
  const [differences, setDifferences] = useState(false);
  const specs = modelComparison(reference, current);
  const shown = differences ? specs.filter(({ values }) => values[0] !== values[1]) : specs;
  return <section className="model-comparison desk-reveal" aria-label="Comparación de fichas de modelos">
    <header><div><div className="butterfly-heading"><h3>Comparar fichas</h3>
      <ButterflyPerch place="panel" scene={JSON.stringify([reference.apiModel,current.apiModel])}/></div>
      <p>{origin.displayName} · {date ?? 'Fecha sin comprobar'}</p></div>
      <button type="button" className="btn btn--quiet" onClick={close}>Dejar de comparar</button></header>
    <CatalogPairTests key={JSON.stringify([catalogOriginKey(origin), reference.apiModel, current.apiModel])}
      pair={{ origin, names: [reference.apiModel, current.apiModel] }}/>
    <label className="check"><input type="checkbox" checked={differences} onChange={(event) => setDifferences(event.target.checked)}/>Solo diferencias</label>
    <table><thead><tr><td/><th scope="col">{reference.apiModel}</th><th scope="col">{current.apiModel}</th></tr></thead>
      <tbody>{shown.map(({label, values}) => <tr key={label} data-different={values[0] !== values[1]}>
        <th scope="row">{label}</th><td>{values[0]}</td><td>{values[1]}</td></tr>)}</tbody></table>
    {!shown.length && <p role="status">Las fichas coinciden en los campos disponibles.</p>}
  </section>;
}

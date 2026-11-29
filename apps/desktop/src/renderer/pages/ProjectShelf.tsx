import { useState, type JSX } from 'react';
import type { StoredAgentConfig } from '@luxy/shared';
import { normalizedSearchText } from '../conversation.js';
import { PROJECT_TYPE_LABELS } from '../project-profile.js';
import { Icon } from '../ui/Icon.js';
import { Empty } from '../ui/primitives.js';
import { ChoiceRail } from '../ui/ChoiceRail.js';

type Project = NonNullable<StoredAgentConfig['projects']>[string];

export function ProjectShelf({ projects, open, edit, trash }: {
  projects: [string, Project][];
  open: (alias: string, destination: 'conversaciones' | 'trabajos') => void;
  edit: (alias: string, project: Project) => void;
  trash: (alias: string) => void;
}): JSX.Element {
  const [query, setQuery] = useState('');
  const [view, setView] = useState<'permissions' | 'folders'>('permissions');
  const needle = normalizedSearchText(query);
  const matches = projects.filter(([alias, project]) => normalizedSearchText(
    [alias, project.displayName, project.type, project.description, ...(project.stack ?? [])].join(' '),
  ).includes(needle));
  if (!projects.length) return <Empty title="Ningún proyecto">Añade una carpeta para empezar.</Empty>;
  return <section className="project-shelf" aria-label="Carpetas de proyectos">
    <ChoiceRail label="Vista de proyectos" options={[{ id: 'permissions', label: 'Permisos por proyecto' }, { id: 'folders', label: 'Fichas de carpeta' }]}
      value={view} change={setView}/>
    {projects.length > 1 && <label className="review-search">Buscar proyecto por nombre o tecnología
      <input type="search" value={query} onChange={(event) => setQuery(event.target.value)} />
    </label>}
    {matches.length === 0 && <p role="status">Ningún proyecto coincide con la búsqueda.</p>}
    {view === 'permissions' ? <div className="project-access desk-reveal">
      {matches.length > 0 && <table><thead><tr><th scope="col">Proyecto</th><th scope="col">Editar</th><th scope="col">Commit</th><th scope="col">Push</th><th scope="col">Pruebas en Windows</th><th scope="col">Abrir</th></tr></thead>
        <tbody>{matches.map(([alias, project]) => <tr key={alias}>
          <th scope="row"><button className="project-dossier" onClick={() => edit(alias, project)}><Icon name="folder"/><span>{project.displayName || alias}<small>{alias}</small></span></button></th>
          <td data-field="Editar">{project.allowEdits ? 'Permitido' : 'Solo lectura'}</td>
          <td data-field="Commit">{project.allowCommit ? 'Con aprobación' : 'Desactivado'}</td>
          <td data-field="Push">{project.allowPush ? 'Con dos confirmaciones' : 'Desactivado'}</td>
          <td data-field="Pruebas en Windows">{project.allowHostChecks ? 'Permitidas' : 'Desactivadas'}</td>
          <td><div className="project-launches"><button type="button" onClick={() => open(alias, 'trabajos')}>Trabajos</button>
            <button type="button" onClick={() => open(alias, 'conversaciones')}>Conversaciones</button></div></td>
        </tr>)}</tbody></table>}
      </div> : <ul className="project-folders desk-reveal">{matches.map(([alias, project]) =>
      <li key={alias}><div className="project-folder__tab">
        <Icon name="folder" size={15} />{PROJECT_TYPE_LABELS[project.type] ?? 'Proyecto'}
      </div><div className="project-folder__sheet">
        <h2>{project.displayName?.trim() || alias}</h2>
        <p className="project-folder__path">{project.path}</p>
        {project.description && <p>{project.description}</p>}
        {Boolean(project.stack?.length) && <p>{project.stack?.join(' · ')}</p>}
        <div className="project-folder__links">
          <button type="button" className="btn" onClick={() => open(alias, 'conversaciones')}>Conversaciones</button>
          <button type="button" className="btn" onClick={() => open(alias, 'trabajos')}>Trabajos</button>
        </div>
        <details><summary>Ficha y permisos</summary>
          <dl><div><dt>Alias</dt><dd>{alias}</dd></div>
            <div><dt>Edición</dt><dd>{project.allowEdits ? 'Permitida' : 'Solo lectura'}</dd></div>
            <div><dt>Commit</dt><dd>{project.allowCommit ? 'Con aprobación' : 'Desactivado'}</dd></div>
            <div><dt>Push</dt><dd>{project.allowPush ? 'Con dos confirmaciones' : 'Desactivado'}</dd></div>
            <div><dt>Comprobaciones en Windows</dt><dd>{project.allowHostChecks ? 'Permitidas' : 'Desactivadas'}</dd></div>
            <div><dt>Comandos configurados</dt><dd>{project.testCommands.length}</dd></div>
          </dl>
          <div className="project-folder__links">
            <button type="button" className="btn" onClick={() => edit(alias, project)}>Editar ficha</button>
            <button type="button" className="btn btn--quiet btn--danger" onClick={() => trash(alias)}>Mover ficha a la papelera</button>
          </div>
        </details>
      </div></li>)}</ul>}
  </section>;
}

import { useEffect, useId, useMemo, useRef, useState, type FormEvent, type JSX } from 'react';
import { ISLAND_DRAFT_LIMIT, islandDraftText, type IslandAction, type IslandState } from '../../shared/island.js';
import { FormattedResponse } from '../formatted-response.js';
import { Icon } from '../ui/Icon.js';
import { IslandContext } from './IslandContext.js';
import { IslandHandle, IslandSettingsButton } from './IslandChrome.js';
import { IslandMark } from './IslandMark.js';
import { currentTarget } from './island-controls.js';

interface Props {
  state: IslandState;
  act: (action: IslandAction) => void;
  localError: string | null;
}

export function IslandComposer({state,act,localError}: Props): JSX.Element {
  const [prompt,setPrompt] = useState('');
  const [destination,setDestination] = useState<'conversation'|'job'>('conversation');
  const [requestedProject,setProject] = useState('');
  const [requestedProvider,setProvider] = useState('');
  const [model,setModel] = useState('');
  const [image,setImage] = useState(false);
  const [operation,setOperation] = useState<'capture'|'handoff'|null>(null);
  const input = useRef<HTMLTextAreaElement>(null);
  const resultPanel = useRef<HTMLElement>(null);
  const prefix = useId();
  const project = currentTarget(state.targets.projects, requestedProject);
  const provider = currentTarget(state.targets.providers, requestedProvider);
  const canSendImage = destination === 'conversation' && Boolean(state.context?.imageDataUrl);
  const attachment = image && canSendImage ? 'image' : 'text';
  const outgoing = useMemo(() => islandDraftText(prompt,state.context,attachment), [prompt,state.context,attachment]);
  const missingText = state.context !== null && attachment === 'text' && !state.context.text.trim();
  const tooLong = outgoing.length > ISLAND_DRAFT_LIMIT;
  const ready = !state.busy && !state.result && Boolean(project && provider && prompt.trim()) && !missingText && !tooLong;
  const error = localError ?? state.error;
  const missingTarget = !state.targets.projects.length || !state.targets.providers.length;
  const warning = error ?? (tooLong ? `La petición supera el límite de ${ISLAND_DRAFT_LIMIT} caracteres. Acorta el mensaje o quita el contexto.` : null);
  const notice = warning && <p className="isl-error isl-submit-error" role="alert" tabIndex={0}>{warning}</p>;
  useEffect(() => {
    if (state.result) resultPanel.current?.focus({preventScroll:true});
    else input.current?.focus({preventScroll:true});
  }, [state.session, state.result === null]);

  function submit(event: FormEvent): void {
    event.preventDefault();
    if (!ready) return;
    setOperation('handoff');
    act({type:'handoff',session:state.session,destination,project,provider,model:model.trim(),prompt,attachment});
  }

  return <main className="isl-sheet" aria-labelledby={prefix+'title'}>
    <header className="isl-sheet-header">
      <IslandHandle/>
      <div className="isl-identity"><IslandMark/><strong>Luxy</strong><i/><span>Isla</span></div>
      <IslandSettingsButton open={() => act({type:'openSettings'})}/>
      <button className="isl-icon-btn" type="button" title="Cerrar isla (Esc)" aria-label="Cerrar isla" onClick={() => act({type:'collapse'})}><Icon name="close" size={16}/></button>
    </header>
    {state.result ? <section className="isl-answer" ref={resultPanel} tabIndex={-1}>
      <div className="isl-scroll">
        <h1 id={prefix+'title'}>{state.result.jobId ? 'Trabajo creado' : 'Respuesta'}</h1>
        <div className="isl-model-answer"><FormattedResponse text={state.result.text}/></div>
      </div>
      {notice}
      <footer className="isl-footer"><button className="isl-text-button" type="button" onClick={() => act({type:'compose'})}><Icon name="plus" size={15}/>Nueva petición</button>
        {state.result.jobId && <button className="isl-primary" type="button" onClick={() => act({type:'openActivity'})}>Ver trabajo <Icon name="chevron" size={14}/></button>}
      </footer>
    </section> : <form className="isl-form" onSubmit={submit}>
      <div className="isl-scroll">
        <h1 id={prefix+'title'}>¿Qué necesitas?</h1>
        <div className="isl-intents" role="group" aria-label="Destino de la petición">
          <button type="button" disabled={state.busy} aria-pressed={destination === 'conversation'} onClick={() => setDestination('conversation')}><Icon name="chat" size={14}/> Consulta</button>
          <button type="button" disabled={state.busy} aria-pressed={destination === 'job'} onClick={() => setDestination('job')}><Icon name="tasks" size={14}/> Trabajo</button>
        </div>
        <label className="isl-sr" htmlFor={prefix+'prompt'}>Tu petición</label>
        <textarea id={prefix+'prompt'} className="isl-prompt" ref={input} value={prompt} rows={3}
          maxLength={ISLAND_DRAFT_LIMIT} placeholder={destination === 'conversation' ? 'Por ejemplo, explícame este error…' : 'Describe el trabajo que quieres crear…'}
          disabled={state.busy} onChange={(event) => setPrompt(event.target.value)} onKeyDown={(event) => {
            if (event.key === 'Enter' && event.ctrlKey && !event.shiftKey && !event.altKey && !event.repeat && !event.nativeEvent.isComposing) {
              event.preventDefault();
              if (ready) event.currentTarget.form?.requestSubmit();
            }
          }}/>
        <IslandContext context={state.context} available={state.sourceAvailable} busy={state.busy} attachment={attachment}
          canSendImage={canSendImage} setAttachment={(value) => setImage(value === 'image')}
          clear={() => {setImage(false);act({type:'clear',session:state.session});}}
          capture={(kind) => {setOperation('capture');setImage(false);act({type:'capture',session:state.session,kind});}}/>
        <div className="isl-targets">
          <label>Proyecto<select value={project} disabled={state.busy} onChange={(event) => setProject(event.target.value)}>
            {!project && <option value="">Elige proyecto</option>}
            {state.targets.projects.map((name) => <option key={name}>{name}</option>)}
          </select></label>
          <label>Proveedor<select value={provider} disabled={state.busy} onChange={(event) => {setProvider(event.target.value);setModel('');}}>
            {!provider && <option value="">Elige proveedor</option>}
            {state.targets.providers.map((name) => <option key={name}>{name}</option>)}
          </select></label>
          <label>Modelo<input type="text" value={model} disabled={state.busy} maxLength={200} placeholder="Por defecto"
            onChange={(event) => setModel(event.target.value)}/></label>
        </div>
        {missingTarget && <p className="isl-note">Configura un proyecto y un proveedor en Luxy para enviar la petición.</p>}
        {state.context && <details className="isl-preview">
          <summary>Ver petición completa</summary>
          <pre tabIndex={0} aria-label="Texto de la petición">{outgoing}</pre>
          {attachment === 'image' && <p className="isl-note">Se adjuntará la captura de esta ventana.</p>}
        </details>}
      </div>
      {notice}
      <footer className="isl-footer"><span className="isl-status" role="status">{state.busy
        ? operation === 'capture' ? 'Leyendo la ventana…' : destination === 'job' ? 'Creando trabajo…' : 'Esperando respuesta…'
        : state.context ? 'Contexto añadido' : 'Sin contexto adjunto'}</span>
        <button type="submit" className="isl-primary" disabled={!ready} aria-keyshortcuts="Control+Enter">
          {destination === 'job' ? 'Crear trabajo' : 'Preguntar'} <Icon name="send" size={15}/>
        </button></footer>
    </form>}
  </main>;
}

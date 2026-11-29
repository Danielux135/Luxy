import { useId, useRef, useState, type JSX } from 'react';
import type { IslandState } from '../../shared/island.js';
import { Icon } from '../ui/Icon.js';
import { StudioDialog } from '../ui/StudioDialog.js';

interface Props {
  context: IslandState['context'];
  available: boolean;
  busy: boolean;
  attachment: 'image' | 'text';
  canSendImage: boolean;
  capture: (kind: 'selection' | 'window') => void;
  clear: () => void;
  setAttachment: (attachment: 'text' | 'image') => void;
}

export function IslandContext({context,available,busy,attachment,canSendImage,capture,clear,setAttachment}: Props): JSX.Element {
  const title = useId();
  const imageTitle = useId();
  const [enlarged,setEnlarged] = useState(false);
  const [pixels,setPixels] = useState(false);
  const close = useRef<HTMLButtonElement>(null);
  return <section className="isl-context" aria-labelledby={title}>
    <div className="isl-section-head"><h2 id={title}>Contexto de la ventana</h2>
      {context && <button className="isl-text-button" type="button" onClick={clear} disabled={busy}>
        <Icon name="close" size={12}/> Quitar
      </button>}
    </div>
    {!context ? <>
      <div className="isl-capture-actions">
        <button type="button" onClick={() => capture('selection')} disabled={busy || !available}>
          <Icon name="clips" size={15}/> Texto seleccionado
        </button>
        <button type="button" onClick={() => capture('window')} disabled={busy || !available}>
          <Icon name="computer" size={16}/> Capturar ventana
        </button>
      </div>
      {!available && <p className="isl-note">Para añadir contexto, activa otra ventana y abre la isla con su atajo.</p>}
    </> : <div className="isl-source">
      <div className="isl-source-title"><Icon name={context.kind === 'window' ? 'computer' : 'clips'} size={15}/>
        <strong>{context.title || 'Ventana de origen'}</strong>
        <span>{context.kind === 'window' ? 'Captura' : 'Selección'}</span>
      </div>
      {context.kind === 'window' && context.imageDataUrl && <details className="isl-picture" open>
        <summary>Vista previa de la captura</summary>
        <button className="isl-enlarge" type="button" aria-haspopup="dialog" aria-label="Ampliar captura" title="Ampliar captura"
          onClick={() => {setPixels(false);setEnlarged(true);}}>
          <img src={context.imageDataUrl} alt={'Captura de ' + context.title}/><span>Ampliar</span>
        </button>
        {enlarged && <StudioDialog className="isl-image-dialog" labelledBy={imageTitle} initialFocus={close} onCancel={() => setEnlarged(false)}>
          <header><h2 id={imageTitle}>Captura de la ventana</h2><button type="button" ref={close} className="isl-icon-btn" aria-label="Cerrar vista ampliada" onClick={() => setEnlarged(false)}><Icon name="close" size={16}/></button></header>
          <p>{context.title}</p>
          <button type="button" className="isl-zoom" aria-pressed={pixels} onClick={() => setPixels(!pixels)}>{pixels ? 'Ajustar a la ventana' : 'Ver a tamaño original'}</button>
          <div tabIndex={0} className="isl-zoom-viewport" data-pixels={pixels} role="region" aria-label="Detalle de la captura">
            <img src={context.imageDataUrl} alt={'Captura ampliada de ' + context.title}/>
          </div>
        </StudioDialog>}
      </details>}
      {context.kind === 'window' && canSendImage && <div className="isl-format" role="group" aria-label="Contenido que se enviará">
        <span>Enviar</span>
        <button type="button" aria-pressed={attachment === 'text'} disabled={busy} onClick={() => setAttachment('text')}>Texto reconocido</button>
        <button type="button" aria-pressed={attachment === 'image'} disabled={busy} onClick={() => setAttachment('image')}>Imagen</button>
      </div>}
      {attachment === 'image' ? <p className="isl-note">La consulta incluirá la imagen que ves arriba.</p> : <>
        {context.kind === 'window' && <p className="isl-note">Se añadirá a tu petición el texto reconocido en la captura.</p>}
        {context.text.trim()
          ? <pre className="isl-fragment" tabIndex={0} aria-label={context.kind === 'window' ? 'Texto reconocido' : 'Selección capturada'}>{context.text}</pre>
          : <p className="isl-note">No se ha obtenido texto. Puedes quitar la captura y escribir la petición.</p>}
      </>}
      {context.notice && <p className="isl-note">{context.notice}</p>}
    </div>}
  </section>;
}

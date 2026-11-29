import { useMemo, useState, type JSX } from 'react';
import { createPortal } from 'react-dom';
import { Icon } from '../ui/Icon.js';
import { PromptSources } from '../ui/PromptSources.js';
import { examplePhrase, examplePromptPlan } from './prompt-source-example.js';

function PrintProofDialog({ onClose }: { onClose: () => void }): JSX.Element {
  const [excluded, setExcluded] = useState<string[]>([]);
  const plan = useMemo(() => examplePromptPlan(excluded), [excluded]);
  return <PromptSources mode="before" layers={plan.layers} promptText={plan.prompt}
    initialQuery={examplePhrase} onClose={onClose}
    notice="Ejemplo de imprenta. Retira un turno y comprueba dónde sigue apareciendo el color. Puedes probarlo sin enviar nada."
    onToggle={(id) => setExcluded((ids) => ids.includes(id) ? ids.filter((entry) => entry !== id) : [...ids, id])}/>;
}

export function PromptSourceExample(): JSX.Element {
  const [open, setOpen] = useState(false);
  return <>
    <button type="button" className="btn" aria-haspopup="dialog" onClick={() => setOpen(true)}>
      <Icon name="models" size={16}/>Probar «Antes de enviar»
    </button>
    {open && createPortal(<PrintProofDialog onClose={() => setOpen(false)}/>, document.body)}
  </>;
}

import { composeVaultPrompt, VAULT_RECENT_TURNS, type VaultPromptBlock } from '@luxy/shared';
import { useMemo, useState, type JSX } from 'react';
import type { PrivatePromptReceipt } from '../../../shared/private-prompt-receipt.js';
import { PromptSources, type PromptLayer } from '../../ui/PromptSources.js';
import { selectedPassageText } from '../../ui/ThreadQuoteText.js';
import { Icon } from '../../ui/Icon.js';
import type { PrivateTurn } from '../../useVault.js';

const labels: Record<string, string> = {
  'mensaje-nuevo': 'Tu mensaje',
  'turnos-recientes': 'Últimos mensajes',
  'encarnacion': 'Papel del personaje',
  'quien-eres': 'Ficha del personaje',
  instrucciones: 'Instrucciones del hilo',
  'recuerdos-lineas': 'Recuerdos recuperados',
  'recuerdo-citado': 'Cita recuperada',
  pendientes: 'Asuntos pendientes',
  recientes: 'Memorias de otros hilos',
  memoria: 'Memoria del hilo',
  'aviso-turnos-omitidos': 'Aviso de historial incompleto',
  'pendientes-ya-salio': 'Seguimiento de asuntos pendientes',
  iniciativa: 'Guía de iniciativa',
  'imagen-pendiente': 'Imagen pendiente',
  imagen: 'Instrucciones de imagen',
  forma: 'Estilo de respuesta',
  'guia-memoria': 'Guía de memoria',
  'instruccion-memoria': 'Actualización de la memoria',
};

function layer(block: VaultPromptBlock): PromptLayer {
  return { id: block.label, label: labels[block.label] ?? block.label, text: block.text, included: true };
}

export function privateDraftLayers(turns: PrivateTurn[], message: string, omitHistory: boolean): PromptLayer[] {
  // los dos bloques reproducibles sin abrir archivos usan el mismo compositor que el envío.
  const draft = composeVaultPrompt({ memory: null, turns, message: message.trim() });
  return draft.filter((block) => block.label === 'mensaje-nuevo' || block.label === 'turnos-recientes')
    .map((block) => block.label === 'turnos-recientes'
      ? { ...layer(block), optional: true, included: !omitHistory,
          detail: `${Math.min(turns.length, VAULT_RECENT_TURNS)} mensajes · Solo este envío` }
      : layer(block));
}

function PrivateDraftSources({ turns, message, omitHistory, onToggle, onClose }: {
  turns: PrivateTurn[]; message: string; omitHistory: boolean; onToggle: () => void; onClose: () => void;
}): JSX.Element {
  const layers = useMemo(() => privateDraftLayers(turns, message, omitHistory), [turns, message, omitHistory]);
  return <PromptSources mode="before" layers={layers} onClose={onClose} onToggle={onToggle}
    notice="Al enviar, la bóveda añade las instrucciones, la ficha del personaje, los recuerdos y las referencias a imágenes que correspondan. Un recuerdo puede citar texto que quites del historial. Después encontrarás «Ver fuentes» en la última respuesta mientras este hilo siga abierto." />;
}

function PrivateSentSources({ receipt, query, onClose }: {
  receipt: PrivatePromptReceipt; query: string; onClose: () => void;
}): JSX.Element {
  const layers = useMemo(() => receipt.blocks?.map(layer) ?? [], [receipt]);
  const prompt = useMemo(() => receipt.blocks?.map((block) => block.text).join('\n\n'), [receipt]);
  return <PromptSources mode="after" layers={layers} onClose={onClose} initialQuery={query}
    {...(prompt === undefined
      ? { error: 'El texto superó el límite de memoria del inspector. La bóveda no conservó una copia de este envío.' }
      : { promptText: prompt })}
    notice="Texto que la bóveda entregó al agente para esta respuesta. El recibo se conserva en memoria hasta el siguiente envío con respuesta, al salir de este hilo o al bloquear Privado." />;
}

export function PrivateDraftEntry({ turns, message, omitHistory, onToggle, disabled }: {
  turns: PrivateTurn[]; message: string; omitHistory: boolean; onToggle: () => void; disabled: boolean;
}): JSX.Element {
  const [open, setOpen] = useState(false);
  return <>
    <button type="button" className="btn btn--quiet" disabled={disabled || !message.trim()}
      aria-haspopup="dialog" onClick={() => setOpen(true)}>
      <Icon name="models" size={15} />{omitHistory ? 'Antes de enviar · sin historial' : 'Antes de enviar'}
    </button>
    {open && !disabled && <PrivateDraftSources turns={turns} message={message} omitHistory={omitHistory}
      onToggle={onToggle} onClose={() => setOpen(false)} />}
  </>;
}

export function PrivateReceiptEntry({ receipt }: { receipt: PrivatePromptReceipt }): JSX.Element {
  const [query, setQuery] = useState<string | null>(null);
  return <>
    <button type="button" className="btn btn--quiet" aria-haspopup="dialog"
      title="Selecciona una frase de esta respuesta para buscarla en sus fuentes"
      onMouseDown={(event) => event.preventDefault()} onClick={(event) => {
        const body = event.currentTarget.closest('.vault-turn')?.querySelector<HTMLElement>('.vault-turn__text');
        const phrase = body ? selectedPassageText(body, window.getSelection()) : '';
        event.currentTarget.focus({ preventScroll: true });
        setQuery(phrase);
      }}><Icon name="models" size={15} />Ver fuentes</button>
    {query !== null && <PrivateSentSources receipt={receipt} query={query} onClose={() => setQuery(null)} />}
  </>;
}

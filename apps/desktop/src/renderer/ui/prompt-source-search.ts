import { normalizedSearchText } from '../conversation.js';
import type { PromptPart } from '@luxy/shared';
import { findThreadPassage } from '../thread-find.js';
import { phraseEchoMatcher } from '../clip-phrases.js';

export interface PromptLayer {
  id: string;
  label: string;
  text: string;
  included: boolean;
  optional?: boolean | undefined;
  outsideBudget?: boolean;
  detail?: string | undefined;
  parts?: readonly PromptPart[] | undefined;
  cut?: { kind: 'end' | 'start' | 'summary' | 'summary-end'; original: number } | undefined;
}

export function promptHighlight(text: string, needle: string) {
  const passage = findThreadPassage(text, needle);
  if (!passage) return null;
  const match = passage.excerpt.substring(passage.matchStart, passage.matchEnd);
  const start = text.indexOf(match);
  if (!match || start < 0) return null;
  return { start, end: start + match.length };
}

export function searchPromptLayers(layers: readonly PromptLayer[], query: string, withEcho = false) {
  const needle = normalizedSearchText(query);
  const hits = new Map<string, NonNullable<ReturnType<typeof promptHighlight>>>();
  const echoes = new Map<string, NonNullable<ReturnType<typeof promptHighlight>>>();
  const echo = withEcho && needle ? phraseEchoMatcher(query) : null;
  let includedCount = 0;
  let includedHits = 0;
  let firstHit: string | undefined;
  let firstIncludedHit: string | undefined;
  for (const layer of layers) {
    if (layer.included) includedCount++;
    const match = promptHighlight(layer.text, needle);
    if (!match) {
      const partial = layer.included && echo ? echo(layer.text) : null;
      if (partial) echoes.set(layer.id, partial);
      continue;
    }
    hits.set(layer.id, match);
    firstHit ??= layer.id;
    if (layer.included) {
      includedHits++;
      firstIncludedHit ??= layer.id;
    }
  }
  return { needle, hits, echoes, includedCount, includedHits, firstHit: firstIncludedHit ?? echoes.keys().next().value ?? firstHit };
}

/** un intervalo procede del compositor, nunca de una cabecera escrita por el usuario. */
export function inspectionLayers(blocks: readonly PromptLayer[]): PromptLayer[] {
  return blocks.flatMap((block) => {
    if (!block.parts?.length) return [block];
    const out: PromptLayer[] = [];
    let offset = 0;
    function add(end: number, label: string, detail?: string): void {
      const text = block.text.substring(offset, end);
      if (text.trim()) out.push({ id: `${block.id}/${offset}`, label, text, included: block.included, detail });
      offset = end;
    }
    for (const part of block.parts) {
      add(part.start, block.label);
      const names = { clip: 'Recorte', turn: 'Mensaje del historial', memory: 'Memoria de otra conversación', attachment: 'Referencia a adjunto' };
      add(part.start + part.length, `${names[part.kind]} ${part.ordinal}`,
        part.shortened ? (part.kind === 'memory' ? 'Para que cupiera esta memoria se retiró contenido antiguo; sólo se muestra lo que entró.' : 'El recorte termina aquí: la selección original era más larga.') : part.kind === 'attachment' ? 'Se incluyó esta descripción, no el archivo.' : undefined);
    }
    add(block.text.length, block.label);
    return out;
  });
}

export function cutDescription(cut: PromptLayer['cut']): string {
  if (!cut) return '';
  const where = { end: 'Corte al final del texto mostrado', start: 'Se omitió el inicio de la respuesta anterior',
    summary: 'Se envió la versión resumida, no todos los campos', 'summary-end': 'Se resumieron los campos y se cortó el final' };
  return `${where[cut.kind]}. Tamaño antes de ajustar: ${cut.original} caracteres.`;
}

export function selectedPromptLayer(layers: readonly PromptLayer[], selection: string | undefined, firstHit: string | undefined) {
  return layers.find((layer) => layer.id === selection) ?? layers.find((layer) => layer.id === firstHit)
    ?? layers.find((layer) => layer.included) ?? layers[0];
}

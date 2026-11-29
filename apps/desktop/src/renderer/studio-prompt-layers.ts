import { z } from 'zod';
import type { PromptLayer } from './ui/PromptSources.js';

export const STUDIO_PROMPT_SEPARATOR = '\n\n---\n\n';

export const studioSourceKindSchema = z.enum(['draft', 'own', 'turn', 'recall', 'continuation']);
type StudioSourceKind = z.infer<typeof studioSourceKindSchema>;

export interface StudioPromptLayer extends PromptLayer {
  kind: StudioSourceKind;
  ordinal?: number;
}

export function studioLayerLabel(kind: StudioSourceKind, ordinal?: number): string {
  switch (kind) {
    case 'draft': return 'Tu mensaje';
    case 'own': return 'Memoria de este hilo';
    case 'turn': return `Turno ${ordinal}`;
    case 'recall': return 'Memoria de otra conversación';
    case 'continuation': return 'Fragmento que continúas';
  }
}

/** el texto del plan es el bloque que viaja, también cuando el límite lo acorta. */
export function studioPromptLayer(
  kind: StudioSourceKind, id: string, text: string, ordinal?: number, label?: string,
): StudioPromptLayer {
  return {
    id, kind, text, label: label ?? studioLayerLabel(kind, ordinal),
    ...(ordinal === undefined ? {} : { ordinal }),
    included: false, optional: kind !== 'draft' && kind !== 'continuation',
  };
}

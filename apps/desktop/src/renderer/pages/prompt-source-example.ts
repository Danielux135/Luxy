import type { StudioJob } from '@luxy/shared';
import { composeConversationPrompt } from '../conversation.js';

export const examplePhrase = 'azul cobalto';

const draft = 'Escribe a la imprenta para confirmar la tinta y el papel de la tirada.';

function printProof(id: string, at: string, question: string, answer: string): StudioJob {
  return {
    id, shortId: 'MUESTRA', origin: 'studio', targetMachineId: '00000000-0000-4000-8000-000000000001',
    projectAlias: 'imprenta', provider: 'codex', model: null, priority: 0,
    prompt: question, resultSummary: answer, status: 'completed', claimedBy: null,
    createdAt: at, startedAt: at, completedAt: at, errorMessage: null,
    metadata: {
      studioMode: 'conversation', conversationId: '00000000-0000-4000-8000-000000000002', conversationTurnId: id,
      conversationTitle: 'Pruebas de imprenta', conversationUserMessage: question, comparisonIndex: 0,
    },
  };
}

// el ejemplo pasa por el mismo cálculo que un borrador y nunca crea trabajos.
const proofs = [
  printProof('00000000-0000-4000-8000-000000000003', '2026-01-10T10:00:00Z', '¿Qué tinta elegimos para la portada?',
    'Para la primera tirada elegimos azul cobalto. Dejaremos el título en el blanco del papel.'),
  printProof('00000000-0000-4000-8000-000000000004', '2026-01-10T10:05:00Z', '¿Cómo quedó la prueba sobre papel marfil?',
    'En la prueba de imprenta, el azul cobalto conservó el contraste sobre el papel marfil.'),
];

export function examplePromptPlan(excluded: readonly string[]) {
  return composeConversationPrompt(proofs, draft, proofs, null, [], excluded);
}

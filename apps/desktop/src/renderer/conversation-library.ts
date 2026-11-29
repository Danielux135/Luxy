import { z } from 'zod';
import type { ConversationSummary } from './conversation.js';

const LibraryLocationSchema = z.object({
  archived: z.boolean(),
  conversationId: z.string().min(1).nullable(),
  pane: z.enum(['history', 'reader']).optional(),
});

export type LibraryLocation = z.infer<typeof LibraryLocationSchema>;

export function readLibraryLocation(value: string | null): LibraryLocation | null {
  if (value === null) return null;
  try {
    const parsed = LibraryLocationSchema.safeParse(JSON.parse(value));
    return parsed.success ? parsed.data : null;
  } catch {
    return null;
  }
}

/** la entrada expresa a Archivadas se resuelve al montar, antes de recuperar el último hilo. */
export function libraryArrival(value: string | null, archived: boolean): {
  location: LibraryLocation | null;
  openPicker: boolean;
} {
  if (archived) return { location: { archived: true, conversationId: null, pane: 'history' }, openPicker: true };
  return { location: readLibraryLocation(value), openPicker: false };
}

/** el hilo puede haber cambiado de carpeta o haberse borrado en otro equipo */
export function initialLibrarySelection(
  conversations: ConversationSummary[],
  location: LibraryLocation | null,
): string | null {
  const remembered = conversations.find((item) => item.id === location?.conversationId);
  if (remembered !== undefined) return remembered.id;
  const archived = location?.archived ?? false;
  return conversations.find((item) => (item.archivedAt !== null) === archived)?.id ?? null;
}

/** mantiene el puesto en la lista tras borrar, incluso al quitar el último */
export function selectionAfterDeletion(
  list: ConversationSummary[],
  targetId: string,
): string | null {
  const index = list.findIndex((item) => item.id === targetId);
  if (index < 0) return list[0]?.id ?? null;
  return list[index + 1]?.id ?? list[index - 1]?.id ?? null;
}

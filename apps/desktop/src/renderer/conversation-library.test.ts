import { describe, expect, it } from 'vitest';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { ConversationActions, ConversationLibrary, MoveToTrashDialog } from './pages/ConversationLibrary.js';
import {
  initialLibrarySelection,
  libraryArrival,
  readLibraryLocation,
  selectionAfterDeletion,
} from './conversation-library.js';
import type { ConversationSummary } from './conversation.js';
import type { TrashAuthorization } from './pages/vault/StudioTrashPanel.js';

const access: TrashAuthorization = {
  scope: 'cuenta', owner: 'cuenta@example.test', email: 'cuenta@example.test', state: 'ready', message: '',
  busy: false, error: null, recheck() {}, async authenticate() {},
};

function thread(id: string, archived = false): ConversationSummary {
  const timestamp = '2026-01-12T10:15:00Z';
  return {
    id,
    title: id,
    archivedAt: archived ? timestamp : null,
    updatedAt: timestamp,
    libraryUpdatedAt: timestamp,
    jobs: [],
  };
}

describe('ubicación del historial de Conversaciones', () => {
  const archived = thread('primera', true);
  const active = thread('segunda');
  const other = thread('tercera');
  const library = [archived, active, other];

  it('abre el selector en Archivadas antes que el hilo recordado, también con la carpeta vacía', () => {
    const saved = JSON.stringify({ archived: false, conversationId: active.id, pane: 'reader' });
    const arrival = libraryArrival(saved, true);
    expect(arrival.openPicker).toBe(true);
    expect(initialLibrarySelection(library, arrival.location)).toBe(archived.id);
    expect(initialLibrarySelection([active], arrival.location)).toBeNull();
    const ordinary = libraryArrival(saved, false);
    expect(ordinary.openPicker).toBe(false);
    expect(initialLibrarySelection(library, ordinary.location)).toBe(active.id);
  });

  it('abre Activas por defecto aunque el hilo más reciente esté archivado', () => {
    expect(initialLibrarySelection(library, null)).toBe(active.id);
    expect(initialLibrarySelection([archived], null)).toBeNull();
  });

  it('al regresar conserva el hilo y lo sigue si cambió de carpeta fuera de esta ventana', () => {
    expect(initialLibrarySelection(library, { archived: true, conversationId: archived.id })).toBe(
      archived.id,
    );
    expect(initialLibrarySelection(library, { archived: false, conversationId: archived.id })).toBe(
      archived.id,
    );
    expect(initialLibrarySelection(library, { archived: false, conversationId: other.id })).toBe(
      other.id,
    );
  });

  it('al faltar el hilo guardado se queda en la carpeta elegida, también cuando está vacía', () => {
    const missing = { archived: true, conversationId: 'eliminada' };
    expect(initialLibrarySelection(library, missing)).toBe(archived.id);
    expect(initialLibrarySelection([active], missing)).toBeNull();
  });

  it('tras eliminar conserva el vecino más próximo dentro de los resultados visibles', () => {
    expect(selectionAfterDeletion(library, active.id)).toBe(other.id);
    expect(selectionAfterDeletion(library, other.id)).toBe(active.id);
    expect(selectionAfterDeletion([archived], archived.id)).toBeNull();
    expect(selectionAfterDeletion([active], 'filtrada')).toBe(active.id);
  });

  it('ignora una ubicación antigua o dañada y admite una carpeta sin hilo', () => {
    for (const raw of [null, '{', 'null', '[]', '{"archived":"false","conversationId":2}']) {
      expect(readLibraryLocation(raw)).toBeNull();
    }
    expect(readLibraryLocation(JSON.stringify({ archived: true, conversationId: null }))).toEqual({
      archived: true,
      conversationId: null,
    });
    expect(
      readLibraryLocation(
        JSON.stringify({ archived: true, conversationId: archived.id, pane: 'reader' }),
      ),
    ).toEqual({ archived: true, conversationId: archived.id, pane: 'reader' });
  });
});

describe('controles del historial', () => {
  it.each([[false, 'Archivar'], [true, 'Volver a Activas']] as const)(
    'ofrece la acción de carpeta (%s) junto al traslado a la papelera',
    (archived, action) => {
      const html = renderToStaticMarkup(createElement(ConversationActions, {
        archived, busy: true, onArchive() {}, onTrash() {},
      }));
      expect(html).toContain('aria-label="Organizar conversación"');
      expect(html).toContain(action);
      expect(html).toContain('Mover a la papelera');
      expect(html.match(/disabled=""/g)).toHaveLength(2);
    },
  );
  it('en el historial solo ofrece Activas y Archivadas; la papelera se abre en Privado', () => {
    const html = renderToStaticMarkup(
      createElement(ConversationLibrary, {
        archived: true,
        activeCount: 3,
        archivedCount: 0,
        query: '',
        selectedId: null,
        selectedTitle: null,
        draftFor: () => '',
        onClose() {},
        onNew() {},
        visible: [],
        busy: false,
        loading: false,
        failed: false,
        onQuery() {},
        onFolder() {},
        onOpen() {},
      }),
    );
    expect(html).toContain('aria-label="Activas (3)" aria-pressed="false"');
    expect(html).toContain('aria-label="Archivadas (0)" aria-pressed="true"');
    expect(html).not.toContain('Papelera');
    expect(html).toContain('Sin conversaciones archivadas');
    expect(html).toContain('Cambiar de conversación');
  });

  it.each([true, false])(
    'nombra el hilo, explica el plazo y bloquea el traslado con trabajos en curso (%s)',
    (running) => {
      const html = renderToStaticMarkup(
        createElement(MoveToTrashDialog, {
          title: 'Preguntas de ayer',
          busy: false,
          running,
          error: null,
          access,
          onClose() {},
          onMove() {},
        }),
      );
      expect(html).toContain('¿Mover «Preguntas de ayer» a la papelera?');
      expect(html).toContain('siete días');
      expect(html).not.toContain('Esta acción es permanente.');
      expect(html).toContain('>Cancelar</button>');
      expect(/disabled="">Mover a la papelera/.test(html)).toBe(running);
    },
  );
  it.each(['personal', 'session', 'checking', 'forbidden', 'service', 'unlinked'] as const)(
    'explica %s en el mismo diálogo y reserva la contraseña para estados que la resuelven', (state) => {
    const html = renderToStaticMarkup(
      createElement(MoveToTrashDialog, {
        title: 'Hilo activo',
        busy: false,
        running: false,
        error: null,
        access: { ...access, owner: null, state, message: 'Motivo de acceso' },
        onClose() {},
        onMove() {},
      }),
    );
    expect(html).toContain('Motivo de acceso');
    expect(html.includes('type="password"')).toBe(state === 'personal' || state === 'session');
    expect(html.includes('Volver a comprobar')).toBe(['forbidden','service','unlinked'].includes(state));
    expect(html).not.toContain('>Mover a la papelera</button>');
  });
});

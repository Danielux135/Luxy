import type { StudioPromptLayer } from './studio-prompt-layers.js';

const REVIEW_LIMIT = 80;
interface Review {
  excluded: readonly string[];
  context: readonly Pick<StudioPromptLayer, 'id' | 'text'>[];
}

function contextLayers(layers: readonly StudioPromptLayer[]): StudioPromptLayer[] {
  return layers.filter((layer) => layer.included && layer.kind !== 'draft');
}

function expiredKey(draftKey: string): string {
  return JSON.stringify(['source-review', draftKey, 'expired']);
}

// la identidad y el texto importan: dos turnos distintos pueden contener la misma frase.
export function reviewedContextMatches(review: Review, layers: readonly StudioPromptLayer[]): boolean {
  const current = contextLayers(layers);
  return review.context.length === current.length && current.every((layer, index) =>
    review.context[index]?.id === layer.id && review.context[index]?.text === layer.text);
}

export class StudioDraftReviews {
  private readonly entries = new Map<string, Review>();
  constructor(private readonly drafts: Map<string, string>) {}

  get(key: string): Review | undefined { return this.entries.get(key); }

  delete(key: string): void {
    this.entries.delete(key);
    this.drafts.delete(expiredKey(key));
  }

  needsFreshReview(key: string): boolean { return this.drafts.has(expiredKey(key)); }

  initialExclusions(key: string, layers: readonly StudioPromptLayer[]): readonly string[] {
    const known = this.entries.get(key);
    if (known) return known.excluded;
    // tras un desalojo se desconoce qué eligió en ese hilo. Incluso las fuentes que ahora
    // no caben se empiezan retiradas, porque soltar otras les abriría espacio.
    return this.needsFreshReview(key) ? layers.filter((layer) => layer.kind !== 'draft' && layer.kind !== 'continuation').map((layer) => layer.id) : [];
  }

  approve(key: string, excluded: readonly string[], layers: readonly StudioPromptLayer[]): void {
    this.delete(key);
    if (this.entries.size >= REVIEW_LIMIT) {
      const oldest = this.entries.keys().next();
      if (!oldest.done) {
        this.entries.delete(oldest.value);
        // la caché del borrador retiene una marca, nunca el contenido de la revisión expulsada.
        this.drafts.set(expiredKey(oldest.value), '');
      }
    }
    const context = contextLayers(layers).map(({ id, text }) => ({ id, text }));
    this.entries.set(key, { excluded, context });
  }
}

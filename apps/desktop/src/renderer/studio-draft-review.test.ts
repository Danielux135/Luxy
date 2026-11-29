import { describe, expect, it } from 'vitest';
import { reviewedContextMatches, StudioDraftReviews } from './studio-draft-review.js';
import { studioPromptLayer } from './studio-prompt-layers.js';

describe('revisión de las fuentes por borrador', () => {
  const source = { ...studioPromptLayer('turn', 'turn:primero', 'La tinta es azul.', 1), included: true };
  const draft = { ...studioPromptLayer('draft', 'draft', 'Escribe a imprenta.'), included: true };

  it('guarda las exclusiones de dos hilos por separado y enviar uno conserva el otro', () => {
    const reviews = new StudioDraftReviews(new Map());
    reviews.approve('primero', [source.id], [draft, { ...source, included: false }]);
    reviews.approve('segundo', [], [source, draft]);
    expect(reviews.get('primero')?.excluded).toEqual([source.id]);
    expect(reviews.get('segundo')?.excluded).toEqual([]);
    reviews.delete('segundo');
    expect(reviews.get('primero')?.context).toEqual([]);
  });

  it('editar la pregunta conserva la revisión y cualquier cambio en una fuente incluida exige volver a verla', () => {
    const reviews = new StudioDraftReviews(new Map());
    reviews.approve('hilo', [], [source, draft]);
    const original = reviews.get('hilo');
    if (!original) throw Error('Falta la revisión de la prueba.');
    expect(reviewedContextMatches(original, [source, { ...draft, text: 'Actualiza el saludo.' }])).toBe(true);
    expect(reviewedContextMatches(original, [{ ...source, text: 'Otro color.' }, draft])).toBe(false);
    expect(reviewedContextMatches(original, [{ ...source, id: 'turn:otro' }, draft])).toBe(false);
    expect(reviewedContextMatches(original, [draft])).toBe(false);
  });

  it('al superar las 80 revisiones empieza con las fuentes opcionales retiradas, incluso las que no cabían', () => {
    const drafts = new Map<string, string>();
    const reviews = new StudioDraftReviews(drafts);
    const layers = [source, { ...source, id: 'fuera', included: false, optional: false }, draft];
    expect(reviews.initialExclusions('nueva', layers)).toEqual([]);
    for (let index = 0; index < 80; index++) reviews.approve(String(index), [source.id], layers);
    expect(reviews.get('0')).toBeDefined();
    expect(reviews.needsFreshReview('nueva')).toBe(false);
    reviews.approve('nueva', [], layers);
    expect(reviews.get('0')).toBeUndefined();
    expect(reviews.needsFreshReview('0')).toBe(true);
    expect(reviews.needsFreshReview('nunca-visto')).toBe(false);
    expect(reviews.initialExclusions('nunca-visto', layers)).toEqual([]);
    expect(reviews.initialExclusions('0', layers)).toEqual([source.id, 'fuera']);
    expect(reviews.needsFreshReview('1')).toBe(false);
    expect(reviews.initialExclusions('1', layers)).toEqual([source.id]);
    reviews.delete('0');
    expect(reviews.needsFreshReview('0')).toBe(false);
    expect(drafts.size).toBe(0);
  });
});

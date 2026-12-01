import { describe, expect, it } from 'vitest';
import { readStudioReceipt, saveStudioReceipt } from './studio-source-receipt.js';
import { STUDIO_PROMPT_SEPARATOR, type StudioPromptLayer } from './studio-prompt-layers.js';
import { MAX_PROMPT_LENGTH, type PromptPart } from '@luxy/shared';
import { composeConversationPrompt } from './conversation.js';
import { inspectionLayers } from './ui/prompt-source-search.js';
import { addDeskClip, composeClips } from './clips.js';

function testStorage(): Storage {
  const entries = new Map<string, string>();
  return {
    get length() { return entries.size; },
    getItem: (key) => entries.get(key) ?? null,
    setItem(key, value) { entries.set(key, value); },
    clear() { entries.clear(); },
    removeItem(key) { entries.delete(key); },
    key: (index) => [...entries.keys()][index] ?? null,
  };
}

const layers: StudioPromptLayer[] = [
  { id: 'turn:private-id', kind: 'turn', label: 'Mi etiqueta', ordinal: 3,
    text: 'Usuario:\nprimer texto\n\nAsistente:\nazul cobalto', included: true },
  { id: 'draft', kind: 'draft', label: 'Tu mensaje',
    text: `Usuario:\n🌲 bloque ${STUDIO_PROMPT_SEPARATOR} con el propio separador\n\nAsistente:`, included: true },
  { id: 'recall:other', kind: 'recall', label: 'Conversación elegida', text: 'dato excluido', included: false },
];
const prompt = layers.filter((item) => item.included).map((item) => item.text).join(STUDIO_PROMPT_SEPARATOR);
const job = { id: '11111111-1111-4111-8111-111111111111', prompt };

describe('índice local de la petición de Studio', () => {
  it('conserva un recorte real en el envío y detecta la manipulación de su posición', async () => {
    const clips = addDeskClip([], { conversationId: 'test', turnId: 'one', jobId: 'abc', threadTitle: 'Papel', question: '¿Cuál?', model: 'Local', text: 'Árbol de cobre.' }, 'c').clips;
    const parts: PromptPart[] = [];
    const message = composeClips(clips, parts);
    const plan = composeConversationPrompt([], message, [], null, [], [], parts);
    const made = { ...job, prompt: plan.prompt };
    const storage = testStorage();
    expect(await saveStudioReceipt(made, plan, () => storage)).toBe(true);
    const result = await readStudioReceipt(made, () => storage);
    expect(result.budget).toBe(MAX_PROMPT_LENGTH);
    expect(inspectionLayers(result.layers).find((s) => s.label === 'Recorte 1')?.text).toBe(message);
    const key = storage.key(0) ?? '';
    const raw = storage.getItem(key) ?? '';
    expect(raw).not.toContain('cobre');
    const changed = raw.replace(/"start":\d+/u, '"start":1');
    expect(changed).not.toBe(raw);
    storage.setItem(key, changed);
    expect((await readStudioReceipt(made, () => storage)).notice).toContain('no coincide');
  });
  it('lee un índice anterior sin inventar el presupuesto ni afirmar que no hubo corte', async () => {
    const storage = testStorage();
    const spans = [{ kind: 'draft', length: prompt.length }];
    const bytes = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(JSON.stringify([job.id, prompt, [['draft', prompt.length, null]]])));
    const digest = Array.from(new Uint8Array(bytes), b => b.toString(16).padStart(2, '0')).join('');
    storage.setItem('luxy.studio.source-index.v1', JSON.stringify([{ id: job.id, digest, spans }]));
    const result = await readStudioReceipt(job, () => storage);
    expect(result.layers[0]?.label).toBe('Tu mensaje'); expect(result.budget).toBeUndefined();
    expect(result.notice).toContain('no registra');
  });
  it('reabre el texto recibido sin escribir texto, títulos ni identificadores de fuentes', async () => {
    const storage = testStorage();
    expect(await saveStudioReceipt(job, { prompt, layers }, () => storage)).toBe(true);
    const index = storage.getItem(storage.key(0) ?? '');
    expect(index).not.toMatch(/cobalto|etiqueta|🌲|excluido|private-id|Conversación elegida/);
    const receipt = await readStudioReceipt(job, () => storage);
    expect(receipt.layers.filter((layer) => layer.included).map((layer) => [layer.label, layer.text])).toEqual([
      ['Turno 3', layers[0]!.text], ['Tu mensaje', layers[1]!.text],
    ]);
    expect(receipt.layers.at(-1)).toMatchObject({ kind: 'recall', included: false, text: '' });
    const changed = { ...job, prompt: prompt.replace('cobalto', 'oscuro!') };
    expect(await saveStudioReceipt(changed, { prompt, layers }, () => storage)).toBe(false);
    expect((await readStudioReceipt(changed, () => storage)).layers).toMatchObject([
      { label: 'Petición registrada', text: changed.prompt },
    ]);
  });

  it('un trabajo antiguo conserva la petición sin inferir sus fuentes por las cabeceras', async () => {
    const result = await readStudioReceipt(job, testStorage);
    expect(result.layers).toHaveLength(1);
    expect(result.layers[0]?.text).toBe(prompt);
    expect(result.notice).toContain('no conserva el desglose');
  });

  it('alterar un número de turno con el texto intacto también invalida la atribución', async () => {
    const storage = testStorage();
    expect(await saveStudioReceipt(job, { prompt, layers }, () => storage)).toBe(true);
    const key = storage.key(0) ?? '';
    const raw = storage.getItem(key) ?? '';
    expect(raw).toContain('"ordinal":3');
    storage.setItem(key, raw.replace('"ordinal":3', '"ordinal":4'));
    const result = await readStudioReceipt(job, () => storage);
    expect(result.layers).toHaveLength(1);
    expect(result.layers[0]?.label).toBe('Petición registrada');
    expect(result.notice).toContain('no coincide');
  });

  it('una entrada dañada no impide leer las válidas y la indisponibilidad del almacén permite buscar', async () => {
    const storage = testStorage();
    await saveStudioReceipt(job, { prompt, layers }, () => storage);
    const key = storage.key(0) ?? '';
    const initial = storage.getItem(key) ?? '[]';
    storage.setItem(key, JSON.stringify([{}, ...(JSON.parse(initial) as unknown[])]));
    expect((await readStudioReceipt(job, () => storage)).layers.filter((layer) => layer.included)).toHaveLength(2);
    storage.setItem(key, '{');
    const broken = await readStudioReceipt(job, () => storage);
    expect(broken.notice).toContain('No se ha podido leer');
    expect(broken.layers[0]?.text).toBe(prompt);
    expect(await saveStudioReceipt(job, { prompt, layers }, () => { throw Error('denegado'); })).toBe(false);
  });

  it('retiene los 80 índices más recientes y conserva la petición íntegra del anterior', async () => {
    const storage = testStorage();
    const jobs = Array.from({ length: 81 }, () => ({ id: crypto.randomUUID(), prompt }));
    for (const item of jobs) await saveStudioReceipt(item, { prompt, layers }, () => storage);
    expect((await readStudioReceipt(jobs[0]!, () => storage)).layers).toHaveLength(1);
    expect((await readStudioReceipt(jobs[1]!, () => storage)).layers.filter((layer) => layer.included)).toHaveLength(2);
    expect((await readStudioReceipt(jobs[80]!, () => storage)).layers.filter((layer) => layer.included)).toHaveLength(2);
  });
});

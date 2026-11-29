import { describe, expect, it } from 'vitest';
import { readStudioReceipt, saveStudioReceipt } from './studio-source-receipt.js';
import { STUDIO_PROMPT_SEPARATOR, type StudioPromptLayer } from './studio-prompt-layers.js';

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
  it('reabre el texto recibido sin escribir texto, títulos ni identificadores de fuentes', async () => {
    const storage = testStorage();
    expect(await saveStudioReceipt(job, { prompt, layers }, () => storage)).toBe(true);
    const index = storage.getItem(storage.key(0) ?? '');
    expect(index).not.toMatch(/cobalto|etiqueta|🌲|excluido|private-id|Conversación elegida/);
    const receipt = await readStudioReceipt(job, () => storage);
    expect(receipt.layers.map((layer) => [layer.label, layer.text])).toEqual([
      ['Turno 3', layers[0]!.text], ['Tu mensaje', layers[1]!.text],
    ]);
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
    expect((await readStudioReceipt(job, () => storage)).layers).toHaveLength(2);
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
    expect((await readStudioReceipt(jobs[1]!, () => storage)).layers).toHaveLength(2);
    expect((await readStudioReceipt(jobs[80]!, () => storage)).layers).toHaveLength(2);
  });
});

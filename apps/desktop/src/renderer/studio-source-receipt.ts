import { z } from 'zod';
import { MAX_PROMPT_LENGTH, promptPartSchema, validPromptParts, type StudioJob } from '@luxy/shared';
import { STUDIO_PROMPT_SEPARATOR, studioLayerLabel, studioSourceKindSchema, type StudioPromptLayer } from './studio-prompt-layers.js';

const RECEIPT_KEY = 'luxy.studio.source-index.v1';
const RECEIPT_LIMIT = 80;
const spanSchema = z.object({
  kind: studioSourceKindSchema,
  length: z.number().int().min(1).max(MAX_PROMPT_LENGTH),
  ordinal: z.number().int().positive().optional(),
  cut: z.object({ kind: z.enum(['end', 'start', 'summary', 'summary-end']), original: z.number().int().positive() }).strict().optional(),
  parts: z.array(promptPartSchema).max(MAX_PROMPT_LENGTH).optional(),
}).strict().refine((span) => (!span.parts || (span.kind === 'draft' && span.parts.every((p) => p.kind === 'clip') && validPromptParts(span.parts, span.length))));

const receiptSchema = z.object({
  id: z.string().uuid(),
  digest: z.string().regex(/^[a-f0-9]{64}$/),
  spans: z.array(spanSchema).min(1).max(Math.ceil(MAX_PROMPT_LENGTH / STUDIO_PROMPT_SEPARATOR.length)),
  budget: z.number().int().positive().optional(),
  omitted: z.array(z.object({ kind: studioSourceKindSchema, ordinal: z.number().int().positive().optional(),
    original: z.number().int().nonnegative(), removed: z.boolean() }).strict()).max(256).optional(),
}).strict();
type Receipt = z.infer<typeof receiptSchema>;

function receiptEntries(storage: Storage): Receipt[] {
  const raw = storage.getItem(RECEIPT_KEY);
  if (!raw) return [];
  const entries: unknown = JSON.parse(raw);
  if (!Array.isArray(entries)) throw new Error('El índice local de fuentes no tiene el formato esperado.');
  return entries.slice(0, RECEIPT_LIMIT).flatMap((entry: unknown) => {
    const checked = receiptSchema.safeParse(entry);
    return checked.success ? [checked.data] : [];
  });
}

async function digestOf(job: Pick<StudioJob, 'id' | 'prompt'>, spans: Receipt['spans'], budget?: number, omitted?: Receipt['omitted']): Promise<string> {
  // un tipo o número de turno dañado también invalida la etiqueta, aunque el texto siga intacto.
  const material = JSON.stringify([job.id, job.prompt, spans.map((span) => [span.kind, span.length, span.ordinal ?? null,
    ...(span.cut || span.parts ? [span.cut ?? null, span.parts ?? null] : [])]), ...(budget !== undefined || omitted ? [budget ?? null, omitted ?? null] : [])]);
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(material));
  return Array.from(new Uint8Array(digest), (value) => value.toString(16).padStart(2, '0')).join('');
}

/** en disco solo hay huella, tipo, número de turno y longitud, nunca títulos ni texto. */
export async function saveStudioReceipt(
  job: Pick<StudioJob, 'id' | 'prompt'>,
  plan: { prompt: string; layers: StudioPromptLayer[] },
  storageFor: () => Storage = () => window.localStorage,
): Promise<boolean> {
  if (job.prompt !== plan.prompt) return false;
  const included = plan.layers.filter((layer) => layer.included);
  if (included.map((layer) => layer.text).join(STUDIO_PROMPT_SEPARATOR) !== job.prompt) return false;
  try {
    const spans = included.map(({ kind, text, ordinal, cut, parts }) => spanSchema.parse({
      kind, length: text.length, ...(ordinal === undefined ? {} : { ordinal }),
      ...(cut ? { cut } : {}), ...(parts?.length ? { parts } : {}),
    }));
    const omitted = plan.layers.filter((layer) => !layer.included).map(({ kind, ordinal, text, optional }) => ({
      kind, ...(ordinal === undefined ? {} : { ordinal }), original: text.length, removed: optional === true,
    }));
    const budget = MAX_PROMPT_LENGTH;
    const receipt = receiptSchema.parse({ id: job.id, digest: await digestOf(job, spans, budget, omitted), spans, budget, omitted });
    const storage = storageFor();
    const previous = receiptEntries(storage).filter((entry) => entry.id !== job.id);
    storage.setItem(RECEIPT_KEY, JSON.stringify([receipt, ...previous].slice(0, RECEIPT_LIMIT)));
    return true;
  } catch {
    // la petición ya está registrada en el gateway; el lector conserva el texto íntegro.
    return false;
  }
}

const SAVED_SCOPE = 'El texto del envío coincide con el índice local de este trabajo.';

export async function readStudioReceipt(
  job: Pick<StudioJob, 'id' | 'prompt'>,
  storageFor: () => Storage = () => window.localStorage,
): Promise<{ layers: StudioPromptLayer[]; notice: string; budget?: number }> {
  const fallback = (reason: string) => ({
    layers: [{
      id: 'request', kind: 'draft' as const, label: 'Petición registrada', text: job.prompt,
      included: true,
    }],
    notice: `${reason} Puedes buscar en el texto íntegro que registró Studio.`,
  });
  try {
    const record = receiptEntries(storageFor()).find(({ id }) => id === job.id);
    if (!record) return fallback('Este equipo no conserva el desglose de este envío.');
    if (await digestOf(job, record.spans, record.budget, record.omitted) !== record.digest) return fallback('El índice local no coincide con la petición registrada.');
    let offset = 0;
    const layers: StudioPromptLayer[] = [];
    for (const [index, { kind, length, ordinal, cut, parts }] of record.spans.entries()) {
      if (index > 0) {
        if (!job.prompt.startsWith(STUDIO_PROMPT_SEPARATOR, offset)) return fallback('El índice local está incompleto.');
        offset += STUDIO_PROMPT_SEPARATOR.length;
      }
      if (offset + length > job.prompt.length || (kind === 'turn' && ordinal === undefined)) {
        return fallback('El índice local está incompleto.');
      }
      layers.push({
        id: `${kind}:${index}`, kind, label: studioLayerLabel(kind, ordinal),
        text: job.prompt.substring(offset, offset + length), included: true, cut, parts,
      });
      offset += length;
    }
    if (offset !== job.prompt.length) return fallback('El índice local está incompleto.');
    for (const [index, item] of (record.omitted ?? []).entries()) {
      layers.push({ id: `omitted:${index}`, kind: item.kind, label: studioLayerLabel(item.kind, item.ordinal),
        text: '', included: false, optional: item.removed,
        detail: `${item.original} caracteres antes de la exclusión. No se envió su texto.` });
    }
    return { layers, notice: record.budget ? SAVED_SCOPE : `${SAVED_SCOPE} El recibo antiguo no registra los límites ni los cortes.`,
      ...(record.budget ? { budget: record.budget } : {}) };
  } catch {
    return fallback('No se ha podido leer el índice local de fuentes.');
  }
}

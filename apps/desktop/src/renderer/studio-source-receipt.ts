import { z } from 'zod';
import { MAX_PROMPT_LENGTH, type StudioJob } from '@luxy/shared';
import { STUDIO_PROMPT_SEPARATOR, studioLayerLabel, studioSourceKindSchema, type StudioPromptLayer } from './studio-prompt-layers.js';

const RECEIPT_KEY = 'luxy.studio.source-index.v1';
const RECEIPT_LIMIT = 80;
const spanSchema = z.object({
  kind: studioSourceKindSchema,
  length: z.number().int().min(1).max(MAX_PROMPT_LENGTH),
  ordinal: z.number().int().positive().optional(),
}).strict();

const receiptSchema = z.object({
  id: z.string().uuid(),
  digest: z.string().regex(/^[a-f0-9]{64}$/),
  spans: z.array(spanSchema).min(1).max(Math.ceil(MAX_PROMPT_LENGTH / STUDIO_PROMPT_SEPARATOR.length)),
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

async function digestOf(job: Pick<StudioJob, 'id' | 'prompt'>, spans: Receipt['spans']): Promise<string> {
  // un tipo o número de turno dañado también invalida la etiqueta, aunque el texto siga intacto.
  const material = JSON.stringify([job.id, job.prompt, spans.map((span) => [span.kind, span.length, span.ordinal ?? null])]);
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
    const spans = included.map(({ kind, text, ordinal }) => ({
      kind, length: text.length, ...(ordinal === undefined ? {} : { ordinal }),
    }));
    const receipt = receiptSchema.parse({ id: job.id, digest: await digestOf(job, spans), spans });
    const storage = storageFor();
    const previous = receiptEntries(storage).filter((entry) => entry.id !== job.id);
    storage.setItem(RECEIPT_KEY, JSON.stringify([receipt, ...previous].slice(0, RECEIPT_LIMIT)));
    return true;
  } catch {
    // la petición ya está registrada en el gateway; el lector conserva el texto íntegro.
    return false;
  }
}

const SAVED_SCOPE = 'Petición registrada por Studio antes de las instrucciones que añade el proveedor.';

export async function readStudioReceipt(
  job: Pick<StudioJob, 'id' | 'prompt'>,
  storageFor: () => Storage = () => window.localStorage,
): Promise<{ layers: StudioPromptLayer[]; notice: string }> {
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
    if (await digestOf(job, record.spans) !== record.digest) return fallback('El índice local no coincide con la petición registrada.');
    let offset = 0;
    const layers: StudioPromptLayer[] = [];
    for (const [index, { kind, length, ordinal }] of record.spans.entries()) {
      if (index > 0) {
        if (!job.prompt.startsWith(STUDIO_PROMPT_SEPARATOR, offset)) return fallback('El índice local está incompleto.');
        offset += STUDIO_PROMPT_SEPARATOR.length;
      }
      if (offset + length > job.prompt.length || (kind === 'turn' && ordinal === undefined)) {
        return fallback('El índice local está incompleto.');
      }
      layers.push({
        id: `${kind}:${index}`, kind, label: studioLayerLabel(kind, ordinal),
        text: job.prompt.substring(offset, offset + length), included: true,
      });
      offset += length;
    }
    return offset === job.prompt.length ? { layers, notice: SAVED_SCOPE } : fallback('El índice local está incompleto.');
  } catch {
    return fallback('No se ha podido leer el índice local de fuentes.');
  }
}

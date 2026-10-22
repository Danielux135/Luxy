// lectura defensiva de metadatos que llegan del gateway al detalle de Studio.
import type { StudioJob, StudioJobEvent } from '@luxy/shared';

/**
 * los eventos que se enseñan en el detalle de un trabajo.
 *
 * Un proveedor HTTP manda la respuesta en avisos ACUMULADOS: cada 400 letras
 * nuevas, el texto entero hasta ahi, y al acabar otra vez entero (`readStream`,
 * en `http-provider.ts`). Es a proposito —la vista previa de Conversaciones
 * enseña el ultimo tal cual (`liveConversationPreview`)—, pero en esta lista
 * cada aviso salia en su linea y la respuesta se leia repetida: primero cortada
 * y despues entera (LUX-GKED, 2026-10-22).
 *
 * Se esconde el aviso de salida que es el principio del SIGUIENTE aviso de
 * salida, y no se pierde nada: el texto entero sigue en el ultimo. Los demas
 * eventos no se tocan, ni los de salida que no se continuan, como el texto de
 * cada vuelta de un trabajo con herramientas.
 */
export function visibleStudioEvents(events: readonly StudioJobEvent[]): StudioJobEvent[] {
  const visible: StudioJobEvent[] = [];
  // de atras adelante: asi «el siguiente aviso de salida» ya se ha visto
  let siguiente: string | null = null;
  for (let index = events.length - 1; index >= 0; index -= 1) {
    const event = events[index]!;
    if (event.type !== 'provider_output') {
      visible.push(event);
      continue;
    }
    const esPrincipio = siguiente !== null && siguiente.startsWith(event.message);
    siguiente = event.message;
    if (!esPrincipio) visible.push(event);
  }
  return visible.reverse();
}

export interface StudioCallMetrics {
  modelCalls: number;
  toolCalls: number;
}

/** los trabajos anteriores al contador conservan el detalle sin inventar una cifra */
export function callMetricsOf(job: StudioJob): StudioCallMetrics | null {
  const raw = job.metadata['callMetrics'];
  if (typeof raw !== 'object' || raw === null) return null;

  const value = raw as Record<string, unknown>;
  const modelCalls = value['modelCalls'];
  const toolCalls = value['toolCalls'];
  if (
    typeof modelCalls !== 'number' ||
    typeof toolCalls !== 'number' ||
    !Number.isInteger(modelCalls) ||
    !Number.isInteger(toolCalls) ||
    modelCalls < 0 ||
    toolCalls < 0
  ) {
    return null;
  }

  return { modelCalls, toolCalls };
}

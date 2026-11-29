import { randomUUID } from 'node:crypto';
import {
  MAX_LOCAL_TURN_IMAGE_BASE64, RESPONSE_OUTCOME_LABELS, configurableProviderIdSchema,
  redact, responseOutcomeSchema, studioJobCreateRequestSchema, projectAliasSchema, promptSchema,
} from '@luxy/shared';
import type { AgentController } from '../agent-controller.js';
import type { ConfigStore } from '../config-store.js';
import type { SecretStore } from '../secure-storage.js';
import { studioClient } from '../studio-client.js';
import { z } from 'zod';

interface Command {
  destination: 'conversation' | 'job';
  project: string;
  provider: string;
  model: string;
  prompt: string;
  imageDataUrl?: string | undefined;
}

interface Services {
  controller: Pick<AgentController, 'getStatus' | 'runLocalTurn' | 'cancelLocalTurn'>;
  configStore: Pick<ConfigStore, 'load'>;
  secretStore: Pick<SecretStore, 'get'>;
  log?: (message: string) => void;
}

const localFields = z.object({ projectAlias: projectAliasSchema, provider: configurableProviderIdSchema,
  model: z.string().max(128).nullable(), prompt: promptSchema });

function inlinePng(source: string) {
  const prefix = 'data:image/png;base64,';
  if (source.length > prefix.length + MAX_LOCAL_TURN_IMAGE_BASE64 || !source.startsWith(prefix)) {
    throw new Error('La captura no es un PNG válido para el agente.');
  }
  const base64 = source.substring(prefix.length);
  if (!base64.startsWith('iVBORw0KGgo') || !/^[A-Za-z0-9+/]+={0,2}$/.test(base64) || base64.length % 4 !== 0) {
    throw new Error('La captura está incompleta. Vuelve a capturar la ventana.');
  }
  return { mimeType: 'image/png', base64 };
}

export function createIslandCommands(services: Services, clientFor: (services: Services) => Pick<ReturnType<typeof studioClient>, 'createStudioJob'> = studioClient) {
  const { controller, configStore } = services;
  const targets = (): { projects: string[]; providers: string[] } => {
    const config = configStore.load();
    const status = controller.getStatus();
    const active = status.runState === 'running' ? status.agent : null;
    return {
      projects: (active?.projects ?? []).filter((project) => config && Object.hasOwn(config.projects, project)),
      providers: (active?.providers ?? []).filter((id) => configurableProviderIdSchema.safeParse(id).success),
    };
  };
  const run = async (input: Command, signal: AbortSignal): Promise<{ text: string; jobId?: string }> => {
    signal.throwIfAborted();
    const allowed = targets();
    if (!allowed.projects.includes(input.project) || !allowed.providers.includes(input.provider)) {
      throw new Error('El proyecto o el proveedor ya no está disponible. Comprueba el agente y elige el destino otra vez.');
    }
    // la revisión autoriza la máquina local y el texto exacto que se ve en la isla.
    const fields = localFields.parse({
      projectAlias: input.project, provider: input.provider, model: input.model.trim() || null, prompt: input.prompt,
    });
    if (input.destination === 'job') {
      if (input.imageDataUrl) throw new Error('Para un trabajo, revisa el texto extraído de la captura.');
      const targetMachineId = configStore.load()?.machineId;
      if (!targetMachineId) throw new Error('Registra esta máquina en Luxy para crear un trabajo.');
      const request = studioJobCreateRequestSchema.parse({ ...fields, targetMachineId, mode: 'task' });
      const { job } = await clientFor(services).createStudioJob(request, signal);
      return { text: `Trabajo ${job.shortId} creado en ${fields.projectAlias}.`, jobId: job.id };
    }

    const images = input.imageDataUrl ? [inlinePng(input.imageDataUrl)] : undefined;
    const localTurnId = randomUUID();
    // el controlador registra el turno antes de su primera espera. Al cerrar la isla
    // se cancela esa ejecución concreta aunque el proveedor tarde en responder.
    const cancel = (): void => {
      const warn = (): void => services.log?.('El agente no confirmó la cancelación de la consulta de la isla.');
      void controller.cancelLocalTurn(localTurnId).then((confirmed) => { if (!confirmed) warn(); }, warn);
    };
    signal.addEventListener('abort', cancel, { once: true });
    try {
      const reply = await controller.runLocalTurn({
        localTurnId, kind: 'technical', projectAlias: fields.projectAlias,
        provider: fields.provider, model: fields.model, prompt: fields.prompt,
        ...(images ? { images } : {}),
      });
      signal.throwIfAborted();
      if (reply.outcome === 'failed' || !reply.text.trim()) {
        throw new Error(redact(reply.error ?? (reply.outcome === 'cancelled' ? 'Consulta cancelada.' : 'El agente terminó sin devolver texto.')));
      }
      const end = responseOutcomeSchema.safeParse(reply.responseOutcome);
      const label = end.success && end.data !== 'completed' ? RESPONSE_OUTCOME_LABELS[end.data] : null;
      return { text: label ? `${label}\n\n${reply.text}` : reply.text };
    } finally {
      signal.removeEventListener('abort', cancel);
    }
  };
  return { targets, run };
}

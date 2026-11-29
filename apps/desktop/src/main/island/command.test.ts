import { describe, expect, it, vi } from 'vitest';
import { MAX_LOCAL_TURN_IMAGE_BASE64, RESPONSE_OUTCOME_LABELS, storedAgentConfigSchema, studioJobSchema } from '@luxy/shared';
import type { AgentHostStatus } from '@luxy/shared';
import type { AgentController, LocalTurnResponse } from '../agent-controller.js';
import { createIslandCommands } from './command.js';

const machine = '5ecabe9b-3af7-47ef-9277-e4f4accfcb55';
const request = { destination: 'conversation' as const, project: 'demo', provider: 'codex', model: ' uno ', prompt: 'Explica la línea revisada.' };
const image = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+i6WQAAAAASUVORK5CYII=';
const imagePrefix = 'data:image/png;base64,';
const completed: LocalTurnResponse = {
  type: 'local_turn', requestId: 'req', localTurnId: 'local', outcome: 'completed',
  text: 'Una respuesta directa.', error: null, executedModel: 'uno', durationMs: 5,
  inputTokens: null, outputTokens: null,
};
const status: AgentHostStatus = { runState: 'running', lastError: null, agent: {
  machineName: 'equipo', gatewayConnected: true, lastHeartbeatAt: null, activeJob: null,
  projects: ['demo', 'antiguo'], providers: ['codex', 'no válido'], pendingEvents: 0, startedAt: 'inicio',
} };

function fixture() {
  const controller = {
    getStatus: vi.fn<AgentController['getStatus']>().mockReturnValue(status),
    runLocalTurn: vi.fn<AgentController['runLocalTurn']>().mockResolvedValue(completed),
    cancelLocalTurn: vi.fn<AgentController['cancelLocalTurn']>().mockResolvedValue(true),
  };
  const configStore = { load: vi.fn(() => storedAgentConfigSchema.parse({
    machineName: 'equipo', machineId: machine, gatewayUrl: 'https://gateway.example',
    projects: { demo: { path: 'C:/demo' }, otro: { path: 'C:/otro' } },
  })) };
  const secretStore = { get: vi.fn() };
  const job = studioJobSchema.parse({
    id: 'eca65062-4cc9-4018-bd8e-4b1b5732fa96', shortId: 'prueba', origin: 'studio', status: 'queued',
    provider: request.provider, model: null, projectAlias: request.project, prompt: request.prompt,
    targetMachineId: machine, priority: 0, claimedBy: null, startedAt: null, completedAt: null,
    resultSummary: null, errorMessage: null, metadata: {}, createdAt: '2026-01-01T00:00:00Z',
  });
  const createStudioJob = vi.fn().mockResolvedValue({ job, events: [] });
  const clientFor = vi.fn(() => ({ createStudioJob }));
  const commands = createIslandCommands({ controller, configStore, secretStore }, clientFor);
  return { ...commands, controller, createStudioJob, clientFor, secretStore, job };
}

describe('órdenes revisadas en la isla', () => {
  it('solo ofrece destinos del agente local que siguen configurados y los vuelve a comprobar al enviar', async () => {
    const f = fixture();
    expect(f.targets()).toEqual({ projects: ['demo'], providers: ['codex'] });
    const signal = new AbortController().signal;
    for (const input of [{ ...request, project: 'antiguo' }, { ...request, project: 'otro' }, { ...request, provider: 'ausente' }]) {
      await expect(f.run(input, signal)).rejects.toThrow('ya no está disponible');
    }
    f.controller.getStatus.mockReturnValue({ runState: 'stopped', lastError: null, agent: null });
    expect(f.targets()).toEqual({ projects: [], providers: [] });
    await expect(f.run(request, signal)).rejects.toThrow('ya no está disponible');
    expect(f.controller.runLocalTurn).not.toHaveBeenCalled();
    expect(f.clientFor).not.toHaveBeenCalled();
  });

  it('devuelve la respuesta local directa y manda exactamente el texto y los píxeles revisados', async () => {
    const f = fixture();
    expect(await f.run({ ...request, imageDataUrl: imagePrefix + image }, new AbortController().signal)).toEqual({ text: completed.text });
    expect(f.controller.runLocalTurn).toHaveBeenCalledOnce();
    expect(f.controller.runLocalTurn).toHaveBeenCalledWith({
      localTurnId: expect.any(String), kind: 'technical', provider: 'codex', projectAlias: 'demo',
      model: 'uno', prompt: request.prompt, images: [{ mimeType: 'image/png', base64: image }],
    });
    expect(f.clientFor).not.toHaveBeenCalled();
    expect(f.secretStore.get).not.toHaveBeenCalled();
  });

  it('explica el final parcial y los fallos o respuestas vacías no se muestran como una respuesta normal', async () => {
    const f = fixture();
    const signal = new AbortController().signal;
    const partial = { ...completed, responseOutcome: 'truncated' as const };
    f.controller.runLocalTurn.mockResolvedValueOnce(partial)
      .mockResolvedValueOnce({ ...completed, outcome: 'failed', error: 'Sin conexión' })
      .mockResolvedValueOnce({ ...completed, text: '  ' });
    expect(await f.run(request, signal)).toEqual({ text: RESPONSE_OUTCOME_LABELS.truncated + '\n\n' + completed.text });
    await expect(f.run(request, signal)).rejects.toThrow('Sin conexión');
    await expect(f.run(request, signal)).rejects.toThrow('sin devolver texto');
  });

  it('rechaza formato, firma, base64 incompleto y exceso de bytes antes de lanzar el turno', async () => {
    const f = fixture();
    const invalid = ['data:image/jpeg;base64,' + image, imagePrefix + 'AAAA', imagePrefix + image + '<', imagePrefix + 'A'.repeat(MAX_LOCAL_TURN_IMAGE_BASE64 + 1)];
    for (const imageDataUrl of invalid) {
      await expect(f.run({ ...request, imageDataUrl }, new AbortController().signal)).rejects.toThrow('captura');
    }
    expect(f.controller.runLocalTurn).not.toHaveBeenCalled();
  });

  it('el cierre cancela únicamente el turno en curso y descarta la respuesta que llegue después', async () => {
    const f = fixture();
    const abort = new AbortController();
    let finish!: (value: LocalTurnResponse) => void;
    f.controller.runLocalTurn.mockReturnValue(new Promise((resolve) => { finish = resolve; }));
    const pending = f.run(request, abort.signal);
    const turn = f.controller.runLocalTurn.mock.calls[0]![0];
    abort.abort();
    expect(f.controller.cancelLocalTurn).toHaveBeenCalledOnce();
    expect(f.controller.cancelLocalTurn).toHaveBeenCalledWith(turn.localTurnId);
    finish(completed);
    await expect(pending).rejects.toMatchObject({ name: 'AbortError' });
    await expect(f.run(request, abort.signal)).rejects.toMatchObject({ name: 'AbortError' });
    expect(f.controller.runLocalTurn).toHaveBeenCalledOnce();
    expect(f.createStudioJob).not.toHaveBeenCalled();
  });

  it('crea un trabajo de Studio en la máquina revisada y devuelve su identificador; los píxeles no van al gateway', async () => {
    const f = fixture();
    const signal = new AbortController().signal;
    const input = { ...request, destination: 'job' as const, model: '' };
    await expect(f.run({ ...input, imageDataUrl: imagePrefix + image }, signal)).rejects.toThrow('texto extraído');
    expect(f.createStudioJob).not.toHaveBeenCalled();
    await expect(f.run(input, signal)).resolves.toEqual({ text: 'Trabajo prueba creado en demo.', jobId: f.job.id });
    expect(f.createStudioJob).toHaveBeenCalledOnce();
    expect(f.createStudioJob).toHaveBeenCalledWith({
      targetMachineId: machine, projectAlias: 'demo', provider: 'codex', model: null,
      mode: 'task', prompt: request.prompt, priority: 0,
    }, signal);
    expect(f.controller.runLocalTurn).not.toHaveBeenCalled();
  });
});

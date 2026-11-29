import { afterEach, describe, expect, it, vi } from 'vitest';
import { studioJobCreateRequestSchema } from '@luxy/shared';
import { GatewayClient } from './gateway-client.js';

const request = studioJobCreateRequestSchema.parse({
  targetMachineId: '65c47df4-cde9-4439-8a1a-bcf807bf6907', projectAlias: 'demo',
  provider: 'codex', prompt: 'Contenido sintético revisado.',
});
const client = new GatewayClient({ gatewayUrl: 'https://gateway.example', machineToken: 'fixture' });

afterEach(() => { vi.unstubAllGlobals(); });

describe('cancelación del envío de un trabajo a Studio', () => {
  it('no abre la petición si el usuario ya la canceló', async () => {
    const send = vi.fn();
    vi.stubGlobal('fetch', send);
    const controller = new AbortController();
    controller.abort();
    await expect(client.createStudioJob(request, controller.signal)).rejects.toMatchObject({ name: 'AbortError' });
    expect(send).not.toHaveBeenCalled();
  });

  it('la cancelación alcanza la lectura pendiente del cuerpo sin volver a crear el trabajo', async () => {
    const controller = new AbortController();
    let reading!: () => void;
    const startedReading = new Promise<void>((resolve) => { reading = resolve; });
    const send = vi.fn(async (_url: string, init: RequestInit) => ({
      ok: true,
      text: () => new Promise<string>((_resolve, reject) => {
        init.signal?.addEventListener('abort', () => reject(init.signal?.reason), { once: true });
        reading();
      }),
    }));
    vi.stubGlobal('fetch', send);
    const pending = client.createStudioJob(request, controller.signal);
    await startedReading;
    controller.abort();
    await expect(pending).rejects.toMatchObject({ name: 'AbortError' });
    expect(send).toHaveBeenCalledOnce();
    expect(send).toHaveBeenCalledWith('https://gateway.example/api/studio/jobs', expect.objectContaining({
      method: 'POST', body: JSON.stringify(request), signal: expect.any(AbortSignal),
    }));
  });
});

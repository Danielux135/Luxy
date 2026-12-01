import { describe, it, expect } from 'vitest';
import { applyHeartbeat } from './agent-status.js';
import type { AgentHostStatus, AgentStatus } from '@luxy/shared';

const BEAT = '2026-12-01T12:00:31.000Z';

function agent(overrides: Partial<AgentStatus> = {}): AgentStatus {
  return {
    machineName: 'portatil-oscar',
    gatewayConnected: true,
    lastHeartbeatAt: null,
    activeJob: null,
    activeJobStartedAt: null,
    providers: [],
    pendingEvents: 0,
    startedAt: '2026-12-01T12:00:17.000Z',
    ...overrides,
  } as AgentStatus;
}

function status(overrides: Partial<AgentHostStatus> = {}): AgentHostStatus {
  return { runState: 'running', agent: agent(), lastError: null, ...overrides };
}

describe('applyHeartbeat', () => {
  it('anota el latido que el estado del host no republica', () => {
    // el host solo republica el estado entero al cambiar de marcha, al cambiar
    // la configuracion y al redetectar los CLI. Cuando pasa a «en marcha» el
    // agente acaba de arrancar, asi que sin esto «Ultimo latido» decia «nunca»
    // para siempre
    const antes = status();
    expect(antes.agent?.lastHeartbeatAt).toBeNull();

    const despues = applyHeartbeat(antes, BEAT);

    expect(despues.agent?.lastHeartbeatAt).toBe(BEAT);
  });

  it('no toca el resto del estado', () => {
    const antes = status({ lastError: 'algo pasó' });
    const despues = applyHeartbeat(antes, BEAT);

    expect(despues.runState).toBe('running');
    expect(despues.lastError).toBe('algo pasó');
    expect(despues.agent?.machineName).toBe('portatil-oscar');
    expect(despues.agent?.gatewayConnected).toBe(true);
  });

  it('devuelve el mismo objeto si el latido se repite', () => {
    // `HeartbeatTrace` dibuja un pico cuando el valor CAMBIA: repetir la misma
    // marca repintaria sin que haya nada nuevo que contar
    const antes = status({ agent: agent({ lastHeartbeatAt: BEAT }) });

    expect(applyHeartbeat(antes, BEAT)).toBe(antes);
  });

  it('sin agente no hay donde anotarlo', () => {
    // llega un latido rezagado despues de parar: no se inventa un agente
    const parado = status({ runState: 'stopped', agent: null });

    expect(applyHeartbeat(parado, BEAT)).toBe(parado);
  });

  it('un latido posterior sustituye al anterior', () => {
    const primero = applyHeartbeat(status(), BEAT);
    const segundo = applyHeartbeat(primero, '2026-12-01T12:00:46.000Z');

    expect(segundo.agent?.lastHeartbeatAt).toBe('2026-12-01T12:00:46.000Z');
    expect(segundo).not.toBe(primero);
  });
});

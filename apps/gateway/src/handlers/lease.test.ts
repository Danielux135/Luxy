// pruebas de la renovacion del lease en GET /api/jobs/:jobId/control.
//
// ORIGEN: los trabajos de mas de dos minutos "se quedaban pillados". No estaban
// colgados: seguian ejecutandose y terminaban bien en la maquina. Lo que pasaba
// es que la renovacion del lease viajaba SOLO junto a los eventos, y la cola de
// eventos no envia ninguna peticion cuando no hay nada pendiente. Un modelo que
// tarda cuatro minutos sin emitir nada dejaba caducar el lease de 120 s, y el
// barrido periodico marcaba el trabajo como "interrupted" mientras seguia vivo.
//
// El agente ya consultaba este endpoint para ver si le habian pedido cancelar:
// la renovacion va ahi, para que no dependa de que el modelo hable. Su cadencia
// se espacia mientras el trabajo no dice nada, pero `controlBounds` garantiza
// varias renovaciones por lease, tambien con el lease mas corto que se admite.
//
// Mientras un trabajo corre, el agente NO reclama, asi que este endpoint es
// tambien su unico canal: aqui se refresca la presencia de la maquina y viajan
// de vuelta sus aprobaciones pendientes.
import { describe, it, expect, vi } from 'vitest';
import { jobControlResponseSchema } from '@luxy/shared';
import { handleJobControl } from './api.js';
import { hashToken } from '../auth.js';

const TOKEN = 'token-de-la-maquina-0123456789ab';
const JOB_ID = '44444444-4444-4444-8444-444444444444';

async function fakeDb(): Promise<unknown> {
  const tokens = [
    { id: 't1', machine_id: 'portatil', token_hash: await hashToken(TOKEN), revoked_at: null, expires_at: null },
  ];
  const machines = [{ id: 'portatil', name: 'portatil', enabled: true, projects: ['test'] }];
  return {
    async selectOne(table: string, options: { filters?: Record<string, string> }) {
      const filters = options.filters ?? {};
      const rows = table === 'machine_tokens' ? tokens : machines;
      return (
        rows.find((row) =>
          Object.entries(filters).every(([key, value]) => `eq.${(row as never)[key]}` === value),
        ) ?? null
      );
    },
  };
}

/** fila tal como la devuelve el repositorio, con lo suyo y lo de su trabajo */
function approvalRow(overrides: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    id: 'ap-1',
    job_id: '66666666-6666-4666-8666-666666666666',
    action: 'commit',
    metadata: { message: 'hecho', confirmedTwice: false, requestedBy: 'daniel' },
    job: {
      shortId: 'LUX-C3D4',
      projectAlias: 'test',
      metadata: { worktreePath: 'C:/worktrees/lux-c3d4', branch: 'luxy/c3d4-cambio' },
    },
    ...overrides,
  };
}

interface ControlOptions {
  jobOverrides?: Record<string, unknown>;
  approvals?: Record<string, unknown>[];
  heartbeatFails?: boolean;
  approvalsFail?: boolean;
}

async function control(query: string, options: ControlOptions = {}) {
  const {
    jobOverrides = {},
    approvals = [],
    heartbeatFails = false,
    approvalsFail = false,
  } = options;

  const renewLease = vi.fn(async () => '2026-07-30T09:00:00.000Z');
  const recordHeartbeat = vi.fn(async () => {
    if (heartbeatFails) throw new Error('supabase no responde');
  });
  const listPendingApprovalsForMachine = vi.fn(async () => {
    if (approvalsFail) throw new Error('supabase no responde');
    return approvals;
  });
  const deps = {
    db: await fakeDb(),
    repo: {
      getJobById: vi.fn(async () => ({
        id: JOB_ID,
        claimedBy: 'portatil',
        status: 'running',
        cancelRequestedAt: null,
        leaseExpiresAt: '2026-07-30T08:00:00.000Z',
        ...jobOverrides,
      })),
      renewLease,
      recordHeartbeat,
      listPendingApprovalsForMachine,
    },
    logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn() },
  } as never as Parameters<typeof handleJobControl>[1];

  const request = new Request(`https://gateway.test/api/jobs/${JOB_ID}/control${query}`, {
    headers: { authorization: `Bearer ${TOKEN}` },
  });
  const response = await handleJobControl(request, deps, { jobId: JOB_ID });
  return {
    response,
    renewLease,
    recordHeartbeat,
    listPendingApprovalsForMachine,
    body: response.status === 200 ? await response.json() : null,
  };
}

describe('renovacion del lease', () => {
  it('con renewLease se renueva y se devuelve el nuevo vencimiento', async () => {
    const { response, renewLease, body } = await control('?renewLease=120');

    expect(response.status).toBe(200);
    expect(renewLease).toHaveBeenCalledWith(JOB_ID, 'portatil', 120);
    expect((body as { leaseExpiresAt: string }).leaseExpiresAt).toBe('2026-07-30T09:00:00.000Z');
  });

  it('sin renewLease la consulta no toca nada', async () => {
    const { response, renewLease, body } = await control('');

    expect(response.status).toBe(200);
    expect(renewLease).not.toHaveBeenCalled();
    // se devuelve el vencimiento que ya tenia, no uno inventado
    expect((body as { leaseExpiresAt: string }).leaseExpiresAt).toBe('2026-07-30T08:00:00.000Z');
  });

  it('un trabajo ya terminado no revive', async () => {
    const { renewLease } = await control('?renewLease=120', {
      jobOverrides: { status: 'completed' },
    });
    expect(renewLease).not.toHaveBeenCalled();
  });

  it('un valor fuera de rango se rechaza en vez de renovar a lo loco', async () => {
    for (const malo of ['0', '10', '99999', 'abc', '120.5', '-120']) {
      const { response, renewLease } = await control(`?renewLease=${malo}`);
      expect(response.status, `renewLease=${malo}`).toBe(400);
      expect(renewLease).not.toHaveBeenCalled();
    }
  });

  it('otra maquina no puede renovar el lease de un trabajo ajeno', async () => {
    const { response, renewLease } = await control('?renewLease=120', {
      jobOverrides: { claimedBy: 'otra' },
    });
    expect(response.status).toBe(403);
    expect(renewLease).not.toHaveBeenCalled();
  });
});

describe('el control es el canal unico mientras el trabajo corre', () => {
  it('refresca la presencia de la maquina y sigue renovando el lease', async () => {
    const { response, recordHeartbeat, renewLease } = await control('?renewLease=120');

    expect(response.status).toBe(200);
    expect(recordHeartbeat).toHaveBeenCalledWith('portatil', {});
    expect(renewLease).toHaveBeenCalledWith(JOB_ID, 'portatil', 120);
  });

  it('refresca la presencia tambien sin renovar el lease', async () => {
    // el agente consulta aunque no toque renovar: la presencia no debe depender
    // de que coincida con una renovacion
    const { recordHeartbeat, renewLease } = await control('');

    expect(recordHeartbeat).toHaveBeenCalledTimes(1);
    expect(renewLease).not.toHaveBeenCalled();
  });

  it('si el latido falla, el control responde igual', async () => {
    const { response, body } = await control('?renewLease=120', { heartbeatFails: true });

    expect(response.status).toBe(200);
    const parsed = jobControlResponseSchema.parse(body);
    expect(parsed.status).toBe('running');
    expect(parsed.leaseExpiresAt).toBe('2026-07-30T09:00:00.000Z');
  });

  it('devuelve las aprobaciones pendientes de la MAQUINA, no las del trabajo', async () => {
    // nacen sobre trabajos ya terminados: filtrarlas por el que corre las
    // dejaria invisibles hasta que venciese el plazo del trabajo
    const { body, listPendingApprovalsForMachine } = await control('', {
      approvals: [approvalRow()],
    });

    expect(listPendingApprovalsForMachine).toHaveBeenCalledWith('portatil');
    const parsed = jobControlResponseSchema.parse(body);
    expect(parsed.approvals).toHaveLength(1);
    expect(parsed.approvals?.[0]).toMatchObject({
      approvalId: 'ap-1',
      jobId: '66666666-6666-4666-8666-666666666666',
      shortId: 'LUX-C3D4',
      branch: 'luxy/c3d4-cambio',
    });
  });

  it('sin aprobaciones devuelve una lista vacia, no el campo ausente', async () => {
    // el agente distingue «no hay ninguna» de «el gateway no lo ha dicho»:
    // confundirlos le haria repetir un commit
    const parsed = jobControlResponseSchema.parse((await control('')).body);
    expect(parsed.approvals).toEqual([]);
  });

  it('las de accion discard no viajan', async () => {
    const { body } = await control('', {
      approvals: [approvalRow({ id: 'ap-borra', action: 'discard' })],
    });
    expect(jobControlResponseSchema.parse(body).approvals).toEqual([]);
  });

  it('si fallan las aprobaciones, la cancelacion y el lease siguen llegando', async () => {
    // esta respuesta es tambien la que lleva la orden de cancelar y la que
    // renueva el lease: un fallo al listar no puede tumbarla
    const { response, body, renewLease } = await control('?renewLease=120', {
      approvalsFail: true,
      jobOverrides: { cancelRequestedAt: '2026-12-01T10:00:00.000Z' },
    });

    expect(response.status).toBe(200);
    expect(renewLease).toHaveBeenCalled();
    const parsed = jobControlResponseSchema.parse(body);
    expect(parsed.cancelRequested).toBe(true);
    // y el campo se omite, que no es lo mismo que una lista vacia
    expect(body).not.toHaveProperty('approvals');
    expect(parsed.approvals).toBeUndefined();
  });
});

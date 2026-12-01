// pruebas del contrato de POST /api/jobs/claim.
//
// ORIGEN: el agente recibia siempre `attachment: null`, asi que /image_edit
// pedia una foto que el usuario YA habia enviado. El campo estaba en el
// esquema y se guardaba en la metadata del trabajo, pero el unico sitio que
// produce el trabajo reclamado nunca lo rellenaba, y el `.default(null)` del
// esquema convertia ese olvido en un valor valido.
//
// Por eso la prueba se hace contra la RESPUESTA parseada con el esquema real:
// una prueba de la funcion auxiliar no habria detectado nada.
//
// El claim lleva ademas dos cosas que antes tenian bucle propio en el agente:
// el latido de la maquina y las aprobaciones pendientes. Las dos van opcionales
// en `claimResponseSchema`, porque un agente nuevo tiene que seguir reclamando
// contra un gateway sin redesplegar; que el gateway NUEVO las rellene siempre
// lo fija aqui `RESPUESTA_COMPLETA`, que si las exige. Un `.default([])` en el
// esquema compartido repetiria literalmente el fallo del adjunto.
import { describe, it, expect, vi } from 'vitest';
import { z } from 'zod';
import { claimResponseSchema, pendingApprovalSchema } from '@luxy/shared';
import { handleClaim } from './api.js';
import { hashToken } from '../auth.js';

const TOKEN = 'token-de-la-maquina-0123456789ab';
const OFFLINE_AFTER_SECONDS = 45;

const ADJUNTO = {
  fileId: 'AgACAgQAAx',
  kind: 'photo',
  mimeType: 'image/jpeg',
  fileName: 'foto.jpg',
  size: 7_000,
};

/** lo que el gateway nuevo tiene que devolver SIEMPRE, campos nuevos incluidos */
const RESPUESTA_COMPLETA = claimResponseSchema.extend({
  approvals: z.array(pendingApprovalSchema).max(20),
  offlineAfterSeconds: z.number().int().positive(),
});

/** fila tal como la devuelve ahora el repositorio, con lo suyo y lo del trabajo */
function approvalRow(overrides: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    id: 'ap-1',
    job_id: '55555555-5555-4555-8555-555555555555',
    action: 'commit',
    metadata: { message: 'listo', confirmedTwice: true, requestedBy: 'daniel', source: 'studio' },
    job: {
      shortId: 'LUX-A1B2',
      projectAlias: 'test',
      metadata: { worktreePath: 'C:/worktrees/lux-a1b2', branch: 'luxy/a1b2-arreglo' },
    },
    ...overrides,
  };
}

async function fakeDb(): Promise<unknown> {
  const tokens = [
    {
      id: 't1',
      machine_id: 'portatil-clase',
      token_hash: await hashToken(TOKEN),
      revoked_at: null,
      expires_at: null,
    },
  ];
  const machines = [
    {
      id: 'portatil-clase',
      name: 'portatil-clase',
      enabled: true,
      projects: ['test'],
      capabilities: { git: { available: true } },
      agent_version: '0.1.0',
    },
  ];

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

interface ClaimOptions {
  metadata?: Record<string, unknown>;
  /** false hace que no haya trabajo que reclamar: la rama del 99,9 % */
  withJob?: boolean;
  approvals?: Record<string, unknown>[];
  /** cuerpo de la peticion, para probar lo que manda el agente */
  body?: Record<string, unknown>;
  heartbeatFails?: boolean;
  approvalsFail?: boolean;
}

async function claimRaw(options: ClaimOptions = {}) {
  const {
    metadata = {},
    withJob = true,
    approvals = [],
    body = { supportedProviders: ['step'], projects: ['test'] },
    heartbeatFails = false,
    approvalsFail = false,
  } = options;

  // los parametros se declaran para que `mock.calls` tenga tipo y las
  // afirmaciones sobre el parche puedan indexarlo
  const recordHeartbeat = vi.fn(
    async (_machineId: string, _patch: Record<string, unknown>): Promise<void> => {
      if (heartbeatFails) throw new Error('supabase no responde');
    },
  );
  const listPendingApprovalsForMachine = vi.fn(async (_machineId: string) => {
    if (approvalsFail) throw new Error('supabase no responde');
    return approvals;
  });

  const deps = {
    db: await fakeDb(),
    config: { JOB_LEASE_SECONDS: 120, MACHINE_OFFLINE_SECONDS: OFFLINE_AFTER_SECONDS },
    repo: {
      recordHeartbeat,
      listPendingApprovalsForMachine,
      claimJob: vi.fn(async () =>
        withJob
          ? {
              id: '33333333-3333-4333-8333-333333333333',
              short_id: 'LUX-E65B',
              provider: 'step',
              project_alias: 'test',
              prompt: 'edita esta foto como quieras',
              telegram_chat_id: 111222333,
              telegram_user_id: 111222333,
              lease_expires_at: '2026-12-01T10:02:00.000Z',
              metadata,
            }
          : null,
      ),
    },
    telegram: { editMessageText: vi.fn(async () => undefined) },
    logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn() },
  } as never as Parameters<typeof handleClaim>[1];

  const request = new Request('https://gateway.test/api/jobs/claim', {
    method: 'POST',
    headers: { authorization: `Bearer ${TOKEN}`, 'content-type': 'application/json' },
    body: JSON.stringify(body),
  });

  const response = await handleClaim(request, deps);
  return {
    response,
    recordHeartbeat,
    listPendingApprovalsForMachine,
    logger: (deps as unknown as { logger: { warn: ReturnType<typeof vi.fn> } }).logger,
    payload: response.status === 200 ? await response.json() : null,
  };
}

/** el trabajo reclamado, parseado con el esquema REAL: es lo que hace el agente */
async function claim(metadata: Record<string, unknown>) {
  const { response, payload } = await claimRaw({ metadata });
  expect(response.status).toBe(200);
  return claimResponseSchema.parse(payload).job;
}

describe('POST /api/jobs/claim', () => {
  it('el trabajo reclamado lleva el adjunto que el usuario envio', async () => {
    const job = await claim({ attachment: ADJUNTO });
    expect(job?.attachment).toEqual(ADJUNTO);
  });

  it('un trabajo sin adjunto lo deja en null', async () => {
    const job = await claim({});
    expect(job?.attachment).toBeNull();
  });

  it('una metadata con un adjunto corrupto no rompe el reclamo', async () => {
    // si un adjunto mal formado hiciera fallar el parseo, el trabajo se
    // quedaria atascado sin poder reclamarse nunca
    const job = await claim({ attachment: { fileId: 42 } });
    expect(job?.attachment).toBeNull();
    expect(job?.prompt).toBe('edita esta foto como quieras');
  });

  it('el resto del trabajo sigue llegando entero', async () => {
    const job = await claim({ attachment: ADJUNTO });
    expect(job).toMatchObject({ shortId: 'LUX-E65B', provider: 'step', projectAlias: 'test' });
  });
});

describe('el claim es el latido de la maquina', () => {
  it('refresca la presencia tambien cuando NO hay trabajo', async () => {
    // es la rama del 99,9 % de las peticiones: si el latido faltase aqui, una
    // maquina en reposo se marcaria como desconectada
    const { response, recordHeartbeat } = await claimRaw({ withJob: false });

    expect(response.status).toBe(200);
    expect(recordHeartbeat).toHaveBeenCalledTimes(1);
    expect(recordHeartbeat.mock.calls[0]?.[0]).toBe('portatil-clase');
  });

  it('refresca la presencia cuando si hay trabajo', async () => {
    const { recordHeartbeat } = await claimRaw({ withJob: true });
    expect(recordHeartbeat).toHaveBeenCalledTimes(1);
  });

  it('un claim sin capacidades NO las borra', async () => {
    // `recordHeartbeat` solo escribe la columna si el campo llega con valor:
    // mandarlo vacio era lo que hacia que /deepseek acabase en Claude
    const { recordHeartbeat } = await claimRaw({
      body: { supportedProviders: ['step'], projects: ['test'] },
    });

    const patch = recordHeartbeat.mock.calls[0]?.[1] ?? {};
    expect(patch['capabilities']).toBeUndefined();
    expect(patch['agentVersion']).toBeUndefined();
    expect(patch['projects']).toEqual(['test']);
  });

  it('lleva al gateway las capacidades y la version que anuncia el agente', async () => {
    const presente = { available: true, version: '1.0.0', path: 'C:/bin/x.exe' };
    const ausente = { available: false, version: null, path: null };
    const capabilities = {
      git: presente,
      node: presente,
      npm: presente,
      claude: ausente,
      codex: ausente,
      flutter: ausente,
      httpProviders: [],
    };
    const { recordHeartbeat } = await claimRaw({
      body: {
        supportedProviders: ['step'],
        projects: ['test'],
        agentVersion: '9.9.9',
        capabilities,
      },
    });

    const patch = recordHeartbeat.mock.calls[0]?.[1] ?? {};
    expect(patch['agentVersion']).toBe('9.9.9');
    expect(patch['capabilities']).toMatchObject({ httpProviders: [] });
  });

  it('unas capacidades invalidas no tumban el claim', async () => {
    // sin el `catch` del esquema, un identificador raro dejaria de romper solo
    // el latido para romper el claim con un 422 que el agente atribuye a un
    // gateway desplegado de una version anterior
    const { response, payload } = await claimRaw({
      body: {
        supportedProviders: ['step'],
        projects: ['test'],
        capabilities: { httpProviders: ['ESTO NO VALE'] },
      },
    });

    expect(response.status).toBe(200);
    expect(RESPUESTA_COMPLETA.parse(payload).job).not.toBeNull();
  });

  it('si el latido falla, el trabajo reclamado sigue llegando', async () => {
    // el trabajo ya esta reclamado con su lease en la base: un 500 aqui lo
    // dejaria clavado hasta que caducase
    const { response, payload } = await claimRaw({ heartbeatFails: true });

    expect(response.status).toBe(200);
    expect(RESPUESTA_COMPLETA.parse(payload).job).toMatchObject({ shortId: 'LUX-E65B' });
  });
});

describe('las aprobaciones viajan en la respuesta del claim', () => {
  it('la respuesta del gateway nuevo siempre trae los dos campos', async () => {
    const parsed = RESPUESTA_COMPLETA.parse((await claimRaw({ withJob: false })).payload);

    expect(parsed.approvals).toEqual([]);
    expect(parsed.offlineAfterSeconds).toBe(OFFLINE_AFTER_SECONDS);
  });

  it('una aprobacion pendiente llega entera y sin pedirla aparte', async () => {
    const { payload, listPendingApprovalsForMachine } = await claimRaw({
      withJob: false,
      approvals: [approvalRow()],
    });

    expect(listPendingApprovalsForMachine).toHaveBeenCalledWith('portatil-clase');
    const [aprobacion] = RESPUESTA_COMPLETA.parse(payload).approvals;
    expect(aprobacion).toMatchObject({
      approvalId: 'ap-1',
      action: 'commit',
      shortId: 'LUX-A1B2',
      projectAlias: 'test',
      worktreePath: 'C:/worktrees/lux-a1b2',
      branch: 'luxy/a1b2-arreglo',
      message: 'listo',
      confirmedTwice: true,
      requestedBy: 'daniel',
      source: 'desktop',
    });
  });

  it('las de accion discard no viajan', async () => {
    // un agente antiguo las ejecuta con git worktree remove --force
    const { payload } = await claimRaw({
      withJob: false,
      approvals: [approvalRow({ id: 'ap-borra', action: 'discard' })],
    });

    expect(RESPUESTA_COMPLETA.parse(payload).approvals).toEqual([]);
  });

  it('tambien viajan cuando el claim devuelve trabajo', async () => {
    const { payload } = await claimRaw({ withJob: true, approvals: [approvalRow()] });
    const parsed = RESPUESTA_COMPLETA.parse(payload);

    expect(parsed.job).not.toBeNull();
    expect(parsed.approvals).toHaveLength(1);
  });

  it('si fallan las aprobaciones, el trabajo reclamado NO se pierde', async () => {
    // el trabajo ya esta reclamado con su lease en la base: lanzar aqui lo
    // dejaria clavado hasta que caducase
    const { response, payload } = await claimRaw({ withJob: true, approvalsFail: true });

    expect(response.status).toBe(200);
    expect(claimResponseSchema.parse(payload).job).toMatchObject({ shortId: 'LUX-E65B' });
  });

  it('si fallan las aprobaciones, el campo se OMITE, no viaja vacio', async () => {
    // vacio significaria «no hay ninguna» y el agente podaria su cache de
    // resultados, con lo que podria repetir un commit. Ausente es «no lo se».
    const { payload } = await claimRaw({ withJob: false, approvalsFail: true });

    expect(payload).not.toHaveProperty('approvals');
    expect(claimResponseSchema.parse(payload).approvals).toBeUndefined();
    // la ventana de presencia si viaja: no depende de las aprobaciones
    expect(claimResponseSchema.parse(payload).offlineAfterSeconds).toBe(OFFLINE_AFTER_SECONDS);
  });

  it('una fila dañada se aparta con aviso y las demas siguen', async () => {
    const { payload, logger } = await claimRaw({
      withJob: false,
      approvals: [
        approvalRow({ id: 'ap-rota', job: { shortId: 'LUX-X', projectAlias: 'NO VALE', metadata: {} } }),
        approvalRow({ id: 'ap-buena' }),
      ],
    });

    const { approvals } = RESPUESTA_COMPLETA.parse(payload);
    expect(approvals.map((a) => a.approvalId)).toEqual(['ap-buena']);
    expect(logger.warn).toHaveBeenCalled();
  });
});

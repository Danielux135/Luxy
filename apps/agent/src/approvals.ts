// ejecucion de aprobaciones: commit, descartar y push.
//
// Hasta ahora esto no existia. El gateway creaba la aprobacion, respondia "la
// maquina lo ejecutara" y nadie la leia; commitWorktree y removeWorktree eran
// codigo muerto. Y allowCommit/allowPush estaban en el esquema sin que ningun
// codigo los comprobase en tiempo de ejecucion.
//
// LAS PUERTAS SE COMPRUEBAN AQUI, en el agente, no en la interfaz de Telegram ni
// en la de escritorio. Una interfaz puede estar comprometida; esta es la ultima
// barrera antes de tocar el repositorio del usuario.
import { appendFileSync, mkdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { redact } from '@luxy/shared';
import type { AgentConfig, ProjectConfig } from '@luxy/shared';
import {
  commitWorktree,
  pushWorktree,
  removeWorktree,
  status,
  gitLog,
  verifyLuxyWorktree,
  GitError,
  type Worktree,
} from './git.js';
import { confinePath, PathConfinementError } from './tools/confine.js';

export type ApprovalAction = 'commit' | 'discard' | 'push';

export interface ApprovalRequest {
  approvalId: string;
  jobId: string;
  shortId: string;
  action: ApprovalAction;
  projectAlias: string;
  worktreePath: string;
  branch: string;
  /** mensaje del commit; para push y discard se ignora */
  message?: string;
  /** el usuario confirmo DOS veces. obligatorio para push */
  confirmedTwice: boolean;
  /** de donde vino la orden, para poder auditarla */
  source: 'telegram' | 'desktop';
  requestedBy: string;
}

export interface ApprovalOutcome {
  ok: boolean;
  action: ApprovalAction;
  message: string;
  /** motivo del rechazo cuando una puerta lo impide */
  deniedBy: string | null;
}

export interface ApprovalDeps {
  config: AgentConfig;
  /** carpeta base de los worktrees: nada fuera de aqui se toca */
  worktreesDirectory: string;
  /** archivo de auditoria, en la carpeta de registros */
  auditFile: string;
}

export class ApprovalError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'ApprovalError';
  }
}

/**
 * aprobaciones ya consumidas.
 *
 * una aprobacion vale UNA vez: si se pudiera reutilizar, un reenvio del mismo
 * mensaje bastaria para repetir un push.
 */
const consumed = new Set<string>();

export function resetConsumedApprovals(): void {
  consumed.clear();
}

/** registro append-only de todo lo que se intenta, se permita o no */
function audit(deps: ApprovalDeps, request: ApprovalRequest, outcome: ApprovalOutcome): void {
  const line = JSON.stringify({
    ts: new Date().toISOString(),
    approvalId: request.approvalId,
    jobId: request.jobId,
    shortId: request.shortId,
    action: request.action,
    project: request.projectAlias,
    source: request.source,
    requestedBy: request.requestedBy,
    confirmedTwice: request.confirmedTwice,
    ok: outcome.ok,
    deniedBy: outcome.deniedBy,
    result: redact(outcome.message).slice(0, 500),
  });
  try {
    mkdirSync(dirname(deps.auditFile), { recursive: true });
    appendFileSync(deps.auditFile, `${line}\n`, 'utf8');
  } catch {
    // que no se pueda auditar no debe impedir denegar; si se pudo hacer la
    // accion, ya esta hecha y el fallo de escritura no la deshace
  }
}

/**
 * rechazo antes de tocar nada: se audita, pero la aprobacion no se gasta,
 * porque no se ha hecho nada que un reenvio pudiera repetir.
 */
function deny(deps: ApprovalDeps, request: ApprovalRequest, reason: string): ApprovalOutcome {
  const outcome: ApprovalOutcome = {
    ok: false,
    action: request.action,
    message: reason,
    deniedBy: reason,
  };
  audit(deps, request, outcome);
  return outcome;
}

/**
 * comprueba las puertas de politica.
 * devuelve el motivo del rechazo, o null si se puede proceder.
 */
export function checkApprovalGates(
  request: ApprovalRequest,
  project: ProjectConfig | undefined,
): string | null {
  if (project === undefined) {
    return `el proyecto "${request.projectAlias}" no esta configurado en esta maquina`;
  }
  if (consumed.has(request.approvalId)) {
    return 'esa aprobacion ya se uso; pide una nueva';
  }

  switch (request.action) {
    case 'commit':
      if (!project.allowCommit) {
        return `el proyecto "${request.projectAlias}" no permite crear commits`;
      }
      return null;

    case 'push':
      // dos condiciones independientes, y las dos son obligatorias
      if (!project.allowPush) {
        return `el proyecto "${request.projectAlias}" no permite hacer push`;
      }
      if (!request.confirmedTwice) {
        return 'el push exige una segunda confirmacion explicita';
      }
      return null;

    case 'discard':
      // descartar no publica nada ni escribe en el repositorio principal
      return null;
  }
}

/**
 * ejecuta una aprobacion.
 *
 * nunca lanza: un rechazo es un resultado, no una excepcion, porque el usuario
 * tiene que ver por que no se hizo.
 */
export async function executeApproval(
  request: ApprovalRequest,
  deps: ApprovalDeps,
): Promise<ApprovalOutcome> {
  const project = deps.config.projects[request.projectAlias];

  const denied = checkApprovalGates(request, project);
  if (denied !== null) return deny(deps, request, denied);
  // checkApprovalGates ya garantiza que el proyecto existe
  const projectPath = project!.path;

  // la ruta del worktree viene de fuera: se confina antes de tocarla, igual que
  // cualquier ruta que maneje una herramienta
  let worktreePath: string;
  try {
    worktreePath = confinePath({
      root: deps.worktreesDirectory,
      candidate: request.worktreePath,
    });
  } catch (error) {
    return deny(
      deps,
      request,
      error instanceof PathConfinementError
        ? `la ruta del worktree no es valida: ${error.message}`
        : 'la ruta del worktree no es valida',
    );
  }

  // la ruta y la rama tambien vienen de fuera, y las puertas son las del alias
  // recibido: solo valen para un worktree de Luxy del repositorio de ESE
  // proyecto, con la rama que de verdad tiene. El confinamiento solo dice que la
  // carpeta esta en la de Luxy
  let worktree: Worktree;
  try {
    worktree = await verifyLuxyWorktree(projectPath, worktreePath);
  } catch (error) {
    const reason =
      error instanceof GitError ? error.message : 'no se pudo comprobar con git';
    return deny(
      deps,
      request,
      'el worktree no es un worktree de Luxy del repositorio del proyecto ' +
        `"${request.projectAlias}" (${reason}); pide la accion desde el propio trabajo`,
    );
  }
  if (worktree.branch !== request.branch) {
    return deny(
      deps,
      request,
      `la rama "${request.branch}" no es la del worktree (${worktree.branch}); ` +
        'pide la accion desde el propio trabajo',
    );
  }

  let outcome: ApprovalOutcome;
  try {
    outcome = await perform(request, worktree);
  } catch (error) {
    outcome = {
      ok: false,
      action: request.action,
      message: redact(error instanceof Error ? error.message : String(error)),
      deniedBy: null,
    };
  }

  // se marca consumida haya salido bien o mal: reintentar exige una nueva
  consumed.add(request.approvalId);
  audit(deps, request, outcome);
  return outcome;
}

/**
 * hace la accion sobre el worktree ya verificado. Su rama es la real, no la de
 * la peticion, y su repositorio base es el del proyecto: desde ahi se ejecuta
 * "git worktree remove", que desde el propio worktree no funciona.
 */
async function perform(request: ApprovalRequest, worktree: Worktree): Promise<ApprovalOutcome> {
  switch (request.action) {
    case 'commit': {
      const pending = await status(worktree.path);
      if (pending.trim().length === 0) {
        // distinguir "ya lo confirmaste" de "el modelo no cambio nada": pulsar
        // dos veces daba el mismo mensaje que no haber hecho nada
        const yaHecho = await hasLuxyCommit(worktree.path, request.shortId);
        return {
          ok: false,
          action: 'commit',
          message: yaHecho
            ? `los cambios de ${request.shortId} ya estan confirmados en ${worktree.branch}`
            : 'no hay cambios que confirmar',
          deniedBy: null,
        };
      }
      const message = buildCommitMessage(request);
      const result = await commitWorktree(worktree.path, message);
      return {
        ok: result.ok,
        action: 'commit',
        message: result.ok ? `commit creado en ${worktree.branch}` : result.output,
        deniedBy: null,
      };
    }

    case 'push': {
      const result = await pushWorktree(worktree.path, worktree.branch);
      return {
        ok: result.ok,
        action: 'push',
        message: result.ok ? `rama ${worktree.branch} publicada` : result.output,
        deniedBy: null,
      };
    }

    case 'discard': {
      // force: descartar es tirar el trabajo entero, con sus cambios sin guardar
      await removeWorktree(worktree, { force: true });
      return { ok: true, action: 'discard', message: 'worktree descartado', deniedBy: null };
    }
  }
}

/** true si ya existe un commit de este trabajo en la rama */
async function hasLuxyCommit(worktreePath: string, shortId: string): Promise<boolean> {
  try {
    const log = await gitLog(worktreePath);
    return log.includes(shortId);
  } catch {
    return false;
  }
}

/**
 * mensaje del commit.
 *
 * el texto del usuario se recorta y se limpia de saltos de linea: va como
 * argumento separado a git, nunca por shell, pero un mensaje de varias lineas
 * confunde el historial.
 */
export function buildCommitMessage(request: ApprovalRequest): string {
  const custom = (request.message ?? '').replace(/\s+/g, ' ').trim();
  const base = custom.length > 0 ? custom.slice(0, 200) : `trabajo ${request.shortId}`;
  return `${base}\n\nLuxy: ${request.shortId}`;
}

/** ruta del registro de auditoria */
export function auditFilePath(logsDirectory: string): string {
  return join(logsDirectory, 'approvals.log');
}

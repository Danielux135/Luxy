// el espacio de trabajo que reutilizara la proxima tarea de Studio.
//
// «Continuar en este worktree» rellenaba el formulario de arriba y no decia
// nada. Como el boton esta al final del detalle, en pantalla no cambiaba nada y
// parecia roto (2026-10-21). Y habia casos en que de verdad no hacia nada: si la
// maquina del trabajo no esta habilitada o ya no tiene ese proyecto, un efecto
// de la pagina elige otra maquina y al cambiar vacia el espacio. Se decide aqui,
// antes de tocar el formulario, para poder decir por que no.
//
// Queda un caso que desde aqui no se ve: una carpeta borrada fuera de Studio.
import type { StudioJob, StudioMachine } from '@luxy/shared';
import { parseStudioDecision } from './studio-decision.js';

export interface PreparedWorkspace {
  machineId: string;
  projectAlias: string;
  path: string;
  branch: string;
}

export type JobWorkspaceChoice =
  { ok: true; workspace: PreparedWorkspace } | { ok: false; reason: string };

function filled(value: unknown): value is string {
  return typeof value === 'string' && value.trim().length > 0;
}

/**
 * descartar borra el worktree, y Studio lo sabe por la decision del trabajo.
 *
 * continuar ahi mandaria la tarea a una carpeta que ya no existe, o que esta a
 * punto de dejar de existir. Un descarte hecho desde Inicio o desde Telegram no
 * deja esta marca, y eso aqui no se ve.
 */
export function worktreeDiscarded(metadata: Record<string, unknown>): boolean {
  const decision = parseStudioDecision(metadata);
  return (
    decision?.action === 'discard' &&
    (decision.state === 'pending' || decision.state === 'discarded')
  );
}

/**
 * carpetas que algun trabajo de la lista ya descarto.
 *
 * por trabajo no basta: continuar hace que varios trabajos compartan carpeta, y
 * descartar uno borra la de todos. Mirando solo el propio trabajo, el otro
 * seguia ofreciendo continuar en una carpeta borrada.
 */
export function discardedWorktreePaths(
  jobs: readonly Pick<StudioJob, 'metadata'>[],
): ReadonlySet<string> {
  const paths = new Set<string>();
  for (const job of jobs) {
    const path = job.metadata['worktreePath'];
    if (filled(path) && worktreeDiscarded(job.metadata)) paths.add(path);
  }
  return paths;
}

export interface WorkspaceContext {
  machines: readonly StudioMachine[];
  /**
   * la maquina de ESTE Studio: el gateway solo acepta un espacio local en la
   * misma maquina que crea la tarea, y sin mirarlo aqui el aviso decia «Listo»
   * para una carpeta que el envio iba a rechazar. Null si no se conoce, y
   * entonces lo decide el gateway.
   */
  localMachineId: string | null;
  /** lo que da `discardedWorktreePaths` sobre la lista de trabajos */
  discardedPaths: ReadonlySet<string>;
}

/** la metadata viene del gateway y se trata como entrada no confiable */
export function workspaceFromJob(
  job: Pick<StudioJob, 'metadata' | 'projectAlias' | 'targetMachineId' | 'claimedBy'>,
  context: WorkspaceContext,
): JobWorkspaceChoice {
  const path = job.metadata['worktreePath'];
  const branch = job.metadata['branch'];
  if (!filled(path) || !filled(branch)) {
    return {
      ok: false,
      reason: 'Este trabajo no dejó carpeta de trabajo, así que no hay dónde continuar.',
    };
  }

  if (worktreeDiscarded(job.metadata) || context.discardedPaths.has(path)) {
    return {
      ok: false,
      reason:
        'Esta carpeta se descartó, en este trabajo o en otro que la usaba, y ya no existe. Crea una tarea nueva.',
    };
  }

  // un trabajo de Telegram puede no tener destino —lo reclama la primera
  // maquina conectada—, y entonces quien lo ejecuto es quien tiene la carpeta
  const machineId = job.targetMachineId ?? job.claimedBy;
  if (machineId === null) {
    return {
      ok: false,
      reason:
        'Este trabajo no llegó a ejecutarse en ninguna máquina, así que no hay carpeta en la que continuar.',
    };
  }
  const machine = context.machines.find((item) => item.id === machineId);
  if (machine === undefined || !machine.enabled) {
    return {
      ok: false,
      reason:
        'La máquina de este trabajo no está disponible en Studio. Comprueba que sigue registrada y activa, y vuelve a pulsar.',
    };
  }
  if (context.localMachineId !== null && machine.id !== context.localMachineId) {
    return {
      ok: false,
      reason: `Esta carpeta está en ${machine.name}, y Studio solo puede continuar en carpetas de este equipo. Crea una tarea nueva aquí o sigue desde ${machine.name}.`,
    };
  }
  if (!machine.projects.includes(job.projectAlias)) {
    return {
      ok: false,
      reason: `La máquina ${machine.name} ya no tiene el proyecto ${job.projectAlias}.`,
    };
  }

  return {
    ok: true,
    workspace: { machineId: machine.id, projectAlias: job.projectAlias, path, branch },
  };
}

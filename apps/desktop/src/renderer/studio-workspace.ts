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
//
// Y el boton solo cambiaba la carpeta: la tarea siguiente salia con el
// proveedor que tuviera el formulario (`runnerFromJob`, 2026-10-22).
import type { ProviderId, StudioJob, StudioMachine } from '@luxy/shared';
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

/** con que proveedor y modelo sigue la proxima tarea */
export interface ContinuedRunner {
  provider: ProviderId;
  /** vacio = el predeterminado del proveedor, como en el formulario */
  model: string;
}

/**
 * el proveedor y el modelo del trabajo de origen, para la proxima tarea.
 *
 * POR QUE: el boton solo cambiaba la carpeta, y el formulario se quedaba con el
 * proveedor que tuviera. El 22/10 (`LA-073`) Daniel continuo un trabajo de
 * `minimax-m3.1-flash` y la tarea la hizo Claude Code, sin que nada lo dijera.
 * Seguir en una carpeta casi siempre es seguir con quien la empezo; si se
 * quiere otro, el selector sigue ahi.
 *
 * null si ese proveedor ya no esta en la maquina: entonces se deja el que haya
 * y el aviso lo dice.
 */
export function runnerFromJob(
  job: Pick<StudioJob, 'provider' | 'model'>,
  machineProviders: readonly string[],
): ContinuedRunner | null {
  if (!machineProviders.includes(job.provider)) return null;
  return { provider: job.provider, model: filled(job.model) ? job.model.trim() : '' };
}

/**
 * el aviso de «Continuar en este worktree», con el proveedor y el modelo con
 * los que ira DE VERDAD la proxima tarea.
 *
 * Se calcula con lo que hay en el formulario en cada momento y no al pulsar: si
 * despues se cambia el proveedor a mano, el aviso no puede seguir diciendo el
 * de antes. `missingProvider` es el del trabajo de origen cuando ya no esta en
 * la maquina.
 */
export function continueNotice(
  branch: string,
  provider: string,
  model: string,
  missingProvider: string | null = null,
): string {
  const perdido =
    missingProvider === null
      ? ''
      : ` El trabajo era de ${missingProvider}, que ya no está en esta máquina.`;
  if (provider.length === 0) {
    return (
      `Listo: la próxima tarea seguirá en ${branch}.${perdido} Elige el proveedor, escribe la ` +
      'tarea y pulsa «Crear y ejecutar».'
    );
  }
  const modelo = model.trim().length === 0 ? ' y su modelo predeterminado' : ` / ${model.trim()}`;
  return (
    `Listo: la próxima tarea seguirá en ${branch} con ${provider}${modelo}.${perdido} Escribe ` +
    'la tarea y pulsa «Crear y ejecutar».'
  );
}

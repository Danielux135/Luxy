import { describe, expect, it } from 'vitest';
import type { ProviderId, StudioJob, StudioMachine } from '@luxy/shared';
import {
  continueNotice,
  discardedWorktreePaths,
  runnerFromJob,
  workspaceFromJob as elegir,
  worktreeDiscarded,
} from './studio-workspace.js';

const MAQUINA = '11111111-1111-4111-8111-111111111111';
const OTRA = '22222222-2222-4222-8222-222222222222';

type Trabajo = Pick<StudioJob, 'metadata' | 'projectAlias' | 'targetMachineId' | 'claimedBy'>;

/** desde el Studio de la maquina del trabajo, que es el caso de Daniel */
function workspaceFromJob(
  job: Trabajo,
  machines: readonly StudioMachine[],
  discardedPaths: ReadonlySet<string> = new Set(),
) {
  return elegir(job, { machines, localMachineId: MAQUINA, discardedPaths });
}

const portatil: StudioMachine = {
  id: MAQUINA,
  name: 'portatil-oscar',
  projects: ['luxy-test'],
  providers: ['claude', 'codex'],
  online: true,
  enabled: true,
};

// lo que tenia LUX-M9ER en el detalle el 2026-10-21
const m9er = {
  targetMachineId: MAQUINA,
  claimedBy: MAQUINA,
  projectAlias: 'luxy-test',
  metadata: {
    worktreePath: 'C:/Users/prueba/AppData/Local/Luxy/worktrees/lux-m9er-1792581029516',
    branch: 'luxy/m9er-haz-un-ejemplo-de-una-pagina-web',
  },
} satisfies Trabajo;

function motivo(choice: ReturnType<typeof elegir>): string {
  if (choice.ok) throw new Error('se esperaba un motivo y salio un espacio');
  return choice.reason;
}

describe('continuar en el worktree de un trabajo', () => {
  it('devuelve el espacio con la maquina, el proyecto, la ruta y la rama del trabajo', () => {
    expect(workspaceFromJob(m9er, [portatil])).toEqual({
      ok: true,
      workspace: {
        machineId: MAQUINA,
        projectAlias: 'luxy-test',
        path: m9er.metadata.worktreePath,
        branch: m9er.metadata.branch,
      },
    });
  });

  it('dice por que no cuando el trabajo no llego a ninguna maquina, en vez de no hacer nada', () => {
    expect(
      motivo(workspaceFromJob({ ...m9er, targetMachineId: null, claimedBy: null }, [portatil])),
    ).toContain('no llegó a ejecutarse en ninguna máquina');
  });

  it('un trabajo de Telegram sin destino sigue en la maquina que lo ejecuto', () => {
    const telegram = { ...m9er, targetMachineId: null, claimedBy: MAQUINA };
    const choice = workspaceFromJob(telegram, [portatil]);
    expect(choice.ok && choice.workspace.machineId).toBe(MAQUINA);
  });

  it('no da por buena una carpeta de otra maquina, que el gateway rechazaria al enviar', () => {
    const pc: StudioMachine = { ...portatil, id: OTRA, name: 'pc-sobremesa' };
    const enElPc = { ...m9er, targetMachineId: OTRA, claimedBy: OTRA };
    expect(motivo(workspaceFromJob(enElPc, [portatil, pc]))).toContain(
      'Esta carpeta está en pc-sobremesa',
    );
    // sin saber cual es la maquina local, lo decide el gateway
    expect(
      elegir(enElPc, { machines: [portatil, pc], localMachineId: null, discardedPaths: new Set() })
        .ok,
    ).toBe(true);
  });

  it('dice por que no cuando la maquina esta deshabilitada o ya no existe', () => {
    // la pagina cambiaria de maquina sola y vaciaria el espacio sin avisar
    expect(motivo(workspaceFromJob(m9er, [{ ...portatil, enabled: false }]))).toContain(
      'no está disponible',
    );
    expect(motivo(workspaceFromJob(m9er, []))).toContain('no está disponible');
  });

  it('dice por que no cuando la maquina ya no tiene ese proyecto', () => {
    expect(motivo(workspaceFromJob(m9er, [{ ...portatil, projects: ['otro'] }]))).toContain(
      'ya no tiene el proyecto luxy-test',
    );
  });

  it('no continua en un worktree descartado ni en uno que se esta descartando', () => {
    for (const state of ['pending', 'discarded']) {
      const job = {
        ...m9er,
        metadata: { ...m9er.metadata, studioDecision: { action: 'discard', state } },
      };
      expect(motivo(workspaceFromJob(job, [portatil]))).toContain('se descartó');
      expect(worktreeDiscarded(job.metadata)).toBe(true);
    }
    // aplicar no borra la carpeta: ahi si se puede seguir
    const aplicado = {
      ...m9er,
      metadata: { ...m9er.metadata, studioDecision: { action: 'commit', state: 'applied' } },
    };
    expect(workspaceFromJob(aplicado, [portatil]).ok).toBe(true);
    expect(worktreeDiscarded(aplicado.metadata)).toBe(false);
    // un descarte que fallo tampoco borro nada
    expect(worktreeDiscarded({ studioDecision: { action: 'discard', state: 'failed' } })).toBe(
      false,
    );
  });

  it('descartar otro trabajo de la misma carpeta tambien la cierra para este', () => {
    // A creo la carpeta, B siguio en ella y se descarto B: A no lleva ninguna marca
    const b = {
      metadata: {
        ...m9er.metadata,
        studioDecision: { action: 'discard', state: 'discarded' },
      },
    };
    const otraCarpeta = { metadata: { worktreePath: 'C:/otra', branch: 'luxy/otra' } };
    const descartadas = discardedWorktreePaths([m9er, b, otraCarpeta]);

    expect([...descartadas]).toEqual([m9er.metadata.worktreePath]);
    expect(motivo(workspaceFromJob(m9er, [portatil], descartadas))).toContain(
      'en este trabajo o en otro que la usaba',
    );
  });

  it('sin carpeta o sin rama no hay donde continuar', () => {
    expect(
      motivo(workspaceFromJob({ ...m9er, metadata: { branch: m9er.metadata.branch } }, [portatil])),
    ).toContain('no dejó carpeta');
    expect(
      motivo(
        workspaceFromJob({ ...m9er, metadata: { worktreePath: m9er.metadata.worktreePath } }, [
          portatil,
        ]),
      ),
    ).toContain('no dejó carpeta');
  });
});

// LA-073 (2026-10-22): Daniel continuo LUX-LFWE, de ollama / minimax-m3.1-flash,
// y la tarea siguiente la hizo Claude Code, que era lo que tenia el formulario
describe('con quien sigue la tarea al continuar', () => {
  // una entrada de `providers.http`: su id no es de la lista cerrada
  const ollama = 'ollama' as ProviderId;
  const conOllama = ['claude', 'codex', 'ollama'];

  it('sigue con el proveedor y el modelo del trabajo de origen', () => {
    expect(runnerFromJob({ provider: ollama, model: 'minimax-m3.1-flash' }, conOllama)).toEqual({
      provider: 'ollama',
      model: 'minimax-m3.1-flash',
    });
    // sin modelo, el predeterminado del proveedor, que en el formulario es vacio
    expect(runnerFromJob({ provider: ollama, model: null }, conOllama)).toEqual({
      provider: 'ollama',
      model: '',
    });
  });

  it('si ese proveedor ya no esta en la maquina no elige otro por su cuenta', () => {
    expect(runnerFromJob({ provider: ollama, model: 'x' }, ['claude', 'codex'])).toBeNull();
  });

  it('el aviso dice con que proveedor y modelo ira, lo que haya en el formulario', () => {
    const rama = 'luxy/lfwe-crea-un-archivo-hola-txt-que-dig';
    expect(continueNotice(rama, 'ollama', 'minimax-m3.1-flash')).toBe(
      `Listo: la próxima tarea seguirá en ${rama} con ollama / minimax-m3.1-flash. Escribe la ` +
        'tarea y pulsa «Crear y ejecutar».',
    );
    expect(continueNotice(rama, 'claude', '')).toContain('con claude y su modelo predeterminado');
    expect(continueNotice(rama, 'claude', '', 'ollama')).toContain(
      'El trabajo era de ollama, que ya no está en esta máquina.',
    );
    expect(continueNotice(rama, '', '')).toContain('Elige el proveedor');
  });
});

import { readWorksiteJournal } from '@luxy/agent/dist/worksite-journal.js';
import { redact, type StoredAgentConfig, type StudioJob, type WorksiteRecording } from '@luxy/shared';

interface Detail { worksite?: WorksiteRecording; worksiteNotice?: string }
export async function localWorksiteDetail(job: StudioJob, load: () => StoredAgentConfig | null, base: string,
  read: typeof readWorksiteJournal = readWorksiteJournal): Promise<Detail> {
  const config = load();
  const machine = job.claimedBy ?? job.targetMachineId;
  const project = config?.projects[job.projectAlias]?.path;
  if (!config?.machineId || !machine || !project || machine !== config.machineId ||
      job.metadata['studioMode'] === 'conversation' || job.metadata['studioMode'] === 'evaluation') return {};
  const decision = job.metadata['studioDecision'];
  if (decision && typeof decision === 'object' && 'state' in decision && decision.state === 'discarded') return {};
  const worktree = job.metadata['worktreePath'] ?? job.metadata['resumeWorktreePath'];
  try {
    const recording = await read({ repositoryPath: project, worktreesDirectory: base, jobId: job.id,
      shortId: job.shortId, ...(typeof worktree === 'string' ? { worktreePath: worktree } : {}) });
    const now = load();
    if (!now || now.gatewayUrl !== config.gatewayUrl || now.machineId !== machine || now.projects[job.projectAlias]?.path !== project) return {};
    return recording ? { worksite: recording } : {};
  } catch (cause) {
    const reason = cause instanceof Error && !('code' in cause) ? redact(cause.message) : 'Comprueba que el worktree sigue accesible.';
    return { worksiteNotice: 'No se pudo leer la grabación local. ' + reason };
  }
}

import { describe, expect, it, vi } from 'vitest';
import { storedAgentConfigSchema, type StudioJob, type WorksiteRecording } from '@luxy/shared';
import { localWorksiteDetail } from './worksite-detail.js';

const machine = '0c118dcc-8a31-4bb7-922e-d8c117f92d9d';
const config = storedAgentConfigSchema.parse({ machineId:machine, machineName:'equipo', gatewayUrl:'https://gateway.example', projects:{tinta:{path:'C:/tinta'}} });
const job: StudioJob = { id:'bcfe95c4-148a-4aa0-8385-b342d4f803b8', shortId:'LUX-10', origin:'studio', targetMachineId:null, claimedBy:machine,
  projectAlias:'tinta', prompt:'Revisar', status:'running', provider:'codex', model:null, priority:0,
  startedAt:null, completedAt:null, createdAt:'2026-11-29T10:00:00Z', errorMessage:null,resultSummary:null,metadata:{} };
const recording:WorksiteRecording = { version:1, catalog:[], catalogOmitted:0, frames:[], limited:false };
describe('evidencia local en el detalle de Studio', () => {
  it('sólo lee los trabajos públicos de la máquina que conservan su carpeta', async () => {
    const read = vi.fn().mockResolvedValue(recording);
    for (const other of [{...job,claimedBy:'otro'}, {...job,metadata:{studioMode:'conversation'}},
      {...job,metadata:{studioDecision:{action:'discard',state:'discarded'}}}]) {
      expect(await localWorksiteDetail(other,()=>config,'base',read)).toEqual({});
    }
    expect(read).not.toHaveBeenCalled();
    expect(await localWorksiteDetail(job,()=>config,'base',read)).toEqual({worksite:recording});
    expect(read).toHaveBeenCalledWith({worktreesDirectory:'base',repositoryPath:'C:/tinta',shortId:job.shortId,jobId:job.id});
  });
  it('retira la lectura si el proyecto cambia durante la espera y conserva la incidencia de un diario dañado', async () => {
    const read = vi.fn().mockResolvedValue(recording);
    const load = vi.fn().mockReturnValueOnce(config).mockReturnValue(null);
    expect(await localWorksiteDetail(job,load,'base',read)).toEqual({});
    read.mockRejectedValueOnce(new Error('Grabación dañada.'));
    expect((await localWorksiteDetail(job,()=>config,'base',read)).worksiteNotice).toContain('Grabación dañada');
  });
});

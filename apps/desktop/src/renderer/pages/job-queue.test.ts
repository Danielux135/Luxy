import { describe, expect, it } from 'vitest';
import type { StudioJob } from '@luxy/shared';
import { filteredQueue, queueIndex, queueStage } from './job-queue.js';

const sample: StudioJob = {
  id: 'j', shortId: 'LUX-11', origin: 'studio', targetMachineId: null, provider: 'codex', model: 'modelo1',
  projectAlias: 'norte', prompt: 'Revisión de la cámara', status: 'completed', priority: 0, claimedBy: null,
  startedAt: null, completedAt: null, resultSummary: null, errorMessage: null, metadata: {}, createdAt: '2026-01-01',
};
const metadata = { worktreePath: 'carpeta', branch: 'cambios', filesChanged: 2 };

describe('cola de Trabajos', () => {
  it('lleva a decisión las aprobaciones y sólo los cambios que siguen en condiciones de decidir', () => {
    expect(queueStage({...sample,status:'waiting_for_approval'})).toBe('review');
    expect(queueStage({...sample,metadata})).toBe('review');
    expect(queueStage({...sample,metadata:{...metadata,filesChanged:0}})).toBe('closed');
    for(const state of ['applied','discarded']) expect(queueStage({...sample,metadata:{...metadata,studioDecision:{state,action:'commit'}}})).toBe('closed');
    expect(queueStage({...sample,metadata:{...metadata,studioDecision:{state:'pending',action:'commit'}}})).toBe('active');
    expect(queueStage({...sample,metadata:{...metadata,studioDecision:{state:'failed',action:'commit'}}})).toBe('review');
  });
  it('agrupa también las esperas, los errores y los trabajos cancelados', () => {
    for(const status of ['running','queued','claimed','waiting_for_machine'] as const) expect(queueStage({...sample,status})).toBe('active');
    for(const status of ['failed','cancelled','interrupted','completed'] as const) expect(queueStage({...sample,status})).toBe('closed');
  });
  it('combina fase con proyecto, prompt e identificador, sin depender de las tildes', () => {
    const rows=queueIndex([sample,{...sample,id:'other',status:'running'}]);
    expect(filteredQueue(rows,'active','norte CAMARA 11').map((row)=>row.job.id)).toEqual(['other']);
    expect(filteredQueue(rows,'review','norte')).toEqual([]);
    expect(filteredQueue(rows,'all','modelo1')).toHaveLength(2);
  });
});

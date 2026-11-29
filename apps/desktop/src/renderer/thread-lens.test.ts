import { describe, expect, it } from 'vitest';
import { studioJobSchema } from '@luxy/shared';
import { appendLensQuote, lensPassages, privateLensMessages, studioLensMessages } from './thread-lens.js';

const privateMessages = privateLensMessages([
  {sequence: 12, role:'user', text:'¿Cuándo terminó la canción?'},
  {sequence: 14, role:'assistant', text:'La cancio\u0301n\n   terminó a las 8.\nCon el coro.'},
  {sequence: 15, role:'user', text:'¿Y el bis?'},
], null);

describe('fuentes del corte del hilo', () => {
  it('conserva los números de secuencia y agrupa la respuesta con la pregunta original', () => {
    expect(privateMessages.map(message => [message.id, message.turnId, message.turnNumber])).toEqual([
      ['12','12',1], ['14','12',1], ['15','15',2],
    ]);
    expect(privateLensMessages([{sequence: 5, role:'assistant',text:'Respuesta antigua'}], null)[0]?.turnNumber).toBe(1);
  });

  it('atribuye las dos respuestas de una comparación y usa el resultado actualizado al recibirlo', () => {
    const baseline = {
      id:'00000000-0000-4000-8000-000000000001', shortId:'LUX-CHAT', origin:'studio', targetMachineId:'00000000-0000-4000-8000-000000000004', projectAlias:'project',
      provider:'codex', model:'target', prompt:'Pregunta', status:'completed', priority:0, claimedBy:null,
      startedAt:null, completedAt:null, createdAt:'2026-01-01T10:00:00Z', resultSummary:null, errorMessage:null, metadata:{},
    };
    const first = studioJobSchema.parse(baseline);
    const second = studioJobSchema.parse({...baseline, id:'00000000-0000-4000-8000-000000000002', model:'second', resultSummary:'otra respuesta'});
    const queued = studioJobSchema.parse({...baseline,id:'00000000-0000-4000-8000-000000000003'});
    const messages = studioLensMessages([{id:first.id, userMessage:'Pregunta', createdAt:'',jobs:[first,second,queued]}],
      job => job.id === first.id ? {...job, resultSummary:'respuesta nueva', metadata:{executedModel:'actual'}} : job);
    expect(messages.map(message => [message.id,message.label])).toEqual([
      ['question:' + first.id,'Tú'],[first.id,'codex / actual'],[second.id,'codex / second'],
    ]);
    expect(lensPassages(messages,'respuesta').map(hit => hit.message.id)).toEqual([first.id, second.id]);
  });

  it('resalta las letras originales de ambas fuentes sin perder tildes ni espacios en la cita', () => {
    const results = lensPassages(privateMessages, 'CANCION');
    expect(results.map(hit => hit.excerpt.substring(hit.matchStart, hit.matchEnd))).toEqual(['canción','cancio\u0301n']);
    const [hit] = lensPassages(privateMessages, 'cancion termino');
    if (!hit) throw new Error('Falta la coincidencia de la respuesta');
    expect(hit.excerpt.substring(hit.matchStart,hit.matchEnd)).toBe('cancio\u0301n\n   terminó');
    expect(appendLensQuote('Mi borrador.  ',hit.message,hit.excerpt)).toBe(
      'Mi borrador.  \n\nTurno 1 · Respuesta\n> La cancio\u0301n\n>    terminó a las 8.\n> Con el coro.',
    );
    expect(lensPassages(privateMessages,'   ')).toHaveLength(3);
    expect(lensPassages(privateMessages,'sin coincidencia')).toEqual([]);
  });

  it('conserva el término entero y el fragmento relevante entre dos bloques largos', () => {
    const source = {...privateMessages[0]!, text:'contexto '.repeat(150)+'🎵 Ensayo áureo. '+'final '.repeat(100)};
    const [hit] = lensPassages([source],'🎵 ensayo aureo');
    if (!hit) throw new Error('Falta el fragmento');
    expect(hit.excerpt.substring(hit.matchStart,hit.matchEnd)).toBe('🎵 Ensayo áureo');
    expect(hit.excerpt.length).toBeLessThan(260);
    expect(appendLensQuote('', source, '🎵 Ensayo áureo')).toBe('Turno 1 · Tú\n> 🎵 Ensayo áureo');
  });
});

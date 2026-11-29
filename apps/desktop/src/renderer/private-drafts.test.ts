import { describe, expect, it } from 'vitest';
import { MAX_PRIVATE_DRAFTS, PrivateDrafts } from './private-drafts.js';
import type { VaultComposer } from './useVault.js';

const empty: VaultComposer = {
  message: '', caption: '', characterId: null, characterDescription: null, instructions: null,
  provider: null, model: null, effort: null, project: null, visionModel: null, visionEffort: null, visionProvider: null,
};

describe('borradores privados de la sesión', () => {
  it('devuelve el texto, personaje, adjunto y modelo sólo al regresar al hilo de origen', () => {
    const drafts = new PrivateDrafts();
    const original = { ...empty, message: 'Borrador', caption: 'Costa', characterId: 'person', model: 'm', instructions: '' };
    expect(drafts.change(null,'other',original)).toEqual({ok:true,draft:null});
    const recovered = drafts.change('other',null,empty);
    expect(recovered.ok && recovered.draft).toMatchObject({message:'Borrador',caption:'Costa',characterId:'person',model:'m',instructions:''});
    expect(drafts.change(null,'other',empty)).toEqual({ok:true,draft:null});
  });
  it('retira los borradores al borrar su conversación y todos al cerrar o cambiar de cuenta', () => {
    const drafts = new PrivateDrafts();
    drafts.change('a','c',{...empty,message:'primero'});
    drafts.change('c',null,{...empty,message:'segundo'});
    drafts.forget('a');
    expect(drafts.change(null,'a',empty)).toEqual({ok:true,draft:null});
    drafts.clear();
    expect(drafts.change('a','c',empty)).toEqual({ok:true,draft:null});
  });
  it('al llegar al límite conserva el activo y permite regresar a uno de los guardados', () => {
    const drafts = new PrivateDrafts();
    for(let i=0;i<MAX_PRIVATE_DRAFTS;i++) expect(drafts.change(String(i),String(i+1),{...empty,message:String(i)}).ok).toBe(true);
    expect(drafts.change('last','new',{...empty,message:'conservar'})).toEqual({ok:false});
    const recovered=drafts.change('last','0',{...empty,message:'conservar'});
    expect(recovered.ok && recovered.draft?.message).toBe('0');
    const last=drafts.change('0','last',empty);
    expect(last.ok && last.draft?.message).toBe('conservar');
  });
});

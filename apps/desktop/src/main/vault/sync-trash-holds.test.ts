import { mkdtempSync, readFileSync, readdirSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { PrivateConversationStore, conversationsDirectory } from './conversation-store.js';
import { CatalogStore } from './catalog-store.js';
import { vaultFilePathFor } from './key-file.js';
import { SyncTrashHolds, type VaultTrashChange } from './sync-trash-holds.js';
import { VaultService } from './vault-service.js';

const thread = '11111111-1111-4111-8111-111111111111';
const item = '22222222-2222-4222-8222-222222222222';
const change = {kind:'conversation', conversationId:thread, sourceId:thread} as const;
const credentials = {get:()=>undefined, set:()=>{}, delete:()=>{}};
const turn = { role:'user' as const, text:'solo en la bóveda', title:'hilo', provider:null,
  model:null, inputTokens:null, outputTokens:null };
const memory = (summary:string) => ({ memory: {version:1 as const, summary, facts:[], decisions:[],plan:[],openQuestions:[],lessons:[]} });
const reply = (changes: VaultTrashChange[], nextCursor:number|null=null) => ({
  status:200,body:{status:'ok',changes,nextCursor},
});
let dir:string;
let vault:VaultService;
let holds:SyncTrashHolds;
beforeEach(async () => {
  dir=mkdtempSync(join(tmpdir(),'luxy-trash-'));
  vault=new VaultService(vaultFilePathFor(dir),credentials,{argon2Params:{t:1,m:8192,p:1}});
  await vault.create('una contraseña de prueba');
  holds=new SyncTrashHolds(join(dir,'feed'),vault);
});
afterEach(()=>rmSync(dir,{recursive:true,force:true}));

it('recupera el cursor tras reiniciar, mantiene los registros cifrados y oculta el hilo en todas sus lecturas', async () => {
  const store=new PrivateConversationStore(conversationsDirectory(dir),undefined,holds);
  await store.appendTurn(vault,thread,turn);
  const json=vi.fn().mockResolvedValueOnce(reply([{...change,sequence:1,state:'hidden'}]));
  await holds.refresh({json},async()=>{});
  expect(await store.list(vault)).toEqual([]);
  expect(store.listConversationIds()).toEqual([]);
  await expect(store.read(vault,thread)).rejects.toThrow('papelera');
  await expect(store.appendTurn(vault,thread,turn)).rejects.toThrow('papelera');
  const file=join(dir,'feed',readdirSync(join(dir,'feed'))[0]!);
  expect(readFileSync(file).includes(Buffer.from(thread))).toBe(false);
  holds=new SyncTrashHolds(join(dir,'feed'),vault);
  expect(holds.hidesConversation(thread)).toBe(true);
  const active=new PrivateConversationStore(conversationsDirectory(dir),undefined,holds);
  json.mockResolvedValueOnce(reply([{...change,sequence:2,state:'restored'}]));
  await holds.refresh({json},async()=>{});
  expect(json.mock.lastCall?.[2]).toEqual({after:1,limit:100,includeMemory:true});
  expect((await active.read(vault,thread))[0]?.text).toBe(turn.text);
});

it('mantiene las memorias recientes y solo descarta los sobres de los turnos que caducaron',async()=>{
  const store=new PrivateConversationStore(conversationsDirectory(dir),undefined,holds);
  await store.appendTurn(vault,thread,turn,memory('primera'));
  const entry={...change,kind:'memory',itemId:item,throughSequence:0,ranges:[[0,0] as [number,number]]} as const;
  const json=vi.fn().mockResolvedValueOnce(reply([{...entry,ranges:[...entry.ranges],sequence:1,state:'hidden'}]));
  await holds.refresh({json},async()=>{});
  expect(await store.latestMemory(vault,thread)).toBeNull();
  expect(store.rawRecords(thread)[0]?.sealedMemory).toBeTruthy();
  await store.appendTurn(vault,thread,turn,memory('posterior'));
  expect((await store.latestMemory(vault,thread))?.summary).toBe('posterior');
  json.mockResolvedValueOnce(reply([{...entry,ranges:[...entry.ranges],sequence:2,state:'purged'}]));
  await holds.refresh({json},async(e)=>{if(e.kind==='memory') await store.purgeSyncedMemory(vault,thread,e.ranges);});
  expect(store.rawRecords(thread)[0]?.sealedMemory).toBeNull();
  expect(store.rawRecords(thread)[1]?.sealedMemory).toBeTruthy();
  expect(await store.read(vault,thread)).toHaveLength(2);
});

it('reintenta una página interrumpida sin volver a mostrar archivos y separa cada bóveda',async()=>{
  const media={...change,kind:'media',sourceId:item,sequence:1,state:'hidden'} as const;
  const json=vi.fn().mockResolvedValue(reply([media]));
  await expect(holds.refresh({json},async()=>{throw new Error('disco ocupado');})).rejects.toThrow('ocupado');
  expect(holds.hidesMedia(thread,item)).toBe(true);
  await holds.refresh({json},async()=>{});
  expect(json.mock.lastCall?.[2]).toEqual({after:0,limit:100,includeMemory:true});
  const other=new VaultService(vaultFilePathFor(join(dir,'other')),credentials,{argon2Params:{t:1,m:8192,p:1}});
  await other.create('otra contraseña de prueba');
  expect(new SyncTrashHolds(join(dir,'feed'),other).hidesMedia(thread,item)).toBe(false);
});

it('preserva los episodios retenidos mientras se cambia el catálogo de otro hilo',async()=>{
  const another='33333333-3333-4333-8333-333333333333';
  const catalogs=new CatalogStore(join(dir,'catalog.json'), id=>holds.hidesConversation(id));
  const scene=(id:string,title:string)=>({conversationId:id,title,summary:title,tags:[],from:0,to:1,model:null,
    catalogedAt:'2026-11-29T09:00:00Z',turnsAtCatalog:2});
  await catalogs.replaceForConversation(vault,thread,[scene(thread,'oculto')]);
  await catalogs.replaceForConversation(vault,another,[scene(another,'visible')]);
  const json=vi.fn().mockResolvedValueOnce(reply([{...change,sequence:1,state:'hidden'}]));
  await holds.refresh({json},async()=>{});
  await catalogs.replaceForConversation(vault,another,[scene(another,'editado')]);
  expect((await catalogs.list(vault)).map(row=>row.title)).toEqual(['editado']);
  expect((await catalogs.physicalEpisodes(vault)).map(row=>row.title)).toEqual(['oculto','editado']);
  await catalogs.removeConversation(vault,thread);
  expect((await catalogs.physicalEpisodes(vault)).map(row=>row.title)).toEqual(['editado']);
});

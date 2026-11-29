-- solo para el fixture local que emula la API de Storage; no insertar ni borrar metadatos reales a mano
begin;
do $$ begin
  if current_setting('luxy.test_storage_fixture',true) is distinct from 'on' then
    raise exception 'se necesita el fixture de Storage local';
  end if;
end; $$;
insert into public.vault_users(id,email,auth_salt,argon2_t,argon2_m,argon2_p,auth_hash,
  wrapped_master_key,recovery_salt,recovery_argon2_t,recovery_argon2_m,recovery_argon2_p,
  recovery_auth_hash,recovery_wrapped_master_key,vault_id) values
  ('11ab33cd-4000-4aa0-99b0-121231231233','fixture@example.invalid',repeat('a',22),1,8192,1,repeat('a',43),'{}',
   repeat('b',22),1,8192,1,repeat('b',43),'{}',repeat('c',43));
update luxy_trash_private.owner set user_id='11ab33cd-4000-4aa0-99b0-121231231233';
set local role service_role;
do $$
declare
  owner_id uuid:='11ab33cd-4000-4aa0-99b0-121231231233';
  other_id uuid:=gen_random_uuid();
  item uuid:=gen_random_uuid();
  abandoned uuid:=gen_random_uuid();
  text_item uuid:=gen_random_uuid();
  label jsonb:=jsonb_build_object('version',1,'purpose','app.trash.label','nonce',repeat('n',16),'ciphertext',repeat('a',44));
  manifest jsonb:=label||'{"purpose":"app.trash.manifest"}';
  chunks jsonb:=jsonb_build_array(jsonb_build_object('size',4194336,'sha256',repeat('0',64)),
                                  jsonb_build_object('size',29,'sha256',repeat('1',64)));
  proof text:=repeat('a',64);
  h text:=encode(sha256(convert_to(proof,'UTF8')),'hex');
  binding text:=repeat('b',64);
  first_key text; last_key text; old_key text;
  ready jsonb; page jsonb; garbage jsonb;
begin
  assert public.luxy_trash_owner_access(owner_id)->>'status'='ok';
  assert public.luxy_trash_owner_access(other_id)->>'status'='forbidden';
  assert public.luxy_trash_begin(other_id,item,label,manifest,chunks,h,binding)->>'status'='forbidden';
  assert public.luxy_trash_begin(owner_id,item,label,manifest,jsonb_set(chunks,'{0,size}','4194337'),h,binding)->>'status'='conflict';
  assert public.luxy_trash_begin(owner_id,item,label,manifest,jsonb_set(chunks,'{0,sha256}','"wrong"'),h,binding)->>'status'='conflict';
  assert public.luxy_trash_begin(owner_id,item,label,manifest,jsonb_set(chunks,'{0,type}','"plaintext"'),h,binding)->>'status'='conflict';
  assert public.luxy_trash_begin(owner_id,item,label,manifest,chunks,h,binding)->>'status'='staging';
  assert public.luxy_trash_begin(owner_id,item,label,manifest,chunks,h)->>'status'='conflict';
  assert public.luxy_trash_has_source(owner_id,item,binding)->>'status'='conflict';
  assert public.luxy_trash_commit(owner_id,item)->>'status'='incomplete';
  assert jsonb_array_length(public.luxy_trash_list(owner_id)->'items')=0;
  assert public.luxy_trash_chunk(owner_id,item,-1,true)->>'status'='missing';
  assert public.luxy_trash_chunk(owner_id,item,2,true)->>'status'='missing';
  assert public.luxy_trash_chunk(owner_id,item,1,false)->>'status'='conflict';
  assert public.luxy_trash_chunk(other_id,item,0,true)->>'status'='forbidden';
  first_key:=public.luxy_trash_chunk(owner_id,item,0,true)->>'key';
  last_key:=public.luxy_trash_chunk(owner_id,item,1,true)->>'key';
  assert first_key=owner_id::text||'/'||item::text||'/0-'||repeat('0',64);
  -- esta tabla únicamente simula metadatos que la API de objetos ya ha confirmado
  insert into storage.objects(bucket_id,name,metadata) values('luxy-private-trash',first_key,'{"size":4194336}');
  insert into storage.objects(bucket_id,name,metadata) values('luxy-private-trash',last_key,'{"size":1}');
  assert public.luxy_trash_commit(owner_id,item)->>'status'='incomplete';
  update storage.objects set metadata='{"size":29}' where bucket_id='luxy-private-trash' and name=last_key;
  ready:=public.luxy_trash_commit(owner_id,item);
  assert ready->>'status'='ready';
  assert (ready->>'expiresAt')::timestamptz-(ready->>'deletedAt')::timestamptz=interval '168 hours';
  assert public.luxy_trash_begin(owner_id,item,label,manifest,chunks,h,binding)=ready;
  assert public.luxy_trash_commit(owner_id,item)=ready;
  assert public.luxy_trash_has_source(other_id,item,binding)->>'status'='forbidden';
  assert public.luxy_trash_has_source(owner_id,item,null)->>'status'='conflict';
  assert public.luxy_trash_has_source(owner_id,item,repeat('c',64))->>'status'='conflict';
  assert public.luxy_trash_has_source(owner_id,item,binding)->>'status'='ok';
  assert public.luxy_trash_chunk(owner_id,item,1,false)->>'key'=last_key;
  assert public.luxy_trash_chunk(owner_id,item,1,true)->>'status'='conflict';
  assert public.luxy_trash_read(owner_id,item)->'chunks'=chunks;
  assert not (public.luxy_trash_read(owner_id,item) ?| array['restoreHash','sourceBinding','restoreProof']);
  assert public.luxy_trash_read(other_id,item)->>'status'='forbidden';
  assert public.luxy_trash_restored(owner_id,item,repeat('b',64))->>'status'='forbidden';
  assert public.luxy_trash_restored(other_id,item,proof)->>'status'='forbidden';
  assert public.luxy_trash_begin(owner_id,text_item,label,manifest,'[]',h)->>'status'='staging';
  assert public.luxy_trash_commit(owner_id,text_item)->>'status'='ready';
  page:=public.luxy_trash_list(owner_id,null,1);
  assert jsonb_array_length(page->'items')=1 and page->>'nextCursor' is not null;
  assert jsonb_array_length(public.luxy_trash_list(owner_id,(page->>'nextCursor')::uuid,1)->'items')=1;
  assert not (page->'items'->0 ?| array['chunks','manifest','restoreHash','sourceBinding']);
  assert public.luxy_trash_restored(owner_id,item,proof)->>'status'='restored';
  assert public.luxy_trash_restored(owner_id,item,proof)->>'status'='restored';
  assert public.luxy_trash_begin(owner_id,item,label,manifest,chunks,h,binding)->>'status'='conflict';
  assert public.luxy_trash_chunk(owner_id,item,0,false)->>'status'='missing';
  assert public.luxy_trash_has_source(owner_id,item,binding)->>'status'='missing';
  garbage:=public.luxy_trash_garbage(40);
  assert garbage @> jsonb_build_array(jsonb_build_object('key',first_key),jsonb_build_object('key',last_key));
  assert public.luxy_trash_begin(owner_id,abandoned,label,manifest,chunks,h)->>'status'='staging';
  old_key:=public.luxy_trash_chunk(owner_id,abandoned,0,true)->>'key';
  insert into storage.objects(bucket_id,name,metadata) values('luxy-private-trash',old_key,'{"size":4194336}');
  update luxy_trash_private.items set expires_at=clock_timestamp()-interval '1 second';
  assert public.luxy_trash_chunk(owner_id,abandoned,0,true)->>'status'='expired';
  assert public.luxy_trash_commit(owner_id,abandoned)->>'status'='expired';
  assert public.luxy_trash_read(owner_id,text_item)->>'status'='expired';
  assert public.luxy_trash_restored(owner_id,text_item,proof)->>'status'='expired';
  assert public.luxy_trash_list(owner_id)->'items'='[]'::jsonb;
  assert public.luxy_trash_garbage(40) @> jsonb_build_array(jsonb_build_object('key',old_key));
  assert public.luxy_trash_reap()=1;
  delete from storage.objects where bucket_id='luxy-private-trash' and name in(first_key,last_key,old_key);
  assert public.luxy_trash_reap()=2;
  assert public.luxy_trash_begin(owner_id,abandoned,label,manifest,chunks,h)->>'status'='expired';
  insert into storage.objects(bucket_id,name,metadata,created_at)
    values('luxy-private-trash',old_key,'{"size":4194336}',clock_timestamp()-interval '1 hour');
  assert public.luxy_trash_garbage(40) @> jsonb_build_array(jsonb_build_object('key',old_key));
  assert not has_function_privilege('anon','public.luxy_trash_garbage(integer)','execute');
  assert not has_function_privilege('authenticated','public.luxy_trash_chunk(uuid,uuid,integer,boolean)','execute');
end;
$$;
rollback;

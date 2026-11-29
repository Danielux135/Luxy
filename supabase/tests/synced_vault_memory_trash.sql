begin;
insert into public.vault_users(id,email,auth_salt,argon2_t,argon2_m,argon2_p,auth_hash,
  wrapped_master_key,recovery_salt,recovery_argon2_t,recovery_argon2_m,recovery_argon2_p,
  recovery_auth_hash,recovery_wrapped_master_key,vault_id) values
  ('11ab33cd-4000-4aa0-99b0-121231231233','fixture@example.invalid',repeat('a',22),1,8192,1,repeat('a',43),'{}',
   repeat('b',22),1,8192,1,repeat('b',43),'{}',repeat('c',43));
update luxy_trash_private.owner set user_id='11ab33cd-4000-4aa0-99b0-121231231233';
set local role service_role;
do $$
declare
  own uuid:='11ab33cd-4000-4aa0-99b0-121231231233'; thread uuid:=gen_random_uuid();
  first_id uuid:=gen_random_uuid(); second_id uuid:=gen_random_uuid(); third_id uuid:=gen_random_uuid();
  proof text:=repeat('d',64); h text:=encode(sha256(convert_to(proof,'UTF8')),'hex');
  binding text:=encode(sha256(convert_to('vault:memory:'||thread::text,'UTF8')),'hex');
  label jsonb:=jsonb_build_object('version',1,'purpose','app.trash.label','nonce',repeat('n',16),'ciphertext',repeat('a',44));
  manifest jsonb:=label||'{"purpose":"app.trash.manifest"}'; id uuid; page jsonb;
begin
  insert into public.vault_conversations(conversation_id,owner_user_id) values(thread,own);
  insert into public.vault_records(record_id,owner_user_id,conversation_id,sequence,content,sealed_memory)
    values(gen_random_uuid(),own,thread,1,'{"turn":1}','{"ciphertext":"a"}');
  foreach id in array array[first_id,second_id,third_id] loop
    perform public.luxy_trash_begin(own,id,label,manifest,'[]',h,binding); perform public.luxy_trash_commit(own,id);
  end loop;
  assert public.luxy_trash_hide_vault_source(own,first_id,'memory',thread,thread,2)->>'status'='hidden';
  assert public.luxy_trash_hide_vault_source(own,first_id,'memory',thread,thread,2)->>'status'='hidden';
  insert into public.vault_records(record_id,owner_user_id,conversation_id,sequence,content,sealed_memory)
    values(gen_random_uuid(),own,thread,2,'{"turn":2}','{"ciphertext":"late"}'),
      (gen_random_uuid(),own,thread,5,'{"turn":5}','{"ciphertext":"new"}');
  assert (select count(*) from public.vault_records where conversation_id=thread)=3;
  assert (select count(*) from public.vault_records where conversation_id=thread and sealed_memory is not null)=1;
  assert (select count(*) from luxy_trash_private.memory_rows where item_id=first_id)=2;
  assert public.luxy_trash_hide_vault_source(own,second_id,'memory',thread,thread,3)->>'status'='hidden';
  assert public.luxy_trash_restored(own,first_id,repeat('b',64))->>'status'='forbidden';
  assert public.luxy_trash_restored(own,first_id,proof)->>'status'='restored';
  assert (select sealed_memory->>'ciphertext' from public.vault_records where conversation_id=thread and sequence=2)='late';
  assert (select sealed_memory is null from public.vault_records where conversation_id=thread and sequence=5);
  assert public.luxy_trash_hide_vault_source(own,third_id,'memory',thread,thread,7)->>'status'='hidden';
  assert public.luxy_trash_vault_feed(own)->'changes'='[]'::jsonb;
  assert public.luxy_trash_vault_feed(own,0,100,false)->'changes'='[]'::jsonb;
  page:=public.luxy_trash_vault_feed(own,0,100,true);
  assert page->'changes'->-1->'ranges'='[[0,2],[6,7]]'::jsonb;
  assert page->'changes'->-1->>'itemId'=third_id::text;
  assert public.luxy_trash_restored(own,second_id,proof)->>'status'='restored';
  assert (select sealed_memory->>'ciphertext' from public.vault_records where conversation_id=thread and sequence=5)='new';
  update luxy_trash_private.items set deleted_at=now()-interval '8 days',expires_at=now()-interval '1 day' where item_id=third_id;
  update luxy_trash_private.memory_sources set expires_at=now()-interval '1 day' where item_id=third_id;
  assert public.luxy_trash_restored(own,third_id,proof)->>'status'='expired';
  assert public.luxy_trash_vault_reap()=1;
  assert not exists(select from luxy_trash_private.memory_rows);
  insert into public.vault_records(record_id,owner_user_id,conversation_id,sequence,content,sealed_memory)
    values(gen_random_uuid(),own,thread,6,'{}','{"ciphertext":"too late"}');
  assert (select sealed_memory is null from public.vault_records where conversation_id=thread and sequence=6);
  assert not exists(select from luxy_trash_private.memory_rows);
  assert (select count(*) from public.vault_records where conversation_id=thread)=4;
  assert not has_function_privilege('authenticated','public.luxy_trash_hide_vault_source(uuid,uuid,text,uuid,uuid,int)','EXECUTE');
  assert not has_function_privilege('anon','public.luxy_trash_restored(uuid,uuid,text)','EXECUTE');
end;
$$;
rollback;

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
insert into storage.buckets(id,name,public) values('vault-media','vault-media',false);
set local role service_role;
do $$
declare
  own uuid:='11ab33cd-4000-4aa0-99b0-121231231233';
  thread uuid:=gen_random_uuid(); second_thread uuid:=gen_random_uuid(); photo uuid:=gen_random_uuid();
  item uuid:=gen_random_uuid(); album uuid:=gen_random_uuid(); expired_item uuid:=gen_random_uuid();
  file_key text:=repeat('a',32); shared_thumb text:=repeat('b',32); stranger uuid:=gen_random_uuid();
  proof text:=repeat('d',64); h text:=encode(sha256(convert_to(proof,'UTF8')),'hex');
  label jsonb:=jsonb_build_object('version',1,'purpose','app.trash.label','nonce',repeat('n',16),'ciphertext',repeat('a',44));
  manifest jsonb:=label||'{"purpose":"app.trash.manifest"}'; report jsonb; photo_before jsonb; thread_before jsonb;
  bind_media text:=encode(sha256(convert_to('vault:media:'||photo::text,'UTF8')),'hex');
  bind_thread text:=encode(sha256(convert_to('vault:conversation:'||thread::text,'UTF8')),'hex');
begin
  assert not has_function_privilege('anon','public.luxy_trash_hide_vault_source(uuid,uuid,text,uuid,uuid)','EXECUTE');
  insert into public.vault_conversations(conversation_id,owner_user_id) values(thread,own),(second_thread,own);
  insert into public.vault_records(record_id,owner_user_id,conversation_id,sequence,content)
    values(gen_random_uuid(),own,thread,0,'{"ciphertext":"fixture"}');
  insert into public.vault_media(media_id,owner_user_id,conversation_id,object_key,thumbnail_object_key,byte_size,content)
    values(photo,own,thread,file_key,shared_thumb,100,'{"ciphertext":"fixture"}'),
      (gen_random_uuid(),own,second_thread,repeat('c',32),shared_thumb,101,'{"ciphertext":"other"}');
  insert into storage.objects(bucket_id,name) values('vault-media',own::text||'/'||file_key),('vault-media',own::text||'/'||shared_thumb);
  select to_jsonb(m) into photo_before from public.vault_media m where media_id=photo;
  select to_jsonb(c) into thread_before from public.vault_conversations c where conversation_id=thread;
  perform public.luxy_trash_begin(own,item,label,manifest,'[]',h,bind_media);
  assert public.luxy_trash_commit(own,item)->>'status'='ready';
  assert public.luxy_trash_hide_vault_source(stranger,item,'media',photo,thread)->>'status'='forbidden';
  assert public.luxy_trash_hide_vault_source(own,item,'conversation',thread,thread)->>'status'='conflict';
  assert public.luxy_trash_hide_vault_source(own,item,'media',photo,thread)->>'status'='hidden';
  assert public.luxy_trash_hide_vault_source(own,item,'media',photo,thread)->>'status'='hidden';
  assert not exists(select from public.vault_media where media_id=photo);
  assert public.luxy_trash_vault_object_access(own,file_key)->>'status'='hidden';
  assert public.luxy_trash_vault_object_access(own,shared_thumb)->>'status'='ok';
  assert public.luxy_trash_vault_object_access(stranger,file_key)->>'status'='ok';
  begin
    insert into public.vault_media(media_id,owner_user_id,conversation_id,object_key,byte_size,content)
      values(gen_random_uuid(),own,second_thread,file_key,10,'{}');
    raise exception 'Se ha permitido reasignar un objeto oculto';
  exception when check_violation then null; end;
  perform public.luxy_trash_begin(own,album,label,manifest,'[]',h,bind_thread);
  perform public.luxy_trash_commit(own,album);
  assert public.luxy_trash_hide_vault_source(own,album,'conversation',thread,thread)->>'status'='hidden';
  assert not exists(select from public.vault_records where conversation_id=thread);
  begin
    insert into public.vault_conversations(conversation_id,owner_user_id) values(thread,own);
    raise exception 'Un equipo atrasado pudo reabrir el hilo';
  exception when check_violation then null; end;
  assert public.luxy_trash_restored(own,item,proof)->>'status'='conflict';
  assert public.luxy_trash_restored(own,album,repeat('f',64))->>'status'='forbidden';
  assert public.luxy_trash_vault_feed(stranger)->'changes'='[]'::jsonb;
  report:=public.luxy_trash_vault_feed(own,0,1);
  assert jsonb_array_length(report->'changes')=1 and (report->>'nextCursor')::bigint>0;
  assert (public.luxy_trash_vault_feed(own,(report->>'nextCursor')::bigint)->'changes'->0->>'sourceId')=thread::text;
  assert public.luxy_trash_restored(own,album,proof)->>'status'='restored';
  assert (select to_jsonb(c)=thread_before from public.vault_conversations c where conversation_id=thread);
  assert (select count(*) from public.vault_records where conversation_id=thread)=1;
  assert public.luxy_trash_restored(own,item,proof)->>'status'='restored';
  assert public.luxy_trash_restored(own,item,proof)->>'status'='restored';
  assert (select to_jsonb(m)=photo_before from public.vault_media m where media_id=photo);
  assert not exists(select from luxy_trash_private.vault_rows);
  perform public.luxy_trash_begin(own,expired_item,label,manifest,'[]',h,bind_thread);
  perform public.luxy_trash_commit(own,expired_item);
  assert public.luxy_trash_hide_vault_source(own,expired_item,'conversation',thread,thread)->>'status'='hidden';
  update luxy_trash_private.items set deleted_at=now()-interval '8 days',expires_at=now()-interval '1 day' where item_id=expired_item;
  update luxy_trash_private.vault_sources set expires_at=now()-interval '1 day' where item_id=expired_item;
  assert public.luxy_trash_restored(own,expired_item,proof)->>'status'='expired';
  assert public.luxy_trash_vault_garbage()=jsonb_build_array(jsonb_build_object('ownerId',own,'objectKey',file_key));
  assert public.luxy_trash_vault_reap()=1;
  assert not exists(select from luxy_trash_private.vault_rows);
  assert public.luxy_trash_vault_garbage()=jsonb_build_array(jsonb_build_object('ownerId',own,'objectKey',file_key));
  assert public.luxy_trash_vault_object_access(own,file_key)->>'status'='hidden';
  assert exists(select from public.vault_media where conversation_id=second_thread);
  assert exists(select from luxy_trash_private.vault_sources where state='purged' and source_id=thread);
end;
$$;
rollback;

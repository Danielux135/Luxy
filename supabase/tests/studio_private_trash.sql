-- datos sintéticos; todo se revierte al terminar
begin;
do $$
declare owner_id uuid := '1af8e481-c6b4-4f6d-9026-6147495e4150';
begin
  insert into public.vault_users(id,email,auth_salt,argon2_t,argon2_m,argon2_p,auth_hash,
    wrapped_master_key,recovery_salt,recovery_argon2_t,recovery_argon2_m,recovery_argon2_p,
    recovery_auth_hash,recovery_wrapped_master_key,vault_id) values
    (owner_id,'test@example.invalid',repeat('a',22),1,8192,1,repeat('a',43),'{}',
     repeat('b',22),1,8192,1,repeat('b',43),'{}',repeat('c',43)),
    ('f299832d-b35c-4b3f-aa1d-f04a0eb5473d','other@example.invalid',repeat('d',22),1,8192,1,
     repeat('d',43),'{}',repeat('e',22),1,8192,1,repeat('e',43),'{}',repeat('f',43));
  assert public.luxy_studio_trash_list(owner_id)->>'status'='unconfigured';
  update luxy_trash_private.owner set user_id=owner_id where singleton;
  assert not has_table_privilege('service_role','luxy_trash_private.owner','UPDATE');
  assert not has_function_privilege('service_role','public.luxy_delete_studio_conversation(uuid,uuid,text)','EXECUTE');
  assert not has_function_privilege('authenticated','public.luxy_studio_trash_read(uuid,uuid)','EXECUTE');
  assert not has_function_privilege('anon','public.luxy_studio_trash_list(uuid,uuid,integer)','EXECUTE');
end;
$$;
set local role service_role;
do $$
declare
  owner_id uuid := '1af8e481-c6b4-4f6d-9026-6147495e4150';
  other_user uuid := 'f299832d-b35c-4b3f-aa1d-f04a0eb5473d';
  machine_id uuid := gen_random_uuid();
  conversation uuid := gen_random_uuid();
  bin uuid := gen_random_uuid();
  next_bin uuid := gen_random_uuid();
  other_thread uuid := gen_random_uuid();
  sample_job uuid;
  other_job uuid;
  prepared jsonb;
  receipt jsonb;
  page jsonb;
  event_id bigint;
  meta jsonb := jsonb_build_object('studioMode','conversation','conversationId',conversation,
    'requestedByMachineId',machine_id,'conversationArchivedAt','2026-11-01T10:00:00Z');
  envelope jsonb := jsonb_build_object('version',1,'purpose','studio.trash.snapshot',
    'nonce',repeat('x',16),'ciphertext',repeat('A',80));
  label jsonb := envelope || '{"purpose":"studio.trash.label"}';
  before_move text;
begin
  assert public.luxy_studio_trash_list(other_user)->>'status'='forbidden';
  insert into public.jobs(short_id,created_via,provider,project_alias,prompt,status,metadata)
    select gen_random_uuid()::text,'studio','codex','prueba','contenido sensible','completed',meta
    from generate_series(1,105);
  insert into public.jobs(short_id,created_via,provider,project_alias,prompt,status,metadata)
    values(gen_random_uuid()::text,'studio','codex','prueba','pendiente','running',meta) returning id into sample_job;
  insert into public.jobs(short_id,created_via,provider,project_alias,prompt,status,metadata)
    values(gen_random_uuid()::text,'studio','codex','prueba','otro hilo','completed',
    meta || jsonb_build_object('conversationId',other_thread)) returning id into other_job;
  insert into public.job_events(job_id,sequence,type,message) values(sample_job,1,'log','contenido de evento') returning id into event_id;
  insert into public.approvals(job_id,action,status) values(sample_job,'commit','expired');
  insert into public.provider_usage(provider,model,job_id,input_tokens) values('codex','ejemplo',sample_job,77);
  assert public.luxy_studio_trash_prepare(owner_id,machine_id,conversation,null)->>'status'='busy';
  update public.jobs set status='failed' where id=sample_job;
  assert public.luxy_studio_trash_prepare(other_user,machine_id,conversation,null)->>'status'='forbidden';
  assert public.luxy_studio_trash_prepare(owner_id,other_user,conversation,null)->>'status'='forbidden';
  assert public.luxy_studio_trash_prepare(owner_id,machine_id,conversation,'otro')->>'status'='outside_project';
  prepared := public.luxy_studio_trash_prepare(owner_id,machine_id,conversation,'prueba');
  assert prepared->>'status'='ready';
  assert jsonb_array_length((prepared->>'snapshot')::jsonb->'jobs')=106;
  update public.job_events set message='cambió el evento' where id=event_id;
  assert public.luxy_studio_trash_move(owner_id,machine_id,conversation,'prueba',bin,prepared->>'digest',envelope,label)->>'status'='changed';
  prepared := public.luxy_studio_trash_prepare(owner_id,machine_id,conversation,'prueba');
  before_move := prepared->>'snapshot';
  assert public.luxy_studio_trash_move(owner_id,machine_id,conversation,'prueba',bin,prepared->>'digest',envelope,label)->>'status'='conflict';
  envelope := jsonb_set(envelope,'{ciphertext}',to_jsonb(repeat('A',ceil((octet_length(before_move)+16)*4.0/3)::integer)));
  assert public.luxy_studio_trash_move(owner_id,machine_id,conversation,'prueba',bin,prepared->>'digest',envelope||'{"bad":"texto"}',label)->>'status'='conflict';
  receipt := public.luxy_studio_trash_move(owner_id,machine_id,conversation,'prueba',bin,prepared->>'digest',envelope,label);
  assert receipt->>'status'='moved';
  assert (receipt->>'expiresAt')::timestamptz - (receipt->>'deletedAt')::timestamptz=interval '168 hours';
  assert public.luxy_studio_trash_prepare(owner_id,machine_id,conversation,'prueba')=receipt;
  assert public.luxy_studio_trash_move(owner_id,machine_id,conversation,'prueba',bin,prepared->>'digest',envelope,label)=receipt;
  assert public.luxy_studio_trash_move(owner_id,machine_id,conversation,'prueba',next_bin,prepared->>'digest',envelope,label)->>'status'='conflict';
  assert not exists(select from public.jobs where metadata->>'conversationId'=conversation::text);
  assert exists(select from public.jobs where id=other_job);
  assert not exists(select from public.job_events where job_id=sample_job);
  assert not exists(select from public.approvals where job_id=sample_job);
  assert exists(select from public.provider_usage where job_id is null and input_tokens=77);
  assert public.luxy_studio_trash_read(other_user,bin)->>'status'='forbidden';
  assert public.luxy_studio_trash_read(owner_id,bin)->'envelope'=envelope;
  assert not (public.luxy_studio_trash_read(owner_id,bin) ? 'digest');
  assert public.luxy_studio_trash_list(owner_id)->'items'->0->'label'=label;
  begin
    insert into public.jobs(short_id,created_via,provider,project_alias,prompt,metadata)
      values(gen_random_uuid()::text,'studio','codex','prueba','tardío',meta);
    raise exception 'el hilo ha resucitado en la papelera';
  exception when sqlstate 'PT410' then null;
  end;
  assert public.luxy_studio_trash_restore(other_user,bin,before_move)->>'status'='forbidden';
  assert public.luxy_studio_trash_restore(owner_id,bin,before_move || ' ')->>'status'='changed';
  update public.provider_usage set input_tokens=99 where job_id is null and input_tokens=77;
  assert public.luxy_studio_trash_restore(owner_id,bin,before_move)->>'status'='conflict';
  assert not exists(select from public.jobs where id=sample_job);
  update public.provider_usage set input_tokens=77 where job_id is null and input_tokens=99;
  assert public.luxy_studio_trash_restore(owner_id,bin,before_move)->>'status'='restored';
  assert public.luxy_studio_trash_restore(owner_id,bin,before_move)->>'status'='restored';
  assert public.luxy_studio_trash_prepare(owner_id,machine_id,conversation,'prueba')->>'snapshot'=before_move;
  assert public.luxy_studio_trash_read(owner_id,bin)->>'status'='missing';
  assert jsonb_array_length(public.luxy_studio_trash_list(owner_id)->'items')=0;
  receipt := public.luxy_studio_trash_move(owner_id,machine_id,conversation,'prueba',next_bin,prepared->>'digest',envelope,label);
  assert receipt->>'status'='moved';
  prepared := public.luxy_studio_trash_prepare(owner_id,machine_id,other_thread,null);
  envelope := jsonb_set(envelope,'{ciphertext}',to_jsonb(repeat('A',ceil((octet_length(prepared->>'snapshot')+16)*4.0/3)::integer)));
  assert public.luxy_studio_trash_move(owner_id,machine_id,other_thread,null,gen_random_uuid(),prepared->>'digest',envelope,label)->>'status'='moved';
  page := public.luxy_studio_trash_list(owner_id,null,1);
  assert jsonb_array_length(page->'items')=1 and page->>'nextCursor' is not null;
  assert jsonb_array_length(public.luxy_studio_trash_list(owner_id,(page->>'nextCursor')::uuid,1)->'items')=1;
  update luxy_trash_private.entries set expires_at=clock_timestamp()-interval '1 second' where trash_id=next_bin;
  assert public.luxy_studio_trash_read(owner_id,next_bin)->>'status'='expired';
  assert public.luxy_studio_trash_restore(owner_id,next_bin,before_move)->>'status'='expired';
  assert public.luxy_studio_trash_purge()=1;
  assert public.luxy_studio_trash_restore(owner_id,next_bin,before_move)->>'status'='missing';
  assert not exists(select from public.jobs where id=sample_job);
end;
$$;
rollback;

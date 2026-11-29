-- ejecutar sobre una base de pruebas con las migraciones de Studio aplicadas
begin;
set local role service_role;
do $$
declare
  owner_id uuid := gen_random_uuid();
  foreign_owner uuid := gen_random_uuid();
  thread_id uuid := gen_random_uuid();
  other_id uuid := gen_random_uuid();
  sample_job uuid;
  kept_job uuid;
  meta jsonb := jsonb_build_object('studioMode', 'conversation', 'conversationId', thread_id,
                                   'requestedByMachineId', owner_id);
begin
  insert into public.jobs (short_id, created_via, provider, project_alias, prompt, status, metadata)
    select gen_random_uuid()::text, 'studio', 'codex', 'prueba', 'turno', 'completed', meta
      from generate_series(1, 105);
  insert into public.jobs (short_id, created_via, provider, project_alias, prompt, status, metadata)
    values (gen_random_uuid()::text, 'studio', 'codex', 'prueba', 'pendiente', 'running', meta)
    returning id into sample_job;
  insert into public.job_events(job_id, sequence, type, message)
    values (sample_job, 1, 'log', 'respuesta');
  insert into public.jobs (short_id, created_via, provider, project_alias, prompt, status, metadata)
    values (gen_random_uuid()::text, 'studio', 'codex', 'prueba', 'trabajo', 'completed', meta - 'studioMode')
    returning id into kept_job;

  assert public.luxy_delete_studio_conversation(owner_id, other_id, null) = 'missing';
  assert public.luxy_delete_studio_conversation(owner_id, thread_id, null) = 'busy';
  update public.jobs set status = 'completed', project_alias = 'otro' where id = sample_job;
  assert public.luxy_delete_studio_conversation(owner_id, thread_id, 'prueba') = 'outside_project';
  update public.jobs set metadata = meta || jsonb_build_object('requestedByMachineId', foreign_owner)
    where id = sample_job;
  assert public.luxy_delete_studio_conversation(owner_id, thread_id, null) = 'forbidden';
  assert (select count(*) from public.jobs where metadata->>'conversationId' = thread_id::text) = 107;
  update public.jobs set metadata = meta, project_alias = 'prueba' where id = sample_job;
  assert public.luxy_delete_studio_conversation(owner_id, thread_id, 'prueba') = 'deleted';
  assert public.luxy_delete_studio_conversation(owner_id, thread_id, 'prueba') = 'deleted';
  assert public.luxy_delete_studio_conversation(foreign_owner, thread_id, null) = 'forbidden';
  assert (select count(*) from public.jobs where metadata->>'conversationId' = thread_id::text) = 1;
  assert exists (select from public.jobs where id = kept_job);
  assert not exists (select from public.job_events where job_id = sample_job);
  begin
    insert into public.jobs (short_id, created_via, provider, project_alias, prompt, metadata)
      values (gen_random_uuid()::text, 'studio', 'codex', 'prueba', 'tardío', meta);
    raise exception 'un envío tardío ha resucitado el hilo';
  exception when sqlstate 'PT410' then null;
  end;
end;
$$;
rollback;

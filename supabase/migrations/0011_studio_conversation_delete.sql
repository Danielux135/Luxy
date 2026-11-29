begin;
set local lock_timeout = '5s';

-- solo se conservan identificadores para reconocer el reintento o el envío de una ventana antigua
create table if not exists public.studio_deleted_conversations (
  conversation_id text primary key,
  requested_by_machine_id uuid not null
);
alter table public.studio_deleted_conversations enable row level security;
revoke all on table public.studio_deleted_conversations from public, anon, authenticated, service_role;
grant select, insert on table public.studio_deleted_conversations to service_role;

create index if not exists jobs_studio_conversation_idx
  on public.jobs (lower(metadata->>'conversationId'))
  where created_via = 'studio' and metadata->>'studioMode' = 'conversation';

create or replace function public.luxy_guard_studio_conversation_insert()
returns trigger language plpgsql security invoker set search_path = '' as $$
declare
  conversation_key text := lower(new.metadata->>'conversationId');
begin
  perform pg_advisory_xact_lock(hashtextextended(conversation_key, 0));
  if exists (select from public.studio_deleted_conversations
             where conversation_id = conversation_key) then
    raise exception 'Esta conversación se ha eliminado. Abre una conversación nueva.'
      using errcode = 'PT410';
  end if;
  return new;
end;
$$;

revoke all on function public.luxy_guard_studio_conversation_insert() from public, anon, authenticated;
grant execute on function public.luxy_guard_studio_conversation_insert() to service_role;
drop trigger if exists guard_studio_conversation_insert on public.jobs;
create trigger guard_studio_conversation_insert before insert on public.jobs
  for each row when (new.created_via = 'studio' and new.metadata->>'studioMode' = 'conversation')
  execute function public.luxy_guard_studio_conversation_insert();

create or replace function public.luxy_delete_studio_conversation(
  p_machine_id uuid, p_conversation_id uuid, p_project_alias text
) returns text language plpgsql security invoker set search_path = '' as $$
declare
  previous_owner uuid;
  has_foreign boolean;
  has_other_project boolean;
  has_pending boolean;
  matching_count bigint;
begin
  perform pg_advisory_xact_lock(hashtextextended(p_conversation_id::text, 0));
  select requested_by_machine_id into previous_owner from public.studio_deleted_conversations
    where conversation_id = p_conversation_id::text;
  if found then
    if previous_owner = p_machine_id then return 'deleted'; end if;
    return 'forbidden';
  end if;

  -- se comprueba todo el hilo antes de retirar un solo turno, también los que no están en pantalla
  select count(*),
         bool_or(metadata->>'requestedByMachineId' is distinct from p_machine_id::text),
         bool_or(p_project_alias is not null and project_alias is distinct from p_project_alias),
         bool_or(status not in ('completed', 'failed', 'interrupted', 'cancelled'))
    into matching_count, has_foreign, has_other_project, has_pending
    from (select j.metadata, j.project_alias, j.status from public.jobs j
           where j.created_via = 'studio' and j.metadata->>'studioMode' = 'conversation'
             and lower(j.metadata->>'conversationId') = p_conversation_id::text
           for update) locked_jobs;
  if matching_count = 0 then return 'missing'; end if;
  if has_foreign then return 'forbidden'; end if;
  if has_other_project then return 'outside_project'; end if;
  if has_pending then return 'busy'; end if;

  insert into public.studio_deleted_conversations (conversation_id, requested_by_machine_id)
    values (p_conversation_id::text, p_machine_id);
  delete from public.jobs where created_via = 'studio' and metadata->>'studioMode' = 'conversation'
    and lower(metadata->>'conversationId') = p_conversation_id::text
    and metadata->>'requestedByMachineId' = p_machine_id::text;
  return 'deleted';
end;
$$;

revoke all on function public.luxy_delete_studio_conversation(uuid, uuid, text) from public, anon, authenticated;
grant execute on function public.luxy_delete_studio_conversation(uuid, uuid, text) to service_role;

commit;

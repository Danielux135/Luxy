begin;
set local lock_timeout = '5s';

create schema if not exists luxy_trash_private;
revoke all on schema luxy_trash_private from public, anon, authenticated, service_role;
grant usage on schema luxy_trash_private to service_role;

-- solo el administrador de la base puede vincular una cuenta; crear otra nunca cambia el vínculo
create table luxy_trash_private.owner (
  singleton boolean primary key default true check (singleton),
  user_id uuid references public.vault_users(id) on delete set null
);
insert into luxy_trash_private.owner (user_id) values (null);
alter table luxy_trash_private.owner enable row level security;
revoke all on table luxy_trash_private.owner from public, anon, authenticated, service_role;
grant select on table luxy_trash_private.owner to service_role;

create table luxy_trash_private.entries (
  trash_id uuid primary key,
  conversation_id uuid not null,
  owner_id uuid not null,
  machine_id uuid not null,
  scope_digest bytea,
  digest bytea not null,
  envelope jsonb,
  label jsonb,
  deleted_at timestamptz not null,
  expires_at timestamptz not null,
  restored_at timestamptz,
  check ((restored_at is null and envelope is not null and label is not null)
      or (restored_at is not null and envelope is null and label is null))
);
create unique index studio_trash_open_thread_idx on luxy_trash_private.entries(conversation_id)
  where restored_at is null;
create index studio_trash_expiry_idx on luxy_trash_private.entries(expires_at);
alter table luxy_trash_private.entries enable row level security;
revoke all on table luxy_trash_private.entries from public, anon, authenticated, service_role;
grant select, insert, update, delete on table luxy_trash_private.entries to service_role;
-- la restauración retira la marca de bloqueo en la misma transacción que reconstruye los turnos
grant delete on public.studio_deleted_conversations to service_role;

create function luxy_trash_private.owner_status(p_owner_id uuid)
returns text language sql stable security invoker set search_path = '' as $$
  select case
    when not exists(select from luxy_trash_private.owner where user_id is not null)
      then 'unconfigured'
    when exists(select from luxy_trash_private.owner o join public.vault_users u on u.id=o.user_id
                where not u.disabled and o.user_id=p_owner_id) then 'ok'
    else 'forbidden' end
$$;

create function luxy_trash_private.receipt(entry luxy_trash_private.entries)
returns jsonb language sql stable security invoker set search_path = '' set timezone = 'UTC' as $$
  select jsonb_build_object('trashId',entry.trash_id,'conversationId',entry.conversation_id,
                            'deletedAt',entry.deleted_at,'expiresAt',entry.expires_at)
$$;

create function luxy_trash_private.valid_seal(seal jsonb,expected text,max_chars integer)
returns boolean language sql immutable security invoker set search_path = '' as $$
  select case when jsonb_typeof(seal)='object' then coalesce(
    seal - array['version','purpose','nonce','ciphertext'] = '{}'::jsonb
    and seal->'version'='1'::jsonb and seal->>'purpose'=expected
    and jsonb_typeof(seal->'nonce')='string' and seal->>'nonce' ~ '^[A-Za-z0-9_-]{16}$'
    and jsonb_typeof(seal->'ciphertext')='string'
    and length(seal->>'ciphertext') between 22 and max_chars
    and (seal->>'ciphertext') !~ '[^A-Za-z0-9_-]', false)
    else false end
$$;

create function public.luxy_studio_trash_prepare(
  p_owner_id uuid, p_machine_id uuid, p_conversation_id uuid, p_project_alias text
) returns jsonb language plpgsql security invoker set search_path = '' set timezone = 'UTC' as $$
declare
  access_result text := luxy_trash_private.owner_status(p_owner_id);
  entry luxy_trash_private.entries;
  ids uuid[];
  foreign_owner boolean;
  other_project boolean;
  pending boolean;
  snapshot text;
  row_bytes bigint;
begin
  if access_result <> 'ok' then return jsonb_build_object('status',access_result); end if;
  perform pg_advisory_xact_lock(hashtextextended(p_conversation_id::text,0));
  select * into entry from luxy_trash_private.entries
    where conversation_id=p_conversation_id and restored_at is null;
  if found then
    if entry.owner_id is distinct from p_owner_id or entry.machine_id is distinct from p_machine_id
      then return '{"status":"forbidden"}'; end if;
    if p_project_alias is not null and entry.scope_digest is distinct from sha256(convert_to(p_project_alias,'UTF8'))
      then return '{"status":"outside_project"}'; end if;
    if clock_timestamp() >= entry.expires_at then return '{"status":"expired"}'; end if;
    return luxy_trash_private.receipt(entry) || '{"status":"moved"}'::jsonb;
  end if;

  -- el bloqueo de jobs también serializa nuevos hijos sujetos a sus claves externas
  select array_agg(id),
         bool_or(metadata->>'requestedByMachineId' is distinct from p_machine_id::text),
         bool_or(p_project_alias is not null and project_alias is distinct from p_project_alias),
         bool_or(status not in ('completed','failed','cancelled','interrupted'))
    into ids,foreign_owner,other_project,pending
    from (select j.id,j.metadata,j.project_alias,j.status from public.jobs j
           where j.created_via='studio' and j.metadata->>'studioMode'='conversation'
             and lower(j.metadata->>'conversationId')=p_conversation_id::text
           order by j.id for update) locked;
  if ids is null then return '{"status":"missing"}'; end if;
  if p_machine_id is null or foreign_owner then return '{"status":"forbidden"}'; end if;
  if other_project then return '{"status":"outside_project"}'; end if;
  if pending then return '{"status":"busy"}'; end if;
  perform 1 from public.job_events where job_id=any(ids) order by id for update;
  perform 1 from public.approvals where job_id=any(ids) order by id for update;
  perform 1 from public.provider_usage where job_id=any(ids) order by id for update;

  -- mide cada fila antes de agregar: un hilo demasiado grande sigue completo en el historial
  select sum(bytes) into row_bytes from (
    select octet_length(to_jsonb(j)::text) as bytes from public.jobs j where id=any(ids)
    union all select octet_length(to_jsonb(e)::text) from public.job_events e where job_id=any(ids)
    union all select octet_length(to_jsonb(a)::text) from public.approvals a where job_id=any(ids)
    union all select octet_length(to_jsonb(u)::text) from public.provider_usage u where job_id=any(ids)
  ) sizes;
  if row_bytes > 8388608 then return '{"status":"too_large"}'; end if;
  select jsonb_build_object(
    'version',1,'conversationId',p_conversation_id,
    'jobs',(select jsonb_agg(to_jsonb(j) order by j.created_at,j.id) from public.jobs j where j.id=any(ids)),
    'events',coalesce((select jsonb_agg(to_jsonb(e) order by e.id) from public.job_events e where e.job_id=any(ids)),'[]'),
    'approvals',coalesce((select jsonb_agg(to_jsonb(a) order by a.id) from public.approvals a where a.job_id=any(ids)),'[]'),
    'usage',coalesce((select jsonb_agg(to_jsonb(u) order by u.id) from public.provider_usage u where u.job_id=any(ids)),'[]')
  )::text into snapshot;
  if octet_length(snapshot)>8388608 then return '{"status":"too_large"}'; end if;
  return jsonb_build_object('status','ready','snapshot',snapshot,'digest',encode(sha256(convert_to(snapshot,'UTF8')),'hex'));
end;
$$;

create function public.luxy_studio_trash_move(
  p_owner_id uuid,p_machine_id uuid,p_conversation_id uuid,p_project_alias text,
  p_trash_id uuid,p_digest text,p_envelope jsonb,p_label jsonb
) returns jsonb language plpgsql security invoker set search_path = '' set timezone = 'UTC' as $$
declare
  prepared jsonb;
  entry luxy_trash_private.entries;
  moved_at timestamptz;
begin
  prepared := public.luxy_studio_trash_prepare(p_owner_id,p_machine_id,p_conversation_id,p_project_alias);
  if prepared->>'status'='moved' then
    if prepared->>'trashId'=p_trash_id::text then return prepared; end if;
    return '{"status":"conflict"}';
  end if;
  if prepared->>'status' <> 'ready' then return prepared; end if;
  if prepared->>'digest' is distinct from p_digest then return '{"status":"changed"}'; end if;
  if p_trash_id is null or not luxy_trash_private.valid_seal(p_envelope,'studio.trash.snapshot',11184832)
       or length(p_envelope->>'ciphertext')<>ceil((octet_length(prepared->>'snapshot')+16)*4.0/3)
       or not luxy_trash_private.valid_seal(p_label,'studio.trash.label',16384) then
    return '{"status":"conflict"}';
  end if;
  moved_at := clock_timestamp();
  insert into luxy_trash_private.entries
    (trash_id,conversation_id,owner_id,machine_id,scope_digest,digest,envelope,label,deleted_at,expires_at)
    values(p_trash_id,p_conversation_id,p_owner_id,p_machine_id,sha256(convert_to(p_project_alias,'UTF8')),
      decode(p_digest,'hex'),p_envelope,p_label,moved_at,moved_at+interval '168 hours')
    on conflict do nothing returning * into entry;
  if not found then return '{"status":"conflict"}'; end if;
  insert into public.studio_deleted_conversations(conversation_id,requested_by_machine_id)
    values(p_conversation_id::text,p_machine_id);
  delete from public.jobs where created_via='studio' and metadata->>'studioMode'='conversation'
    and lower(metadata->>'conversationId')=p_conversation_id::text
    and metadata->>'requestedByMachineId'=p_machine_id::text;
  return luxy_trash_private.receipt(entry) || '{"status":"moved"}'::jsonb;
end;
$$;

create function public.luxy_studio_trash_list(p_owner_id uuid,p_after_id uuid default null,p_limit integer default 20)
returns jsonb language plpgsql stable security invoker set search_path = '' set timezone = 'UTC' as $$
declare
  access_result text := luxy_trash_private.owner_status(p_owner_id);
  page_size integer := least(40,greatest(1,coalesce(p_limit,20)));
  items jsonb;
  next_cursor text;
begin
  if access_result <> 'ok' then return jsonb_build_object('status',access_result); end if;
  select coalesce(jsonb_agg(luxy_trash_private.receipt(e) || jsonb_build_object('label',e.label)
    order by e.trash_id),'[]') into items from (
    select * from luxy_trash_private.entries where owner_id=p_owner_id and restored_at is null
      and expires_at>statement_timestamp() and (p_after_id is null or trash_id>p_after_id)
      order by trash_id limit page_size+1) e;
  if jsonb_array_length(items)>page_size then
    items := items - page_size;
    next_cursor := items->-1->>'trashId';
  end if;
  return jsonb_build_object('status','ok','items',items,'nextCursor',next_cursor);
end;
$$;

create function public.luxy_studio_trash_read(p_owner_id uuid,p_trash_id uuid)
returns jsonb language plpgsql stable security invoker set search_path = '' set timezone = 'UTC' as $$
declare
  access_result text := luxy_trash_private.owner_status(p_owner_id);
  entry luxy_trash_private.entries;
begin
  if access_result <> 'ok' then return jsonb_build_object('status',access_result); end if;
  select * into entry from luxy_trash_private.entries where owner_id=p_owner_id and trash_id=p_trash_id;
  if not found or entry.restored_at is not null then return '{"status":"missing"}'; end if;
  if entry.expires_at<=statement_timestamp() then return '{"status":"expired"}'; end if;
  return luxy_trash_private.receipt(entry) || jsonb_build_object('status','ready','envelope',entry.envelope,'label',entry.label);
end;
$$;

create function public.luxy_studio_trash_restore(p_owner_id uuid,p_trash_id uuid,p_snapshot text)
returns jsonb language plpgsql security invoker set search_path = '' set timezone = 'UTC' as $$
declare
  access_result text := luxy_trash_private.owner_status(p_owner_id);
  entry luxy_trash_private.entries;
  saved jsonb;
  affected integer;
begin
  if access_result <> 'ok' then return jsonb_build_object('status',access_result); end if;
  select * into entry from luxy_trash_private.entries where trash_id=p_trash_id and owner_id=p_owner_id;
  if not found then return '{"status":"missing"}'; end if;
  perform pg_advisory_xact_lock(hashtextextended(entry.conversation_id::text,0));
  select * into entry from luxy_trash_private.entries where trash_id=p_trash_id and owner_id=p_owner_id for update;
  if not found then return '{"status":"missing"}'; end if;
  if entry.expires_at<=clock_timestamp() then return '{"status":"expired"}'; end if;
  if entry.restored_at is not null then return jsonb_build_object('status','restored','conversationId',entry.conversation_id); end if;
  if p_snapshot is null or octet_length(p_snapshot)>8388608
       or sha256(convert_to(p_snapshot,'UTF8')) is distinct from entry.digest then return '{"status":"changed"}'; end if;
  saved := p_snapshot::jsonb;
  -- el digest autentica los ids y cada valor antes de volver a escribir nada en las tablas vivas
  begin
    delete from public.studio_deleted_conversations where conversation_id=entry.conversation_id::text
      and requested_by_machine_id=entry.machine_id;
    if not found then return '{"status":"conflict"}'; end if;
    insert into public.jobs select * from jsonb_populate_recordset(null::public.jobs,saved->'jobs');
    insert into public.job_events select * from jsonb_populate_recordset(null::public.job_events,saved->'events');
    insert into public.approvals select * from jsonb_populate_recordset(null::public.approvals,saved->'approvals');
    -- la FK de consumo conserva estadísticas con job_id nulo. Solo vuelve a enlazarse la MISMA fila
    insert into public.provider_usage as live
      select * from jsonb_populate_recordset(null::public.provider_usage,saved->'usage')
    on conflict(id) do update set job_id=excluded.job_id
      where live.job_id is null and to_jsonb(live)-'job_id'=to_jsonb(excluded)-'job_id';
    get diagnostics affected = row_count;
    if affected<>jsonb_array_length(saved->'usage') then raise unique_violation; end if;
    if entry.expires_at<=clock_timestamp() then raise exception using errcode='PT410'; end if;
    update luxy_trash_private.entries set restored_at=clock_timestamp(),envelope=null,label=null where trash_id=p_trash_id;
  exception when integrity_constraint_violation then return '{"status":"conflict"}';
    when sqlstate 'PT410' then return '{"status":"expired"}';
  end;
  return jsonb_build_object('status','restored','conversationId',entry.conversation_id);
end;
$$;

create function public.luxy_studio_trash_purge()
returns integer language plpgsql security invoker set search_path = '' as $$
declare affected integer;
begin
  delete from luxy_trash_private.entries where trash_id in (
    select trash_id from luxy_trash_private.entries where expires_at<=statement_timestamp()
      order by expires_at limit 200 for update skip locked);
  get diagnostics affected = row_count;
  return affected;
end;
$$;

revoke all on all functions in schema luxy_trash_private from public,anon,authenticated,service_role;
grant execute on all functions in schema luxy_trash_private to service_role;
revoke all on function public.luxy_studio_trash_prepare(uuid,uuid,uuid,text),
  public.luxy_studio_trash_move(uuid,uuid,uuid,text,uuid,text,jsonb,jsonb),
  public.luxy_studio_trash_list(uuid,uuid,integer), public.luxy_studio_trash_read(uuid,uuid),
  public.luxy_studio_trash_restore(uuid,uuid,text),public.luxy_studio_trash_purge()
  from public,anon,authenticated,service_role;
grant execute on function public.luxy_studio_trash_prepare(uuid,uuid,uuid,text),
  public.luxy_studio_trash_move(uuid,uuid,uuid,text,uuid,text,jsonb,jsonb),
  public.luxy_studio_trash_list(uuid,uuid,integer), public.luxy_studio_trash_read(uuid,uuid),
  public.luxy_studio_trash_restore(uuid,uuid,text),public.luxy_studio_trash_purge() to service_role;

commit;

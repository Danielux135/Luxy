begin;

-- El contenido de las filas ya está cifrado por la bóveda. Los objetos conservan su
-- clave opaca de Storage mientras un recibo o un medio vivo pueda necesitarlos.
create sequence luxy_trash_private.vault_change_seq;
create table luxy_trash_private.vault_sources (
  owner_id uuid not null, kind text not null check (kind in ('conversation','media')),
  source_id uuid not null, conversation_id uuid not null, item_id uuid not null unique,
  state text not null check (state in ('hidden','restored','purged')), expires_at timestamptz not null,
  sequence bigint not null default nextval('luxy_trash_private.vault_change_seq'),
  primary key(owner_id,kind,source_id)
);
create index vault_sources_feed on luxy_trash_private.vault_sources(owner_id,sequence);
create table luxy_trash_private.vault_rows (
  item_id uuid not null, kind text not null check(kind in ('conversation','record','media')),
  id uuid not null, payload jsonb not null, primary key(item_id,kind,id)
);
create table luxy_trash_private.vault_keys (
  owner_id uuid not null, object_key text not null, item_id uuid not null,
  primary key(owner_id,object_key,item_id)
);
create index vault_keys_item on luxy_trash_private.vault_keys(item_id);
alter table luxy_trash_private.vault_sources enable row level security;
alter table luxy_trash_private.vault_rows enable row level security;
alter table luxy_trash_private.vault_keys enable row level security;
revoke all on luxy_trash_private.vault_sources,luxy_trash_private.vault_rows,luxy_trash_private.vault_keys,
  luxy_trash_private.vault_change_seq from public,anon,authenticated,service_role;
grant select,insert,update on luxy_trash_private.vault_sources to service_role;
grant select,insert,delete on luxy_trash_private.vault_rows,luxy_trash_private.vault_keys to service_role;
grant usage on sequence luxy_trash_private.vault_change_seq to service_role;

create function luxy_trash_private.lock_vault(p_owner uuid) returns void
language sql volatile security invoker set search_path='' as $$
  select pg_advisory_xact_lock(hashtextextended('luxy/vault/trash/'||p_owner::text,0))
$$;
create function luxy_trash_private.live_key(p_owner uuid,p_key text) returns boolean
language sql stable security invoker set search_path='' as $$
  select exists(select from public.vault_media where owner_user_id=p_owner
    and (object_key=p_key or thumbnail_object_key=p_key))
$$;
create function public.luxy_trash_vault_object_access(p_owner_id uuid,p_key text) returns jsonb
language sql stable security invoker set search_path='' as $$
  select jsonb_build_object('status',case when exists(select from luxy_trash_private.vault_keys
    where owner_id=p_owner_id and object_key=p_key) and not luxy_trash_private.live_key(p_owner_id,p_key)
    then 'hidden' else 'ok' end)
$$;

create function luxy_trash_private.guard_vault_write() returns trigger
language plpgsql security invoker set search_path='' as $$
begin
  perform luxy_trash_private.lock_vault(new.owner_user_id);
  if exists(select from luxy_trash_private.vault_sources where owner_id=new.owner_user_id
      and kind='conversation' and source_id=new.conversation_id and state<>'restored') then
    raise exception using errcode='23514',message='Vault source unavailable';
  end if;
  if tg_table_name='vault_media' then
    if exists(select from luxy_trash_private.vault_sources where owner_id=new.owner_user_id
        and kind='media' and source_id=new.media_id and state<>'restored') then
      raise exception using errcode='23514',message='Vault media unavailable';
    end if;
    if (public.luxy_trash_vault_object_access(new.owner_user_id,new.object_key)->>'status'='hidden'
      or public.luxy_trash_vault_object_access(new.owner_user_id,new.thumbnail_object_key)->>'status'='hidden')
      and not exists(select from luxy_trash_private.vault_rows r join luxy_trash_private.vault_sources s
        on s.item_id=r.item_id where s.owner_id=new.owner_user_id and s.state='restored'
        and r.kind='media' and r.id=new.media_id and r.payload=to_jsonb(new)) then
      raise exception using errcode='23514',message='Vault object unavailable';
    end if;
  end if;
  return new;
end;
$$;
-- Las actualizaciones de recuento por triggers del servidor no reabren una conversación.
create trigger vault_trash_guard before insert on public.vault_conversations
  for each row execute function luxy_trash_private.guard_vault_write();
create trigger vault_trash_guard before insert or update on public.vault_records
  for each row execute function luxy_trash_private.guard_vault_write();
create trigger vault_trash_guard before insert or update on public.vault_media
  for each row execute function luxy_trash_private.guard_vault_write();

create function public.luxy_trash_hide_vault_source(p_owner_id uuid,p_item_id uuid,p_kind text,
  p_source_id uuid,p_conversation_id uuid) returns jsonb
language plpgsql security invoker set search_path='' as $$
declare
  access_result jsonb;
  previous luxy_trash_private.vault_sources;
  deadline timestamptz;
begin
  perform luxy_trash_private.lock_vault(p_owner_id);
  if p_source_id is null or p_conversation_id is null or p_kind is null or p_kind not in ('conversation','media')
    or (p_kind='conversation' and p_source_id<>p_conversation_id) then return '{"status":"conflict"}'; end if;
  select expires_at into deadline from luxy_trash_private.items where item_id=p_item_id and owner_id=p_owner_id for update;
  access_result:=public.luxy_trash_has_source(p_owner_id,p_item_id,
    encode(sha256(convert_to('vault:'||p_kind||':'||p_source_id::text,'UTF8')),'hex'));
  if access_result->>'status'<>'ok' then return access_result; end if;
  select * into previous from luxy_trash_private.vault_sources where item_id=p_item_id;
  if found then
    if previous.owner_id=p_owner_id and previous.kind=p_kind and previous.source_id=p_source_id
        and previous.conversation_id=p_conversation_id and previous.state='hidden' then
      return jsonb_build_object('status','hidden','itemId',p_item_id);
    end if;
    return '{"status":"conflict"}';
  end if;
  if exists(select from luxy_trash_private.vault_sources where owner_id=p_owner_id and state<>'restored'
      and ((kind=p_kind and source_id=p_source_id) or (kind='conversation' and source_id=p_conversation_id)))
    or exists(select from public.vault_conversations where conversation_id=p_conversation_id and owner_user_id<>p_owner_id)
    or exists(select from public.vault_records where conversation_id=p_conversation_id and
      (owner_user_id<>p_owner_id or sequence>=1000000000))
    or exists(select from public.vault_media where conversation_id=p_conversation_id and owner_user_id<>p_owner_id)
    or (p_kind='media' and exists(select from public.vault_media where media_id=p_source_id
        and (owner_user_id<>p_owner_id or conversation_id<>p_conversation_id))) then return '{"status":"conflict"}'; end if;
  insert into luxy_trash_private.vault_sources(owner_id,kind,source_id,conversation_id,item_id,state,expires_at)
    values(p_owner_id,p_kind,p_source_id,p_conversation_id,p_item_id,'hidden',deadline)
    on conflict(owner_id,kind,source_id) do update set conversation_id=excluded.conversation_id,
      item_id=excluded.item_id,state=excluded.state,expires_at=excluded.expires_at,sequence=excluded.sequence;
  insert into luxy_trash_private.vault_rows
    select p_item_id,'media',m.media_id,to_jsonb(m) from public.vault_media m where m.owner_user_id=p_owner_id
      and m.conversation_id=p_conversation_id and (p_kind='conversation' or m.media_id=p_source_id);
  insert into luxy_trash_private.vault_keys
    select distinct p_owner_id,k,p_item_id from luxy_trash_private.vault_rows r
      cross join lateral (values(r.payload->>'object_key'),(r.payload->>'thumbnail_object_key')) as keys(k)
      where r.item_id=p_item_id and r.kind='media' and k is not null;
  if p_kind='conversation' then
    insert into luxy_trash_private.vault_rows
      select p_item_id,'conversation',c.conversation_id,to_jsonb(c) from public.vault_conversations c
        where c.conversation_id=p_conversation_id and c.owner_user_id=p_owner_id;
    insert into luxy_trash_private.vault_rows
      select p_item_id,'record',r.record_id,to_jsonb(r) from public.vault_records r
        where r.conversation_id=p_conversation_id and r.owner_user_id=p_owner_id;
    delete from public.vault_conversations where conversation_id=p_conversation_id and owner_user_id=p_owner_id;
  else
    delete from public.vault_media where media_id=p_source_id and conversation_id=p_conversation_id and owner_user_id=p_owner_id;
  end if;
  return jsonb_build_object('status','hidden','itemId',p_item_id);
end;
$$;

create or replace function public.luxy_trash_restored(p_owner_id uuid,p_item_id uuid,p_restore_proof text)
returns jsonb language plpgsql security invoker set search_path='' as $$
declare
  access_result text:=luxy_trash_private.owner_status(p_owner_id);
  item luxy_trash_private.items;
  source luxy_trash_private.vault_sources;
begin
  if access_result<>'ok' then return jsonb_build_object('status',access_result); end if;
  perform luxy_trash_private.lock_vault(p_owner_id);
  select * into item from luxy_trash_private.items where item_id=p_item_id and owner_id=p_owner_id for update;
  if not found then return '{"status":"missing"}'; end if;
  if item.expires_at<=clock_timestamp() then return '{"status":"expired"}'; end if;
  if p_restore_proof is null or p_restore_proof !~ '^[0-9a-f]{64}$'
    or sha256(convert_to(p_restore_proof,'UTF8'))<>item.restore_hash then return '{"status":"forbidden"}'; end if;
  if item.phase='staging' then return '{"status":"conflict"}'; end if;
  select * into source from luxy_trash_private.vault_sources where item_id=p_item_id and owner_id=p_owner_id and state='hidden';
  if found then
    if source.kind='media' and exists(select from luxy_trash_private.vault_sources s where s.kind='conversation'
      and s.owner_id=p_owner_id and s.source_id=source.conversation_id and s.state<>'restored') then return '{"status":"conflict"}'; end if;
    begin
      update luxy_trash_private.vault_sources set state='restored',sequence=nextval('luxy_trash_private.vault_change_seq')
        where item_id=p_item_id;
      insert into public.vault_conversations select (jsonb_populate_record(null::public.vault_conversations,payload)).*
        from luxy_trash_private.vault_rows where item_id=p_item_id and kind='conversation';
      insert into public.vault_records select (jsonb_populate_record(null::public.vault_records,payload)).*
        from luxy_trash_private.vault_rows where item_id=p_item_id and kind='record' order by (payload->>'sequence')::int;
      insert into public.vault_media select (jsonb_populate_record(null::public.vault_media,payload)).*
        from luxy_trash_private.vault_rows where item_id=p_item_id and kind='media';
      update public.vault_conversations c set updated_at=(r.payload->>'updated_at')::timestamptz,
        turn_count=(r.payload->>'turn_count')::int from luxy_trash_private.vault_rows r
        where r.item_id=p_item_id and r.kind='conversation' and r.id=c.conversation_id;
    exception when integrity_constraint_violation then return '{"status":"conflict"}'; end;
    delete from luxy_trash_private.vault_rows where item_id=p_item_id;
    delete from luxy_trash_private.vault_keys where item_id=p_item_id;
  end if;
  update luxy_trash_private.items set phase='restored',manifest=null,label=null,chunks=null
    where item_id=p_item_id and phase='ready';
  return jsonb_build_object('status','restored','itemId',p_item_id);
end;
$$;

create function public.luxy_trash_vault_feed(p_owner_id uuid,p_after bigint default 0,p_limit integer default 100)
returns jsonb language sql stable security invoker set search_path='' as $$
  with page as materialized (
    select sequence,kind,source_id,conversation_id,state from luxy_trash_private.vault_sources
     where luxy_trash_private.owner_status(p_owner_id)='ok' and owner_id=p_owner_id
       and sequence>greatest(0,p_after) order by sequence limit least(100,greatest(1,p_limit))+1
  ), shown as (select * from page order by sequence limit least(100,greatest(1,p_limit)))
  select jsonb_build_object('status','ok','changes',coalesce(jsonb_agg(jsonb_build_object('sequence',sequence,'kind',kind,
    'sourceId',source_id,'conversationId',conversation_id,'state',state) order by sequence),'[]'),
    'nextCursor',case when (select count(*) from page)>count(*) then max(sequence) end) from shown
$$;

create function public.luxy_trash_vault_garbage(p_limit integer default 20)
returns jsonb language sql stable security invoker set search_path='' as $$
  select coalesce(jsonb_agg(jsonb_build_object('ownerId',owner_id,'objectKey',object_key)),'[]') from (
    select distinct k.owner_id,k.object_key from luxy_trash_private.vault_keys k
    join luxy_trash_private.vault_sources s on s.item_id=k.item_id
    join storage.objects o on o.bucket_id='vault-media' and o.name=k.owner_id::text||'/'||k.object_key
    where s.state<>'restored' and s.expires_at<=statement_timestamp()
      and not luxy_trash_private.live_key(k.owner_id,k.object_key)
      and not exists(select from luxy_trash_private.vault_keys k2 join luxy_trash_private.vault_sources s2
        on s2.item_id=k2.item_id where k2.owner_id=k.owner_id and k2.object_key=k.object_key
        and s2.state='hidden' and s2.expires_at>statement_timestamp())
    order by k.owner_id,k.object_key limit least(40,greatest(1,p_limit))
  ) pending
$$;
create function public.luxy_trash_vault_reap() returns integer
language plpgsql security invoker set search_path='' as $$
declare current_owner uuid; amount int;
begin
  select user_id into current_owner from luxy_trash_private.owner;
  perform luxy_trash_private.lock_vault(current_owner);
  with expired as materialized (select item_id from luxy_trash_private.vault_sources where state='hidden'
      and owner_id=current_owner and expires_at<=clock_timestamp() order by expires_at,item_id limit 200),
  purged as (update luxy_trash_private.vault_sources s set state='purged',sequence=nextval('luxy_trash_private.vault_change_seq')
    from expired e where e.item_id=s.item_id returning s.item_id), cleared as (
    delete from luxy_trash_private.vault_rows r using purged p where p.item_id=r.item_id)
  select count(*) into amount from purged;
  -- Las claves opacas se conservan para bloquear PUT atrasados y reintentar el borrado de Storage.
  return amount;
end;
$$;

revoke all on function luxy_trash_private.lock_vault(uuid),luxy_trash_private.live_key(uuid,text),
  luxy_trash_private.guard_vault_write(),public.luxy_trash_hide_vault_source(uuid,uuid,text,uuid,uuid),
  public.luxy_trash_vault_object_access(uuid,text),public.luxy_trash_vault_feed(uuid,bigint,integer),
  public.luxy_trash_vault_garbage(integer),public.luxy_trash_vault_reap() from public,anon,authenticated,service_role;
grant execute on function luxy_trash_private.lock_vault(uuid),luxy_trash_private.live_key(uuid,text),
  luxy_trash_private.guard_vault_write(),public.luxy_trash_hide_vault_source(uuid,uuid,text,uuid,uuid),
  public.luxy_trash_vault_object_access(uuid,text),public.luxy_trash_vault_feed(uuid,bigint,integer),
  public.luxy_trash_vault_garbage(integer),public.luxy_trash_vault_reap() to service_role;
notify pgrst, 'reload schema';
commit;

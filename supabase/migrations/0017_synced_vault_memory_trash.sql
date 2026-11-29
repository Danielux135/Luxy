begin;

create table luxy_trash_private.memory_sources (
  item_id uuid primary key, owner_id uuid not null, conversation_id uuid not null,
  through_sequence int not null, covered int4multirange not null,
  state text not null check(state in ('hidden','restored','purged')), expires_at timestamptz not null,
  sequence bigint not null default nextval('luxy_trash_private.vault_change_seq')
);
create index vault_memory_ranges on luxy_trash_private.memory_sources(owner_id,conversation_id)
  where state<>'restored';
create index vault_memory_changes on luxy_trash_private.memory_sources(owner_id,sequence);
create table luxy_trash_private.memory_rows (
  item_id uuid not null, record_id uuid not null, sequence int not null, sealed_memory jsonb not null,
  primary key(item_id,record_id)
);
alter table luxy_trash_private.memory_sources enable row level security;
alter table luxy_trash_private.memory_rows enable row level security;
revoke all on luxy_trash_private.memory_sources,luxy_trash_private.memory_rows from public,anon,authenticated,service_role;
grant select,insert,update on luxy_trash_private.memory_sources to service_role;
grant select,insert,delete on luxy_trash_private.memory_rows to service_role;

-- Una subida atrasada puede aportar el único sobre existente de un turno local.
create function luxy_trash_private.guard_vault_memory() returns trigger
language plpgsql security invoker set search_path='' as $$
declare hold luxy_trash_private.memory_sources;
begin
  perform luxy_trash_private.lock_vault(new.owner_user_id);
  if new.sealed_memory is null then return new; end if;
  select * into hold from luxy_trash_private.memory_sources where owner_id=new.owner_user_id
    and conversation_id=new.conversation_id and state<>'restored' and covered @> new.sequence;
  if found then
    if hold.state='hidden' and hold.expires_at>clock_timestamp() then
      insert into luxy_trash_private.memory_rows values(hold.item_id,new.record_id,new.sequence,new.sealed_memory)
        on conflict(item_id,record_id) do nothing;
      if not exists(select from luxy_trash_private.memory_rows where item_id=hold.item_id and record_id=new.record_id
          and sequence=new.sequence and sealed_memory=new.sealed_memory) then
        raise exception using errcode='23514',message='Vault memory changed';
      end if;
    end if;
    new.sealed_memory:=null;
  end if;
  return new;
end;
$$;
create trigger vault_memory_hold before insert or update of sealed_memory on public.vault_records
  for each row execute function luxy_trash_private.guard_vault_memory();

create function public.luxy_trash_hide_vault_source(p_owner_id uuid,p_item_id uuid,p_kind text,
  p_source_id uuid,p_conversation_id uuid,p_through_sequence int) returns jsonb
language plpgsql security invoker set search_path='' as $$
declare
  item luxy_trash_private.items;
  prior luxy_trash_private.memory_sources;
  auth jsonb;
  last_seq int;
  reserved int4multirange;
  scope int4multirange;
begin
  if p_kind is distinct from 'memory' or p_source_id is null or p_source_id is distinct from p_conversation_id
    or p_through_sequence is null or p_through_sequence<0 or p_through_sequence>=1000000000 then return '{"status":"conflict"}'; end if;
  perform luxy_trash_private.lock_vault(p_owner_id);
  select * into item from luxy_trash_private.items where owner_id=p_owner_id and item_id=p_item_id for update;
  auth:=public.luxy_trash_has_source(p_owner_id,p_item_id,encode(sha256(convert_to('vault:memory:'||p_source_id::text,'UTF8')),'hex'));
  if auth->>'status'<>'ok' then return auth; end if;
  select * into prior from luxy_trash_private.memory_sources where item_id=p_item_id;
  if found then
    if prior.owner_id<>p_owner_id or prior.conversation_id<>p_conversation_id or prior.state<>'hidden'
       or prior.through_sequence<p_through_sequence then return '{"status":"conflict"}'; end if;
    return jsonb_build_object('status','hidden','itemId',p_item_id);
  end if;
  if exists(select from public.vault_conversations where conversation_id=p_conversation_id and owner_user_id<>p_owner_id)
    or exists(select from public.vault_records where conversation_id=p_conversation_id and
      (owner_user_id<>p_owner_id or sequence>=1000000000))
    or exists(select from luxy_trash_private.vault_sources where owner_id=p_owner_id and kind='conversation'
      and source_id=p_conversation_id and state<>'restored') then return '{"status":"conflict"}'; end if;
  select greatest(p_through_sequence,max(sequence)) into last_seq from public.vault_records
    where owner_user_id=p_owner_id and conversation_id=p_conversation_id;
  select coalesce(range_agg(covered),'{}'::int4multirange) into reserved from luxy_trash_private.memory_sources
    where owner_id=p_owner_id and conversation_id=p_conversation_id and state<>'restored';
  scope:=int4multirange(int4range(0,last_seq+1,'[)'))-reserved;
  insert into luxy_trash_private.memory_sources(item_id,owner_id,conversation_id,through_sequence,covered,state,expires_at)
    values(p_item_id,p_owner_id,p_conversation_id,last_seq,scope,'hidden',item.expires_at);
  insert into luxy_trash_private.memory_rows
    select p_item_id,record_id,sequence,sealed_memory from public.vault_records where owner_user_id=p_owner_id
      and conversation_id=p_conversation_id and scope @> sequence and sealed_memory is not null;
  update public.vault_records set sealed_memory=null where owner_user_id=p_owner_id and conversation_id=p_conversation_id
    and scope @> sequence and sealed_memory is not null;
  return jsonb_build_object('status','hidden','itemId',p_item_id);
end;
$$;

-- El procedimiento 0015 valida la prueba privada y marca el recibo. El SAVEPOINT
-- deshace esa marca si el hilo padre sigue oculto o si no se puede reconstruir un turno.
alter function public.luxy_trash_restored(uuid,uuid,text) rename to restore_content_receipt;
alter function public.restore_content_receipt(uuid,uuid,text) set schema luxy_trash_private;
create function public.luxy_trash_restored(p_owner_id uuid,p_item_id uuid,p_restore_proof text)
returns jsonb language plpgsql security invoker set search_path='' as $$
declare answer jsonb; hold luxy_trash_private.memory_sources; touched bigint;
begin
  begin
    answer:=luxy_trash_private.restore_content_receipt(p_owner_id,p_item_id,p_restore_proof);
    if answer->>'status'<>'restored' then return answer; end if;
    select * into hold from luxy_trash_private.memory_sources where item_id=p_item_id and owner_id=p_owner_id and state='hidden';
    if found then
      if exists(select from luxy_trash_private.vault_sources where owner_id=p_owner_id and kind='conversation'
          and source_id=hold.conversation_id and state<>'restored') then raise check_violation; end if;
      update luxy_trash_private.memory_sources set state='restored',sequence=nextval('luxy_trash_private.vault_change_seq') where item_id=p_item_id;
      update public.vault_records v set sealed_memory=r.sealed_memory from luxy_trash_private.memory_rows r
        where r.item_id=p_item_id and v.owner_user_id=p_owner_id and v.conversation_id=hold.conversation_id
        and v.record_id=r.record_id and v.sequence=r.sequence and (v.sealed_memory is null or v.sealed_memory=r.sealed_memory);
      get diagnostics touched=row_count;
      if touched<>(select count(*) from luxy_trash_private.memory_rows where item_id=p_item_id) then raise check_violation; end if;
      if hold.expires_at<=clock_timestamp() then raise exception using errcode='PT410'; end if;
      delete from luxy_trash_private.memory_rows where item_id=p_item_id;
    end if;
  exception when integrity_constraint_violation then return '{"status":"conflict"}';
    when sqlstate 'PT410' then return '{"status":"expired"}'; end;
  return answer;
end;
$$;

create function public.luxy_trash_vault_feed(p_owner_id uuid,p_after bigint,p_limit integer,p_include_memory boolean)
returns jsonb language sql stable security invoker set search_path='' as $$
  with changes as (
    select sequence,jsonb_build_object('kind',kind,'sourceId',source_id,'conversationId',conversation_id,'state',state) as fields
      from luxy_trash_private.vault_sources where owner_id=p_owner_id and sequence>greatest(0,p_after)
    union all
    select sequence,jsonb_build_object('kind','memory','sourceId',conversation_id,'conversationId',conversation_id,'state',state,
      'itemId',item_id,'throughSequence',through_sequence,'ranges',coalesce((select jsonb_agg(jsonb_build_array(lower(r),upper(r)-1)
        order by lower(r)) from unnest(covered) r),'[]')) from luxy_trash_private.memory_sources
      where p_include_memory and owner_id=p_owner_id and sequence>greatest(0,p_after)
  ), page as materialized (select * from changes where luxy_trash_private.owner_status(p_owner_id)='ok'
      order by sequence limit least(100,greatest(1,p_limit))+1),
  shown as (select * from page order by sequence limit least(100,greatest(1,p_limit)))
  select jsonb_build_object('status','ok','changes',coalesce(jsonb_agg(fields||jsonb_build_object('sequence',sequence)
    order by sequence),'[]'),'nextCursor',case when (select count(*) from page)>count(*) then max(sequence) end) from shown
$$;

alter function public.luxy_trash_vault_reap() rename to reap_vault_sources;
alter function public.reap_vault_sources() set schema luxy_trash_private;
create function public.luxy_trash_vault_reap() returns integer language plpgsql security invoker set search_path='' as $$
declare others int; memories int;
begin
  others:=luxy_trash_private.reap_vault_sources();
  with expired as materialized (select item_id from luxy_trash_private.memory_sources where state='hidden'
    and expires_at<=statement_timestamp() order by expires_at,item_id limit 200), purged as (
    update luxy_trash_private.memory_sources s set state='purged',sequence=nextval('luxy_trash_private.vault_change_seq')
      from expired e where e.item_id=s.item_id returning s.item_id), cleared as (
    delete from luxy_trash_private.memory_rows r using purged p where r.item_id=p.item_id)
    select count(*) into memories from purged;
  return others+memories;
end;
$$;
revoke all on function luxy_trash_private.guard_vault_memory(),public.luxy_trash_restored(uuid,uuid,text),
 public.luxy_trash_vault_feed(uuid,bigint,int,boolean),
 public.luxy_trash_vault_reap(),public.luxy_trash_hide_vault_source(uuid,uuid,text,uuid,uuid,int) from public,anon,authenticated,service_role;
grant execute on function luxy_trash_private.guard_vault_memory(),public.luxy_trash_restored(uuid,uuid,text),
 public.luxy_trash_vault_feed(uuid,bigint,int,boolean),
 public.luxy_trash_vault_reap(),public.luxy_trash_hide_vault_source(uuid,uuid,text,uuid,uuid,int) to service_role;
notify pgrst, 'reload schema';
commit;

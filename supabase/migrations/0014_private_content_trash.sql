begin;
set local lock_timeout = '5s';

-- cada pieza viaja ya cifrada. Un bucket separado impide que las rutas de los medios vivos
-- puedan entregar un objeto de la papelera vencido, aunque conserven su identificador
insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types)
  values('luxy-private-trash','luxy-private-trash',false,4194336,array['application/octet-stream']);

create table luxy_trash_private.items (
  item_id uuid primary key,
  owner_id uuid not null,
  phase text not null check (phase in ('staging','ready','restored')),
  label jsonb,
  manifest jsonb,
  chunks jsonb,
  restore_hash bytea not null,
  source_binding text,
  deleted_at timestamptz,
  expires_at timestamptz not null,
  check ((phase='staging')=(deleted_at is null)),
  check ((phase='restored' and label is null and manifest is null and chunks is null)
    or (phase<>'restored' and label is not null and manifest is not null and chunks is not null))
);
create index app_trash_expiry_idx on luxy_trash_private.items(expires_at);
-- conserva solo un UUID aleatorio para reconocer un begin que llega después de una purga
create table luxy_trash_private.retired_items (item_id uuid primary key);
alter table luxy_trash_private.items enable row level security;
alter table luxy_trash_private.retired_items enable row level security;
revoke all on table luxy_trash_private.items,luxy_trash_private.retired_items
  from public,anon,authenticated,service_role;
grant select,insert,update,delete on luxy_trash_private.items to service_role;
grant select,insert on luxy_trash_private.retired_items to service_role;

create function luxy_trash_private.item_receipt(item luxy_trash_private.items)
returns jsonb language sql stable security invoker set search_path='' set timezone='UTC' as $$
  select jsonb_build_object('itemId',item.item_id,'deletedAt',item.deleted_at,'expiresAt',item.expires_at)
$$;

create function luxy_trash_private.descriptor_valid(descriptor jsonb)
returns boolean language sql immutable security invoker set search_path='' as $$
  select case when jsonb_typeof(descriptor)='object' then coalesce(
    descriptor-array['sha256','size']='{}'::jsonb
    and jsonb_typeof(descriptor->'sha256')='string' and descriptor->>'sha256' ~ '^[0-9a-f]{64}$'
    and jsonb_typeof(descriptor->'size')='number'
    and case when descriptor->>'size' ~ '^[1-9][0-9]{0,6}$'
             then (descriptor->>'size')::integer between 1 and 4194336 else false end,
    false) else false end
$$;

create function luxy_trash_private.chunk_key(owner_id uuid,item_id uuid,p_index integer,p_digest text)
returns text language sql immutable strict security invoker set search_path='' as $$
  select owner_id::text||'/'||item_id::text||'/'||p_index::text||'-'||p_digest
$$;

create function public.luxy_trash_begin(p_owner_id uuid,p_item_id uuid,p_label jsonb,p_manifest jsonb,
                                         p_chunks jsonb,p_restore_hash text,p_source_binding text default null)
returns jsonb language plpgsql security invoker set search_path='' as $$
declare
  access_result text:=luxy_trash_private.owner_status(p_owner_id);
  item luxy_trash_private.items;
begin
  if access_result<>'ok' then return jsonb_build_object('status',access_result); end if;
  if p_item_id is null or p_restore_hash is null or p_restore_hash !~ '^[0-9a-f]{64}$'
     or (p_source_binding is not null and p_source_binding !~ '^[0-9a-f]{64}$')
     or not luxy_trash_private.valid_seal(p_label,'app.trash.label',16384)
     or not luxy_trash_private.valid_seal(p_manifest,'app.trash.manifest',11184832)
     or jsonb_typeof(p_chunks) is distinct from 'array' then return '{"status":"conflict"}'; end if;
  if jsonb_array_length(p_chunks)>65536 then return '{"status":"too_large"}'; end if;
  if exists(select from jsonb_array_elements(p_chunks) d where not luxy_trash_private.descriptor_valid(d))
     then return '{"status":"conflict"}'; end if;
  perform pg_advisory_xact_lock(hashtextextended(p_item_id::text,1));
  if exists(select from luxy_trash_private.retired_items where item_id=p_item_id)
     then return '{"status":"expired"}'; end if;
  insert into luxy_trash_private.items(item_id,owner_id,phase,label,manifest,chunks,restore_hash,source_binding,expires_at)
    values(p_item_id,p_owner_id,'staging',p_label,p_manifest,p_chunks,decode(p_restore_hash,'hex'),p_source_binding,clock_timestamp()+interval '24 hours')
    on conflict(item_id) do nothing;
  select * into item from luxy_trash_private.items where item_id=p_item_id for update;
  if not found then return '{"status":"expired"}'; end if;
  -- la limpieza puede haber retirado la fila antigua mientras el INSERT esperaba su clave
  if exists(select from luxy_trash_private.retired_items where item_id=p_item_id) then
    delete from luxy_trash_private.items where item_id=p_item_id;
    return '{"status":"expired"}';
  end if;
  if item.owner_id is distinct from p_owner_id then return '{"status":"forbidden"}'; end if;
  if item.expires_at<=clock_timestamp() then return '{"status":"expired"}'; end if;
  if item.phase='restored' or item.label<>p_label or item.manifest<>p_manifest or item.chunks<>p_chunks
     or item.restore_hash<>decode(p_restore_hash,'hex') or item.source_binding is distinct from p_source_binding
     then return '{"status":"conflict"}'; end if;
  if item.phase='ready' then return luxy_trash_private.item_receipt(item)||'{"status":"ready"}'::jsonb; end if;
  return jsonb_build_object('status','staging','itemId',item.item_id);
end;
$$;

create function public.luxy_trash_owner_access(p_owner_id uuid)
returns jsonb language sql stable security invoker set search_path='' as $$
  select jsonb_build_object('status',luxy_trash_private.owner_status(p_owner_id))
$$;

create function public.luxy_trash_has_source(p_owner_id uuid,p_item_id uuid,p_source_binding text)
returns jsonb language plpgsql stable security invoker set search_path='' as $$
declare
  access_result text:=luxy_trash_private.owner_status(p_owner_id);
  item luxy_trash_private.items;
begin
  if access_result<>'ok' then return jsonb_build_object('status',access_result); end if;
  select * into item from luxy_trash_private.items where owner_id=p_owner_id and item_id=p_item_id;
  if not found or item.phase='restored' then return '{"status":"missing"}'; end if;
  if item.expires_at<=statement_timestamp() then return '{"status":"expired"}'; end if;
  if item.phase<>'ready' or p_source_binding is null or item.source_binding is distinct from p_source_binding
     then return '{"status":"conflict"}'; end if;
  return '{"status":"ok"}';
end;
$$;

create function public.luxy_trash_chunk(p_owner_id uuid,p_item_id uuid,p_index integer,p_write boolean)
returns jsonb language plpgsql stable security invoker set search_path='' as $$
declare
  access_result text:=luxy_trash_private.owner_status(p_owner_id);
  item luxy_trash_private.items;
  descriptor jsonb;
begin
  if access_result<>'ok' then return jsonb_build_object('status',access_result); end if;
  select * into item from luxy_trash_private.items where item_id=p_item_id and owner_id=p_owner_id;
  if not found or item.phase='restored' then return '{"status":"missing"}'; end if;
  if item.expires_at<=statement_timestamp() then return '{"status":"expired"}'; end if;
  if p_write is null or (p_write and item.phase<>'staging') or (not p_write and item.phase<>'ready')
     then return '{"status":"conflict"}'; end if;
  if p_index is null or p_index<0 or p_index>=jsonb_array_length(item.chunks)
     then return '{"status":"missing"}'; end if;
  descriptor:=item.chunks->p_index;
  return descriptor || jsonb_build_object('status','ok','key',
    luxy_trash_private.chunk_key(p_owner_id,p_item_id,p_index,descriptor->>'sha256'));
end;
$$;

create function public.luxy_trash_commit(p_owner_id uuid,p_item_id uuid)
returns jsonb language plpgsql security invoker set search_path='' set timezone='UTC' as $$
declare
  access_result text:=luxy_trash_private.owner_status(p_owner_id);
  item luxy_trash_private.items;
  moved_at timestamptz;
begin
  if access_result<>'ok' then return jsonb_build_object('status',access_result); end if;
  select * into item from luxy_trash_private.items where item_id=p_item_id and owner_id=p_owner_id for update;
  if not found or item.phase='restored' then return '{"status":"missing"}'; end if;
  if item.expires_at<=clock_timestamp() then return '{"status":"expired"}'; end if;
  if item.phase='ready' then return luxy_trash_private.item_receipt(item)||'{"status":"ready"}'::jsonb; end if;
  -- el gateway verifica el SHA antes de escribir con clave inmutable. La base comprueba
  -- el registro REAL de Storage; una petición fallida o un fragmento corto jamás confirman el traslado
  if exists(select from jsonb_array_elements(item.chunks) with ordinality d(value,n)
    left join storage.objects o on o.bucket_id='luxy-private-trash' and o.name=
      luxy_trash_private.chunk_key(p_owner_id,p_item_id,(d.n-1)::integer,d.value->>'sha256')
    where o.id is null or o.metadata->>'size' is distinct from d.value->>'size')
    then return '{"status":"incomplete"}'; end if;
  moved_at:=clock_timestamp();
  if item.expires_at<=moved_at then return '{"status":"expired"}'; end if;
  update luxy_trash_private.items set phase='ready',deleted_at=moved_at,expires_at=moved_at+interval '168 hours'
    where item_id=p_item_id returning * into item;
  return luxy_trash_private.item_receipt(item)||'{"status":"ready"}'::jsonb;
end;
$$;

create function public.luxy_trash_list(p_owner_id uuid,p_after_id uuid default null,p_limit integer default 20)
returns jsonb language plpgsql stable security invoker set search_path='' set timezone='UTC' as $$
declare
  access_result text:=luxy_trash_private.owner_status(p_owner_id);
  page_size integer:=least(40,greatest(1,coalesce(p_limit,20)));
  items jsonb;
  next_cursor text;
begin
  if access_result<>'ok' then return jsonb_build_object('status',access_result); end if;
  select coalesce(jsonb_agg(luxy_trash_private.item_receipt(e)||jsonb_build_object('label',e.label)
    order by e.item_id),'[]') into items from (
    select * from luxy_trash_private.items where owner_id=p_owner_id and phase='ready'
       and expires_at>statement_timestamp() and (p_after_id is null or item_id>p_after_id)
       order by item_id limit page_size+1) e;
  if jsonb_array_length(items)>page_size then
    items:=items-page_size;
    next_cursor:=items->-1->>'itemId';
  end if;
  return jsonb_build_object('status','ok','items',items,'nextCursor',next_cursor);
end;
$$;

create function public.luxy_trash_read(p_owner_id uuid,p_item_id uuid)
returns jsonb language plpgsql stable security invoker set search_path='' set timezone='UTC' as $$
declare
  access_result text:=luxy_trash_private.owner_status(p_owner_id);
  item luxy_trash_private.items;
begin
  if access_result<>'ok' then return jsonb_build_object('status',access_result); end if;
  select * into item from luxy_trash_private.items where item_id=p_item_id and owner_id=p_owner_id;
  if not found or item.phase='restored' then return '{"status":"missing"}'; end if;
  if item.expires_at<=statement_timestamp() then return '{"status":"expired"}'; end if;
  if item.phase<>'ready' then return '{"status":"conflict"}'; end if;
  return luxy_trash_private.item_receipt(item)||jsonb_build_object('status','ready','label',item.label,
      'manifest',item.manifest,'chunks',item.chunks);
end;
$$;

create function public.luxy_trash_restored(p_owner_id uuid,p_item_id uuid,p_restore_proof text)
returns jsonb language plpgsql security invoker set search_path='' as $$
declare
  access_result text:=luxy_trash_private.owner_status(p_owner_id);
  item luxy_trash_private.items;
begin
  if access_result<>'ok' then return jsonb_build_object('status',access_result); end if;
  select * into item from luxy_trash_private.items where item_id=p_item_id and owner_id=p_owner_id for update;
  if not found then return '{"status":"missing"}'; end if;
  if item.expires_at<=clock_timestamp() then return '{"status":"expired"}'; end if;
  if p_restore_proof is null or p_restore_proof !~ '^[0-9a-f]{64}$'
    or sha256(convert_to(p_restore_proof,'UTF8'))<>item.restore_hash then return '{"status":"forbidden"}'; end if;
  if item.phase='staging' then return '{"status":"conflict"}'; end if;
  update luxy_trash_private.items set phase='restored',manifest=null,label=null,chunks=null
    where item_id=p_item_id and phase='ready';
  return jsonb_build_object('status','restored','itemId',p_item_id);
end;
$$;

create function public.luxy_trash_garbage(p_limit integer default 20)
returns jsonb language sql stable security invoker set search_path='' as $$
  select coalesce(jsonb_agg(jsonb_build_object('key',pending.name)),'[]') from (
    select o.name from storage.objects o left join luxy_trash_private.items i
       on i.item_id=case when split_part(o.name,'/',2) ~ '^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$'
          then split_part(o.name,'/',2)::uuid end and i.owner_id::text=split_part(o.name,'/',1)
     where o.bucket_id='luxy-private-trash' and (i.phase='restored' or i.expires_at<=statement_timestamp()
       or (i.item_id is null and o.created_at<statement_timestamp()-interval '30 minutes'))
     order by o.created_at,o.name limit least(40,greatest(1,coalesce(p_limit,20)))
  ) pending
$$;

create function public.luxy_trash_reap()
returns integer language plpgsql security invoker set search_path='' as $$
declare affected integer;
begin
  -- Storage retira sus propios bytes. Mantener la referencia hasta su acuse deja reintentar
  -- una caída. Un PUT ya en vuelo cuando caduca también entra después en el barrido de huérfanos
  with candidates as materialized (
    select i.item_id from luxy_trash_private.items i where i.expires_at<=statement_timestamp()
      and not exists(select from storage.objects o where o.bucket_id='luxy-private-trash'
        and o.name like i.owner_id::text||'/'||i.item_id::text||'/%')
      order by i.expires_at limit 200 for update skip locked
  ), retired as (
    insert into luxy_trash_private.retired_items(item_id) select item_id from candidates
    returning item_id
  ) delete from luxy_trash_private.items i using retired r where i.item_id=r.item_id;
  get diagnostics affected=row_count;
  return affected;
end;
$$;

revoke all on function luxy_trash_private.item_receipt(luxy_trash_private.items),
  luxy_trash_private.descriptor_valid(jsonb),luxy_trash_private.chunk_key(uuid,uuid,integer,text),
  public.luxy_trash_begin(uuid,uuid,jsonb,jsonb,jsonb,text,text),public.luxy_trash_has_source(uuid,uuid,text),
  public.luxy_trash_chunk(uuid,uuid,integer,boolean),public.luxy_trash_owner_access(uuid),
  public.luxy_trash_commit(uuid,uuid),public.luxy_trash_list(uuid,uuid,integer),
  public.luxy_trash_read(uuid,uuid),public.luxy_trash_restored(uuid,uuid,text),
  public.luxy_trash_garbage(integer),public.luxy_trash_reap() from public,anon,authenticated,service_role;
grant execute on function luxy_trash_private.item_receipt(luxy_trash_private.items),
  luxy_trash_private.descriptor_valid(jsonb),luxy_trash_private.chunk_key(uuid,uuid,integer,text),
  public.luxy_trash_begin(uuid,uuid,jsonb,jsonb,jsonb,text,text),public.luxy_trash_has_source(uuid,uuid,text),
  public.luxy_trash_chunk(uuid,uuid,integer,boolean),public.luxy_trash_owner_access(uuid),
  public.luxy_trash_commit(uuid,uuid),public.luxy_trash_list(uuid,uuid,integer),
  public.luxy_trash_read(uuid,uuid),public.luxy_trash_restored(uuid,uuid,text),
  public.luxy_trash_garbage(integer),public.luxy_trash_reap() to service_role;

commit;

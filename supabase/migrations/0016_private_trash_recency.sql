begin;

-- El ancla se busca también entre las entradas restauradas. Si ya venció y se purgó,
-- las entradas anteriores a ella también han agotado sus siete días.
create index studio_trash_recent_thread_idx on luxy_trash_private.entries(owner_id,deleted_at desc,trash_id desc)
  where restored_at is null;
create index app_trash_recent_item_idx on luxy_trash_private.items(owner_id,deleted_at desc,item_id desc)
  where phase='ready';
create or replace function public.luxy_studio_trash_list(p_owner_id uuid,p_after_id uuid default null,p_limit integer default 20)
returns jsonb language plpgsql stable security invoker set search_path='' set timezone='UTC' as $$
declare
  access_result text:=luxy_trash_private.owner_status(p_owner_id);
  page_size integer:=least(40,greatest(1,coalesce(p_limit,20)));
  cursor_time timestamptz;
  page jsonb;
  next_id uuid;
begin
  if access_result<>'ok' then return jsonb_build_object('status',access_result); end if;
  if p_after_id is not null then
    select deleted_at into cursor_time from luxy_trash_private.entries
      where owner_id=p_owner_id and trash_id=p_after_id;
  end if;
  select coalesce(jsonb_agg(luxy_trash_private.receipt(e)||jsonb_build_object('label',e.label)
    order by e.deleted_at desc,e.trash_id desc),'[]') into page from (
    select * from luxy_trash_private.entries where owner_id=p_owner_id and restored_at is null
      and expires_at>statement_timestamp() and (p_after_id is null or (deleted_at,trash_id)<(cursor_time,p_after_id))
    order by deleted_at desc,trash_id desc limit page_size+1
  ) e;
  if jsonb_array_length(page)>page_size then
    page:=page-page_size;
    next_id:=(page->-1->>'trashId')::uuid;
  end if;
  return jsonb_build_object('status','ok','items',page,'nextCursor',next_id);
end;
$$;

create or replace function public.luxy_trash_list(p_owner_id uuid,p_after_id uuid default null,p_limit integer default 20)
returns jsonb language plpgsql stable security invoker set search_path='' set timezone='UTC' as $$
declare
  access_result text:=luxy_trash_private.owner_status(p_owner_id);
  page_size integer:=least(40,greatest(1,coalesce(p_limit,20)));
  cursor_time timestamptz;
  page jsonb;
  next_id uuid;
begin
  if access_result<>'ok' then return jsonb_build_object('status',access_result); end if;
  if p_after_id is not null then
    select deleted_at into cursor_time from luxy_trash_private.items
      where owner_id=p_owner_id and item_id=p_after_id;
  end if;
  select coalesce(jsonb_agg(luxy_trash_private.item_receipt(e)||jsonb_build_object('label',e.label)
    order by e.deleted_at desc,e.item_id desc),'[]') into page from (
    select * from luxy_trash_private.items where owner_id=p_owner_id and phase='ready'
      and expires_at>statement_timestamp() and (p_after_id is null or (deleted_at,item_id)<(cursor_time,p_after_id))
    order by deleted_at desc,item_id desc limit page_size+1
  ) e;
  if jsonb_array_length(page)>page_size then
    page:=page-page_size;
    next_id:=(page->-1->>'itemId')::uuid;
  end if;
  return jsonb_build_object('status','ok','items',page,'nextCursor',next_id);
end;
$$;

notify pgrst, 'reload schema';
commit;

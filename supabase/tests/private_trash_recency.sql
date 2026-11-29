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
  own uuid:='11ab33cd-4000-4aa0-99b0-121231231233';
  old_id uuid:='fffffffe-0000-4000-8000-000000000001';
  recent_a uuid:='aaaaaaaa-0000-4000-8000-000000000001';
  recent_b uuid:='bbbbbbbb-0000-4000-8000-000000000001';
  id uuid; stamp timestamptz; page jsonb;
begin
  foreach id in array array[old_id,recent_a,recent_b] loop
    stamp:=statement_timestamp()-(case when id=old_id then interval '2 days' else interval '1 hour' end);
    insert into luxy_trash_private.items values(id,own,'ready','{}','{}','[]',sha256('fixture'::bytea),null,stamp,stamp+interval '7 days');
    insert into luxy_trash_private.entries(trash_id,conversation_id,owner_id,machine_id,digest,envelope,label,deleted_at,expires_at)
      values(id,gen_random_uuid(),own,gen_random_uuid(),sha256('fixture'::bytea),'{}','{}',stamp,stamp+interval '7 days');
  end loop;
  assert public.luxy_studio_trash_list(own,null,1)->>'nextCursor'=recent_b::text;
  assert public.luxy_trash_list(own,null,1)->>'nextCursor'=recent_b::text;
  update luxy_trash_private.entries set envelope=null,label=null,restored_at=now() where trash_id=recent_b;
  update luxy_trash_private.items set phase='restored',manifest=null,chunks=null,label=null where item_id=recent_b;
  page:=public.luxy_studio_trash_list(own,recent_b,2);
  assert page->'items'->0->>'trashId'=recent_a::text and page->'items'->1->>'trashId'=old_id::text and page->>'nextCursor' is null;
  page:=public.luxy_trash_list(own,recent_b,2);
  assert page->'items'->0->>'itemId'=recent_a::text and page->'items'->1->>'itemId'=old_id::text and page->>'nextCursor' is null;
  assert public.luxy_trash_list(own,gen_random_uuid(),1)->'items'='[]';
end;
$$;
rollback;

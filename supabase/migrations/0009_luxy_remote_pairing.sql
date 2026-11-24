-- F8-REMOTE-001.2. Se aplica por separado cuando el propietario autorice la base.
begin;

alter table public.remote_devices drop constraint remote_devices_kind_check,
  add constraint remote_devices_kind_check check (kind in ('desktop', 'android', 'web'));
alter table public.remote_pairing_codes drop constraint remote_pairing_codes_claimant_kind_check,
  add constraint remote_pairing_codes_claimant_kind_check check (claimant_kind in ('desktop', 'android', 'web'));

-- El gateway verifica la firma de ambas claves antes de llamar. El bloqueo
-- serializa aceptación, rechazo y creación del par para este código.
create function public.luxy_confirm_remote_pair(
  p_code text, p_host uuid, p_claimant text, p_side text, p_accepted boolean, p_fingerprint text
) returns jsonb language plpgsql security invoker set search_path = '' as $$
declare
  pairing public.remote_pairing_codes%rowtype;
  device uuid;
begin
  select * into pairing from public.remote_pairing_codes where code = p_code for update;
  if not found or pairing.host_device_id <> p_host
      or pairing.claimant_public_key is distinct from p_claimant
      or pairing.claimant_kind is null or pairing.state <> 'claimed'
      or p_side not in ('host', 'claimant') then
    return jsonb_build_object('state', 'wrong_state');
  end if;
  if pairing.expires_at <= clock_timestamp() then
    return jsonb_build_object('state', 'expired');
  end if;
  if not p_accepted then
    update public.remote_pairing_codes set state = 'rejected', resolved_at = clock_timestamp() where code = p_code;
    return jsonb_build_object('state', 'rejected');
  end if;

  pairing.host_confirmed := pairing.host_confirmed or p_side = 'host';
  pairing.claimant_confirmed := pairing.claimant_confirmed or p_side = 'claimant';
  if pairing.host_confirmed and pairing.claimant_confirmed then
    insert into public.remote_devices (name, kind, public_key, fingerprint, peer_device_id)
      values (pairing.claimant_name, pairing.claimant_kind, p_claimant, p_fingerprint, p_host)
      on conflict do nothing returning id into device;
    if device is null then return jsonb_build_object('state', 'already_paired'); end if;
    update public.remote_pairing_codes set state = 'confirmed', resolved_at = clock_timestamp(),
      host_confirmed = true, claimant_confirmed = true where code = p_code;
    return jsonb_build_object('state', 'confirmed', 'deviceId', device);
  end if;

  update public.remote_pairing_codes set host_confirmed = pairing.host_confirmed,
    claimant_confirmed = pairing.claimant_confirmed where code = p_code;
  return jsonb_build_object('state', 'claimed');
end;
$$;

revoke all on function public.luxy_confirm_remote_pair(text, uuid, text, text, boolean, text)
  from public, anon, authenticated;
grant execute on function public.luxy_confirm_remote_pair(text, uuid, text, text, boolean, text)
  to service_role;

commit;

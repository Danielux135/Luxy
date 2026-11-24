-- Permisos de Remote para proyectos con distintos privilegios por defecto.
-- Se conservan las políticas RLS y los objetos de las migraciones anteriores.
begin;

revoke all on table public.remote_devices, public.remote_pairing_codes,
  public.remote_auth_nonces, public.remote_sessions, public.remote_audit
  from public, anon, authenticated;
revoke all on sequence public.remote_audit_id_seq from public, anon, authenticated;
revoke all on function public.luxy_expire_pairing_codes(), public.luxy_purge_auth_nonces()
  from public, anon, authenticated;

grant usage on schema public to service_role;
grant select, insert, update on table public.remote_devices, public.remote_pairing_codes
  to service_role;
-- El alta atómica del nonce devuelve la fila insertada a PostgREST.
grant select, insert on table public.remote_auth_nonces to service_role;
grant insert on table public.remote_audit to service_role;
grant usage on sequence public.remote_audit_id_seq to service_role;
grant execute on function public.luxy_expire_pairing_codes(), public.luxy_purge_auth_nonces()
  to service_role;

commit;

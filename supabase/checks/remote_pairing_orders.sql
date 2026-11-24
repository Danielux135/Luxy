-- LA-078, sólo en el proyecto de pruebas. Ejercita la RPC de 0009 como
-- service_role con datos ficticios. El flujo de firmas y la pantalla de
-- comparación se prueban por separado en Luxy. Ejecutar el bloque completo.
begin;
set local role service_role;
do $comprobar$
declare
  host_id uuid;
  clave_host text := gen_random_uuid()::text;
  clave_par text;
  codigo text;
  primero text;
  segundo text;
  resultado jsonb;
begin
  insert into public.remote_devices (name, kind, public_key, fingerprint)
    values ('Prueba LA-078', 'desktop', clave_host, clave_host) returning id into host_id;
  foreach primero in array array['host', 'claimant'] loop
    segundo := case primero when 'host' then 'claimant' else 'host' end;
    clave_par := gen_random_uuid()::text;
    loop
      codigo := lpad(floor(random() * 100000000)::int::text, 8, '0');
      insert into public.remote_pairing_codes
        (code, host_device_id, state, claimant_public_key, claimant_kind, claimant_name, expires_at)
        values (codigo, host_id, 'claimed', clave_par, 'web', 'Visor de prueba', now() + interval '3 minutes')
        on conflict (code) do nothing;
      exit when found;
    end loop;
    resultado := public.luxy_confirm_remote_pair(codigo, host_id, clave_par, primero, true, clave_par);
    if resultado->>'state' is distinct from 'claimed' or exists
      (select 1 from public.remote_devices where public_key = clave_par) then
      raise exception 'LA-078: fallo tras la primera confirmación (%)', primero;
    end if;
    resultado := public.luxy_confirm_remote_pair(codigo, host_id, clave_par, segundo, true, clave_par);
    if resultado->>'state' is distinct from 'confirmed' or not exists
      (select 1 from public.remote_devices where id = (resultado->>'deviceId')::uuid
        and public_key = clave_par and peer_device_id = host_id and kind = 'web') then
      raise exception 'LA-078: fallo tras la segunda confirmación (%)', segundo;
    end if;
  end loop;
end;
$comprobar$;
select 'ambos órdenes correctos' as resultado;
rollback;

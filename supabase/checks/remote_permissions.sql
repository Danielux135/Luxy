-- LA-078. Sólo lee catálogos. Devuelve el nombre de la comprobación y un booleano.
-- Un objeto ausente debe dar false, igual que un permiso incorrecto.
with objetos(nombre) as (
  values ('remote_devices'), ('remote_pairing_codes'), ('remote_auth_nonces'),
         ('remote_sessions'), ('remote_audit')
), tablas as (
  select nombre, to_regclass('public.' || nombre) as oid from objetos
), funciones as (
  select firma, to_regprocedure('public.' || firma) as oid
  from (values ('luxy_confirm_remote_pair(text,uuid,text,text,boolean,text)'),
               ('luxy_expire_pairing_codes()'), ('luxy_purge_auth_nonces()')) f(firma)
), secuencia as (
  select to_regclass('public.remote_audit_id_seq') as oid
), clientes(rol) as (values ('anon'), ('authenticated')),
requeridos(nombre, permiso) as (
  values ('remote_devices', 'SELECT'), ('remote_devices', 'INSERT'), ('remote_devices', 'UPDATE'),
         ('remote_pairing_codes', 'SELECT'), ('remote_pairing_codes', 'INSERT'), ('remote_pairing_codes', 'UPDATE'),
         ('remote_auth_nonces', 'SELECT'), ('remote_auth_nonces', 'INSERT'), ('remote_audit', 'INSERT')
), resultados(comprobacion, correcto) as (
  select 'RLS ' || t.nombre, c.relkind = 'r' and c.relrowsecurity
  from tablas t left join pg_class c on c.oid = t.oid
  union all
  select rol || ' sin acceso a ' || nombre,
    not has_table_privilege(rol, oid, 'SELECT,INSERT,UPDATE,DELETE,TRUNCATE,REFERENCES,TRIGGER')
    and not has_any_column_privilege(rol, oid, 'SELECT,INSERT,UPDATE,REFERENCES')
    and case when current_setting('server_version_num')::int >= 170000
      then not has_table_privilege(rol, oid, 'MAINTAIN') else true end
  from clientes cross join tablas
  union all
  select 'service_role ' || permiso || ' ' || nombre, has_table_privilege('service_role', oid, permiso)
  from requeridos join tablas using (nombre)
  union all
  select 'service_role USAGE esquema', has_schema_privilege('service_role','public','USAGE')
  union all
  select 'service_role USAGE secuencia', has_sequence_privilege('service_role', oid, 'USAGE') from secuencia
  union all
  select rol || ' sin acceso a secuencia', not has_sequence_privilege(rol, oid, 'USAGE,SELECT,UPDATE')
  from clientes cross join secuencia
  union all
  select rol || ' sin ejecutar ' || firma, not has_function_privilege(rol, oid, 'EXECUTE')
  from clientes cross join funciones
  union all
  select 'service_role EXECUTE ' || firma, has_function_privilege('service_role', oid, 'EXECUTE')
  from funciones
)
select comprobacion, coalesce(correcto, false) as correcto
from resultados order by comprobacion;

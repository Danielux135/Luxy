begin;

-- la papelera personal sustituye el borrado irreversible también para los clientes anteriores
revoke execute on function public.luxy_delete_studio_conversation(uuid, uuid, text)
  from public, anon, authenticated, service_role;

commit;

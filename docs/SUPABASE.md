# Configuración de Supabase

Supabase es el estado compartido de Luxy: la cola de trabajos, los leases, los
eventos de progreso y la auditoría de aprobaciones.

## 1. Crear el proyecto

1. Entra en [supabase.com](https://supabase.com) y crea un proyecto.
2. El plan gratuito sobra para un uso personal.
3. Elige una región cercana: reduce la latencia del polling.

## 2. Aplicar las migraciones

**SQL Editor → New query**, y ejecuta **en este orden**:

1. `supabase/migrations/0001_luxy_initial_schema.sql`
2. `supabase/migrations/0002_luxy_job_claim.sql`
3. `supabase/migrations/0003_luxy_model_registry.sql`
4. `supabase/migrations/0005_luxy_studio_jobs.sql`
5. `supabase/migrations/0006_luxy_service_role_grants.sql`
6. `supabase/migrations/0011_studio_conversation_delete.sql` y
   `0012_disable_permanent_studio_delete.sql` conservan la marca que bloquea
   los envíos tardíos y retiran el permiso del antiguo borrado permanente.
7. `supabase/migrations/0013_studio_private_trash.sql` incorpora la papelera
   personal del historial. Aplícala antes de publicar el gateway con papelera.
8. `supabase/migrations/0014_private_content_trash.sql` crea el índice de objetos
   personales y el bucket privado `luxy-private-trash` para los adjuntos cifrados.
9. `0015_synced_vault_trash.sql` pone en cuarentena las filas cifradas de hilos y
   medios de Privado y reserva sus objetos. Los equipos retiran sus copias de la
   vista al recibir los cambios autenticados. El proceso de limpieza conserva
   las miniaturas a las que todavía apunta otro medio.
10. `0016_private_trash_recency.sql` ordena ambos historiales por fecha de eliminación
    y usa el identificador como desempate para continuar la paginación.
11. `0017_synced_vault_memory_trash.sql` retira los sobres de memoria de los
    turnos comprendidos en cada borrado. Cada recibo conserva sus propios
    intervalos. Los turnos y las memorias posteriores siguen disponibles.

Para Luxy Remote, LA-078 requiere comprobar `0004_luxy_remote.sql` y probar después
`0009_luxy_remote_pairing.sql`, que serializa las confirmaciones por código. No hace falta aplicarla para Studio. La aplicación nunca ejecuta estas
migraciones automáticamente.

### Propietario de la papelera de Luxy

En el despliegue del 29/11/2026 había una cuenta registrada y activa. Se fijó una sola vez su identificador. En cualquier equipo actualizado, esa persona puede entrar con la misma cuenta y desbloquear su bóveda con contraseña o clave de recuperación. La apertura rápida de Windows por sí sola no autoriza la papelera. Crear otra cuenta conserva los datos de la primera. Sustituirla por una cuenta nueva, incluso con el mismo correo, o perder el acceso a la llave original impide abrir lo que estaba cifrado para ella. Una futura transferencia de propiedad requerirá una migración explícita con la llave original.

Los elementos caducan 168 horas después de entrar. A partir de ese instante el servicio rechaza consultas y restauraciones. La limpieza de registros y objetos físicos se ejecuta en segundo plano con reintentos. El plazo describe la recuperación que ofrece Luxy. Las políticas de respaldos del proveedor se administran por separado.

La instalación admite varias cuentas de Privado. Un administrador vincula
explícitamente la papelera a la cuenta elegida mediante su identificador estable
de `public.vault_users`. La autorización requiere su sesión de Privado. Añadir
cuentas conserva la vinculación existente. Una instalación nueva devuelve
`unconfigured` hasta que el administrador configure el propietario. El rol del
gateway solo puede leer la vinculación.

Para aprovisionar una instalación nueva, verifica la cuenta destinataria y usa
esta sentencia con su UUID como parámetro en una conexión administrativa.

```sql
update luxy_trash_private.owner o set user_id=u.id
from public.vault_users u
where o.singleton and o.user_id is null and not u.disabled and u.id=$1::uuid;
```

Al enviar un hilo a la papelera, el servidor verifica su máquina de origen
y calcula una huella de todos sus turnos, eventos, aprobaciones y referencias
de consumo. Studio cifra la instantánea y la etiqueta con la clave de Privado.
El servidor comprueba la huella de nuevo y realiza el traslado en una sola
transacción. Las instantáneas de más de 8 MiB permanecen en el historial.
La tabla de consumo mantiene las estadísticas mientras el hilo está en la
papelera. Restaurar recupera los mismos identificadores, relaciones y estado de
archivo. El plazo termina 168 horas después del traslado según el reloj de la
base. El cron elimina los sobres caducados por lotes.

Para los demás contenidos, Studio cifra el manifiesto, la etiqueta y cada
fragmento en la bóveda personal. Los trozos de hasta 4 MiB más 32 bytes de
cifrado se suben al bucket dedicado con claves opacas e inmutables. Confirmar el
traslado coteja los tamaños de todos los fragmentos contra los registros de
Storage. Un envío incompleto conserva el original y su preparación vence a las
24 horas. El plazo de siete días empieza cuando se confirma el traslado. Para
cerrar una restauración hace falta la prueba aleatoria que viaja dentro del
manifiesto cifrado. El cron retira los objetos con la API de Storage, incluidos
los fragmentos que quedaron huérfanos; al vencer, la base deja únicamente el
identificador aleatorio necesario para ignorar reintentos tardíos.

> **Antes de aplicarlas a tu proyecto real, pruébalas en uno de pruebas.**
> No se han ejecutado contra un Postgres real durante el desarrollo (ver
> "Limitación conocida" abajo).

Comprueba que quedó todo:

```sql
select table_name
  from information_schema.tables
 where table_schema = 'public'
 order by table_name;
```

Esperado: `approvals`, `job_events`, `jobs`, `machine_tokens`, `machines`,
`provider_usage`, `telegram_updates`, `telegram_users`.

Comprueba las funciones:

```sql
select routine_name
  from information_schema.routines
 where routine_schema = 'public' and routine_name like 'luxy%';
```

Esperado: `luxy_claim_job`, `luxy_renew_lease`, `luxy_expire_leases`,
`luxy_request_cancel`.

Comprueba que RLS está activo:

```sql
select tablename, rowsecurity
  from pg_tables
 where schemaname = 'public';
```

Todas deben tener `rowsecurity = true`.

## 3. Obtener las credenciales

**Settings → API**:

| Campo          | Variable                    | Dónde va                            |
| -------------- | --------------------------- | ----------------------------------- |
| Project URL    | `SUPABASE_URL`              | secret de Cloudflare                |
| `service_role` | `SUPABASE_SERVICE_ROLE_KEY` | secret de Cloudflare **y solo ahí** |

> La `service_role` omite RLS por completo. **Nunca** debe estar en tus
> ordenadores, ni en el repositorio, ni en `config.json`. El agente local no la
> necesita: habla con el gateway, no con Supabase.

La clave `anon` no se usa en absoluto: las migraciones le revocan todo permiso.

## 4. Modelo de datos

### telegram_updates

Idempotencia. `update_id` es clave primaria, así que un reenvío de Telegram no
puede lanzar el mismo trabajo dos veces.

### telegram_users

Lista blanca y **máquina preferida** de cada usuario.

### machines

Una fila por instalación de Luxy. `name` es único y es como te refieres a ella
(`/use casa`). `capabilities` guarda qué herramientas hay instaladas de verdad;
`projects` los alias configurados.

### machine_tokens

**Solo el hash SHA-256.** No hay ninguna columna con el token en claro. Soporta
caducidad (`expires_at`) y revocación (`revoked_at`). Registrar de nuevo una
máquina revoca sus tokens anteriores.

### jobs

La cola. `created_via` distingue `telegram`, `studio` y `mobile`; los ids de
Telegram son nulos para Studio/Mobile y siguen siendo obligatorios para trabajos
de Telegram. Estados:

```
queued → claimed → running → completed
                           → failed
                           → cancelled
                           → interrupted
waiting_for_machine   (esperando que elijas máquina)
waiting_for_approval  (esperando commit/descarte/push)
```

### job_events

Progreso incremental. `unique (job_id, sequence)` hace idempotente el reenvío
desde la cola local del agente.

### approvals

Auditoría. Cada commit, descarte o push queda registrado con quién lo aprobó y
cuándo.

### provider_usage

Tokens y coste estimado de las APIs HTTP.

## 5. La reclamación atómica

Es la pieza clave para que **dos máquinas nunca ejecuten el mismo trabajo**:

```sql
select j.id into v_job_id
  from public.jobs j
 where ...
 order by j.priority desc, j.created_at asc
 limit 1
   for update skip locked;
```

`FOR UPDATE SKIP LOCKED` hace que, si dos máquinas llaman a la vez, la segunda
**salte** la fila bloqueada por la primera en lugar de esperar. La exclusión la
garantiza Postgres, no el código de la aplicación.

La función también:

- ignora máquinas deshabilitadas,
- respeta `target_machine_id` cuando está fijado,
- exige que la máquina tenga el proyecto y sepa ejecutar el proveedor,
- ignora trabajos con cancelación solicitada,
- **solo** recupera leases caducados si `started_at is null`.

Esa última condición es deliberada: si el trabajo ya empezó, pudo dejar cambios
sin guardar en el worktree de esa máquina, así que **no se reasigna solo**.

## 6. Barrido de leases

`luxy_expire_leases()` la llama el cron del Worker cada minuto:

- `claimed` + `started_at is null` + lease caducado → vuelve a `queued`.
- Ya empezado + lease caducado → `interrupted`, y **se conservan los cambios**.

Puedes ejecutarla a mano:

```sql
select * from public.luxy_expire_leases();
```

## 7. Consultas útiles

```sql
-- trabajos activos
select short_id, status, provider, project_alias, created_at
  from jobs
 where status not in ('completed','failed','cancelled','interrupted')
 order by created_at desc;

-- maquinas y su ultimo contacto
select name, enabled, last_seen_at, now() - last_seen_at as hace
  from machines order by name;

-- consumo de APIs de los ultimos 7 dias
select provider, sum(input_tokens) as entrada, sum(output_tokens) as salida,
       round(sum(estimated_cost), 4) as coste
  from provider_usage
 where created_at > now() - interval '7 days'
 group by provider;

-- auditoria de aprobaciones
select a.action, a.status, a.resolved_at, j.short_id
  from approvals a join jobs j on j.id = a.job_id
 order by a.requested_at desc limit 20;
```

## 8. Mantenimiento

Los updates y eventos antiguos se pueden podar sin riesgo:

```sql
delete from telegram_updates where received_at < now() - interval '30 days';

delete from job_events
 where job_id in (
   select id from jobs
    where completed_at < now() - interval '30 days'
 );
```

**No borres** `jobs` con worktrees vivos: perderías la referencia a cambios sin
guardar.

## 9. Crear una migración nueva

1. Crea `supabase/migrations/000N_descripcion.sql` con el siguiente número.
2. **Nunca modifiques una migración ya aplicada.** Son acumulativas.
3. Mantén RLS activo y no concedas permisos a `anon` ni `authenticated`.
4. Ejecuta `npm test`: `migrations.test.ts` comprueba estas invariantes.
5. Pruébala en un proyecto de pruebas antes que en el real.

## Verificación

`0001`, `0002` y `0003` se han contrastado en el Supabase personal conectado.
`0005` todavía requiere probarse primero en un proyecto de pruebas antes de
aplicarla al real. La suite estructural (`packages/shared/src/migrations.test.ts`)
verifica:

- delimitadores `$$` y paréntesis equilibrados,
- que existan todas las tablas, índices y funciones,
- que RLS esté activo en todas las tablas,
- que `anon` y `authenticated` no tengan permisos,
- que el token solo se guarde como hash,
- que la reclamación use `FOR UPDATE SKIP LOCKED` y `limit 1`,
- que solo recupere leases con `started_at is null`,
- que no haya ningún secreto real en el SQL.

Aun así, **ejecútalas primero en un proyecto de Supabase de pruebas**.

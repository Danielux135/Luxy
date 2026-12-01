# U-INFRA-01 · Migraciones SQL, scripts de Windows y configuración de la raíz

> **Foto desactualizada el 2026-12-01 (`D-121`).** Los numeros de linea de esta unidad son
> anteriores a `OPS-SONDEO-001`, que reparte la presencia de la maquina entre el claim y el
> control y deja el latido como respaldo. **Las citas de linea de este archivo hay que volver a
> localizarlas**; los invariantes y las descripciones si estan actualizados. Regenera la unidad
> antes de una revision a fondo: `docs/REVISION-CODEX.md` §5.

Orden: 6 de 43 (tramo 1). Modo: informe en `supabase/migrations/`; arreglos en los scripts y la configuración. Esfuerzo: max.
Los números de línea son de `main` en `80848e4`; el código de esta unidad no cambia desde `5bde157`.

## Archivos a leer enteros, de la primera a la última línea (2.103 líneas: SQL 1.367, `scripts/` 503, raíz 233)

| Archivo | Líneas | Comentarios |
|---|---:|---:|
| supabase/migrations/0001_luxy_initial_schema.sql | 264 | 17 % |
| supabase/migrations/0002_luxy_job_claim.sql | 238 | 20 % |
| supabase/migrations/0003_luxy_model_registry.sql | 61 | 54 % |
| supabase/migrations/0004_luxy_remote.sql | 237 | 35 % |
| supabase/migrations/0005_luxy_studio_jobs.sql | 162 | 10 % |
| supabase/migrations/0006_luxy_service_role_grants.sql | 20 | 0 % |
| supabase/migrations/0007_luxy_vault.sql | 325 | 37 % |
| supabase/migrations/0008_luxy_vault_media_bucket.sql | 60 | 75 % |
| scripts/setup-machine.ps1 | 115 | 17 % |
| scripts/start-luxy.ps1 | 97 | 19 % |
| scripts/start-luxy.cmd | 93 | 11 % |
| scripts/install-autostart.ps1 | 148 | 28 % |
| scripts/uninstall-autostart.ps1 | 50 | 30 % |
| deploy-gateway.bat | 86 | 0 % |
| rebuild-luxy.bat | 23 | 0 % |
| rebuild-and-start-luxy.bat | 14 | 0 % |
| start-luxy.bat | 35 | 0 % |
| eslint.config.js | 63 | 13 % |
| vitest.config.ts | 12 | 8 % |

## Qué hace
Las ocho migraciones definen en el Postgres de Supabase la cola de trabajos con su reclamación atómica y sus leases (0001, 0002 y 0005), la separación entre familia y modelo (0003), Luxy Remote, en pausa (0004), los permisos de `service_role` (0006), la bóveda con cuentas (0007) y el bucket privado de sus medios (0008): RLS en todas las tablas, ninguna política y permisos solo para `service_role`. Los cinco scripts de `scripts/` configuran, arrancan, autoarrancan y retiran el agente suelto, el que corre sin Studio; los cuatro `.bat` de la raíz despliegan el gateway y reconstruyen o abren Studio; `eslint.config.js` y `vitest.config.ts` configuran el lint y las pruebas de todo el monorepo.

**Modo, en detalle.** Ninguna de las ocho migraciones se edita, ni siquiera un comentario. Un hallazgo del SQL propone un cambio de documentación (`docs/SUPABASE.md`, `supabase/CLAUDE.md`), con `aplazar_por` null; o una migración nueva, sin número, con `aplazar_por` "migración nueva con autorización de Daniel"; o un cambio en el código que llama al SQL. Los scripts y la configuración van en modo arreglos.

## Decisiones que mandan aquí (de DECISIONS.md lee solo la sección de cada una)
- **D-014**: no modificar `0005` ni `0006` ni aplicar migraciones durante la estabilización; toda migración futura exige plan, prueba estructural, entorno de prueba y autorización. Que lo nuevo vaya en una migración nueva con el siguiente número lo dicen `CLAUDE.md` («Migraciones») y `supabase/CLAUDE.md` (regla 2).
- **D-017**: el enum `luxy_job_status` no se toca; el final detallado viaja en `responseOutcome`, dentro del resultado y de la metadata, y una respuesta parcial se guarda como `completed`.
- **D-007**: las conversaciones reutilizan trabajos, eventos y metadata, sin tabla propia; una migración nueva tiene que justificarse con una limitación demostrada.
- **D-002**: Studio es la interfaz principal; Telegram queda para órdenes rápidas, avisos y respaldo; Luxy Remote (0004) se conserva pausado.
- **D-045**: con varias personas, la propiedad de un registro de la bóveda es por usuario (`owner_user_id`) y no por `vault_id`; 0007 se corrigió en vez de parchearse con otra migración porque aún no se había ejecutado.
- **D-049**: la clave de recuperación usa a propósito el coste mínimo de Argon2id que admite la validación (t=1, m=8 MiB, p=1), y una restricción de la migración impide que sus dos hashes de acceso coincidan.
- **D-050**: los bytes de los medios van a un bucket privado de Supabase Storage, sin políticas; solo `service_role` llega a un objeto, siempre a través del gateway, que autoriza con `vault_media`; todo objeto es `application/octet-stream`; tope de 90 MB por objeto (`VAULT_MAX_OBJECT_BYTES`) por el límite del cuerpo de una petición a un Worker.
- **D-110** (F1): sin migración, porque todo cabe en `vault_records`, `vault_media` y el bucket de 0007 y 0008, que ya están aplicados; no hay ningún Supabase de pruebas (`luxy-studio-test` es el real); desde `VAULT_FACT_SEQUENCE_BASE` (1e9) las secuencias son de los hechos de F2; el gateway anuncia `VAULT_OBJECT_MAX_BYTES` (50.000.000 por defecto) bajo los 90 MiB del protocolo.
- **D-006**: la suite automatizada usa mocks; las pruebas reales de proveedor son manuales, explícitas y separadas.
- **`docs/decisions/0001-luxy-architecture.md`, decisión 3** (64-90): Postgres es la cola y el Worker su único cliente, con `service_role`; `FOR UPDATE SKIP LOCKED` da la exclusión mutua; Cloudflare KV (consistencia eventual) y Durable Objects se descartaron.

## Reglas del repositorio que lo fijan
- `supabase/CLAUDE.md`: las migraciones son acumulativas y se aplican por número; una aplicada no se modifica; RLS activo en todas las tablas; nada para `anon` ni `authenticated` sin una razón escrita en el propio SQL. La reclamación conserva `limit 1`, `FOR UPDATE SKIP LOCKED`, `cancel_requested_at is null`, `m.enabled`, `target_machine_id` nulo o igual a la máquina, `provider = any(...)` y `project_alias = any(...)`, y recupera un lease caducado SOLO con `started_at is null` (43-50); lo empezado pasa a `interrupted` y espera una decisión del usuario (52-61); `machine_tokens` guarda solo `token_hash` (63-69); cancelar no borra y ninguna migración lleva `delete from` sobre datos de trabajo (71-76). Convenciones: `create table if not exists`, `create or replace function`, y `security definer` con `set search_path = public` (17-24).
- `CLAUDE.md`, «Leases y presencia»: la presencia la escriben el claim y el control, con el latido ya solo de respaldo a su ritmo de siempre, máquina desconectada a los 45 s, lease de 120 s; un `claimed` sin empezar vuelve a la cola y lo ya empezado pasa a `interrupted` y no se reasigna. Es «la regla más importante del sistema».
- `CLAUDE.md`, «Un tipo de trabajo»: un estado nuevo exige `JOB_STATUSES`, el enum en una migración nueva y revisar `luxy_claim_job` y `luxy_expire_leases`.
- `CLAUDE.md`, «Reglas obligatorias», Operaciones: no desplegar servicios externos ni aplicar migraciones contra producción sin autorización.
- `CLAUDE.md`, «Consola en Windows», regla 6: lo que corre Daniel es PowerShell 5.1, sin `&&`; `pwsh` 7 no es el shell por defecto; la política es `Restricted`, así que `npx` falla y se usan los atajos `node_modules\.bin\*.cmd`. De ahí (no lo dice la regla, se deduce) que un `.ps1` que se cambie tenga que seguir funcionando en PowerShell 5.1: nada de `&&`, `||`, `??` ni ternario.
- `CLAUDE.md`, «Configuración por máquina»: la configuración vive en `%APPDATA%\Luxy\config.json`, fuera del repositorio; nunca se versionan rutas locales ni rutas absolutas del equipo de nadie.
- `CLAUDE.md`, «Git worktrees»: los worktrees con cambios no se borran sin aprobación explícita.
- `CLAUDE.md`, «Código»: nunca `child_process.exec` ni `shell: true` con contenido no confiable; siempre `spawn` con ejecutable y argumentos separados.
- `CLAUDE.md`, «Pruebas sin consumir tokens»: `npm test` nunca llama a una API real; `git` y `node` sí se ejecutan de verdad.

## Trampas (parecen fallos y son deliberadas)
1. Ninguna de las ocho migraciones se edita, ni un comentario ni una cabecera desfasada, tampoco 0004 aunque no conste aplicada: lo que esté mal va a la documentación o a una migración nueva.
2. 0005 vuelve a definir entera `luxy_claim_job` (54-142) y 0002 conserva la suya (24-114): no es una duplicación que se limpie, porque las migraciones son acumulativas. 0005 hace `drop function` y después `create`, porque cambia el tipo devuelto y `CREATE OR REPLACE` no lo permite (50-52).
3. Ninguna condición de `luxy_claim_job` es «simplificable»: la lista está en `supabase/CLAUDE.md` (43-50) y el porqué, en 0002 (6-23 y 72-77).
4. `luxy_expire_leases` (0002:149-199): lo ya empezado pasa a `interrupted` y NUNCA vuelve a la cola, aunque parezca que «se pierde el trabajo», porque la máquina pudo dejar cambios en el worktree (152-154).
5. `luxy_request_cancel` (0002:201-232) no borra nada: marca `cancel_requested_at` y, si ninguna máquina lo había cogido, lo pasa a `cancelled` (217-225). `migrations.test.ts` acota la búsqueda de `delete from` al cuerpo de esa función a propósito (271-283): los `delete` de 0004 (171) y 0007 (311) son limpiezas, no datos de trabajo.
6. 0005 revoca EXECUTE también a PUBLIC (144-153): PostgreSQL concede EXECUTE a PUBLIC por defecto, y `anon` y `authenticated` lo heredan (144-145). No se «simplifica» quitando `public`.
7. `jobs_provider_check` (0003:27-29) valida por forma y no por lista cerrada, para no necesitar una migración por cada modelo nuevo (3-12); `jobs_model_check` (0005:40-48) admite `:` y `/` por los espacios de nombres de los identificadores.
8. `jobs_telegram_identity_check` (0005:24-35): un trabajo de Telegram exige los dos ids, y uno de Studio o Mobile no lleva ninguno, para que nadie guarde un id suelto que parezca una identidad válida.
9. Ninguna migración crea una política. RLS activo y sin políticas deja todo denegado salvo para `service_role`, que omite RLS (0001:240-243, 0007:235-237, 0008:13-17). `force row level security` en `machine_tokens` y `telegram_users` (0001:254-256) y en las cinco `vault_*` (0007:227-233).
10. 0007 no tiene ninguna columna donde quepa contenido en claro (10-13): no hay `title`, `prompt`, `mime_type` ni `output_url`, y lo fija una prueba (`migrations.test.ts` 144-154). El correo (41-43 y 80-82) identifica la cuenta.
11. El `unique` de `vault_media` es por `(owner_user_id, object_key)` y no global (0007:210-212), para que dos personas no puedan descubrir que comparten un archivo.
12. `vault_users_argon2_sane` y `vault_users_recovery_argon2_sane` (0007:92-103) repiten los límites de `assertArgon2Params` (`packages/vault-crypto/src/kdf.ts` 83-93), y la recuperación usa el mínimo a propósito (D-049). `vault_users_recovery_distinct` (89-91) impide que las dos puertas compartan hash.
13. `turn_count` lo mantiene un trigger y no el gateway, para que el recuento cuadre aunque una subida se reintente o llegue desordenada (0007:252-257).
14. 0008 no pone al bucket tope de tamaño ni lista de tipos: todo es `application/octet-stream` y el tope lo impone el gateway, que puede dar un mensaje útil (30-33). El `do $$` que lanza si `storage.objects` no tiene RLS (48-60) es una aserción, no código muerto.
15. 0004 es Luxy Remote, en pausa (D-002), y contrato reservado: no se borra como muerto. La clave primaria es `(device_id, nonce)` y no el nonce a secas (151-154); las dos confirmaciones hacen falta (83-86); y el índice único de `fingerprint` es el «cinturón» del de `public_key` (51-63).
16. `start-luxy.cmd` repite a `start-luxy.ps1` a propósito: con la política `Restricted` un `.ps1` no se ejecuta, y el `.cmd` no depende de ella (`docs/SETUP_WINDOWS.md` 254-261; README, «Inicio manual»). No se fusionan ni se borra el `.cmd`.
17. `install-autostart.ps1`: el autoarranque nunca se activa al instalar, solo al ejecutar este script (6-7); por defecto, al iniciar sesión, solo con corriente, sin tope de tiempo y sin segunda instancia de la tarea (9-12 y 108-119).
18. `uninstall-autostart.ps1` solo quita la tarea: no borra la configuración, los logs ni los worktrees (6-7 y 43-46).
19. `deploy-gateway.bat` despliega desde la plantilla versionada `apps/gateway/wrangler.toml.example`, que copia a `.wrangler-manual.toml` y borra al acabar, al cancelar o al fallar (8-9, 41, 50, 62, 73 y 82), y no desde un `wrangler.toml` local. Con `check` solo hace el dry-run (49-54); sin él, pide escribir DESPLEGAR (60-67) y despliega con `--keep-vars`, que conserva las variables remotas (58 y 70). En esta revisión no se ejecuta nunca.
20. `start-luxy.bat` vacía `ELECTRON_RUN_AS_NODE` antes de lanzar Electron (7): con esa variable puesta, Electron arranca como Node (`.claude/skills/abrir-luxy/SKILL.md` 90-92 y 136).

## Ya conocido (no lo reportes como nuevo)
- Las cabeceras de estado de 0004 (4, «NO EJECUTADA»), 0005 (5) y 0007 (8, «preparada, NO aplicada automaticamente») no dicen el estado real: 0007 y 0008 están aplicadas (D-110, punto 1), y 0005 lo parece, porque el gateway escribe `created_via` en cada trabajo (`apps/gateway/src/repository.ts`, `createJob`) y la base real tiene esa columna (LA-015, fuera de esta copia), aunque su estado no conste registrado (punto siguiente). Está apuntado en el plan de esta revisión (fuera de esta copia) como desfase documental que corrige Claude; la migración no se toca.
- El estado aplicado de 0001 a 0006 en el Supabase real no está registrado, y un documento de estado (fuera de esta copia) pide no inferirlo. De 0004 no hay ningún registro.
- La validación es estructural: estas migraciones no se han ejecutado contra un Postgres de desarrollo (`migrations.test.ts` 1-6; `supabase/CLAUDE.md` 110-112) y no existe un Supabase de pruebas (D-110, punto 1).
- D-050: borrar una conversación borra sus filas en cascada, pero deja huérfanos sus objetos del almacén; la limpieza no existe todavía.
- D-110, «Lo que queda abierto»: un archivo que supera el tope real de Storage se vuelve a subir en cada pasada antes de recibir el 413, y que el plan gratuito limite a 50 MB por archivo es un dato externo sin comprobar.
- Que un usuario no pueda leer los registros de otro, la autorización por `owner_user_id`, no se ha probado con una segunda cuenta real (LA-033, fuera de esta copia).
- `docs/ENGANCHE-DISENO.md` (§9 y paso E30) ya apunta que las pruebas de bóveda de `migrations.test.ts` miran solo la primera migración que contiene `vault` en el nombre.
- `docs/ENGANCHE-DISENO.md`, paso E82: `deploy-gateway.bat` compila lo que haya en disco, y por eso ese paso pide desplegar solo desde un árbol limpio en el commit de la versión.
- Con la política `Restricted` los `.ps1` no arrancan sin cambiarla (`docs/SETUP_WINDOWS.md` 254-261); por eso existe el `.cmd`.

## Trabajo en curso que la toca
- **SEG-SYNC-001 F1** (copia de turnos y medios de la bóveda): construida; falta desplegar el gateway y probarla en vivo (fuera de esta copia). Un cambio en `deploy-gateway.bat` lleva `aplazar_por` "SEG-SYNC-001 F1".
- **SEG-SYNC-001 F2** (lo demás y el segundo ordenador): diseñada sin migración y sin empezar; meterá sus hechos en `vault_records` desde la secuencia 1e9 (D-110, punto 4). Lo que toque `vault_records`, `turn_count` o su trigger lleva `aplazar_por` "SEG-SYNC-001 F2".
- **F33-ENGANCHE-001, la parte del servidor**: diseñada, sin construir y a la espera de SEG-SYNC-001, con una segunda vuelta del diseño pendiente. Su plan (`docs/ENGANCHE-DISENO.md` §3.4 y paso E30) prevé `0009_luxy_vault_conversation_events.sql` y amplía `migrations.test.ts`. Si propones una migración nueva, no le pongas número; si toca esa tabla o esas pruebas, `aplazar_por` "F33-ENGANCHE-001".
- F41 está aparcado y no toca estos archivos.

## Pistas (contesta cada una: confirmada, refutada o no_concluyente, con cita)
- **P1, limpiezas.** Tres funciones dicen cómo se las llama: `luxy_purge_auth_nonces` (0004:160), `luxy_expire_pairing_codes` (0004:196-202) y `luxy_expire_vault_sessions` (0007:295-301). ¿Quién las llama en `apps/`? El cron está en `apps/gateway/src/index.ts` (271-295) y en `apps/gateway/wrangler.toml.example` (56-61). Si nadie las llama, ¿qué crece sin tope, qué cubre ya el gateway por su cuenta, y qué pasaría al llamar desde el cron a una función de una migración que no conste aplicada?
- **P2, EXECUTE en 0004.** ¿A qué roles revoca 0004 sus dos funciones `security definer` (236-237)? Compáralo con lo que explica 0005 (144-145) y con lo que hace 0007 (319-322). Si 0004 se aplicara tal cual, ¿qué roles podrían ejecutarlas y sobre qué filas actúan?
- **P3, lo que espera elección.** Telegram crea un trabajo `waiting_for_machine` cuando hay varias máquinas y ninguna preferida, con el comentario «no entra en la cola hasta que el usuario elija maquina» (`apps/gateway/src/handlers/commands.ts` 504-516), y `docs/SUPABASE.md` (111) lo llama «esperando que elijas máquina». ¿Puede reclamarlo `luxy_claim_job` (0005:94-113) antes de que el usuario elija? Si puede, ¿qué ve el usuario al pulsar su botón (`callbacks.ts` 83-89)? La carrera de esa elección la mira U-GW-02; aquí, lo que dice el SQL.
- **P4, lo que vuelve a la cola.** Cuando `luxy_expire_leases` devuelve a `queued` un trabajo sin empezar (0002:167-179), ¿qué queda en `target_machine_id` después de lo que escribió la reclamación (0005:119-125), y qué máquinas pueden reclamarlo luego? Si ese trabajo tenía la cancelación pedida mientras estaba `claimed` (0002:215-228), ¿en qué estado acaba tras el barrido, con el filtro de 0005:97, y qué lo saca de ahí? Son funciones que no se tocan sin una decisión nueva: si hay algo, va en informe.
- **P5, el trigger de `turn_count`.** `luxy_touch_vault_conversation` (0007:258-293) se dispara por cada fila insertada o borrada. ¿Cuánto trabajo hace una subida de N registros, y un borrado en cascada de una conversación? ¿Qué contará cuando F2 meta sus hechos en `vault_records` (D-110, punto 4), y quién lee ese número (`apps/gateway/src/repository.ts` 896, `packages/shared/src/vault-sync-v2.ts` 234)?
- **P6, índices repetidos.** En 0001 y en 0007, ¿hay índices que repiten el que ya crea una restricción `unique` o una clave primaria sobre las mismas columnas? Si los hay, ¿qué prueba exige alguno (`migrations.test.ts` 292-304) y qué cuestan en cada escritura?
- **P7, la documentación de las migraciones.** ¿Qué migraciones manda aplicar `docs/SUPABASE.md` (12-23) y qué dice de su verificación (221-237)? ¿Le basta eso a un Supabase nuevo para el gateway de hoy, que usa las tablas de 0007, el bucket de 0008 y los permisos de 0006? Y 0006, sin cabecera ni comentarios: ¿qué tablas cubre y cuáles de las demás migraciones quedan fuera de ella?
- **P8, lo que miran las pruebas.** Las pruebas de la reclamación (`migrations.test.ts` 215-254) cortan el SQL desde el primer `luxy_claim_job` hasta el primer `luxy_renew_lease`: ¿qué texto queda dentro, y cubre la `luxy_claim_job` que manda hoy? ¿Están las tablas de 0004 en la lista de RLS (103-124)? ¿Qué regla de `supabase/CLAUDE.md` o qué trampa de esta ficha no tiene prueba?
- **P9, el agente suelto.** Studio lanza su propio agente (`apps/desktop/src/main/agent-controller.ts` 1-5). ¿Qué impide que a la vez corra el de `start-luxy.ps1`, `start-luxy.cmd` o la tarea de `install-autostart.ps1`, con la misma configuración de máquina, y qué pasaría? Con `-Trigger Startup`, ¿con qué cuenta corre la tarea (98-101), qué `%APPDATA%` ve el agente (`apps/agent/src/paths.ts` 5-11) y cuál comprueba el script (58)? ¿Casa la descripción de la tarea (135) con D-002?
- **P10, los dos arranques.** ¿Compilan `start-luxy.ps1` (60-69) y `start-luxy.cmd` (48-60) en los mismos casos? ¿Qué versión de Node exige cada uno (ps1 39-45, cmd 24-32) frente a `engines` de `package.json` (7-9)? Y las órdenes que sus mensajes mandan escribir (`start-luxy.ps1`:79, `start-luxy.cmd`:69, `install-autostart.ps1`:61, `uninstall-autostart.ps1`:49): ¿funcionan tal cual en el PowerShell 5.1 con política `Restricted` de la regla 6?
- **P11, rutas.** ¿A qué carpeta apunta la reserva de `start-luxy.bat` (11), y casa con «Configuración por máquina» y con lo que promete el README de los atajos, que «calculan su propia ubicación»? El `describe` de `packages/shared/src/docs.test.ts` (205) promete en su título «rutas personales»: ¿qué prueba suya las mira, y qué archivos de esta unidad entran en su lista (206-219)?
- **P12, la configuración.** En `eslint.config.js`, ¿qué hace cumplir hoy la «prohibicion dura» del comentario de 36, que va encima de `'no-restricted-imports': 'off'` (37)? Si propones una regla, ¿qué usos legítimos tendría que admitir (`CLAUDE.md`, «Riesgos y decisiones conocidas», punto 2)? ¿A qué archivos versionados se aplica el bloque `files: ['**/*.js']` (57-62)? En `vitest.config.ts`, ¿es cierto sin matices el comentario de 3 para todo lo que recoge el `include` de 6? Mira `test:live` en `package.json` (22).
- **P13, duplicación.** El informe de knip no nombra ningún archivo de esta unidad, y jscpd no midió ninguno (ni el SQL, ni los `.ps1`, `.cmd` y `.bat`, ni los dos de configuración). A mano: ¿qué se repite entre los cuatro `.bat`, entre `setup-machine.ps1` y `start-luxy.ps1`, o entre `install-autostart.ps1` y `start-luxy.ps1`, y qué merece unirse sin chocar con la trampa 16?
- **P14, comentarios.** Densidad: 0008, 75 %; 0003, 54 %; 0007, 37 %; 0004, 35 %; 0002, 20 %; 0001, 17 %; 0005, 10 %; 0006 y los cuatro `.bat`, 0 %. ¿Cuáles repiten el código y cuáles ya no dicen la verdad? En el SQL no se tocan: lo que encuentres va a documentación. ¿Le falta a algún `.bat` el porqué de una línea que no se entiende sola?

## Contexto que puedes consultar (no hace falta leerlo entero)
- `packages/shared/src/migrations.test.ts` (343) y `packages/shared/src/docs.test.ts` (318; los scripts, en 78-90 y 205-219): son de U-SHARED-01, pero aquí puedes proponer las pruebas que falten sobre estos archivos.
- `supabase/CLAUDE.md` (118), `docs/SUPABASE.md` (237), `docs/SETUP_WINDOWS.md` (276), `docs/CLOUDFLARE.md` y, del `README.md`, §16 «Inicio manual» y §17 «Autoarranque opcional».
- `apps/gateway/src/index.ts` (`scheduled`, 271-295) y `apps/gateway/src/repository.ts` (`expireLeases`, 448-452; `createJob`, ≈255; `listVaultConversationsRaw`, ≈890): U-GW-01. `apps/gateway/src/handlers/commands.ts` (504-537) y `callbacks.ts` (`handleMachinePick`, 58-102): U-GW-02. `apps/gateway/src/handlers/remote.ts` (caducidad del código de emparejamiento, ≈436): U-GW-04.
- `apps/gateway/wrangler.toml.example` (61; la copia `deploy-gateway.bat`) y el `package.json` de la raíz (`lint`, `test`, `test:live`, `check` y `engines`).
- `apps/agent/src/paths.ts` (41; U-AGENT-06), la cabecera de `apps/desktop/src/main/agent-controller.ts` (DM-09), `packages/vault-crypto/src/kdf.ts` (`assertArgon2Params`, 83-93; U-CRYPTO-01) y `apps/agent/src/providers/live.test.ts` (U-AGENT-03).
- `docs/ENGANCHE-DISENO.md`: §3.4 (la migración prevista), §9 y los pasos E30 y E80-E82 (las pruebas de la 0009, el ensayo fuera de producción y el despliegue).
- `docs/decisions/0001-luxy-architecture.md`, decisión 3 (64-90).

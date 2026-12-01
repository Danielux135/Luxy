# U-GW-01 · La cola y la API de las máquinas: reclamación, leases, eventos, finales y aprobaciones, con el cliente de Supabase y el repositorio entero

> **Foto desactualizada el 2026-12-01 (`D-121`).** Los numeros de linea de esta unidad son
> anteriores a `OPS-SONDEO-001`, que reparte la presencia de la maquina entre el claim y el
> control y deja el latido como respaldo. **Las citas de linea de este archivo hay que volver a
> localizarlas**; los invariantes y las descripciones si estan actualizados. Regenera la unidad
> antes de una revision a fondo: `docs/REVISION-CODEX.md` §5.

Orden: 3 de 43 (tramo 1). Modo: arreglos. Esfuerzo: max.
Los números de línea son de `main` en `80848e4`; el código de esta unidad no cambió desde `3ae1890` hasta `OPS-SONDEO-001` (2026-12-01).

## Archivos a leer enteros, de la primera a la última línea (4.818 líneas: código 2.975, pruebas 1.843)

| Archivo | Líneas | Comentarios |
|---|---:|---:|
| apps/gateway/src/index.ts | 295 | 11 % |
| apps/gateway/src/router.ts | 81 | 12 % |
| apps/gateway/src/env.ts | 115 | 13 % |
| apps/gateway/src/logger.ts | 55 | 7 % |
| apps/gateway/src/auth.ts | 142 | 14 % |
| apps/gateway/src/ratelimit.ts | 106 | 21 % |
| apps/gateway/src/supabase.ts | 254 | 20 % |
| apps/gateway/src/handlers/api.ts | 866 | 12 % |
| apps/gateway/src/repository.ts | 1.061 | 13 % |
| apps/gateway/src/repository.test.ts | 176 | 7 % |
| apps/gateway/src/auth.test.ts | 241 | 2 % |
| apps/gateway/src/gateway.test.ts | 322 | 8 % |
| apps/gateway/src/handlers/approval-complete.test.ts | 129 | 0 % |
| apps/gateway/src/handlers/attachment.test.ts | 125 | 10 % |
| apps/gateway/src/handlers/cancelled-events.test.ts | 184 | 0 % |
| apps/gateway/src/handlers/claim.test.ts | 107 | 12 % |
| apps/gateway/src/handlers/final-outcome.test.ts | 461 | 3 % |
| apps/gateway/src/handlers/lease.test.ts | 98 | 12 % |

`repository.ts` y `repository.test.ts` se revisan enteros aquí, también su parte de la bóveda (repository.ts 642-1.061 y repository.test.ts 77-176). Los bloques de Telegram de `gateway.test.ts` (94-157 y 264-322) prueban `telegram.ts`, que es de U-GW-02: se revisan aquí como pruebas.

## Qué hace
El Worker atiende a las máquinas en `handlers/api.ts`: alta, heartbeat, reclamación, control (cancelación y renovación del lease), eventos, los tres finales (completado, fallido y cancelado), adjuntos y aprobaciones. Guarda la cola en Supabase con un cliente PostgREST propio (`supabase.ts`) y un repositorio (`repository.ts`) que también mueve las filas cifradas de la bóveda: cuentas, sesiones, turnos y medios de la sincronización v2, autorizados siempre por `owner_user_id`. `index.ts` declara todas las rutas del gateway, construye las dependencias en cada petición, convierte un error no controlado en un 500 sin detalle y lanza cada dos minutos el barrido de leases (`scheduled`). `router.ts`, `env.ts`, `logger.ts`, `auth.ts` y `ratelimit.ts` son el armazón.

## Decisiones que mandan aquí (de DECISIONS.md lee solo la sección de cada una)
- **D-005**: las tareas que pueden escribir trabajan en un worktree; aplicar crea un commit aislado solo tras confirmación; descartar elimina el worktree solo tras confirmación; push con dos confirmaciones y `allowPush: true`. Aquí el gateway guarda y sirve las aprobaciones, con su marca `confirmedTwice` (api.ts:739-740), y la máquina las ejecuta.
- **D-007**: las conversaciones reutilizan trabajos, eventos y metadata, sin tabla propia; una migración nueva tiene que justificarse con una limitación demostrada.
- **D-012** y **D-017**: Luxy distingue seis finales (completado, truncado, interrumpido, timeout, cancelado y fallo) y una salida parcial no se pierde. El final viaja en `responseOutcome`, dentro del resultado y de la metadata, y el enum `luxy_job_status` no se toca: una respuesta parcial se guarda `completed` con su motivo al lado, y ninguna pantalla puede leer `completed` como «respuesta entera».
- **D-013** (aceptada para diseñar): una web, un documento o un bloque grande no va en `resultSummary` ni en la memoria; debe existir una ruta de artefacto con límites y procedencia. Aquí solo se guarda la referencia que manda el agente (api.ts:439-441).
- **D-014** y `CLAUDE.md` («Migraciones»): una migración aplicada no se modifica; una nueva exige plan, prueba estructural, entorno de prueba y autorización. No hay Supabase de pruebas (D-110, punto 1).
- **D-020**: en una tarea, `summary` es un resumen que va a Telegram (hasta 4.000 caracteres); en una conversación es la respuesta entera (hasta 120.000). Si aun así no cabe, se avisa con un evento y se marca `summaryTruncated`. La tarjeta de Telegram se recorta al pintarla, no al guardar.
- **D-024**, **D-027** y **D-028**: el gateway solo puntúa una evaluación con `responseOutcome: completed`, un modelo efectivo y un snapshot que siga coincidiendo con el catálogo; lo demás queda `not_scored`. Cancelarla la deja `not_scored` con `responseOutcome: cancelled` y conserva el parcial, también si no había texto; un fallo antes de una respuesta válida la deja `not_scored` con `responseOutcome: failed`. Ninguno de los dos es un suspenso.
- **D-036**: `projectAlias` llega a PostgREST antes del límite y del desplazamiento (`listJobs`).
- **D-045** y **D-048**: la propiedad de la bóveda es por usuario y la decide el gateway por el usuario de la sesión; el `vaultId` agrupa y no autoriza. En `repository.ts`, el filtro por `owner_user_id` es la autorización de todas las lecturas (885-888).
- **D-050**: los bytes de los medios van a un bucket privado, pero quien autoriza una descarga es la tabla `vault_media`, no cómo se construye la ruta del objeto.
- **D-110**: sincronización v2 sin migración (el servidor solo hace INSERT, SELECT y DELETE). Desde `VAULT_FACT_SEQUENCE_BASE` (1e9) el rango es de los hechos de F2: la subida de turnos lo rechaza y las lecturas lo filtran. Nada remoto pisa nada local: la misma secuencia con otro `recordId` congela la conversación en «dos versiones», sin borrar nada. Las lecturas se reenvían sin analizar, y las páginas siguen hasta llegar vacías porque PostgREST recorta a 1.000 filas sin avisar.
- `docs/decisions/0001-luxy-architecture.md`: decisión 2 (el agente sondea con un ritmo adaptativo cuyo suelo son 2 s y solo hace conexiones salientes), decisión 3 (Supabase guarda trabajos, leases, eventos y la auditoría de qué se aprobó y cuándo; el Worker es su único cliente, y la exclusión mutua la da Postgres con `FOR UPDATE SKIP LOCKED`) y decisión 6 (cada máquina tiene solo un token propio, guardado como hash, que se revoca desde el gateway).

## Reglas del repositorio que lo fijan
- `apps/gateway/CLAUDE.md`: el gateway no ejecuta código local (nada de `child_process` ni `node:fs`) y es un Worker (solo APIs web; el estado en memoria no persiste entre isolates); una máquina solo toca sus propios trabajos (`job.claimedBy === machine.id`); un update de Telegram se registra con `registerUpdate` antes de procesar nada; quien llama no ve una traza ni el cuerpo crudo de un error de Supabase; al cerrar un trabajo, primero `updateJob` y después Telegram; el límite de peticiones es por isolate y no se arregla con más estado en memoria.
- `CLAUDE.md`, «Leases y presencia»: la presencia la escribe el propio sondeo —la reclamación y el control la anotan antes de su trabajo— y el latido queda como respaldo, desconectada a los 45 s, lease de 120 s renovado al enviar eventos; un trabajo `claimed` sin `started_at` vuelve a la cola y uno ya empezado pasa a `interrupted` y no se reasigna. Es «la regla más importante del sistema»: si se toca la reclamación, no se rompe.
- `supabase/CLAUDE.md`: la reclamación sigue siendo atómica; cancelar no borra nada; `machine_tokens` guarda solo el hash del token.
- `CLAUDE.md`, «Errores y logs» y «Código»: clases de error por dominio, mensajes que dicen qué hacer, logs JSON de una línea que pasan por `redact()`, nunca una traza al cliente HTTP, y Zod en toda entrada externa (aquí, `readBody`).
- `CLAUDE.md`, «Pruebas sin consumir tokens»: Supabase se prueba con un cliente falso, y `npm test` nunca llama a una API real.

## Trampas (parecen fallos y son deliberadas)
1. `handleJobControl` (api.ts 265-303) renueva el lease con `?renewLease`, un entero de 30 a 3.600, y solo si el trabajo está `claimed` o `running` (286-296): un modelo callado cuatro minutos dejaba caducar el lease y el barrido interrumpía un trabajo vivo (274-283). Lo fija lease.test.ts (62-98).
2. El PRIMER evento pone `running` y `started_at` (api.ts 333-336), no la reclamación: `started_at` es lo que separa «vuelve a la cola» de «interrumpido» (`CLAUDE.md`, «Leases y presencia»; `supabase/CLAUDE.md`, «La condición started_at is null»).
3. Con el trabajo ya en un estado terminal, `handleJobEvents` responde `ok` e `ignored` sin guardar (api.ts 324-329): un evento tardío no devuelve a `running` un trabajo cancelado (cancelled-events.test.ts 26-70).
4. `terminalResponse` (api.ts 62-80): repetir el mismo final da `duplicate`; un final que llega después de una cancelación confirmada también, porque un 409 haría que el agente lo reintentase para siempre; y sobre `interrupted` gana el resultado de la máquina dueña, porque `interrupted` es una conclusión provisional del barrido. Lo fijan final-outcome.test.ts 112-137 y 453-461.
5. La comprobación `job.claimedBy !== machine.id` se repite en cada handler (api.ts 272, 322, 390, 530, 608, 699, 763 y 785). Es la regla de `apps/gateway/CLAUDE.md`: llevarla a un ayudante vale; quitarla de uno, no.
6. `handleJobCancelled` guarda `partialText` como `result_summary` con estado `cancelled` (api.ts 612-630): pararla no puede costar lo ya generado (su comentario lo ata a D-017; D-027 lo pide para las evaluaciones).
7. `evaluateModelEvaluationCompletion` se llama también al fallar, con la salida vacía (api.ts 538-544), y al cancelar, con el parcial (619-625): así una evaluación queda `not_scored` y nunca suspensa (D-027, D-028; final-outcome.test.ts 325 y cancelled-events.test.ts 150).
8. `handleClaim` copia el adjunto de la metadata a un campo propio (api.ts 246-249 y 254-259): sin él el agente recibía `null` y /image_edit volvía a pedir la foto. Un adjunto corrupto da `null` sin romper la reclamación (claim.test.ts).
9. `lastEditAt` (api.ts 309-311) y los limitadores (ratelimit.ts 1-6 y 67-96) viven en memoria del isolate y son aproximados a propósito: la exactitud exigiría un Durable Object.
10. `handleApprovalComplete` (api.ts 774-829): que `ok` no cambie el estado del trabajo es deliberado; `waiting_for_approval` describe el tránsito, no el resultado (815-816), y el resultado va en `studioDecision` (797-813) y en la aprobación (approval-complete.test.ts 93-110, que lo fija con `ok: true`).
11. `listPendingApprovalsForMachine` filtra `approved` (repository.ts 545), y `completeApproval` la pasa a `expired` si la máquina la ejecutó bien y a `rejected` si no (605-618): `approved` es «lista para ejecutar» y `expired`, «consumida»; la fila se conserva para auditarla y no vuelve a salir en el sondeo (599-604). El filtro por máquina vive en el repositorio para que ninguna ruta lo olvide (529-534). Lo fija repository.test.ts 32-75.
12. `finishConversationCancellation` (repository.ts 368-390) filtra por estados activos para no pisar una respuesta que terminó en paralelo.
13. `appendEvents` (repository.ts 462-487) usa `insertIfAbsent` por `(job_id, sequence)`: el reenvío de la cola local del agente es idempotente.
14. `deliverFinalMessage` (api.ts 831-859) edita y, si falla, envía un mensaje nuevo; si también falla, solo registra: el resultado ya está guardado antes y `/job <id>` lo recupera (`apps/gateway/CLAUDE.md`, «El resultado final no se pierde»).
15. `supabase.ts` no usa el SDK a propósito (1-2). `insertIfAbsent` (147-165) dice si la fila era nueva e `insertIgnoringDuplicates` (167-189) devuelve las filas nuevas: no son intercambiables. `SupabaseError.from` lee el código del cuerpo ENTERO antes de recortarlo a 500 caracteres, porque recortado podría no ser JSON y el 409 dejaría de reconocerse (35-44). `delete()` se niega a borrar sin filtros (199-209).
16. `index.ts` manda el detalle de un `SupabaseError` solo al log, con `supabaseHost` para distinguir «la columna no existe» de «no es el proyecto que creía» (249-268; se usó así en LA-015, fuera de esta copia). `/health` responde sin la configuración completa (221-230).
17. `luxy_expire_leases`, la función que lanza `scheduled()` (index.ts 271-294), devuelve a la cola lo reclamado y sin empezar e interrumpe lo empezado, sin reasignarlo nunca. Es la regla de `CLAUDE.md`, «Leases y presencia», y su SQL es de U-INFRA-01.
18. `hashToken` (auth.ts 23-30) es SHA-256 sin sal: hashea un token aleatorio de 256 bits (`generateMachineToken`, 32-40), no una contraseña. `docs/SECURITY.md` («Autenticación y autorización») fija que los tokens de máquina se guardan solo como hash SHA-256. D-039 no habla de este token, pero aplica el mismo criterio en la bóveda: Argon2id solo para la contraseña, que tiene poca entropía; lo que ya es aleatorio va sin él.
19. `VAULT_OBJECT_MAX_BYTES` se recorta a `VAULT_MAX_OBJECT_BYTES`, 90 MiB, lo diga quien lo diga (env.ts 48-53): por encima ya no cabe en el cuerpo de una petición a un Worker.
20. El enrutador propio, sin framework, es deliberado (router.ts 1-2), y PUT existe solo para los bytes de un objeto de la bóveda (36-45).
21. Volver a registrar una máquina revoca sus tokens anteriores (api.ts 122-125).
22. En la sincronización, ninguna operación del repositorio se traga un error (repository.ts 744-750): la v1 convertía un 409 o un 500 en «0 guardados» y dejó de subir sin avisar (SEG-SYNC-001). Un fallo sube como `SupabaseError`.
23. `insertVaultRecords` (repository.ts 814-838) es un INSERT plano, sin `on_conflict` ni `ignore-duplicates`: el lote entra entero o no entra. Convertirlo en upsert mezclaría en silencio el lote con otra versión de la conversación. Lo fija repository.test.ts 127-139.
24. `classifyVaultRecords` (repository.ts 840-883) explica el choque registro a registro, sin reintentar: las secuencias se miran en la conversación, que ya se comprobó que es del usuario, y los ids, solo entre los suyos.
25. Los `*Raw` del repositorio (885-888) y `selectRaw` (supabase.ts 119-137) no analizan la respuesta: son sobres cifrados que ya llegan con la forma del contrato por los alias de PostgREST. `listVaultManifestRaw` usa `and` porque la clave `sequence` no se puede repetir en los filtros (918-919), y `fetchVaultRecordsRaw` repite el filtro del rango aunque el esquema ya lo impida (940-942).
26. `findVaultMediaObject` (repository.ts 965-985) valida `^[0-9a-f]{32}$` antes de meter la clave en un `or=`, y autoriza tanto el original como la miniatura (repository.test.ts 169-175).
27. `ensureVaultConversation` puede devolver `foreign` porque la clave primaria es global (repository.ts 761-781; repository.test.ts 161-167), e `insertVaultMedia` ignora el duplicado por `(owner_user_id, object_key)` pero comprueba que sea ESE `mediaId`; un 23505 es `conflict` (987-1032; repository.test.ts 151-159).
28. `vaultConversationHoldsFacts` (repository.ts 783-800) mira ya en F1 el rango de los hechos: deja la frontera puesta antes de que existan.

## Ya conocido (no lo reportes como nuevo)
- El límite de peticiones y el freno de ediciones son por isolate y aproximados (trampa 9): riesgo aceptado (`CLAUDE.md`, «Riesgos», 1; `docs/decisions/0001`, «Limitaciones», 1).
- `envSchema` exige las variables de Telegram (env.ts 36-39) aunque solo se use Studio (LA-010, parcial, fuera de esta copia).
- El sondeo del agente llega a unas 1.800 reclamaciones por hora y máquina mientras hay actividad, y en reposo el ritmo adaptativo las espacia hasta el techo que marca `offlineAfterSeconds`: es la decisión 2 de `0001` y se ajusta en la configuración de cada máquina (LA-012, fuera de esta copia, que lo da por correcto).
- `npm test` valida las migraciones solo por estructura, y no hay Supabase de pruebas: `luxy-studio-test` es el real (`CLAUDE.md`, «Riesgos», 3; D-110, punto 1). La cola y sus funciones SQL no tienen ninguna prueba contra un Postgres.
- La barrera contra dos evaluaciones activas a la vez consulta los trabajos activos antes de crear, y no es un bloqueo transaccional (D-026, D-030).
- Que una cuenta no pueda leer lo de otra (los filtros por `owner_user_id`) solo está probado con dobles, y nunca se han sincronizado dos equipos (LA-033, fuera de esta copia).

## Trabajo en curso que la toca
- **SEG-SYNC-001, F1** (`3ae1890`, el commit que tocó `index.ts`, `env.ts`, `supabase.ts`, `repository.ts` y `repository.test.ts`; el bloque está fuera de esta copia): construida, sin desplegar ni probar en vivo. Un hallazgo que cambie lo que F1 añadió aquí (las rutas v2 de la sincronización en `index.ts`, el tope de env.ts 48-53, y en `supabase.ts` `selectRaw`, `insertIgnoringDuplicates` y el código de `SupabaseError`) lleva `aplazar_por: "SEG-SYNC-001 F1"`; si toca la parte de la bóveda de `repository.ts`, lleva el de F2 (abajo), que va después. El resto de los lotes del gateway también espera a esa prueba, pero ese orden lo lleva Claude: un hallazgo no lleva `aplazar_por` solo por estar en el gateway. El despliegue de un lote lo autoriza Daniel aparte.
- **SEG-SYNC-001, F2** (diseñada, sin empezar): tocará la parte de la bóveda de `repository.ts` (papelera de 30 días, hechos en el rango desde `VAULT_FACT_SEQUENCE_BASE`, borrar la memoria en los dos ordenadores) y quiere que el trabajo de fondo de los dos ordenadores no se pise, reclamándolo antes de hacerlo o comprobando los hechos; cómo, no está decidido. Un hallazgo que cambie esa parte del repositorio, o cómo se reparte el trabajo de fondo de la bóveda entre equipos, lleva `aplazar_por: "SEG-SYNC-001 F2"`. La reclamación de trabajos de la cola (`claimJob`, `handleClaim`) no es eso.
- F41 está aparcado y no toca estos archivos.

## Pistas (contesta cada una: confirmada, refutada o no_concluyente, con cita)
- **P1, escrituras que se cruzan.** ¿Qué pasa cuando dos escrituras del mismo trabajo se solapan? Escriben la metadata `mergeJobMetadata` (repository.ts 392-396), al que llaman webhook.ts:173, studio.ts:343, 387 y 456 y api.ts:799, y los tres finales (api.ts 421-422, 554-555 y 634-635); escriben el estado los tres finales y el primer evento (api.ts 333-336), con `updateJob` (repository.ts 362-366). ¿Puede perderse un campo de la metadata? ¿Puede un final o un primer evento pisar un `cancelled` que escribió `finishConversationCancellation` (repository.ts 375-390) entre la lectura y la escritura?
- **P2, aprobaciones pendientes.** ¿Cuántas lecturas a Supabase hace una consulta de aprobaciones pendientes con N aprobadas (repository.ts 535-563 y api.ts 722-747)? ¿Puede una máquina dejar de ver las suyas por las de otra? [Respondida por D-121: podía, porque el tope se aplicaba antes de descartar las de otras máquinas; ahora el filtro por máquina viaja en la consulta de trabajos y son dos consultas en total.]
- **P3, `createJob`.** ¿Qué errores trata como colisión de `short_id` (repository.ts 268-291)? ¿Distingue `SupabaseError` esos casos (supabase.ts 5-33)? Y si el insert no devuelve fila, ¿qué hace el bucle?
- **P4, parámetros de ruta.** ¿Qué responde el Worker cuando un parámetro de ruta viene mal codificado (router.ts 63-64), o cuando un `jobId` no es un UUID y llega a `getJobById` (repository.ts 304-310)? Sigue el camino hasta index.ts 245-268.
- **P5, modelo efectivo.** `effectiveModel` se calcula en api.ts 395-398, 534-537 y 615-618. Compara qué escribe cada final en la columna `model` (419, 550-552 y 631-633). ¿Escriben lo mismo? Si no, ¿es deliberado? ¿Qué pide D-024 del modelo efectivo?
- **P6, el estado tras una aprobación.** El comentario de api.ts 815-816 dice que el trabajo vuelve «a su estado terminal original». ¿Qué escribe la línea 817? ¿Desde qué estados se puede crear una aprobación (studio.ts 414-416, callbacks.ts 156-176 y 233-238)?
- **P7, el cron.** ¿Qué funciones SQL dicen en su comentario que las llama el cron (por ejemplo, supabase/migrations/0007_luxy_vault.sql 295-301)? ¿Las llama `scheduled()` (index.ts 271-294)?
- **P8, `summaryTruncated`.** Lo trae el contrato del final (schemas.ts 609-610) y lo rellena el agente (apps/agent/src/job-runner.ts ≈1164). ¿Qué hace con él `handleJobComplete` (api.ts 381-516)? ¿Lo pide D-020?
- **P9, cron sin configuración.** Con la configuración rota, ¿qué registra `scheduled()` (index.ts 276-284) y qué registra `fetch` en el mismo caso (234-243)?
- **P10, código sin uso (knip).** ¿Se usan, en `apps/` o `packages/` y también en pruebas, `resetEditThrottle` (api.ts:862), `resetLimiters` (ratelimit.ts:99) e `isNull` (supabase.ts:253)? ¿Y fuera de su archivo `envSchema` (env.ts:35), `ValidatedEnv` (env.ts:56), el reexporte de `ProviderId` (api.ts:866), `RateLimitResult` (ratelimit.ts:8), `RouteHandler` (router.ts:4), `SelectOptions` (supabase.ts:60), `LogLevel` (logger.ts:4) y `LogFields` (logger.ts:8)? Si nadie reinicia `lastEditAt` ni los limitadores, ¿pueden compartir estado las pruebas de un mismo archivo? ¿Hay filtros escritos a mano que ya tienen ayudante en supabase.ts 246-254?
- **P11, un clon con el agente (jscpd).** apps/gateway/src/logger.ts 33-47 y apps/agent/src/logger.ts 110-125 (16 líneas). ¿Es la misma lógica? ¿Puede ir a `@luxy/shared` (que no hace E/S, `packages/shared/CLAUDE.md`) o se queda así?
- **P12, pruebas.** El doble `fakeDb()` aparece en approval-complete.test.ts:10, attachment.test.ts:19, cancelled-events.test.ts:9, claim.test.ts:26, final-outcome.test.ts:9 y lease.test.ts:19, y en studio.test.ts:40 (U-GW-02). ¿Es la misma idea escrita varias veces? ¿Qué métodos de `repository.ts` se prueban contra `FakeSupabase` (aquí y en vault.test.ts y vault-sync-v2.test.ts) y cuáles solo a través de repositorios falsos escritos a mano? ¿Qué prueba ejercita `scheduled()` y `expireLeases`?
- **P13, diseño.** ¿Quién importa `json`, `errorResponse` y `readBody` de api.ts, y conviene que vivan en un módulo propio, junto al `json` de remote.ts:39? `repository.ts` lleva la cola (1-641) y la bóveda (642-1.061), y api.ts:42 dice que las tablas de control remoto van en otro repositorio «por ciclo de vida propio»: ¿vale el mismo criterio para la bóveda, sin cambiar la conducta? Si propones partir, di qué sale y en qué orden.
- **P14, comentarios y documentación.** ¿Describe el separador de api.ts 683-685 la función que tiene debajo? ¿Dice la verdad el JSDoc de `insertIfAbsent` (supabase.ts 147-151) sobre dónde se usa? ¿Y ratelimit.ts 84-92 sobre qué endpoints no llevan sesión? ¿Hace el `beforeEach` de gateway.test.ts 217-219 lo que dice su comentario? ¿Dónde manda `apps/gateway/CLAUDE.md` («Añadir un endpoint», paso 5) poner las pruebas de un endpoint, y dónde están las de api.ts? El 14 % de las líneas de código son comentario (405 de 2.975): ¿cuáles repiten el código o ya no dicen la verdad? jscpd no midió las pruebas ni `repository.ts`.

## Contexto que puedes consultar (no hace falta leerlo entero)
- `supabase/migrations/0002_luxy_job_claim.sql` (`luxy_claim_job` ≈24, `luxy_renew_lease` ≈121, `luxy_expire_leases` ≈157, `luxy_request_cancel` ≈206), `0005_luxy_studio_jobs.sql` (`luxy_claim_job` ≈54) y `0007_luxy_vault.sql` (las tablas `vault_*` y `luxy_expire_vault_sessions` ≈302); son de U-INFRA-01 y no se modifican.
- `packages/shared/src/schemas.ts` (`claimRequestSchema` ≈127, `jobEventsRequestSchema` ≈166, `jobCompleteRequestSchema` ≈599, `jobFailRequestSchema` ≈687, `jobCancelledRequestSchema` ≈697), `constants.ts` (`JOB_STATUSES` ≈31, `TERMINAL_JOB_STATUSES` ≈44, `MAX_TELEGRAM_SUMMARY_CHARS` ≈219) e `ids.ts` (`generateShortId` ≈11), de U-SHARED-01; `models/evaluation-results.ts` (`evaluateModelEvaluationCompletion` ≈70), de U-SHARED-03; `vault-sync-v2.ts` (`VAULT_FACT_SEQUENCE_BASE` ≈35), de U-SHARED-05; `vault.ts` (`VAULT_MAX_OBJECT_BYTES` ≈379); y `redact.ts` (`redact`, `redactDeep`), de U-SHARED-04.
- Quién usa esta unidad: `handlers/studio.ts`, `webhook.ts`, `commands.ts` y `callbacks.ts` (U-GW-02); `handlers/vault.ts`, `vault-sync-v2.ts`, `vault-auth.ts`, `object-store.ts` y `fake-supabase.fixture.ts`, que importa repository.test.ts (U-GW-03); `remote-repository.ts` y `handlers/remote.ts` (U-GW-04). El otro lado de la API es `apps/agent/src/gateway-client.ts` con `event-queue.ts` (U-AGENT-06).
- `apps/gateway/CLAUDE.md`, `supabase/CLAUDE.md`, `docs/decisions/0001-luxy-architecture.md` y `apps/gateway/wrangler.toml.example` (el cron, ≈60).

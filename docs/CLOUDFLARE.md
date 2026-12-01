# Configuración de Cloudflare

El Worker es la **única** pieza pública de Luxy. Recibe los webhooks de Telegram
y expone la API privada que consultan tus ordenadores.

## Señalización de Luxy Remote

El gateway de Luxy emite un ticket opaco tras una petición POST firmada a
`/api/remote/signaling/ticket`. La firma cubre el destinatario y el cuerpo.
El gateway verifica la pareja y su estado en la base existente. El ticket
caduca, tiene un solo uso y viaja en el subprotocolo de WebSocket sobre TLS.
Al canjearlo para abrir el socket, el Worker vuelve a leer las dos identidades
en una sola consulta. Sólo si el par y su rol siguen vigentes entrega a la sala
una prueba interna de un uso. Una baja en la base impide aperturas nuevas.
Cada permiso de una sesión abierta dura como máximo 45 s desde el inicio de
la comprobación de los dos aparatos. La lectura de la base, el canje y la
entrega del acuse consumen parte de ese tiempo. El transporte intenta renovar
al 65 % del tiempo disponible. Sólo el acuse del permiso nuevo permite
continuar. Con 45 s disponibles, el primer intento llega a los 29,25 s. Eso
supone aproximadamente 123 solicitudes HTTP de renovación por hora y socket
continuamente abierto, más las aperturas y los buzones que permanezcan en uso.
El host corta localmente al vencer el permiso aunque se pierda el
contacto con el gateway. Al actualizar, los permisos del formato anterior
caducan y los aparatos deben obtener un ticket nuevo.
Una apertura válida añade una consulta de cuatro campos de las dos filas y
una llamada interna a la sala. El control no es una transacción entre la base
y el WebSocket. Una baja concurrente después de la lectura puede coincidir con
la apertura. Los sockets vigentes mantienen su límite de tiempo original.
En la sala se verifica quién envía, a qué pareja y sesión, el rol y el tipo de
mensaje. Las salas WebSocket sólo transportan señalización. Para el plan
Workers Free el binding `REMOTE_SIGNAL_ROOMS` usa una clase SQLite.
Consultar el ejemplo de Wrangler y LA-079 antes de desplegar. La migración
de clase Durable Object es distinta de la migración SQL del registro de pares.

### Buzón de alta de una credencial de corte

El POST firmado `/api/remote/enrollment/mailbox` usa `REMOTE_ENROLLMENT_MAILBOXES`, una clase SQLite separada. El Worker comprueba el par en el registro en cada petición. Cada buzón admite una oferta del host y una respuesta cifrada del controlador. Una respuesta repetida idéntica es idempotente y una diferente devuelve 409. La consulta deja de devolver la oferta a los dos minutos aunque se retrase la alarma. El host necesita su clave efímera y la confirmación de Daniel para completar el alta. Se conserva el plan Free. La sala de señalización y el buzón sólo se despliegan en LA-079. [Almacenamiento de Durable Objects](https://developers.cloudflare.com/durable-objects/api/sqlite-storage-api/) · [Alarmas](https://developers.cloudflare.com/durable-objects/api/alarms/)

### Peticiones previas de administración

`POST /api/remote/admin/requests` permite al controlador publicar o retirar una solicitud de reto y al host acusar su lectura. El gateway usa el binding del buzón con un espacio de claves separado por finalidad y par. Comprueba la relación de ambos aparatos en cada petición. Cada aviso dura dos minutos. Las cancelaciones se mantienen por identificador para evitar que un envío atrasado vuelva a aparecer. El acuse se verifica en el visor con la clave emparejada. Este endpoint sólo admite mensajes anteriores a la operación.

## 1. Preparar

```powershell
cd apps\gateway
Copy-Item wrangler.toml.example wrangler.toml
npx wrangler login
```

`wrangler.toml` está en `.gitignore`. **Nunca escribas secretos dentro.**

Ajusta en `wrangler.toml`:

```toml
name = "luxy-gateway"        # cambialo si ese nombre esta cogido

[vars]
TELEGRAM_BOT_USERNAME = "LuxyBot"   # el username real de tu bot
MACHINE_OFFLINE_SECONDS = "45"
JOB_LEASE_SECONDS = "120"
RATE_LIMIT_PER_MINUTE = "30"
LOG_LEVEL = "info"
# VAULT_OBJECT_MAX_BYTES = "50000000"   # opcional: tope de un archivo de la bóveda
```

`VAULT_OBJECT_MAX_BYTES` es el tope de un archivo cifrado de la bóveda en
Supabase Storage. Sin ella vale 50.000.000 bytes, por debajo de los 50 MB por
archivo del plan gratuito; nunca pasa de 90 MiB, el cuerpo de una petición a un
Worker. `capabilities` lo anuncia y Studio salta sin subirlo lo que no cabe.
Súbela solo si el plan y el límite del bucket admiten más.

## 2. Cargar los secretos

Uno a uno. Wrangler los pide por consola y no quedan en ningún archivo:

```powershell
npx wrangler secret put TELEGRAM_BOT_TOKEN
npx wrangler secret put TELEGRAM_WEBHOOK_SECRET
npx wrangler secret put TELEGRAM_ADMIN_USER_ID
npx wrangler secret put TELEGRAM_ALLOWED_CHAT_IDS
npx wrangler secret put SUPABASE_URL
npx wrangler secret put SUPABASE_SERVICE_ROLE_KEY
npx wrangler secret put MACHINE_REGISTRATION_SECRET
```

Comprobar cuáles hay cargados (muestra los nombres, no los valores):

```powershell
npx wrangler secret list
```

### Qué es cada uno

| Secret | De dónde sale |
|---|---|
| `TELEGRAM_BOT_TOKEN` | @BotFather |
| `TELEGRAM_WEBHOOK_SECRET` | lo generas tú |
| `TELEGRAM_ADMIN_USER_ID` | @userinfobot |
| `TELEGRAM_ALLOWED_CHAT_IDS` | ids separados por coma |
| `SUPABASE_URL` | Supabase → Settings → API |
| `SUPABASE_SERVICE_ROLE_KEY` | Supabase → Settings → API |
| `MACHINE_REGISTRATION_SECRET` | lo generas tú, y lo rotas tras dar de alta las máquinas |

Generar los que inventas tú:

```powershell
[Convert]::ToBase64String((1..32 | ForEach-Object { Get-Random -Maximum 256 }))
```

> **`SUPABASE_SERVICE_ROLE_KEY` solo existe aquí.** Nunca en tus ordenadores.

## 3. Comprobar el empaquetado antes de desplegar

```powershell
npm run dry-run
```

Compila y empaqueta sin subir nada. Debe terminar con `Total Upload: ...`.

## 4. Desplegar

```powershell
npx wrangler deploy
```

Te devuelve la URL:

```
https://luxy-gateway.TU-CUENTA.workers.dev
```

Esa es la que pide `npm run setup:machine`.

## 5. Comprobar

```powershell
Invoke-RestMethod "https://luxy-gateway.TU-CUENTA.workers.dev/health"
```

Esperado:

```json
{ "service": "luxy-gateway", "status": "ok", "configured": true, "time": "..." }
```

`configured: false` significa que faltan secretos.

## 6. Registrar el webhook de Telegram

Ver [TELEGRAM.md](TELEGRAM.md#5-registrar-el-webhook).

## 7. Endpoints

### Público

| Método | Ruta | Auth |
|---|---|---|
| `GET` | `/health` | ninguna |
| `POST` | `/telegram/webhook` | secret token de Telegram |

### Privado (token de máquina)

| Método | Ruta |
|---|---|
| `POST` | `/api/machines/register` (usa el secreto de registro) |
| `POST` | `/api/machines/heartbeat` |
| `POST` | `/api/jobs/claim` |
| `GET` | `/api/jobs/:jobId/control` |
| `POST` | `/api/jobs/:jobId/events` |
| `POST` | `/api/jobs/:jobId/complete` |
| `POST` | `/api/jobs/:jobId/fail` |
| `POST` | `/api/jobs/:jobId/cancelled` |
| `POST` | `/api/approvals/:approvalId/resolve` |
| `POST` | `/api/approvals/:approvalId/complete` |
| `POST` | `/api/studio/jobs/:jobId/action` |
| `POST` | `/api/studio/jobs/:jobId/feedback` |
| `POST` | `/api/studio/conversations/delete` |

Todos los privados exigen `Authorization: Bearer <token de máquina>`, y una
máquina **solo** puede tocar sus propios trabajos.

`/api/studio/jobs/:jobId/action` registra `commit` o `discard` tras la
confirmación de Studio. Las aprobaciones consumidas pasan a `expired`, de modo
que conservan auditoría sin volver a ejecutarse.

**El claim y el control hacen tres cosas, no una** (`D-121`):

- refrescan `last_seen_at` de la máquina, así que el sondeo **es** la presencia
  y no hace falta un latido aparte;
- devuelven `approvals`, las pendientes de esa **máquina** —no las del trabajo
  consultado, que nacen sobre trabajos ya terminados—, con el mismo tope que
  declara el contrato;
- el claim devuelve además `offlineAfterSeconds`, la ventana de presencia, de la
  que el agente deriva su ritmo de sondeo.

Los dos campos son **opcionales y sin valor por defecto**, a propósito: un
agente nuevo tiene que seguir reclamando contra un gateway sin redesplegar, y la
ausencia de `approvals` significa «no lo he dicho» y nunca «no hay ninguna»,
porque el agente poda su caché de resultados por ausencia. La ausencia de
`offlineAfterSeconds` es lo que mantiene encendido el latido de compatibilidad.

`/api/machines/heartbeat` y `/api/approvals/pending` siguen existiendo: son el
respaldo del contrato para un agente anterior.

`/api/studio/jobs/:jobId/feedback` acepta `helpful` o `not_helpful` solo para
respuestas completadas creadas por ese mismo Studio. La valoracion queda en la
metadata del trabajo y alimenta la recomendacion visible de modelos.

La ruta antigua `POST /api/studio/conversations/delete` devuelve 410 para que
los clientes anteriores actualicen Luxy. El ciclo actual usa la papelera personal:

| Ruta (POST) | Autenticación | Operación |
| --- | --- | --- |
| `/api/studio/trash/prepare` | Máquina y sesión de bóveda | Verifica el propietario, la máquina creadora y todos los turnos. Devuelve al proceso principal el texto exacto que debe cifrar, o el recibo de un traslado ya completado. |
| `/api/studio/trash/move` | Máquina y sesión de bóveda | Comprueba de nuevo la huella, conserva los sobres cifrados y retira el hilo activo en una transacción. |
| `/api/vault/studio-trash/list` | Sesión del propietario | Hasta 40 resúmenes cifrados por página, con cursor. |
| `/api/vault/studio-trash/read` | Sesión del propietario | Recupera los sobres de una conversación para abrirlos en el proceso principal. |
| `/api/vault/studio-trash/restore` | Sesión del propietario | Restaura el hilo si el texto descifrado coincide exactamente con la instantánea original y continúa dentro del plazo de siete días. |

Las dos primeras rutas usan el token de máquina en `Authorization` y la sesión
personal en `X-Luxy-Vault-Session`. Las tres restantes reciben la sesión en
`Authorization`. La base de datos aplica la propiedad y el vencimiento. El cron
elimina los sobres vencidos aunque no se abra Studio.

La papelera general guarda los fragmentos cifrados en el bucket privado
`luxy-private-trash` y los sobres de etiqueta y manifiesto en PostgreSQL.
`POST /api/vault/trash/begin` inicia la copia. Cada `PUT /api/vault/trash/chunks/:itemId/:index`
verifica el SHA-256 y el tamaño del fragmento cifrado (hasta 4 MiB + 32 bytes).
`commit` verifica todos los fragmentos antes de confirmar los siete días de
retención. `list` pagina las etiquetas cifradas, `read` devuelve el manifiesto
y `GET` de la misma ruta de fragmento descarga los archivos bajo demanda.
`restored` requiere una prueba aleatoria que el cliente recupera del manifiesto.
Todos estos endpoints requieren la sesión personal de la cuenta propietaria.

`hide-source` retira los registros sincronizados de una conversación o un medio
de Privado. Para retirar únicamente memorias, el cliente envía `kind: "memory"`
y el último número de turno local en `throughSequence`. La base cubre también
los turnos ya recibidos de otros equipos y conserva por separado los intervalos
de cada retirada. Los mensajes y las memorias de turnos posteriores siguen
disponibles. El feed `vault-feed` propaga el cambio a los equipos que se conectan.
Los clientes que comprenden las retiradas de memoria envían `includeMemory: true`;
los anteriores siguen recibiendo cambios de conversaciones y medios.
`POST /api/studio/jobs/:jobId/discard-backed` permite a la máquina que guarda
el trabajo registrar el descarte tras una copia verificada vinculada a ese trabajo.

### Verificación del despliegue de la papelera

El 29 de noviembre de 2026 se comprobó el Worker
`luxy-gateway.danielux135.workers.dev`, versión
`4c8c9ad7-11ec-40e4-8853-f4a21b940ab9`. El código obtenido de Cloudflare
coincidió con el artefacto comprobado. La revisión incluyó el tráfico al
100 %, los catorce bindings, el cron de un minuto, el estado de los servicios
Remote y los códigos HTTP de acceso a la papelera.

Se ejecutó ese mismo código en `workerd` con dos identidades sintéticas,
PostgreSQL aislado y un adaptador de Storage sobre archivos temporales. El
ensayo recorrió subida, retirada del historial sincronizado, restauración y
eliminación física tras vencer el plazo. La prueba positiva de escritura y
recuperación se hizo localmente para respetar la vinculación de producción
a la cuenta propietaria. Los casos y resultados figuran en [TEST-RESULTS.md](../TEST-RESULTS.md).

### Bóveda (sesión de cuenta)

Las cuentas (`/api/vault/register`, `/api/vault/login/start`,
`/api/vault/login/finish`, `/api/vault/logout`, `/api/vault/password`) y los
bytes de los medios (`PUT` y `GET /api/vault/media/objects/:objectKey`) siguen
como estaban. La descarga de un objeto se autoriza en `vault_media` por la
clave del original **o** por la de su miniatura. La subida de bytes responde
**413** si el objeto pasa de `VAULT_OBJECT_MAX_BYTES` (lo mira antes de leer,
por `Content-Length`) **o** si Storage lo rechaza por tamaño, en cualquiera de
sus dos formas (413, o 400 con `statusCode: "413"`): «demasiado grande» no es
un fallo pasajero, y con un 502 Studio lo reintentaba entero en cada pasada.

**Sincronización v2 (`D-110`).** El contrato exacto —cuerpos, respuestas,
topes— está en `packages/shared/src/vault-sync-v2.ts` y lo comparten el gateway
y Studio. Todas exigen `Authorization: Bearer <sesión de la cuenta>` (sin ella,
401) y filtran por el usuario de esa sesión. **Los ids van en el cuerpo, nunca
en la URL**, para que no queden en registros de acceso.

| Método | Ruta | Cuerpo | Respuesta |
|---|---|---|---|
| `GET` | `/api/vault/v2/capabilities` | — | `{protocol: 2, facts, limits, sessionExpiresAt}`; `limits.objectMaxBytes` es `VAULT_OBJECT_MAX_BYTES` |
| `POST` | `/api/vault/v2/conversations/list` | `{after, limit ≤ 500}` | `[{conversationId, turnCount, updatedAt}]` |
| `POST` | `/api/vault/v2/conversations/manifest` | `{conversationId, after, limit ≤ 1000}` | `[{sequence, recordId}]` |
| `POST` | `/api/vault/v2/records/fetch` | `{conversationId, sequences ≤ 100}` | `[registro]` |
| `POST` | `/api/vault/v2/records/push` | `{conversationId, base, records ≤ 40}` | 200 `{results}` / 409 `{reason}` |
| `POST` | `/api/vault/v2/media/list` | `{after, limit ≤ 500}` | `[medio]` |
| `POST` | `/api/vault/v2/media/push` | `{media}` | 200 `{outcome}` / 409 `{reason}` |
| `POST` | `/api/vault/v2/conversations/purge` | `{conversationId, after}` | `{done, after, deletedObjects}` |

Lo que el servidor hace cumplir:

- **Lecturas sin analizar.** Las listas, el manifiesto y los registros son el
  cuerpo de PostgREST tal cual, con alias de columnas. Las fechas llegan como
  las escribe Postgres (`+00:00`) y el cliente las normaliza; las páginas van
  ordenadas por id o secuencia. PostgREST recorta cualquier lectura a su «Max
  rows» (1000 por defecto en Supabase) **sin avisar**, así que ningún tope de
  página pasa de 1000 (`VAULT_POSTGREST_MAX_ROWS`) y el cliente pide páginas
  hasta recibir una **vacía**: una corta no prueba que no haya más.
- **Topes por bytes antes de leer.** `Content-Length` primero y, si falta o
  miente, se cuenta al leer: un lote de turnos hasta 512 KiB, un registro solo
  hasta 4 MiB, el alta de un medio hasta 1 MiB y las demás peticiones hasta
  16 KiB. Si se pasa, **413**. Un límite de página por encima del máximo es un
  **422**, no se recorta.
- **Subida de turnos atómica.** `base` es el último turno del servidor anterior
  al lote. El orden: dueño (otra cuenta, **404**), espacio de hechos (**409**
  `space`), base (**409** `base-mismatch`) e `INSERT` plano. Si choca, no entra
  nada y responde **409** `records` con cada registro clasificado en
  `duplicate`, `conflict` o `pending`. Una conversación que no existe solo se
  crea con `base: null`; con base, **409** `conversation-missing`.
- **Rango reservado.** Los turnos van por debajo de `VAULT_FACT_SEQUENCE_BASE`
  (1.000.000.000); lo de arriba es de los hechos de F2 y ninguna ruta de turnos
  lo acepta ni lo devuelve.
- **Alta de medios.** La conversación tiene que existir y ser del usuario (no
  la crea), no ser un espacio, y los bytes del original y de la miniatura tienen
  que estar ya subidos: se comprueba sin descargarlos. Responde `stored` o
  `duplicate`; si no, **409** con `object-missing`, `conversation-missing`,
  `space` o `conflict`.
- **Purga por tandas.** Cada llamada borra los objetos de 20 medios como mucho
  (≤ 40 objetos, ≤ 48 subpeticiones contando la autenticación) y devuelve el
  cursor; la última borra la conversación y, en cascada, sus turnos y medios.
  Es reanudable e idempotente. La usará F2.
- **Fallos.** Un error de Supabase o del almacén es un **502** redactado; su
  cuerpo no sale ni se registra.
- **Sesión.** Si a la sesión le quedan menos de 15 días, usarla la alarga a
  30. `capabilities` devuelve la caducidad ya renovada.

**v1 cerrada.** `POST /api/vault/records`, `GET /api/vault/conversations`,
`GET /api/vault/conversations/:id`, `GET` y `POST /api/vault/media` y
`POST /api/vault/conversations/:id/delete` responden **426** «actualiza Luxy
Studio» **antes de autenticar** y sin tocar la base. La v1 nunca funcionó
(`SEG-SYNC-001`), y así ningún Studio viejo puede escribir ni resucitar lo
borrado.

## 8. Cron de leases

`wrangler.toml` incluye:

```toml
[triggers]
crons = ["*/2 * * * *"]
```

Cada dos minutos ejecuta `luxy_expire_leases()`, que detecta máquinas que
dejaron de responder, **y además** las tres purgas de papelera
(`purgeExpiredStudioTrash`, `purgeExpiredAppTrash`, `purgeExpiredVaultSources`).
Sin este cron, un trabajo cuya máquina se apagó se quedaría colgado y las
papeleras no se vaciarían nunca.

Cada invocación cuenta como petición del plan gratuito, de ahí los dos minutos
en vez de uno. No se espacia más porque cada purga tiene su tope de filas por
pase: este cron es su único desagüe, y alargarlo divide ese caudal.

Probarlo en local:

```powershell
npx wrangler dev --test-scheduled
# en otra terminal:
Invoke-RestMethod "http://localhost:8787/__scheduled"
```

## 9. Desarrollo local

```powershell
Copy-Item ..\..\.env.example .dev.vars
notepad .dev.vars
npx wrangler dev
```

`.dev.vars` está en `.gitignore`.

## 10. Logs

```powershell
npx wrangler tail
npx wrangler tail --format pretty
```

Son JSON de una línea por evento. **Los secretos salen ya redactados**: el
Worker registra sus propios secretos al arrancar y `redact()` los elimina de
cualquier log o mensaje antes de que salgan.

Los de la bóveda llevan **solo el `userId` y recuentos** (recibidos,
guardados, duplicados, conflictos, objetos borrados) y, si algo falla, el
estado y el código de Supabase. Nunca un id de conversación, de turno, de medio
ni una clave de objeto, ni el cuerpo de un error de Supabase: el detalle de un
`23505` o un `23503` incluye la clave que chocó. Las pruebas del gateway lo
comprueban en cada línea.

## 11. Rate limiting

`RATE_LIMIT_PER_MINUTE` (30 por defecto) limita las peticiones por usuario. Las
máquinas tienen su propio límite de 240/min, holgado para un polling de 2 s.

**Limitación conocida:** el contador vive en memoria del isolate. Cloudflare
puede tener varios a la vez, así que el límite es **por isolate** y por tanto
aproximado. Frena bucles y abuso accidental. Para un límite exacto y global
habría que pasarlo a un Durable Object.

## 12. Problemas

**`wrangler deploy` falla con "name already taken"**
Cambia `name` en `wrangler.toml`.

**`/health` devuelve `configured: false`**
`npx wrangler secret list` y carga los que falten.

**El webhook devuelve 401**
El `TELEGRAM_WEBHOOK_SECRET` del Worker y el que registraste en `setWebhook`
no coinciden. Vuelve a hacer `setWebhook`.

**El agente recibe 401 al reclamar trabajos**
Su token fue revocado (pasa al registrar la máquina de nuevo). Ejecuta
`npm run setup:machine` en ese ordenador.

**Errores 500 en los logs**
Casi siempre Supabase: URL mal, `service_role` incorrecta o migraciones sin
aplicar.

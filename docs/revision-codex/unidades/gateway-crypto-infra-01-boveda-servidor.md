# U-GW-03 · La bóveda en el servidor: cuentas, sesiones, bytes de los medios y la sincronización v2, con su doble de Supabase

Orden: 11 de 43 (tramo 3). Modo: arreglos. Esfuerzo: max.
Los números de línea son de `main` en `af2296f`; el código de esta unidad no cambia desde `3ae1890` (07/10).
Casi toda la unidad es código de F1 de `SEG-SYNC-001`: `vault-sync-v2.ts`, su prueba y el doble nacieron en `3ae1890`, y F1 cambió también `vault.ts`, `vault-auth.ts`, `object-store.ts` y `vault.test.ts`. Las cuentas (registro, entrada con su señuelo, salida y cambio de contraseña) son de antes, del 01/09. Todos sus arreglos esperan a la prueba en vivo de F1, porque son del gateway (ver «Trabajo en curso»). Se lanza solo cuando F2 no se esté construyendo.

## Archivos a leer enteros, de la primera a la última línea (3.654 líneas: código 1.224, pruebas y doble 2.430)

| Archivo | Líneas | Comentarios |
|---|---:|---:|
| apps/gateway/src/handlers/vault.ts | 367 | 27 % |
| apps/gateway/src/handlers/vault-sync-v2.ts | 491 | 22 % |
| apps/gateway/src/vault-auth.ts | 152 | 32 % |
| apps/gateway/src/object-store.ts | 214 | 33 % |
| apps/gateway/src/handlers/vault.test.ts | 514 | 6 % |
| apps/gateway/src/handlers/vault-sync-v2.test.ts | 924 | 8 % |
| apps/gateway/src/fake-supabase.fixture.ts | 992 | 9 % |

`apps/gateway/src/repository.ts` (1.061) y `repository.test.ts` (176) se revisaron enteros en U-GW-01 (ficha `gateway-crypto-infra-03-cola-api.md`). Aquí son contexto: lee lo que necesites de la parte de la bóveda (repository.ts 642-1.061, y `VAULT_USER_COLUMNS` en 17-20; repository.test.ts 76-176). No van en `cobertura` ni se reportan, salvo que un hallazgo de esta unidad pase por ellos.

## Qué hace
El Worker guarda la bóveda cifrada de cada cuenta sin poder leerla.

- `handlers/vault.ts`: las cuentas (registro, login en dos pasos con su respuesta señuelo, cierre de sesión y cambio de contraseña), la autorización por sesión de cuenta (`withVaultAuth`), el cierre con 426 de la sincronización v1 y la subida y bajada de los bytes de los medios.
- `vault-auth.ts`: autentica la sesión de cuenta y la renueva al usarla.
- `handlers/vault-sync-v2.ts`: la sincronización v2 (D-110): capacidades, lista de conversaciones, manifiesto, bajada y subida de turnos, lista y alta de medios y purga por tandas.
- `object-store.ts`: los bytes cifrados, en un bucket privado de Supabase Storage.

La autorización se decide siempre en las tablas, por `owner_user_id`. Las pruebas conducen el Worker entero (`worker.fetch`) contra `fake-supabase.fixture.ts`, un PostgREST y un Storage en memoria que imitan a los de verdad. Ese doble lo usan también `repository.test.ts` y las pruebas de sincronización de Studio.

## Decisiones que mandan aquí (de DECISIONS.md lee solo la sección de cada una)
- **D-045**: Luxy admite varias personas, cada una con su parte privada. La propiedad y la autorización son por usuario; el `vault_id` agrupa, pero no autoriza. Aquí, cada lectura y cada escritura filtran por el usuario de la sesión.
- **D-046**: de la contraseña salen dos valores distintos, y al servidor solo viaja el hash de acceso: puede verificar quién eres, no derivar la llave. Dice también que el mínimo de longitud de la contraseña «se valida en servidor» (pista P10).
- **D-047**: la cuenta es el origen de la llave. Cambiar la contraseña va primero al servidor y después a la envoltura local; al revés, un fallo dejaría este equipo abriendo con una contraseña que ningún otro reconoce.
- **D-048**: sincronizar autoriza por sesión de cuenta, nunca por token de máquina. El `vaultId` deja de viajar: si un cliente viejo lo manda, se ignora. La sesión caduca y con ella la sincronización.
- **D-049**: el servidor acepta como prueba el hash de la contraseña o el de la clave de recuperación, al entrar y al cambiar la contraseña. Cambiar la contraseña no toca la copia de recuperación. El señuelo de un correo inexistente trae también la puerta de recuperación. Los dos sobres llevan propósitos distintos y el esquema no los acepta cambiados; una restricción de la migración impide que los dos hashes coincidan. El coste de la recuperación es `t=1, m=8 MiB`.
- **D-040**: el coste por defecto de Argon2id es `t=3, m=64 MiB, p=1`. Los parámetros se guardan con cada envoltura y se leen de ahí, así que se pueden subir sin romper las bóvedas viejas.
- **D-041**: todo sobre lleva su propósito autenticado. El servidor exige además el propósito por la forma: un sobre con otro propósito es un 422.
- **D-050**: el bucket es privado y sin políticas. La ruta es `<bucket>/<id de usuario>/<clave opaca>`, pero quien autoriza una descarga es la tabla `vault_media`. Los bytes suben antes que el registro, y el gateway rechaza un registro cuyos bytes no estén. Todo objeto es `application/octet-stream`. Su «tope de 90 MB» es hoy el del protocolo; el del despliegue lo fija D-110, punto 10. Lo que se asume: los huérfanos del almacén, porque «hace falta una limpieza que todavía no existe».
- **D-108**: la reescritura de una memoria vale solo atada a la última sellada, en secuencia y fecha. De esa atadura saca el contrato v2 la forma de las fechas (su cabecera, packages/shared/src/vault-sync-v2.ts 11-19, y 129-131; la D no habla de fechas): `createdAt` sube en forma canónica y baja normalizado por el contrato, y el gateway no lo toca.
- **D-110** (sincronización v2, F1):
  - sin migración; no hay Supabase de pruebas (`luxy-studio-test` es el real), y el servidor solo hace INSERT, SELECT y DELETE;
  - las lecturas se reenvían sin analizar, los ids viajan en el cuerpo y no en la URL, los topes por bytes se miran antes de leer, el registro del gateway solo lleva `userId` y recuentos, y las páginas siguen hasta llegar vacías, porque PostgREST recorta a 1.000 filas sin avisar;
  - la v1 responde 426 antes de autenticar, y un gateway viejo responde 404 a las capacidades;
  - desde `VAULT_FACT_SEQUENCE_BASE` (1e9) el rango es de los hechos de F2: la subida de turnos lo rechaza y las lecturas lo filtran;
  - nada remoto pisa nada local: la subida es atómica y con base;
  - el gateway anuncia `VAULT_OBJECT_MAX_BYTES` (50.000.000 por defecto), y un 413 de Storage es «saltado», no una avería.
- **D-014**, con D-110 (punto 1): no se toca ninguna migración aplicada, y una nueva exige plan, prueba estructural, entorno de prueba y autorización.
- Ninguna decisión posterior (D-111 a D-114) toca estos archivos.

## Reglas del repositorio que lo fijan
- `apps/gateway/CLAUDE.md`: el gateway no ejecuta código local y solo usa APIs web; el estado en memoria no persiste entre isolates; quien llama no ve nunca una traza ni el cuerpo crudo de un error de Supabase; el límite de intentos es por isolate y no se arregla con más estado en memoria.
- `CLAUDE.md`, «Errores y logs» y «Código»: logs JSON de una línea que pasan por `redact()`, nunca una traza al cliente HTTP y Zod en toda entrada externa.
- `CLAUDE.md`, «Pruebas sin consumir tokens»: Supabase se prueba con un cliente falso, y `npm test` no llama a nada real.
- `supabase/CLAUDE.md`: RLS activo en todas las tablas; solo el gateway llega a las tablas y al bucket.

## Trampas (parecen fallos y son deliberadas)
1. `handleVaultV1Closed` y las seis rutas v1 (vault.ts 203-225; index.ts 127-134) responden 426 antes de autenticar y sin tocar la base. No son código muerto: impiden que un Studio viejo escriba o resucite lo borrado (D-110, punto 3). Lo fija vault-sync-v2.test.ts 298-324.
2. `decoyLoginStart` (vault.ts 333-367) da la misma respuesta para el mismo correo (336-338) y trae la puerta de recuperación (354-355; D-049). La sirve también para una cuenta deshabilitada (84-86). Hacerlo aleatorio o quitar la puerta delataría la cuenta. Si se puede distinguir de una respuesta real es la pista P1.
3. El 409 de `handleVaultRegister` (50-55) no dice «ya existe», a propósito (52-53).
4. `handleVaultLoginFinish` y `handleVaultChangePassword` aceptan los dos hashes (115-121 y 146-151; D-049). Login da el mismo 401 para «no existe», «deshabilitada» y «hash incorrecto» (122-125).
5. `handleVaultChangePassword` cierra las demás sesiones y deja viva la actual (162-164; repository.ts 735-742), y no toca las columnas `recovery_*` (repository.ts 700-717; D-049).
6. `withVaultAuth` (vault.ts 179-201) devuelve el estado de un `AuthError` (401 o 403) y un 500 sin detalle para lo demás. Si la renovación falla, registra un aviso y la petición sigue (194-198). Registro y login van sin sesión a propósito (index.ts 119-122; vault.ts 40-41).
7. La subida de bytes (vault.ts 241-281) mide contra el tope de este despliegue, `deps.config.VAULT_OBJECT_MAX_BYTES`, que env.ts (48-53) recorta a 90 MiB, y no contra el del protocolo (su comentario, 247-250). Un rechazo de Storage por tamaño sale como 413 y no como 502 (266-272), y su registro lleva solo el usuario. El registro de una subida no lleva ni la clave ni el tamaño (278-279). Lo fija vault-sync-v2.test.ts 360-412.
8. `handleVaultMediaDownload` (283-312) autoriza en la tabla (`findVaultMediaObject`) aunque la ruta ya lleve el usuario (D-050), y vale para el original y para la miniatura. Lo fija vault.test.ts 362-383.
9. La renovación de la sesión (vault-auth.ts 15-26 y 87-152) solo escribe cuando quedan menos de `VAULT_SESSION_RENEW_BELOW_MS`. Filtra `revoked_at is null` para que un cierre de sesión simultáneo gane, y entonces es un 401 (135-150). Un fallo al renovar no tumba la petición (142-147), una cuenta deshabilitada no gana días (94-96) y la caducidad sale en forma canónica (126-127). Lo fija vault.test.ts 399-466.
10. El token de sesión se guarda como SHA-256 sin sal (`hashToken`, auth.ts 23-30): es un valor aleatorio de 256 bits (`generateSessionToken`, vault-auth.ts 60-68), no una contraseña, y Argon2id es solo para la contraseña (D-039). El hash de acceso se compara en tiempo constante (vault-auth.ts 70-78; auth.ts 6-21).
11. `readCappedJson` (vault-sync-v2.ts 64-111) mira `Content-Length` y además cuenta los bytes mientras lee, y corta al pasarse. El `TextDecoder` es fatal: un UTF-8 roto es un 400. Lo fija vault-sync-v2.test.ts 516-542.
12. Las lecturas v2 no se analizan (`passThrough`, 126-137; repository.ts 885-888): son sobres cifrados que ya llegan con la forma del contrato por los alias de PostgREST. Las fechas salen como las escribe Postgres y las normaliza el contrato (packages/shared/src/vault-sync-v2.ts 146-157), por la atadura de D-108. Una página corta no es la última (`vaultV2NextCursor`, 94-108). Lo fijan vault-sync-v2.test.ts 193-291 y 578-611.
13. `upstreamFailure` (vault-sync-v2.ts 139-165) da un 502 redactado y registra el estado y el código, nunca el cuerpo: el detalle de un 23503 o un 23505 lleva un id. En los registros v2 solo van el usuario y recuentos (cabecera, reglas 5 y 6), y el `afterEach` de vault-sync-v2.test.ts (99-108) lo exige en cada línea. Lo fija también 708-742.
14. `notFound()` (58-62) da el mismo 404 para «no existe» y «es de otro». El manifiesto y la bajada de una conversación ajena dan una lista vacía (216-218). Lo fija vault-sync-v2.test.ts 660-666.
15. records/push (283-373) comprueba en el orden de su JSDoc (286-289):
    - la conversación solo se crea con `base` null; con base y sin conversación es `conversation-missing` (308-319);
    - en una recién creada no se mira ni el espacio ni la base (321-332);
    - un 23503 entre la comprobación y el INSERT es `conversation-missing` (337-340);
    - si el INSERT choca, se explica registro a registro y no se reintenta (341-359).

    El INSERT plano, sin `on_conflict`, es del repositorio y no se convierte en upsert (repository.ts 814-838). Lo del repositorio de la bóveda ya se revisó en U-GW-01, con las trampas 22-28 de su ficha. Lo fijan vault-sync-v2.test.ts 212-234 y 418-510.
16. media/push (389-440) nunca crea una conversación: sin conversación es `conversation-missing`, y la de otro, un 404 (407-409). Un espacio de hechos no admite `vault.media` (410-414). Exige el original y la miniatura ya subidos y lo comprueba sin descargarlos (416-420). `duplicate` y `conflict` los decide `insertVaultMedia` (repository.ts 987-1032). Lo fija vault-sync-v2.test.ts 748-810.
17. La purga (446-491) va en tandas de `purgeBatchMedia`: 20 medios, 40 objetos como mucho y 48 subpeticiones contando la autenticación (449-454; prueba 860-889). Borra los objetos antes que la fila, y un fallo al borrar no avanza el cursor (prueba 898-904). Purgar lo que no existe responde `done` (465), y un espacio de hechos no se purga (467-469). Studio no la llama en F1: «la usará F2» (packages/shared/src/vault-sync-v2.ts 509-516). No es código muerto.
18. capabilities (171-189) devuelve `facts: false` hasta F2. Los topes que anuncia son los del protocolo, salvo `objectMaxBytes`, que es el del despliegue (su JSDoc, 178-180). Lo fija vault-sync-v2.test.ts 343-353 y 395-403.
19. `object-store.ts`:
    - `exists()` pide con GET y cancela el cuerpo sin leerlo, porque el HEAD de Storage no se ha verificado en vivo (113-132);
    - un 400 con `statusCode` "404" es «no existe» (155-174);
    - «demasiado grande» es 413 y no 502 (91-97 y 176-197);
    - `x-upsert` va a `true` para que reenviar una subida cortada no falle (80-81);
    - `delete` propaga los fallos de verdad para que la purga no avance (134-152);
    - todo va como `application/octet-stream` (77-79; D-050);
    - la ruta lleva el usuario delante (57-70), aunque quien autoriza es la tabla.

    Lo fija vault.test.ts 468-514.
20. `VAULT_STORAGE_DEFAULT_OBJECT_MAX_BYTES` (object-store.ts 20-31) son 50.000.000 bytes, en unidades decimales: no se sabe si Supabase cuenta en MB o en MiB, y el menor vale en los dos (D-110, punto 10 y «Lo que queda abierto»).
21. El doble es fiel a propósito (fixture 1-22; vault.test.ts 54-65; vault-sync-v2.test.ts 1-11). Los dobles ingenuos dejaron pasar los tres fallos de SEG-SYNC-001 (fixture 3-5). No se simplifica. Imita:
    - las fechas con «+00:00»;
    - el INSERT atómico con 409;
    - `on_conflict` solo con `Prefer: resolution`;
    - el 400 por una columna desconocida;
    - el jsonb que reordena claves;
    - la cascada con su recuento;
    - el 400 con `statusCode` "404";
    - el «Max rows» de 1.000;
    - un flujo con `highWaterMark` 0, para contar las lecturas del cuerpo (508-509).

    Solo usa APIs web porque se compila con el resto del Worker (22). Lo importa también `apps/desktop/src/main/vault/sync-gateway.fixture.ts` por una ruta en una variable, a propósito (13-15 y 53): tocarlo cambia también las pruebas de sincronización de Studio.
22. Del contrato compartido (contexto, no se revisa aquí):
    - un uuid en mayúsculas se rechaza (`canonicalUuidSchema`, packages/shared/src/vault-sync-v2.ts 114-124; prueba 698-701);
    - un límite de página por encima del máximo es un 422 y no se recorta (prueba 566-571);
    - los `purpose` son literales (166-179; D-041).

## Ya conocido (no lo reportes como nuevo)
- **LA-033** (documento de estado, fuera de esta copia; pendiente): que una cuenta no lea lo de otra solo está probado con dobles, y nunca se han sincronizado dos equipos. No hay Supabase de pruebas: `luxy-studio-test` es el real (D-110, punto 1).
- **D-110, «Lo que queda abierto»**:
  - un archivo por encima del tope real de Storage se vuelve a subir en cada pasada antes de recibir el 413;
  - que el plan gratuito limite a 50 MB por archivo es un dato externo sin comprobar;
  - corregir el pie de foto no viaja (F3).
- **D-050**: nada recoge los objetos huérfanos del almacén; la limpieza no existe.
- **LA-062** (pendiente): la clave de recuperación de Daniel no está confirmada, y Luxy no puede generar una nueva; si hace falta, la añadirá F2.
- **F2 no está construida** (documento de estado, fuera de esta copia). No hay hechos, papelera ni rutas para los personajes, las fichas, los enganches, el catálogo, la memoria acumulativa ni la relación; por diseño, F1 solo sube turnos y medios (D-110). `facts: false`, el rango desde 1e9 y `vaultConversationHoldsFacts` dejan puesta la frontera. Que falten no es un hallazgo.
- **Del tramo 1, verificado y pendiente de aplicar** (unidad U-GW-01 salvo donde se dice):
  - H10, y H12 de U-INFRA-01: el cron (index.ts 271-294) no llama a `luxy_expire_vault_sessions` (0007, 295-302), así que las sesiones caducadas o cerradas se quedan en la tabla. `authenticateVaultUser` ya las rechaza.
  - H11, decidido por Daniel (23/10): ninguna llamada de red del gateway lleva plazo. Irá uno de unos 25 s en las llamadas a Supabase de `supabase.ts`. `selectRaw` y las llamadas a Storage de `object-store.ts` se quedan sin plazo hasta la prueba en vivo de F1, como dice R-14.
  - H19, decidido por Daniel (23/10): `json`, `errorResponse` y `readBody` salen de `api.ts` a un archivo propio «sin cambiar a quien las usa». `vault.ts` (18-19) y `vault-sync-v2.ts` (35-36) siguen importándolos de `./api.js`: no propongas cambiar ese import.
  - H20, aplazado a la prueba en vivo de F1 y a F2: la bóveda sale de `repository.ts` a un repositorio propio, y las llamadas `deps.repo.*` de `vault.ts` y `vault-sync-v2.ts` cambiarán de objeto.
  - H09 (por reproducir): un parámetro de ruta mal codificado (`decodeURIComponent`, router.ts 63-64) da un 500. Pasa también en `/api/vault/media/objects/:objectKey`.
  - Pista P10 de U-GW-01, sostenida: `vault-auth.ts` (139) escribe el filtro `'is.null'` a mano, y `isNull()` (supabase.ts 253) no lo usa nadie. `repository.ts` (739) escribe `neq.` a mano.
  - H15: el JSDoc de `getVaultAuthLimiter` (ratelimit.ts 84-92) dice que es «el único endpoint público y sin sesión», y `apps/gateway/CLAUDE.md` (60) manda las pruebas a `gateway.test.ts`. Se corrigen allí.
  - H17: el `fakeDb()` de la autenticación de máquinas está copiado en ocho pruebas. Su arreglo no toca `FakeSupabase`.
  - H07 de U-INFRA-01, decidido por Daniel (28/10): la 0008 no vuelve privado un bucket que ya existiera como público. El de Daniel se comprobó privado (LA-031). La propia instalación lo comprobará, con una pieza nueva de la base, cuando se ensaye la migración de F33-ENGANCHE-001.
  - H16 de U-INFRA-01, decidido por Daniel (28/10): el disparador de 0007 recuenta la conversación por cada turno que entra. Se deja así hasta la próxima migración (F33-ENGANCHE-001).
- **Identificadores sin documento**: `SYNC-F1-02` (vault.test.ts 58, 328, 337, 399 y 468), `SYNC-F1-03` (las cabeceras de vault-sync-v2.ts y de su prueba), `GW-R2-01` (vault.ts 250, vault-sync-v2.ts 180, object-store.ts 26 y 93, el doble 89 y vault-sync-v2.test.ts 357), `F1-R1-02` (el doble 19 y vault-sync-v2.test.ts 269) y `T2R-03` (vault-sync-v2.test.ts 668) no salen en ningún documento. El tramo 2 lo confirmó con los de `handlers.ts` (desktop-main-11, pista P10). Lo mide R-09: no lo reportes.
- **`CLAUDE.md`, «Riesgos»**:
  - el límite de intentos es por isolate y aproximado (riesgo 1; ratelimit.ts 84-92);
  - las migraciones solo se validan por estructura (riesgo 3).

## Trabajo en curso que la toca
Todo esto está en los documentos de estado, fuera de esta copia.
- **SEG-SYNC-001, F1** (`3ae1890`): es casi todo el código de esta unidad (ver la cabecera).
  - Los documentos de estado la dan por construida, pendiente de desplegar y de probar en vivo.
  - El gateway se volvió a desplegar el 22/10 desde `main` en `59ed490`, por otro trabajo (LA-075), y ese commit ya contiene F1. Este código corre ya en el Worker desplegado, aunque la sincronización no se ha probado en vivo.
  - Un hallazgo que cambie lo que añadió F1 (todo `vault-sync-v2.ts`, el doble, el cierre de la v1, el tope y el 413 de la subida de bytes, la miniatura en la bajada, la renovación de la sesión y, en `object-store.ts`, el tope por defecto, `exists`, el 413 y el «no existe» de `isMissingObject`) lleva `aplazar_por: "SEG-SYNC-001 F1"`. Lo demás (las cuentas) también espera a esa prueba, porque es del gateway, pero ese orden lo lleva Claude: un hallazgo no lleva `aplazar_por` solo por estar en el gateway (como en U-GW-01).
- **SEG-SYNC-001, F2** (diseñada, sin construir). Trae:
  - la papelera de 30 días, que usará la purga;
  - los hechos en «espacios», desde `VAULT_FACT_SEQUENCE_BASE`, con `facts: true` y el propósito `vault.fact`;
  - «Borrar su memoria» en los dos ordenadores;
  - el trabajo de fondo en los dos sin pisarse, reclamándolo antes o comprobando los hechos (cómo, no está decidido);
  - las casillas iguales en los dos, la copia automática y, si hace falta, una clave de recuperación nueva.

  Un hallazgo que cambie la forma del contrato v2, la purga, `facts`, la frontera de los espacios o cómo se reparte el trabajo de fondo entre equipos lleva `aplazar_por: "SEG-SYNC-001 F2"`.
- **F33-ENGANCHE-001, la parte del servidor** (diseñada, nada construido; `docs/ENGANCHE-DISENO.md`): una tabla nueva, `vault_conversation_events` (migración 0009), y las rutas `GET` y `POST /api/vault/events`. Espera a SEG-SYNC-001. Lo que toque dónde o cómo irían esas rutas lleva `aplazar_por: "F33-ENGANCHE-001"`.
- Los lotes de U-GW-01 de «Ya conocido» (H19 y H20) cambiarán los imports y las llamadas `deps.repo.*` de estos archivos. Si tu propuesta toca esas líneas, dilo en `se_conserva`.
- No tocan estos archivos: F35, F39, F41, PROVEEDORES-007, F42 (D-113), CONV-MEMORIA-001 (D-114) ni la partición de `handlers.ts` y `Vault.tsx`.

## Pistas (contesta cada una: confirmada, refutada o no_concluyente, con cita)
- **P1, saber qué correos tienen cuenta.** ¿Puede alguien averiguar si un correo tiene cuenta sin saber su contraseña?
  - Compara, campo a campo, el señuelo de login/start (vault.ts 80-86 y 333-367) con la respuesta de una cuenta real (88-103), con lo que guardan las columnas de `vault_users` (0007, 39-104) y con lo que produce `packages/vault-crypto` al crear una cuenta.
  - Mira también la respuesta de register para un correo que ya existe (50-55).
  - ¿Qué frena probar muchos correos seguidos (`getVaultAuthLimiter`, ratelimit.ts 84-96, y su uso en vault.ts 46, 76 y 110)?
- **P2, el token, sacado de dos formas.** `withVaultAuth` saca el token de la cabecera con `extractBearerToken` (auth.ts 92-98). `handleVaultLogout` (vault.ts 134) y `currentSessionHash` (328-331) lo sacan con su propio `replace`. ¿Dan siempre el mismo token? Si alguna cabecera los separa, ¿qué pasa con el cierre de sesión y con «cerrar las demás sesiones» al cambiar la contraseña? jscpd no encontró ningún clon en los cuatro archivos de código, y no midió las pruebas ni el doble.
- **P3, topes de tamaño fuera de `readCappedJson`.** La regla 1 de la cabecera de vault-sync-v2.ts (6-9) y docs/CLOUDFLARE.md (162-163 y 193-197) dicen que los topes se miran antes de leer.
  - ¿Qué lee la subida de bytes (vault.ts 247-261) antes de rechazar un cuerpo que no trae `Content-Length`, o que trae uno que no es un número?
  - ¿Y las rutas de cuenta, que leen con `readBody` (api.ts 83-98)?
  - ¿Pasan todas por un mismo punto (R-34)?
- **P4, cada fallo de Storage con su causa.** ¿Coinciden el estado y el mensaje de `put`, `get`, `exists` y `delete` (object-store.ts 72-152) con la causa que comprueba cada uno?
  - Por ejemplo, ¿qué responde `get` cuando el almacén falla sin que falte el objeto?
  - ¿Qué hace `put` con las dos formas de «no existe» que reconoce `isMissingObject` (155-174)?
  - ¿Qué queda en el registro del Worker cuando falla Storage en la subida o en la descarga de bytes (vault.ts 263-276 y 301-311), comparado con un fallo en una ruta v2 (`upstreamFailure`)?
- **P5, objetos enteros en memoria.** ¿Pasan entero por la memoria del Worker el objeto que se descarga (vault.ts 301-306, con `get` en object-store.ts 102-111) y el que se sube (vault.ts 257)? Las lecturas v2, en cambio, se reenvían en flujo (`passThrough`). ¿Qué pasa con un objeto cerca de `VAULT_OBJECT_MAX_BYTES`? Lo que dependa de los límites de ejecución del Worker va como `deducido`.
- **P6, escrituras a medias en las cuentas.**
  - ¿Qué pasa si `revokeOtherVaultSessions` (vault.ts 164) falla después de que `updateVaultUserCredentials` (156-161) haya escrito? ¿Qué recibe Studio (`changeAccountPassword`, apps/desktop/src/main/vault/account-client.ts 244-266, y `changePassword`, account-manager.ts 336-364), y en qué estado quedan la contraseña del servidor y la de este equipo? Compáralo con D-047.
  - ¿Y si en register falla `issueSession` (67) después de `createVaultUser` (57-65)?
  - ¿Y si llegan a la vez dos registros con el mismo correo (50-65)? ¿Qué responde el Worker y qué escribe en su registro (index.ts 245-268)?
- **P7, un lote que se analiza antes de rechazarse.** La regla 1 de la cabecera (vault-sync-v2.ts 6-9) dice que un cuerpo demasiado grande no llega a analizarse. En records/push (291-300), ¿qué trabajo se hace con un lote de varios registros que pasa de `pushMaxBytes` antes de responder 413? ¿Dice la verdad esa regla?
- **P8, lo que se afirma de Supabase.** ¿Qué afirman de Storage y de PostgREST estos comentarios?
  - los de object-store.ts (20-31, 113-121 y 155-180);
  - los del doble (1-22 y 84-99);
  - el de `VAULT_POSTGREST_MAX_ROWS` (packages/shared/src/vault-sync-v2.ts 37-47).

  ¿Llevan fecha y fuente, o dicen «no comprobado» (R-20)? ¿Dicen lo mismo entre sí, y con D-110 («Lo que queda abierto»), sobre el tope del plan gratuito y su unidad?
- **P9, los parámetros del señuelo.** `decoyLoginStart` lleva `t`, `m` y `p` escritos a mano (vault.ts 347 y 358).
  - ¿Qué los ata a `ARGON2_PARAMS` y `RECOVERY_ARGON2_PARAMS` (packages/vault-crypto/src/kdf.ts 43-50 y 74-78)?
  - ¿Hay una prueba que falle si unos cambian y los otros no?
  - Con D-040, ¿qué pasaría con el señuelo el día que se suban?
- **P10, el mínimo de la contraseña.** D-046 dice que el mínimo de longitud «se valida en servidor», y el JSDoc de `VAULT_MIN_PASSWORD_LENGTH` (packages/shared/src/vault-auth.ts 52-59), que está «validado también en servidor». ¿Qué código del gateway lo hace cumplir en register y en password?
- **P11, qué dice un 422.** `invalid()` (vault-sync-v2.ts 54-56) y `readBody` (api.ts 93-96) responden «el cuerpo no cumple el contrato esperado». ¿Sabe el cliente qué campo falla, como pide R-22? ¿Hay escrita alguna razón para no decirlo?
- **P12, identificadores en la URL.** D-110 (punto 2) y docs/CLOUDFLARE.md (169-170) dicen que los ids van en el cuerpo, nunca en la URL, «para que no queden en registros de acceso». La prueba de los registros (vault-sync-v2.test.ts 99-108) trata las claves de objeto como ids. ¿Qué rutas de la bóveda llevan todavía un identificador en la URL (index.ts 161-168)? ¿Lo explica algún sitio? Si propones cambiarlas, es un cambio del contrato: lleva `aplazar_por: "SEG-SYNC-001 F2"`.
- **P13, las pruebas de las cuentas.** ¿Qué ejercitan las pruebas de vault.test.ts 67-325: los manejadores o los esquemas de `@luxy/shared`?
  - ¿Exige cada una lo que dice su título? Por ejemplo, 68-77, 184-192, 196-210 y 218-229.
  - ¿Qué prueba fallaría si `decoyLoginStart` devolviera otra forma, si login/finish dejara de aceptar el hash de recuperación, si password dejara de cerrar las demás sesiones o si logout no cerrara nada?
  - Los esquemas v1 que prueban 245-325, ¿los usa alguien fuera de las pruebas? packages/shared/src/vault.ts 330-336 dice cuándo se retiran.
- **P14, lo que el doble no imita.** ¿Qué restricciones de `vault_users` y `vault_sessions` de 0007 (39-104 y 117-134) no imita el doble (fixture 537-587)? Si una prueba de cuentas pasara por el Worker, ¿cuál de ellas cambiaría su resultado?
- **P15, la purga y un alta a la vez** (lleva `aplazar_por: "SEG-SYNC-001 F2"`). La purga lista una tanda de medios, borra sus objetos y, en la última llamada, borra la conversación (vault-sync-v2.ts 471-487).
  - ¿Qué pasa con los objetos de un medio que media/push (397-440) da de alta en esa conversación mientras dura la purga, entre dos llamadas o dentro de la última?
  - ¿Y con un records/push con `base: null` que llega justo después?
- **P16, `apps/gateway/CLAUDE.md`.** La regla 3 (13-15) dice que todos los endpoints `/api/*` requieren autenticación con `withMachineAuth`. «Añadir un endpoint» (54-60) dice dónde va cada pieza. ¿Lo cumplen las rutas de la bóveda (index.ts 119-168, vault.ts y vault-sync-v2.ts)? Si no, ¿qué debería decir la regla (R-10)? El paso 5 ya está en «Ya conocido».

## Contexto que puedes consultar (no hace falta leerlo entero)
- `apps/gateway/src/repository.ts` y `repository.test.ts` (ver arriba, U-GW-01).
- Del resto del gateway (U-GW-01):
  - `index.ts`: rutas de la bóveda (119-168), `buildDeps` (201-215) y la captura de errores (245-268);
  - `auth.ts`: `timingSafeEqual` (6-21), `hashToken` (23-30) y `extractBearerToken` (92-98);
  - `env.ts`: el tope del almacén (48-53);
  - `supabase.ts`: `SupabaseError` (5-45), `selectRaw` (119-137) y `update` (219-226);
  - `ratelimit.ts` (84-96) y `handlers/api.ts` (`json`, `errorResponse` y `readBody`, 51-98).
- El contrato compartido (U-SHARED-05):
  - `packages/shared/src/vault-sync-v2.ts`: `VAULT_SYNC_V2_LIMITS` 49-73, cursor 94-108, esquemas de subida 313-426 y purga 505-540;
  - `packages/shared/src/vault-auth.ts`, el contrato de las cuentas;
  - `packages/shared/src/vault.ts` 330-379: la v1 retirada y `VAULT_MAX_OBJECT_BYTES`.
- `packages/vault-crypto/src/kdf.ts` (`ARGON2_PARAMS` y `RECOVERY_ARGON2_PARAMS`; U-CRYPTO-01).
- `supabase/migrations/0007_luxy_vault.sql`:
  - las tablas `vault_*` (39-210);
  - el disparador del recuento (≈275-293);
  - `luxy_expire_vault_sessions` (295-302).

  Con `0008_luxy_vault_media_bucket.sql`, es de U-INFRA-01, y no se modifica.
- Quién usa esta unidad:
  - `apps/desktop/src/main/vault/account-client.ts` y `account-manager.ts` (DM-02);
  - `sync.ts`, `media-sync.ts`, `sync-http.ts` y `sync-gateway.fixture.ts` (DM-01).
- `docs/CLOUDFLARE.md` («Bóveda (sesión de cuenta)», 155-225), `docs/ENGANCHE-DISENO.md` (la parte del servidor), `apps/gateway/CLAUDE.md` y `supabase/CLAUDE.md`.

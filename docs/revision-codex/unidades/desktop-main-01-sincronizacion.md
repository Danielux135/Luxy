# desktop-main-01 · La sincronización v2 de la bóveda: la pasada, los medios, el cable, el coordinador y sus tres almacenes

Orden: 12 de 43 (tramo 3). Modo: arreglos. Esfuerzo: max.
Los números de línea son de `main` en `af2296f`; el código de esta unidad no cambia desde `3ae1890` (07/10).
**Toda la unidad es código de SEG-SYNC-001 F1**, construida y sin probar en vivo: sus arreglos esperan a esa prueba y llevan `aplazar_por: SEG-SYNC-001 F1`. Se lanza solo cuando F2 no se esté construyendo.

## Archivos a leer enteros, de la primera a la última línea (5.090 líneas: código 2.315, fixture de pruebas 158, pruebas 2.617)

| Archivo | Líneas | Comentarios |
|---|---:|---:|
| apps/desktop/src/main/vault/sync.ts | 966 | 18 % |
| apps/desktop/src/main/vault/media-sync.ts | 312 | 22 % |
| apps/desktop/src/main/vault/sync-coordinator.ts | 316 | 23 % |
| apps/desktop/src/main/vault/sync-http.ts | 242 | 16 % |
| apps/desktop/src/main/vault/sync-state-store.ts | 211 | 25 % |
| apps/desktop/src/main/vault/sync-anchor-store.ts | 158 | 42 % |
| apps/desktop/src/main/vault/sync-deleted-store.ts | 110 | 23 % |
| apps/desktop/src/main/vault/sync-gateway.fixture.ts | 158 | 20 % |
| apps/desktop/src/main/vault/sync.test.ts | 1.007 | 7 % |
| apps/desktop/src/main/vault/media-sync.test.ts | 568 | 8 % |
| apps/desktop/src/main/vault/sync-state-store.test.ts | 301 | 4 % |
| apps/desktop/src/main/vault/sync-anchor-store.test.ts | 101 | 7 % |
| apps/desktop/src/main/ipc/vault-sync.test.ts | 640 | 6 % |

No hay `sync-http.test.ts`, `sync-coordinator.test.ts` ni `sync-deleted-store.test.ts`. Los ejercitan `sync.test.ts` y `media-sync.test.ts` (el cable), `ipc/vault-sync.test.ts` (el coordinador, en «la guardia de replica, de punta a punta») y `sync-state-store.test.ts` (las lápidas, en «lapidas locales»).

## Qué hace
Copia entre equipos, por el gateway y con el protocolo v2, los turnos y los medios cifrados de la bóveda.

- `sync.ts` hace la pasada. Pide las capacidades, lee las lápidas, decide el papel del equipo (origen o réplica) y va conversación a conversación: compara el manifiesto entero, baja lo que falta abriéndolo antes de escribirlo y sube lo suyo por lotes con base. Al final llama a `media-sync.ts`.
- `media-sync.ts` hace lo mismo con los medios, que son dos cosas: los bytes cifrados y su registro.
- `sync-http.ts` es el cable que comparten: plazos, el corte al cerrar la bóveda y los fallos separados por su naturaleza.
- `sync-coordinator.ts` decide cuándo corre una pasada (un solo vuelo), marca la conversación que está tocando para que borrar o cambiar el dueño esperen, guarda la guardia de réplica de los envíos (`assertMayWrite`) y hace el diagnóstico local.
- Tres almacenes guardan lo que la sincronización necesita en este equipo, con políticas de lectura distintas a propósito: el estado (sellado), el ancla del papel y las lápidas (los dos sin sellar).
- `sync-gateway.fixture.ts` monta el Worker de verdad sobre el Supabase falso del gateway para las pruebas.

La lanza el botón «Sincronizar» de Privado por el canal `vaultSync` (`handlers.ts`); en F1 no hay disparos automáticos. `vaultSyncDiagnose` da el diagnóstico.

## Decisiones que mandan aquí (de DECISIONS.md lee solo la sección de cada una)
- **D-110**: la sincronización v2. Lee la sección entera.
  - Sin migración. Protocolo v2 (`packages/shared/src/vault-sync-v2.ts`): los ids viajan en el cuerpo y no en la URL, y las páginas siguen hasta llegar vacías porque PostgREST recorta a `max_rows` (1000) sin avisar.
  - El v1 responde 426 antes de autenticar. Un gateway viejo responde 404 a las capacidades, y entonces Studio no sincroniza y lo dice.
  - De `VAULT_FACT_SEQUENCE_BASE` (1e9) en adelante es de los hechos de F2: la subida de turnos lo rechaza y las lecturas lo filtran.
  - Nada remoto pisa nada local: la misma secuencia con otro `recordId` congela la conversación «en dos versiones», sin borrar nada; se baja antes de subir; lo que llega se abre antes de escribirlo.
  - Borrar en F1 es una lápida local (`vault/sync-deleted.json`), sin sellar y escrita antes de borrar: esa conversación ni sube ni baja, y la copia del servidor se queda hasta la papelera de F2.
  - Punto 7, la réplica: un equipo que encuentra en el servidor conversaciones que no tiene queda como réplica, no envía, y su trabajo de fondo no corre hasta tener los hechos de F2. El código aplica una regla más estrecha, a propósito (trampa 9).
  - Sincronizar es trabajo de fondo (D-106): sin espera de usuario y sin `touch()`. Si la bóveda se cierra a mitad, la pasada se para y lo dice.
  - La pantalla dice lo que se copió y lo que no (D-093).
  - Tope por archivo: 90 MiB en el protocolo; el gateway anuncia `VAULT_OBJECT_MAX_BYTES` (50.000.000 por defecto, el límite del plan gratuito), y un 413 de Storage es «saltado», no una avería.
  - Las respuestas de Daniel para F2 (07/10) están en la misma sección: papelera de 30 días, «Borrar su memoria» en los dos ordenadores, copia automática, trabajo de fondo en los dos sin pisarse, casillas iguales en los dos y, ante dos versiones, tener ya la copia.
- **D-048**: sincronizar autoriza con la sesión de la cuenta, nunca con el token de máquina. Un 401 borra la sesión guardada en vez de reintentar con el mismo token, y la sesión caduca y con ella la sincronización.
- **D-045**: con varias personas, la propiedad y la autorización de cada registro son por usuario, no por `vault_id`. Lo cita la cabecera de `sync.ts` (7-9), junto a D-046.
- **D-050**: los bytes van a un bucket privado de Supabase Storage. Suben antes que el registro, y el gateway rechaza un registro cuyos bytes no están. Todos son `application/octet-stream`. Un archivo demasiado grande se salta y se cuenta, y la sincronización sigue. Los objetos huérfanos quedan sin limpieza.
- **D-106**: el trabajo de fondo, «Sincronizar» incluido, no cuenta nunca como actividad, aunque se lance con un botón. Cuarta ronda: la pasada deja para la siguiente los TURNOS de una conversación con un envío en curso, lo mira antes de subir y justo antes de cada escritura de lo bajado, sin esperas en medio, y sus medios sí viajan.
- **D-099**: «Borrar su memoria» borra solo en este equipo y no viaja. Si un día se quiere global, el camino honesto es un turno nuevo e inmutable que anule la memoria, no un borrado remoto.
- **D-108, punto 7**: el enganche (`conversation-owners.json`) y la reescrita (`memory-relink.json`) no suben. La foto de perfil copiada sí subiría, como medio. Cuando exista F33-ENGANCHE-001, la reescrita viajará como un registro nuevo sellado, con `basedOn` y `ownerEventId`.

## Reglas del repositorio que lo fijan
- `CLAUDE.md`, el cierre: «Sincronizar» no toca los turnos de una conversación con un envío en curso (sus medios sí viajan), y el trabajo de fondo nunca mantiene abierta la bóveda.
- `CLAUDE.md`, el enganche: vive en `vault/conversation-owners.json`, sólo en este equipo, y «Sincronizar» no lo sube. La ficha que sella main va dentro del turno, y esa sí la sube, sellada como cualquier turno.
- `CLAUDE.md`, código: toda entrada externa se valida con Zod (aquí, cada respuesta del gateway); los mensajes que ve el usuario dicen qué hacer y no vuelcan la traza; los logs son de una línea y pasan por `redact()`; cada dominio tiene sus clases de error.
- `CLAUDE.md`, pruebas: `npm test` nunca llama a una API real, y Supabase va con un cliente falso. Aquí el falso es el del gateway, con el Worker de verdad delante (trampa 27).
- R-23 (§4 bis) deja fuera `conversation-store.ts`: no se pasa a asíncrono sin una D nueva (D-106, D-110). Por eso `appendRemote` es síncrono (trampa 4).

## Trampas (parecen fallos y son deliberadas)

**La pasada de los turnos (`sync.ts`)**

1. Dos versiones se CONGELAN: ni sube ni baja, no se borra nada y se dice. Lo detectan `twoVersions` (654-669: la misma secuencia con otro registro, o el mismo registro en otra secuencia), un `occupied` al escribir (786-790) y un `conflict` al subir (932-936), y lo apunta `freeze` (671-681). Una congelada ya no se pregunta al servidor (546-550; prueba 335-359). En F1 no hay forma de descongelarla: separarla es F3.
2. El manifiesto entero en cada pasada, sin fiarse de un «hasta aquí» guardado (24-27). Si el servidor tiene menos turnos de los que se le subieron, se avisa (`serverLost`, 605-610) y se resuben como cualquier otro.
   - Las tres listas piden hasta una página VACÍA: conversaciones (449-451), manifiesto (646-650) y medios (`media-sync.ts` 114-116). Es D-110, punto 2.
   - Una página que no avanza se toma por respuesta inválida, para no dar vueltas sin fin (452-453 y 640-642).
3. Primero bajar y después subir (616-624). Lo bajado se abre antes de escribirse, y tiene que ser de esa conversación, con el `recordId` del manifiesto y dentro del rango de los turnos (724-751). El primero que falla detiene la conversación: lo anterior se guarda y lo de detrás no, para no dejar un hueco (694-701 y 753-758).
4. `write` (763-797): entre comprobar «ocupada o borrada» y escribir no hay ningún `await`, y `appendRemote` es síncrono de principio a fin a propósito (`conversation-store.ts` 453-455). No lo pases a asíncrono (R-23).
5. Los rechazos de la subida hacen cada uno lo suyo (926-959):
   - en un 409 `records`, un `duplicate` cuenta como copiado y no como subido (937-938; prueba 834-848), y un `pending` vuelve a pedir el manifiesto;
   - `base-mismatch` y `pending` dan como mucho `MAX_ROUNDS` vueltas, y después la conversación falla con su motivo (124-125 y 563-571);
   - `conversation-missing` no vuelve a crear la conversación en la misma pasada, porque podría ser una purga (947-954);
   - un 404 es «de otra cuenta» (920-924);
   - un 413 parte el lote en dos, y uno suelto que no cabe se cuenta como no subible (909-919).
6. Lo que no cumple la forma exacta del contrato no viaja y se cuenta (`notUploadable`, 873-877; prueba 573-581). La fecha tiene que volver byte a byte por la atadura de D-108 (`canonicalIsoSchema`, contrato 126-140). Lo mismo un registro que no cabe ni solo (`planBatches`, 837-840).
7. Una conversación con secuencias repetidas en este equipo (`local-duplicates`) no se sube hasta decidir cuál vale (551-555 y 596-599; prueba 555-571).
8. Cada conversación tiene su propio fallo (297-331).
   - Solo paran la pasada la bóveda cerrada (299-302 y 310-314: esa conversación queda `interrupted` y el resto `not-reached`), la sesión caducada, dos fallos de red seguidos (`TRANSPORT_STREAK_LIMIT`, 126-127), unas lápidas ilegibles (255-261), un gateway viejo o un protocolo desconocido (401-420) y la falta del almacén de medios (351-356). Entonces no se da nada por bueno.
   - `syncVault` solo lanza si no puede ni empezar (150-168); lo demás va en el resultado.
9. `decideRole` (458-498) NO aplica la regla literal de D-110, punto 7. Su comentario (466-471) explica por qué: con ella, el ordenador de siempre quedaría como réplica y Privado dejaría de enviar. Lo fija la prueba de 924-935. El ancla se escribe ANTES que el estado, y si no se puede escribir la pasada se para (473-474 y 489-496).
10. Solo se enseñan los motivos de los errores de Luxy, ya redactados; uno del sistema se cambia por un texto genérico, porque trae rutas del equipo (`messageOf`, 233-241; `media-sync.ts` 166-170). El registro de la pasada solo lleva cifras (197-211; prueba `ipc/vault-sync.test.ts` 397-407).
11. Los topes de la pasada son el mínimo entre los de este Studio y los que anuncia el servidor (422-437).

**Los medios (`media-sync.ts`)**

12. Va separado de `sync.ts` a propósito (3-5). Bytes antes que registro, al subir y al bajar (9-12, 224-241 y 286-303).
    - Sin su conversación en el servidor no sube ni un byte: espera y se cuenta (`onServer`, 63-71 y 180-185; `serverPresence`, `sync.ts` 370-399). Antes los bytes subían y se quedaban sin fila que los nombre (prueba 371-395).
    - Con «solo esta conversación» se pregunta la lista UNA vez (`sync.ts` 391-396; prueba 397-417).
13. Un archivo por encima del tope se salta sin subir un byte (212-216; prueba 231-247), y un 413 de los bytes o del alta es «saltado», no una avería (230-233 y 249-252; D-110, punto 10). Un 503 para la pasada: falta el almacén (159; `sync.ts` 351-356).
14. Los medios de una conversación con un envío en curso SÍ viajan; los de una borrada en este equipo, no (22-23, 59-62, 178, 284 y 291; D-106, cuarta ronda; prueba 334-348). Por eso el `isBusy` de los medios solo mira el borrado (`handlers.ts` 1965-1967).
15. La lista de borradas se toma al empezar (`deleted`) y se vuelve a leer del disco justo antes de escribir (`isDeleted`, 59-60): no es redundante.

**El cable (`sync-http.ts`)**

16. Los ids van siempre en el cuerpo (D-110, punto 2; prueba `sync.test.ts` 652-653), salvo la clave opaca de un objeto. Esa excepción la explica solo el comentario de 16-17; D-110 no la nombra. Hay 30 s para JSON y 10 minutos para bytes (20-21). El corte por cierre de la bóveda (`locked`: la pasada se para sin darse por buena) se distingue de un tiempo agotado (`transport`) mirando la señal de la pasada (72-75, 82-101, 115-130 y 193-202). La excepción que R-14 hace con «Sincronizar» es de las llamadas del gateway a Supabase (decisión de Daniel del 23/10), no de este archivo.
17. El cuerpo de una respuesta de error no se lee ni se enseña, pero se suelta para no dejar la conexión colgada (132-136, 156-159 y 206-213). El motivo de un error de red no se guarda, porque puede traer la URL entera (94). `putObject` copia los bytes a propósito (170-172). Un 401 olvida la sesión (104-113; D-048).

**El coordinador (`sync-coordinator.ts`)**

18. Un solo vuelo: si llega otra petición mientras corre una pasada, se hace UNA más al terminar, y todas las que esperaban reciben ese resultado. Varias conversaciones distintas pendientes se juntan en una pasada de todo (5-8 y 108-146; prueba `ipc/vault-sync.test.ts` 244-267).
19. `assertMayWrite` (235-253):
    - una lista de borradas que no se lee NO bloquea los envíos (243-246), aunque sí para la sincronización (`sync.ts` 255-261) y el borrado (prueba `ipc/vault-sync.test.ts` 325-333);
    - si el estado sellado no se lee, manda el ancla (260-287), y `sealedGuard` solo guarda una lectura buena y se olvida al cerrar la bóveda y tras cada pasada (87-100 y 175-176);
    - un fallo al leer el ancla cuenta como ilegible, que es réplica: lo prudente (279-285; `sync.ts` 500-507).
20. En F1 una réplica no deja de serlo: `factsBootstrapped` vale siempre `false` (`sync-state-store.ts` 13) y nada lo cambia hasta F2 (D-110, punto 7). `REPLICA_BLOCKED` lo dice (62-66).
21. `diagnose` (289-315) no descifra nada y funciona con la bóveda cerrada, a propósito: es lo primero de la prueba en vivo (`handlers.ts` 4396-4403; prueba `ipc/vault-sync.test.ts` 372-395).
22. Sincronizar es trabajo de fondo: ni `beginUserWait` ni `touch()` (22-24; prueba `ipc/vault-sync.test.ts` 359-370). En F1 solo la lanza el botón (`handlers.ts` 4385-4386).

**Los tres almacenes**

23. `sync-deleted-store.ts` y `sync-anchor-store.ts` NO van sellados, a propósito: sellarlos ataría el borrado y el papel a la llave (lápidas 10-14; ancla 23-26).
    - Un `sync-deleted.json` que existe y no se entiende NO se da por vacío, porque resucitaría lo borrado: se paran la sincronización y el borrado (16-17, 54-66 y 105-110; prueba `sync-state-store.test.ts` 290-300).
    - Un ancla que no se entiende es `unreadable`, y cuenta como réplica (62-67 y 82-89).
24. `sync-state-store.ts` hace lo contrario: si no abre, se borra y se empieza de cero, porque todo lo que hace la sincronización es idempotente (22-27 y 136-149). No con la bóveda cerrada, porque la llave se pide antes (115-120), ni con un fallo de E/S (127-130). Si ni siquiera se puede borrar, lanza (139-146). Las tres políticas son deliberadas: no las unifiques.
25. Una réplica no se rebaja nunca: ni con `record` (121-130), ni en `decideRole` (`sync.ts` 493-495), ni porque se pierda el estado (pruebas `sync.test.ts` 960-975 e `ipc/vault-sync.test.ts` 619-630). `remove` solo deshace el ancla de una entrada en la cuenta que no llegó a escribir `vault.json`, y su fallo se ignora a propósito (145-157; `vault-service.ts` ≈418-426).
26. `deviceId`, `factsBootstrapped` y `autoSync` no hacen nada en F1 (7-13): son de F2 (quién hace el trabajo de fondo y la copia automática). No es código muerto.

**Las pruebas**

27. `sync-gateway.fixture.ts` monta el Worker de verdad sobre el `FakeSupabase` del gateway, y no un objeto que imite respuestas, porque las 84 pruebas de la v1 pasaban con los tres fallos de SEG-SYNC-001 dentro (4-11). No lo sustituyas por mocks.
    - Se importa por una ruta en una variable a propósito: el gateway es otro paquete, con otro tsconfig (13-15, 52-53 y 90-93).
    - Cambia `globalThis.fetch` porque el Worker habla con Supabase por el global y Studio por el suyo (97-99), y `stop` lo devuelve.
28. `media-sync.test.ts` falsea en el índice el tamaño de un medio en vez de generar archivos de decenas de megas (111-125). La prueba de 501 medios lleva 120 s de tope (292-308). El 409 `conversation-missing` del alta se prueba aunque una pasada normal ya no lo alcance (518-526).
29. `sync.test.ts` mete en el servidor, sin pasar por el gateway, lo que habría subido otro equipo (`sembrar`, 141-167).

## Ya conocido (no lo reportes como nuevo)
Lo que no cita una D está en los documentos de estado y en la revisión de otras unidades, fuera de esta copia.
- **D-110, «Lo que queda abierto»**: un archivo que supera el tope real de Storage se vuelve a subir en cada pasada antes de recibir el 413; que el plan gratuito de Supabase limite a 50 MB por archivo es un dato externo sin comprobar; y corregir el pie de foto no viaja (F3).
- **D-050, «Lo que se asume»**: los objetos huérfanos del almacén no tienen limpieza.
- **D-106, «Sabido y no arreglado»**: «Sincronizar» no es una espera del usuario, así que una pasada larga se puede cortar por inactividad, y no se reintenta sola.
- **D-099**: «Borrar su memoria» no viaja. En otro equipo ya sincronizado la memoria sigue, y si el `.jsonl` de aquí desaparece y se vuelve a sincronizar, la memoria vuelve. F2 lo cambia.
- **Lo que no sube en F1, por diseño** (documento de estado, fuera de esta copia, y D-108, punto 7):
  - `characters.json` (la identidad de Lía, su semilla y su receta) y los avatares;
  - `catalog.json`, `relation.json` e `image-attempts/`;
  - `recap.json`, donde vive la memoria de 18 de las 22 conversaciones (recuento del 25/09);
  - el enganche (`conversation-owners.json`) y la reescrita (`memory-relink.json`). La foto de perfil copiada al enganchar sí subiría, como medio, a una conversación que en el otro equipo no tiene dueño.
- **D-108, «Lo que queda abierto»** (revisión de la décima): cuando «Sincronizar» baja una memoria sellada de otro equipo a una conversación que aquí no tiene dueño, una fila `applied` se lee `done` («ya se escribió a partir de ella», falso) y una `not-needed` queda terminal.
- **F35-CORTADAS-001** (anotado, sin empezar): el diagnóstico local (`diagnose`) mira la integridad de los archivos, no si una respuesta está entera.
- **F9-VAULT-001, «Lo que falta»**: los personajes no se sincronizan (`F9.27`, sin empezar), y la sincronización entre dos equipos no se ha hecho nunca de verdad (`LA-033`, pendiente).
- **Del tramo 2, verificado y aplazado por SEG-SYNC-001**, sin decisión de Daniel (unidad desktop-main-11):
  - H01: si la bóveda se cierra mientras un borrado espera a que la pasada suelte la conversación (`settled`, `sync-coordinator.ts` 206-219), el borrado sigue con la bóveda cerrada, deja en disco restos cifrados (su resumen, sus escenas y sus pendientes) y enseña un error.
  - H04: una réplica corre igual el trabajo de fondo (catálogo, pendientes, relleno y reescritura), porque la guardia de réplica solo se mira en el envío (`assertMayWrite`). D-110, punto 7, dice que no debe correr. Se arregla antes de estrenar el segundo ordenador; R-34 ya cuenta esa guarda entre sus barreras.
  - P10 (confirmada): `SYNC-F1-05`, `SYNC-F1-06`, `SYNC-F1-07` y `F1-R1-01` no están definidos en ningún documento, y solo los explican las cabeceras del código. Aquí pasa lo mismo con `F1-R1-02`, `GW-F1-02`, `GW-R2-01` y `T2R-02`, y con los «T2» y «T3» de los títulos de las pruebas. Lo mide R-09.
- **Decidido por Daniel, sin aplicar** (28/10, unidad desktop-main-11, J-10): adjuntar en Privado tendrá un tope de 1,5 GB, y un archivo de más de 50 MB avisará de que se guarda en este equipo pero no viajará con «Sincronizar». La cifra del aviso debe salir del tope que anuncia el servidor si se conoce, no de un número fijo. Hoy ese tope solo se conoce dentro de una pasada (`capabilities`, `sync.ts` 401-438).

## Trabajo en curso que la toca
Todo esto está en los documentos de estado, fuera de esta copia. Lo que toque una de estas zonas se propone igual, con su ID en `aplazar_por`.

- **SEG-SYNC-001 F1** (construida en `3ae1890`, sin probar en vivo): es TODA esta unidad. Sus lotes esperan a esa prueba (lo dice el plan de la revisión, fuera de esta copia), y cada hallazgo lleva `aplazar_por: SEG-SYNC-001 F1`.
  - La prueba prevista: comprobar el gateway sin datos (`/health`, las capacidades con 401 y el v1 con 426) y después, con Daniel, una conversación desechable y la sincronización completa.
  - El gateway con las rutas v2 ya está en producción: salió con el despliegue del 22/10 (`LA-075`, desde `59ed490`), sin esas comprobaciones. Un arreglo que cambie la forma del contrato (`vault-sync-v2.ts`) o el gateway obliga a volver a desplegar: dilo en `arreglo_minimo`.
- **SEG-SYNC-001 F2** (diseñada, sin construir; este tramo espera a que no se esté construyendo):
  - los hechos y el segundo ordenador: la identidad de Lía, las fichas, los enganches, la reescritura, las exclusiones, el cuaderno y el catálogo;
  - la papelera de 30 días, que sustituye a la lápida local y a `DELETED_BLOCKED`;
  - «Borrar su memoria» en los dos ordenadores;
  - la copia automática (hoy solo hay botón);
  - el trabajo de fondo en los dos sin pisarse (el `deviceId` del estado);
  - las casillas iguales en los dos.

  Toca `sync-deleted-store.ts`, los campos de F2 de `sync-state-store.ts` (7-13), la guardia de réplica (`decideRole`, `assertMayWrite` y `REPLICA_BLOCKED`) y el rango de los hechos. Lo que cambie esas zonas lleva `aplazar_por: SEG-SYNC-001 F2`. Antes de estrenar el segundo ordenador falta `LA-062` (confirmar la clave de recuperación).
- **F33-ENGANCHE-001**, la parte del servidor (diseñada; espera a SEG-SYNC-001): hará viajar el enganche y la reescrita (D-108, punto 7).
- **La partición de `handlers.ts`** (REV-CODEX-001, sin empezar): moverá la construcción de `SyncCoordinator` (`handlers.ts` 1944-1990) y los canales de la sincronización (4382-4420). `ipc/vault-sync.test.ts` registra los manejadores con `registerIpcHandlers` de `./handlers.js` y un contexto con `syncLedger`, e `index-wiring.test.ts` exige `syncLedger: {` en `index.ts`. Una propuesta sobre esas piezas dice cómo encaja con la partición.
- **F35-CORTADAS-001** (anotado; va después de la prueba en vivo de F1): ver «Ya conocido». F35-BORRAR-001 es de pantalla y no toca esta unidad.
- **F41-ESTUDIO-IMAGEN-001** (`blocked`, en diseño): las fotos del estudio se guardarán aparte y solo en este equipo, y viajará la que se lleve a una conversación; la sincronización del estudio vendrá después. No se propone nada para prepararlo.
- **Pruebas pendientes de Daniel**: `LA-033` (la bóveda con dos equipos y dos cuentas) y `LA-062`.
- PROVEEDORES-007 (D-112), F39, F42 (D-113) y CONV-MEMORIA-001 (D-114) no tocan esta unidad.

## Pistas (contesta cada una: confirmada, refutada o no_concluyente, con cita)
Las reglas de §4 bis que más tocan esta unidad son R-05, R-07, R-13, R-14, R-22, R-23, R-34 y R-38. Aplícalas como dicen; estas pistas no repiten lo que ellas ya piden.

- **P1, el papel con «solo esta conversación».** Con ese alcance `serverIds` vale `null` (`sync.ts` 278-291), y `decideRole` (476-498) decide con `localCount` y `serverIds`.
  - Piensa en un equipo sin ancla, porque entró en la cuenta con un Studio anterior a F1 (el caso que nombra el comentario de 466-467), y sin conversaciones propias. ¿Qué papel queda tras una primera pasada de «solo esta conversación» que baja una, y tras la siguiente, de todo?
  - Compáralo con D-110, punto 7, y con lo que fijan las pruebas de «el papel de cada equipo» (`sync.test.ts` 907-984).
- **P2, qué frena la parte de los medios.** La cabecera de `sync-coordinator.ts` (9-13) dice que la pasada no empieza una conversación con un borrado, un «borrar su memoria», un cambio de dueño o un envío en curso. Para los medios, `isBusy` solo mira `erasingInFlight` (`handlers.ts` 1965-1967), y bajar un medio va bajo `hold` (`media-sync.ts` 194).
  - ¿Qué otras operaciones escriben el índice de medios de una conversación mientras la pasada puede estar bajando medios de ella? Por ejemplo, `setCaption`, que reescribe el índice entero después de un `await` (`media-store.ts` 262-305), o la copia de la foto de perfil al enganchar, que espera con `settled` (`handlers.ts` 3311-3315).
  - ¿Puede perderse una línea del índice? ¿Dicen la verdad esa cabecera y la de `sync.ts` (36-38)?
- **P3, medios que suben cada vez.** D-110 ya sabe de uno: el que pasa el tope real de Storage (ver «Ya conocido»).
  - ¿Qué otros medios suben sus bytes en cada pasada sin llegar a darse de alta? Por ejemplo, con un 409 `conflict`, `object-missing` o `space` (`media-sync.ts` 258-278), con un 404 (253-257), o cuando falta en disco la miniatura y el original ya ha subido (`readBlob`, 198-208; 224-228).
  - ¿Qué queda en el servidor cada vez? ¿Distingue el informe un fallo pasajero de uno que se repetirá siempre?
- **P4, lo que confirma un 200 de la subida de turnos.** Un 200 de `records/push` se da por bueno si cumple `vaultV2PushStoredResponseSchema` (`sync.ts` 900-907).
  - ¿Se comprueba que sus `results` son los registros del lote? Si `results` llega vacío o con menos registros, ¿qué cuenta como subido y qué apunta el estado (`uploaded`, 962-964)?
  - Compáralo con la regla 2 de `media-sync.ts` (13-15) y con su prueba (`media-sync.test.ts` 310-321).
- **P5, lo que los documentos dicen de esta unidad.** D-106, en «Sabido y no arreglado», dice qué pruebas cierran la bóveda a mitad de una sincronización y qué hace `syncVault` al cortarse. D-099 atribuye a un comentario de `sync.ts` que la subida es idempotente por (bóveda, conversación, secuencia). ¿Cuadra eso con `syncVault` (150-190), con la cabecera de `sync.ts` (17-38) y con las pruebas de esta unidad? Si no, el arreglo sería de `DECISIONS.md`, no del código.
- **P6, escribir a disco de forma atómica.** Los tres almacenes de esta unidad repiten temporal + `fsyncSync` + `renameSync`: el ancla (133-142), las lápidas (92-101) y el estado (197-206). jscpd mide los dos primeros como el mismo bloque de 20 líneas, y el tercero, parecido a `memory-relink-store.ts` y a `conversation-owner-store.ts`. `conversation-store.ts` tiene su propio `replaceFileAtomically` (73), privado.
  - En `apps/desktop/src/main`, fuera de las pruebas, hay 18 archivos que escriben con temporal + `renameSync`, y 8 llaman a `fsyncSync` (medido en `af2296f`).
  - ¿Cabe un único ayudante de ESCRITURA, sin tocar las tres políticas de LECTURA (trampas 23 y 24)? ¿Dónde falta el `fsync`, y es a propósito en alguno?
- **P7, leer las lápidas y la lista de medios.** `SyncDeletedStore.has()` vuelve a leer y validar el archivo entero en cada llamada (72-74). Se llama en cada lote bajado (`sync.ts` 778), dos veces por medio (`media-sync.ts` 178 y 291) y en cada envío (`assertMayWrite`, `sync-coordinator.ts` 242).
  - ¿Cuánto cuesta con muchas lápidas y muchos medios? ¿Se puede leer una vez por paso sin perder la comprobación «justo antes de escribir» (`media-sync.ts` 59-60)?
  - Con «solo esta conversación», ¿cuántas páginas de la lista de medios de toda la cuenta pide la pasada (`media-sync.ts` 105-120 y 129-147)?
- **P8, el contrato del fixture, copiado a mano.** `sync-gateway.fixture.ts` describe a mano lo que usa del gateway (`FakeSupabaseLike`, `GatewayFixtureModule` y `WorkerModule`, 18-50) y lo importa por una ruta en una variable (trampa 27).
  - ¿Qué avisaría, y en qué paso de `npm run check`, si el gateway cambiara la forma de `seedVaultAccount`, `fakeEnv` o `FakeSupabase`?
  - ¿Hay una forma de comprobarlo que respete el motivo de la trampa?
- **P9, pruebas repetidas y andamiaje.**
  - ¿Qué casos se prueban dos veces entre `sync.test.ts` e `ipc/vault-sync.test.ts`, y qué añade cada copia? Por ejemplo, «solo esta conversación» (`sync.test.ts` 656-676 e `ipc/vault-sync.test.ts` 227-236) o una réplica que pierde su estado sellado (960-975 y 619-630).
  - Cuatro archivos de pruebas repiten el mismo andamiaje: `memoryDeviceKeys`/`memoryKeys`, `turn`, `machine`/`equipo`, `deps`, `PASSWORD` y `FAST`. ¿Conviene un arnés común junto al fixture, sin cambiar lo que fija cada prueba?

## Contexto que puedes consultar (no hace falta leerlo entero)
- `packages/shared/src/vault-sync-v2.ts` (unidad shared-01-contrato-boveda): los topes (59-73), las rutas (75-85), `vaultV2NextCursor` (94-108), las formas canónicas (114-158), la subida de turnos (313-426) y la de medios (428-503).
- `apps/gateway/src/handlers/vault-sync-v2.ts` y `apps/gateway/src/fake-supabase.fixture.ts` (unidad gateway-crypto-infra-01-boveda-servidor): lo que responde de verdad el servidor.
- `apps/desktop/src/main/ipc/handlers.ts` (unidad desktop-main-11): la construcción de `SyncCoordinator` con `isBusy` (1944-1990), los canales (4382-4420), `sync?.settled` (1485, 2902 y 3315), `noteDeleted` (1498), `forgetConversation` (1564) y `assertMayWrite` (5837, 5956 y 6996).
- `apps/desktop/src/main/vault/conversation-store.ts` (unidad desktop-main-03): `replaceFileAtomically` (73), `RemoteAppendError` (≈159-170), `verifyRecord` (≈360), `syncView` (≈440), `appendRemote` (≈446-459) y `clearMemory` (≈756).
- `apps/desktop/src/main/vault/media-store.ts` (unidad desktop-main-10): `rawRecords` (124), `rawBlob` (138), `acceptRemote` (157-176) y `setCaption` (262-305).
- `apps/desktop/src/main/vault/vault-service.ts` (unidad desktop-main-02): `adoptAccountKey` (≈338; el ancla, ≈418-426), `setAsideLocalVault` (≈591) y `onLock` (≈714). `apps/desktop/src/main/index.ts` (unidad desktop-main-09) monta `syncLedger` (≈427-430).
- `apps/desktop/src/shared/ipc.ts` (unidad desktop-renderer-02): el contrato IPC de la sincronización (≈2332-2480: alcance, estados de cada conversación, motivos de parada e informe de medios).
- `apps/desktop/src/renderer/vault-sync-status.ts` (unidad desktop-renderer-01): cómo resume la pantalla el resultado.
- `DECISIONS.md`: la sección de D-110 entera.

# CLAUDE.md — contexto de trabajo en Luxy

En Luxy Remote para Windows, el control con anfitrión elevado usa sólo el token que el programa ya posee. Requiere par autenticado, sesión vigente y escritorio ordinario de la misma cuenta, más consentimiento local: puntual en cada sesión, o confirmado una vez en el alta y recordado por sólo-clave (sin Windows Hello), de modo que cada reconexión entra con un clic mientras el PC esté desbloqueado y Luxy abierto. Retirarlo desde el menú del PC corta el control y bloquea la reentrada. La decisión y sus límites están en `DECISIONS.md` (F8-REMOTE-001, Entrada en el escritorio de la cuenta actual).

Instrucciones para agentes que trabajen en este repositorio. Es un complemento
del `README.md`, no un resumen: aquí solo hay lo que hace falta para **cambiar
código** sin romper el diseño.

## Lectura obligatoria y relevo con Codex

Antes de investigar, planificar o editar, lee en este orden:

1. `PROJECT-STATE.md`.
2. `CURRENT-TASK.md`.
3. `MASTER-PLAN.md`.
4. `DECISIONS.md`.
5. `CHANGELOG-WORK.md`, `TEST-RESULTS.md` y `LOCAL-ACTIONS.md`.
6. `AI-WORK-PROTOCOL.md`.

Si estás en un ordenador recién clonado y nada arranca, empieza por
`docs/ARRANQUE-ORDENADOR-NUEVO.md`: explica qué falta a propósito en el
repositorio y en qué orden se regenera.

Estos archivos son la memoria compartida de Claude y Codex. No repitas una
auditoría ya registrada: verifica sólo lo que pueda haber cambiado en el
worktree real. Si el repositorio contradice la documentación, detén la edición,
registra la discrepancia y actualiza primero `PROJECT-STATE.md`.

Sólo una IA escribe en este worktree a la vez. Antes de entregar el turno a
Codex, actualiza la documentación de continuidad. Al recibirlo, conserva todos
los cambios existentes; nunca limpies el worktree para ajustarlo al plan.

Todo paso del plan tiene un ID. Cuando un paso empieza, se bloquea, se completa
o cambia de alcance, actualiza `CURRENT-TASK.md` y añade evidencia a
`CHANGELOG-WORK.md` en ese momento. Sin archivos, comandos, resultados reales y
siguiente paso documentados, el trabajo no está terminado.

Un número nuevo de `LA` o de `D` sigue al último de su archivo. Dos copias del
repositorio (otra rama o un worktree) numeran cada una por su cuenta, así que
al unir una copia lo que choque se renumera: conserva el número la entrada que
lo llevaba primero en git, y la otra pasa al siguiente libre con una línea
«Antes `LA-0NN`». `docs.test.ts` falla si un número se repite. Así nacieron
los cinco duplicados renumerados el 2026-10-14 (tabla en `LOCAL-ACTIONS.md`).

## Qué es Luxy

Agente personal con Luxy Studio como interfaz principal en Windows. Studio crea
y sigue trabajos reales; Telegram queda como canal secundario para órdenes
rápidas y avisos. El agente ejecuta en el PC o portátil elegido usando Claude
Code, Codex CLI o APIs HTTP configurables.

## Arquitectura del monorepo

La grabación de la obra vive en la administración Git local de cada worktree y se valida con `worksiteRecordingSchema`. El gateway conserva sus eventos y estadísticas habituales. La papelera cifra los diarios con los demás archivos del trabajo. El detalle de Trabajos sólo solicita los parches de la máquina de ejecución.

La isla de Windows vive en `apps/desktop/src/main/island/` y tiene su propio preload y renderer. Su documento sólo recibe estados públicos cerrados. Una selección o captura se liga a la ventana externa del gesto, se revisa en memoria y sólo sale después de la acción explícita. Abrir la bóveda retira la isla e invalida cualquier captura o respuesta pendiente. La visibilidad y la posición por monitor viven en las preferencias locales de la isla. El modo bajo demanda registra el atajo sin mostrar una ventana al arrancar.

```
packages/shared/   tipos, esquemas Zod y logica PURA (sin E/S)
apps/gateway/      Cloudflare Worker: unica pieza publica
apps/agent/        ejecutor local (Node en Windows)
apps/desktop/      Studio Windows (Electron/React, IPC y secretos cifrados)
supabase/migrations/  SQL acumulativo
scripts/           PowerShell para Windows
docs/              documentacion
```

**Regla estructural:** `packages/shared` no importa `node:*` ni tipos de
Workers. Lo consumen los dos lados. Si una función necesita disco o red, va en
`apps/agent` o `apps/gateway`, no en shared.

### Responsabilidades

| Paquete   | Hace                                                                                                      | No hace                        |
| --------- | --------------------------------------------------------------------------------------------------------- | ------------------------------ |
| `shared`  | parser de comandos, router automático, selección de máquina, redacción, validación de rutas, esquemas Zod | E/S, red, disco                |
| `gateway` | autorización, cola, API de Studio, webhook y mensajes de Telegram                                         | ejecutar código local          |
| `agent`   | worktrees, spawn, proveedores, pruebas, cola de eventos                                                   | hablar con Supabase o Telegram |
| `desktop` | trabajos, conversaciones, comparación, configuración, aprobaciones y estado local                         | exponer tokens al renderer     |

El agente **nunca** habla con Supabase ni con Telegram directamente. Solo con el
gateway, y solo saliente.

Las decisiones de Studio también pasan por el gateway: aplicar crea un commit
en la rama aislada y descartar elimina el worktree. Ambas exigen confirmación;
ninguna mezcla la rama principal ni hace `push`.

Si un proyecto editable todavía no tiene `.git`, el agente crea `.gitignore`
si falta, excluye secretos, dependencias y salidas generadas, y crea el commit
local `estado inicial` sin remoto antes de preparar el worktree. Con
`allowEdits: false` no se inicializa y permanece en solo lectura.

Conversaciones reutiliza los trabajos y eventos persistentes: la metadata agrupa
conversación, turno y columnas de comparación. Es un modo de solo lectura: no
crea worktree, no concede herramientas y no ejecuta comprobaciones. Codex exige
sandbox `read-only`; Claude bloquea herramientas de escritura, comandos y red.
Cada respuesta produce una memoria estructurada separada del texto visible. El
gateway la persiste con su trabajo; Studio combina la memoria acumulativa, los
ultimos turnos y, solo si se eligen en una lista (con sugerencias que se
aceptan o no), la memoria de otras conversaciones del mismo proyecto, dicha como
ajena (`D-114`). En las conexiones HTTP, Conversaciones lleva su propio `system`
(`studio-chat`), que nombra el modelo; el de Privado no se toca. Las
recomendaciones de proveedor usan resultados y feedback guardados, y siempre se
aceptan de forma explicita: no hay sustituciones silenciosas.

«Antes de enviar» usa el mismo compositor que el envío. En Studio, el índice
local guarda el identificador del trabajo, la huella del texto y, por fuente,
su tipo, longitud y número de turno cuando corresponde. Puede guardar posiciones de recortes, tamaños, exclusiones y tipos de corte, nunca el texto. Sólo una revisión de instrucciones confirmada por el ejecutor permite mostrarlas. El lector verifica la
huella frente al texto del trabajo. En Privado, el desglose
sale de los bloques entregados al agente y sólo vive en memoria de la sesión
para el hilo y la respuesta correspondientes. No se registra ni se sincroniza.

### Finales de una respuesta

Una respuesta no termina «bien o mal»: termina de una de seis formas —
`completed`, `truncated`, `interrupted`, `timed_out`, `cancelled` o `failed`.
Las decide `classifyResponseOutcome` en
`packages/shared/src/response-outcome.ts`, con la evidencia que recoge el
transporte (`responseTermination`: última señal, quién abortó, límites
efectivos, tokens y tamaños; **nunca contenido**).

El detalle viaja en `responseOutcome`, dentro del resultado del trabajo y de su
metadata. **El enum `luxy_job_status` no cambia**: una salida parcial se guarda
como `completed` con su motivo real al lado, así que leer `status: completed`
como «respuesta entera» es un error.

Dos invariantes que dependen de esto:

- un corte que ya había producido texto **no se reintenta**. Repetirlo tira lo
  generado, vuelve a pagar el prompt y empieza de cero;
- una respuesta cuyo final no sea `completed` **no escribe memoria**: se
  conserva la última válida.

## Flujo

En un turno privado local, `ProviderRunRequest.interactionMode` es
`conversation`: las conexiones HTTP usan un `system` conversacional y el
wrapper conserva como órdenes las directivas de personaje. Memoria, historial y
mensaje siguen siendo datos/canon. No volver a imponer la identidad de asistente
técnico sobre ese camino (`D-055`).

```
Studio/Telegram → Cloudflare Worker → Supabase → (polling) → agente local → CLI/API → Studio/Telegram
```

## Comandos

Durante el desarrollo habitual comprueba los cambios por CLI con datos de prueba. Para verificar composición, animación o comportamiento nativo, usa también una vista aislada con datos ficticios cuando haga falta. Daniel puede seguir usando el PC durante las pruebas. Evita tomar el foco, enviar entradas a sus ventanas o capturar su escritorio. Si queda una propiedad sin verificar, indícala.

```powershell
npm install
npm run build        # tsc -b en todos los paquetes
npm run lint         # eslint
npm run typecheck    # los paquetes Y las pruebas
npm test             # vitest
npm run check        # lint + typecheck + test + build
npm run demo         # trabajo completo con mocks, sin consumir APIs
npm run setup:machine
```

`typecheck` son dos pasos: `tsc -b tsconfig.build.json` para el codigo que se
publica, y `npm run typecheck:tests` para las **pruebas**, que van por un
`tsconfig.tests.json` propio en cada paquete. Existe porque el tsconfig normal
las excluye —emite a `dist` y una prueba no tiene por que acabar ahi— y vitest
transpila sin comprobar tipos: entre las dos cosas, un archivo de prueba no veia
nunca un comprobador. Se destapo con un literal anotado
`const caps: ClaudeCapabilities = { ... }` al que le faltaban tres campos
obligatorios desde hacia meses, y con una prueba que afirmaba un valor de enum
que no existe. `apps/desktop` no tiene ese archivo: sus tres tsconfig ya
incluian las pruebas.

Para probar el Worker sin desplegar: `cd apps/gateway && npm run dry-run`.

## Consola en Windows: cómo no romper un comando

Reglas sacadas de los fallos reales de una sesión —19 comandos fallidos
analizados uno a uno—, no de suposiciones. **Ninguno falló por sintaxis de
PowerShell.** Ocho fallaron por lo mismo: meter un script dentro de un comando.

**1. Nunca `node -e` ni `python -c` con el script dentro.** Es la causa
principal, con diferencia. Un script en línea pasa por el intérprete de bash
antes de llegar a Node o a Python, y ahí las comillas, las barras invertidas y
los saltos de línea se transforman. Escribe el script a un archivo del
scratchpad con un heredoc de delimitador **entrecomillado** y ejecútalo. Elige
un delimitador que no pueda aparecer dentro; si el texto habla de heredocs, uno
corto como `FIN` se cierra solo a mitad.

**2. Los acentos graves y `$` dentro de comillas dobles se EJECUTAN.** Escribir
una entrada de changelog que mencionaba `npx vitest run` entre acentos graves,
con comillas dobles, lanzó vitest de verdad y dejó el shell colgado seis horas
esperando a que alguien cerrase la sustitución. El delimitador entrecomillado es
lo único que lo impide.

**2 bis. El heredoc SE COME las barras invertidas, aunque el delimitador vaya
entrecomillado.** Es del entorno, no de bash, y contradice lo que uno espera de
un heredoc citado. Pasó dos veces el mismo día: `'\Luxy\config.json'` llegó
como `'\Luxy\config.json'` y Node lo leyó como `LuxyconfigDjson`; y un
`new RegExp('\b(?:...)\s+')` llegó como `'b(?:...)s+'`, que compila sin error
y no casa con nada. Lo segundo es peor: **el archivo se guarda, el typecheck
pasa y sólo lo caza una prueba.**

Reglas prácticas:

- para escribir CÓDIGO con barras invertidas —expresiones regulares, rutas de
  Windows, secuencias de escape— usa las herramientas de edición de archivos, no
  el heredoc;
- si tiene que ser por consola, escribe el código sin barras: `path.join()` en
  vez de rutas literales, y clases de carácter (`[ ]`, `[0-9]`) en vez de `\s` y
  `\d`;
- y comprueba lo escrito con un `grep` del archivo, no del comando: lo que
  importa es lo que quedó en disco.

**3. Rutas absolutas en `cd`.** El directorio de trabajo no persiste entre
llamadas como uno espera, y un `cd` relativo falla sin más.

**4. Los archivos del repositorio son CRLF.** Léelos y escríbelos preservando el
separador, y detéctalo antes de sustituir. Un `sed -i` o un `replace` ingenuo o
no encuentra nada, o deja el archivo con finales mezclados.

**5. Encadenar con `;` devuelve el código del ÚLTIMO comando.** Un `grep` sin
resultados marca como fallido todo el bloque aunque lo anterior fuera bien. Si
importa distinguirlo, sepáralo en dos llamadas.

**6. Lo que se le pasa a Daniel va a PowerShell 5.1.** Un comando por bloque y
**sin `&&`**: en la 5.1 no es un separador, es un error de sintaxis. PowerShell
7.6.5 está instalada en el equipo, pero como `pwsh`, que **no** es el shell por
defecto (`LA-041`); si de verdad hace falta, se escribe
`pwsh -NoProfile -Command "..."` explícitamente. La política de ejecución está
en `Restricted`, así que `npx` falla: se usan los atajos
`node_modules\.bin\*.cmd`.

**7. Un JSON dentro de un comando para Windows necesita `--%`.** PowerShell se
come las comillas escapadas antes de que las vea el programa: un
`curl.exe -d "{\"a\":1}"` llega roto y el servidor contesta «JSON decode error».
El token de parada `--%` hace que todo lo que va detrás se pase **literal**:

```
curl.exe --% -X POST https://ejemplo/api -H "Content-Type: application/json" -d "{\"a\":1}"
```

Con `--%` no se expanden variables de PowerShell, asi que lo que vaya detras
tiene que ir escrito tal cual. Si hace falta una variable —una clave, por
ejemplo—, la alternativa es dejar el cuerpo en un archivo y usar
`--data-binary "@archivo.json"`, que no tiene este problema.

**8. Nunca escribas un secreto dentro de un comando que le pasas a Daniel.**
Queda en su historial de consola y, si lo pega para enseñar el resultado, queda
tambien en la conversacion. Se pide aparte (`$k = Read-Host`) o se deja fuera
del comando.

## Convenciones

**TypeScript**

- `strict`, `noUncheckedIndexedAccess`, `verbatimModuleSyntax` activos.
- ESM con extensión `.js` en los imports relativos (`./paths.js`), aunque el
  archivo sea `.ts`. Es obligatorio con `NodeNext`, y la pantalla y el gateway,
  que resuelven como `Bundler`, lo escriben igual: una sola forma en todo Luxy.
- `import type` para lo que solo se usa como tipo.
- Nada de `any` fuera de los mocks de tests.

**Nombres**

- Código, tipos e identificadores en inglés.
- Comentarios, mensajes al usuario, documentación y commits en **español**.
- Los comentarios explican **por qué**, no **qué**.

**Errores y logs**

- Clases de error propias por dominio (`GitError`, `ConfigError`, `AuthError`,
  `ProcessError`, `GatewayError`).
- Los mensajes que ve el usuario explican **qué hacer**, no vuelcan la traza.
- Logs JSON de una línea. Siempre pasan por `redact()`.
- Nunca se devuelve una traza al cliente HTTP.

## Reglas generales del código

Valen en todo el repositorio, pruebas incluidas, salvo que la línea diga otra
cosa. Su texto entero, sus excepciones y su porqué están en
`docs/REGLAS-CODIGO.md`. Si una línea acaba en «Vigila: …», eso es lo que la
comprueba; si no, la vigila solo la revisión, que mira además lo que una prueba
no ve. Lo que hoy incumple una regla se arregla por zonas; si la regla tiene
comprobación, está apuntado en ella como pendiente: un caso nuevo la pone en
rojo y uno arreglado pide salir de la lista.

**Orden del código**

- Un archivo solo exporta lo que otro archivo importa; una prueba cuenta como
  uso solo si el propio archivo también usa el nombre. Luxy Remote y el contrato
  reservado de la invitación (`recipient.ts`) no son código muerto.
- Una regla, un texto, una lista o un valor vive en un solo sitio; una copia a
  propósito lleva su razón y una prueba que pasa las mismas entradas por las
  dos.
- Un archivo de código (las pruebas no cuentan) de más de 1.000 líneas de
  código, sin comentarios ni líneas en blanco, o una función de más de 200, se
  parte o va a la lista de excepciones con su razón: «una cosa» o «pendiente de
  partir». Pasar de su techo exige cambiar su fila en el mismo commit.
- La prueba de `x.ts` va en `x.test.ts`, y la que recorre varias piezas lo dice
  en su primera línea. Lo que usan varias piezas vive en su propio archivo,
  nunca en el de una pantalla.
- Tampoco sobra un método, un campo o una opción pública: tiene quien lo lea
  fuera de las pruebas, con el mismo criterio que los exports, o dice al lado
  por qué está.
- Un tipo con esquema sale de `z.infer` en todo el código, no solo en `shared`,
  y las listas del dominio se importan de `@luxy/shared`; un `switch` sobre
  ellas las cubre todas, sin un `default` que se trague casos.
- Los identificadores van en inglés también en las pruebas, y sin ñ ni tildes;
  nunca se renombra un campo que se guarda ni una clave del registro.

**Pantalla y textos**

- Las mejoras de una función compartida de chat o trabajo con IA se aplican en Conversaciones, Privado y cada pantalla que la use. La selección usa los proveedores de la máquina de ejecución. La búsqueda conserva el modelo elegido y la actualización identifica el origen del catálogo.

- `responseOutcome` se lee en un solo sitio por capa, y sin él se dice que no se
  sabe: nada decide por `status` si una respuesta está entera.
- Lo que Luxy enseña o aconseja funciona tal cual: cada /comando de la ayuda
  existe, cada orden vale en PowerShell 5.1, y lo que se enseña y lo que se
  acepta salen de la misma lista.
- Lo de «declara», con fecha (`D-093`), vale para todo lo que se afirma de otro
  servicio: fecha y fuente, o «no comprobado». Sin dato se dice que no se sabe,
  nunca un 0.
- Cada campo tiene un nombre unido a su rótulo, todo diálogo usa la pieza común
  (Escape, y el foco entra, se queda y vuelve) y todo texto llega a 4,5 a 1 de
  contraste.
- La pantalla no se queda con un estado viejo: lo que rellena sola se rehace al
  cambiar el contexto, «cargando» no es «vacío», un formulario no pisa lo demás
  y un botón vuelve a mirar al pulsarse. Cada una de esas decisiones, en una
  función aparte con su prueba.
- El corte con `clipAtWord` vale para todo texto que va a una persona, no solo
  para las memorias; nunca un `slice` a secas.
- Lo que se calcula para pintar se calcula una vez, y una pieza pesada no se
  repinta con el mismo texto ni se monta plegada.

**Seguridad y barreras**

- Lo que ya se prohíbe importar o lanzar vale por zona: `shared` sin `node:*` ni
  `@luxy/vault-crypto`; la pantalla, el preload y `channels.ts`, sin `node:*`;
  el gateway, sin `node:child_process` ni `node:fs`. Las pruebas de cada zona
  quedan fuera de su lista.
- Como aplicar y descartar, todo lo que borra algo que no se recupera pide
  confirmación dentro de la app, atada a su objetivo y diciendo lo que se pierde
  (`D-005`, `D-037`); nunca `alert`, `confirm` ni `prompt`.
- En una migración, cada función tiene quien la llame, la que tiene privilegios
  quita el permiso por defecto y ningún índice repite otro; las pruebas miran la
  última definición de cada función.
- Un archivo de texto del repositorio no lleva caracteres de control salvo el
  tabulador y los saltos de línea. El NUL se escribe `\u0000` o
  `String.fromCharCode(0)`: con uno en los primeros 8 KB, git trata el archivo
  como binario y Edit y Write de Claude Code se niegan a tocarlo. Lo de no
  versionar secretos ni rutas del equipo de nadie vale también para los
  nombres, y las pruebas usan nombres genéricos; lo que ya cuentan los
  documentos de continuidad, que son registro, se queda.
- La validación con Zod de toda entrada externa es entera: si algo no vale, se
  rechaza diciendo qué falla, nunca a medias ni con un 500.
- Cada barrera (topes de lectura, `redact`, la guarda de réplica, el tamaño
  máximo, la bóveda abierta) vive en un único ayudante, y todos sus caminos
  pasan por él o dicen al lado por qué no.

**Fallos, datos y esperas**

- Tras una espera, antes de escribir o de seguir gastando, se vuelve a mirar lo
  que pudo cambiar (la bóveda, un borrado, la selección), o la escritura solo se
  aplica si nada cambió.
- Lo que puede fallar devuelve si salió bien, y quien lo llama lo mira. Un fallo
  se enseña como fallo, con su pista y su causa real, nunca como una lista
  vacía, y un error recogido no se tira sin apuntarlo.
- Un tope tiene su prueba en el borde y avisa al cortar (`D-020`); el filtro va
  antes del límite, y lo que vive en memoria tiene tope.
- Toda llamada de red tiene plazo y se puede cancelar hasta leer la respuesta
  entera; la que va sin plazo a propósito lo dice al lado.
- Dos operaciones que pueden escribir el mismo registro pasan por una misma cola
  o escriben solo si nadie lo cambió, y una tabla dice qué operación sobre una
  conversación impide a cuál; `conversation-store.ts` se queda con sus marcas
  (`D-106`, `D-110`).
- Nada de `!` sobre lo que devuelve una llamada; sobre una posición de una
  lista, sí.
- `replace` y `replaceAll` reciben en una función el texto que sale de una
  variable, para que su `$` no se interprete.
- Al recorrer cosas guardadas o ajenas, un elemento dañado se aparta con aviso y
  los demás siguen, con una prueba con uno roto (`D-088`, `D-089`).

**Pruebas**

- Cada regla prometida tiene una prueba que se pondría en rojo si
  desapareciera: cada canal de `IPC_INVOKE`, cada función exportada y cada
  entrada de una lista de seguridad.
- Una prueba exige lo que dice su título, deja el entorno como estaba
  (`process.env` solo con `vi.stubEnv`) y fija el reloj si compara con un día o
  una hora.
- Lo de «Determinismo» de `packages/shared/CLAUDE.md` vale también hacia
  abajo: quien recibe la hora o el azar se los pasa a la función que los
  acepte, y fuera de un valor por defecto `shared` no los lee.

**Comentarios y documentación**

- Un comentario de documentación va pegado a su pieza y se mueve con ella: nunca
  dos seguidos encima ni uno suelto al final.
- Lo que se cita existe: cada D y LA, cada paso del plan, cada variable `LUXY_*`
  y cada migración.
- Lo que parece un fallo y es a propósito lleva al lado su razón, con una de
  las marcas que reconoce la revisión (`docs/revision-codex/PROMPT-BASE.md`
  §5).
- El porqué de un comentario es el de hoy, en presente y con su D; la historia
  va a `CHANGELOG-WORK.md`.
- Un comentario nombra la constante, no copia su cifra, y quien cambia el valor
  de una constante busca el viejo en todo el repositorio en el mismo commit.

## Migraciones

Están en `supabase/migrations/`, numeradas `000N_descripcion.sql`.

Para crear una:

1. Nuevo archivo con el siguiente número. **Nunca modifiques una ya aplicada.**
2. Mantén RLS activo; no des permisos a `anon` ni `authenticated`.
3. `npm test` — `migrations.test.ts` verifica estas invariantes.
4. Pruébala en un Supabase de pruebas antes que en el real.

**No se han ejecutado contra un Postgres real durante el desarrollo.** La
validación es estructural.

## Cómo añadir cosas

### Un proveedor de IA

1. Si habla el contrato `chat completions`, se añade desde Conexiones de Studio:
   `HttpApiProvider` lo construye desde `providers.http` sin tocar código.
2. Sólo si usa otro protocolo, implementa `ProviderExecution` (`detect()` +
   `run()`) en `apps/agent/src/providers/` y regístralo en
   `LuxyAgent.initializeProviders()`.
3. Añade un identificador compilado a `PROVIDER_IDS` y `PROVIDER_LABELS` sólo
   para una familia nativa con comportamiento propio, no para una conexión HTTP.
4. Añade tests de construcción de argumentos y manejo de errores.

**Antes de usar un flag de un CLI: ejecuta su `--help` y compruébalo.** No
copies la sintaxis de otra versión. La detección de capacidades vive en
`parseClaudeCapabilities` / `parseCodexCapabilities`.

### Un comando de Telegram

1. Añádelo a `CONTROL_COMMANDS` o `TASK_COMMANDS` en `shared/telegram/commands.ts`.
2. Manéjalo en `handleControlCommand` (`gateway/src/handlers/commands.ts`).
3. Añádelo a `HELP_TEXT` y a `docs/TELEGRAM.md`.
4. Tests del parser en `commands.test.ts`.

### Un tipo de trabajo

1. Estado nuevo → `JOB_STATUSES` en `shared/constants.ts` **y** el enum
   `luxy_job_status` en una migración nueva.
2. Etiqueta en `STATUS_LABELS`.
3. Revisa `luxy_claim_job` y `luxy_expire_leases`: puede que el estado nuevo
   deba entrar o quedar fuera de la reclamación.

## Configuración por máquina

Vive en `%APPDATA%\Luxy\config.json`, **fuera del repositorio**. El mismo alias
puede apuntar a rutas distintas en cada ordenador. **Nunca versiones rutas
locales ni pongas rutas absolutas del equipo de nadie en archivos del repo.**

Esquema: `agentConfigSchema` en `shared/schemas.ts`.

## Leases y presencia

- **La presencia la escribe el propio sondeo**, no un latido aparte (`D-121`).
  `handleClaim` y `handleJobControl` refrescan `last_seen_at`, así que la
  máquina se ve conectada por el hecho de estar preguntando. Sin heartbeat 45 s
  → máquina desconectada, y esa ventana la **anuncia el gateway** en
  `offlineAfterSeconds` dentro de la respuesta del claim.
- **El ritmo del sondeo es adaptativo**, no una cadencia fija: `poll-rhythm.ts`
  parte de `pollIntervalMs` y se espacia cuando no pasa nada, con el techo
  derivado de la ventana de presencia (`PRESENCE_SAFETY_TICKS` contactos deben
  caber en ella). Cualquier actividad vuelve al suelo en un paso.
- **Las aprobaciones pendientes viajan en las respuestas** del claim y del
  control, por máquina y no por trabajo. Ausentes significa «el gateway no lo ha
  dicho», nunca «no hay ninguna»: el agente poda su caché por ausencia, y
  confundirlo repetiría un commit.
- Queda un **latido de compatibilidad** que solo late mientras la respuesta del
  claim no traiga `offlineAfterSeconds`, es decir contra un gateway sin
  redesplegar. Es lo que hace que el orden de despliegue no importe.
- Lease de 120 s sobre el trabajo, renovado al enviar eventos y en cada consulta
  de control. `controlBounds` garantiza `LEASE_SAFETY_TICKS` renovaciones por
  lease, también con el lease más corto que admite el esquema.
- `luxy_expire_leases` (cron cada dos minutos):
  - `claimed` + `started_at is null` → vuelve a la cola. **Seguro.**
  - Ya empezado → `interrupted`. **No se reasigna**, porque puede haber cambios
    sin guardar en su worktree.

Esa distinción es la regla más importante del sistema. Si tocas la reclamación,
no la rompas.

El cron es además el único desagüe de las tres papeleras, y cada pase tiene su
tope de filas: espaciarlo más divide ese caudal.

## Git worktrees

> Esta política es la de los **trabajos que ejecuta el agente de Luxy** (los
> que se crean desde Studio o Telegram). No vale para la IA que desarrolla
> Luxy: Claude o Codex trabajan en la carpeta del repositorio que Daniel les
> abre, en la rama que esté activa, y no crean worktrees bajo
> `%LOCALAPPDATA%\Luxy\worktrees` ni ramas `luxy/`.

Toda tarea que pueda modificar archivos corre en
`%LOCALAPPDATA%\Luxy\worktrees\<id>-<timestamp>`, rama `luxy/<id>-<slug>`.
**La carpeta de trabajo del usuario nunca se toca.** Los worktrees con cambios
no se borran sin aprobación explícita.

Studio también puede preparar el worktree antes del primer prompt, abrirlo para
añadir contexto y reutilizar esa misma ruta en trabajos posteriores. La
selección pertenece a una máquina y proyecto concretos; reutilizarla no crea
otra rama ni otra carpeta.

Si el proyecto no es un repo git: se permiten tareas de lectura y se rechazan
las de edición, explicando cómo inicializarlo.

## Pruebas sin consumir tokens

`npm test` **nunca** llama a una API real ni gasta tokens. Todo se mockea:

- Telegram → objetos `Request`/`Response` construidos a mano.
- Supabase → cliente falso con `selectOne`/`insertIfAbsent`.
- Claude y Codex → se prueba la **construcción de argumentos** y el **parseo de
  la salida**, nunca la ejecución real.
- APIs HTTP → se prueban `parseSseLine`, presupuestos y errores sin red.

Lo que sí se ejecuta de verdad: `git` (worktrees en carpetas temporales) y
`node` (procesos hijo, cancelación, timeouts). Es intencionado: son la parte
donde los bugs de Windows aparecen.

`npm run demo` hace un trabajo completo end-to-end con un proveedor simulado.

Las pruebas de un proyecto modificado **no** se ejecutan en el sistema anfitrión
salvo que ese proyecto tenga `allowHostChecks: true`. La lista blanca evita
inyección de shell, pero no convierte en seguro el código que la prueba importa.

## Reglas obligatorias

**Proveedores de IA**

- La API de Anthropic, **sólo con los créditos que incluye el plan Max**
  (`D-112`). Va como conexión HTTP de Conexiones, contra la organización
  vinculada, sin créditos comprados ni recarga automática, y siempre detrás del
  guardián de bucles. Luxy distingue la cuota de la suscripción de la de los
  créditos, y el usuario elige qué tarea va por cuál. Por defecto, la
  suscripción. `ANTHROPIC_API_KEY` sigue prohibida: la clave vive en
  `SecretStore` y nunca en el entorno de un proceso.
- No usar la API de OpenAI. No usar `OPENAI_API_KEY`.
- Los proveedores HTTP configurables desde Studio deben hablar el contrato
  `chat completions`. Sus claves viven cifradas en `SecretStore`, nunca en
  `config.json`; las URLs remotas exigen HTTPS y HTTP sólo se admite en loopback.
- El catálogo real de una conexión consulta sólo `/v1/models`; no sondea rutas
  tentativas de precios (`D-022`). En los servidores de NanoGPT esa misma ruta
  se pide con `?detailed=true`, y los precios que trae no se leen (`D-111`).
- El razonamiento de una conexión HTTP se elige POR MODELO en su muestreo
  (`reasoningMode`, `D-107`). Vacío no manda nada. Lo traduce la tabla de
  `reasoning-control.ts`, con nombres enteros y la fuente de cada regla; un
  modelo sin regla no recibe nada. En la tabla, a DeepSeek sólo se le ofrece
  apagarlo: encenderlo rompe los trabajos con herramientas. Todo nombre de
  campo nuevo del registro se comprueba con `isSecretKeyName` (`redact.ts`):
  tapa cualquiera que acabe en key, token, secret, password o credential, en
  singular o plural y en camelCase, snake o kebab (`visiblePorToken` salía
  como `[REDACTADO]`). El veredicto `reasoningVerdict` mira primero lo visible
  y después el recuento: `counted` es que el proveedor declaró razonamiento y
  no llegó nada que se vea.
- En una pasarela con **dialecto de catálogo** (`CATALOG_DIALECTS`, hoy sólo
  NanoGPT) la tabla NO se consulta (`D-111`). El selector ofrece los niveles
  que DECLARA su catálogo guardado, de siete posibles (`off`, `minimal`, `low`,
  `medium`, `high`, `xhigh`, `max`), y el campo viaja sólo si ese modelo tiene
  su ajuste propio en el `modelSampling` del proveedor HTTP. El `reasoningMode`
  de nivel de proveedor no viaja nunca allí, y en una llamada cuyo cuerpo lleva
  `tools` sólo viaja `off`. El agente no conoce el catálogo: un nivel escrito a
  mano dentro de esa entrada viaja y decide la pasarela. El tope de salida
  también es por modelo (`modelOutputCaps`: petición, modelo, proveedor). Un
  refresco no pisa un catálogo detallado con uno simple ni con uno vacío
  (`catalog-refresh.ts`). Los textos dicen «declara», con fecha, nunca «admite»
  (`D-093`). `npm run desktop:dev` no reconstruye el agente empaquetado: un
  cambio del agente se prueba con `npm run build`.
- Un modelo de `providers.http` sólo recibe herramientas si su entrada lo marca
  en `modelTools` (`'native'` o `'json'`, `D-113`): las mismas doce, el mismo
  ejecutor confinado y los mismos límites que un agentic de fábrica, y nunca
  en conversaciones, Privado ni evaluaciones. La marca la declara el
  transporte que ejecuta (`toolProtocolFor`); no se busca por nombre en la
  configuración, porque una entrada sin clave cede su id a la conexión. El
  tope de herramientas por trabajo de ese modelo se elige en `modelToolSteps`
  (número o `'unlimited'`); un trabajo que se para por un corte o por un
  límite sin haber cambiado nada sale fallido, y con cambios se conserva con
  el aviso delante.
- El trabajo de fondo de la bóveda —catalogar escenas, apuntar lo que queda
  pendiente entre los dos— va por Claude Code o Codex con la sesión local o,
  si el usuario lo elige, por los créditos incluidos (`D-112`). Nunca por una
  API de pago (`D-087`). Lo resuelve
  `resolveAuxiliaryTarget`, y catálogo y extracción comparten un único carril.
  Su cursor sólo avanza sobre lo que se ha leído entero, una negativa pertenece
  al CLI que la dio y un fallo suyo jamás hace perder un turno del usuario
  (`D-088`). Lo apuntado vive cifrado en `vault/relation.json`, sellado con la
  subclave de identidad como el catálogo.
- Un fallo del CLI nunca es respuesta ni negativa (`D-109`). Un `result` con
  `is_error` —que el CLI manda con `subtype:"success"`— sale como fallo con
  `failureReason` (`auth`, `rate_limit`, `api_error` o `exit_code`) y un mensaje
  que dice qué hacer, y su texto no va a ningún sitio. Un trabajo de
  conversación sin texto visible también es `failed`. En los cuatro trabajos de
  fondo, un fallo del proceso no persiste negativa ni fila `invalid`: arma una
  espera de 10 minutos por lanzamiento (CLI, modelo y esfuerzo) en
  `auxiliary-cooldown.ts`, que sólo `auth` extiende al CLI entero, y la
  conversación a la que se le atribuye el fallo se salta dos horas. El `claude`
  de la consola tiene su sesión aparte de la app de escritorio: si el fondo no
  avanza, lo primero es `claude auth status --json`.
- Las imágenes de la bóveda tienen **dos** proveedores y el proveedor es del
  **personaje**, no de la máquina: el de pago guarda la identidad en su servidor
  y AI Horde no tiene personajes, así que allí la identidad es una receta local
  y cifrada (`D-064`). La clave de AI Horde no se rellena sola con la anónima:
  con ella el servidor fuerza `shared` y dona lo generado (`D-065`). Ver
  `docs/IMAGENES-GRATIS.md`.
- El dueño de una conversación privada se lee **sólo** con
  `PrivateConversationStore.owner()` o `list()`, que usan la misma
  `resolveConversationOwner` (`D-103`). `owner-single-source.test.ts` falla si en
  `apps/desktop/src/main`, fuera de `conversation-store.ts`, alguien lee
  `characterId`, `characterDescription` o `instructions` de un `turn` (con punto,
  `?.`, corchetes o desestructurando), o si vuelven `characterOf` y los `latest*`;
  es una guarda de texto y un alias se le escapa. En una conversación con
  mensajes el dueño solo cambia con el enganche, guardado cifrado en
  `vault/conversation-owners.json` y **sólo en este equipo**: «Sincronizar» no lo
  sube. El envío rechaza un personaje en una conversación ya empezada; la ficha
  la sella main desde la bóveda cuando cambia, nunca el renderer, y va dentro
  del turno: ese sí lo sube «Sincronizar», sellado como cualquier turno. La
  memoria de las dos últimas conversaciones de un personaje —entera, sin
  `plan` ni `openQuestions` y sin sus mensajes— va detrás de su casilla
  `recentMemories`, apagada por defecto (`D-105`, quinta ronda). Los textos de
  una memoria se cortan en palabra con `clipAtWord`, nunca con un `slice` a
  secas.
- Una conversación **enganchada** queda como una nacida con su personaje
  (`D-108`): su memoria sellada la reescribe con la ficha Claude Code o Codex
  (`MemoryRelink`, nunca una API de pago) en `vault/memory-relink.json`, y el
  `.jsonl` no se toca. La reescrita solo vale **atada** al enganche que gana y a
  la última memoria sellada exacta (secuencia y fecha); lo que pierde material
  (`decideRelink`) no se aplica. Todos los lectores de la memoria —el turno, la
  sonda, `D-105` y «Lo que recuerda»— pasan por `effectiveSealed`; no leas
  `latestMemory` para USAR la memoria. Quien USA la reescrita —el turno de su
  hilo y el resumen de `D-105`— la apunta antes `applied` con
  `markRelinkApplied` (compare-and-set) y, si no puede, va con la sellada. A la
  reescritura le llega la memoria con `repairSlicedMemory`. Una enganchada sin
  memoria sellada queda `not-needed` aunque tenga ficha retroactiva o índice:
  pasa a pendiente solo cuando un turno parte de verdad de ellos
  (`noteInheritedMemoryUsed`), y entonces se reescribe la memoria que selle ese
  turno. Tras cada envío en Privado, `MemoryRelink.sweep` reintenta las
  pendientes de cualquier conversación. «Borrar su memoria» en una enganchada
  quita el texto de la reescrita ANTES de borrar la sellada y, si no puede, no
  borra nada. Mientras se borra una conversación o su memoria no arranca ningún
  envío a ESA conversación (`erasingInFlight` va por conversación). La foto de
  perfil se reconoce con `isProfilePhotoOf`,
  nunca por `characterId` a secas. La firma: en una enganchada, todas sus
  respuestas salvo las escritas con OTRO personaje (`lastForeignSequence`); con
  dueño por turno, solo lo de después de ese turno.
- **Leer la bóveda no es actividad** (`D-106`): `subkeyFor()` no llama a
  `touch()`, y no se lo vuelvas a poner, ni a ningún lector. Mantienen abierta la
  bóveda: abrirla; la presencia real en Privado (`vaultPresence`: eventos REALES
  —`isTrusted`— de teclado, clic, movimiento o rueda, contados solo con la
  ventana visible y con el foco; tener Luxy delante sin tocarla no cuenta); una
  espera del usuario (`VaultService.beginUserWait`) mientras dura algo que pidió
  él; los `touch()` de las operaciones de cuenta y del ajuste de minutos, que ya
  existían; y dos que añadió `D-106` y no se tocan sin leerla: el final de una
  espera y volver a Windows con un cierre aplazado (`unlockScreen`). El
  trabajo de fondo nunca. Win+L solo lo aplaza un envío suyo, en sus dos
  tramos: la espera `reply` hasta que su respuesta queda guardada (10 minutos
  como mucho desde Win+L) y, si el turno lleva imagen del proveedor de PAGO, la
  `turn-image` mientras se genera esa imagen ya pagada (15 minutos como mucho
  desde que el coordinador ve ese tramo: desde que el texto está en disco si
  Win+L llegó antes, o desde Win+L si llegó con el texto ya guardado); después
  cierra, sin cancelar la generación. Una imagen de AI Horde en el turno, que no
  cobra, se espera como la del panel (`image`), y esa no lo aplaza. La
  cierran la inactividad, Win+L, suspender, la X de la ventana, el botón, salir y cerrar la
  sesión, y todo cierre pasa por `lock(motivo)`. Un mensaje suyo sin respuesta
  se retira por su `recordId` (`removeLastTurn`), nunca «la última línea», y
  «Sincronizar» no toca los turnos de una conversación con un envío en curso
  (sus medios sí viajan), y no hay dos envíos a la vez a la misma. El
  temporizador y el `powerMonitor` viven en `VaultLockCoordinator`, no en
  `main/index.ts`. Ningún efecto del renderer depende del objeto `vault` entero:
  `renderer-effect-deps.test.ts` falla si alguien lo hace con ese nombre (es una
  guarda de texto: un alias se le escapa).
- No automatizar las páginas web de Claude ni de ChatGPT. Nada de navegadores.
- Claude Code y Codex CLI se usan con **la sesión local autenticada**.
- **Nunca `--dangerously-skip-permissions`** ni el equivalente de Codex.
- Todo lo de solo lectura (la bóveda y Conversaciones) va sin sesión en disco:
  `--no-session-persistence` en Claude y `--ephemeral` en `codex exec`, si la
  versión lo anuncia en su `--help`. Sin eso el CLI deja en claro, en su carpeta
  de sesiones, lo que la bóveda cifra.

**Operaciones**

- Al terminar cada tarea de desarrollo de Luxy, aplica la autorización permanente para commits locales de `AGENTS.md`, sección «Prohibido hacer automáticamente».
- No hacer `git push` automáticamente. Las autorizaciones son distintas según quién publica:
  - **Push de desarrollo:** para publicar el propio repositorio de Luxy desde una sesión de desarrollo, basta una orden explícita de Daniel para ese envío, sin segunda confirmación y sin consultar `allowPush`. Comprueba rama, remoto y commits pendientes; verifica el commit remoto después. Pedir sólo un commit no autoriza el push, ni un push normal autoriza forzar, desplegar o publicar otros repositorios.
  - **Push de trabajos automáticos:** los trabajos que Luxy ejecuta desde Studio o Telegram siguen exigiendo dos confirmaciones y `allowPush: true` en la ficha del proyecto de la máquina ejecutora. Una orden incluida en el trabajo no sustituye esos controles (`D-005`).
- No desplegar servicios externos sin autorización.
- No aplicar migraciones contra producción sin autorización.
- No modificar archivos fuera del worktree activo.

**Código**

- No guardar secretos en el repositorio.
- **Nunca `exec` ni `execFile`**, tampoco sus versiones `Sync`, y la opción
  `shell` solo vale `false`, sea cual sea el contenido. Siempre `spawn` con
  ejecutable y argumentos separados; la única vía por `cmd.exe` es la de los
  `.bat` de la lista blanca (punto 2 de «Riesgos y decisiones conocidas»).
- Validar **toda** entrada externa con Zod.
- Añadir o actualizar pruebas con cada cambio importante.

**Antes de decir que algo está terminado**

- Ejecutar `npm run lint`, `npm run typecheck`, `npm test` y `npm run build`.
- **No ocultar pruebas que fallan.** Si falla algo, dilo con su salida.
- **No decir "verificado" cuando solo está "implementado".** Si no lo has
  ejecutado, di que no lo has ejecutado.
- Sincronizar `CURRENT-TASK.md`, `PROJECT-STATE.md`, `MASTER-PLAN.md`,
  `CHANGELOG-WORK.md`, `TEST-RESULTS.md` y `LOCAL-ACTIONS.md`.

## Archivos que nunca se versionan

```
.env  .env.providers  wrangler.toml  .dev.vars
%APPDATA%\Luxy\config.json   (contiene el token de la maquina)
```

Los `.example` sí se versionan, siempre con valores `PENDIENTE_...`.

## Riesgos y decisiones conocidas

1. **Rate limiting aproximado.** En memoria del isolate de Cloudflare, por tanto
   por isolate. Suficiente contra bucles, no contra un ataque. Un Durable Object
   lo haría exacto.
2. **Shims `.cmd` de Windows.** Node rechaza lanzarlos sin shell. Los
   desreferenciamos leyendo el shim (`resolve-executable.ts`). Los `.bat` que no
   se pueden desreferenciar (`flutter.bat`) pasan por `cmd.exe` con validación
   estricta de argumentos. Esa ruta solo la alcanzan comandos de la lista blanca.
3. **Migraciones sin ejecutar** contra Postgres real. Validación estructural.
4. **Prompt injection**: mitigado (contexto marcado como dato, system prompt,
   límites recordados), no eliminado. La defensa real es el aislamiento del
   worktree y la lista blanca de comandos.
5. **Polling en vez de push** al agente: es el precio de no abrir puertos.
   Decisión deliberada, ver `docs/decisions/0001-luxy-architecture.md`.

## Mantener este archivo

Actualiza `CLAUDE.md` **y** `AGENTS.md` cuando cambie:

- la arquitectura o la estructura del monorepo,
- los comandos principales de `package.json`,
- las políticas de seguridad,
- el flujo de despliegue,
- la configuración de proveedores,
- el sistema de trabajos, leases o permisos,
- las reglas generales del código, que cambian a la vez en
  `docs/REGLAS-CODIGO.md` y, si la revisión las mira, en
  `docs/revision-codex/PROMPT-BASE.md`.

Los dos archivos **no deben contradecirse**. `docs/README-CHECKS.md` describe la
comprobación de coherencia; `npm test` verifica que los comandos citados aquí
existen de verdad en `package.json`.

El contrato completo de documentación y cambio de IA vive en
`AI-WORK-PROTOCOL.md` y prevalece sobre notas antiguas de una conversación.

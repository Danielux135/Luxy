# Reglas generales del código

Las reglas que valen en todo Luxy. `CLAUDE.md` y `AGENTS.md` llevan cada una en una entrada corta, en «Reglas generales del código»; aquí está su texto entero, sus excepciones, qué las vigila y por qué. Cada regla dice cómo tiene que quedar el código, no cómo está: lo que hoy no la cumple se arregla por zonas. Cada regla tiene un número fijo (`R-01`…), el que usa la revisión de Codex. El texto de cada una es el mismo, letra por letra, que su copia en `docs/revision-codex/PROMPT-BASE.md` §4 bis, porque Codex no lee este archivo entero: si cambia en uno, cambia en el otro en el mismo commit (es una copia a propósito, R-15).

## Cómo se vigilan

Las comprobaciones de este archivo se escriben así:

- Lo que hoy incumple una regla vigilada está apuntado en su comprobación como pendiente, por nombre o por contenido, nunca por archivo y línea: así, partir un archivo no crea casos nuevos. Un caso nuevo la pone en rojo, y uno que desaparece hace que pida quitarlo de la lista, para que la lista no tape una vuelta atrás.
- Una guarda de texto comprueba primero que lo vigilado existe y lleva su autoprueba de las formas que caza (R-16). Un alias se le escapa: eso queda para la revisión, que mira además lo que ninguna prueba ve.
- En `eslint.config.js`, si dos bloques que casan con el mismo archivo ponen la misma regla (`no-restricted-syntax`, `no-restricted-imports`), el segundo sustituye al primero en vez de sumarse. Las listas de selectores de cada zona (todo el código, las pruebas, la pantalla, el gateway) se componen en el propio archivo, y las excepciones de hoy van ahí, sin tocar el código que las tiene.
- `compiler-guards.test.ts` crea un `Program` de TypeScript sobre `apps/*/src` y `packages/*/src`, con `paths` hacia los `src` de `@luxy/*`, y lo comparten R-01, R-26, R-27 y R-28. Tarda unos 18 s (medido el 2026-10-28, en un script suelto), cerca del `testTimeout` de `vitest.config.ts`, así que lleva su propio tope de 120 s.
- Las pruebas que recorren todo el repositorio viven en `packages/shared/src/guards/` y dicen en su primera línea qué recorren (R-25). Una guarda se mueve con el código que vigila, en el mismo commit.
- Ninguna comprobación instala nada: TypeScript, eslint y vitest ya están.
- Un párrafo **Vigila** que empieza por «Pendiente.» nombra una comprobación que aún no ha entrado. El commit que la añade quita esa palabra y pone su «Vigila:» en la línea de la regla en `CLAUDE.md` y `AGENTS.md`.

## Orden del código

### R-01 · Un archivo solo exporta lo que otro importa

Un `export` de `apps/*/src` o `packages/*/src` tiene al menos otro archivo que lo importa: directo, por reexporte o con `import()`. Una prueba cuenta como uso solo si el propio archivo también usa ese nombre, y los `.fixture.ts` cuentan como pruebas: lo que se exporta para probarlo y trabaja en su archivo se queda. Se admiten sin importador los tipos que salen en la firma de algo que sí se usa, Luxy Remote (en pausa, no muerto, `D-002`), las ampliaciones del router que lista `docs/PROVIDERS.md`, la entrada del Worker (el `default` de `apps/gateway/src/index.ts`) y el contrato reservado de la invitación (`recipient.ts` y los `sealedForRecipient*` de `packages/shared/src/vault.ts`, `D-039`). R-27 aplica lo mismo por dentro de cada pieza.

**Excepciones.** Luxy Remote se reconoce por su ruta, no por «remote» en el nombre: `packages/remote-*`, `apps/desktop/src/main/remote-*.ts`, `apps/desktop/src/main/remote-host/**`, `apps/gateway/src/remote-repository.ts`, `apps/gateway/src/handlers/remote*.ts` y el preload de captura (`apps/desktop/src/preload/capture.ts`).

**Vigila.** Pendiente. `compiler-guards.test.ts`: sigue cada identificador hasta su export, también por `export *` y desestructurando `await import()`. Pendientes por paquete y nombre.

**Por qué.** Un nombre sin uso se lee y se mantiene sin hacer nada, y a veces su comentario lo presenta como la pieza activa.

### R-15 · Una regla, un texto o una lista vive en un solo sitio

Una regla, un texto, una lista o un valor que se usa en dos sitios se escribe una vez y los dos lo toman de ahí: un patrón, una lista de textos o un texto que ya es constante de `channels.ts` o de `@luxy/shared` no se copia, y quitar tildes (`normalize('NFD')` y quitar las marcas) vive en una sola función. Una copia a propósito lleva su razón y una prueba que pasa las mismas entradas por las dos. No se exige unir copias de cuatro líneas. Los tipos copiados junto a su esquema y las listas de valores escritas como tipo son R-30.

**Excepciones.** Las copias deliberadas de hoy van una a una en la lista de la prueba, con su razón; entre ellas, las migraciones, y `scripts/start-luxy.cmd` frente a `scripts/start-luxy.ps1`, que se quedan pero tienen que hacer lo mismo. El texto de cada regla de este archivo y su copia en `docs/revision-codex/PROMPT-BASE.md` son otra copia deliberada: Codex no lee este archivo entero. También lo es la sección «Reglas generales del código», la misma en `CLAUDE.md` y en `AGENTS.md`, para que no se contradigan.

**Vigila.** Pendiente. `duplicates.test.ts`. Falla si aparece igual en dos archivos de producción, fuera de la lista, un literal de expresión regular de 12 o más caracteres o una lista de 4 o más cadenas; si aparece `normalize('NF…')` fuera de la función común; o si una cadena de 6 o más caracteres igual a una constante exportada de `channels.ts` o de `@luxy/shared` se escribe fuera de su archivo. Pendientes por contenido. Las dos copias de los documentos (los textos de las reglas y la sección de `CLAUDE.md` y `AGENTS.md`) las compara `docs.test.ts`. Las copias que dicen lo mismo con otras palabras, la revisión, y cada par conocido se fija con su prueba de paridad.

Las mejoras de una función compartida de chat o trabajo con IA se aplican en Conversaciones, Privado y cada pantalla que la use. La selección usa los proveedores de la máquina de ejecución. La búsqueda conserva el modelo elegido y la actualización identifica el origen del catálogo.

**Por qué.** Arreglar una copia deja la otra mal, y las dos se separan sin que nada avise.

### R-17 · Archivos y funciones con un tamaño máximo

Un archivo de código que pasa de 1.000 líneas de código, o una función que pasa de 200, es una alarma: o se parte, o está en la lista de excepciones con su razón. Solo cuentan las líneas de código: las líneas en blanco y los comentarios no, para que documentar no castigue. Cada fila de la lista lleva su techo (su tamaño de hoy, redondeado hacia arriba), su tipo y su razón en una frase. Hay dos tipos: «una cosa», permanente, cuando lo que hace no se debe trocear, como un contrato que se busca por nombre o un único recorrido; y «pendiente de partir», con el paso que lo parte, que sale de la lista al partirse. Pasar de su techo exige cambiar su fila, con su razón, en el mismo commit. Para partir un archivo se sigue el plan de `diseno` de `docs/revision-codex/PROMPT-BASE.md`: qué sale, qué se queda, qué guarda se mueve y en qué orden.

**Excepciones.** Las pruebas no entran: en ellas un `describe` es una función, y repartirlas junto a su pieza es R-25. Un archivo por debajo del tope que mezcla cosas se parte por esa razón, no por la cifra.

**Vigila.** Pendiente. `sizes.test.ts`, con la lista en `sizes.json`. Cuenta las líneas que no están en blanco ni son de comentario; una cuenta aproximada basta para una alarma. Las funciones se miden con la API de TypeScript, porque `max-lines-per-function` de eslint no admite una lista de excepciones por función. Quien parte un archivo actualiza la lista y mueve sus guardas de texto en el mismo commit.

**Por qué.** Un archivo largo puede hacer una sola cosa, y partirlo sería cortar por cortar; uno que mezcla cosas casi siempre pasa del tope. Por eso el tope avisa y la razón escrita decide, y crecer es una decisión que se ve, no un accidente.

### R-25 · Cada prueba junto a su pieza, y lo común en su propio archivo

Las pruebas de `x.ts` viven en `x.test.ts`, al lado. Un `*.test.ts` sin módulo hermano dice en su primera línea qué recorrido prueba. Lo que usan varias piezas vive en un archivo propio, no dentro de una de ellas: el módulo de una pantalla o de un grupo de manejadores (`apps/desktop/src/renderer/conversation.ts`, `apps/gateway/src/handlers/*.ts`) solo lo importan su página, su hook y su prueba.

**Vigila.** Pendiente. `test-placement.test.ts`: falla con una prueba nueva sin hermano ni cabecera, o con un importador nuevo de fuera de un módulo de pantalla o de `handlers/`. Pendientes, los de hoy. Qué cuenta como utilidad común lo decide la revisión.

**Por qué.** Una prueba lejos de su pieza no se encuentra al cambiarla, y una utilidad dentro de otra pantalla ata las dos.

### R-27 · Tampoco sobran métodos, campos ni opciones que nadie lee

Un miembro público de una clase exportada, una propiedad de un tipo exportado o un parámetro opcional de una función exportada tiene quien lo lea, o un llamador que lo rellene, en el programa de verdad, con el criterio de R-01 para las pruebas; si solo lo usan las pruebas o vale siempre lo mismo, sobra o se explica por qué está. Un campo que valida un esquema de entrada lo lee quien lo recibe, o se marca «solo se valida» con su razón. Quedan fuera lo que cumple un contrato de fuera (una interfaz, aunque no se declare con `implements`), Luxy Remote, el contrato reservado de la invitación y la opción de `selectMachine` de pedir una máquina concreta, que es una conducta decidida y no se quita sin Daniel.

**Vigila.** Pendiente. `compiler-guards.test.ts`, que resuelve también las interfaces que cumple cada clase sin declararlas o lleva una lista revisada a mano. Pendientes, los de hoy. Los campos que valen siempre lo mismo, la revisión.

**Por qué.** Un campo o una opción que nadie lee promete una conducta que no existe.

### R-30 · Un tipo del dominio se escribe una vez

Si un esquema describe un dato, su tipo sale del esquema (`type Foo = z.infer<typeof fooSchema>`) y no se escribe a mano al lado. Las listas de valores del dominio se importan del paquete común, no se copian, y una tabla o un `switch` sobre esa lista se tipa con su unión (`Record<…>`, `satisfies`) y cubre todos sus valores, sin un `default` que se trague casos. Las excepciones llevan su razón escrita, como la interfaz `Env` de los bindings del Worker frente a `envSchema`. Las demás copias (patrones, textos, listas de textos) son R-15.

**Vigila.** Pendiente. `schema-types.test.ts`: por cada esquema, un tipo con su mismo nombre escrito a mano en su paquete. Los pendientes de hoy se miran uno a uno antes de cambiarlos, porque no todos describen el mismo dato. `switch-exhaustiveness-check` exigiría el lint con tipos, que es bastante más lento, y no está activado.

**Por qué.** Un tipo escrito a mano se separa de su esquema sin que el compilador avise.

### R-32 · Los nombres del código, en inglés

Las variables, las funciones y los tipos se nombran en inglés, sin ñ ni tildes, también en las pruebas; los textos para el usuario y los comentarios van en castellano. Los de hoy se renombran por zonas. No se renombran los campos que se guardan en disco ni las claves del registro, y si una guarda de texto se apoya en un nombre, cambia con él en el mismo commit.

**Vigila.** Pendiente. `identifier-language.test.ts`: cuenta por paquete los nombres con tildes, con ñ o de una lista corta de palabras, y falla si el total sube. Da falsos avisos, así que solo cuenta: no rechaza nombre a nombre.

**Por qué.** Con un solo idioma, un nombre se busca y se adivina sin saber quién lo escribió.

## Pantalla y textos

### R-02 · «Terminado» no quiere decir «respuesta entera»

Ninguna pantalla ni ningún mensaje decide por `status` si una respuesta está entera. Comparar `status` con `'completed'` para elegir qué enseñar (un título, un color, contarla como útil), o sacar un título o un tono de `STATUS`, `STATUS_LABELS` o `tone(status)`, solo se hace dentro del lector del final de su capa, que lee `responseOutcome`: en Studio, `conversationOutcomeView` (`apps/desktop/src/renderer/conversation.ts`), al que llama cualquier otro lector de la pantalla; en Telegram, uno solo en `packages/shared/src/telegram/format.ts`. Sin `responseOutcome`, el lector devuelve «sin final» (`null`) y no se lo inventa. Las comparaciones de la máquina de estados que no enseñan nada (como «solo se aprueba un trabajo `completed`») van a la lista de permitidas de la prueba, con su razón.

**Vigila.** Pendiente. `outcome-readers.test.ts`, una guarda de texto sobre `apps/desktop/src/renderer`, `apps/gateway/src` y `packages/shared/src/telegram`, con su autoprueba. Lo de hoy, en la lista de permitidas, con su razón, o en la de pendientes. Entre los pendientes, `outcomeOf` (`apps/desktop/src/renderer/model-evidence.ts`), un segundo lector, hasta que llame a `conversationOutcomeView`, y la tarjeta final de Telegram, que aún no tiene su lector y decide por `status`.

**Por qué.** Una salida parcial se guarda como `completed` con su motivo al lado (`D-017`).

### R-12 · Lo que Luxy enseña o aconseja existe y funciona tal cual

Lo que la app, Telegram, un script o una guía ofrece o aconseja funciona tal cual en el equipo de Daniel. Cada /comando de `HELP_TEXT` y de `docs/TELEGRAM.md` lo reconoce `parseCommand`, y cada alias de `MODEL_TASK_COMMANDS` sale en `HELP_TEXT`; los mensajes de `scripts/` y de los `.cmd` y `.bat` aconsejan órdenes que valen en PowerShell 5.1 (`npm.cmd`, `npx.cmd` o los atajos de `node_modules\.bin`, nunca un `.ps1` directamente); las variables citadas se leen (R-09); y cada botón hace lo que dice. Cuando lo mismo se enseña en un sitio y se acepta en otro, las dos cosas salen de la misma lista o las fija una prueba de contrato en los dos sentidos (es un caso de R-15).

**Vigila.** Pendiente. El `commands.test.ts` del gateway (`apps/gateway/src/handlers/`: la ayuda y `docs/TELEGRAM.md`, en los dos sentidos), `docs.test.ts` (los mensajes de los scripts y de los `.bat` y `.cmd` de la raíz) y una prueba de contrato por cada par conocido: los enlaces que pinta Studio y los que deja abrir main, y los proveedores de `/providers` y los que acepta el router. Pendientes, los de hoy. Que un botón o un informe hagan lo que dicen, la revisión.

**Por qué.** Lo que Luxy ofrece y falla en el equipo de Daniel le cuesta un intento y una pregunta.

### R-20 · Lo que se afirma de un servicio de fuera lleva fecha y fuente, y un cero no se inventa

Lo que Luxy dice de cómo funciona otro servicio (AI Horde, NanoGPT, DeepSeek, Telegram, Supabase…) lleva su fecha (AAAA-MM-DD) y de dónde sale, o dice «no comprobado», y la cifra vive en una constante con su fuente, no copiada en varios sitios (R-15). Sin dato, la pantalla dice que no lo sabe: nunca un 0 ni «ninguno», porque `null` no es 0 (`D-093`). No toda entrada del glosario necesita aviso: solo la que afirma algo de otro servicio.

**Excepciones.** Las direcciones web y los nombres de modelo no son cifras de otro servicio.

**Vigila.** Pendiente. `renderer-claims.test.ts`: las cadenas de la pantalla y de `glossary.ts` que nombran otro servicio y dan una cifra sin fecha ni «no comprobado». Separar una cifra propia de una ajena, y los ceros inventados, la revisión.

**Por qué.** Una cifra de otro servicio sin fecha se da por cierta cuando ya puede no serlo, y un cero inventado afirma lo que nadie ha medido.

### R-21 · Cada campo tiene nombre y cada diálogo se maneja con el teclado

Cada campo (`select`, `input` salvo `hidden`, `textarea`) tiene un nombre legible: `aria-label`, `aria-labelledby` o `title`, o va dentro de un `label` o de un `Field` que lo une. `Field` une su rótulo con un id (`useId`) cuando lleva un solo control nativo; si lleva varios o uno compuesto, cada control lleva su nombre. `Explica` une su caja con `aria-describedby`. `role="dialog"` solo aparece en la pieza común de diálogo, que se cierra con Escape, toma el foco al abrirse, no lo deja salir con el tabulador, lo devuelve al cerrarse y lleva `aria-labelledby`; su lógica de teclas es una función pura con su prueba. Todo color de texto de `:root` llega a 4,5 a 1 de contraste sobre `--void`, `--panel` y `--raised`. El candado de Privado sigue como está, sin recuento.

**Vigila.** Pendiente. `renderer-a11y.test.ts` (campos sin nombre y diálogos fuera de la pieza común; pendientes por pantalla y componente), `primitives.test.ts` (`Field` y `Explica` con `renderToStaticMarkup`, en un `.test.ts`, porque vitest solo recoge esos) y `styles.test.ts` (la cuenta del contraste con los colores de `styles.css`). Las ayudas emergentes, los estados que solo se notan por un color o un símbolo y los controles de varias partes, la revisión.

**Por qué.** Sin nombre, un campo no se puede comprobar en una prueba ni usar con el teclado, y una pieza común con su prueba evita los arreglos sueltos.

### R-24 · La pantalla no se queda con un estado viejo

Lo que la pantalla rellena sola guarda su origen (automático o elegido) y se rehace cuando cambia su clave (la conversación, la máquina). Lo guardado solo se da por malo cuando han llegado los datos para juzgarlo: «cargando» no es «vacío». Un formulario de cambios arranca de lo guardado y al guardar fusiona, no sustituye. Un botón, de Studio o de Telegram, vuelve a comprobar el estado y la decisión anterior al pulsarse, como pide R-05 tras una espera y R-04 en las confirmaciones. Cada una de esas decisiones vive en una función pura, en su propio archivo y con su prueba.

**Vigila.** Solo la revisión: depende de lo que significa cada valor. Cada caso que se arregla lleva la prueba de su función de decisión (estado anterior, estado nuevo y qué hacer).

**Por qué.** Un dato rellenado que no se rehace, o un botón que actúa sobre algo viejo, pierde lo guardado o actúa donde no toca.

### R-28 · Cortar un texto sin partir un carácter

Todo texto que va a una persona (títulos, resúmenes, mensajes), o que se guarda como texto para ella, se corta con `clipAtWord` o con otro corte que no parta pares sustitutos, nunca con `.slice(0, N)`, `.substring` o `.substr` a secas. Quedan fuera los cortes de identificadores, huellas y claves técnicas.

**Vigila.** Pendiente. `compiler-guards.test.ts`, que sabe si lo cortado es un `string` o una lista. Pendientes por la función que los contiene y por lo que cortan, separando a mano los identificadores.

**Por qué.** Un emoji partido se ve y se queda guardado.

### R-33 · No calcular dos veces lo mismo al pintar la pantalla

Lo que se calcula para pintar se calcula una vez y se guarda: una expresión `A && B` en JSX no repite en `B` la llamada de `A`. Una pieza pesada (lo es cuando hay una medida o una razón concreta de coste) no se vuelve a pintar si el texto que recibe no cambia (`memo`), y si está plegada en un `details` no se monta hasta que se abre. La excepción conocida es el avatar, que fija `turn-image-placement.test.ts`.

**Vigila.** Pendiente. `renderer-repeated-calls.test.ts`: la forma `A && …A…`, con los pendientes por contenido. Los paneles plegados y las piezas pesadas, la revisión, y solo con una medida o una razón de coste.

**Por qué.** Un cálculo repetido al pintar es trabajo de más en cada repintado.

## Seguridad y barreras

### R-03 · Las prohibiciones duras las vigila lint, no un comentario

`eslint.config.js` rechaza, zona por zona, lo que los `CLAUDE.md` prohíben importar o ejecutar. `packages/shared/src` no importa `node:*`, módulos nativos de Node ni `@luxy/vault-crypto`; la pantalla (`apps/desktop/src/renderer`), el preload y `apps/desktop/src/shared/channels.ts` no importan `node:*` ni módulos nativos; el gateway no importa `node:child_process` ni `node:fs`. En todo el código, pruebas incluidas, nadie importa `exec`, `execSync`, `execFile` ni `execFileSync`, y la opción `shell` de `spawn` y `spawnSync` solo vale `false`. Los imports relativos llevan `.js` en todo el código, también en la pantalla, salvo los de `.css` y `.json`. Las pruebas de cada zona quedan fuera de sus listas de importación, porque leen archivos a propósito.

**Excepciones.** `cmd.exe /d /s /c` para los `.bat` que no se pueden desreferenciar (`resolve-executable.ts`, con `assertSafeForCmd`) es un `spawn` con argumentos y se queda. El `shell: {}` de las pruebas de `apps/desktop/src/main/ipc` es el módulo `shell` de Electron simulado: el selector mira solo las opciones de `spawn` y `spawnSync`. Los tipos globales de Workers no se importan, así que eslint no los ve: en `shared` no entran porque solo el tsconfig del gateway los carga (`types`).

**Vigila.** Pendiente. `npm run lint`, con `no-restricted-imports` y `no-restricted-syntax`, reglas del núcleo de eslint. Lo que lint no ve, la revisión: un `require` dinámico, un `import()` con un texto calculado o un módulo de Node que llega a través de una dependencia.

**Por qué.** Una prohibición que solo está escrita se rompe sin que nada avise; con lint, lo que entra queda vigilado.

### R-04 · Borrar o descartar siempre se confirma, dentro de la app

Toda acción que borra o descarta algo que no se recupera pide confirmación dentro de la app, con el patrón de `D-037` (`pendingAction` o `pendingConfirmation` con `.confirm-layer`) o con un paso de confirmación en la propia fila. La confirmación guarda desde que se abre el id de su objetivo, lo vuelve a comprobar al aceptar (lo mismo que R-24 pide a cualquier botón) y dice todo lo que se pierde. Nunca se usan `alert`, `confirm` ni `prompt`. El push de un trabajo de Studio o Telegram conserva sus dos confirmaciones y `allowPush` (`D-005`).

**Vigila.** Pendiente. `npm run lint` (`no-alert` en la pantalla) y `destructive-actions.test.ts`, que lista los `onClick` que llaman a una acción destructiva sin pasar por un estado de confirmación: por el nombre (`forget*`, `delete*`, `remove*`, `erase*`, `discard*`) y por sus argumentos de texto (`onApprove(job, 'discard')`). Pendientes por pantalla y acción. Es aproximada: los verbos se apuntan a mano y un alias se le escapa. Que la confirmación quede atada a su objetivo, la revisión.

**Por qué.** Lo borrado sin vuelta atrás no se puede deshacer, y es lo que `D-005` pide a aplicar y descartar.

### R-18 · Las migraciones se comprueban enteras

Cada función de la base de datos, con `public.` o sin él, tiene quien la llame: un `rpc('x')` en `apps/`, un disparador o un cron. Cada `security definer` lleva `revoke … from public` y `grant execute … to service_role`. Ningún `create index` sin `where` repite las columnas de un `unique` o de una clave primaria. Las pruebas miran la última definición de cada función, y la lista de tablas con RLS sale de los `create table`, sin ningún `create policy` (`D-050`). Una migración aplicada nunca se edita: se arregla con otra nueva, autorizada por Daniel y probada antes en un Supabase de pruebas.

**Excepciones.** Las funciones de 0004 (Luxy Remote, en pausa, `D-002`); `job_events_job_idx`, mientras otra prueba lo exija.

**Vigila.** Pendiente. `migrations.test.ts`, sin base de datos, con un ayudante `lastDefinition()`. Los casos de hoy quedan apuntados hasta que una migración nueva los arregle. La máquina de estados de cada función y si los comentarios de las migraciones dicen la verdad, la revisión.

**Por qué.** Vigila los permisos de la base de datos, y una prueba que mira una versión vieja de una función da por buena una conducta que ya no existe.

### R-19 · En el repositorio solo hay texto, y ninguna ruta, nombre ni secreto del equipo de nadie

Un archivo de texto del repositorio solo lleva, de los caracteres de control, el tabulador, LF y CR. Los demás, el NUL sobre todo, se escriben con su escape (`\u0000` en una cadena o en una expresión regular, o `String.fromCharCode(0)`), nunca como byte: basta un NUL en los primeros 8 KB para que git trate el archivo como binario (`git diff` no enseña sus cambios y `git grep` no enseña sus líneas), para que `rg` por carpetas se lo salte sin avisar y para que Edit y Write de Claude Code se nieguen a tocarlo; en ejecución es el mismo carácter. Ningún archivo lleva secretos ni rutas del equipo de nadie (`<unidad>:\Users\<nombre>` con cualquier barra, `/home/<nombre>/`, `%USERPROFILE%` seguido de una carpeta concreta), y las pruebas usan nombres genéricos (persona, usuario, prueba). Lo que ya cuentan los documentos de continuidad, que son registro, se queda como está.

**Excepciones.** `packages/remote-crypto/src/identity.ts`, de Luxy Remote, mientras siga en pausa (`D-002`).

**Vigila.** Pendiente. `docs.test.ts`, sobre la lista de `git ls-files` (lanzado con `spawnSync`, ejecutable y argumentos separados) en vez de una lista escrita a mano, sin los documentos de continuidad. El nombre del usuario lo saca del propio equipo (`os.userInfo()`), para no escribirlo en el repositorio. La regla `no-control-regex` de eslint no basta: solo mira expresiones regulares.

**Por qué.** Un NUL esconde el archivo a git y a las búsquedas, y una ruta o un secreto versionados se quedan en la historia.

### R-22 · Una entrada mal escrita se rechaza diciendo qué falla

Todo lo que llega de fuera (del usuario, del modelo, de un archivo o de la configuración) se valida entero con los esquemas Zod de Luxy; si algo no vale, se rechaza diciendo qué falla y cómo arreglarlo, y nunca se acepta a medias ni acaba en un 500. Nada de `parseInt` ni `parseFloat` fuera de un ayudante que mire la cadena entera. Un campo opcional que el esquema acepta se usa en todas sus ramas, o el esquema lo rechaza. Los parámetros de ruta del gateway pasan por un esquema, y una entrada mala da un 4xx. Un parser no deja una bandera mal escrita dentro del texto, y un valor que propone la pantalla pasa el esquema que lo validará después. En una lista de cosas guardadas o ajenas, el elemento malo se aparta con aviso y los demás siguen (R-38).

**Excepciones.** Las seis deliberadas: el webhook de Telegram contesta 200 siempre; `selectRaw` y los `*Raw` de los sobres cifrados; `batch.file`, que valida `confinePath` en la máquina; `normalizeAlias`, que valida sin Zod para dar un error legible; el parseo de reserva tolerante del agente; y el avance tolerante del lote.

**Vigila.** Pendiente. `npm run lint` (`parseInt`, `Number.parseInt` y `parseFloat` fuera del ayudante), el `index.test.ts` del gateway (cada `:param` de la tabla de rutas, pedido con `%` y con «no-es-uuid», da un 4xx; el webhook queda fuera) y el `definitions.test.ts` del agente (cada herramienta de `TOOL_SCHEMAS` rechaza un JSON roto en vez de tomarlo por vacío). Que cada opción aceptada se use en todas las ramas, y los lectores de CSV, la revisión, con pruebas de bordes caso por caso.

**Por qué.** Una entrada aceptada a medias hace otra cosa de la que se pidió, y un 500 no dice qué arreglar.

### R-34 · Cada barrera, un único punto de paso

Cada barrera vive en un único ayudante, y todo camino que hace esa operación pasa por él; un camino que no la necesita lo dice al lado y por qué. Las de hoy: las lecturas del ejecutor del agente (`readFileSync` y `statSync` solo dentro del ayudante que llama a `countRead`); la guarda de réplica antes de cada `runOnAuxiliaryLane(`; el tope de tamaño de las imágenes antes de pasar `images` a `runLocalTurn`; el tope de tamaño (`statSync` contra su constante) antes de leer lo que sale de `dialog.showOpenDialog`; `redact` en todo método de `TelegramClient` que manda texto; y la guarda de bóveda abierta al empezar cada manejador `vault*` que borra. El tamaño antes de enviar es también R-13, y juntar las copias de una misma comprobación, R-15.

**Vigila.** Pendiente. Una guarda de texto por barrera, con su autoprueba, que entra con el arreglo de esa barrera; la tabla de barreras y sus excepciones vive en la propia prueba. Para Telegram, una prueba que llama a cada método de `TelegramClient` con un secreto en cada cadena y exige que no salga en claro. Que a un camino nuevo le falte una barrera, la revisión.

**Por qué.** Una barrera que un camino se salta no protege ese camino, y son las de los secretos, los topes y la bóveda.

## Fallos, datos y esperas

### R-05 · Después de esperar, volver a mirar antes de escribir

Si entre leer algo y escribirlo, o seguir gastando, hay una espera (`await`), antes de escribir se vuelve a mirar lo que pudo cambiar: que la bóveda siga abierta, que la conversación no se haya borrado ni se esté borrando, que lo elegido sea lo mismo (`selectedId`, el número de la petición). La otra salida es que la escritura solo se aplique si nada cambió: en el gateway, el `UPDATE` filtra por estado además de por id, como `finishConversationCancellation`; en main, como `markRelinkApplied`. Si se sigue de todos modos, se escribe al lado por qué. Cuando dos operaciones pueden escribir a la vez el mismo registro manda R-23, y en la pantalla, R-24.

**Excepciones.** No se reportan: lo que pide una última respuesta ya pagada se ejecuta; un final tardío se contesta como `duplicate`; la barrera de evaluaciones se declara no atómica; el compare-and-set del almacén de reescrituras. En el gateway conservan su conducta, como variante o como excepción con su razón, la escritura que pone el trabajo en `running` con `started_at` al llegar el primer evento y la que lo vuelve a `completed` tras aprobar. `luxy_claim_job` y `luxy_expire_leases` no se tocan. Que el trabajo de fondo pare al cerrarse la bóveda es esta misma regla (`D-106`).

**Vigila.** Pendiente. `job-status-writes.test.ts` (gateway): toda llamada a `updateJob` que cambia `status` pasa por la variante que filtra por estado, con su lista de excepciones. Lo demás, la revisión. Cada carrera se fija con una prueba de intercalado (promesas retenidas en un doble).

**Por qué.** Es el fallo de conducta que más se repite, y pisa datos de verdad, como un trabajo cancelado que acaba `completed`.

### R-07 · Un fallo no se pierde y dice qué hacer

Lo que puede fallar devuelve si salió bien, y quien lo llama lo mira antes de seguir: un verbo de un hook de la pantalla (`useVault`, `useConfig`, `useStudio`, `useConversations`, `useAgent`) con rama `!result.ok` devuelve el resultado o un `boolean`, no `Promise<void>`. Un fallo se pinta como fallo, con su pista de qué hacer (`Notice` o `VaultNotice`; nunca `{vault.error}` suelto) y nombrando la causa que comprueba su condición, nunca como una lista vacía. Se prohíbe `void error`, tirar a propósito un error recogido sin apuntarlo, pero no se exige apuntar todo `catch`: hay silencios deliberados. En las barreras del agente (`apps/agent/src/tools/**` y `apps/agent/src/approvals.ts`), un error de disco se mira por su código (`ENOENT`, `ENOTDIR`) antes de tratarlo como «todavía no existe».

**Excepciones.** `execute` devuelve el fallo al modelo como resultado; el avance del lote es tolerante; el webhook de Telegram contesta 200; en la barrera, un componente que aún no existe se tolera. El `void error` de hoy en `apps/gateway/src/index.ts` va como excepción en `eslint.config.js` mientras no se arregle.

**Vigila.** Pendiente. `npm run lint` (`void error`, `void err` y `{vault.error}` fuera de `VaultNotice`) y `renderer-hook-results.test.ts` (los verbos con rama `!result.ok` que devuelven `Promise<void>`; pendientes por nombre de verbo). Que el mensaje nombre la causa real, la revisión. Cazar las promesas que nadie mira (`no-floating-promises`) exigiría el lint con tipos, que es bastante más lento, y no está activado.

**Por qué.** Un fallo que se pinta como vacío, o que nadie mira, deja a Daniel sin saber qué pasó ni qué hacer.

### R-13 · Todo tope se prueba en su borde y avisa cuando corta

Cada tope (`MAX_*`, `*_LIMIT`, `limit:`) tiene una prueba que lo pasa por uno, y cuando algo se corta se dice: al modelo, en el resultado de la herramienta; a Daniel, en la pantalla o en el mensaje (`D-020`). El filtro va en la consulta, antes del límite, no después en el código. Un `Map` o un `Set` de módulo que crece mientras corre tiene un borrado por tope (como `evictIfNeeded`) o una nota que dice por qué no lo necesita. Un tope de un esquema IPC (`.max(N)`) es una constante con nombre que usa también el campo de la pantalla, y lo que otra parte rechaza por tamaño se comprueba antes de enviarlo y la pantalla lo enseña (también R-34).

**Excepciones.** Son así a propósito: el 0 como «sin límite» de `checkBudget`; el limitador en la memoria del isolate (punto 1 de «Riesgos y decisiones conocidas» de `CLAUDE.md`); el bucket sin tope de la migración 0008; y el recorte avisado de la búsqueda de la biblioteca.

**Vigila.** Pendiente. `module-maps.test.ts` (los `Map` y `Set` de módulo con `.set` o `.add` y sin `.delete` ni mirar su tamaño; pendientes, los de hoy) e `ipc.test.ts` (cada `.max(N)` de `apps/desktop/src/shared/ipc.ts` es una constante exportada). La prueba de borde, el aviso y el orden entre filtro y límite, la revisión.

**Por qué.** Un corte sin aviso pierde contenido en silencio, y un filtro después del límite esconde datos.

### R-14 · Toda llamada de red tiene plazo y se puede cancelar hasta el último byte

Toda llamada a `fetch` de `apps/gateway`, `apps/agent` y `apps/desktop/src/main` lleva `signal`: un `AbortSignal` con plazo, unido al de cancelación si lo hay. En una respuesta que llega en flujo, el plazo cuenta el silencio entre trozos, no el total. El temporizador y el `removeEventListener('abort', …)` se sueltan en un `finally` que envuelve también la lectura del cuerpo (`json`, `text`, `arrayBuffer`), nunca en un `.finally` encadenado al `fetch`, y al empezar se mira `signal.aborted`. Una llamada que va sin plazo a propósito lo dice al lado y por qué: `selectRaw`, que reenvía el cuerpo en flujo, y las rutas de «Sincronizar», hasta su prueba en vivo.

**Vigila.** Pendiente. `npm run lint` (`no-restricted-syntax`: un `fetch(...)` cuyo objeto de opciones no tiene `signal`, y `fetch(...).finally(...)`). Las llamadas sin plazo de hoy, como excepciones en `eslint.config.js`, sin tocar sus archivos. Las opciones que llegan en una variable y el orden entre soltar y leer, la revisión.

**Por qué.** Una llamada sin plazo puede colgarse sin límite, y una orden cancelada puede seguir cobrándose.

### R-23 · Un mismo registro se escribe por un solo carril

Si dos operaciones pueden tocar a la vez el mismo registro guardado, pasan por una misma cola o la escritura comprueba antes que nadie lo ha cambiado (es el caso de R-05 en que las dos escriben lo mismo). En `apps/desktop/src/main/vault/*-store.ts`, todo método que lee un archivo entero, lo cambia y lo reescribe lo hace dentro del carril del almacén (`lane`, como `conversation-owner-store.ts`). Dos operaciones sobre la misma conversación no van a la vez: una tabla escrita dice qué marcas «en curso» (`sendInFlight`, `erasingInFlight`, `ownerChangeInFlight`) mira cada manejador. `conversation-store.ts` queda fuera, porque no se pasa a asíncrono sin una D nueva (`D-106`, `D-110`): le bastan sus marcas por conversación. En el gateway, la metadata se mezcla con una escritura condicional o con una función SQL nueva autorizada.

**Vigila.** Pendiente. `store-lanes.test.ts`, que mira también `writeFileSync` y `renameSync` y no solo un método `write(`, con `conversation-store.ts` exento, e `in-flight-marks.test.ts` (la tabla de marcas por manejador). Un alias se les escapa. Cada carrera, con su prueba de promesas retenidas.

**Por qué.** Un guardado puede deshacer otro con datos de la bóveda, y solo una regla con su prueba evita que pase en el siguiente almacén.

### R-29 · No forzar con «!» el resultado de una llamada

No se pone `!` sobre lo que devuelve una llamada (`f(...)!`): se comprueba, y se dice qué hacer si falta. Siguen valiendo los `arr[i]!` que pide `noUncheckedIndexedAccess`.

**Excepciones.** Los de hoy, en `eslint.config.js`, hasta que se arregle cada uno.

**Vigila.** Pendiente. `npm run lint`, con el selector `TSNonNullExpression > CallExpression`. La regla entera `@typescript-eslint/no-non-null-assertion` daría más de cien avisos de `arr[i]!`. Los `as` y los `!` sobre campos, la revisión.

**Por qué.** Un `!` sobre una búsqueda convierte «no está» en un fallo lejano y sin pista.

### R-31 · Un texto que se pone en lugar de otro nunca se interpreta

En `replace` y `replaceAll` con exactamente dos argumentos, el segundo es un literal sin variables o una función (`() => valor`): un texto que sale de una variable se pasa envuelto, para que su `$` nunca se interprete. Los `replace` propios de Luxy con más argumentos, como el del almacén de reescrituras (`D-108`), no cuentan.

**Excepciones.** Los de hoy, en `eslint.config.js`, hasta que se arregle cada uno.

**Vigila.** Pendiente. `npm run lint`: `CallExpression[arguments.length=2]` cuyo `callee.property.name` sea `replace` o `replaceAll` y cuyo segundo argumento no sea un `Literal`, una `TemplateLiteral` sin expresiones ni una función.

**Por qué.** Un `$&` o un `$1` dentro del texto se interpreta y cambia el resultado; con una carpeta que lleve `$` en su nombre, la ruta sale mal.

### R-38 · Un elemento dañado no tumba la tanda ni la lista

Cuando Luxy recorre cosas guardadas o que vienen de fuera (conversaciones, turnos, modelos de un catálogo, elementos de un lote), un elemento dañado se aparta y se avisa, y los demás siguen; cada elemento se valida como pide R-22, y cada recorrido así tiene una prueba con un elemento roto (`D-088`, `D-089`). Si la bóveda se cierra a mitad, se para sin marcar nada, y un fallo nuestro, como un catálogo escrito a mano, sí se oye.

**Vigila.** Solo la revisión: una búsqueda no distingue un recorrido sobre datos guardados o ajenos de uno sobre datos de Luxy. Cada caso que se arregla lleva su prueba con un elemento roto.

**Por qué.** Un elemento roto no puede dejar sin servicio a los demás.

## Pruebas

### R-06 · Lo que tiene regla tiene una prueba que falla si se rompe

Cada regla que Luxy promete tiene una prueba que se pondría en rojo si la regla desapareciera. Cada canal de `IPC_INVOKE` sale en una prueba que no sea de esquema (como `ipc.test.ts`); cada función exportada se nombra en alguna prueba, o la cubre la prueba de la pieza que la usa y lo dice; y cada entrada de una lista de seguridad (`FORBIDDEN_ENV_PATTERNS`, `ALLOWED_TEST_EXECUTABLES`, los patrones prohibidos de `test-commands.ts`, `EXECUTABLE_MANIFESTS`, los patrones de `redact`) tiene su caso en una prueba de tabla que recorre la lista entera. Lo que decide algo en una pantalla vive en una función pura, en su propio archivo, que se prueba sin abrir la app; con el criterio de R-01, no se exporta desde el componente solo para probarla. Que la prueba exija de verdad lo que dice su título es R-16.

**Vigila.** Pendiente. `rules-have-tests.test.ts` (los nombres; pendientes por nombre de canal y de función, que solo pueden menguar) y la prueba de tabla de cada lista, en la prueba de su archivo. Que un nombre salga en una prueba no demuestra que la regla esté cubierta: eso sigue en la revisión, porque Luxy no tiene herramienta de cobertura ni de mutantes.

**Por qué.** Una regla sin prueba puede desaparecer sin que nada se ponga en rojo, y las listas de seguridad protegen las barreras.

### R-16 · Una prueba comprueba lo que dice su nombre y deja el entorno como estaba

Cada prueba exige lo que promete su título. Una prueba que vigila un texto comprueba primero que el bloque vigilado existe, lleva su autoprueba de las formas que caza y saca sus listas del código (las migraciones, `git ls-files`, los canales), no a mano; y no compara con su propia copia de una constante: la importa. Toda prueba deja el entorno como estaba: `process.env` solo se toca con `vi.stubEnv`, y se devuelve al acabar cada prueba. La que compara con un día o una hora del calendario fija el reloj (`vi.useFakeTimers` o un `now`); a la que solo lee la hora para un dato de prueba no se le exige. No se escribe un `expect` cuyo valor comprobado es un literal. Que haya una prueba para cada regla es R-06; la hora dentro de `shared`, R-26; las pruebas del SQL, R-18.

**Excepciones.** Los casos de hoy de `process.env`, en `eslint.config.js`, hasta que se arregle cada uno.

**Vigila.** Pendiente. `npm run lint` en los `*.test.ts` (asignar o borrar `process.env.*`, `expect(<literal>)`), y `unstubEnvs: true` en `vitest.config.ts`, que devuelve lo de `vi.stubEnv` al acabar cada prueba. Los títulos, las pruebas de texto y el reloj, la revisión.

**Por qué.** Una prueba que no puede fallar da un verde que no es verdad, y una que deja el entorno cambiado hace fallar a otra al azar.

### R-26 · En shared, la hora y el azar entran por parámetro

En `packages/shared/src`, fuera de las pruebas, `new Date()` sin argumentos, `Date.now()` y `Math.random()` solo aparecen como valor por defecto, de un parámetro o de un campo del dato de entrada al desestructurarlo (`const { now = new Date() } = input`). Una función que llama a otra que acepta `now` se lo pasa. Quedan fuera `generateShortId`, que usa `crypto.getRandomValues`, y la espera entre reintentos, cuyo temporizador ya se puede sustituir.

**Vigila.** Pendiente. `compiler-guards.test.ts`, en dos partes: las lecturas del reloj o del azar fuera de un valor por defecto, y las llamadas que omiten el `now` que acepta la función de debajo, que necesitan el comprobador de tipos.

**Por qué.** Con la hora y el azar por parámetro, las pruebas los fijan sin `vi.mock`.

## Comentarios y documentación

### R-08 · Cada comentario de documentación va encima de lo que explica

Un comentario `/** */` va pegado a la pieza que describe y, si la pieza se mueve, se mueve con ella. Ninguna declaración lleva dos seguidos encima, ni queda uno suelto al final de un archivo. Un título de sección (`// ----` con nombre) dice lo que hay debajo hasta el siguiente.

**Excepciones.** La cabecera del archivo seguida del comentario de su primera pieza, y las sobrecargas, en la lista de la prueba con su razón.

**Vigila.** Pendiente. `doc-comments.test.ts`, con `ts.createSourceFile` y `getLeadingCommentRanges`. Pendientes solo por el nombre de la declaración, para que una pieza que cambia de archivo no salga como caso nuevo. Si cada comentario dice lo que hace su pieza y si cada título cubre lo de debajo, la revisión.

**Por qué.** Un comentario fuera de sitio describe la pieza equivocada, y partir un archivo grande multiplica el riesgo.

### R-09 · Lo que se cita existe

Todo lo que un comentario o un documento cita por su nombre existe donde dice. Cada `D-NNN` tiene su cabecera en `DECISIONS.md` y cada `LA-NNN` en `LOCAL-ACTIONS.md`; cada paso del plan (`PREFIJO-…-NN`) sale en algún documento de continuidad; cada variable `LUXY_*` que cita la documentación la lee el código (`process.env.X` o `env.X`: no basta con que el nombre aparezca); y cada migración está en las listas de aplicación de `docs/SUPABASE.md` y del README, salvo la 0004, que es opcional. No cuentan las siglas que no son pasos (UTF, ISO, SHA, AES, HKDF, PBKDF, RFC, HTTP, TLS, CVE, WCAG, GPT, X-) ni las etiquetas del prompt (`LUXY_MEMORY`, `LUXY_RECAP`, `LUXY_PENDIENTES`, `LUXY_RELINK`). Los commits que citan los documentos de continuidad no son de esta regla.

**Vigila.** Pendiente. `docs.test.ts`, sobre los comentarios de `.ts`, `.tsx`, `.css`, `.sql` y los scripts; los pasos sin definir de hoy, como pendientes. Que una cita exista pero diga otra cosa, la revisión.

**Por qué.** Una cita que no lleva a nada hace perder el tiempo a quien la sigue, y una variable que nadie lee promete una configuración que no existe.

### R-10 · Lo que parece un fallo y es a propósito lleva su razón al lado

Si algo parece un fallo y está hecho a propósito, lleva al lado una línea corta y en presente (R-11) que dice por qué y qué decisión lo manda, con una de las marcas que reconoce la revisión (`docs/revision-codex/PROMPT-BASE.md` §5). Si una regla escrita parece decir lo contrario, se corrige la regla.

**Vigila.** Solo la revisión. Cruzar las trampas de las fichas con una marca en su sitio sería frágil: las fichas dan los sitios en prosa y cambian con el código.

**Por qué.** Sin la marca, la revisión vuelve a reportarlo, y alguien puede quitar una línea necesaria creyendo que sobra.

### R-11 · Los comentarios dicen la razón de hoy, no la historia

Un comentario explica por qué el código es así hoy: en presente, en pocas líneas y con la referencia a su decisión. La historia (qué ronda, quién lo vio, cómo era antes) va a `CHANGELOG-WORK.md`, y una fecha solo se queda cuando es la fuente de una medida o de algo que se afirma de otro servicio (`D-093`). Las cifras que copian una constante son R-35, y las marcas de decisión de R-10 se acortan, no se quitan. Las cabeceras «ORIGEN:» de las pruebas, que dicen qué fallo vigila cada una, se quedan.

**Vigila.** Pendiente. `comment-history.test.ts`: cuenta por paquete los comentarios de producción con marcas de relato («N.ª ronda», «revisión del», «Antes era…», «Antes se …aba», «hasta ahora», «se descubrió», «lo vio», «PASO DE VERDAD») y falla si el total sube. Mira solo comentarios, no cadenas, y las fechas no cuentan. Por paquete, para que partir un archivo no lo dispare. No puede exigir cero ni distinguir un relato de una razón: eso, la revisión.

**Por qué.** El relato alarga la lectura y esconde la razón, y el registro de cambios ya guarda la historia.

### R-35 · Un comentario nombra la constante, no copia su cifra

Un comentario que habla de un tope, un plazo o un recuento nombra la constante (`MAX_CAPTION_CHARS`) en vez de copiar su número, y si el número es una medida, lleva su fecha y su fuente (R-11, R-20). Quien cambia el valor de una constante busca en el mismo commit el valor viejo en todo el repositorio (`git grep`, con y sin separador de miles), corrige lo que encuentre y añade el viejo a la lista de valores retirados.

**Vigila.** Pendiente. `retired-values.test.ts`: falla si un valor retirado vuelve a salir en un comentario, salvo donde se cuenta el cambio con su medida. Que un comentario copie el valor de hoy en vez de nombrar la constante, la revisión.

**Por qué.** Un comentario con la cifra vieja hace razonar con un tope equivocado.

## Las comprobaciones

| Comprobación | Dónde | Reglas |
|---|---|---|
| `npm run lint` (pendiente) | `eslint.config.js` | R-03, R-04, R-07, R-14, R-16, R-22, R-29, R-31 |
| `compiler-guards.test.ts` (pendiente) | `packages/shared/src/guards/` | R-01, R-26, R-27, R-28 |
| `docs.test.ts` (pendiente) | `packages/shared/src/` | R-09, R-12, R-15 (las copias de los documentos), R-19 |
| `migrations.test.ts` (pendiente) | `packages/shared/src/` | R-18 |
| `outcome-readers.test.ts` (pendiente) | `packages/shared/src/guards/` | R-02 |
| `duplicates.test.ts` (pendiente) | `packages/shared/src/guards/` | R-15 |
| `sizes.test.ts` y `sizes.json` (pendiente) | `packages/shared/src/guards/` | R-17 |
| `test-placement.test.ts` (pendiente) | `packages/shared/src/guards/` | R-25 |
| `schema-types.test.ts` (pendiente) | `packages/shared/src/guards/` | R-30 |
| `identifier-language.test.ts` (pendiente) | `packages/shared/src/guards/` | R-32 |
| `rules-have-tests.test.ts` (pendiente) | `packages/shared/src/guards/` | R-06 |
| `module-maps.test.ts` (pendiente) | `packages/shared/src/guards/` | R-13 |
| `doc-comments.test.ts` (pendiente) | `packages/shared/src/guards/` | R-08 |
| `comment-history.test.ts` (pendiente) | `packages/shared/src/guards/` | R-11 |
| `retired-values.test.ts` (pendiente) | `packages/shared/src/guards/` | R-35 |
| `commands.test.ts` (pendiente) | `apps/gateway/src/handlers/` | R-12 |
| `index.test.ts` (pendiente) | `apps/gateway/src/` | R-22 |
| `job-status-writes.test.ts` (pendiente) | `apps/gateway/src/` | R-05 |
| `definitions.test.ts` (pendiente) | `apps/agent/src/tools/` | R-22 |
| `ipc.test.ts` (pendiente) | `apps/desktop/src/shared/` | R-13 |
| `renderer-claims.test.ts` (pendiente) | `apps/desktop/src/main/` | R-20 |
| `renderer-a11y.test.ts` (pendiente) | `apps/desktop/src/main/` | R-21 |
| `renderer-hook-results.test.ts` (pendiente) | `apps/desktop/src/main/` | R-07 |
| `renderer-repeated-calls.test.ts` (pendiente) | `apps/desktop/src/main/` | R-33 |
| `destructive-actions.test.ts` (pendiente) | `apps/desktop/src/main/` | R-04 |
| `primitives.test.ts` (pendiente) | `apps/desktop/src/renderer/ui/` | R-21 |
| `styles.test.ts` (pendiente) | `apps/desktop/src/renderer/` | R-21 |
| `store-lanes.test.ts` (pendiente) | `apps/desktop/src/main/vault/` | R-23 |
| `in-flight-marks.test.ts` (pendiente) | `apps/desktop/src/main/ipc/` | R-23 |
| una guarda por barrera (pendiente) | junto al ayudante de cada barrera | R-34 |
| una prueba de tabla por lista de seguridad (pendiente) | en la prueba del archivo de la lista | R-06 |
| una prueba de contrato por par (pendiente) | junto a la lista común | R-12 |

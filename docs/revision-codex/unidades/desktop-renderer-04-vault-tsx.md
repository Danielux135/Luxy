# desktop-renderer-04 · Vault.tsx: la pantalla Privado entera

Orden: 10 de 43 (tramo 2). Modo: arreglos. Esfuerzo: max.
Los números de línea son de `main` en `0081262` (22/10); `Vault.tsx` no cambia desde `78a4513` (15/10).
Se lanza en dos partes y solo cuando ni F2 ni F41 tengan código en construcción. La herramienta corta el archivo hacia la mitad de sus caracteres, justo antes de una declaración de primer nivel: hoy, 1-3922 y 3923-7532 (la primera parte acaba en el JSDoc de `ConversationList`). Si tu encargo es una de las dos partes, la otra se puede consultar en parte, como contexto, y no va en `cobertura`.

## Archivos a leer enteros, de la primera a la última línea (7.532 líneas: código 7.532, pruebas 0)

| Archivo | Líneas | Comentarios |
|---|---:|---:|
| apps/desktop/src/renderer/pages/Vault.tsx | 7.532 | 20 % |

No tiene pruebas propias: ninguna prueba monta el renderer. Lo vigilan cinco guardas de texto (trampa 48) y las pruebas de los módulos puros que importa.

Mapa por zonas. Cada zona empieza en el JSDoc de su primer componente:

| Líneas | Qué hay | Tamaño |
|---|---|---:|
| 1-302 | cabecera (1-6), imports, `VaultNotice`, constantes, `modelOptionLabel`, `NativeModelField` (167-242) y `VaultPage` (244-297) | 302 |
| 303-973 | `ConversationPanel` | 671 |
| 974-1206 | `ImageProvidersPanel`, `HordeKeyPanel` (993-1131) y `MediaKeyPanel` (1133-1205) | 233 |
| 1207-1555 | `ImageOutcome` (1207-1334), `TurnImage` (1336-1401), `SentPlanDetails` (1403-1465), `missingTrace` y `AttemptReadout` (1467-1554) | 349 |
| 1556-1920 | `InstructionsPanel` (1556-1688), `CharacterSelector` (1690-1768) y `OwnerChangePanel` (1770-1919) | 365 |
| 1921-2535 | `TRAIT_CATALOG`, `describeCharacter`, `TraitField`, `CharacterAvatar`, `ImportCharacterForm` (2101-2210), `HORDE_*` con sus ayudantes (2212-2299) y `CharacterRow` (2301-2534) | 615 |
| 2536-3157 | `HordeCharacterForm` | 622 |
| 3158-3652 | `GeneratePanel` | 495 |
| 3653-3912 | `VisionBench` | 260 |
| 3913-4200 | `ConversationList`, `HordeQueueNotice`, `MediaGallery`, `GalleryEntry` y `MediaOrigin` | 288 |
| 4201-4538 | `MediaViewer` | 338 |
| 4539-5425 | cuenta: `AccountPanel`, `CreatePanel`, `RecoveryKeyPanel`, `UnlockPanel`, `UnlockedPanel` (4968-5149), `SyncReport` (5151-5245), `AccountSection` (5247-5352) y `ChangePasswordForm` | 887 |
| 5426-5705 | `CompatibilityPanel` y `CompatibilityResultRow` | 280 |
| 5706-6319 | `MemoryPanel` (5706-6164) y `PendingAffairsSection` (6166-6318) | 614 |
| 6320-7354 | `RecapSection` | 1.035 |
| 7355-7532 | `MemoryDiagnosticsSummary` y `PendingDiagnosticsSummary` | 178 |

## Qué hace
Es la pantalla Privado. La monta `App.tsx` (`useVault` en 40, `<VaultPage` en 170) con el controlador `vault`. Según el estado enseña la puerta de la cuenta (crear, entrar, recuperar o usar solo en este equipo), el panel para abrir la bóveda o, ya abierta, tres bloques:

- **la conversación con el personaje**: envío, dueño y enganche, la imagen del turno con su plan, la galería y el visor con el pie de foto, las instrucciones, generar imagen o vídeo con los personajes y sus recetas, «Lo que recuerda» con los pendientes y la memoria de lo ya hablado, y la comprobación de modelos;
- **el banco de pruebas de visión**;
- **la bóveda abierta**: sincronizar, las claves de AI Horde y Xavira, la cuenta, el cierre automático, el desbloqueo rápido y la contraseña.

Lo delicado se ha ido sacando a módulos puros con pruebas. Aquí queda sobre todo qué se pinta y qué se le pide al controlador.

## Decisiones que mandan aquí (de DECISIONS.md lee solo la sección de cada una)
- **D-103**: el dueño se resuelve solo en main (`owner()`/`list()`).
  - Al nacer la conversación, main sella el personaje, su ficha de la bóveda y, si no hay instrucciones propias, las del personaje.
  - El envío rechaza un personaje o una ficha en una conversación con registros. La ficha del renderer no se usa ni de repuesto.
  - Hay una sola forma de cambiar el dueño: el selector o «Enganchar a un personaje», que abren la misma confirmación. Solo se engancha lo que no tiene dueño, «Soltar» solo deshace un enganche y una conversación nacida con personaje no se suelta ni se cambia.
  - La ficha editada la vuelve a sellar main en el siguiente turno; la pantalla solo lo avisa.
- **D-108**: una conversación enganchada queda como una nacida con su personaje.
  - Su memoria sellada la reescribe Claude Code o Codex con la ficha, atada a la sellada.
  - Todas sus respuestas firman con su nombre salvo las escritas con otro personaje. Esto modifica la firma de D-103.
  - «Lo que recuerda» enseña la reescrita, la de antes y su estado, con «Volver a la de antes» y «Reescribir con su ficha». «Borrar su memoria» se lleva también la reescrita.
- **D-106**: leer la bóveda no es actividad.
  - Cuentan como alguien delante: abrirla, la presencia real en Privado (y solo en Privado), las esperas de algo que pidió el usuario y las operaciones de cuenta. El trabajo de fondo y «Sincronizar», nunca.
  - Ningún efecto depende del objeto `vault` entero. Lo vigila `renderer-effect-deps.test.ts`.
- **D-064, D-065, D-066 y D-068**: hay dos proveedores de imagen.
  - Un personaje de AI Horde ES su receta, cifrada en este equipo, y editarla no cuesta nada.
  - El `characterId` es la identidad duradera. `imageProvider` dice quién le hace las fotos ahora, y se cambia sin tocar nada más.
  - La clave anónima del horde no se pone sola. Si se escribe a mano, el estado la marca (`hordeAnonymous`) y la pantalla avisa.
  - La clave que hace falta es la del proveedor de ESE personaje.
- **D-067**: en AI Horde la identidad la fijan los pesos (un LoRA publicado), no una imagen. El editor de LoRA dice lo que cuesta, e img2img se anuncia como lo que es: varía una imagen que ya salió bien.
- **D-069**: no se guardan miniaturas, porque `nativeImage` no decodifica webp. Lo descifrado vive en el estado del componente, que se desmonta con el candado: nada descifrado sobrevive al cierre.
- **D-076**: reenviar una imagen de la conversación y generar una nueva son dos permisos distintos. Lo aplica main al armar el prompt, y por eso el avatar se copia a cada conversación del personaje.
- **D-081**: el pie de foto se corrige en un `textarea` de diez filas, con su cuenta de caracteres. El botón que lo reescribe no ve la imagen, no guarda (lo devuelve al borrador) y usa el modelo de la conversación, no el de visión.
- **D-082, D-107 y D-111**: el esfuerzo por turno es solo de Claude y Codex. Su lista depende del modelo, y no se persiste. A un proveedor HTTP el razonamiento y el tope se le eligen por modelo en Conexiones, y Privado solo enseña cuáles va a usar, en solo lectura.
- **D-091 y D-092**: el plan de imagen se ve y se corrige antes de generar. Se decide por personaje, y por defecto se revisa. El intento se apunta pase lo que pase, con el motivo del servidor: `csam` y `censored` son cosas distintas.
- **D-093**: la interfaz no promete lo que no está verificado. Un texto que diga cómo funciona un servicio ajeno necesita fuente; si no la hay, describe lo que se observa. La D no habla de las casillas de prompt: que sus pies digan lo que PIDEN y no lo que consiguen lo aplican los comentarios de `CharacterRow` (2422-2482) citando D-093.
- **D-097, D-102, D-104 y D-105**: estas cuatro casillas de prompt e imagen son por personaje y nacen apagadas (D-097: `character-only`, lo que se hacía antes). Apagadas, lo que añade cada una de las tres de prompt sale byte a byte igual, y lo fijan pruebas contra literales. El prompt puede cambiar por otras causas, como la ficha editada.
- **D-073**: un dato de diagnóstico que miente es peor que no tenerlo. Nació de la etiqueta «respondió …» del banco de visión.
- **D-087, D-088, D-109 y D-112**: el trabajo de fondo de la bóveda.
  - Va por Claude Code o Codex (`resolveAuxiliaryTarget`), nunca por una API de pago. D-112 lo amplía a los créditos de API del plan si Daniel lo elige; está sin construir.
  - No pierde material en silencio. Una negativa es del CLI que la dio y nunca cae sola al otro.
  - Un fallo del CLI no es respuesta ni negativa: espera por lanzamiento, y un botón pulsado a mano da un intento aunque haya espera.
- **D-099, D-100 y D-101**: «Borrar su memoria» borra solo en este equipo, y lo dice. Si destapa la ficha retroactiva, se avisa antes y se ofrece borrar las dos, primero la ficha. Si cuesta una aprobación de Daniel, se dice antes y la fila lo enseña después.
- **D-110**: la sincronización v2.
  - F1 copia turnos y medios, y nada remoto pisa nada local.
  - Borrar es una lápida local hasta la papelera de F2.
  - Sincronizar es trabajo de fondo, y la pantalla dice lo que se copió y lo que no.
- **D-040, D-047, D-048 y D-049**: la cuenta y la llave.
  - Argon2id cuesta unos 2,7 s a propósito, al crear la bóveda, al abrirla en un equipo nuevo o sin «Recordar en este equipo».
  - Vincular una bóveda local sube la misma llave sin recifrar, con la contraseña que la abre.
  - La pantalla distingue «cerrada» de «sin sesión».
  - La clave de recuperación usa el coste mínimo de Argon2, porque no hay diccionario que probar. Se enseñó una sola vez, vale como prueba al cambiar la contraseña, y ese cambio no la toca.
- **D-059**: qué modelos sirven se prueba con la propia conversación, en solo lectura. Hay tres resultados (contestó, se negó, sin respuesta), y las repeticiones están a la vista.
- **D-037**: toda confirmación bloqueante de Desktop es un estado y un diálogo React embebido (`.confirm-layer`/`.confirm-dialog`), nunca `window.confirm()` ni un diálogo nativo. La D no habla de «Borrar su memoria», que en este archivo es un paso dentro de la propia fila (su JSDoc, 6404-6413).
- **D-113**: Privado no recibe herramientas aunque el modelo esté marcado. Un modelo con solo las herramientas marcadas no sube al grupo de ajustes propios del selector.
- **D-114** separa Conversaciones de Privado y no toca este archivo: el `system` de Privado sigue igual.

## Reglas del repositorio que lo fijan
- `CLAUDE.md`, el dueño: el de una conversación privada se lee solo con `owner()`/`list()`. El envío rechaza un personaje en una conversación ya empezada, y la ficha la sella main desde la bóveda cuando cambia, nunca el renderer.
- `CLAUDE.md`, el cierre: ningún efecto del renderer depende del objeto `vault` entero. `renderer-effect-deps.test.ts` es una guarda de texto, y un alias se le escapa. Leer la bóveda no es actividad: de lo que pasa en esta pantalla, solo cuenta la presencia real en Privado (eventos `isTrusted`, con la ventana visible y con el foco).
- `CLAUDE.md`, el trabajo de fondo: va por Claude Code o Codex, o por los créditos incluidos si el usuario lo elige (D-112). Nunca por una API de pago (D-087).
- `CLAUDE.md`, las imágenes: hay dos proveedores, y el proveedor es del personaje. La clave de AI Horde no se rellena sola con la anónima.
- `CLAUDE.md`, el enganche: «Borrar su memoria» en una enganchada quita el texto de la reescrita antes de borrar la sellada. Mientras se borra una conversación o su memoria, no arranca ningún envío a ella. Las dos cosas las hace main; la pantalla las pinta.
- `CLAUDE.md`, convenciones: los comentarios explican por qué, no qué. Los mensajes al usuario dicen qué hacer. El código y los identificadores van en inglés, y los textos en español.

## Trampas (parecen fallos y son deliberadas)

**Toda la pantalla**

1. Con la bóveda cerrada no se pinta nada de su contenido, ni títulos ni recuentos (cabecera, 1-6; 276-278). «Mejorarlo» con el número de conversaciones enseñaría lo que el renderer no tiene. Con ella cerrada, de la cuenta solo sale el correo (4899-4905), que no es contenido.
2. `useVaultPresence` se llama en `VaultPage` antes de los `return` tempranos (268-270), y solo aquí. Un hook no puede saltarse, y montarlo en App haría que usar otra sección mantuviera abierta la bóveda (D-106, punto 2).
3. Ningún efecto depende del objeto `vault` entero.
   - La función se desestructura: `previewMedia` (1362), `readImageAttempt` (1426 y 4147), `previewConversationOwner`, `clearOwnerPreview` y `ownerPreviewEpoch` (1805), `openMedia` (4246) y `loadAuxiliary` (5756).
   - O se pasa suelta: `readAvatar` (2077-2082).
   - Con `vault` en las dependencias, el visor y el avatar se releían cada 5 s, y la bóveda estuvo abierta hora y media (D-106, «Parche del bucle»).
   - `[vault.setComposer]` (399, 3699) vale: es una función estable.
4. Cada recuadro pinta solo el error de su sección, con su lista de `slots` (1866, 2841, 3361-3364, 5069, 5861 y 6749). La regla vive en `vault-notice.ts`, con pruebas. Que las listas no coincidan es a propósito: «disponibilidad» se pinta dentro del formulario del horde si está abierto, y en el panel de personajes si está plegado (3353-3364).
5. El compositor vive en `useVault`, no en los paneles (356-358 y 3689-3691): mensaje, instrucciones, proveedor, modelo, esfuerzo, el modelo de visión y el pie del adjunto. Privado se desmonta al cambiar de pestaña, y con estado local se perdían borradores y elecciones.
6. Las listas de modelos se memoizan con la clave `providers.join(',')` y no con el array (370-377 y 3702-3707), porque App entrega un array nuevo en cada render.
   - El modelo elegido se valida contra la lista ENTERA del proveedor (`modelForProvider`, 381-389 y 3708-3714), nunca contra lo que deja ver el buscador.
   - Cambiar de proveedor suelta el modelo (757-761 y 3744-3746): uno de otra familia gastaría la llamada con `unrecognized_model`.

**Conversación y dueño**

7. En el envío, `characterId` solo viaja si `openConversationId === null`, y `characterDescription` va siempre a `null` (450-454). Main sella la ficha y rechaza un personaje en una conversación empezada (D-103).
8. `.then((kept))` (456-468) solo limpia el compositor si el turno llegó a existir.
   - `send` devuelve `userTurnKept`. Cuando es `false`, `send` en `useVault` ya ha devuelto el mensaje al cuadro (≈2482-2519; `conversationAfterSend` solo decide si la conversación sigue existiendo).
   - Que ese texto se quede en la memoria de la ventana tras un corte por el candado es una excepción deliberada (D-106, «Sabido y no arreglado»).
9. La petición de cambio de dueño lleva su conversación y solo vale mientras siga abierta (320-347), porque este panel no se remonta al cambiar de hilo. Con ella abierta no se envía (430-439). Enviar lo dice en pantalla, además de en su `title` (900-916); el botón de la cabecera, en su `title` (545-553).
10. `chooseCharacter` (471-493) es la única forma de elegir personaje.
    - En una conversación nueva prepara el turno 0.
    - En una sin dueño abre la confirmación.
    - Desde la galería («Usar»), en una ya empezada, solo elige para generar y no abre nada (D-103, segunda ronda).
11. `CharacterSelector` (1697-1768) tiene cuatro estados y se desactiva en una conversación con dueño (1750): una nacida con personaje no se suelta ni se cambia, y «Soltar» solo deshace un enganche (D-103). `source: 'turn'` no siempre es «nació con» (1731-1736): el campo antiguo lo fijaba en cualquier mensaje.
12. `OwnerChangePanel` (1770-1919) no deja confirmar sin vista previa (1894-1899): su texto sale de ella, y sin ella no podría decir la verdad (D-093).
    - Vuelve a pedirla cuando sube `ownerPreviewEpoch` (1802-1816).
    - `scrollIntoView` va solo al montarse y lee las props del PRIMER render con `useRef` (1818-1830). Parece un fallo de props viejas; es lo que impide saltar a la confirmación al volver a la conversación (D-103, cuarta ronda).
13. El aviso «¿Es de…?» trocea los turnos dentro de un `useMemo`, y `suggestWithHistory` solo trocea el borrador (503-531): trocear la conversación entera en cada tecla costaba cientos de ms. No se registra en ningún sitio.
14. En `InstructionsPanel` ya no existe el campo del identificador de personaje (1640-1643; D-103). La pista «Has cambiado su ficha» repite la regla de main —ficha con texto tras `trim` y distinta de la sellada— (1671-1685; D-103, cuarta y quinta ronda).
15. Con dueño, todas sus respuestas llevan su nombre y el separador dice desde cuándo es suya (586-593). Es la firma de D-108.
16. Bajo «Borrar conversación» va `DELETE_KEEPS_SERVER_COPY` (961-966): en F1 borrar es una lápida local, y la copia del servidor se queda hasta la papelera de F2 (D-110, punto 6).

**Imagen del turno, galería y visor**

17. `ImageOutcome` (1207-1334) tiene cinco finales que no se mezclan.
    - `done` sin medio no es un reenvío: es el corte del candado a mitad de generar (1275-1286).
    - El reenvío se reconoce por `imageCostOutcome` y no por el precio vacío (1287-1294).
    - Los kudos no se llaman créditos (1305-1308).
    - `image.error` se pinta tal cual, así que nunca lleva el texto del prompt (1216-1218).
18. `TurnImage` (1336-1401) usa `previewMedia` y no `openMedia` (1366-1369). `openMedia` pone el error global, que pisaba el aviso del envío, y junta «no cabe» con «no se pudo leer». Descifra solo la imagen de ese turno y lleva la `key` del medio (1329-1331).
19. `TurnImage`, `CharacterAvatar` y el visor guardan la data URL en el estado del componente y no la cachean (1339-1342, 2067-2071 y 4226). Lo descifrado se desmonta con el candado (D-069).
20. La imagen del turno va encima de la lista de archivos (599-607).
    - `<MediaGallery>` lleva la conversación como `key` (632-645): al cambiar de hilo se cierra el visor.
    - La lista va plegada, sin `open` (4036-4040). El motivo lo da ese comentario: el avatar se copia a cada conversación del personaje para poder reenviarlo (D-076), y su foto de perfil quedaba a la vista en todos sus hilos.
21. `GalleryEntry` (4073-4116) no lee ni un byte hasta que se pulsa. No hay miniaturas guardadas (D-069), y descifrar cada imagen entera para pintar una baldosa hacía que abrir la galería lo descifrara todo.
22. `SentPlanDetails` relee el intento en cada apertura, y `MediaOrigin` copia lo que pinta (1403-1445 y 4149-4164): el hueco `openImageAttempt` del controlador es uno solo y lo comparten. `missing === true` corta el bucle de releer (1433-1437). `missingTrace` (1467-1488) distingue tres huecos a propósito.
23. `AttemptReadout` (1490-1554) es historia y no se corrige. El motivo del servidor va antes que el texto, por lo que dice su JSDoc (1493-1496); que ese `rc` se guarde y distinga `csam` de `censored` es D-092, regla 2.
24. `MediaViewer` (4201-4533):
    - el razonamiento es efímero (4236-4237 y 4472-4474);
    - `rewriteFailure` va aparte de `failure`, porque al reformulador no se le manda ninguna imagen (4238-4242);
    - «Mejorar el español» usa el modelo de la CONVERSACIÓN, solo manda el texto y devuelve el resultado al borrador, no al pie guardado (4384-4399; D-081);
    - «Describir con IA» usa el modelo de visión (4458-4467);
    - guardar el pie vacío lo deja sin pie (4366-4367);
    - se cierra con Escape y al pulsar fuera del panel, no dentro (4259-4267 y 4297-4301).
25. «Partir de una imagen» solo existe con AI Horde, y lo decide quién le hace las fotos AHORA (3227-3239). Su aviso dice que varía esa imagen y no lleva la cara a otra escena (3567-3573; D-067). Sin imagen de partida, el campo no viaja (3608-3610).

**Personajes y claves**

26. `HordeKeyPanel` y `MediaKeyPanel` viven en Privado y no en Conexiones, a propósito (su JSDoc, 1133-1144). Son cuentas distintas: tener una clave no habilita la otra (974-983). Los kudos y la disponibilidad de modelos no se piden al montar: son llamadas de red que lanza el usuario (1002-1003 y 2814-2816).
27. `CharacterRow` (2301-2534):
    - los pies de las casillas dicen lo que PIDEN (sus comentarios, citando D-093). «Parece» va a propósito, y «apagada, esta casilla no añade nada al prompt» sustituye a «el prompt de siempre» (2422-2504; D-102, D-104 y D-105);
    - «Dibujar las escenas en las que salís los dos» nace apagada (D-097), y «Revisar el prompt antes de generar» nace puesta (D-092: por defecto se revisa);
    - el selector de proveedor solo sale con las dos identidades (2325-2327 y 2356-2372).
28. `HORDE_STYLES` y `hordeStyleOf` (2227-2275): anime va con etiquetas y realista con prosa. El estilo de un personaje que ya existe se deduce por su MODELO, y `promptStyle` solo desempata (su comentario, 2261-2267).
29. `HordeCharacterForm` (2536-3156), cada punto con su comentario:
    - copia cada LoRA en vez de compartir el array (2586-2590);
    - omite la palabra de activación vacía (2599-2610);
    - conserva lo que no edita: muestreador, retoques e `hiresFix` (2612-2615);
    - vacía los modelos al cambiar de estilo (2635-2640);
    - el primer modelo fija el tamaño y el `clipSkip`, salvo que ya se hayan tocado a mano (2642-2657);
    - no tiene campo de `clipSkip` (3047-3048);
    - la `key` de los LoRA es la posición (2945-2948);
    - se remonta con `key` al cambiar de personaje (3329-3332);
    - editar no crea a nadie: conserva el `characterId` (2697-2699; D-064 y D-068).
30. La casilla «Donar sus imágenes a AI Horde» se queda aunque casi nunca haga nada, y su texto es el que fija D-093 («La casilla se queda, su texto no»; 2902-2929).
31. `GeneratePanel` (3158-3651) recibe `activeCharacterId`, el elegido AHORA, para que la selección se note (3172-3179). Su campo solo se rellena si está vacío, porque generar para otro personaje es legítimo (3183-3196). Crear un personaje lo adopta; corregir uno no cambia quién responde (3335-3345).
32. En `TRAIT_CATALOG` (1921-2007) las claves y los valores son los del proveedor y no se traducen: solo la etiqueta. `describeCharacter` usa esas mismas etiquetas (2017-2018).

**Modelo, esfuerzo y visión**

33. El selector «Esfuerzo» solo sale cuando `effortsFor` devuelve algo, es decir, con un CLI. Un esfuerzo que el modelo nuevo no admite se suelta en vez de viajar (402-410, 803-829 y 3716-3720). Lo de un proveedor HTTP es una línea de solo lectura (411-428 y 843-850; D-082, D-107 y D-111).
34. `NativeModelField` (167-242) ofrece una lista corta de sugerencias, «otro…» con caja libre, y conserva el valor en uso. No hay que cerrar la lista ni leerla de `codex debug models` (D-082, «La fuente del catálogo de Codex»).
35. `VisionBench` tiene su propio proveedor, modelo y esfuerzo, guardados en el compositor porque luego los usa «Describir con IA» (3660-3700).
    - No sube los modelos de ajustes propios, y su selector se llama distinto (3760-3774). Lo fija `model-picker-usage.test.ts`.
    - Solo el de la conversación sube los de ajustes propios (`pinned={ownSettings}`), y un modelo con solo las herramientas marcadas no sube (D-113, punto 7).
36. `CompatibilityPanel` (5426-5614):
    - usa el MISMO esfuerzo para todos, porque compara modelos (5446 y 5508-5519);
    - filtra los modelos no conversacionales aunque estén habilitados (5453-5459);
    - resuelve quién ejecuta cada uno antes de gastar (5460-5467);
    - el botón cuenta los que de verdad viajan (5494-5497);
    - es de solo lectura y sondea con la propia conversación (su JSDoc, 5426-5434; D-059);
    - el resultado ya le llega filtrado a la conversación con la que se pidió (`compatibilityFor`, en `useVault`), así que aquí no se vuelve a filtrar.

**Cuenta y sincronización**

37. `AccountPanel` y `CreatePanel` dicen que crear «tarda unos segundos a propósito» y que entrar «tarda unos segundos» (4709-4715 y 4805-4808): es el coste de Argon2id, que no se baja (D-040). La puerta de la clave de recuperación es inmediata (4713; D-049), y su longitud se cuenta sin guiones ni espacios (4560-4563).
38. «Apartar la bóveda local» solo sale con el error `LOCAL_VAULT_CONFLICT` y lo reconoce por su mensaje, que es una constante compartida con main (4669-4681). La renombra; nunca la borra.
39. Las otras puertas de la cuenta:
    - `UnlockPanel` arranca en «clave de recuperación» si este equipo no tiene envoltura de contraseña (4870-4875);
    - `RecoveryKeyPanel` enseña la clave una sola vez (4822-4825; D-049);
    - `ChangePasswordForm` pide la contraseña actual aunque la bóveda esté abierta, o la clave de recuperación si se entró con ella, que sigue valiendo después (5363-5376; D-049);
    - la pantalla distingue «cerrada» de «sin sesión» (5036-5040 y 5294-5299; D-048);
    - vincular sube la misma llave sin recifrar (5299; D-047).
40. Sincronizar es trabajo de fondo y se pulsa a mano (D-106; D-110, punto 8). «Solo esta conversación» existe para la primera prueba en vivo de F1, con una conversación desechable (4997-5019). Los resúmenes del informe salen de `summarizeSync` y `summarizeDiagnosis`, en `vault-sync-status.ts`, con pruebas.

**Memoria, pendientes y fichas**

41. `MemoryPanel` (5706-6164) resuelve DOS nombres de CLI, y no es duplicación (5735-5754): el catálogo usa el proveedor de la ventana si es Claude o Codex, y pendientes y relleno van con lo elegido abajo o con Codex. Nunca una API de pago (D-087). Ofrece el otro CLI, pero no cambia a él solo (5863-5866; D-088 y D-109).
42. Las pasadas a mano dan al CLI un intento aunque esté en espera, pero UNO. `retryNow` solo va en la primera vuelta o en la primera conversación (5962-5963, 6004-6012, 6051-6058 y 6490-6492; D-109, punto 3). `force` solo va en la primera de las 12 vueltas (5769-5778 y 6486-6489).
43. La nota de la espera no promete «mientras Luxy siga abierta»: el cierre de la bóveda se lleva la retoma (5979-5984; D-106, y D-109 «Lo que queda abierto»).
44. `PendingAffairsSection` (6166-6318) no tiene alta a mano, a propósito. Cada pendiente señala un turno real con su cita literal, y Daniel lo repasa antes que ella (su JSDoc, 6166-6178). Sus botones salen de `pendingDecisionsFor`, con todas las transiciones, también la de vuelta.
45. `RecapSection` (6320-7353):
    - el bloque abierto distingue `card`, `sealed` y `previous` (6348-6360);
    - `corriendo`, `borrandoAhora`, `reescribiendo` y `fuePrueba` son estado local aparte de las banderas del controlador, a propósito, cada uno con su JSDoc (6377-6458);
    - rellenar va fuera del `onToggle` de «Lo que recuerda» (5925-5928 y 6469-6478);
    - probar con `dryRun` no va en bucle, porque pagaría otra vez las mismas dos conversaciones (6502-6509);
    - «Rehacer» cambia SIEMPRE la preferencia del trabajo de fondo, sin comparar (6609-6612).
46. «Borrar su memoria» es un paso en la propia fila, con su estado (`borrando`), y no un `confirm()` del navegador (su JSDoc, 6404-6413).
    - Su texto dice cuatro cosas, y no es verborrea (7149-7232): que borra solo en este equipo (D-099); qué ficha retroactiva se destapa (D-100); qué aprobación se pierde (D-101); y, en una enganchada, que se borra también la reescrita y que la memoria nueva irá al CLI (D-108).
    - Con las dos, primero se borra la ficha y después la memoria (6562-6565; D-100).
47. `MemoryDiagnosticsSummary` y `PendingDiagnosticsSummary` solo dan cifras sobre todas las conversaciones, nunca contenido (7355-7359). El «como mucho» de «Ya salió» va a propósito: es una cota superior (7520-7525; D-104).

**Guardas de texto**

48. Cinco pruebas leen este archivo. Tres lo leen por su ruta (`../renderer/pages/Vault.tsx`) y anclan en nombres y literales exactos:
    - `owner-change-panel.test.ts` (87 líneas): `function OwnerChangePanel(` y `function ConversationPanel(`, cortados en el primer `\n}\n`. En `OwnerChangePanel` exige que no haya `hordeForm` ni otra `\nfunction `, y busca `scrollIntoView(`, `className="vault-generate" ref={box}` y `ownerPreviewEpoch` en las dependencias. En el archivo entero, `disabled={vault.sending || ownerChange !== undefined}` hasta «Enganchar a un personaje», con el `title` que empieza por `ownerChange !== undefined` y dice «encima del selector de personaje». En `ConversationPanel`, «Enviar espera a que confirmes o dejes estar el cambio de personaje», el `useMemo` con `charactersNamedIn(userTextsOf(vault.turns)` y `suggestWithHistory(`, y que no haya `suggestCharacters(`. También lee `useVault.ts`.
    - `turn-image-placement.test.ts` (127 líneas): `\nfunction ImageOutcome(` y `\nfunction TurnImage(`, cortados en la siguiente `\nfunction `. En el archivo entero, que NO estén «Está abajo,» ni «Aparece abajo, con el resto de archivos», y que `{vault.lastImage !== null && (` vaya antes de `<MediaGallery`. En `ImageOutcome`, «sin generar ninguna nueva», ««hazme una nueva»», `<TurnImage` y «no llegó a guardarse». En `TurnImage`, `const { previewMedia } = vault;`, `[mediaId, previewMedia, notPreviewable]`, `previewMedia(mediaId)` y `turnImageHint(`, y que NO estén `openMedia(`, «Vuelve a abrir la conversación» ni «justo debajo». También lee `useVault.ts`.
    - `model-picker-usage.test.ts` (125 líneas): `function ConversationPanel(` y `function VisionBench(`, cortados en el primer `\n}\n` y sin otra `\nfunction ` dentro. Busca `<ModelPicker key={provider}` y `key={elegido}`, `modelForProvider(models, provider, composer.model, providers)` en la conversación y `modelForProvider(` con `models, elegido,` en la vista, `pinned={ownSettings}` solo en la conversación, `label="Modelo para probar la vista"` solo en la vista, `{modelSettingsLine}` dentro del campo del selector, y que no haya `providerModels.map(` en ninguna de las dos. También lee `Laboratory.tsx`, `Conversations.tsx` y `ModelPicker.tsx`.

    Las otras dos recorren todo el renderer y sobreviven a una partición: `renderer-effect-deps.test.ts` (151 líneas; trampa 3) y `glossary.test.ts` (64 líneas: cada clave del glosario tiene que salir entre comillas en algún archivo).

    Partir el archivo o renombrar un componente sin mover la guarda en el mismo cambio da rojo, o algo peor: un `not.toContain` sobre un archivo que ya no tiene ese código da VERDE falso.
49. `LOCAL-ACTIONS.md` (fuera de esta copia) cita etiquetas de aquí en las pruebas en pantalla de Daniel. Cambiar una etiqueta obliga a cambiar esas LA:
    - «Generar imagen o vídeo»: LA-038, LA-052, LA-056 y LA-058;
    - «Lo que recuerda»: LA-045 y LA-057;
    - «Memoria de lo ya hablado»: LA-054 y LA-057;
    - «Borrar su memoria», «Reescribir con su ficha», «Volver a la de antes» y «Quién hace el trabajo de fondo»: LA-057;
    - «Sincronizar»: LA-052 y LA-057;
    - «Enganchar a un personaje» y «Soltar»: LA-052;
    - «Gratis: AI Horde» y «Ver mis kudos»: LA-038;
    - «Probar la vista de un modelo» y «Describir con IA»: LA-043 (las LA-040 y LA-042, que también los nombran, están cerradas);
    - «Comprobar la memoria» y «Buscar lo pendiente…»: LA-045 y LA-054;
    - las de las casillas: LA-048, LA-050, LA-054, LA-056 y LA-058.

## Ya conocido (no lo reportes como nuevo)
- **F35-BORRAR-001** (documento de estado, fuera de esta copia; anotado, sin empezar, va después de la prueba en vivo de SEG-SYNC-001 F1).
  - «Borrar conversación» (952-960) borra al primer clic y se lo lleva todo de este equipo.
  - Tampoco preguntan el «Borrar» de la clave de AI Horde (1076-1084) ni el de Xavira (1193-1201).
  - Lo previsto es un paso en la propia pantalla, como el de «Borrar su memoria» (7049-7067 y 7149-7294), que nombre la conversación y lo que se pierde. No un `confirm()`.
- **F35-CORTADAS-001** (anotado, sin empezar): Privado no marca las respuestas cortadas. No lee `responseOutcome`, y solo avisa cuando el corte rompe el bloque de imagen (`ImageOutcome`, 1252-1263).
- **F35-IMAGEN-001** (diagnosticado, sin decidir): «Se pidió al generarla» (`MediaOrigin`, 4172-4188) no es lo que recibe el generador, porque AI Horde sustituye palabras en los modelos NSFW sin avisar.
- **F40-FOTO-NUEVA-001** (en `78a4513`, sin verse en pantalla): quedaron fuera de su paso dos cosas.
  - `MediaViewer` llama «Demasiado grande» a un fallo de lectura (4247-4253 y 4319-4325).
  - Borrar una conversación deja el aviso de su último turno.
- **F38-LISTA-MODELOS-001** (en `92b1460`, sin verse): «Comprobar modelos con esta conversación» sigue sin buscador; quedó fuera de su paso.
- **D-108, «Lo que queda abierto»** (revisión de la décima, sin corregir).
  - En este archivo, la confirmación de «Borrar su memoria» dice «desde cero» aunque haya un índice detrás (7184-7187), y «se reescribirá con su ficha» aunque la ficha esté vacía (7201-7208).
  - En este archivo también: tras una salida `stale` sin CLI, el acuse de «Reescribir con su ficha» (6985-6998) dice que la reescritura se tiró.
  - En textos que salen de `vault-character-link.ts` y `vault-recap-row.ts` y se pintan aquí: la confirmación del enganche no dice que la ficha retroactiva de una enganchada sin sellada viaja por D-105, y promete cifras «también si no se aplicó» que con una negativa no hay; con `recap.json` ilegible, la confirmación afirma una ficha sin aprobar; algunas filas se describen mal tras un fallo del segundo tiempo del borrado; tras «Sincronizar», una fila `applied` dice «ya se escribió a partir de ella», que es falso; y la fila dice «con su ficha» aunque esté vacía.
- **D-108, «Lo que no se ha cambiado»** (octava ronda): «Borrar su memoria» en una conversación no enganchada con un resto de reescritura que no se puede quitar borra igual y no se lo dice a Daniel; avisarle exige un campo nuevo en la respuesta y en esta pantalla.
- **D-105, «Sabido y no arreglado»**: lo que el resumen de B acabe copiado en la memoria de A no se va al borrar, excluir o soltar B, y ni los textos de borrar y soltar ni la casilla (2477-2503) lo advierten.
- **D-103, «Lo que no arregla»** (aceptado): la foto de perfil copiada se queda entre sus medios al soltar, y las respuestas escritas entre enganchar y soltar pierden la firma al soltar.
- **D-106, «Sabido y no arreglado»**: una imagen generada desde el panel a la que le llega el cierre ya está cobrada y se pierde, y su intento se queda para siempre en `sent`. «Sincronizar» no es una espera del usuario: una pasada larga se puede cortar por inactividad, y no se reintenta sola.
- **D-106, séptima ronda, «Cortar no cancela»** (lo decide Daniel): cerrar la bóveda no aborta el envío; la pantalla sigue en «Esperando respuesta…» y Enviar apagado en todas las conversaciones hasta que termina.
- **D-093, anotado y no arreglado**: el aviso `AnonymousKeySharesImage` que fabrica el transporte del horde, y que `AttemptReadout` pinta tal cual entre los avisos del intento (1530-1534), sigue diciendo que con la clave anónima el horde comparte aunque se pida lo contrario; hoy eso solo lo sostiene la documentación oficial.
- **D-109, abierto**: si la bóveda se cierra, el catálogo no se reanuda solo; hay que volver a abrir «Lo que recuerda». La pantalla lo dice (5984).
- **D-110, abierto**: corregir el pie de foto no viaja (F3). La pantalla lo dice con `CAPTION_DOES_NOT_TRAVEL` (5238).
- **D-111, sabido y abierto**:
  - con `npm run desktop:dev`, el agente empaquetado descarta los ajustes por modelo, y la línea de Privado (418-428) afirma que se envían (lo dice D-111 justo antes de «Lo que queda abierto»);
  - los descriptores de imagen mandan su propio tope y no miran el del modelo (lo que comenta `VisionBench` en 3760-3761).
- **D-112 y D-087, sin construir**: el esquema solo admite Claude o Codex para el trabajo de fondo. Por eso «Quién hace el trabajo de fondo» (5838-5855) ofrece solo esos dos, y los textos dicen «nunca a una API de pago» (5831-5836, 6661-6667 y 6789-6795). No es un fallo.
- **F41** (Daniel, 15/10): `GeneratePanel` no deja elegir positivo, negativo ni semilla, y no dice si pide a Xavira o a AI Horde.
- **Nada visto en pantalla** (documento de estado, fuera de esta copia): lo construido de D-103 a D-108, F36, F38 y F40 no se ha mirado en Electron. Un texto que parece raro puede no haberse visto nunca: proponlo igual, sin dar por hecho cómo se ve.
- **Del tramo 1, verificado y pendiente de la decisión de Daniel** (unidad desktop-renderer-08, salvo donde se dice):
  - H16 (confirmado): la ayuda del LoRA (2938-2943) da «+3 kudos» por hecho, una cifra que `docs/IMAGENES-GRATIS.md` dice sin comprobar, y da «9 de los 18 workers de hoy» sin fecha (es del 04/09). Lo mismo dice `glossary.ts:75`, y el arreglo cambia los dos sitios a la vez.
  - H19: el recuadro de la clave de recuperación (`.vault-key`, 4827) usa `--sunk`, que no se declara en `styles.css`.
  - H12: el «?» de `Explica` (26 de sus usos están aquí, directos o por el `explica` de `Field`) no lo anuncia un lector de pantalla. Se arregla en `primitives.tsx`.
  - H20: `glossary.test.ts` no vigila las entradas «kudos», «xavira» y «streaming», porque esas palabras salen en otras partes del código.
  - H28: `vault-reply__text` (5683) y `vault-recap__block` (6841, 7311, 7315 y 7331) llevan el mismo estilo copiado dos veces en `styles.css`.
  - H29: el comentario de `ErrorBoundary.tsx` da 212 KB para este archivo; hoy pesa 310.853 bytes.
  - H13, con desktop-renderer-07.H15: los tres cuadros `.confirm-layer` de otras pantallas no se cierran con Escape ni llevan el foco, y están copiados a mano. F35-BORRAR-001 añadirá confirmaciones aquí.
  - H11 (ya era conocido antes del tramo 1): el `<label>` de `Field` (`primitives.tsx`) no está unido a su control, así que un `<select>` o un `<input>` dentro de un `Field` no tiene nombre accesible; aquí hay 54 usos de `Field`. Se arregla en `primitives.tsx`.

## Trabajo en curso que la toca
Todo esto está en los documentos de estado, fuera de esta copia. Lo que toque una de estas zonas se propone igual, con su ID en `aplazar_por`.
- **REV-CODEX-001** (`in_progress`): esta revisión. Por decisión de Daniel (20/10), F41 no empieza a construir hasta que la partición de este archivo esté commiteada; F2 no espera por ella.
- **F41-ESTUDIO-IMAGEN-001** (`blocked`, en diseño y sin código).
  - Añade un apartado propio debajo de la zona de escribir de `ConversationPanel`.
  - `GeneratePanel` (3158-3651), con el formulario del horde que lleva dentro, queda solo para el proveedor de pago, rotulado como tal, y para AI Horde manda al estudio.
  - Moverlo en una partición sí se puede; cambiar su conducta lleva `aplazar_por: F41-ESTUDIO-IMAGEN-001`.
- **SEG-SYNC-001**: F1 está construida (`3ae1890`) y su prueba en vivo, pendiente. F2 está diseñada y sin construir: papelera de 30 días, «Borrar su memoria» en los dos ordenadores, copia automática, trabajo de fondo en los dos sin pisarse y casillas iguales en los dos.
  - Toca `UnlockedPanel` (los botones de sincronizar, 4985-5019), `SyncReport`, `AccountSection`, `DELETE_KEEPS_SERVER_COPY` (961-966), el alcance de «Borrar su memoria» (7209-7212) y la pista «solo en este ordenador» del enganche (`linkedOwnerHint`).
  - Lleva `aplazar_por: SEG-SYNC-001`.
- **F35-BORRAR-001 y F35-CORTADAS-001** (anotados, después de la prueba en vivo de F1): ver «Ya conocido».
- **F39-ESFUERZO-SELECTORES-001** (anotado, sin empezar): elegir el razonamiento o el esfuerzo junto a cada selector de modelo. Aquí: `ConversationPanel` (771-829), `VisionBench` (3755-3803) y `CompatibilityPanel`. Lleva `aplazar_por: F39-ESFUERZO-SELECTORES-001`.
- **PROVEEDORES-007** (D-112; pendiente, nada construido): puede añadir los créditos de API como opción del trabajo de fondo (`MemoryPanel`, 5838-5855).
- **REV-CUATRO-FRENTES-001**: su siguiente paso, sin empezar, es una ronda que corrija los menores de D-108 que siguen abiertos (los textos de «Ya conocido»).
- **F33-ENGANCHE-001**, la parte del servidor: diseñada; espera a SEG-SYNC-001.
- **Pruebas en pantalla pendientes de Daniel.** Un hallazgo que cambie lo que mira una de ellas lleva su ID en `aplazar_por`:
  - LA-038: AI Horde, con la clave, los kudos y un personaje;
  - LA-039: la galería, la lista y el visor;
  - LA-043: «Probar la vista de un modelo»;
  - LA-045: la pasada de pendientes;
  - LA-048: F28 a F30;
  - LA-050, LA-054, LA-056 y LA-058: las casillas;
  - LA-052 y LA-057: el enganche, «Lo que recuerda» y «Borrar su memoria»;
  - LA-053: el cierre;
  - LA-064, paso 0: el selector de modelo;
  - LA-070: la imagen del turno.
- CONV-MEMORIA-001 (D-114) y F42 (D-113) no cambiaron este archivo.

## Pistas (contesta cada una: confirmada, refutada o no_concluyente, con cita)
- **P1, partir el archivo.** ¿Cómo se parte?
  - ¿Qué módulos salen bajo `pages/vault/` (donde ya está `ImagePlanPanel.tsx`), qué se mueve a cada uno por anclas y qué se queda en `Vault.tsx`?
  - ¿Qué comparten los trozos y dónde vive cada pieza común? Por ejemplo `VaultNotice`, `NativeModelField`, `modelOptionLabel`, `MIN_PASSWORD_LENGTH`, `TRAIT_CATALOG` con `describeCharacter`, o los `HORDE_*`.
  - ¿Qué guarda de la trampa 48 se mueve con cada trozo, y en qué orden se hacen los movimientos para que cada paso compile, pase las guardas y no deje un `not.toContain` mirando un archivo que ya no tiene el código?
  - Ten en cuenta qué zonas reescribirán F41 y F2 (trabajo en curso) y dónde acaba cada una.
- **P2, JSDoc.** ¿Qué declaración describe cada bloque JSDoc de 3653-3674 y de 3970-3993? ¿Es cierto hoy lo que dicen, comparado con el código y con D-069?
- **P3, exports y nombres.** ¿Se usa fuera de este archivo `describeCharacter` (2020), el único `export` aparte de `VaultPage`? ¿Confunde que el componente `VaultNotice` (124) se llame igual que la interfaz `VaultNotice` de `vault-notice.ts:29`? ¿Cumple el archivo la convención de `CLAUDE.md` de identificadores en inglés? Si no, ¿conviene arreglarlo en la partición o aparte?
- **P4, bucles dentro de los paneles.** `buscarPendientes` (5773-5784) y `rellenar` (6480-6500) son bucles de hasta 12 vueltas que viven en un componente. El del catálogo (`sweepCatalog`) vive en `useVault`, que está en App.
  - ¿Qué pasa con una pasada en curso si se sale de Privado (la página se desmonta) o se cierra la bóveda?
  - ¿Siguen las llamadas? ¿Se pierde el acuse? ¿Se queda `corriendo` a medias?
  - ¿Es deliberado en algún sitio?
- **P5, la misma idea escrita dos veces.** jscpd no midió ningún clon en este archivo. ¿Son la misma idea estas parejas?
  - La elección de modelo y esfuerzo de `ConversationPanel` (365-410) y de `VisionBench` (3701-3720), y sus dos `<select>` de «Esfuerzo» (808-829 y 3784-3803).
  - Los dos bucles de reintento de `MemoryPanel` (5993-6020 y 6040-6066), y el `target` que se arma cinco veces (5801-5806, 5965-5970, 5997-6002, 6044-6049 y 6132-6137).
  - El hilo de turnos, pintado en tres sitios (583-596, 6148-6157 y 6301-6310).
  - El «Te llamas …» de 2034 y de 2188-2191.
  - `HordeKeyPanel` y `MediaKeyPanel`.

  Antes de proponer una pieza común, ¿qué diferencias son a propósito?
- **P6, el visor.** ¿Qué diferencia hay entre `visionProvider` y `visionModel` (4274-4279) y el objeto `vision` (4283-4289)? Con el pie de foto a medio corregir, ¿qué le pasa al borrador si se pulsa Escape o se hace clic fuera (4259-4267 y 4297-4301)?
- **P7, botones que destruyen.** Aparte de los tres de F35-BORRAR-001, ¿qué botones de este archivo borran o cambian algo al primer clic, y qué se pierde con cada uno? Por ejemplo, la «×» de `CharacterRow` (2525-2531): ¿qué se pierde según qué identidades tenga el personaje, comparado con lo que dice su `title` y con D-064? ¿Y con «Volver a la de antes» y «Borrarlo» en `RecapSection` (6951-6974 y 7109-7123)?
- **P8, errores sin sección.** Con la bóveda abierta, ¿en cuántos recuadros puede salir un error que no es de ninguna sección (`errorArea === null`)? ¿Lleva su pista en todos? La regla está en `vault-notice.ts`: «la pista va donde va su error».
- **P9, el informe de sincronización.** ¿Sale de `vault-sync-status.ts` todo el texto de estado que pinta `SyncReport` (5159-5245), como dice su JSDoc (5151-5158)?
- **P10, la clave anónima.** ¿Dicen lo mismo el aviso de `HordeKeyPanel` (1092-1102) y el del formulario del horde dentro de `GeneratePanel` (3321-3327)? Compáralos con D-065 y con D-093 («Lo que se cambia» y «La regla que queda»). Si hay que tocar el de `GeneratePanel`, lleva `aplazar_por: F41-ESTUDIO-IMAGEN-001`.
- **P11, generar después de cambiar de conversación.** `GeneratePanel` cuelga de `ConversationPanel`, que no se remonta al cambiar de hilo (324-328). Al abrir otra conversación con otro personaje, ¿qué personaje queda en su campo (3182-3196), y para quién generaría «Generar»? Lleva `aplazar_por: F41-ESTUDIO-IMAGEN-001`.
- **P12, «demasiado grande».** ¿De dónde sale el `previewable` de cada medio (el canal de main y `useVault`), y puede valer `false` alguna vez? Según eso, ¿cuándo pinta `GalleryEntry` (4101-4103) esa etiqueta?
- **P13, trabajo de más en cada render.** `ConversationPanel` se repinta con cada tecla del mensaje (370-372) y lleva dentro `GeneratePanel`, `MemoryPanel`, `CompatibilityPanel` y la galería. ¿Qué se recalcula entonces sin memo?
  - ¿Cuántas veces por modelo y por render llama `CompatibilityPanel` a `providerForModel` (5467-5500 y 5556), con un catálogo de cientos de modelos?
  - ¿Qué hacen en cada tecla de `HordeCharacterForm` `mixedBaselineWarning` y `qualityPrefixWarning` (2798-2808), y el `safeParse` de la receta (2614-2633)?
- **P14, comentarios.** El 20 % del archivo es comentario (1.525 de 7.532 líneas). ¿Cuáles cuentan historia —«revisión del 28/09», «décima ronda», lo que se probó— en vez de la razón, y cuáles ya no dicen la verdad?
  - ¿A qué trabajo pertenece el código que los comentarios de 600, 1278, 1295 y 1337 marcan como «F41»? Míralo con `git log` sin `-p`.
  - ¿Dónde se definen los IDs que citan 4670 (`SYNC-F1-07`), 5152 (`SYNC-F1-08`), 5168 (`STUDIO-R1-01`) y 5240 (`STUDIO-R2-01`)? Si no están en ningún `.md` de tu copia, ¿qué debería decir el comentario en su lugar?
- **P15, reglas sin prueba.** El archivo no tiene pruebas, y otras veces la lógica de su JSX ya se sacó a un módulo puro con pruebas (`vault-recap-row`, `vault-sync-status` y `vault-notice`). ¿Qué reglas siguen escritas solo en el JSX y se podrían probar igual? Por ejemplo:
  - `canSend` y `chooseCharacter` (430-493);
  - el `hint`, el `value` y `orphan` de `CharacterSelector` (1718-1744);
  - `missingTrace` (1485);
  - `hordeStyleOf` y `activeLookSummary` (2268-2299);
  - la receta candidata de `HordeCharacterForm` (2599-2633);
  - `usable`, `motivos` y `marcables` de `CompatibilityPanel` (5459-5500);
  - `rellenables`, `cuadra` y `esperando` de `RecapSection` (6620-6644).
- **P16, banderas y accesibilidad.** ¿Qué botones no se apagan con su bandera, o se apagan con otra? Por ejemplo, el cambio de modo de `AccountPanel` y `UnlockPanel` con `vault.busy`, las casillas de `CharacterRow` mientras se guardan, o «Diagnóstico local» frente a `vault.busy`. En los paneles grandes, ¿qué controles no tienen nombre accesible, como el `<select>` de imagen o vídeo (3595)? ¿Lleva el foco y lo devuelve el visor, que se declara `role="dialog"` y `aria-modal` (4293-4296)?
- **P17, las confirmaciones de F35.** Si F35-BORRAR-001 añade aquí tres confirmaciones, ¿con qué se harían: con el paso en la fila de «Borrar su memoria» (6404-6413 y 7149-7294) o con el cuadro de D-037? ¿Qué se podría reutilizar sin tocar su texto? Lleva `aplazar_por: F35-BORRAR-001`.

## Contexto que puedes consultar (no hace falta leerlo entero)
- `apps/desktop/src/renderer/useVault.ts` (unidad desktop-renderer-03): el controlador que llega como `vault`. Interesan `compatibilityFor` (≈1204-1210 y 3281), `sweepCatalog` (≈1727-1784), `previewMedia` (≈2441), `send` (≈2453-2570) y `conversationAfterSend` (≈3312). En la misma unidad, `vault-sweep.ts` y `vault-presence.ts`.
- Los módulos puros de la unidad desktop-renderer-01: `vault-character-link.ts`, `vault-recap-row.ts`, `vault-sync-status.ts`, `vault-notice.ts`, `vault-pending.ts`, `vault-auxiliary.ts`, `vault-kudos-breakdown.ts`, `vault-compatibility-reply.ts` y `vault-conversation-groups.ts`; de `apps/desktop/src/shared/`, `vault-image-capability.ts`, `vault-local-conflict.ts` y `horde-progress.ts`; y `pages/vault/ImagePlanPanel.tsx` (424 líneas).
- `http-provider-config.ts` (`effectiveModelSettingsLine` ≈1022 y `modelsWithOwnSettings` ≈1052; unidad desktop-renderer-05), y `shared/model-selection.ts`, `model-picker.ts` y `ui/ModelPicker.tsx` (unidad desktop-renderer-06).
- `ui/primitives.tsx`, `ui/glossary.ts`, `styles.css` y `App.tsx` (unidad desktop-renderer-08).
- Las guardas: `renderer-effect-deps.test.ts` (unidad desktop-main-02), `owner-change-panel.test.ts` (desktop-main-03), `turn-image-placement.test.ts` (desktop-main-10), `model-picker-usage.test.ts` (desktop-main-09) y `glossary.test.ts` (desktop-renderer-08).
- Lo que hace main con cada canal: `apps/desktop/src/main/ipc/handlers.ts` (unidad desktop-main-11).
- `packages/shared`: `resolveAuxiliaryTarget` (`auxiliary-target.ts`), `hordeRecipeSchema`, `describeHordeCharacter`, `recipeDefaultsFor`, `splitJoinedPrompt` e `isConversationalModel`.
- `docs/IMAGENES-GRATIS.md`: lo comprobado de AI Horde, con fecha.

# Luxy — registro de trabajo de IA

### Luxy Remote · Retirada duradera, permisos con Hello, rechazo con motivo y dirección local · 13/12/2026

Cuatro arreglos del acceso recordado tras la prueba física del 13/12.

- **Retirada duradera** (`remote-identity.ts`, `attended-receiver.ts`). Si fallaba la escritura al retirar un permiso, al reabrir Luxy volvía a valer. Ahora se retira primero en memoria y se crea una marca `.retired-<permiso>` antes de sustituir el archivo; al cargar manda la marca. Si no se puede escribir ninguno de los dos, Luxy lo dice y reintenta cada 5 s. El fallo al avisar al gateway explica que en este PC ya está retirado.
- **Permisos con Windows Hello** (`remote-identity.ts`). `elevatedControl` sólo se escribe y se firma cuando está presente. Un permiso con Hello conserva los campos y la firma de la versión anterior, en los dos sentidos.
- **Rechazo con motivo** (`attended-receiver.ts`, `session.ts`). Sin permiso guardado, el anfitrión contesta `session.deny` con `unattended_disabled`, sin enseñar ningún cuadro, y el visor dice qué hacer en lugar de agotar 100 s. Cambia a propósito lo que fijaban dos pruebas: antes se exigía silencio.
- **Dirección local** (`local-addresses.ts`, `index.ts`). Las ventanas de Remote deniegan permisos y Chromium cambiaba la dirección local por un nombre «.local», que el otro equipo resuelve por multidifusión y su cortafuegos puede descartar. Se desactiva esa ocultación en el proceso de Luxy: cada extremo ofrece su dirección y envía primero. No se toca ninguna regla (D-119). La dirección la recibe el aparato emparejado a través del gateway.

Siguiente paso: instalar la misma compilación en los dos equipos y conectar en la red de casa con los cortafuegos como están.

### Luxy Remote · Tolera el desfase de reloj entre equipos y aclara el consentimiento del control recordado

Reconectar u operar fallaba si el reloj del verificador iba algo por detrás del emisor: un reto o una orden recién emitidos se rechazaban por no haber llegado aún a su hora de emisión. Se añadió un ayudante único, `clockReached(now, mark)` con `CLOCK_SKEW_TOLERANCE_MS` de 10 s (`packages/remote-protocol/src/clock.ts`, con su prueba), que relaja **sólo** el límite inferior (`now >= issuedAt`) y **nunca** la caducidad, y sólo se usa donde se comparan los relojes de **dos equipos distintos**. Se aplicó en el acceso (`remote-access.ts`, `session.ts`) y en el alta, el corte y la revocación (`admin-enrollment.ts`, `admin-request.ts` y el buzón del gateway `remote-enrollment-mailbox.ts`); `admin-order.ts` quedó intacto con un comentario, porque sus dos llamadores pasan `now = issuedAt` y nunca compara dos relojes. Donde un mismo equipo pone las dos horas no se tocó nada: ahí el margen sólo debilitaría el control. Aparte, el diálogo nativo de consentimiento (`ConfirmControl.cs`) decía «durante esta sesión» también en el alta, cuando el permiso queda guardado y cada reconexión entra sin preguntar: ahora, con un segundo argumento `saved`, el alta dice que el permiso queda guardado hasta retirarlo desde la bandeja, y la asistencia puntual conserva «sólo esta sesión» (`local-control-confirmation.ts`, `attended-receiver.ts`). Pruebas nuevas o ampliadas: `clock.test.ts`, `remote-access.test.ts`, `admin-request.test.ts`, `admin-enrollment.test.ts`, `remote-enrollment-mailbox.test.ts`, `local-control-confirmation.test.ts`. Comandos: `npm run lint`, `npm run typecheck` (código y pruebas), `npm test` (7440 pasan, 0 fallan, 14 omitidas), `npm run build` (EXIT=0, con el `.exe` del diálogo recompilado). Sin ejecución física todavía; la revisión adversarial automática la bloquean los safeguards de ciberseguridad, como en el cambio anterior. Siguiente paso: prueba física decisiva; el merge a `main`, después.

### Luxy Remote · Recuerda el control elevado sin Hello para reconectar con un clic

El visor guarda un marcador de acceso sólo-clave (`store.ts`: `rememberDeviceKey`, `SavedAccess.factor` admite `null`) y reconecta sin abrir el panel de Hello (`main.ts`, `session.ts`: el reto `connect` con `factor: null` se responde solo con la firma del par, sin aserción). El anfitrión da de alta ese permiso cuando, con Luxy elevado, Daniel confirma el control y marca recordar (`attended-receiver.ts`: cierre `enrollDevice`; `remote-identity.ts`: `rememberAccess(..., elevatedControl)`). Se corrigió `confirmsRememberedAccess` (`attended-access.ts`), que exigía biometría y habría impedido toda reconexión de un clic (`policy.unattended` habría sido falso): ahora exige que `requireBiometrics` del gateway coincida con la fuerza del permiso local, en ambos sentidos. Mientras el menú de bandeja está abierto, la entrada remota se pausa (`file-consent.ts`: `pauseLocalInput`; `tray.ts`, con tope de seguridad; `index.ts` lo cablea). Pruebas nuevas o ampliadas: `access-flow.test.ts`, `identity.test.ts`, `attended-receiver-remembered.test.ts` (alta, reconexión y pausa sólo-clave), `attended-receiver.test.ts`, `attended-access.test.ts`, `tray.test.ts`. Comandos: `npm run lint`, `npm run typecheck`, `npm test` (7437 pasan, 0 fallan, 14 omitidas), `npm run build` (EXIT=0). La revisión adversarial automática (workflow) la bloquearon los safeguards de ciberseguridad en los cinco agentes; la revisión quedó en la implementación y las pruebas. Siguiente paso: prueba física decisiva con Daniel; el merge a `main` queda para después de ella.

### Luxy Remote · Separa la asistencia puntual del acceso recordado

El visor ofrece acciones distintas para la asistencia puntual, el alta y la reconexión recordada. Antes de reconectar comprueba el par, la identidad y el factor actuales en IndexedDB. El selector distingue los aparatos incluso si un nombre coincide con la etiqueta generada para otro.

### Luxy Remote · Aísla por aparato la retirada del acceso recordado

La retirada local corta la sesión del aparato afectado y se sincroniza con el gateway en segundo plano. La escucha y la entrada de otro aparato pueden continuar después del diálogo local. Las escrituras de acceso de cada aparato se procesan en orden.

### Luxy Remote · Abre el visor portátil en un equipo nuevo sin registrar Studio

El visor portátil puede usar el origen HTTPS configurado para la distribución. Si ya hay configuración local, respeta ese origen y muestra un error si no se puede leer.

### Luxy Remote · Habilita el control atendido en el escritorio interactivo

El anfitrión puede conceder control atendido en el escritorio interactivo con el nivel de integridad del proceso. El permiso requiere una confirmación local específica y termina con la sesión. La desconexión también libera las pulsaciones pendientes.

### Luxy Remote · Documenta los límites de entrada de Windows en el anfitrión

La documentación distingue la identidad del visor, el permiso de la sesión y la integridad del proceso que recibe la entrada.

### Luxy Remote · Aclara la solicitud de control y cierra los avisos de acceso caducados

El visor indica si solicitó teclado y ratón. El anfitrión distingue lo solicitado del máximo permitido y cierra el aviso al caducar la solicitud.

### Luxy Remote · Documenta el alta y la autenticación del acceso recordado

El alta reutiliza el emparejamiento existente y requiere que el anfitrión elija guardar los permisos. Cada reconexión comprueba la identidad del aparato, la autorización vigente y un reto nuevo del autenticador.

### Luxy Remote · Documenta los controles de sesión y las opciones de sonido

El visor permite entrar y salir de pantalla completa, ceder el foco al teclado local y escoger dónde se reproduce el audio. El anfitrión decide qué permisos concede en una solicitud atendida.

### 10/12/2026 · Perfiles y controles de vídeo

El visor incorpora ajustes por equipo y conserva el último perfil personalizado. Permite cambiar la frecuencia, el caudal, el límite de resolución, el tipo de contenido, la prioridad de degradación y la adaptación al ancho de banda. Añade selección de códec para la próxima conexión y muestra el formato decodificado.

### 2026-12-09 — Codex — F8-REMOTE-001.8.4 · contadores del codificador

`SenderStats` recoge el nombre de la implementación que informa Chromium, los fotogramas de entrada y codificados por intervalo y el tiempo medio de codificación. El contrato local de captura admite cada campo de forma opcional. En la aplicación aparecen en «Rendimiento de vídeo de Luxy Remote» y en el banco que utiliza ese renderer, en `sender-stats.video`. Para comparar códecs, cotejar las muestras del emisor con los mismos diez segundos de marcas del visor.

### 2026-12-04 — F8-REMOTE-001.8 · caudal adaptativo y diagnóstico de las pausas

El anfitrión adapta en caliente el techo automático de vídeo cuando los informes RTCP de la misma pista indican pérdida creciente y RTT elevado sostenidos. El emisor registra carga original, retransmisiones y espera de envío. El visor mide por separado recepción, decodificación, presentación y lectura de la marca, y muestra la hora UTC. Las pruebas del emisor, del visor y de los perfiles, ESLint, TypeScript y una negociación real de dos pares en Electron cubrieron el cambio. Queda validar el peor segundo en casa y el portátil.

### 2026-12-04 — Codex — F8-REMOTE-001.8 · pausas de vídeo con VP8

La nueva prueba física dio 6,4 imágenes distintas/s y un segundo sin imágenes nuevas. Cuando el visor sufría pausas, el anfitrión seguía capturando y codificando. El envío llegó a 16,5 Mbps, la latencia de ida y vuelta a 2,17 s y aumentó la pérdida acumulada mientras el estimador seguía subiendo. Se acota el perfil automático a 5 Mbps y se registra el techo real del emisor. En Electron se verificó que el parámetro sigue aplicado después de la respuesta SDP. Queda repetir el ensayo de diez segundos entre los dos equipos.

### 2026-12-04 — Codex — F8-REMOTE-001.8 · LA-094

El ensayo físico tras cambiar la preferencia a H.264 dio 8,0 imágenes distintas/s a 1080p. El anfitrión llegó a aproximadamente 0,4 Mbps y entre 0 y 9 FPS de salida en varias muestras, con cero paquetes perdidos y RTT de 30–46 ms. Después registró 64 FPS. Se recuperó la condición de selección anterior y se añadieron a los registros locales la cadencia de la fuente, el objetivo y la estimación de bitrate y la limitación de WebRTC. A petición de Daniel, ahora «Minimizar aviso» retira el cuadro entero y muestra el estado, restauración y corte en la bandeja.

### 2026-12-04 — Codex — F8-REMOTE-001.8 · primera medición de LA-094

El preparador del capturador fue corregido para importar el módulo de Windows PowerShell que calcula la huella SHA-256. El paquete se registró en el perfil habitual y Daniel confirmó vídeo sin franja amarilla. El patrón físico dio 24,4 imágenes distintas/s a 1080p. El aviso local adquirió un botón de plegado y conserva «Cortar». El renderer prefiere H.264 cuando Chromium lo estima fluido y el anfitrión guarda localmente muestras del códec, la cadencia y el transporte para la siguiente prueba. TEST-RESULTS.md recoge la comparación local entre VP8 y H.264.

### 2026-12-04 — Codex — F38-MARIPOSA-006

Inicio en `f888548`, árbol limpio. Revisados `flight.ts`, `wingbeat.ts`, los posaderos, el lector y la fixture con `review-animations`. El vídeo de F38-MARIPOSA-005 muestra dos cruces de las letras y el descenso repite el mismo ciclo de ala.

En la ventana grande el posadero original se proyectaba sobre el título desde el primer cuadro. `verify.mjs --flight` permitió mover el posadero al extremo del rótulo de la mesa y ajustar el primer arco. La primera toma intermedia aún rozaba la entrada en perspectiva a 1120 px. Los primeros ensayos de batido también superaron el límite de caída del test puro. Al repartir la sustentación durante el planeo pasaron las primeras 21 pruebas focales. El cierre que impulsa y la apertura que sostiene toman como referencia la observación de despegues de Henningsson y Johansson. La cadencia se adapta a la escala de Studio. [Estudio de referencia](https://pmc.ncbi.nlm.nih.gov/articles/PMC7879755/).

La toma intermedia dejaba libres los rótulos del chat en las cuatro ventanas, pero a los 2,3 s se veía un ala sobre «Explorar» y a los 5,2 s sobre la ayuda central. La ruta ahora lee la posición del texto del lector al planificar, limita la cima a la zona de contenido y distribuye el rodeo según la distancia recorrida. La fixture comprueba también la barra, los márgenes y la pregunta central. En el modelo puro se reprodujo además un salto inicial al coincidir la franja del mensaje con un extremo del vuelo. El rodeo conserva ambos posaderos y elige un lado que tenga espacio. Pendiente de cerrar las verificaciones y sustituir la grabación intermedia.

Cierre de F38-MARIPOSA-006. Se reservó el desplazamiento lateral de frenada para la aproximación porque antes podía sacar un ala por el borde de la ventana estrecha. Pasaron las 25 pruebas focales, `verify.mjs --flight`, el diagnóstico general y sus opciones `--approach`, `--routes` y `--private`. `npm.cmd run check` pasó con 7.202 pruebas aprobadas y 14 omitidas. Se comprobaron los tipos de la fixture y se repitieron lint y typecheck sobre la entrega. `--landing` grabó 8.111 ms de vuelo con 103 ms de separación máxima entre pinturas. La revisión de los fotogramas de la copia en `docs/demos/luxy-vuelo.mp4` confirmó el recorrido. Los resultados detallados están en TEST-RESULTS.md. Entrega en el repositorio, pendiente sólo de la valoración personal de Daniel.

### 2026-12-03 — Codex — F38-MARIPOSA-005

Inicio en `df889b2`, con el checkout limpio. Se revisaron la trayectoria, las alas, el registro de posaderos, los saludos y la prueba de Electron. El diagnóstico anterior entraba por el acceso de la barra. Se prepara una toma de referencia desde el botón principal de Inicio antes de tocar el movimiento.

La referencia de `verify.mjs --landing` midió 8.305 ms. Se ajustaron `flight.ts`, el relevo de posaderos y los saludos del renderer. El test de geometría pasó en ambos tamaños. En Electron la primera grabación se descartó por una pausa de captura de 212 ms. La segunda midió 8.280 ms y 23 px de avance lateral mientras abría las alas. Falta verificar las interrupciones y el recorrido completo.

El diagnóstico del título en Ajustes detectó que el desplazamiento de entrada de la cabecera reiniciaba el reloj del arco corto. Ahora incorpora ese desplazamiento a la curva y pasa por debajo del título. Se añadieron pruebas para la carga que termina durante el vuelo o tras volver a Inicio, el botón de saludo con el foco y el relevo junto al borde.

Se arrancó el main compilado con preload e interfaz reales en una ventana oculta, con configuración temporal sin token, red deshabilitada y bandeja del ensayo sustituida en memoria. Desde «Nueva conversación» el contenido ya estaba disponible en vuelo y el historial regresó a Inicio. En la primera suite completa el caso de borde detectó 0,00021 px de diferencia al componer la escala. Se fijó la tolerancia de esa aserción a 1/64 px y pasaron los 16 casos de `flight.test.ts`; queda repetir la suite completa.

Al probar Intro seguido de Espacio apareció una pérdida de foco intermitente. El anillo de foco redondeaba el propio posadero y sus esquinas dejaban de pasar la comprobación de visibilidad. El anillo se pinta en un pseudoelemento. El diagnóstico fuerza una medición mientras el botón tiene el foco y envía ambas teclas únicamente al renderer aislado.

Pasaron el diagnóstico general y sus opciones `--approach`, `--reduced`, `--routes` y `--private`. El muestreo de los seis gestos comprobó las transformaciones pintadas, y en el recorrido general el vuelo corto midió 543 y 525 ms. Se descartó otra toma concurrente con una pausa de captura. La grabación final de `--landing`, hecha por separado, midió 8.311 ms. FFmpeg creó `docs/demos/luxy-aterrizaje.mp4` y FFprobe confirmó sus 288 fotogramas a 30 fps. Sigue la comprobación completa del repositorio.

Cierre: `npm run check` terminó con código 0, 7.196 pruebas pasadas y 14 omitidas. El cambio comprende el vuelo, las perchas, el componente y su CSS, las pruebas geométricas, el diagnóstico de Windows, la guía y los documentos de continuidad. El siguiente paso para Daniel es abrir el checkout o comparar la nueva toma en `docs/demos/luxy-aterrizaje.mp4`.

### 2026-12-03 — Codex — F38-MARIPOSA-004

El checkout estaba limpio en `e4d6a5b`. Daniel señaló el traslado entre posaderos coincidentes. La geometría anterior comprimía una salida y una vuelta casi por el mismo camino en 850 ms y orientaba todo el cuerpo según la tangente. Se revisaron el cálculo de vuelo, las alas, el controlador y el diagnóstico. El siguiente paso es probar una curva local con ala y cuerpo independientes y grabar la pestaña Seguridad.

La prueba de regresión falló en el punto interior y junto a los dos bordes ensayados. El área recorrida era de 85 a 183 px² con una mascota de 36 px. Se implementaron curvas con tangentes compartidas, batido de sustentación al volver y orientación de tres cuartos. La primera toma en Ajustes registró 2.503 ms, tres cierres de ala y una inclinación máxima de 25°. Un muestreo adicional junto al borde inferior descubrió que el movimiento vertical del batido podía salirse unos píxeles. La amplitud ahora se adapta al espacio libre también por debajo. Se está verificando el resultado final.

La toma final limita el giro al espacio del contenido y deja aire sobre la descripción de Ajustes. Se grabó el clic en Seguridad con el renderer real y se extrajo un encuadre fijo. En el recorrido de las once secciones se reprodujo además un fallo al desplazar un diálogo largo de Modelos. El posadero se monta en su cabecera fija y el diagnóstico espera a que se pinte el desplazamiento. La primera suite concurrente con las grabaciones registró un fallo en `admin-request-menu.test.ts`; se repite por separado y en la suite completa.

Verificados en Electron el vuelo local, los cambios a mitad del giro y las dos ventanas en `verify.mjs --routes`. El diagnóstico general y `--private` también pasaron. El mando de regreso de la prueba de Modelos se localiza por su texto, ya que el botón para saludar a la mascota también está en esa cabecera. La toma completa quedó en `docs/demos/luxy-recorrido.mp4` y el detalle en `docs/demos/luxy-vuelta.mp4`. Los tiempos y conteos figuran en `TEST-RESULTS.md`.

Cerrado tras pasar `npm.cmd run check` en la repetición completa, con 7.192 pruebas aprobadas y 14 omitidas. Compilación local lista para abrir.

### 2026-12-03 — Codex — F38-MARIPOSA-003 completado

Checkout limpio en `30abffe`. Al cambiar entre secciones que usan la misma posición de la barra, `PerchLayout` cancelaba el vuelo por coincidencia de coordenadas. Las pestañas internas tampoco se comunicaban al controlador. Se contrastaron la navegación real, las cabeceras, los diálogos y las señales del agente. Siguiente paso: conectar sus posaderos y probar la navegación en Electron aislado.

Se conectaron el layout, las cabeceras, el explorador, Privado y las vistas del catálogo. El diagnóstico `verify.mjs --routes` pasó en 1281 × 821 y 392 × 601 con las once secciones, las pestañas de Ajustes, Laboratorio y Registros, el Atlas y las dos direcciones del historial. Comprueba la posición en varios fotogramas, el foco y el espacio de los controles. Un ensayo de streaming detectó que asignar el ID definitivo al primer hilo podía mover la mascota. Ahora el cambio de lector se toma de la navegación explícita.

Archivos principales: `App.tsx`, `butterfly/`, cabeceras de `pages/`, `StudioDialog.tsx`, `useVault.ts` y la fixture y el verificador de `diagnostics/butterfly/`. Pasaron `npm.cmd run check`, el diagnóstico general y sus opciones `--routes`, `--private` y `--reduced`. Con `--tour` se grabaron Proyectos, Ajustes y Registros en una ventana aislada. El resultado y las medidas están en `TEST-RESULTS.md`. El siguiente paso para Daniel es probar la compilación nueva al reabrir Studio.

### 2026-12-03 — Codex — F38-MARIPOSA-002 cerrado

Se verificaron dos vuelos de distinto tamaño en el renderer real y se midieron cuatro recuperaciones en la ventana pequeña y ocho en la grande. Se distribuye por el recorrido cualquier desplazamiento leve del destino mientras carga el layout. Un ensayo específico comprueba que esos pequeños movimientos sucesivos llegan al último cuadro de forma continua.

Pasaron `npm.cmd run check` (7.187 pruebas aprobadas y 14 omitidas, 268,06 s de Vitest), los tipos de la fixture y el diagnóstico de Electron. El vídeo de la caída original y los ensayos intermedios sirvieron de comparación. La versión final está en `docs/demos/luxy-mariposa.mp4` y su recorte en `docs/demos/luxy-descenso.mp4`. Los cambios quedan en la compilación de desarrollo.

### 2026-12-03 — Codex — F38-MARIPOSA-002 descenso sustentado en Electron

El reloj de `flight.ts` reserva tiempo para perder altura y acompasa el descenso al recorrido lateral. `wingbeat.ts` integra la sustentación de la apertura. El cuerpo mantiene una vista de tres cuartos y las alas conservan envergadura hasta la aproximación. Se actualizaron ambas pruebas y la fixture para medir en pantalla la posición del tórax y la distancia entre las puntas. El recorte de detalle anterior queda sustituido por `docs/demos/luxy-descenso.mp4`, extraído de la toma completa con cámara fija.

Resultado en Electron y FFmpeg: seis batidos con recuperación detectados entre el 27 % y el 88 % de la bajada. El vuelo completo duró 8.306 ms. Pasaron 13 pruebas focales. Se descartó un ensayo intermedio en el que aún se perdían 64 px mientras se barrían apenas 2 en horizontal. Al vincular las curvas ese tramo deja de ser un descenso en vertical. Siguiente paso: cerrar la matriz y registrar la verificación final de ambas ventanas.

### 2026-12-03 — Codex — F38-MARIPOSA-002 revisión del descenso

La demo de las cuatro alas supera las pruebas anteriores, pero entre 2,23 y 2,43 s se pierden 84 px de altura con sólo 5 px de desplazamiento lateral. Después del punto alto apenas se recupera altura, incluso al abrir las alas. Daniel ha identificado ese tramo en la grabación. Siguiente paso: hacer que cada apertura sostenga el cuerpo, medir su velocidad vertical en la pendiente y conservar el tamaño legible de las alas mientras frena.

### 2026-12-03 — Codex — F38-MARIPOSA-002 vuelo articulado

`ButterflyArt.tsx` agrupa los cuatro lóbulos conservando los trazados, sus brillos y las raíces originales. `wingbeat.ts` y su prueba describen la proyección de las bisagras, el retraso posterior y los impulsos. `flight.ts`, su prueba, los estilos y el controlador de posaderos orientan el cuerpo y conservan la fase durante la redirección. El diagnóstico mide las matrices pintadas del SVG. Se sustituyó la demo de cadencia y se generó un recorte fijo de la misma toma.

La primera prueba geométrica reconocía sólo el crucero uniforme anterior. Los criterios actualizados miden también el impulso y el planeo a la velocidad solicitada. La prueba de redirección detectó un redondeo en el instante exacto de llegada y se corrigió comparando con la fecha final. Las 12 pruebas focales pasaron. El diagnóstico descartó una captura con un intervalo excesivo y se repitió sin otra prueba en paralelo. Siguiente paso: cerrar la matriz y el ensayo de navegación en dos tamaños.

### 2026-12-03 — Codex — F38-MARIPOSA-002 revisión del batido

Daniel vio la demo de 3,6 s y pidió que el cuerpo volara con las alas. La corrección de velocidad ya pasó `npm run check`. En el tramo central las alas de cada lado seguían siendo rígidas, con un ciclo simétrico que apenas alteraba la velocidad. Siguiente paso: dar inercia al cuerpo, separar los lóbulos y comprobar el efecto en imágenes del renderer.

### 2026-12-03 — Codex — F38-MARIPOSA-002 implementado

La demo anterior contenía un avance de unos 196 px en un fotograma al bajar al compositor. En `flight.ts` el reloj ahora recorre la longitud del arco, la salida y la frenada son graduales y el último batido se abre antes del contacto. `perch-layout.ts` conserva la geometría pintada al separar la figura del origen y el impulso al cambiar de destino. `Butterfly.tsx` y `butterfly.css` conservan la fase de las alas durante el vuelo. `flight.test.ts` comprueba la velocidad, el batido, la redirección y las distancias cortas.

Las fixtures de `diagnostics/butterfly` usan el reloj del renderer y los fotogramas de la ventana aislada. El vuelo de la nueva grabación duró 3.601 ms. FFprobe leyó 299 fotogramas H.264 a 30 fps en el MP4 de 9,97 s. Se actualizó el vídeo enlazado desde `docs/DESKTOP.md`. Siguiente paso: cerrar comprobaciones completas y el diagnóstico en las dos ventanas.

### 2026-12-03 — Codex — F38-MARIPOSA-002 en curso

Daniel señala la velocidad y el salto en la demo de F38-MARIPOSA-001. En `flight.ts` el tiempo tenía un techo de 480 ms, con independencia de la longitud del arco. La grabación anterior adelantaba el reloj de dibujo en pasos fijos. Checkout limpio al comenzar desde `5d9b02a`. Siguiente paso: medir el vuelo nuevo de principio a fin en el renderer de Studio y renovar la demo.

### 2026-12-03 — Codex — F38-MARIPOSA-001 cerrado

En Electron, el indicador seguía unos píxeles por detrás durante un desplazamiento de la página. Ahora un único portal mantiene físicamente la figura dentro del posadero cuando aterriza y la lleva al cuerpo del documento mientras vuela. El vuelo sigue la posición pintada al redirigirse. El primer resultado de configuración identifica la sesión y respeta una navegación ya iniciada. El compositor se registra cuando termina su lectura inicial. La configuración estrecha conserva el posadero en la cabecera.

Archivos de implementación, bajo `apps/desktop/src/renderer/`:

- `butterfly/Butterfly.tsx`, `ButterflyArt.tsx`, `ButterflyPerch.tsx`, `activity.ts`, `flight.ts`, `perch-layout.ts`, `use-butterfly-jobs.ts` y `butterfly.css`.
- `App.tsx`, `styles.css`, `ui/DesktopNavigation.tsx`, `useAgent.ts`, `useVault.ts`, `useStudio.ts` y `useConversations.ts`.
- `pages/Conversations.tsx`, `DailyDesk.tsx`, `Laboratory.tsx`, `Overview.tsx`, `Setup.tsx`, `Studio.tsx`, `Vault.tsx`, `Workbench.tsx` y `worksite/Worksite.tsx`.

Pruebas y documentación: `butterfly/activity.test.ts`, `butterfly/flight.test.ts`, `apps/desktop/src/main/renderer-effect-deps.test.ts`, `apps/desktop/diagnostics/isolated-renderer.mjs`, `diagnostics/butterfly/fixture.tsx` y `verify.mjs`, `docs/DESKTOP.md`, `CURRENT-TASK.md`, `MASTER-PLAN.md`, `PROJECT-STATE.md`, `TEST-RESULTS.md`, `LOCAL-ACTIONS.md` y este registro. La grabación de Inicio a Conversaciones con un turno completado y otro fallido está en `docs/demos/luxy-mariposa.mp4`.

`npm.cmd run check` pasó con 7.180 pruebas aprobadas y 14 omitidas. El primer intento había revelado que la guarda estática de estabilidad de `useVault` sólo reconocía su firma sin parámetros. La guarda ahora comprueba también la firma con argumento y conserva su prueba negativa. El diagnóstico de Electron y la grabación utilizaron datos ficticios. El ejecutable instalado, sus iconos y la bandeja quedan fuera de esta entrega. Siguiente paso local opcional: abrir la compilación desde la raíz como explica `LOCAL-ACTIONS.md`.

### 2026-12-03 — Codex — F38-MARIPOSA-001 integrado

La integración se aplicó tras el relevo de Claude en `afb88b9`. App mantiene la figura por encima de la navegación. Inicio, los dos compositores, la configuración inicial, la cabecera y los avisos de revisión reservan espacio. Se usan el bus del agente, los resultados de turnos privados y las lecturas de trabajos de Studio. Pasaron las siete pruebas focales de actividad y geometría. El primer arranque del ensayo Electron rechazó el nombre ficticio de la máquina por contener mayúsculas y espacios. Corregida la fixture a un nombre admitido. Siguiente paso: verificar la composición en las dos ventanas y la matriz completa.

### 2026-12-03 12:25 — Claude — PROV-ERRORES-001

- Estado anterior: Daniel subió el «Máximo de tokens» de la conexión AI Horde
  de 1024 a 8192 y luego a 4096. Las tres llamadas con esos topes dieron 403
  (`luxy.log`, de 11:13 a 11:16, hora local) y Luxy lo anunció como «rechazó
  la clave de API», así que creyó haberla borrado. La clave seguía guardada.
- Causa demostrada (código leído): `describeHttpError` (`http-provider.ts`)
  trataba el 401 y el 403 como clave rechazada y tiraba el cuerpo de la
  respuesta, que es lo único que da el motivo. Mandaba además a «Ajustes ->
  Conexiones» y a un botón «Probar» que no existen. `media-runner.ts` copiaba
  ese texto; `horde.ts` y `xavira.ts` mandaban a Conexiones a revisar unas
  claves que se guardan en Privado, y el aviso de falta de clave de Xavira
  apuntaba a «Generar imagen o vídeo».
- Archivos modificados: `http-failure.ts` y su prueba (nuevos), `index.ts` y
  `vault-image-provider.ts` en `shared`; `http-provider.ts`,
  `media-adapters.ts`, `media-runner.ts`, `horde.ts` y `xavira.ts` en el
  agente; `catalog-refresh.ts`, `handlers.ts` y `Vault.tsx` en Studio; y las
  pruebas de todos ellos.
- Resultado real: `explainProviderHttpFailure` da para cada código, en el texto
  y en los medios, qué significa, lo que dijo el proveedor —o que no dio
  motivo— y qué hacer en Luxy. Solo el 401 culpa a la clave. El 429 enseña los
  límites que devolvió el proveedor y, si Luxy reintentó, cuántas veces lo
  intentó. `providerMessageFromBody` saca el motivo de un cuerpo JSON, HTML o
  de texto, cortado en palabra y con su código; lo usan también el catálogo y
  las imágenes. Las pistas de las claves de imagen nombran su panel de Privado
  con el texto de su título (`VAULT_IMAGE_KEY_SECTION`).
- Pruebas: `npm run check` con código 0: lint, tipos, 7173 pruebas aprobadas y
  14 omitidas (398 archivos y uno omitido) y build. Ninguna llama a una API
  real. La primera pasada falló solo en `xavira.test.ts` («imageKeyPlace is not
  a function»): arrancó antes de que `shared` tuviera esa función compilada, y
  la repetición sobre el código final pasó entera.
- Riesgos o límites: sigue sin saberse por qué el Horde da 403 por encima de
  1024 tokens, porque el cuerpo se tiraba y no quedó en ningún registro; el
  próximo aviso lo dirá. El cambio vive en el agente y en Studio: hace falta
  reconstruir y reiniciar Luxy. **No comprobado a ojo en la aplicación real.**
- Coordinación: Codex empezó `F38-MARIPOSA-001` en este mismo checkout y paró
  sus escrituras para que esto cerrase. El commit solo lleva PROV-ERRORES-001:
  `apps/desktop/src/renderer/butterfly/` y las notas de Codex en
  `CURRENT-TASK.md` y en este registro quedan en el árbol, sin commit.
- Estado nuevo: implementado y verificado automáticamente, sin comprobar a ojo.
  Daniel volvió a poner el tope del Horde en 1024 a las 11:38 y las cinco
  llamadas siguientes dieron 200.
- Siguiente paso exacto: Daniel reconstruye y reinicia Luxy; Codex retoma
  `F38-MARIPOSA-001`.

### 2026-12-03 — Codex — F38-MARIPOSA-001 iniciado

Revisados el relevo, `git status`, las once secciones de `desktop-navigation.ts`, el montaje de App y las fuentes de actividad del agente, Studio y Privado. El checkout parte de `4c302e9` con cambios previos de PROV-ERRORES-001. La referencia de 276 fotogramas muestra un aleteo de trabajo cada 367 ms. El SVG del ZIP contiene ocho trazados, incluidos los dos reflejos. Siguiente paso: reservar los posaderos y unir una sola figura a los cambios de vista y ejecución. El ensayo usará una ventana aislada y datos ficticios.

### 2026-12-01 — Codex — F38-COMPARAR-002 cerrado

`npm run check` pasó en `main`: lint, tipos, 7.140 pruebas aprobadas, 14 omitidas y build de todos los paquetes. Además pasaron el diagnóstico del atlas y las 36 pruebas del controlador de Studio. Se comprobó directamente con TypeScript la fixture de Electron, que vive fuera del tsconfig del renderer: se corrigieron dos comparaciones de longitud que el compilador estrechaba después de esperar al IPC y se repitieron lint y el diagnóstico. Verificado en la compilación local con servicios simulados. Sin acciones pendientes en el código de este bloque.

### 2026-12-01 — Codex — F38-COMPARAR-002 · correcciones verificadas en Electron

La fixture ampliada se detuvo inicialmente al reabrir la pareja durante el primer envío: faltaba el miembro aceptado aun después de Actualizar. El índice local ahora guarda la pareja confirmada antes del envío y sólo enseña los trabajos que realmente aparecen en el historial. Tras un problema de transporte se relee el historial sin repetir el POST. El Laboratorio libre también identifica las parejas locales del mismo origen. Una comparación antigua sin recibo con proveedor de familia sigue disponible en Laboratorio: una configuración posterior podría haber asignado ese proveedor a otra conexión.

Laboratory conserva el equipo y proyecto elegidos durante fallos de lectura y bloquea el envío hasta recuperarse. La ficha muestra la ausencia del equipo local aunque haya otros equipos disponibles. Los dos selectores tienen etiqueta asociada y una cancelación ya superada por el sondeo explica qué trabajo salió de la lista. El índice conserva sus entradas en memoria si falla la escritura local.

Archivos: Laboratory, Field en primitives, catalog-evaluation-pair, evaluation-origin-index, evaluation-comparison y sus pruebas; diagnóstico catalog-pair de Desktop. El diagnóstico de Electron pasó por los dos accesos, con pérdida de acuse de A o B, cancelación real y cancelación al terminar el trabajo simulado. Pasaron 16 pruebas focales en cinco archivos. Siguiente paso: matriz completa, relevo y commit local.

### 2026-12-01 — Codex — F38-COMPARAR-002 iniciado

El seguimiento parte del commit local `14a9332` y de un árbol limpio en `main`. Se repitió el diagnóstico Electron de `catalog-pair` con éxito. La revisión de Laboratory y del índice de origen detectó dos intervalos que la prueba anterior no ejercía: reabrir el panel antes de recibir la respuesta del primer envío y perder las opciones de máquinas durante una actualización. Siguiente paso: reproducirlos y comprobar también el acceso libre del Laboratorio con los mismos servicios simulados.

### 2026-12-01 — Codex — F38-COMPARAR-001 cerrado

Completado el encargo de Cline en el renderer de Modelos y Laboratorio. `useDetectedCatalog` conserva el error por origen para poder ejecutar un ensayo aunque otro catálogo esté dañado. El diagnóstico de Electron verificó este caso con el lector real de catálogos y servicios simulados. Pasaron también ESLint y la compilación TypeScript del último ajuste. `npm run check` terminó con código 0, 7.138 pruebas aprobadas, 14 omitidas y build completo. Entrega en el repositorio. La instalación habitual se actualiza por separado.

### 2026-12-01 — Codex — F38-COMPARAR-001 · procedencia y reapertura

El gateway guarda el proveedor que ejecutó y un origen de catálogo puede compartirlo con otro. Se incorporó `evaluation-origin-index.ts` con su prueba para recordar en este equipo el origen y la pareja de los últimos cien grupos lanzados desde las fichas, incluidos los parciales. Los anteriores se atribuyen sólo cuando el proveedor identifica su origen. El historial puede consultarse aunque falle la lectura de equipos si consta la identidad de la máquina. El manual de escritorio recoge el recorrido.

La primera ejecución de `npm run check` pasó lint y tipos y se solapó con la edición del índice: falló una aserción de recuperación del par parcial que pasó después con el árbol estable. Los dos archivos de pruebas del índice y el filtro pasaron sus cinco casos. Al ampliar el diagnóstico Electron, su botón «Actualizar» pulsó el que había detrás del diálogo; se corrigió el ámbito del selector en la fixture. Pasaron el recorrido ampliado (incluye cierre durante el primer envío y lectura sin equipo disponible) y el diagnóstico de regresión del atlas. Siguiente paso: matriz completa sobre los archivos definitivos.

### 2026-12-01 — Codex — F38-COMPARAR-001 integrado en Modelos

ModelComparison abre CatalogPairTests junto a las fichas. Laboratory comparte el diseño del ensayo, fija la pareja y su origen y utiliza EvaluationPairReader para los resultados. El consentimiento identifica el destino revisado y el segundo envío comprueba que sigue vigente. StudioDialog conserva el panel de la pareja cuando se cancela la confirmación anidada. Se añadieron pruebas de filtrado y el diagnóstico `diagnostics/catalog-pair` de Desktop. El historial de la ficha usa los últimos 100 trabajos y remite al Laboratorio los pares antiguos de origen incierto.

Verificación focal con Vitest: 18 pruebas aprobadas en cinco archivos. Electron aislado recorrió desde Modelos la selección, lectura, cancelación, cambio de proyecto, creación de A y B, lectura de sus respuestas, reapertura y aceptación parcial. Siguiente paso: matriz completa, relevo y commit local.

### 2026-12-01 — Codex — F38-COMPARAR-001 retomado

La conversación de Cline confirma el encargo de ofrecer los ensayos desde la tabla de Modelos. El corte dejó cambios en CatalogDirectory, ModelComparison y su prueba, CatalogPairTests, catalog-evaluation-pair, Laboratory, EvaluationPairReader y laboratory.css. Al contrastar `git status --short --branch` y `git diff` con el relevo, el botón ya estaba escrito, pero el formulario conservaba selectores libres y el lector aún recibía todos los pares. Siguiente paso: conectar confirmación y resultados, comprobar el recorrido en Electron con trabajos ficticios y ejecutar las cuatro verificaciones.

### 2026-11-30 — Cline — F38-COMPARAR-001 iniciado

`git status` mostró `main` sin cambios locales. En Modelos, elegir el segundo modelo sólo monta `ModelComparison`; las pruebas ejecutables y el lector de resultados viven en Laboratorio. Daniel pide ofrecerlos desde esa misma comparación. Siguiente paso: reutilizar el flujo existente con la pareja y el origen fijados, sin crear trabajos al abrir.

### 2026-12-01 13:35 — Claude — UI-LATIDO-001

- Estado anterior: Daniel abrió Luxy y el panel «Equipo y conexiones» mostraba
  «Último latido: nunca» con el agente en marcha. Dijo que creía no haber visto
  nunca cambiar ese texto, y tenía razón.
- Causa demostrada: el host publica `status.updated` sólo en tres sitios
  (`runtime/host.ts` 90, 123 y 220): al cambiar el estado de marcha, al cambiar
  la configuración y al redetectar los CLI. En el instante en que pasa a «en
  marcha» el agente acaba de arrancar y su `lastHeartbeatAt` todavía es `null`,
  así que el campo se congelaba ahí. El evento `heartbeat.updated` **sí** llega
  al renderer (`useAgent.ts` escucha todos), pero no lo miraba nadie: los únicos
  usos en el repositorio eran el emisor y dos pruebas. `HeartbeatTrace`
  (`StatusRail.tsx`) lleva desde que existe dibujando un pulso que no llegaba.
- Archivos modificados: `useAgent.ts`; `agent-status.ts` y
  `agent-status.test.ts` nuevos.
- Resultado real: `applyHeartbeat` como función pura, y `useAgent` la aplica al
  recibir el evento. Devuelve el **mismo** objeto si no hay nada que anotar
  —sin agente, o con la misma marca— para no repintar de balde.
- Pruebas: cinco nuevas. No había **ninguna** de `useAgent` ni de los eventos
  del agente en el renderer, de ahí la función aparte. `npm run check` en verde:
  395 archivos y 7133 pruebas aprobadas, 14 omitidas.
- Riesgos o límites: es anterior a `D-121`, no una regresión suya. Vive en el
  renderer, así que necesita reconstruir y reiniciar. **No comprobado en la
  aplicación real.** El panel pasa a repintar en cada contacto con el gateway,
  que es lo que `HeartbeatTrace` espera.
- Estado nuevo: implementado y verificado automáticamente, sin comprobar a ojo.
- Siguiente paso exacto: Daniel reinicia Luxy y mira si el latido avanza.

### 2026-12-01 12:40 — Claude — OPS-SONDEO-002

- Estado anterior: `OPS-SONDEO-001` commiteado en `fbb3fd6`. Su revisión
  adversarial había dejado señalado un fallo anterior y mayor, sin arreglar.
- Objetivo: cerrarlo, porque mientras siguiera abierto el ahorro de `D-121` era
  el suelo del consumo y no el consumo.
- Causa demostrada: `waiting_for_approval` no está en `TERMINAL_JOB_STATUSES`
  (`constants.ts`), así que `isConversationRunning` lo cuenta como activo y
  `conversationPollDelayMs` devolvía el ritmo rápido. La tabla `approvals` no
  tiene caducidad y `luxy_expire_leases` sólo mira leases, así que una
  aprobación sin consumir deja el trabajo ahí indefinidamente, con los **dos**
  temporizadores del renderer (`useStudio` y `useConversations`) a 1,5 s.
- Archivos leídos: `conversation.ts`, `useStudio.ts`, `useConversations.ts`,
  `ipc/handlers.ts`, `gateway/src/index.ts`, `constants.ts`.
- Archivos modificados: `conversation.ts`, `conversation.test.ts`,
  `useStudio.ts`, `useConversations.ts`, `PROJECT-STATE.md`, `LOCAL-ACTIONS.md`,
  `CURRENT-TASK.md` y este registro.
- Resultado real: `conversationPollDelayMs` acepta `awaitingPerson`; dos
  funciones puras nuevas, `isAwaitingPerson` y `activeJobsAwaitPerson`; y cada
  hook lleva su `awaitingPersonRef`, recalculado en la recarga y puesto a falso
  al enviar. `isConversationRunning` **no** se toca: en la interfaz el trabajo
  sigue en curso, que es lo correcto.
- Pruebas: cuatro nuevas en `conversation.test.ts`, incluida la que fija que
  esperar a una persona no es haber terminado y la que comprueba que con un
  trabajo de verdad en marcha manda el ritmo rápido. Suite de escritorio
  completa en verde (248 archivos, 3552 pruebas) y `npm run check` en verde.
- Decisiones: ninguna nueva; cae bajo `D-121`. Se corrigió además una
  afirmación de `PROJECT-STATE.md` que situaba este sondeo «a Supabase»: va por
  IPC al proceso principal y de ahí a `/api/studio/jobs` del Worker, así que son
  peticiones de Cloudflare. Esa frase es la que indujo el error de creer que el
  sondeo de Studio no contaba para el límite.
- Riesgos o límites: vive en el renderer, así que **no surte efecto hasta
  reconstruir y reiniciar Luxy**. No medido. Si una aprobación se aprueba desde
  Telegram, la pantalla puede tardar hasta el ritmo de reposo en enterarse, que
  es el mismo retardo que ya tenía cualquier cambio con la ventana en reposo.
- Estado nuevo: implementado y verificado automáticamente, sin instalar.
- Siguiente paso exacto: Daniel ejecuta `LA-095`, que ahora cubre los dos cambios.

### 2026-11-30 — Cline — F38-ATLAS-001 completado

El atlas reutiliza el catálogo guardado y los resultados de rapidez validados, sin inferir campos desde el nombre del modelo ni mezclar orígenes ambiguos. Guarda la selección en el directorio y permite llegar a un punto completo de otra página. Código y pruebas en el renderer de escritorio, ensayo en `diagnostics/model-atlas`, guía en `docs/DESKTOP.md`. Pasaron lint, tipos, pruebas y build; detalle en TEST-RESULTS.md. Se prepara sólo el cambio del atlas para commit. No se actualiza la instalación, no se hace push ni se despliegan servicios.

### 2026-11-30 — Cline — F38-ATLAS-001, implementación y ensayo

El atlas abre bajo demanda en el directorio de Modelos, usa la misma muestra de historial y la misma proyección que la maqueta. Numera tres ejes con sus unidades; las declaraciones sin fecha y las pruebas no atribuibles no reciben coordenada. Pasaron 36 pruebas focales, tipos y un ensayo de Electron en ventana oculta con dos orígenes ficticios, paginación y composición estrecha; también pasó el ensayo anterior de fuentes tras compartir el lanzador. Siguiente paso: validación global y commit limitado al atlas.

### 2026-11-30 — Cline — F38-ATLAS-001 iniciado

Se contrastaron D-093, el directorio de Modelos, el historial validado del Laboratorio y la proyección de la maqueta. La carpeta contiene cambios independientes de sondeo. Daniel dio paso al atlas mientras sus revisores leen. Alcance: renderer, pruebas ficticias y guía; conservar el trabajo ajeno.

### 2026-12-01 12:10 — Claude — OPS-SONDEO-001, revisión adversarial y correcciones

Continúa la entrada de las 10:30 de este mismo día; no la reescribe.

- Estado anterior: el cambio implementado y con `npm run check` en verde, sin
  commitear. Daniel pidió además parchear las unidades de revisión de Codex.
- Objetivo: no dar por bueno un cambio de este tamaño solo porque las pruebas
  pasen, y dejar la documentación sin una sola frase falsa.
- Comandos ejecutados: dos orquestaciones. Una de cinco agentes, uno por unidad
  de revisión. Otra de revisión del diff: seis dimensiones de búsqueda y tres
  escépticos por hallazgo, con instrucción de refutar en la duda; 93 agentes,
  29 hallazgos, 15 confirmados y 14 refutados.
- Resultado real, lo que la revisión encontró y se ha corregido:
  1. **Regresión propia, grave.** El claim hacía `await this.drainApprovals(...)`
     mientras el control usaba `void` con el comentario de que un git lento no
     debe retrasarlo. Como en reposo el claim es el **único** canal, una
     aprobación de push —cinco minutos de techo— dejaba a la máquina sin nadie
     que escribiera `last_seen_at`: se marcaba desconectada estando sana, y el
     lease de un trabajo que viniera en esa misma respuesta podía caducar antes
     de empezar. Antes del cambio no ocurría, porque las aprobaciones tenían su
     propio bucle. Ahora va con `void`, como el control.
  2. `gatewayKnowsPresence` se quedaba pegado en `true`: una vuelta atrás del
     gateway dejaba a la máquina sin ningún canal de presencia. La marca se
     rehace ahora en cada vuelta.
  3. `capabilitiesDirty` se limpiaba tras el `await` con un valor capturado
     antes, así que una redetección en vuelo se perdía. Se compara la identidad
     del objeto que de verdad viajó.
  4. Un 401 en el canal del trabajo en curso congelaba `gatewayConnected` en
     `true` durante todo el trabajo. Ahora también baja la conexión.
  5. `pendingApprovalsFor` iba **después** del reclamo y **sin** `catch` en los
     dos manejadores: un fallo suyo devolvía 500 con el trabajo ya reclamado y
     su lease corriendo, o tumbaba la respuesta que lleva la cancelación. Van
     con `catch` y el campo se **omite**, que es «no lo he dicho» y no «no hay
     ninguna».
  6. `claimBounds` deja que el suelo supere el techo de presencia, legal según
     el esquema: con `pollIntervalMs` alto la máquina se caía entre dos claims.
     El latido de respaldo ya no se calla en ese caso (`claimCoversPresence`).
  7. Menores: dos comentarios de documentación seguidos en `isOnline`;
     `listPendingApprovals()` sin nota de por qué sigue; y un comentario del
     repositorio con una cifra de subpeticiones imposible.
- Decisiones: de los 14 refutados, dos traían una observación cierta que el
  propio escéptico reconocía al refutar el titular, y se han atendido:
  identificadores nuevos en castellano en `poll-rhythm.ts`, `agent.ts` y
  `api.ts`, renombrados a inglés; y un comentario de `gateway-client.ts` que
  afirmaba una invariante que nadie comprueba, reescrito para decirlo.
- Pruebas: pruebas nuevas de regresión, una por fallo corregido, más las
  anteriores. `npm run check` en verde.
- Riesgos o límites: los mismos de la entrada de las 10:30. Sigue **sin
  desplegar, sin instalar y sin medir** en el panel de Cloudflare (`LA-095`).
- Estado nuevo: implementado y verificado automáticamente, revisado y corregido.
- Siguiente paso exacto: Daniel ejecuta `LA-095`.

### 2026-12-01 10:30 — Claude — OPS-SONDEO-001

- Estado anterior: tres bucles del agente pedían al gateway sin parar y el cron
  corría cada minuto. Ninguna prueba cubría `heartbeatLoop`, `pollLoop`,
  `approvalLoop` ni `watchForCancellation`.
- Objetivo: bajar el consumo del plan gratuito de Cloudflare sin perder ninguna
  funcionalidad y sin tocar la reclamación.
- Causa demostrada: siete avisos de Cloudflare del 26/11 al 01/12/2026, del 75 %
  al 84 %. Medido sobre el código y sobre el `config.json` real de esta máquina:
  `claimJob` cada 2 s (43.200/día), `listPendingApprovals` cada 5 s (17.280/día),
  latido cada 10 s (8.640/día, con `requestWithRetry` de 3 intentos) y cron de un
  minuto (1.440/día). Total 70.560/día, el 71 % del límite, en reposo.
- Archivos leídos: `agent.ts` y `gateway-client.ts` completos; `handlers/api.ts`,
  `repository.ts`, `schemas.ts`, `types.ts`, `backoff.ts`, `constants.ts`,
  `ratelimit.ts`, `index.ts` del gateway, `0002`/`0005` de migraciones,
  `deploy-gateway.bat`, `AI-WORK-PROTOCOL.md`, ADR 0001 y los `CLAUDE.md` de
  raíz, `shared`, `gateway` y `agent`.
- Archivos modificados: `poll-rhythm.ts` y `poll-rhythm.test.ts` (nuevos),
  `index.ts`, `schemas.ts` y `types.ts` de `shared`; `handlers/api.ts`,
  `repository.ts`, `ratelimit.ts`, `claim.test.ts`, `lease.test.ts` y
  `repository.test.ts` del gateway; `agent.ts`, `gateway-client.ts` y
  `agent.test.ts` del agente; `wrangler.toml.example`; `CLAUDE.md`, `AGENTS.md`,
  `README.md`, `docs/ARCHITECTURE.md`, `docs/CLOUDFLARE.md`,
  `docs/ARRANQUE-ORDENADOR-NUEVO.md`, `docs/decisions/0001-luxy-architecture.md`
  y los seis documentos de continuidad.
- Comandos ejecutados: `tsc -b` por paquete, `vitest run` por archivo y por
  paquete, `prettier --write apps/agent/src/agent.ts`, `npm run check` dos veces.
- Resultado real: la presencia la escriben `handleClaim` y `handleJobControl`;
  las aprobaciones viajan en sus respuestas, por máquina y no por trabajo; el
  ritmo del sondeo es adaptativo con el techo derivado de `offlineAfterSeconds`;
  el latido queda como respaldo y sólo late mientras el claim no traiga ese
  campo. Reposo esperado ~6.500/día, un 91 % menos, sin migrar ningún
  `config.json` porque `pollIntervalMs` pasa a ser el suelo del ritmo.
- Pruebas: **la primera pasada de `npm run check` falló** con cinco errores
  `TS2493`/`TS2352` en `claim.test.ts`, que `vitest` no ve porque transpila sin
  comprobar tipos y que cazó `tsconfig.tests.json`; se corrigieron tipando los
  parámetros del doble de `recordHeartbeat`. Segunda pasada en verde: lint,
  tipos, 393 archivos y **7110 pruebas aprobadas**, 14 omitidas, 203,47 s, y
  build completo. Son 46 pruebas más que las 7064 de `OPS-PUSH-001`: 14 del
  ritmo, 11 del claim, 6 del control, 4 del repositorio y 11 del agente.
- Decisiones: `D-121`. Tres correcciones al plan del panel de diseño: latir cada
  60 s en modo compatibilidad habría hecho parpadear la máquina contra la ventana
  de 45 s, así que ese camino queda con su ritmo de siempre; `recordHeartbeat`
  guarda con `if (patch.capabilities)`, así que un `undefined` no borra nada y no
  hace falta construir el parche a mano; y `deploy-gateway.bat` despliega desde
  `wrangler.toml.example`, así que no hay que editar el `wrangler.toml` local.
- Riesgos o límites: **no se desplegó el gateway, no se reinstaló Luxy y no se
  midió el consumo real** (`LA-095`). La latencia de arranque en reposo pasa de
  ≤2 s a ≤15 s. Las cinco unidades de `docs/revision-codex/unidades/` quedan con
  su foto invalidada y **sin parchear**, por `docs/REVISION-CODEX.md` §5. Y sigue
  abierto un fallo anterior: una aprobación sin consumir deja el trabajo en
  `waiting_for_approval` y ese estado dispara el sondeo rápido de Studio.
- Estado nuevo: implementado y verificado automáticamente; sin confirmar en
  Windows ni en el panel de Cloudflare.
- Siguiente paso exacto: Daniel ejecuta `LA-095`.

### 2026-11-30 — Cline — OPS-PUSH-001 validado; publicación pendiente

La compilación pasó y la suite terminó con 7064 pruebas aprobadas y 14 omitidas. Los cuatro controles están documentados en TEST-RESULTS.md. La regla queda lista para el commit local. No se ejecutó `git push` ni se cambió el permiso de la máquina; LOCAL-ACTIONS.md recoge cómo completar la publicación sin debilitar los controles de los trabajos automáticos.

### 2026-11-30 — Cline — OPS-PUSH-001, ámbitos separados

Se alinearon las instrucciones de desarrollo, D-005, las guías de seguridad y la configuración versionada de Claude. El perfil de desarrollo no veta ni preautoriza el push. El proveedor que lanza Luxy sigue imponiendo su propio veto; si el CLI no puede aplicarlo, el trabajo de escritura tampoco arranca. El sistema de aprobaciones no se modificó. Las tres pruebas focales fallaron antes del cambio; tras él pasaron los cuatro archivos de documentación, aprobaciones y proveedores (362 pruebas), además de lint y tipos. Siguiente paso: comprobación completa y commit. La autorización del envío es explícita; el permiso local exigido por las instrucciones anteriores de esta sesión no está activo.

### 2026-11-30 — Cline — OPS-PUSH-001 iniciado

`git status` mostró `main` limpia en `f54a0c6`; `git ls-remote` situó GitHub en `23f8c11`. La línea de push de AGENTS.md no distinguía desarrollo y ejecución de trabajos. Daniel pidió separar ambas autorizaciones, sin cambiar las protecciones de Studio y Telegram.

### 2026-11-30 — Cline — F38-FRASE-001 completado

Ampliados los compositores e índices de Studio y Privado, el recibo privado en memoria, la identificación de las instrucciones del agente y el lector común de fuentes. Se conservan los envíos antiguos sin inferir metadatos ausentes. Un recorte editado no conserva atribución por su cabecera y una descripción de adjunto no cuenta como imagen vista. Se actualizaron la guía de Studio y las reglas de ambas IA. Pasaron los cuatro controles y el ensayo de Electron; errores iniciales y evidencia en TEST-RESULTS.md. Siguiente acción fuera de este cambio: si se desea usar la función en la instalación habitual, actualizar la aplicación; el campo opcional de instrucciones públicas requiere también el gateway actualizado. Sin despliegue ni push.

### 2026-11-30 — Cline — F38-FRASE-001, interacción y controles

El ensayo oculto `diagnostics/response-sources/verify.mjs` terminó con código 0 en Electron: clic real por coordenadas dentro de una respuesta con formato, mismo texto resaltado, selector por teclado, retorno del foco y retirada de contenido privado al desmontar. Pasaron lint, tipos y compilación. La primera suite completa acabó con cuatro timeouts en `cli-failure`, `conversation-owner` y `account-manager`; Vitest informó de 49.034 s de duración. Los tres archivos pasaron después sin cambiar sus plazos (130/130). Se repite la suite completa antes del cierre.

### 2026-11-30 — Cline — F38-FRASE-001 implementado, validación en curso

El inspector común busca coincidencias completas y expresiones parciales; los compositores identifican intervalos y cortes sin incorporar al recibo el contenido omitido. El agente identifica la revisión de las instrucciones públicas. `npm.cmd run typecheck` pasó. En la primera tanda focal pasaron 172/173: la prueba de corrupción no alteraba el índice porque suponía un desplazamiento fijo incorrecto. Se cambió para exigir que el dato realmente cambie. Siguiente paso: repetir pruebas y comprobar la interacción en un perfil ficticio.

### 2026-11-30 — Cline — F38-FRASE-001 iniciado

`git status` y `git diff --stat` mostraron `main` limpia. El lector ya busca una selección en el recibo de F38-FUENTES-001. Falta la interacción por frase y la medida del contexto. Se parte de los compositores y recibos existentes; no se reconstruirá un envío con memorias posteriores.

### 2026-11-30 — Codex — F38-ISLA-003 completado

El host mostraba la píldora al arrancar y su cálculo de posición solo admitía el centro superior. En `main/island` se añadieron la visibilidad bajo demanda, las preferencias compatibles con el antiguo interruptor y la posición por monitor. La ventana en modo bajo demanda se crea al abrir la barra. Un arrastre del usuario guarda la posición relativa en el área útil, que se adapta al tamaño del panel. El renderer distingue la zona nativa de arrastre de los botones, el campo de texto y el engranaje. Los ajustes comparten una ruta en la barra superior, el buscador, la bandeja y la isla. Al regresar de Ajustes, la consulta conserva su borrador y su ventana de origen.

Las pruebas aisladas recorrieron el guardado, la reanudación, la protección de Privado y el límite de la pantalla. La comprobación visual encontró un recorte de dos píxeles en «Respuesta lista». Se ajustó el espacio del compacto y se volvieron a medir los controles. Consultar TEST-RESULTS.md para la verificación de la entrega.

### 2026-11-30 — Codex — F38-ISLA-002 completado

Windows tenía abierto el ejecutable habitual, sin ventana de isla y con Ctrl + Shift + Espacio disponible. El registro del sistema confirmó una reanudación esa mañana. La causa exacta del estado del proceso anterior no quedó registrada. Se reprodujo en `main/island/host.test.ts` que, tras reanudar con estado inactivo o desconocido, el atajo seguía ausente incluso al regresar la actividad. El archivo `main/island/host.ts` ahora distingue suspensión, reanudación y bloqueo de pantalla, y reintenta los atajos ocupados. El puente de preload avisa de los cambios a Ajustes, que explica la protección de Privado y enseña la combinación realmente registrada.

El paquete antiguo carecía del botón «Probar la obra en directo». Se compiló y se instaló la edición completa en el acceso habitual, guardando la anterior. La verificación del actualizador encontró que `Get-FileHash` no estaba disponible en una invocación de PowerShell; se repitió con el lector SHA-256 de .NET. Tras el reinicio autorizado se verificaron ambas ventanas, el registro del atajo y los controles de la maqueta visible en Studio. Comandos y pruebas en TEST-RESULTS.md.

### 2026-11-29 — Codex — F38-OBRA-001 completado

El agente registra observaciones locales por trabajo en `worksite-recorder.ts`, `worksite-source.ts`, `worksite-diff.ts` y `worksite-journal.ts`. Studio valida el contrato compartido y abre el diario del proyecto y máquina correspondientes. En la vista `renderer/worksite`, cada bloque se puede seleccionar, girar con el plano y recorrer por su historial. Una marca señala la prueba fallida cuando identifica un archivo. Al descartar el worktree, la papelera cifra los diarios junto a los demás artefactos. Se conservan hasta 24 grabaciones por carpeta.

Un repositorio Git de prueba confirmó dos ediciones sucesivas, la reversión al estado heredado y el registro de un fallo de comprobación con su ruta. La suite detectó que los archivos recién creados aparecían en el catálogo inicial. Se corrigió su entrada al plano para que aparezcan a partir de su primer cambio. Se verificaron también las decisiones de la cola en Electron, el contraste entre las vistas clara y oscura y el diseño estrecho. El ejecutable y el ZIP se prepararon en paralelo a la sesión abierta. Los comandos y resultados finales se registran en TEST-RESULTS.md. El estreno desde el acceso habitual queda recogido en LOCAL-ACTIONS.md.

### 2026-11-29 — Codex — F38-ISLA-001 completado

Tras la comprobación del escritorio real se añadió un segundo atajo para cuando Windows ya tiene ocupado el primero. Se validó el hover sin quitar foco al editor y el retorno con Escape. Pasaron lint, tipos y compilación. La suite completa aprobó 6977 pruebas con 14 omitidas y se ejecutaron de nuevo las pruebas específicas de la versión final. El lint había coincidido con un fichero transitorio de Vite durante otra compilación. Al repetirlo con la compilación terminada pasó. La instalación abre las dos ventanas del mismo ejecutable, y el ZIP portable verificó 149 archivos.

Se integraron una ventana y un preload independientes, la anulación al abrir la bóveda, el indicador de actividad y los ajustes. El auxiliar de Windows usa UI Automation y Graphics Capture para una ventana vinculada por identificador y proceso. La prueba con un editor WPF y una segunda ventana recuperó la selección tras cambiar el foco. El OCR leyó «Error de imprenta 4725». Se rechazaron una ventana con contraseña y una identidad caducada. La primera compilación detectó que el protocolo entre procesos perdía el motivo de una respuesta parcial. Se añadió al contrato como campo opcional para conservar la compatibilidad.

Se revisaron la captura de Remote, el proceso del agente, los contratos de las tareas de Studio y la sesión de la bóveda. La isla utilizará su propia ventana de Electron. El usuario podrá leer una respuesta en ella y crear trabajos para el equipo. La consulta puede llevar una imagen en memoria. La cola de trabajos admite texto y utilizará la transcripción revisada. Las pruebas se harán con documentos de muestra y proveedores simulados.

### 2026-11-29 — Codex — F38-FUENTES-001 completado

Se revisaron la composición real de Studio, el envío privado y su tratamiento de la memoria. La vista se integrará en los dos compositores y en la lectura de respuestas con los datos que conserve cada recorrido. Los casos de aceptación incluyen buscar una misma expresión en dos fuentes, retirar una fuente sin perder el borrador, comparar con el mensaje preparado y comprobar el cierre de la bóveda.

Se integraron PromptSources, el sobre animado, el ejemplo de Inicio y los controles del compositor y del lector. La búsqueda devuelve el texto original con el pasaje marcado. Los ensayos focales confirmaron la omisión real del historial privado. La revisión encontró diferencias entre la ventana usada por el contador de autocopia y la usada al retirar el historial, y una carrera al desbloquear de nuevo durante un envío. Se ajustaron ambas en el manejador privado. La primera comprobación de tipos detectó dos lecturas opcionales en las pruebas de búsqueda y tipos incompletos en el doble de Studio. Se registrará el resultado de la verificación completa y del paquete.

Una segunda revisión detectó que abrir otro borrador podía perder la selección anterior y que un sondeo podía cambiar el contexto tras cerrar el inspector. Studio conserva las revisiones por borrador y compara el contexto antes de despachar. Si caduca una de las 80 fichas, sólo ese borrador vuelve a pedir revisión. El índice de recibos comprueba también el tipo y número de turno asociados al texto. Pasaron las 96 pruebas focales de Studio y 45 del recorrido privado. En la inspección visual se corrigieron la concordancia del recuento de coincidencias y el borde doble del campo de búsqueda.

Se ejecutaron `npm run lint`, `npm run typecheck`, `npm test -- --maxWorkers=4 --minWorkers=1` y `npm run build`. La suite final aprobó 6970 pruebas, con 14 omitidas. Se empaquetó la compilación mediante electron-builder, se comparó su contenido con la salida compilada y se actualizó el ZIP portátil. Se verificó el ejemplo dentro de Luxy instalada. Los detalles de uso están en docs/DESKTOP.md. El inspector funciona con el gateway actual. El ensayo físico independiente de Remote continúa en LA-094.

### 2026-11-29 — Codex — F38-CORTE-001 · Cierre en Git

El usuario autorizó guardar todos los cambios versionables pendientes en un commit local al cerrar cada tarea de desarrollo de Luxy. Se actualizan AGENTS.md, CLAUDE.md y AI-WORK-PROTOCOL.md para los siguientes relevos. La entrega reúne el escritorio, los lectores de Studio y Privado, los cambios de la papelera y su sincronización, las migraciones, la documentación y sus pruebas. La ejecución completa de este estado de la aplicación aprobó 6942 pruebas con 14 omitidas.

### 2026-11-29 — Codex — F38-CORTE-001 completado

Se examinó la pila de hojas de la propuesta, el lector de Studio, el buscador privado y la gestión de borradores. El gráfico anterior separaba las hojas mediante transformaciones, ocultaba el texto de las vecinas y desactivaba el puntero sobre todas. El nuevo recorrido debe poder resolverse desde la pregunta o la respuesta, con lectura plana y cita dirigida al borrador del mismo hilo.

Se integraron ThreadLens, ThreadSpectrum y el recorte de citas en ConversationReader y PrivateTurnSearch. La primera verificación de tipos detectó una selección inicial que podía devolver un booleano. En la prueba de fuentes hubo identificadores de ejemplo que no cumplían el esquema UUID. Se corrigieron ambos y se volvió a ejecutar la comprobación. La primera orden de electron-builder interpretó la abreviatura del directorio como una ruta de configuración y terminó antes de empaquetar. Se repitió con la opción completa.

En Electron se sustituyeron las columnas rectangulares por relieves que distinguen el lado del mensaje encontrado. Se incorporaron lectura del contexto, selección accesible y edición del borrador junto a la fuente. Se corrigieron la alineación en Privado y la posición del cursor después de citar. Una captura fuera de pantalla mostraba la aguja antigua; tras invalidar la superficie se verificó la posición en píxeles y el estado real. Una verificación prematura del paquete coincidió con su escritura; se detuvo esa comprobación y se repitió sobre el paquete cerrado con comparación binaria de memoria acotada. Pasaron `npm run lint`, `npm run typecheck`, `npm test -- --maxWorkers=4 --minWorkers=1` y `npm run build`. Se conservaron la edición anterior y el acceso del menú Inicio. Se instaló, se abrió Conversaciones y se verificó el control «Buscar y citar». El recorrido de escritura se probó únicamente con datos ficticios. LA-094 sigue como ensayo independiente de Remote.

### 2026-11-29 — Codex — F38-RELIEVE-001 completado

Se comprobó el checkpoint de la mesa anterior y se leyeron Workbench, ConversationLibrary, la navegación y los estilos de movimiento. La animación más visible exigía cambiar la fecha; la portada carecía de volumen. Se usaron las skills frontend-design y animate. Se integrarán escenarios con información navegable y se comprobará el render dentro de Electron, incluido el movimiento reducido y la selección por teclado.

Se integraron DeskRelief, ReliefDrawer, el fichero de conversaciones, VisitMap y EvaluationReplay con la actividad y los controles de apertura existentes. La mesa representa cantidades acotadas, enfoca la bandeja, pagina las fichas y conserva acceso a las listas. La preferencia de movimiento se lee también en los desplazamientos programáticos de Privado y en la muestra de Ajustes. Las primeras comprobaciones focales y los recorridos sintéticos detectaron una superficie del fichero demasiado clara en oscuro; se cambió a cartulina mate. Se verificaron el giro, el umbral de arrastre, los saltos por visita y el retorno de foco. En Laboratorio se contrastó el primer texto con el reloj del agente y la duración del resultado. Las mediciones ausentes conservan su estado.

Pasaron `npm run lint`, `npm run typecheck`, `npm run build` y `npm test -- --maxWorkers=4 --minWorkers=1`. Se generó el paquete de Windows con electron-builder, se verificó su contenido y se mantuvo una copia de la edición anterior. El ejecutable del acceso habitual abrió Inicio, cambió a vista cenital, regresó a la vista inclinada y desplegó y recogió una bandeja. La grabación usa el renderer final con contenido ficticio. El ZIP portátil quedó verificado. La siguiente comprobación física de Remote sigue en LA-094.

### 2026-11-29 — Codex — F38-PUESTO-001 completado

La edición Flujo está instalada. Se revisaron la portada, el explorador, Config, System y los lectores. El nuevo bloque debe dejar ver varios frentes de trabajo a la vez, orientar sin una lista plana y permitir tomar decisiones entre registros sin recorrerlos de uno en uno. El escritorio seguirá usando los servicios y permisos ya configurados.

Se integraron DailyDesk, WorkspaceFinder, JobQueue, el diseño de evaluaciones y los lectores, incluidas las vistas de permisos, fuentes, diferencias y contexto de registros. Se verificó sobre el renderer integrado la apertura de un turno, los filtros por origen, el contexto de un evento y la lectura a 21 px con datos sintéticos. Ante el fallo de borrado se contrastaron requirePersonalUnlock, personalTrashToken y el canal isTrashOwner. Main devolvía el mismo falso para causas distintas y la pantalla abandonaba el hilo. La comprobación conserva el motivo y el diálogo puede elevar la apertura local o renovar la sesión de la cuenta vinculada. Las pruebas usan un objetivo simulado y comprueban que autenticar nunca lo mueve por sí solo.

Se corrigió el espacio de la barra inferior a 390 px y se limitó el desplazamiento al lector al saltar a un mensaje. El bloqueo de la bóveda invalida verificaciones en curso. Pasaron lint, tipos y compilación. El primer recorrido completo de Vitest superó los 20 s en un caso de herramientas del agente. Hubo además un fallo de limpieza de su carpeta temporal después de ese timeout. Se inició una repetición completa con cuatro procesos y el plazo original.

Se empaquetó Windows x64 con electron-builder. Se verificaron los archivos, se conservó la distribución anterior y se abrió la edición nueva desde el destino del acceso habitual. En la sesión del equipo se confirmó el caso de bóveda abierta y sesión de cuenta caducada. En el ejecutable instalado se abrió el diálogo, que ofreció «Verificar identidad» dentro del hilo. Se canceló y se volvió a Activas y Archivadas. El ZIP portátil se reconstruyó y verificó.

La repetición completa pasó con `npm test -- --maxWorkers=4 --minWorkers=1`, incluidas las dos pruebas de bloqueo durante la verificación. Los comandos restantes fueron `npm run lint`, `npm run typecheck`, `npm run build` y la reconstrucción del renderer final tras medir la barra inferior. No hubo cambios en el servicio ni en sus migraciones en este bloque. Siguiente comprobación independiente de escritorio remoto en LA-094.

### 2026-11-29 — Codex — F38-FLUJO-001 completado

Se contrastó la edición entregada con los recorridos señalados por el usuario. En App, DesktopNavigation y Conversations el índice global era permanente y el compositor venía después de las respuestas y los ajustes. Se inicia el trabajo sobre la ventana, la portada y los lectores de Studio y Privado. La aceptación incluye abrir una pregunta desde el buscador y comprobar las posiciones del editor con un hilo largo, tanto antes como después de desplazarse.

Se integraron la carta en Overview, Workbench y OrbitMap, los dos lectores con borradores por hilo, el explorador en DesktopNavigation y la mesa de Studio en ClipDesk. Se añadió la preferencia de movimiento en Apariencia y se consultaron frontend-design, web-design-guidelines y animate. Las coincidencias entre recortes se calculan localmente y conservan el texto original. Los accesos a Archivadas y Papelera conducen a sus vistas existentes. La aplicación relee la fuente para reutilizar una cita. Se actualizaron DESKTOP y PAPELERA.

Los recorridos de Electron a 390 y 1366 píxeles probaron navegación, teclado y retorno de foco, lectura y escritura, el archivo y el acceso protegido. Se corrigió la comprobación de Escritorio remoto para que despliegue «Equipo y conexiones» como hace el usuario antes de buscar el visor. El primer recorrido completo de Vitest había detectado esa expectativa obsoleta. Las pruebas asociadas al visor siguen comprobando que el gateway basta aunque el agente esté detenido. Comprobación final y cifras en TEST-RESULTS.md.

Se ejecutaron `npm run lint`, `npm run typecheck`, `npm test -- --maxWorkers=6 --minWorkers=1` y `npm run build`, seguidos de electron-builder para Windows x64. Se verificó el paquete, se cerró la edición anterior mediante Salir con el editor vacío y se conservó su distribución antes de abrir la nueva. El acceso habitual coincide con el ejecutable en marcha. Se regeneró el ZIP y se verificaron todas sus entradas. Siguiente paso de Remote ya registrado en LA-094.

### 2026-11-29 — Codex — F38-MESA-001 completado

La edición instalada aún mostraba el diseño anterior. El usuario eligió Mesa de trabajo en la comparación interactiva. Se contrastaron el árbol activo y el renderer de escritorio para llevar esa propuesta a la aplicación y conservar sus operaciones y sus datos.

El usuario precisó que la organización de botones no bastaba. El bloque incorpora exploración de actividad por proyecto, un lector con índice de turnos y un inspector de cambios y pruebas. El primer ensayo de escritorio reprodujo una portada duplicada al recibir la configuración y una pérdida de foco tras Escape. Se corrigieron la clave de React y la devolución de foco.

Se integraron los espacios de trabajo en App, Overview, Conversations, Studio, Config, Laboratory y Vault. El atlas agrupa los turnos de una comparación en un solo hilo y avisa si la consulta está limitada. El cuaderno conserva el detalle original de Git, incluidos los binarios. El laboratorio reúne resultados por identificador de grupo y trabajo. Los permisos de los proyectos y la procedencia de los modelos se consultan en sus fichas. Se consultaron frontend-design y web-design-guidelines. Las pruebas de interacción usan perfiles locales de ensayo en Electron con la red bloqueada.

Se ejecutaron `npm run lint`, `npm run typecheck`, `npm test`, `npm run build` y el empaquetado de Windows con electron-builder. El resultado final fue de 6824 pruebas aprobadas y 14 omitidas. Se guardó la distribución previa, se comprobó el nuevo paquete y se abrió Luxy. El destino del acceso del menú Inicio y la ventana en ejecución coincidieron. Siguiente comprobación externa ya prevista para Remote en LA-094.

### 2026-11-29 — Codex — F38-HISTORIAL-001

Se partió de una copia local que conserva el trabajo de catálogo pendiente del árbol principal. La antigua fila de búsqueda ocultaba «Archivadas». El menú, los componentes comunes, el lector y su confirmación se han reorganizado. Se añadió el bloque Apariencia en Ajustes, con preferencias locales y tipografías disponibles en Windows.

Durante el rediseño se reemplazó el primer contrato de borrado con una papelera de siete días. La migración 0012 retiró los permisos de la operación permanente. El despliegue de 0013 vinculó la papelera Studio al ID personal existente, 0014 añadió almacenamiento privado cifrado por fragmentos y 0015 incorporó la cuarentena sincronizada de conversaciones y medios. La interfaz reúne hilos, adjuntos, fichas y carpetas de trabajo en Privado. Las pruebas de recuperación se realizan con material de ensayo.

0016 ordena la papelera por fecha y 0017 extiende la cuarentena a la memoria de los turnos. Se comprobaron PDF, ZIP, fotos, vídeos, conservación de los archivos de Studio y del trabajo de Git, reposición selectiva, cierre de sesión y caducidad. El acceso Luxy del menú Inicio se actualizó al nuevo ejecutable y se conservó la distribución r7. El ZIP portátil verificado sirve para instalar esta edición en otros equipos. El conector oficial de Cloudflare quedó configurado para Codex.

### 2026-11-27 — Codex — F8-REMOTE-001.8.4.1, conservar la referencia histórica r4

- `--motion-local --wgc --r4` vuelve a usar el generador y la lectura de píxeles de la referencia histórica, incluido el temporizador. Se comprobó ese camino de diagnóstico al cerrar el ensayo r7. El cambio se limita a los ejecutables de prueba y conserva el ZIP ya verificado. El siguiente ensayo entre equipos figura en LA-094.

### 2026-11-27 — Codex — F8-REMOTE-001.8.4.1, vídeo de 1080p y entrega de r7

- Se actualizaron el auxiliar de Windows, la entrega de texturas D3D, los perfiles de WebRTC, el visor y el embalaje. `npm.cmd run check` pasó con 6716 pruebas, 14 omitidas. El verificador nativo y el arranque aislado del visor y el patrón del ZIP pasaron. El ZIP r7 de Windows x64 tiene SHA-256 `6f2f94e92667ee2e82375695ee40cfac2d701b0e2c416b081fa14ce312f46d1a`.
- El ensayo estricto de cadencia con WGC y dos pares locales falló a 1920 × 1080. El visor presentó 44,7 imágenes distintas/s con VP8 automático y 51,5/s en la mejor muestra con H.264. Se conserva la negociación de códecs. En el portátil, Electron declaró compatibles ambos a 1080p60 sin marcar ninguno como energéticamente eficiente. La carga compartida de ambos extremos y la lectura de píxeles influyen en la medida.
- Siguiente paso exacto: ejecutar LA-094 con el mismo ZIP en los dos Windows, observar la franja y Cortar, medir el patrón en el portátil y probar entrada y archivos. .8.4 sigue abierta hasta demostrar los 60 distintos/s y .8.5 espera la comprobación visual del sistema en casa.

### 2026-11-27 — Codex — F8-REMOTE-001.8.4, medir la cadencia en el visor visible

- El menú de la bandeja muestra un patrón local en el monitor seleccionado. El visor comprueba el contador y la firma durante diez segundos tras una acción explícita. Se informa de la media, del peor segundo y de cuantos alcanzan el mínimo. Se descartan sesiones cambiadas, ventanas ocultas y patrones inválidos. Las ocho pruebas del patrón y dos mutaciones pasaron sus criterios. La medición en los dos equipos de Daniel queda en LA-094.

### 2026-11-27 — Codex — F8-REMOTE-001.8.5, corrección de integración del auxiliar

- La preparación parcial del commit desplazó varias condiciones del capturador respecto al árbol comprobado. Se reconstruyeron los cinco archivos afectados sobre su base y se verificaron las fuentes preparadas para commit. El auxiliar de producto devolvió 20 sin identidad y su prueba de consentimiento devolvió 0. Siguiente paso: LA-094 con el paquete final.

### 2026-11-27 — Codex — F8-REMOTE-001.8.5, consentimiento de Windows para la captura sin borde

- El anfitrión prepara el auxiliar desde «Recibir solicitudes de». El MSIX de ensayo contiene el ejecutable y declara `graphicsCaptureWithoutBorder`. Antes de iniciar WGC se exige el permiso local y se comprueba la propiedad de borde. El proceso de Luxy sigue como usuario. Se corrigió el primer manifiesto que Windows rechazaba y se verificó el empaquetado con la API de Windows. El indicador de sesión y el corte permanecen disponibles. La aceptación visual en casa y el consentimiento real están en LA-094.

### 2026-11-27 — Codex — F8-REMOTE-001.8.3, intercambio de archivos entre dos Windows

- El anfitrión y el visor envían por un canal WebRTC fiable tras la concesión por dirección y la confirmación local por archivo. Las pruebas comprueban integridad, límite, nombre, destino, cancelación y corte mientras los diálogos impiden la entrada remota. Una transferencia de 256 MiB terminó en disco con el hash de origen. Pendiente probar las redes y equipos de Daniel (LA-094).

### 2026-11-27 — Codex — F8-REMOTE-001.8.2, control y atajos en la ventana de Windows

- El visor envía las combinaciones por posición física bajo el permiso de control, respeta AltGr y composición, y F6 libera las entradas antes de devolver el foco. Reiniciar el visor conserva su emparejamiento. Las guardas impiden entrada en solo vista. 265 pruebas focales y el ensayo de Electron constan en TEST-RESULTS.md. La entrada en el escritorio real sigue en LA-094.

### 2026-11-27 — Codex — F8-REMOTE-001.8.1, ventana propia de Luxy Remote

- Cambios en el lanzador, el IPC de Inicio y el aislamiento de la ventana. Ensayo con Electron, clave de prueba y perfil temporal. Volver a abrir conservó la identidad. El cambio de gateway cierra la ventana y se rechazan navegaciones y ventanas externas. El primer emparejamiento del nuevo perfil corresponde a LA-094.

### 2026-11-27 — Codex — F8-REMOTE-001.8.1 a .8.5, visor de Windows y captura sin borde

- Daniel eligió Electron y autorizó el desarrollo en `main`, con base en `c85b578`. Revisados Git, D-119, LA-093, la implementación de captura y el visor. D-120 y ADR 0005 documentan la elección. En desarrollo la ventana e input del visor, el intercambio de archivos, el vídeo y el permiso de Windows. Las pruebas físicas se separan del banco local.

### 2026-11-27 — Codex — LA-092/093, conexión y fluidez observadas por Daniel

- Daniel confirmó conexión e imagen tras la retirada de la redirección. Codex comprobó en el portátil el proceso de la copia r6. Daniel aprecia más fluidez que antes y menos que en Chrome Remote Desktop. El siguiente paso de LA-093 es confirmar el corte desde casa cuando termine de usar la sesión. En LA-092 queda medir la cadencia durante el movimiento.
- Se actualizaron el estado del proyecto, el seguimiento de la fase 8, la guía de continuidad, los resultados de pruebas y las dos acciones locales. La observación corresponde a estos equipos y a este intento. La versión del anfitrión y el par ICE quedan sin verificar.

### 2026-11-27 — Codex — F8-REMOTE-001.5.4, conexión directa automática

- Entregado el ZIP r6 para Windows x64. El check integral pasó con 6646 pruebas superadas y 14 omitidas. La prueba entre las redes reales se mantiene en LA-093. Se ajustó también el escenario de red local del modelo de amenazas a los sockets temporales de ICE durante la sesión atendida.
- Daniel da prioridad al establecimiento desde redes distintas con la configuración habitual de ambos routers. El vídeo y las entradas deben viajar directamente entre los dispositivos. El emparejamiento y la autorización se mantienen. El trabajo parte de `bc876dc` y de los ensayos .5.2 y .5.3. Siguiente paso: integrar la propuesta de puerto de cada extremo en el producto y contrastarla con un caso en el que los routers cambien ambos puertos.
- Se integró el intento bilateral en la sesión de escritorio atendida del anfitrión y del visor. Cada extremo conserva sus candidatas nativas y anuncia el puerto de sus candidatas UDP locales con la dirección observada en ese intento. La comprobación local usó dos Chromium y las candidatas generadas por el producto. Se verificaron selección, datos y primer fotograma con los puertos conservados y ausencia de ruta al traducirse los dos. `TEST-RESULTS.md` recoge los comandos. Se actualizaron D-119, ADR 0005 y los documentos de continuidad. Siguiente paso físico: LA-093, sesión nueva en solo vista en las redes de Daniel con la regla temporal retirada.

### 2026-11-27 — Codex — F8-REMOTE-001.4.2.4, fluidez del vídeo r5

- La captura nativa y el visor de ensayo permiten evaluar el movimiento con un máximo de 30 solicitudes por segundo. El tiempo de lectura y dibujo cuenta dentro del intervalo. El visor mide los fotogramas presentados y muestra la cifra en el diagnóstico. Permanecen una sola lectura en vuelo, los controles del permiso y el monitor y el límite de 1280 × 720.
- Se actualizó ADR 0005 y la guía de continuidad. TEST-RESULTS.md recoge el ensayo local y LA-092, el procedimiento físico. Daniel comunicó que retiró la redirección con la sesión r4 ya establecida y que ésta siguió viva. El corte y la comprobación de una sesión nueva con los dos equipos en redes distintas continúan pendientes.
- Con captura nativa, transporte WebRTC y visor en el mismo portátil, r5 presentó entre 24,2 y 26,4 fps con movimiento a 720p. R4 presentó entre 8,9 y 9,1 en el mismo ensayo. El ZIP r5 para Windows x64 está verificado. En LA-092 Daniel puede medir desde el portátil una sesión nueva con el PC de casa, manteniendo retirada la regla del router.

### 2026-11-27 — Codex — F8-REMOTE-001.5.1, primera imagen y movimiento entre redes

- Se registró el primer éxito físico de r4 en LA-089/091. Daniel vio el escritorio de casa y el movimiento de una ventana en el portátil. La regla temporal aparecía activa en la captura. Se mantienen pendientes el par ICE concreto, el corte, la retirada y los restantes criterios de LA-081. La sesión anterior de las 13:22:37 conserva el estado de regla desconocido. Se actualizaron TEST-RESULTS.md, LOCAL-ACTIONS.md, el bloque activo, el estado del proyecto, el plan maestro y la guía de continuidad.

### 2026-11-27 — Codex — F8-REMOTE-001.5.1, intento físico de las 13:22:37 en LA-089/091

- Se registraron las dos trazas del intento. El visor comprobó rutas durante 15.023 ms y el anfitrión recibió el cierre del visor. Ninguno de los diagnósticos confirma la entrega de vídeo. Daniel señaló que quizá no aplicó los cambios en el router. Queda sin determinar el estado de la redirección durante la sesión. La consulta de la lista y la retirada si aparece la regla siguen pendientes. TEST-RESULTS.md contiene los tiempos y la comparación con el ensayo anterior. También se actualizó el estado en LOCAL-ACTIONS.md, CURRENT-TASK.md, PROJECT-STATE.md y MASTER-PLAN.md.

### 2026-11-27 — Codex — F8-REMOTE-001.5.3, candidatos propuestos por ambos extremos

- Se añadió el modo `--bilateral-local` en `apps/desktop/diagnostics/direct-udp/`. Dos WebRTC reales, dos traducciones simuladas y dos filtros que esperan tráfico saliente permiten comprobar el caso en que los puertos se conservan y el caso en que cambian. Los dos equipos usan candidatos de la sesión. Los resultados distinguen la selección de ruta, la entrega de datos y la imagen.
- La guía de continuidad, el plan, el bloque activo y el estado documentan cómo reproducirlo. Queda pendiente la prueba entre las redes de Daniel con candidatos propuestos por ambos extremos. R4 sigue disponible para el ensayo temporal de LA-091.

### 2026-11-27 — Codex — F8-REMOTE-001.5.2, prueba del puerto UDP descubierto

- El banco de pruebas de `apps/desktop/diagnostics/direct-udp/` admite `--stun-local`. Ejecuta dos conexiones WebRTC de Chromium, simula un router que traduce el puerto y responde a peticiones STUN desde un observador independiente en el propio portátil. Comprueba que sólo el candidato correcto permite al visor recibir datos y dibujar la imagen.
- Se actualizaron el plan, el estado, el bloque activo y la guía de continuidad con el resultado y los límites de r4. LA-091 conserva el ensayo físico de un intento atendido con retirada de la regla. Las seis conexiones nuevas observadas en AnyDesk orientaron la prueba de dos puertos de una misma dirección. El ensayo utiliza los estándares ICE y STUN.

### 2026-11-27 — Codex — F8-REMOTE-001.5.1, resultado físico en LA-089/091

- Segundo par de diagnósticos entregado por Daniel. El host confirmó la preparación del puerto fijo y el envío de su candidata. El visor empezó a comprobar rutas y comunicó la interrupción 15 s después, sin presentar ningún fotograma. Se revisó el significado de `rtcFailed` en `remote-web/session.ts` y se registró el resultado en los documentos de continuidad.
- Daniel revisó el router y confirmó que la lista de redirecciones está vacía. Autorizó una sola redirección temporal de UDP 49352 al mismo puerto del PC de casa para comparar un intento atendido **Solo ver** con el anterior. Quedan por confirmar la creación de la regla, el resultado y su retirada. El objetivo de producto sigue siendo el descubrimiento automático de una ruta directa.

### 2026-11-27 — Codex — F8-REMOTE-001.4.2.3, seguimiento de LA-089

- Daniel devolvió los diagnósticos del visor y el anfitrión en dos redes distintas. La negociación llegó al intercambio de candidatos. El visor agotó el plazo sin imagen y el host recibió el cierre. Se contrastaron los hitos con el código de `ff503f9` y se actualizaron `TEST-RESULTS.md`, `LOCAL-ACTIONS.md`, `CURRENT-TASK.md`, `MASTER-PLAN.md` y `PROJECT-STATE.md`.
- Siguiente paso: habilitar en la bandeja del PC de casa el puerto UDP fijo y realizar un único intento de solo vista. La comprobación sigue abierta; el alcance del puerto desde Internet se desconoce.

### 2026-11-27 — Codex — F8-REMOTE-001.5.1 completado

- Se corrige la indicación de reunir los equipos en una LAN. Daniel confirma que se mantienen en redes distintas. La D-119 provisional sobre el repetidor queda sustituida por la instrucción más reciente de usar una conexión directa entre dos extremos. La copia r4 ofrece el puerto directo UDP 49352 tras la aceptación atendida. El host y el visor identifican la preparación del puerto y la ruta usada. Se verificaron imagen, datos y corte entre dos peers locales y se comprobó el ZIP x64. Las pruebas y mutaciones se detallan en TEST-RESULTS.md.
- Punto de partida `6717196`. LA-080 observó IPv4 pública en el router e IPv6 global ausente en el host. Falta comprobar que los datagramas puedan entrar en el PC desde Internet. Cualquier cambio en redes de Daniel precisa autorización aparte. Siguiente paso exacto: con ambas máquinas en sus redes habituales, extraer r4 en una carpeta separada en casa, conservar el perfil y abrir la bandeja de Luxy Remote. Recoger los hitos de LA-089. Si hace falta preparar la entrada IPv4, consultar LA-091 y acordar únicamente los ajustes concretos de esa acción.

### 2026-11-27 — Codex — F8-REMOTE-001.4.2.3 completado

- Se modificaron el auxiliar nativo y su lectura IPC, el canvas del anfitrión, la traza y el estado del visor, sus pruebas y los documentos de continuidad. Una sola sesión de captura por monitor conserva el indicador normal de Windows. Se descarta la imagen al perder el permiso o cambiar de monitor. Si el escritorio sigue igual, se revalida antes de cada refresco.
- Se reprodujo la pérdida del primer fotograma con una pantalla estática y una oferta demorada. Con los cambios, un segundo peer presentó los colores esperados a 1280 × 720 y terminó al cortar. Al retirar el repintado en un bundle aislado, el visor volvió a quedar sin imagen aun con ICE conectado. El ensayo añade hitos de negociación y recepción de la primera imagen en el visor, y de respuesta y candidatos en casa.
- Se ejecutaron `node apps/desktop/native/windows-capture/verify.mjs`, las pruebas de host y visor y `npm run check`. Dos comprobaciones completas en verde, la final con 6.539 pruebas pasadas y 14 omitidas. Se ejecutó `scripts/package-remote-diagnostics.ps1 -DateStamp 20261127 -Revision 3` y se cotejó el ZIP x64. El portátil abrió la revisión r3 con el mismo perfil y emparejamiento.
- Se mantienen D-116, D-117 y ADR 0005. Siguiente paso en LA-089: comprobar la imagen, el borde, el cambio de monitor y el corte entre ambos equipos en la red doméstica. La ruta de respaldo entre redes sigue en D-119, pendiente de Daniel. La revisión no despliega ni modifica el gateway, los puertos o el firewall.

### 2026-11-27 — Codex — F8-REMOTE-001.4.2.3 en curso

- En el intento atendido de LA-089, el anfitrión r2 adquirió la pantalla a +828 ms, obtuvo acuse de la oferta a +1.377 ms y registró `session_closed` a +95.627 ms. El portátil mostraba la autorización recibida. Daniel confirmó que los equipos estaban en redes distintas y observó un borde amarillo intermitente.
- Se recompiló el árbol de trabajo con Remote y la interfaz de Trabajos, Conversaciones y Privado. La nueva ventana del portátil abrió con el perfil existente. Se revisaron el emisor, el visor, el auxiliar de captura y el transporte del gateway. Ambos extremos usan ICE directo. D-119 sigue pendiente.
- Este subpaso corrige el ciclo de vida de la captura y permite distinguir hasta dónde llegó la negociación. La prueba de casa y la del primer fotograma entre dos equipos siguen abiertas en LA-089.

### 2026-11-27 — Codex — F38-LISTA-MODELOS-003 completado

- `npm run check` terminó con código 0 e incluyó lint, tipos, suite completa y build. El escritorio compilado contiene la corrección. Se actualizan el checkpoint, el plan y LA-090 con la evidencia de Daniel. Mantener la selección externa evita cambiar el modelo de una continuación. El alcance es la presentación de Luxy; el acceso lo decide el proveedor. No se envió ninguna petición de generación. Para la comprobación visual opcional basta reabrir esta compilación con el mismo borrador.

### 2026-11-27 — Codex — F38-LISTA-MODELOS-003 reproducido y corregido

- En `provider-catalog.test.ts` las dos variantes del campo compartido fallaron antes del cambio. React pintaba «Buscar entre 49 modelos» al recibir 48 y un nombre externo. `ProviderModelField.tsx` conserva la etiqueta de ese nombre y `ModelPicker.tsx` la muestra como opción aparte. `model-picker.test.ts` comprueba la búsqueda antes y después de incorporar ese nombre al catálogo.
- `npm exec -- vitest run` con los dos archivos y `model-picker-usage.test.ts` pasó las 41 pruebas. `git diff --check` limpio. Siguiente paso: lint, tipos, suite completa y build.

### 2026-11-27 — Codex — F38-LISTA-MODELOS-003 en curso

- Daniel observa una coincidencia entre 49 opciones junto a un catálogo que declara 48. Se contrastaron el estado de git, `ModelInput`, `ModelPicker` y sus pruebas. El campo añadía la selección ausente antes de construir el buscador. El siguiente paso es reproducirlo en el control compartido y corregir su presentación conservando el valor de envío.

### 2026-11-27 — Codex — F38-LISTA-MODELOS-002 completado

- **Entrega.** Conversaciones A/B, Privado, prueba de visión y Trabajos usan el mismo selector de proveedor y modelo. Se puede buscar por palabras, conservar los nombres exactos admitidos y pedir el refresco HTTP o CLI desde el campo. La sonda y el Laboratorio usan el mismo catálogo y conservan sus restricciones de selección. Todos los lectores recogen el refresco correcto. Una elección privada retirada queda visible hasta que el usuario elige un sustituto.
- **Archivos.** En el renderer: App, las cinco páginas afectadas, `provider-catalog.ts`, `project-context.ts`, `useCatalog.ts`, `useConversations.ts`, `useStudio.ts`, `model-picker.ts`, los controles de `ui/` y sus pruebas. En Desktop compartido: `studio-machines.ts`, su prueba y los tipos genéricos de `model-selection.ts`. Se actualizó la guarda `model-picker-usage.test.ts`, los seis documentos de continuidad y las reglas equivalentes en AGENTS.md, CLAUDE.md, REGLAS-CODIGO.md y PROMPT-BASE.md.
- **Decisión.** Los proveedores locales se leen del anuncio vivo, también mientras las opciones del gateway están en caché. Se da preferencia al equipo local conectado y compatible con el proyecto. Para otra máquina se mantienen sus proveedores y se identifica como local el catálogo de sugerencias. La validación de una continuación comprueba el destino completo antes de crear el trabajo.
- **Verificación.** Dos ejecuciones de `npm run check` terminaron con código 0. En la última, 6.520 pruebas pasaron y 14 quedaron omitidas, 173,27 s de Vitest. Se comprobó la igualdad de los valores renderizados con los catálogos existentes de los siete proveedores identificados en las capturas. `git diff --check` limpio.
- **Límite y relevo.** No se invocaron modelos reales. La prueba con la ventana y las conexiones de Daniel se recoge en LA-090. El cambio está en la carpeta de trabajo, sin commit; la siguiente acción de Remote sigue siendo LA-089.

### 2026-11-27 — Codex — F38-LISTA-MODELOS-002, comprobación integrada

El primer `npm run check` completó lint, tipos, 6.519 pruebas y build. Vitest omitió 14 pruebas y tardó 154,36 s. La revisión de los selectores identificó dos bordes: el anuncio local debe llegar aunque Studio reutilice una respuesta del gateway, y Privado debe conservar visible una elección que salga del catálogo durante el refresco. Se conectó la selección al estado vivo del agente y se añadió una prueba de cambio de catálogo. Se leyeron únicamente catálogos operativos ya guardados de los siete proveedores adicionales de las capturas. Entre ellos, la copia de NanoGPT del 14/10/2026 tiene 652 entradas y 646 pasan el filtro de chat. Para Ollama y OVH Nemo no se encontró catálogo guardado. Siguiente paso: repetir la comprobación completa con estos dos bordes.

### 2026-11-27 — Codex — F38-LISTA-MODELOS-002 en curso

Las dos capturas muestran 16 y nueve proveedores. En `App.tsx` Privado recibía el agente local y en `Conversations.tsx` y `Studio.tsx` se elegía la primera máquina disponible del gateway. No consta qué máquina estaba seleccionada en las capturas. Se consultaron las reglas de continuidad, el estado Git limpio, la cadena agente/gateway y los selectores existentes. Se comparte el catálogo y la selección de proveedor/modelo, con actualización por origen y búsqueda en ambas ramas de una comparación. La máquina remota conserva su propio anuncio. El primer `npm run typecheck` detectó que los ids del agente requerían validación y que el formulario podía contener una cadena vacía. Se incorporaron la validación del contrato de Studio y la comprobación del proveedor seleccionado. La repetición pasó. La primera ejecución de lint pasó. Vitest focal pasó en cinco archivos, 54 pruebas, 3,54 s. Siguiente paso: comprobar refrescos, continuaciones y la suite completa. Sin operaciones externas.

### 2026-11-26 — Codex — F8-REMOTE-001.4.2.2 — captura del monitor Windows y ZIP r2

- La traza devuelta por Daniel cerró LA-088. El anfitrión adquiere el monitor concedido mediante Windows Graphics Capture. Main valida la ventana, el permiso y el monitor antes y después de leer. El renderer recibe píxeles mediante un canal local y codifica la pista WebRTC. Se puso al día ADR 0005.
- Cambiaron el auxiliar propio de Windows, la compilación de escritorio y su empaquetado, el IPC, el receptor de fotogramas y el renderer, sus pruebas y los documentos de continuidad. El visor, el protocolo entre dispositivos y el gateway conservan su implementación. Chat y archivos son futuras funciones con permisos específicos.
- La primera pasada de la suite detectó una prueba del cambio de altura mientras se completaba ese ajuste. En el árbol estable `npm.cmd run check` pasó con 6.510 pruebas correctas y 14 omitidas. Las pruebas detectaron 30 mutaciones. Windows capturó tres fotogramas de una ventana sintética. Otro ensayo verificó vídeo decodificado y datos en dos peers del mismo portátil, con cambio de monitor y corte. TEST-RESULTS.md recoge el alcance y la huella del ZIP r2.
- Siguiente paso exacto: Daniel extrae el ZIP r2 en una carpeta nueva del PC de casa y prueba **Solo ver** con el mismo visor del portátil (LA-089). Quedan la imagen y la fluidez reales, la segunda pantalla y el corte físico de LA-081.

### 2026-11-26 — Codex — F8-REMOTE-001.4.2.2 en curso

Daniel aprueba corregir el permiso de captura en el anfitrión, desde `1dd844f`. En casa el intento de las 18:16:48 alcanzó la petición de pantalla y terminó con `display_denied` a los 322 ms. Se comprobarán la entrega de vídeo de una ventana propia de prueba y la denegación de las peticiones de cámara, micrófono o sesión sin permiso. El ZIP de esta revisión tendrá un nombre distinto. Tras comparar las opciones, Daniel prioriza compatibilidad entre aparatos y futuras funciones como chat y archivos. El anfitrión Windows adquirirá el monitor con su API nativa y entregará vídeo al mismo WebRTC. El visor y sus canales de datos conservan su contrato.

### 2026-11-26 — Codex — F8-REMOTE-001.4.2.1 — diagnóstico del arranque atendido

- El anfitrión registra la aceptación, la preparación y adquisición de pantalla, la creación y el envío de la oferta y el primer fallo. La copia de ensayo se identifica por su marcador y muestra el informe desde la bandeja. El registro guarda tiempos y valores de un catálogo cerrado. Una salida ordenada espera la última escritura.
- Cambiaron el proceso principal, el receptor y la sesión atendida, el contrato IPC de captura, el renderer, las pruebas y el empaquetador. La continuidad recoge la petición de Daniel de un controlador final con ventana propia que funcione sin navegador instalado. El motor sigue pendiente.
- El primer `npm.cmd run check` encontró una lectura prematura en una prueba de disco. Tras esperar de forma explícita la escritura, la comprobación completa pasó con 6.485 pruebas correctas y 14 omitidas. Las pruebas detectaron 40 mutaciones. Se verificaron el menú, captura con vídeo sintético, persistencia y contenidos del ZIP x64. Los detalles y el SHA-256 están en TEST-RESULTS.md.
- Siguiente paso exacto: Daniel copia el ZIP del portátil al PC de casa, extrae la edición de ensayo y repite solo vista según LA-088. El primer fotograma, el control, el segundo monitor y el corte entre ambos equipos siguen pendientes en LA-081.

### 2026-11-26 — Codex — F8-REMOTE-001.4.2.1 en curso

Daniel confirma tres sesiones aceptadas de solo vista en casa. La última terminó con transport_failed a los 355 ms, sin llegar a connected. En el portátil el visor indicó pérdida de señalización y la búsqueda del puerto 47831 en WebRTC Internals devolvió 0/0. El commit de partida es 6020d3b. Se preparará una copia diagnóstica para localizar la primera operación fallida, con etapas y códigos acotados. El visor final deberá abrir una ventana independiente y funcionar sin un navegador instalado. La elección del motor queda abierta.

### 2026-11-26 — Codex — F8-REMOTE-001.4.1.3 — opciones del anfitrión en la bandeja

- En casa se reprodujo dos veces el cierre del menú sin mostrar opciones. La revisión exacta del proceso antiguo sigue sin identificar. La bandeja ahora abre un solo menú y el receptor atendido entrega sus acciones como submenú. Los latidos del agente actualizan el icono y su descripción.
- Cambiaron la bandeja, su conexión con el receptor, las pruebas de ambos y los documentos de continuidad. Se mantiene la aceptación del anfitrión.
- `npm.cmd run check` pasó con 6.419 pruebas correctas y 14 omitidas. Las pruebas detectaron ocho mutaciones. `TEST-RESULTS.md` recoge el ensayo del menú nativo en Electron y la comprobación del instalador.
- Daniel autorizó la actualización de Luxy en casa. Chrome bloqueó la selección automática del archivo. El siguiente paso en LA-081 es seleccionar el instalador en la sesión de Google, instalarlo y comprobar que aparece **Luxy Remote → Emparejar un aparato…**. La conexión atendida entre los dos Windows sigue pendiente.

### 2026-11-26 — Codex — F8-REMOTE-001.4.1.3 en curso

- En el PC de casa se reprodujo dos veces la desaparición del menú al elegir «Luxy Remote…». La bandeja mostraba el agente conectado y sin trabajo activo. También se repitió con la ventana principal en primer plano. La revisión exacta del binario que estaba en memoria no está acreditada.
- Partida en `dab0578`. El código abre un segundo menú flotante al seleccionar el elemento del primero. Se corrige la entrada del host con un submenú de la propia bandeja y se comprueba la visibilidad de las acciones en Windows.

### 2026-11-26 — Codex — F8-REMOTE-001.4.1.2 — abrir el visor desde Luxy para Windows

- Inicio ofrece **Controlar otro PC**. El proceso principal lee el gateway guardado al pulsar, inicia el servidor en las interfaces de loopback y abre la dirección local en el navegador. Si el puerto está ocupado, avisa. Un doble clic comparte el arranque. Se conserva el origen anterior para los pares que lo usen.
- Cambiaron Inicio, el contrato IPC, el preload, el proceso principal y el servidor y cliente del visor. Se actualizaron la guía de la distribución, el plan, la tarea y LA-081. El instalador NSIS x64 se generó en el portátil.
- La primera matriz falló en el lint de una prueba. Tras corregir el tipo, `npm.cmd run check` pasó con 6.415 pruebas correctas y 14 omitidas. `TEST-RESULTS.md` registra el ensayo de apertura en Electron, la comprobación del instalador y las mutaciones.
- Siguiente paso exacto para Daniel: actualizar Luxy en el portátil, abrir **Inicio → Controlar otro PC** y comparar las palabras de emparejamiento con el PC de casa. La prueba de imagen, control y corte entre ambos equipos sigue pendiente en LA-081.

### 2026-11-26 — Codex — F8-REMOTE-001.4.1.2 en curso

- Daniel pide que Luxy instalado se encargue de abrir el visor con un botón. La entrega de .4.1 incluye los archivos del visor en el paquete de Windows. Arrancarlo exigía Node y una consola aparte.
- Partida en main en `676b807`, sin cambios iniciales. El subpaso conecta Inicio con el visor distribuido, el gateway ya configurado y el navegador del portátil. LA-081 conserva la prueba en los dos equipos.

### 2026-11-25 — Codex — LA-079 completada en producción

- Daniel confirmó el plan Workers Free y autorizó el despliegue. Había dos cuentas con un Worker llamado `luxy-gateway`. Se identificó la de producción mediante el subdominio `danielux135` y la versión activa de Studio antes de publicar.
- `wrangler deploy --keep-vars` publicó la versión `0c463644-9986-4a0d-a337-dea60b40d313`. Cloudflare le asignó el 100 % del tráfico. El comprobador público confirmó la salud, ambos bindings de Remote y el rechazo de los tres POST sin firma. `TEST-RESULTS.md` recoge las respuestas.
- Se actualizaron `LOCAL-ACTIONS.md`, `CURRENT-TASK.md`, `PROJECT-STATE.md`, `MASTER-PLAN.md` y `docs/CONTINUAR-LUXY-REMOTE.md`. El siguiente paso es LA-081 con el portátil y el PC de casa encendido en la misma red. El emparejamiento, la imagen, el control y el corte quedan por probar entre ambos equipos. D-119 sigue pendiente de Daniel.
- El comando `npm.cmd run check` terminó con código 0. Pasaron 291 archivos y 6.384 pruebas. Se omitieron un archivo y 14 pruebas.

### 2026-11-25 — Codex — LA-079 en curso, empaquetado del gateway

- Daniel autorizó el despliegue. Se incorporaron al TOML privado los dos bindings y los dos tags SQLite del ejemplo. La comparación confirmó que se conservó la configuración previa.
- El ensayo local de Wrangler 4.114.0 empaquetó las dos clases Remote y la exportación por defecto. La sesión OAuth caducó y los dos intentos de renovación agotaron la espera del consentimiento en el navegador. Pendientes de verificación el plan Workers Free, la versión publicada y sus respuestas. Los tamaños y las exportaciones figuran en `TEST-RESULTS.md`.

- `npm.cmd run check` terminó con código 0. Pasaron 291 archivos y 6.384 pruebas. Se omitieron un archivo y 14 pruebas.

### 2026-11-25 — Codex — LA-078 completada en producción

- Con autorización expresa de Daniel se aplicaron las migraciones 0004, 0009 y 0010 al destino de producción confirmado. La transacción comprobó las colisiones y los 37 controles antes de confirmar. Una segunda llamada verificó los 37 controles después de la confirmación.
- El historial contiene la entrada `luxy_remote_0004_0009_0010`, versión `20261125122433`. El inventario y la verificación de las cinco tablas con RLS, tres funciones y la secuencia constan en `TEST-RESULTS.md`.
- En la comprobación previa de LA-079, `/health` respondió 200 y `configured=true`, pero omitió ambos indicadores Remote. El script terminó con código 1 antes de probar las tres rutas. La comprobación local de TOML encontró los dos bindings y los dos tags SQLite sólo en el ejemplo. Quedan por verificar la versión del endpoint y la configuración desplegada.
- F8-REMOTE-001.4.2 sigue bloqueada hasta comprobar el gateway (LA-079) y la sesión atendida entre los dos Windows (LA-081). Daniel tiene pendiente D-119.
- `npm.cmd run check` terminó con código 0. Pasaron 291 archivos y 6.384 pruebas. Se omitieron un archivo y 14 pruebas.

### 2026-11-25 — Codex — LA-078 — pasos 1 a 3 completados en ensayo

- Con autorización de Daniel, Codex aplicó 0004, 0009 y 0010 en la base de ensayo. Quedaron registradas las tres migraciones. Pasaron los 37 controles de catálogo y permisos y ambos órdenes de confirmación como `service_role`.
- Un permiso temporal de lectura a `anon` sobre `remote_devices` hizo fallar exactamente su control. Tras `rollback` volvieron a pasar los 37. La prueba de emparejamiento dejó cero dispositivos y cero códigos. Detalle en `TEST-RESULTS.md`.
- El paso 4 en producción corresponde a Daniel. A continuación quedan la comprobación del gateway en LA-079 y la aceptación en los dos Windows en LA-081. F8-REMOTE-001.4.2 sigue bloqueada.
- `npm.cmd run check` terminó con código 0. Pasaron 291 archivos y 6.384 pruebas. Se omitieron un archivo y 14 pruebas.

### 2026-11-25 — Codex — LA-078 — inventario previo a la prueba atendida

- Daniel comprobó con dos SELECT que los objetos de Remote buscados en el esquema público del destino real están ausentes. Se actualizaron la guía Remote, LA-078 y los documentos de continuidad. Daniel creó `luxy-remote-ensayo`. Sigue la consulta de catálogo en esa base, después las migraciones de ensayo, los permisos y ambos órdenes de emparejamiento. Las migraciones corresponden a Daniel.
- `npm.cmd run check` terminó con código 0. Pasaron 6.384 pruebas y se omitieron 14. Detalle en `TEST-RESULTS.md`.

### 2026-11-25 — Codex — F8-REMOTE-001.4.2 y .5 — prueba atendida e inventario de LA-087

- Registrados en `LOCAL-ACTIONS.md` los datos que Daniel comprobó en Windows y en las pantallas del router. El manual de la placa identifica los ajustes de encendido que faltan por verificar. La prueba de arranque requiere que Daniel esté en casa y disponga de un emisor. En LA-078 se distingue la consulta de catálogo del proyecto real `luxy-studio-test`, identificado en D-110, del ensayo en una base de pruebas independiente. Se aclaró en LA-081 dónde ejecutar el visor extraído del ZIP. D-119 sigue pendiente.
- Los dos ZIP pasaron CRC y SHA-256. El visor distribuido arrancó desde la carpeta extraída y sirvió los cuatro recursos comprobados en loopback. Evidencia en `TEST-RESULTS.md`.
- `npm.cmd run check` terminó con código 0. Pasaron 291 archivos y 6.384 pruebas. Se omitieron un archivo y 14 pruebas.

### 2026-11-25 — Codex — F8-REMOTE-001.5 — investigación previa a D-119

- Se documentan el encendido previo del PC, las rutas IPv6 e IPv4, el anuncio de dirección y la elección de un repetidor propio disponible. La propuesta descarta el vídeo en el gateway gratuito por falta de autorización contractual confirmada. Fuentes y criterios de aceptación en `docs/CONTINUAR-LUXY-REMOTE.md`. El siguiente paso físico de Daniel está en LA-087. D-119 permanece pendiente de aprobación.
- `npm.cmd run check` pasó con 6.384 pruebas aprobadas y 14 omitidas. Se comprobó la sintaxis de los siete comandos del inventario con Windows PowerShell 5.1.

### 2026-11-25 — Codex — F8-REMOTE-001.5 — LA-080 completada

- Daniel comprobó desde el PC de casa que la IPv4 pública del router coincide con la IPv4 de salida observada por el gateway propio. El resultado figura por categoría en `LOCAL-ACTIONS.md` y `TEST-RESULTS.md`. Con LA-084 y LA-080 entregadas, la ubicación y el transporte del repetidor se proponen a Daniel en D-119. La aprobación y la prueba de entrada desde otra red siguen pendientes.
- `npm.cmd run check` pasó con 6.384 pruebas aprobadas y 14 omitidas.

### 2026-11-25 — Codex — F8-REMOTE-001.5 — IPv6 comprobada en LA-080

- Daniel obtuvo `0` direcciones IPv6 globales en estado `Preferred` en Ethernet en el PC de casa. El comando reproducible y su resultado constan en `LOCAL-ACTIONS.md` y `TEST-RESULTS.md`. `CURRENT-TASK.md` deja pendiente para D-119 la consulta a la operadora sobre IPv4.
- `npm.cmd run check` pasó con 6.384 pruebas aprobadas y 14 omitidas.

### 2026-11-24 — Codex — F8-REMOTE-001 — inventario de LA-084 completado

- Daniel comprobó Windows 11 Pro x64, compilación 22631, y los estados de suspensión del PC de casa. Los resultados y comandos figuran en `LOCAL-ACTIONS.md` y `TEST-RESULTS.md`. Los documentos de continuidad identifican el paquete x64 para el host. D-119 sigue pendiente de los resultados de red en LA-080 y de la decisión de Daniel.
- `npm.cmd run check` terminó con código 0. Pasaron 6.384 pruebas y quedaron 14 omitidas.

### 2026-11-24 — Codex — F8-REMOTE-001.6.2 — LA-085 completada

- Daniel completó LA-085 en Chrome con Windows Hello. El diagnóstico confirmó la firma y detectó la cancelación de otro intento. Al repetir inmediatamente después de una verificación válida, Windows le pidió de nuevo el PIN. Queda registrada la prueba personal en `LOCAL-ACTIONS.md` y `TEST-RESULTS.md`. El siguiente paso para acreditar el portátil ante el host es LA-086 tras el emparejamiento de LA-081. Para decidir D-119 quedan LA-084 y LA-080 en casa.
- `npm.cmd run check` terminó con código 0 y 6.384 pruebas aprobadas. La fase 8 sigue en curso.

### 2026-11-24 — Codex — F8-REMOTE-001.6.2.7 — done

- El diagnóstico permite elegir «Usar Windows Hello en este equipo». La verificación posterior pide la credencial integrada elegida. Si Windows Hello no está disponible o se cancela el cuadro, muestra el resultado y permite reintentar.
- Pasaron las 10 pruebas de interfaz y las 3 del servidor. Las pruebas detectaron los 10 cambios defectuosos introducidos sobre copias en memoria. También pasaron las comprobaciones de formato, ESLint y TypeScript estricto.
- Siguiente paso en LA-085. Daniel cancela un intento, completa el siguiente y repite inmediatamente. Anota qué solicitó Windows y qué verificó el diagnóstico en cada ocasión.

### 2026-11-24 — Codex — F8-REMOTE-001.6.2.7 — in_progress

- Daniel quiere probar el autenticador integrado de Windows sin llave USB. La consulta de Windows devolvió `S_OK` y `TRUE` para la disponibilidad del autenticador de plataforma con verificación de usuario. Se ajusta el diagnóstico de LA-085 para que Daniel pueda cancelar un intento, completar otro y observar si Windows vuelve a pedir su PIN o biometría.

### 2026-11-24 — Codex — F8-REMOTE-001.6.2.6 — done

- Protocolo firmado de petición de reto, bandeja de revisión para administradores acreditados, seguimiento en el visor y un buzón por par y finalidad en el gateway existente. Se retrasa la publicación en pruebas para comprobar que cancelar un aviso evita que reaparezca y conserva las solicitudes ajenas. El acuse de lectura está ligado al documento firmado.
- `npm run check` aprobó 6.374 pruebas y omitió 14. El circuito completo de workerd cursó 51 peticiones firmadas sin red externa. Se probaron visor en Chromium, host en proceso y empaquetado x64. Quedan preparados y comprobados los dos ZIP y sus SHA-256 para LA-081. La regresión del corte midió 44,974 s en el peor caso del host y 45,014 s en Electron. TEST-RESULTS.md detalla alcance y mutaciones.
- Siguiente paso exacto: Daniel devuelve el resultado de LA-085 en el portátil y los datos de LA-080 y LA-084 desde casa. Para probar el tramo atendido completa LA-078, LA-079 y LA-081 en ese orden. D-119 sigue pendiente de decisión. LA-086 comprueba el alta del aparato real. La ejecución operativa desde otro aparato y la aceptación en la consola bloqueada siguen pendientes.

### 2026-11-24 — Codex — F8-REMOTE-001.6.2.5 — done

- El ensayo reproduce las órdenes de corte y revocación contra el host atendido. El host revalida los anclajes y la vigencia antes del efecto y firma un recibo ligado a la orden. La bandeja y el ensayo comparten la lógica que veta y revoca un aparato.
- `npm.cmd run test:remote-admin` y `npm run check` pasaron. Se observaron la caducidad justo antes del efecto, la pérdida de un acuse, el reintento y el aislamiento de un segundo par. El factor y el transporte son de prueba. No se habilitó un receptor de órdenes operativas. Siguiente paso de aceptación en LA-085 y LA-086.

### 2026-11-24 — Codex — F8-REMOTE-001.6.2.5 y .6.2.6 — in_progress

- Comprobar con dos pares que una orden administrativa autenticada corta exclusivamente su sesión objetivo, y que una revocación produce un veto persistente y un resultado firmado. Conectar por separado la solicitud previa de reto entre visor y bandeja. Se comprobará la pérdida de red y se distinguirá el acuse de lectura de una operación aplicada. El factor físico sigue pendiente de LA-085.

### 2026-11-24 — Codex — F8-REMOTE-001.6.2.4 — done

- Buzón propio de alta por par. Visor, bandeja y gateway tramitan oferta y respuesta con claves efímeras. La respuesta del factor sólo se descifra en el host. En el visor, un reintento tras pérdida del acuse envía el mismo sobre cifrado. El host exige confirmación local antes de guardar la credencial.
- Se probaron el recorrido con dos Durable Objects en workerd, las firmas en Chromium y la interoperabilidad criptográfica con OpenSSL. Detectadas 67 mutaciones. Las acciones en los dos equipos están en LA-086 y la configuración del gateway en LA-079. La comprobación del gesto físico sigue en LA-085.

### 2026-11-24 — Codex — F8-REMOTE-001.6.2.3 — done

- Alta manual de una credencial de corte mediante el visor emparejado y confirmación en la bandeja. Dos firmas, reto de un uso, máximo de dos minutos y comprobación del par al guardar. El host cifra el registro local y permite retirarlo. El alta conserva los permisos de acceso del par.
- Se ejercitaron la biblioteca, el recorrido del visor y el almacenamiento del host. Las pruebas detectaron 42 mutaciones. La interacción con el factor elegido por Daniel queda en LA-085 y el recorrido en los dos equipos en LA-086.

### 2026-11-24 — Codex — F8-REMOTE-001.6.2.4 — in_progress

- Integrar la entrega del reto de alta y la recogida de la respuesta en el host y en el visor. El gateway propio conservará temporalmente una oferta pública y una respuesta cifrada por par. Se comprobarán caducidad, cancelación, aislamiento y reintentos con el runtime local. La autorización seguirá necesitando la aceptación local de Daniel.

### 2026-11-24 — Codex — F8-REMOTE-001.6.2.2 — done

- El host firma al cortar desde el indicador. El historial permite copiar el comprobante aunque el gateway esté desconectado. El visor comprueba la identidad y muestra por separado captura y liberación de entrada. Se aíslan los perfiles del host por origen y se rechaza el aparato número 65 antes de iniciar la invitación.
- Comprobaciones de Electron, visor y firma, incluidas 32 mutaciones detectadas. La recepción de una orden administrativa desde otro aparato sigue pendiente. LA-081 recoge el resultado físico del corte. Detalles en TEST-RESULTS.md.

### 2026-11-24 — Codex — F8-REMOTE-001.6.2.3 — in_progress

- El diagnóstico de LA-085 mide la interacción del autenticador. Se puede integrar por separado el alta de un factor para corte o revocación. Se usarán la bandeja del host, el visor emparejado y la biblioteca de verificación compartida. Confirmación explícita en el host, caducidad y retirada del rol. La prueba con el aparato de Daniel sigue pendiente.

### 2026-11-24 — Codex — F8-REMOTE-001.4.1.1 — done

- El visor de control admite texto compuesto, teclado virtual y AltGr. La composición queda local hasta el envío, y pausa o cierre vacían el campo. Se documentó la prueba por USB con Android y el origen necesario en el controlador.
- Pruebas de entrada y composición, ejecución del visor en Chromium y retirada aislada de 12 protecciones. F6 llevó el foco a Desconectar. Las 12 mutaciones fallaron y al restaurar el código todas las pruebas enfocadas pasaron. Queda la aceptación física de LA-081 y LA-082.

### 2026-11-24 — Codex — F8-REMOTE-001.3.1 — done

- Archivos: migración 0010, comprobaciones de catálogos y órdenes de confirmación en `supabase/checks`, prueba estructural de permisos, comprobación del gateway para PowerShell, guía y acciones LA-078/079/081.
- Comandos: `npm run check`, pruebas de migraciones con nueve mutaciones y ejecución local de la comprobación de LA-079 contra workerd. Resultado: 6.114 pruebas pasaron y 14 quedaron omitidas, más cuatro respuestas incorrectas rechazadas por el comprobador y la configuración incompleta detectada. Detalle en TEST-RESULTS.md.
- Siguiente paso: Daniel valida el SQL en el proyecto de pruebas con LA-078. Tras verificar el destino, puede desplegar y comprobar la ruta en LA-079. D-119 y el factor físico mantienen sus dependencias.

### 2026-11-24 — Codex — F8-REMOTE-001.3.1, .4.1.1 y .6.2.2 — in_progress

- Base local `1c1d5d4`, última decisión D-118 y última acción LA-085. Daniel autoriza completar las partes independientes de los equipos físicos, del factor y de la elección de repetidor.
- Revisar permisos efectivos de los objetos Remote, resolver la entrada de texto compuesto en el visor y verificar el origen del resultado de un corte. Probar cada entrega con su consumidor y retirar las protecciones en copias de prueba. Aplicar las migraciones y desplegar corresponde a Daniel.

### 2026-11-24 — Codex — F8-REMOTE-001.6.2.1 — done

- Archivos: receptor atendido, despachador de entrada, host e historial local con sus pruebas. En remote-crypto se incorporó el diagnóstico ejecutable de órdenes administrativas y se reutilizó la verificación de WebAuthn. Se actualizaron los documentos de continuidad y el modelo de amenazas.
- Comandos: `npm run check`, `npm.cmd run diagnose:admin-intent --workspace @luxy/remote-crypto`, repetición con workerd y prueba del paquete x64 con Electron local. Las cifras y límites están en TEST-RESULTS.md.
- Resultado: una orden local de una sesión anterior conserva la actual. El historial distingue veto, estado de captura, reintento de liberación y confirmación en el registro del gateway. En el ensayo de firmas se rechazaron la reutilización, el cambio de objetivo y la pérdida del rol. Las pruebas detectaron 33 mutaciones (20 de órdenes, 12 de historial y una del botón). El factor del diagnóstico se simuló en memoria.
- Siguiente paso exacto: Daniel completa LA-085 en el portátil y LA-080 y LA-084 en el PC de casa. La aceptación atendida entre Windows se recoge en .4.2. Quedan el alta con el factor real, el buzón administrativo y el servicio para consola bloqueada o recién arrancada. D-119 sigue en espera.

### 2026-11-24 — Codex — F8-REMOTE-001.6.1.1 — done

- Archivos: D-118 y documentos de continuidad, modelo de amenazas, transporte de señalización, Worker y sala, host atendido, capturador de Electron y backend de entrada de Windows con sus pruebas.
- Comandos: `npm run check` sobre la copia del índice, prueba de empaquetado tras compilar y ensayos locales de revocación con workerd y vídeo WebRTC en Electron. El check terminó con código 0. Cinco comprobaciones del bundle que faltaba al inicio pasaron después de generarlo. Cifras completas en TEST-RESULTS.md.
- Resultado: el permiso dura 45 s desde el comienzo de la comprobación. El host revocado cortó en 28,636 s y el proceso de captura paró por sí mismo en 45,028 s. Las pruebas detectaron 36 mutaciones. La confirmación física de una liberación requiere que Windows acepte el envío.
- Siguiente paso: completar la comprobación local de órdenes y el historial en .6.2.1. D-119 espera LA-080/084. La prueba de dos Windows y la del factor personal siguen pendientes.

### 2026-11-24 — Codex — F8-REMOTE-001.6.2.1 — in_progress

- Comprobar que el botón de una sesión anterior no corta la nueva. Ejercitar órdenes para un único host, administrador, aparato y operación con claves de prueba. La interacción con el autenticador de Daniel queda en LA-085.

### 2026-11-24 — Codex — F8-REMOTE-001.6.1.1 — in_progress

- Corregir el corte observado a los 77,765 s. Daniel exige menos de 60 s desde la última autorización y una prueba en el borde. Comprobar también la pérdida de respuesta durante la renovación.

### 2026-11-24 — Codex — F8-REMOTE-001.6.1 — done

- Archivos modificados: registros de continuidad, D-118, ADR 0005, modelo de amenazas, guías Remote y Cloudflare, protocolo de sesión, verificador WebAuthn y su diagnóstico, bandeja, historial, entrada de Windows, señalización del gateway, visor y pruebas.
- Comandos: `npm run check`, suites focalizadas de Vitest, comprobaciones de mutaciones en copias aisladas, ensayo en workerd, sonda de sólo lectura en Electron y solicitud HTTP al diagnóstico por loopback.
- Resultado: `npm run check` terminó con código 0. Lint, tipos y compilación correctos. Vitest: 274 archivos aprobados y uno omitido, 6.050 pruebas aprobadas y 14 omitidas. El host atendido exige una decisión nueva aunque los datos antiguos marquen acceso desatendido. Se contrastaron ambas revocaciones, también el caso de ticket expedido antes de la baja. Se detectaron las 90 mutaciones definitivas. Desglose en TEST-RESULTS.md.
- Decisiones y riesgos: D-118 aprobada, D-119 en espera. La base y el WebSocket no cambian de forma atómica. El registro local conserva 128 eventos y un apagado abrupto puede dejar una sesión sin cierre. El usuario de Windows puede borrar el historial. El diagnóstico verifica una credencial aislada y no acredita un nuevo PIN real por intento.
- Siguiente paso exacto: LA-085 en el portátil y LA-080/LA-084 en el PC de casa. Quedan sin implementar el alta para administrar otros pares, el corte remoto por un tercero y el servicio para antes del inicio de sesión. La aceptación de .4.2 continúa en LA-081.

### 2026-11-24 — Codex — F8-REMOTE-001.6.1 — comprobación del corte en curso

- En el primer ensayo con workerd, la baja en el gateway impidió emitir más tickets y un ticket previo aún abrió un extremo aislado. El host atendido que seguía conectado liberó la entrada aproximadamente 78 segundos después, al fallar la renovación. La revocación desde la bandeja libera localmente antes de esperar al gateway.
- Se incorpora la comprobación del par en el canje del WebSocket y la consulta firmada de aparatos desde la bandeja. La prueba conserva otro par para comprobar el aislamiento. D-119 sigue en espera.
- Siguiente paso exacto: repetir el ensayo del ticket anterior, retirar las protecciones de una en una y ejecutar `npm run check` antes del commit local.

### 2026-11-24 — Codex — F8-REMOTE-001.6.1 — in_progress

- D-118 aprobada. Desde `9ff4556`, se actualizan decisiones, ADR 0005, modelo de amenazas y continuidad. Se comprueban las barreras del protocolo y del host de usuario y qué acredita el segundo factor en local. D-119 espera LA-080 y LA-084.
- Comandos de partida: `git log -5 --oneline`, `git status --short` y lectura de D y LA. Árbol limpio, D-117 y LA-084 las últimas. La marca histórica `unattended` aún podía saltarse la decisión en la máquina de estados.
- Siguiente paso exacto: verificar las barreras con pruebas y mutaciones, contrastar los resultados y registrar la aceptación pendiente en el PC de casa.

### 2026-11-24 — Codex — F8-REMOTE-001.4 y F8-REMOTE-001.4.2 — blocked

- Estado registrado en `CURRENT-TASK.md`, `PROJECT-STATE.md` y `LOCAL-ACTIONS.md`. La prueba física necesita las migraciones de LA-078, el despliegue de LA-079 y ambos Windows en LA-081. El ensayo de laboratorio de .4.1 queda entregado.
- Siguiente paso exacto: Daniel devuelve los resultados de LA-084 y LA-080. Tras preparar SQL y gateway, registra vídeo, entrada, escalas y corte desde el PC de casa en LA-081.

### 2026-11-24 — Codex — F8-REMOTE-001.4.1 — done

- Archivos: visor `remote-web`, pruebas del visor y del servidor local, orquestador del host, indicador, renderer de captura, contrato IPC, configuración de build, guía Remote y documentos de continuidad.
- Decisiones y riesgo: se aplican D-116 y D-117 al control atendido. La cobertura de monitores físicos, DPI mixto y teclado depende de LA-081.
- Empaquetado: El empaquetado x64 con `electron-builder --win --x64 --dir --publish never` en el repositorio, con Electron local y sin descarga ni firma, produjo `win-unpacked`. Una sonda en Electron 43.2 resolvió las trece importaciones externas y cargó el módulo de entrada Koffi (`sizeof('uint32_t') === 4`). El agente y el preload de captura estaban en el paquete. Una copia de trabajo temporal con dependencias enlazadas había dado un falso negativo de Koffi. Quedan por probar el instalador y la entrada en el PC físico.

- Resultado y pruebas: npm run check completo: 268 archivos en verde y uno omitido, 5934 pruebas en verde y 14 omitidas. Build de producción y prueba HTTP real de HTML, JS, CSS, política de contenido y configuración en loopback. Renderers reales de captura y visor, SessionHost, InputDispatcher y sala workerd: cuatro y tres fotogramas de dos pantallas sintéticas en dos ensayos, cambio sin renegociar, clic y liberación en el centro de la segunda. La identidad del visor recuperó su clave privada no extraíble desde IndexedDB. PostgREST, consentimiento, puente de captura y backend de entrada eran de prueba. Ocho mutaciones del visor, una de monitores y tres del aviso hicieron fallar al menos una prueba cada una. Los dos ordenadores físicos y DPI mixto figuran en LA-081; edición del host, en LA-084.
- Siguiente paso exacto: Daniel comprueba edición y red del PC de casa en LA-084 y LA-080, y completa LA-078, LA-079 y LA-081 para cerrar .4.2.

### 2026-11-24 — Codex — F8-REMOTE-001.4 — in_progress

- Resultado y pruebas: Integración del visor y los monitores, .4.1. La aceptación física de .4.2 precisa el PC de casa y se registra por separado en LA-081.
- Siguiente paso exacto: ejecutar el visor y preparar la prueba de los dos Windows.

### 2026-11-24 — Codex — F8-REMOTE-001.3 — done

- Resultado y pruebas: npm run check completo: 262 archivos pasaron y uno omitido, 5907 pruebas verdes y 14 omitidas. Un primer lint del refuerzo detectó un import de tipo, corregido. Workerd local aisló dos parejas, denegó un tercero y rechazó el ticket reutilizado. Cerrar sólo el WebSocket del host llegó al otro cliente en 10,216 s, sin afectar a la segunda pareja. PostgREST simulado. Retirar 25 defensas de gateway/transporte y cinco de consentimiento/captura hizo fallar pruebas; el caso del autor del sobre necesitó una aserción adicional. Otras once regresiones fallaron con el host anterior y pasaron con el corregido. Producción pendiente de LA-078 y LA-079.
- Siguiente paso exacto: integrar el visor y comprobar el recorrido de .4.

### 2026-11-24 — Codex — F8-REMOTE-001.3 — in_progress

- Resultado y pruebas: Implementación de la señalización privada mediante WebSocket y sala propia en el gateway. Sólo SDP, negociación y candidatos ICE. Se conecta a la bandeja del host atendido.
- Siguiente paso exacto: validar tickets de un uso, aislamiento y cierre de sesión.

### 2026-11-24 — Codex — F8-REMOTE-001.2 — done

- Resultado y pruebas: npm run check, salida 0. 257 archivos en verde y uno omitido, 5877 pruebas en verde y 14 omitidas. Las 16 mutaciones de defensas fallaron: 7 de firma, identidad y ciclo de emparejamiento y 9 de la estructura SQL. La suite enfocada pasó 288 pruebas en 14 archivos. El SQL de 0009 queda sin aplicar ni ejecutar en PostgreSQL (LA-078).
- Siguiente paso exacto: conectar el host al gateway de señalización propio (.3).

### 2026-11-24 — Codex — F8-REMOTE-001.2 — in_progress

- Resultado y pruebas: Se ha comprobado que el host fijaba Android y perdía la clave si confirmaba antes que el controlador. Se revisan firma P-256, protocolo, persistencia, gateway y sus pruebas.
- Siguiente paso exacto: probar ambos órdenes y el rechazo de sustituciones.

### 2026-11-24 — Codex — F8-REMOTE-001.1 — done

- Resultado y pruebas: npm run check completo, salida 0. 256 archivos pasaron y uno se omitió, 5857 pruebas en verde y 14 omitidas. Lint, tipos y build correctos. Comparados los párrafos de worktrees y sus CRLF. No se probó acceso remoto.
- Siguiente paso exacto: abrir el subpaso .2 de identidad y emparejamiento.

### 2026-11-24 — Codex — F8-REMOTE-001.1 — Continuidad de Remote

- Estado anterior y objetivo: Fase 8 pausada, reanudada por Daniel en main.
- Archivos leídos: encargo, reglas, continuidad, ADR, modelo de amenazas y fuentes Remote.
- Archivos modificados: guía Remote, plan, decisiones, estado, tarea, acciones locales, registros y las dos guías del repositorio.
- Comandos y resultado real: git log, git status, git ls-files --eol y comprobación de ambos encabezados. Base 6e1426b, últimas D-115 y LA-077.
- Cambio: párrafo aprobado por Daniel copiado bajo los dos encabezados, idéntico en ambos, sin duplicados y con CRLF.
- Decisiones: D-116 y D-117 aceptadas. Repetidor y mecanismo desatendido en estudio.
- Aclaración de Daniel: el portátil es Home; comprobar el host de casa en LA-084. Señalización propia del gateway. LA-080 comprueba la red doméstica.
- Pruebas y estado nuevo: documentación actualizada, pendiente del check completo.
- Siguiente paso exacto: validar y abrir .2.

### 2026-11-09 — Claude — `CLI-SESION-001`: iniciar sesión en Claude Code y Codex desde Luxy (`D-115`)

- Estado anterior: Claude fallaba en Privado con `motivoFallo: auth` y Codex
  con un error; arreglarlo exigía pedírselo a un agente.
- Objetivo: «desde Luxy ha de poderse loguear a ambas plataformas», y releer
  modelos y razonamiento cuando los CLI se actualicen.
- Causa demostrada: Claude, una `ANTHROPIC_API_KEY` (token de la app de
  escritorio) en el `env` de `~/.claude/settings.json` y en las variables
  de usuario, que el CLI lee aunque Luxy recorte el entorno, y ninguna sesión
  de la suscripción. Codex, un modelo en `config.toml` que el servidor
  rechaza para cuentas de ChatGPT. Detalle en el bloque de
  `CURRENT-TASK.md`.
- Archivos leídos: `process.ts`, `detect.ts`, `agent.ts`,
  `runtime/host.ts`, `runtime/host-entry.ts`, `providers/claude.ts`,
  `providers/codex.ts`, `host-protocol.ts`, `agent-controller.ts`,
  `ipc/handlers.ts`, `channels.ts`, `ipc.ts`, `preload/index.ts`,
  `Overview.tsx`, `Vault.tsx`, `useVault.ts`, `model-selection.ts`.
- Archivos modificados: los de los pasos 1 a 3 del bloque, más `styles.css`
  (`.stack`), `Overview.tsx`, los mensajes de sesión de `claude.ts`,
  `codex.ts` y `agent.ts`, y `DECISIONS.md` (`D-115`).
- Comandos: `claude auth status --json` con el entorno de Luxy (antes y
  después), `codex exec` real en solo lectura (antes: rechazo del modelo;
  después: «ok»), `claude auth login --claudeai` con tuberías (pide pegar un
  código; parado antes de pegar), `codex debug models`, `tsc -b`,
  `vitest` por archivo y dos `npm run check`.
- Resultado real: en el equipo, clave quitada (con copia) y modelo de Codex
  cambiado, con el sí de Daniel. En el código, todo lo de `D-115`.
- Pruebas: ver `TEST-RESULTS.md`, 2026-11-09.
- Decisiones: `D-115`. El comentario de `model-selection.ts` que decía que
  `codex debug models` «miente» se corrige: lista lo que la versión instalada
  sabe usar.
- Riesgos o límites: el `authMethod` de la suscripción no se ha visto; el
  inicio de sesión de Codex sin consola no se ha lanzado; Studio y Telegram no
  llevan `failureReason` y solo cambian el texto.
- Estado nuevo: `blocked`, a la espera de `LA-077`.
- Siguiente paso exacto: `LA-077`.

### 2026-10-22 — Claude — `CONV-MEMORIA-001.7`: gateway desplegado (`LA-075`) y Luxy reconstruida

- Estado anterior: rama unida a `main` (`59ed490`); `LA-075` esperaba la
  autorización de Daniel.
- Autorización de Daniel (22/10): «Sí, despliega el gateway (LA-075) y
  reconstruye Luxy para que pueda probarlo».
- Antes de tocar nada: Luxy abierta (PID 22816, desde las 11:45) con la
  versión anterior, sin trabajo en curso (último trabajo terminado a las 10:07
  UTC en `luxy.log`) y con la bóveda cerrada. El Codex que trabajaba era el de
  `REV-CODEX-001`, en `C:\LuxyRevision`, fuera del repositorio.
- Hecho: `npm run build` en `main`, terminado sin errores; `studio-chat` está
  en `apps/desktop/out/agent/host-entry.js` y los dos campos en `dist` del
  gateway. Después, los pasos de `deploy-gateway.bat` uno a uno, porque el
  `.bat` espera a que alguien escriba `DESPLEGAR`: `wrangler whoami` con
  sesión, la prueba sin desplegar y `wrangler deploy --keep-vars` con la
  plantilla copiada a `.wrangler-manual.toml`, borrada al terminar.
- Resultado: subida de 609,58 KiB, versión
  `bc69f4e0-c988-4c3c-a176-38d242729f37`, con el cron `*/1 * * * *`
  conservado. Ni migraciones ni secretos.
- Hallazgo: la prueba sin desplegar reescribió el `README.md` de
  `apps/gateway/.wrangler/manual-dry-run`, pero el `index.js` siguió siendo
  el del 07/10, sin `conversationRecall` ni `firstOutputMs`. Repetida en una
  carpeta vacía del scratchpad, el paquete llevaba los dos campos y pesaba
  609,6 KiB, lo mismo que la subida.
- Reapertura: Daniel cerró Luxy desde la bandeja y se abrió la nueva con
  `Win32_Process.Create` (PID 29516, `Create: 0`, ventana «Luxy»). En
  `studio.log`, `agente listo` con la compilación `203072ed6a3c@2026-10-22T14:02`;
  en `luxy.log`, `ollama` entre los proveedores y `gateway accesible`. La
  petición directa a `/health` no se hizo: el permiso de la consola la denegó.
  Que la tarjeta y la lista se comporten como deben lo dirá `LA-076`.
- Estado nuevo: `LA-075` `done`; `blocked` por `LA-076`, de Daniel.
- Siguiente paso exacto: el de `CURRENT-TASK.md`.

### 2026-10-22 — Claude — `CONV-MEMORIA-001.7`: renumerado, rebasado sobre `2760d3b` y unido a `main`

- Estado anterior: la rama, commiteada y rebasada sobre `fe575c6`, esperaba a
  que otra sesión dejara `main` limpio. Esa sesión commiteó
  `F42-HERRAMIENTAS-HTTP-001` (8 commits hasta `2760d3b`), y con él su propia
  `D-113`, `LA-073` y `LA-074`.
- Decisión de Daniel (22/10): «Renumera las tuyas (D-114, LA-075, LA-076) con
  su línea «Antes», rebasa sobre main y únelo». Por la regla de `CLAUDE.md` le
  correspondía el número a la de la rama (commit de las 16:29 del 21/10 frente
  a las 17:54 de la de `main`), pero las de `main` ya se citaban en
  `CLAUDE.md`, en el código y en el trabajo de otra sesión.
- Hecho: renumeradas en la rama las 31 apariciones (`D-113`→`D-114`,
  `LA-073`→`LA-075`, `LA-074`→`LA-076`) salvo la cita literal de Daniel, con
  su línea «Antes» en `D-114`, `LA-075` y `LA-076`; los commits de la rama,
  juntados en uno; rebase sobre `2760d3b`. Conflictos: la lista de imports de
  `job-runner.ts` (se conservan los dos lados) y un bloque en cada uno de
  `CHANGELOG-WORK.md`, `CURRENT-TASK.md`, `DECISIONS.md`, `LOCAL-ACTIONS.md`,
  `PROJECT-STATE.md` y `TEST-RESULTS.md` (los dos lados enteros; el punto 15 de
  la cabecera de `CURRENT-TASK.md` es el de `F42` y el 16 el de esta tarea).
- Revisión adversaria de la unión, tres revisores y un verificador por
  hallazgo: no se perdió ni cambió nada de `main` (las 152 líneas que quita la
  rama son las mismas que quitaba sobre `fe575c6`), lo de la rama está entero,
  y sin choques de comportamiento entre los dos trabajos. Tres hallazgos
  menores, todos de documentos y corregidos: una línea en blanco de más en
  `LOCAL-ACTIONS.md`, `CURRENT-TASK.md` y una frase de este registro con el
  estado o el número de antes, y `PROJECT-STATE.md` diciendo que faltaba
  aprobar `D-114`.
- Pruebas: `npm run check` sobre el resultado, en verde (`TEST-RESULTS.md`).
- Estado nuevo: unido a `main`; `blocked` por `LA-075` y `LA-076`, de Daniel.
- Siguiente paso exacto: el de `CURRENT-TASK.md`.

### 2026-10-22 — Claude — `F42-HERRAMIENTAS-HTTP-001` `B12` a `B14`: el corte, los límites y el tope por modelo

- `B12`: en LUX-BA54, `minimax-m3.1-flash` gastó los 8192 tokens razonando,
  se cortó antes de pedir `write_file` y el bucle tomó el anuncio por la
  respuesta final: «Completado» sin archivos. Ahora una vuelta cortada
  (`finish_reason: length`, o un consumo que llega al tope sin final o sin
  nada visible) para el bucle sin ejecutar lo pedido a medias
  (`agentic-loop.ts`, `http-provider.ts`). Los límites de Luxy llevan su tipo
  (`ToolLimitError.kind`, `LoopLimitKind`) y su cifra. `runJob` compara la
  huella de la carpeta de antes y de después (`worktreeFingerprint`,
  `git.ts`): sin cambios de este trabajo, fallido; con cambios, completado
  con el aviso delante (`outputCapText`, `limitStopText`).
- `B13`: en LUX-U7UG se paró a las 40 herramientas con la web a medias.
  «Límite de herramientas por trabajo» por modelo, con «Sin límite»
  (`modelToolSteps`, `sampling.ts`, `http-provider-config.ts`, `Config.tsx`,
  `limitsWithToolSteps` en `job-runner.ts`).
- `B14`: el detalle de un trabajo tenía dos «Abrir carpeta»; queda el de
  arriba (`Studio.tsx`).
- Revisión en tres rondas y verificación final, por workflows; todo lo
  confirmado, corregido. La huella de la carpeta pasó por tres versiones: el
  texto del diff (lo cortaba el tope de salida de `runProcess`), la lista de
  `git status` (pasaba por `redact()`) y, la buena, `git write-tree` sobre una
  copia del índice.
- Con `agentic-loop.ts` y `http-provider.ts` de `HEAD`, 13 de las pruebas
  nuevas fallan (4 del bucle y 9 del proveedor); con los nuevos, pasan. Las
  21 de `job-runner-corte.test.ts` usan funciones que no existían.
- Check completo en verde; números en `TEST-RESULTS.md`.
- Siguiente paso exacto: `LA-074`, de Daniel.

### 2026-10-22 — Claude — `F42-HERRAMIENTAS-HTTP-001` `B10` y `B11`: la ficha de fábrica y los eventos repetidos

- `B10`, decidido por Daniel sobre el apunte de la sesión A: una entrada de
  `providers.http` sin marca ya no hereda la ficha de fábrica.
  `HttpApiProvider.toolProtocolFor` contesta `null` sin marca, salvo con
  `catalogTools`, que solo pone `familyProviderConfig`; `toolContractFor` no
  mira la ficha ante un `null`. En su configuración (leída sin claves)
  ninguna entrada usaba un nombre del catálogo: no le cambia nada hoy.
- `B11`: en LUX-GKED la respuesta final salía dos veces en Eventos. Causa
  vista en el código: `readStream` manda avisos acumulados (cada 400 letras
  nuevas, el texto entero hasta ahí, y al final otra vez entero), y Studio
  pintaba cada uno en su línea. `visibleStudioEvents` esconde el aviso que es
  el principio del siguiente; el agente no cambia, porque la vista previa de
  Conversaciones usa el último aviso tal cual.
- Pruebas nuevas en `job-runner-agentic.test.ts`,
  `job-runner-sin-herramientas.test.ts`, `agent.test.ts` y
  `studio-detail.test.ts`. Con el proveedor anterior, «una entrada de
  providers.http sin marca no hereda la ficha de fábrica» falla.
- Check completo en verde; números en `TEST-RESULTS.md`.
- Siguiente paso exacto: ninguno en esta tarea.

### 2026-10-22 — Claude — `F42-HERRAMIENTAS-HTTP-001`: `LA-073` hecha y `B9`, continuar con su proveedor

- `LA-073`, de Daniel: el corte de Studio funcionó (LUX-NARG); con
  `minimax-m3.1-flash` en nativas, LUX-LFWE completó la tarea con 6 llamadas
  y 8 herramientas (en `luxy.log`, cinco `finishReason: tool_calls` y un
  `stop`); «Continuar en este worktree» reutilizó carpeta y rama, pero
  LUX-SZNU salió con Claude Code porque el formulario no cambió de proveedor.
- `B9`: `runnerFromJob` y `continueNotice` en
  `apps/desktop/src/renderer/studio-workspace.ts`; `Studio.tsx` pone el
  proveedor y el modelo del trabajo de origen, y la línea «Listo» dice con
  cuáles irá, calculada con lo que haya en el formulario. Cuatro pruebas en
  `studio-workspace.test.ts`. Con la aprobación de Daniel.
- Documentos: `LA-073` `done`, `D-113` confirmado manualmente, `F42` `done`
  con `B8` y `B9`, y las líneas de estado de `MASTER-PLAN.md` y
  `PROJECT-STATE.md`.
- Pruebas: en `TEST-RESULTS.md`, con el `typecheck` que falló la primera vez.
- Siguiente paso exacto: llevar a `main` con el sí de Daniel, reconstruir y
  que Daniel lo vea en Luxy.

### 2026-10-22 — Claude — `F42-HERRAMIENTAS-HTTP-001` `B7`: `main` unida en la rama

- `main` traía A (`a6d7a69`, el corte de Studio para una API sin
  herramientas) y C (`03c7bcb`, «Continuar en este worktree»). Choque en
  `apps/agent/src/job-runner.ts`: A había sacado `agenticDefinitionFor`, sin
  el proveedor, para su corte y para `buildAgenticContext`.
- Resuelto con una sola función, `toolContractFor`, y el MISMO proveedor en
  los dos sitios. El mensaje de Studio añade dónde activar «Herramientas»
  cuando el proveedor es una entrada de Conexiones. Texto enseñado a Daniel.
- Tres pruebas nuevas en `job-runner-sin-herramientas.test.ts`. La del modelo
  marcado falla si el corte no pregunta al proveedor (comprobado).
- `npm run lint`, `typecheck`, `test` y `build` con salida 0 sobre la unión;
  números en `TEST-RESULTS.md`.
- Siguiente paso exacto: llevar la rama a `main` y `LA-073`.

### 2026-10-21 — Claude — `F42-HERRAMIENTAS-HTTP-001`: Ollama Cloud devuelve `tool_calls` nativos

- Daniel lanzó en su consola la prueba en vivo de `live.test.ts` filtrada a
  una petición («devuelve tool_calls nativos»), con `minimax-m3.1-flash` en
  Ollama Cloud. Resultado: un `tool_calls` nativo, `list_files` en vez del
  `read_file` que exige la prueba; ese fue el único fallo.
- Cambiados con su sí: el estado y lo abierto de `D-113`, el paso 2 de
  `LA-073` (ahora «nativas», con el protocolo de reserva si falla), `B8` en
  `CURRENT-TASK.md` y `TEST-RESULTS.md`. La entrada anterior no se toca.
- Siguiente paso exacto: unir `main` en la rama (`B7`) y `LA-073`.

### 2026-10-21 — Claude — `F42-HERRAMIENTAS-HTTP-001`: herramientas para un modelo de un proveedor HTTP (`D-113`, `LA-073`)

- Estado anterior: solo los 19 modelos del catálogo de fábrica podían recibir
  herramientas; un modelo de `providers.http` iba siempre por la consulta sin
  `tools` (LUX-M9ER).
- Objetivo: un interruptor por modelo en «Ajustes por modelo» con el mismo
  ejecutor confinado.
- Hipótesis o causa demostrada: reproducida. Con el código anterior, 6 de las
  pruebas nuevas de `job-runner-agentic.test.ts` fallan (contexto
  `undefined`); con el cambio pasan las 16.
- Archivos leídos: `job-runner.ts`, `http-provider.ts`, `agentic-loop.ts`,
  `agent.ts`, `models/types.ts`, `models/catalog.ts`, `sampling.ts`,
  `schemas.ts`, `types.ts`, `http-provider-config.ts`, `Config.tsx`,
  `live.test.ts`.
- Archivos modificados: `packages/shared/src/{sampling,schemas,types}.ts`,
  `apps/agent/src/job-runner.ts`, `apps/agent/src/providers/http-provider.ts`,
  `apps/desktop/src/renderer/http-provider-config.ts`,
  `apps/desktop/src/renderer/pages/Config.tsx`; pruebas en
  `sampling.test.ts`, `job-runner-agentic.test.ts`,
  `conversation-job.test.ts`, `evaluation-job.test.ts`,
  `http-provider-config.test.ts`, `Config.test.ts` y `docs.test.ts`;
  `CLAUDE.md`, `AGENTS.md`, `docs/AGENT_TOOLS.md`, `docs/PROVIDERS.md` y los
  documentos de continuidad.
- Comandos ejecutados: `npm ci`, `npm run lint`, `npm run typecheck`,
  `npm test`, `npm run build`. La llamada de prueba a Ollama Cloud con `tools`
  (`live.test.ts`, filtrada a una petición) no se ha hecho: es de Daniel.
- Resultado real y pruebas: lint y typecheck limpios; `npm test` 246
  archivos, 5618 en verde y 18 omitidas (5636); build sin errores. Detalle en
  `TEST-RESULTS.md`.
- Decisiones: `D-113`, aceptada por Daniel.
- Riesgos o límites: sin verse en pantalla y sin ninguna tarea real con
  herramientas en un proveedor HTTP. La rama de A toca los mismos archivos.
- Estado nuevo: `F42-HERRAMIENTAS-HTTP-001` `blocked` (unir y `LA-073`).
- Siguiente paso exacto: unir con la rama de A y `LA-073`.

### 2026-10-21 — Claude — `CONV-MEMORIA-001.7`: commit y rebase; `main`, todavía no

- Autorización de Daniel: «commit the branch as Danielux135 and merge it into
  main when the Codex review has no lot in progress».
- Hecho: commit del trabajo como `Danielux135` (autor y committer
  comprobados, sin `Co-Authored-By`) y rebase sobre `fe575c6`, sin
  conflictos; `npm run check` en verde sobre el resultado (`TEST-RESULTS.md`).
- No hecho: avanzar `main`. La revisión de Codex no tiene ningún lote a
  medias, pero otra sesión («MiniMax se queda en el plan y no ejecuta nada»,
  sobre `LUX-M9ER`) escribe en `main`, con `job-runner.ts`,
  `http-provider.ts`, `types.ts` y `Studio.tsx` sin commitear y tres archivos
  nuevos. Tres de esos los toca también esta rama: `git merge --ff-only` se
  negaría y, aunque no, pisaría su trabajo a medias.
- Estado nuevo: `blocked` hasta que `main` quede limpio.
- Siguiente paso exacto: el de `CURRENT-TASK.md`.

### 2026-10-21 — Claude — `CONV-MEMORIA-001.5`: `D-114`, `CLAUDE.md` y `AGENTS.md`

- Estado anterior: el texto propuesto a Daniel en la conversación, sin
  escribir.
- Objetivo: escribirlo tal como se le enseñó. Daniel: «Sí, escribe D-113 y las
  líneas de CLAUDE.md y AGENTS.md tal como me las has enseñado».
- Archivos modificados: `DECISIONS.md` (`D-114`, al final, con la línea de su
  aprobación como en `D-112`), `CLAUDE.md` (la frase de lo que combina Studio,
  y el `system` de Conversaciones), `AGENTS.md` (un párrafo detrás del de
  `D-055`), `CURRENT-TASK.md`.
- Comandos: `docs.test.ts` a solas, 66 de 66; finales de línea CRLF y ningún
  carácter combinante en los tres archivos.
- Decisiones: entonces `D-113`, porque `main` no tenía ninguna el 21/10 (último
  commit `fe575c6`). La tuvo después, y esta pasó a `D-114` al unirla (entrada
  del 22/10).
- Estado nuevo: `CONV-MEMORIA-001.5` `done`; el bloque, `blocked` a la espera
  de la autorización para commitear y unir a `main`.
- Siguiente paso exacto: el de `CURRENT-TASK.md`.

### 2026-10-21 — Claude — `CONV-MEMORIA-001.6`: elegir de una lista qué conversaciones recordar

- Estado anterior: tras la entrada de abajo, la memoria de otras
  conversaciones seguía entrando sola (las dos más recientes, ya dichas como
  ajenas), a la espera de que Daniel decidiera.
- Objetivo, en palabras de Daniel: primero «Ponla detrás de una casilla
  apagada por defecto, como D-105», y enseguida «¿No podríamos programar algo
  que consulte y use la memoria disponible dependiendo de lo que le pidamos, o
  una manera de que si queremos que recuerde una, dos o más conversaciones, las
  podamos elegir de una lista?». Se le comparó: elegir solo por palabras ya
  falló con «¿Hola?»; una llamada extra cuesta en cada turno; una herramienta
  de búsqueda no la tienen las conexiones HTTP aquí. Eligió: «Construye la
  lista para elegir conversaciones, con sugerencias que yo acepto o no». La
  casilla no se llegó a escribir.
- Archivos modificados: `packages/shared/src/constants.ts`
  (`MAX_CONVERSATION_RECALL`), `packages/shared/src/schemas.ts`
  (`conversationRecall` en `studioJobCreateRequestSchema`),
  `apps/gateway/src/handlers/studio.ts`,
  `apps/desktop/src/renderer/conversation.ts` (`recallCandidates`,
  `storedConversationRecall`, `recallToStore`, `suggestRecall`,
  `composeConversationPrompt`), `apps/desktop/src/renderer/useConversations.ts`,
  `apps/desktop/src/renderer/pages/Conversations.tsx` (`RecallPicker`),
  `apps/desktop/src/renderer/styles.css`; pruebas en `conversation.test.ts`,
  `studio.test.ts` y `packages/shared/src/studio-conversation.test.ts`;
  `docs/DESKTOP.md`, `docs/ARCHITECTURE.md`, `LOCAL-ACTIONS.md` (`LA-075`,
  `LA-076`) y los de continuidad.
- Resultado real: lo descrito en `CURRENT-TASK.md`, paso 6. Se quitó el
  camino automático (`projectMemorySnapshots`, `memoryRelevance`).
- Revisión: cuatro revisores y un verificador por hallazgo: 19 hallazgos, todos
  reales, 2 importantes. Los turnos viejos se comían el sitio de las elegidas
  (en una charla normal salían «no cabe»), y la elección se borraba sola si la
  elegida quedaba fuera de los 100 trabajos cargados o si el compositor estaba
  en otro proyecto. Los menores: el reparto resumido decidía con tamaños
  teóricos; la elección solo duraba mientras la página siguiera abierta con el
  gateway viejo; los textos prometían de más; los rechazos se olvidaban al
  enviar el primer turno; se podía cambiar la lista mientras se enviaba; y las
  sugerencias contaban el nombre del proyecto y los de los modelos, no
  entendían «¿te acuerdas…?», ni el plural, ni las siglas. Todos corregidos.
- Incidente de herramienta: en `conversation.ts` el editor dejó los «» y el ¿
  de varios comentarios como secuencias de escape literales (barra invertida,
  «u» y el código) cuando la misma edición llevaba una expresión regular con
  esas secuencias. Se corrigió con un script que construye la barra desde su
  código (31 cambios, solo en comentarios) y se comprobó con `grep`.
- Pruebas: las nuevas se vieron rojas con el código anterior o con una
  mutación de cada arreglo (8 mutaciones; la del reparto a partes iguales no
  la cazaba ninguna prueba hasta que se exigió que las dos resumidas entraran
  enteras). Detalle en `TEST-RESULTS.md`.
- Decisiones: ninguna escrita. El texto de `D-114` cambia para recoger la
  lista y se le vuelve a enseñar a Daniel.
- Riesgos o límites: nada visto en Luxy; la elección solo se guarda con el
  gateway desplegado (`LA-075`); las sugerencias son heurística de palabras y
  pueden fallar en los dos sentidos, pero nunca meten nada sin «Recordarla».
- Estado nuevo: `CONV-MEMORIA-001.6` `done`; el bloque sigue `blocked` por el
  paso 5.
- Siguiente paso exacto: el de `CURRENT-TASK.md`.

### 2026-10-21 — Claude — `CONV-MEMORIA-001`: Conversaciones, la memoria de otra conversación, la identidad del modelo y los tiempos de la tarjeta

- Estado anterior: Daniel probó Ollama (`minimax-m3.1-flash`) en
  Conversaciones. A «¿Hola?», en una conversación nueva del proyecto
  `luxy-test`, contestó «¡Hola, Eira! 👋 Soy Claude…» con la memoria de otra
  conversación de la mañana, con Claude. Su memoria copió hechos de aquella y
  llamó Eira a quien le escribía; el resumen salió con palabras pegadas. La
  tarjeta dijo «primer texto 29 s · total 22 s». Pidió saber si la memoria
  entre conversaciones era un plan nuestro y corregir el resto.
- Dónde: worktree aparte `%USERPROFILE%\.claude\worktrees\luxy-conversaciones-memoria`,
  rama `luxy/conversaciones-memoria-001` desde `aba8ae3`, con `npm install`
  propio. La sesión de `REV-CODEX-001` escribía en `main` (lote L6 de
  `agent-03`) y sólo una IA escribe en un worktree a la vez. Nada tocado en
  `main`.
- Hipótesis o causa demostrada (observado en código y en `luxy.log`, líneas
  3258-3266; cinco lectores y un verificador adversario por causa):
  1. La memoria entre conversaciones la construyó «ChatGPT Work»
     (`MEMORY-001`, en el historial consolidado) y entró en `9012eda`. Está
     descrita como diseño, sin decisión `D-` ni petición de Daniel, y el
     código nunca tuvo umbral de relevancia: entran las dos más recientes del
     proyecto. A «¿Hola?» le llegaron ~1.970 caracteres de la memoria de
     Claude (`promptChars` 3.437 menos 1.434 fijos y el mensaje).
  2. En las conexiones HTTP, Conversaciones usaba el `system` de Privado
     (`interactionMode: conversation` para todo trabajo de Studio de tipo
     conversación, desde `0f456a9`), que llama canon a lo marcado DATOS; y
     nada nombraba el modelo.
  3. La instrucción de memoria no decía de qué conversación es la «memoria
     anterior»; en el primer turno la única delante era la ajena.
  4. La tarjeta: «primer texto» = hora de Postgres del primer evento menos el
     arranque del Worker; «total» = lo que mide el agente. Dos relojes; en
     `LUX-U9NX` hubo 9,25 s entre el final de la llamada y el cierre.
  5. `EventQueue.flush()` devolvía `true` al instante con una entrega en
     marcha: el vaciado previo al cierre podía no vaciar.
  6. El resumen roto queda como **hipótesis** (el modelo): ningún paso de Luxy
     toca el interior del texto y los hechos del mismo bloque salieron
     limpios, pero la única copia está en Supabase y no se ha leído.
- Archivos modificados: `packages/shared/src/types.ts`,
  `packages/shared/src/schemas.ts`, `apps/agent/src/job-runner.ts`,
  `apps/agent/src/providers/http-provider.ts`, `apps/agent/src/event-queue.ts`,
  `apps/agent/src/agent.ts`, `apps/gateway/src/handlers/api.ts`,
  `apps/desktop/src/renderer/conversation.ts`,
  `apps/desktop/src/renderer/pages/Conversations.tsx`; pruebas en
  `conversation.test.ts`, `conversation-job.test.ts`, `providers.test.ts`,
  `final-outcome.test.ts` y la nueva `apps/agent/src/event-queue.test.ts`;
  documentos `docs/DESKTOP.md`, `docs/ARCHITECTURE.md`, `docs/PROVIDERS.md` y
  los de continuidad.
- Resultado real:
  - `interactionModeFor`: `studio-chat` para Conversaciones; Privado y sus
    turnos técnicos siguen en `conversation`, con su envoltorio y su `system`
    byte a byte (prueba). El `system` nuevo nombra el modelo, no la conexión;
    dice que no ve el proyecto, que el mensaje del usuario es lo que responde
    y que la memoria de otras conversaciones no es de esta.
  - La memoria ajena va como «MEMORIA DE OTRA CONVERSACION DEL PROYECTO, NO DE
    ESTA», con título vigente, proveedor, modelo, fecha local y la orden de no
    copiarla; delante en el texto, detrás en el reparto (memoria propia,
    turnos y sólo después la ajena, con un mínimo de 600 caracteres); el
    último intercambio entra recortado si no cabe; una conversación archivada
    no presta la suya. Todo bloque se corta con `clipAtWord`.
  - El envoltorio de Conversaciones dice que la memoria que se escribe es sólo
    de esa conversación y que no apunte qué modelo es.
  - `firstOutputMs`: el agente lo mide con el reloj de `durationMs`, ahora
    monótono (`performance.now()`), lo manda al completar y el gateway lo
    guarda. La tarjeta usa `conversationCardTiming`: el par del agente o el
    del servidor entero, nunca mezclados; el directo resta la recogida del
    agente, no el arranque del Worker. Retirado de las cancelaciones: Studio
    cierra el trabajo antes de que el agente avise.
  - El proveedor HTTP publica la primera palabra visible al llegar (no un
    "\n\n" ni media marca de memoria) y después cada 400. En Conversaciones,
    las señales de herramienta del CLI van como `phase`.
  - `flush()` espera a la entrega en curso y envía lo que llegó mientras
    tanto; si falló, no encadena reintentos, y el cierre del trabajo llama
    una segunda vez.
- Revisión: cinco revisores y un verificador por hallazgo. 18 hallazgos, 17
  reales (2 importantes: la «conexión» de un proveedor de familia era el
  nombre del modelo predeterminado, y el último intercambio que no cabía
  entero cedía su sitio a la memoria ajena) y uno descartado. Todos
  corregidos.
- Pruebas: cada prueba nueva se vio roja con el código anterior (primera
  tanda: 4 del agente y 3 de Studio; tras la revisión: 9) y verde con el
  nuevo. Detalle en `TEST-RESULTS.md`.
- Decisiones: `D-114` propuesta a Daniel, **no escrita**. Las líneas de
  `CLAUDE.md` y `AGENTS.md`, igual.
- Riesgos o límites: nada visto en Luxy ni con el modelo real; el gateway sin
  desplegar descarta `firstOutputMs` sin error y la tarjeta enseña el par del
  servidor; la memoria ya contaminada de la conversación de MiniMax sigue ahí
  hasta archivarla; el resumen roto no se valida (decide Daniel si se rechaza
  una memoria con palabras pegadas, que afectaría también a Privado).
- Estado nuevo: `blocked` (pasos 5 y 6 de Daniel); código sin commitear en la
  rama.
- Siguiente paso exacto: con el sí de Daniel, escribir `D-114`, `CLAUDE.md` y
  `AGENTS.md`, commitear como `Danielux135`, unir a `main` (renumerando lo
  que chocara, como pasó el 22/10) y seguir con `LA-075` y `LA-076`.

### 2026-10-21 — Claude — `PROVEEDORES-007.1`: la API de Anthropic, sólo con los créditos de Max (`D-112`)

- Estado anterior: la API de Anthropic, prohibida del todo. Motivo escrito en
  la decisión 4 de la arquitectura: «Usar las APIs sería pagar dos veces».
- Objetivo: permitir los créditos de API que incluye el plan Max (200 $ al mes
  en Max 20x) sin que nada pueda cobrar, con el texto que aprobó Daniel.
- Hechos observados: documentación de Anthropic leída el 21/10. Sin saldo, la
  API para y nunca cobra al plan; los créditos no cubren Claude Code; un plan
  sólo se vincula a una organización. La capa compatible con `chat
  completions` admite `image_url` y `Bearer`, ignora `reasoning_effort` y da
  400 con `temperature` menor que 1 en Claude 4.7+. Los términos del programa
  de créditos, sin nada raro para este uso. En el código: `http-provider.ts`
  sólo manda `temperature` si está configurada y usa `tool_choice: 'auto'`;
  `BASE_ENV_ALLOWLIST` es una lista blanca, y `ANTHROPIC_API_KEY` no está en
  ella.
- Decisiones de Daniel: dos cuotas y elige él; sin límite de gasto pero con
  guardián de bucles siempre activo; él elige las tareas; sin saldo, vuelta a
  la suscripción avisada. «Apruebo el texto revisado tal cual».
- Archivos modificados: `DECISIONS.md` (`D-112`, nota en `D-087`),
  `CLAUDE.md`, `AGENTS.md`, `packages/shared/src/docs.test.ts` (la regla
  busca `D-112`), `docs/PROVIDERS.md` (apartado «Créditos incluidos en Max»),
  `docs/decisions/0001-luxy-architecture.md`,
  `docs/ARRANQUE-ORDENADOR-NUEVO.md`, `docs/agent-prompts/create-provider.md`,
  el comentario de `apps/agent/src/providers/claude.ts` y los documentos de
  continuidad (`LA-072` nueva).
- Pruebas: `npm run check` en verde, 245 archivos y 5562 pruebas; después,
  `docs.test.ts` a solas, 66 de 66. Detalle en `TEST-RESULTS.md`.
- Sin commit: los commits los autoriza Daniel.
- Riesgos o límites: nada construido. Hasta `PROVEEDORES-007.4`, el guardián
  de bucles no existe y la conexión sólo se usaría eligiéndola a mano.
- Estado nuevo: `PROVEEDORES-007` `pending`.
- Siguiente paso exacto: `LA-072`, de Daniel; después, con su permiso, la
  llamada real de `PROVEEDORES-007.3`.

### 2026-10-20 — Claude — `REV-CODEX-03` y arranque de `REV-CODEX-04`

- `%LOCALAPPDATA%\LuxyRevision` montada: `herramientas\revision.mjs` (la de
  la preparación, con `cubre` comprobando la existencia contra todos los
  archivos y no sólo el código: `package.json`, `tsconfig` y
  `electron-builder.yml` salían como «no existen»), `estado.json` generado
  con las 43 unidades, sus 557 archivos, el orden por tramos y las esperas
  (`umbral_cuota` 100, decisión de Daniel), y `datos\` con knip y jscpd.
  `repository.ts` y su prueba estaban en dos unidades: se quedan en
  `gateway-crypto-infra-03-cola-api` y pasan a contexto de la de la bóveda.
- Primer intento fallido: `Win32_Process.Create` devolvió 8. La carpeta la
  había creado el Bash de Claude, cuya caja guarda en una capa privada lo que
  escribe fuera del repositorio y del scratchpad: Windows no la veía. Se
  rehízo entera desde la herramienta PowerShell. Comprobado desde PowerShell
  que sí son reales la identidad global de Git, los hooks y el
  `settings.json` de `~/.claude`.
- `foto`: `80848e4`, sin problemas. `cubre`: `ok: true`.
- `pasada --ahora`: lanzada `80848e4-agent-03-barrera-disco-1` (lanzador
  PID 25888). Primeros eventos: `thread.started`, órdenes por `pwsh.exe` 7 y
  un `agent_message` inicial; alguna orden va con `rtk proxy` pese a que
  `PROMPT-BASE.md` lo prohíbe (viene de las instrucciones globales de Codex).
- Siguiente paso: al terminar, `pasada` para recogerla, la cobertura y la
  verificación de cada hallazgo.

### 2026-10-20 — Claude — la prueba de la identidad de respaldo ya no depende del equipo

- Al poner Daniel la identidad global de Git (`Danielux135`, 20/10), falló
  `agent.test.ts` › «confirma con identidad de respaldo cuando el equipo no
  tiene ninguna»: esperaba `Luxy <luxy@local.invalid>` y salió Danielux135.
- Causa: la prueba simulaba un equipo sin identidad con
  `user.useConfigOnly`, que sólo impide a git adivinar `usuario@host`; la
  identidad global seguía valiendo. Pasaba sólo porque este equipo no tenía
  ninguna. El código de `git.ts` está bien.
- Arreglo, sólo en la prueba: durante ella `HOME` apunta a una carpeta vacía
  (de ahí lee git `.gitconfig`; `runProcess` pasa `HOME` al hijo) y se
  restaura en un `finally`. El comentario que decía lo contrario, corregido.
- `npm run lint`, `npm run typecheck` y `npm test` en verde (244 archivos,
  5534 y 12 omitidas). Sin `npm run build`: no cambia código que se publica.

### 2026-10-20 — Claude — `REV-CODEX-02`: las piezas de la revisión con Codex, al repositorio

- Daniel vio los cuatro textos (plan, reglas de Codex, primera ficha y bloque
  de CURRENT-TASK) y dijo «Adelante».
- Archivos nuevos: `docs/REVISION-CODEX.md` y, en `docs/revision-codex/`,
  `PROMPT-BASE.md`, `salida.schema.json`, `lanzar-revision.cmd`,
  `lanzar-desacoplado.cmd`, `parar-revision.cmd` y
  `unidades/agent-03-barrera-disco.md`. `CURRENT-TASK.md`: la línea 13 y el
  bloque `REV-CODEX-001`, el primero.
- Probado sin gastar cuota, con un Codex falso: el lanzador por cada código
  de salida (0, 2, 3, 4, 6, 7 y 9), desde Git Bash y desde PowerShell 5.1, con
  los 45 argumentos intactos; el desacoplado cuelga de `WmiPrvSE.exe` fuera
  del job de la app; `parar-revision.cmd` corta el árbol de Codex y deja el
  cerrojo retirado; una ruta con paréntesis rompía el borrador y está
  corregida. El esquema pasa un validador del modo estricto y coincide campo a
  campo con `PROMPT-BASE.md`. `codex debug prompt-input` acepta todas las
  opciones del lanzador con `gpt-6-astra`.
- Sin comprobar hasta la primera llamada: que el servidor acepte el esquema y
  `gpt-6-astra` con el CLI 0.154.0, que Codex no use `spawn_agent` (con astra
  no se apaga con `--disable multi_agent`; lo prohíbe el prompt) y el coste.
- Siguiente paso: `REV-CODEX-03` y la prueba inicial (`REV-CODEX-04`).

### 2026-10-20 — Claude — `F41` aparcado, `LA-071` y preparación de `REV-CODEX-001`

- Objetivo: Daniel quiere que Codex lea entero el código de Luxy y proponga
  cualquier mejora; Claude verifica cada hallazgo y Daniel decide. El plan
  vive aún fuera del repositorio y entra con su sí.
- `F41-ESTUDIO-IMAGEN-001`: `in_progress` → `blocked`, por decisión de Daniel
  («Vale», 20/10), detrás de la prueba en vivo de F1, de F2 y de la partición
  de `Vault.tsx` y `handlers.ts`. Se commitea tal cual el diseño del 15/10.
- `LA-071`: un ayudante de Claude dejó, sin permiso, reglas `DENY` de lectura
  para `CodexSandboxUsers` en `%APPDATA%\Luxy`, `~/.codex/auth.json` y
  `apps/gateway/wrangler.toml`. Daniel decidió dejarlas.
- Medido sin gastar cuota (nada escrito en el repositorio):
  - líneas de `apps` y `packages`, sin pruebas: 113.643, de ellas 73.716 de
    código, 32.085 de comentarios y 7.842 en blanco; pruebas, 88.737;
  - `jscpd@4.0.5` (mínimo 8 líneas y 70 tokens): 13 clones reales entre
    fuentes, unas 213 líneas; el resto del informe compara con `.tsbuild`;
  - `knip@5`, con los puntos de entrada de Electron y del agente: un archivo
    sin conectar (`remote-host/input-backend-koffi.ts`), 17 exports sin uso
    en ningún sitio y 309 que sólo se usan en su propio archivo.
- Codex CLI 0.154.0: carga `AGENTS.md` entero (26.544 bytes); `read-only` no
  impide leer fuera de la carpeta; no lista `gpt-6-sol`, y Daniel elige
  `gpt-6-astra` para la revisión.
- Fuera de Luxy, con el sí de Daniel: la regla «Enseñar antes de escribir»
  en `~/.claude/CLAUDE.md` y su candado en `~/.claude/settings.json` (61
  reglas `ask` y dos hooks). Probado: pide permiso en la conversación y
  bloquea a un ayudante.
- Pruebas: `docs.test.ts`, 66 en verde tras `LA-071`.
- Siguiente paso: enseñar a Daniel los textos de `REV-CODEX-001` (plan,
  instrucciones de Codex, esquema, lanzador y primera ficha) y, con su sí,
  la primera revisión.

### 2026-10-14 — Claude — `F40-FOTO-NUEVA-001`: pedir una foto genera una nueva, y el reenvío se ve

- Estado anterior: `F38` sin commitear; Luxy reconstruida a las 11:24.
- Objetivo: dos reenvíos de una foto vieja cuando el texto de Lía describía
  una nueva («Pásame otra foto igual», «¿Me pasas una foto?»), con
  `deepseek/deepseek-v4-flash-0731`. Daniel: «Ni debería reenviarme una ya
  creada, ni puedo ver la foto».
- Causa observada en el código: «CUAL DE LAS DOS» decide por determinantes
  y ninguna lista recogía «una foto» ni «una parecida»; la línea b) decía
  «Cuesta créditos» frente a un reenvío «gratis»; y «Si dudas… manda una»
  (`D-077`) empuja a reenviar. Que el modelo eligiera reenviar por eso es
  deducción: ninguna prueba fija qué elige.
- Archivos modificados: `packages/shared/src/vault-image-gate.ts`, su
  `.fixture.ts` y su `.test.ts`, `vault-image-request.ts` y su prueba,
  `vault-prompt.ts`; `apps/desktop/src/main/ipc/handlers.ts`,
  `private-turn-image.test.ts`, `turn-image-placement.test.ts` (nuevo);
  `apps/desktop/src/renderer/useVault.ts` y su prueba, `pages/Vault.tsx`;
  `CURRENT-TASK.md`, `LOCAL-ACTIONS.md` (`LA-070`), `TEST-RESULTS.md` y
  este archivo.
- Comandos ejecutados: flujo `wf_86df134a-914` (dos lectores, diseño,
  crítica, construcción, dos revisores, arreglo y comprobación final).
- Resultado real: lo descrito en el bloque `F40` de `CURRENT-TASK.md`. La
  revisión encontró un fallo importante («una parecida», recién llamada
  «generar», cerraba la puerta justo después de una imagen, y entonces sólo
  quedaba reenviar) y cinco menores; los seis se corrigieron con prueba roja
  antes y verde después.
- Pruebas: `npm test` 244 archivos, 5534 en verde y 12 omitidas; lint y
  typecheck con salida 0. Sin `npm run build`.
- Decisiones: ninguna nueva. Queda para Daniel acotar la línea de `D-077`
  (sería `D-112`).
- Riesgos o límites: la pista es texto para el modelo; si la desobedece, el
  registro lo apunta («reenvio pese a pedir una nueva») pero no lo impide.
  Nada visto en pantalla.
- Estado nuevo: `F40-FOTO-NUEVA-001` `blocked`, a la espera de reconstruir
  y de `LA-070`.
- Siguiente paso exacto: reconstruir Luxy y `LA-070`.

### 2026-10-14 11:35 — Claude — Luxy reconstruida y abierta; `F39-ESFUERZO-SELECTORES-001` anotado

- `npm run build` sin errores a las 11:24; el paquete del agente lleva
  `modelOutputCaps` y el del renderer los textos de `F38`. Daniel cerró la
  Luxy anterior desde la bandeja y la nueva se abrió con
  `Win32_Process.Create` (PID 10604), como manda la skill `abrir-luxy`, que
  queda corregida: la X manda Luxy a la bandeja y no la cierra, y la ventana
  tarda más de 15 s en tener título.
- Daniel pidió elegir el razonamiento o el esfuerzo en todos los sitios
  donde se elige un modelo: anotado como `F39-ESFUERZO-SELECTORES-001`, sin
  empezar, con lo que hay que decidir.
- Siguiente paso exacto: `LA-064`, ya con la versión nueva abierta.

### 2026-10-14 — Claude — `F38-LISTA-MODELOS-001`: buscador, orden y grupos en el selector de modelo

- Estado anterior: `F36` commiteado por Daniel en `ec7ba0d` (más `76c10dd`,
  `f15c84d`, `a24410c` y `2d64e0b`, todos con su autoría). El encargo del
  flujo daba F36 por sin commitear; los lectores lo corrigieron.
- Objetivo: Daniel no encontraba un modelo entre los ~650 de NanoGPT en
  Privado: «salen desordenados, no veo ningún tipo de orden/agrupación», y
  «también podría haber un buscador».
- Causa demostrada: nadie ordena en todo el camino (`buildCatalogSnapshot`,
  `detectedModelsOf` y `modelsForProvider` conservan el orden de
  `/v1/models`); el `<select>` nativo sólo busca por el principio del texto.
  Lo mismo pasaba en «Probar la vista de un modelo» y en el Laboratorio.
- Archivos modificados: `apps/desktop/src/renderer/model-picker.ts`,
  `model-picker.test.ts`, `ui/ModelPicker.tsx` y
  `apps/desktop/src/main/model-picker-usage.test.ts` (nuevos);
  `pages/Vault.tsx`, `pages/Laboratory.tsx`, `pages/Conversations.tsx`,
  `conversation.ts` (exporta `normalizedSearchText`),
  `http-provider-config.ts` (`modelsWithOwnSettings`) y su prueba,
  `styles.css`, `apps/desktop/src/main/renderer-effect-deps.test.ts`;
  documentación: `CURRENT-TASK.md`, `LOCAL-ACTIONS.md` (paso 0 de
  `LA-064`), `TEST-RESULTS.md` y este archivo.
- Comandos ejecutados: flujo `wf_e6733667-fa8` (tres lectores, diseño,
  crítica, construcción, tres revisores, un arreglo y la comprobación
  final); `npm run lint`, `npm run typecheck` y `npm test`. Sin
  `npm run build`.
- Resultado real: lo descrito en el bloque `F38` de `CURRENT-TASK.md`. La
  revisión encontró un fallo importante (en Privado no se podía buscar lo
  que enseña la opción, «ve imágenes», y la línea de estado mandaba a
  actualizar el catálogo) y ocho menores; los nueve se corrigieron con
  prueba roja antes y verde después. Uno de ellos era de una guarda
  existente: `renderer-effect-deps.test.ts` no veía los hooks partidos en
  varias líneas con coma final.
- Pruebas: `npm test` 243 archivos, 5487 en verde y 12 omitidas; lint y
  typecheck con salida 0. Detalle en `TEST-RESULTS.md`.
- Decisiones: ninguna numerada. Umbral de 40 modelos para el modo largo.
- Riesgos o límites: **nada visto en pantalla.** Las pruebas de la
  pantalla son guardas de texto, porque el repositorio no tiene jsdom. Con
  lista corta, el `<select>` de Modelo sigue sin nombre accesible (ya era
  así). «Comprobar modelos con esta conversación» y el «Catálogo real» de
  Modelos siguen sin buscador.
- Estado nuevo: `F38-LISTA-MODELOS-001` `blocked`, a la espera de
  reconstruir. Ningún paso `in_progress`.
- Siguiente paso exacto: paso 0 de `LA-064`.

### 2026-10-14 11:15 — Claude — `PROVEEDORES-006`: primeras llamadas reales a NanoGPT y caída de `api.nano-gpt.com`

- Estado anterior: `PROVEEDORES-006` `blocked` a la espera de `LA-063`.
- Objetivo: Daniel probó modelos de rol en Privado con la versión anterior
  de Studio.
- Causa demostrada: `ateron/gemma-4-dark-thoughts-v2-31b` dio 503 tres veces
  (09:49) porque su único proveedor, kitani, no lo servía: la tasa de éxito
  pública de NanoGPT (`/api/stats/text-model-success`) marcaba 0. Después,
  el 0731 contestó a las 10:38 y desde las 10:42 todo dio 503 a los ~37 s.
  Se descartaron por orden el contenido (una conversación nueva con el primer
  mensaje también falló), Luxy (un `Invoke-RestMethod` de Daniel con «Di
  hola» dio 503 con dos familias de modelos) y la cuenta o la IP: una
  petición SIN clave a `https://api.nano-gpt.com/api/v1/models` dio 503 a los
  37 s desde este equipo y desde los servidores de WebFetch, con
  `server: Fly` y cuerpo vacío, mientras `https://nano-gpt.com/api/v1/models`
  contestaba 200 en 0,2 s. Dos hipótesis anteriores de quien coordina
  (filtro por contenido, cuenta restringida) eran falsas y se dijeron como
  tales.
- Archivos modificados: `LOCAL-ACTIONS.md` (`LA-063`) y este archivo. Daniel
  cambió en Studio la URL base de `nanogpt` y la clave.
- Comandos ejecutados: lecturas de `luxy.log` y `studio.log` que sólo
  imprimen campos numéricos; peticiones sin clave a NanoGPT. Ninguna llamada
  con clave por parte de la IA.
- Resultado real: con `https://nano-gpt.com/api/v1`, el 0731 contestó en
  1,3 s, sin razonamiento y con los tokens informados (1.783 de entrada, 865
  de salida); siguió una escena de rol adulto en español sin negarse.
- Pruebas: ninguna automática; no se tocó código.
- Riesgos o límites: la clave anterior de NanoGPT quedó escrita en la
  conversación con la IA (la ventana de PowerShell muestra lo tecleado en
  `Read-Host`); Daniel creó otra, y está por confirmar que borró la anterior.
  Luxy descarta el cuerpo de un error HTTP y reintenta tres veces un 503 que
  tarda 37 s: dos mejoras pendientes, sin paso abierto todavía.
- Estado nuevo: `PROVEEDORES-006` sigue `blocked` a la espera del resto de
  `LA-064`.
- Siguiente paso exacto: terminar `F38-LISTA-MODELOS-001` y reconstruir para
  `LA-064`.

### 2026-10-14 — Claude — `DOCS-DUPLICADOS-001`: cinco números de `LA` repetidos, renumerados, y una prueba que lo impide

- Estado anterior: `LOCAL-ACTIONS.md` tenía repetidos `LA-022`, `LA-023`,
  `LA-030`, `LA-031` y `LA-032`, avisado por una nota del 2026-09-23 que no
  se había resuelto.
- Objetivo: Daniel, el 14/10: «no me gusta nada lo de duplicados».
- Causa demostrada en git: `LA-030`, `LA-031` y `LA-032` nacieron el
  2026-09-01 en la rama de la bóveda y el 2026-08-28/31 en el worktree de
  Codex de la biblioteca de conversaciones, que entró con el merge `b9dc457`
  del 2026-09-02. `LA-023`: `bc48fc4` (08-17) y `308e947` (08-20). `LA-022`:
  en `1b01fc3` (08-10) eran `LA-021` y `LA-022`, y el merge `82e728a`
  (08-20) renumeró la primera a `LA-022` al chocar con otra `LA-021`.
- Archivos modificados: `LOCAL-ACTIONS.md` (cinco cabeceras con su línea
  «Antes», la nota de arriba sustituida por la tabla de renumeración, y dos
  trozos devueltos a su entrada), `PROJECT-STATE.md` (cuatro citas),
  `CURRENT-TASK.md` (una cita y este paso), `CLAUDE.md` y `AGENTS.md` (la
  misma regla de numeración en los dos), `packages/shared/src/docs.test.ts`
  (prueba nueva), `TEST-RESULTS.md` y este archivo.
- Comandos ejecutados: flujo `wf_fa785a5d-691` (cinco clasificadores, uno
  por número; un revisor que vio las 54 apariciones juntas; uno que aplicó y
  otro que revisó en disco); `git log -S` para fechar cada entrada; y las
  comprobaciones de `TEST-RESULTS.md`.
- Resultado real: en cada pareja conserva el número la entrada que lo llevaba
  primero en git, y la otra pasa a `LA-065`…`LA-069`. **En `LA-022` el
  reparto que encargó quien coordina iba al revés de esa regla**; el
  clasificador lo vio en git y se aplicó la regla: «validar reanudación del
  mismo worktree» conserva `LA-022`, y así sus dos citas del 2026-08-10
  siguen siendo correctas. Las citas de los documentos vivos apuntan al
  número nuevo; las de los históricos no se reescriben y se resuelven con la
  tabla, que da la regla de fechas. Al unir las ramas el 2026-09-02 habían
  quedado mal colocados los pasos de registro de `LA-068` (debajo de la
  entrada de Kimi) y las dos actualizaciones de `LA-069` (dentro de
  `LA-030`); se devolvieron a su entrada con una línea que lo dice.
- Pruebas: la prueba nueva, vista roja contra el archivo real («repite
  cabecera: LA-031, LA-032, LA-030, LA-023, LA-022») y contra una copia con un
  `D-050` repetido; verde después. Detalle en `TEST-RESULTS.md`.
- Decisiones: la regla de numeración de `CLAUDE.md` y `AGENTS.md`. Sin
  número de decisión: es una convención de documentación.
- Riesgos o límites: **queda un sexto choque latente fuera de esta carpeta.**
  El worktree de Codex `local-image-runtime-001` (24/09, sin commitear, sólo
  documentación y cuatro flujos de ComfyUI) tiene una `LA-049` que en la
  principal es otra. La prueba sólo lo verá si esa copia se une; Daniel
  decide si se trae. `MASTER-PLAN.md` sigue diciendo que la 0007 está «sin
  aplicar» junto a `LA-031`: desfase anterior, fuera de este paso.
- Estado nuevo: `DOCS-DUPLICADOS-001` `done`.
- Siguiente paso exacto: ninguno propio. Lo pendiente sigue siendo `LA-064`.

### 2026-10-14 — Claude — `CATALOGO-CHOQUE-001`: anotado, sin empezar

Daniel pidió dejar apuntado el defecto de `snapshotPath` que salió en la
revisión de `F36`. Sólo documentación: bloque nuevo en `CURRENT-TASK.md`
(entrada 8 de «Por dónde entrar») y el identificador en «Lo que queda
abierto» de `D-111`. Ningún código ni prueba. Siguiente paso exacto: commitear
`F36` y empezar este paso.

### 2026-10-13 16:45 — Claude — `F36-RAZONAMIENTO-001`: nivel de razonamiento y máximo de tokens por modelo en NanoGPT (`D-111`, `LA-064`)

- Estado anterior: `3ae1890`, con la documentación de `PROVEEDORES-006` sin
  commitear (entrada de abajo). `F36-RAZONAMIENTO-001` `in_progress` desde
  esa mañana.
- Objetivo: Daniel, con NanoGPT instalada: «haz los cambios de código que
  sean necesarios para poder utilizar perfectamente el thinking y niveles de
  razonamiento al menos en nanogpt».
- Hipótesis o causa demostrada: no se podía por tres motivos vistos en el
  código: la tabla de `D-107` casa nombres enteros y los de NanoGPT llevan
  prefijo; un proveedor HTTP tenía un solo `reasoningMode`, validado contra su
  modelo predeterminado; y Luxy conocía tres valores. Comprobado sin clave el
  13/10 contra el catálogo público: 644 modelos, 387 que declaran razonar y
  232 con lista de niveles, cuyo vocabulario son exactamente siete valores.
  **`reasoning_efforts` no está en su documentación: se observó en la
  respuesta.** Las frases de su guía que cita el código se compararon
  literales con la página.
- Archivos leídos: `packages/shared/src` (`reasoning-control.ts`,
  `sampling.ts`, `schemas.ts`, `types.ts`, `provider-call.ts`,
  `models/catalog-fetch.ts`), `apps/agent/src` (`providers/http-provider.ts`,
  `providers/sse.ts`, `providers/agentic-loop.ts`, `job-runner.ts`,
  `agent.ts`, `runtime/host-entry.ts`), `apps/desktop/src`
  (`main/ipc/handlers.ts`, `main/catalog-store.ts`, `main/config-store.ts`,
  `main/agent-controller.ts`, `renderer/http-provider-config.ts`,
  `renderer/useCatalog.ts`, `renderer/pages/Config.tsx`,
  `renderer/pages/Vault.tsx`, `shared/model-selection.ts`), `package.json`
  y `DECISIONS.md` (`D-003`, `D-022`, `D-082`, `D-093`, `D-098`, `D-102`,
  `D-107`).
- Archivos modificados:
  - `packages/shared/src`: `reasoning-control.ts`, `sampling.ts`,
    `schemas.ts`, `types.ts`, `models/catalog-fetch.ts` y sus pruebas
    (`reasoning-control.test.ts`, `sampling.test.ts`,
    `models/catalog-fetch.test.ts`, `models/capabilities.test.ts`);
  - `apps/agent/src`: `providers/http-provider.ts`, `providers/sse.ts`,
    `providers/providers.test.ts`, `providers/sse.test.ts`,
    `runtime/host-entry.test.ts`;
  - `apps/desktop/src`: `main/catalog-refresh.ts` (nuevo),
    `main/catalog-refresh.test.ts` (nuevo),
    `main/ipc/catalog-refresh-handler.test.ts` (nuevo),
    `main/ipc/handlers.ts`, `main/catalog-store.test.ts`,
    `renderer/http-provider-config.ts`, `renderer/useCatalog.ts`,
    `renderer/pages/Config.tsx`, `renderer/pages/Vault.tsx`,
    `renderer/ui/glossary.ts`, `shared/model-selection.ts` y sus pruebas;
  - documentación: `DECISIONS.md` (`D-111`, notas en `D-107` y `D-022`),
    `LOCAL-ACTIONS.md` (`LA-064`, `LA-063`), `CURRENT-TASK.md`,
    `PROJECT-STATE.md`, `MASTER-PLAN.md`, `TEST-RESULTS.md`, `CLAUDE.md` y
    `AGENTS.md` (el mismo párrafo en los dos),
    `docs/PROVEEDORES-SEXTA-RONDA.md` y este archivo.
- Comandos ejecutados: cinco flujos (lectura `wf_2901a656-512`, crítica
  `wf_65623447-f7c`, construcción `wf_75c8e93c-c82`, revisión
  `wf_5807291e-6f2` y menores `wf_658fea4b-624`); lecturas sin clave del
  catálogo y de la documentación públicos de NanoGPT; un sondeo de
  `%APPDATA%\Luxy\config.json` que sólo imprime identificadores; y, al
  final y a solas, `npm run lint`, `npm run typecheck` y `npm test`.
  **Ninguna llamada de inferencia, ningún `npm run build`, ningún commit.**
- Resultado real: construido lo que describe `D-111`. La revisión de siete
  revisores confirmó dos hallazgos, el mismo defecto: una respuesta 200 con
  forma de lista simple a la petición con detalle se sellaba como `detailed`
  y podía pisar el catálogo bueno; corregido en `catalog-refresh.ts`. De sus
  trece menores salieron diez distintos, todos ciertos. Uno es operativo (el
  de `desktop:dev`, en «Riesgos»). Los otros nueve están cerrados con prueba
  roja antes y verde después, salvo donde se dice:
  - `bareHost` reconoce el esquema sólo al principio y quita un punto final
    del host (antes, `example.org?next=https://api.nano-gpt.com` se leía
    como NanoGPT);
  - los comentarios de la compuerta de herramientas dicen lo que hace el
    código: es por llamada cuyo cuerpo lleva `tools` (sólo comentarios);
  - un `capabilities`, `owned_by` o `created` raros cuestan el campo y no el
    modelo;
  - no hay dos refrescos a la vez del mismo origen
    (`createCatalogRefresher`);
  - el tope por modelo sólo admite dígitos («300.000» se guardaba como 300);
  - la línea de Privado no describe una entrada apagada o sin clave;
  - la pista del catálogo sin detalle con el modelo vacío ya no deja una
    frase colgada;
  - el aviso fijo nombra también el nivel de razonamiento del proveedor;
  - el error de «Actualizar modelos de este proveedor» se borra al cerrar el
    editor (**implementado, sin prueba automática**).
- Pruebas: `npm run lint` 0, `npm run typecheck` 0 y `npm test` 0, a solas a
  las 16:40: **241 archivos, 5446 pruebas en verde y 12 omitidas**. Detalle
  en `TEST-RESULTS.md`.
- Decisiones: `D-111`, que sustituye en parte a `D-107` y acota `D-022` sólo
  en los servidores de NanoGPT. Queda para Daniel `D-003`.
- Riesgos o límites: **nada medido contra NanoGPT y nada visto en la
  ventana.** El único freno de gasto es el saldo: `dailyCallLimit` no tiene
  campo en pantalla. Con `npm run desktop:dev` el agente empaquetado
  (`apps/desktop/out/agent/host-entry.js`, del 07/10) no se reconstruye y
  descarta los ajustes sin error. Encontrado y sin arreglar, anterior a este
  paso: una conexión `http-x` y un proveedor HTTP `x` comparten archivo de
  catálogo (`snapshotPath`); la configuración de Daniel no tiene ninguna
  pareja así. El resto, en «Lo que queda abierto» de `D-111`.
- Estado nuevo: `F36-RAZONAMIENTO-001` `blocked`, a la espera de `LA-064`.
  Ningún paso `in_progress`. La Luxy abierta (arrancada a las 09:07) sigue
  con la versión anterior.
- Siguiente paso exacto: `LA-064`, de Daniel: cerrar Luxy,
  `npm.cmd run build`, abrirla y seguir sus siete pasos. Después,
  `F37-FICHAS-001`.

### 2026-10-13 10:50 — Claude — `PROVEEDORES-006`: NanoGPT, proveedor HTTP de pago (`LA-063`)

- Estado anterior: `3ae1890`, con `CURRENT-TASK.md` modificado sin commitear
  (`F35-BORRAR-001` y `F35-CORTADAS-001`, que se conservan). Ningún paso
  `in_progress`.
- Objetivo: decidir dónde gastar los 5,00 $ de una tarjeta de regalo en una
  API para Luxy y dejarla instalada.
- Hipótesis o causa demostrada: no hay fallo que explicar. Observado en el
  código por el flujo `wf_c9fc4dd3-d13` (seis lectores y dos escépticos, sólo
  lectura): NanoGPT entra por `providers.http` y no por `connections`; la URL
  del catálogo y la del chat se forman concatenando; los identificadores con
  barra y mayúsculas llegan intactos; la tabla de `D-107` no casa con ninguno;
  y la clave sólo entra por el campo del formulario.
- Archivos leídos: `packages/shared/src` (`models/types.ts`, `schemas.ts`,
  `models/catalog-fetch.ts`, `reasoning-control.ts`), `apps/agent/src`
  (`providers/http-provider.ts`, `agent.ts`), `apps/desktop/src`
  (`main/ipc/handlers.ts`, `main/config-store.ts`, `main/secure-storage.ts`,
  `main/migration.ts`, `renderer/http-provider-config.ts`,
  `renderer/pages/Config.tsx`, `shared/model-selection.ts`) y la documentación
  de continuidad.
- Archivos modificados: `LOCAL-ACTIONS.md` (`LA-063`), `CURRENT-TASK.md`
  (`PROVEEDORES-006`), `docs/PROVEEDORES-SEXTA-RONDA.md` (nuevo), `CLAUDE.md`
  y `AGENTS.md` (regla 8, abajo), `PROJECT-STATE.md` (una mención, abajo) y
  este archivo. Ningún archivo de código.
- Comandos ejecutados: lecturas sin clave de los catálogos públicos de
  NanoGPT, OpenRouter, DeepInfra y Chutes, y un sondeo de la FORMA de
  `%APPDATA%\Luxy\config.json` (identificadores, URL y recuentos; ningún
  secreto). **Ninguna llamada de inferencia** y ningún `npm`.
- Resultado real: Daniel pagó 5,00 US$ con impuesto 0,00 y el saldo de
  NanoGPT marca 5,00 $. Hay una clave creada en su panel, con el registro de
  peticiones apagado. En Studio, el formulario «Nuevo proveedor HTTP» está
  relleno con los valores de `LA-063`, con la clave ya pegada por Daniel, y
  **sin guardar**: a las 10:58 `providers.http` seguía sin la entrada
  `nanogpt`. Revisado campo a campo: no falta ninguno. «Razonamiento» no
  ofrece nada para Cydonia, y es correcto: el catálogo de NanoGPT la declara
  sin razonamiento.
- Pruebas: ninguna. No se ha tocado código, así que no procede
  `npm run check`.
- Decisiones: ninguna numerada. Queda para Daniel si `D-003` alcanza a los
  modelos de Anthropic y de OpenAI que revende NanoGPT.
- Riesgos o límites: nada medido. Que NanoGPT acepte el cuerpo de Luxy, la
  latencia y el contenido explícito siguen sin comprobar. El presupuesto
  diario no frena nada en un proveedor HTTP.
- Estado nuevo: `PROVEEDORES-006` `blocked`, a la espera de `LA-063`.
  **11:02, guardado por Daniel.** Observado sin leer ningún secreto: la
  entrada `nanogpt` está en `providers.http` con los valores de `LA-063`,
  `studio.log` apunta «clave de proveedor HTTP guardada» con el nombre
  `LUXY_HTTP_NANOGPT_API_KEY`, `luxy.log` anuncia `nanogpt` entre los
  proveedores disponibles, y ninguno de los dos registros contiene una cadena
  con forma de clave. Falta el catálogo: `http-nanogpt.json` no existe.
- Siguiente paso exacto: Modelos → «Actualizar modelos» sobre NanoGPT, y el
  primer turno, que es de Daniel.

**Corrección de la regla 8, pedida por Daniel el 13/10.** `CLAUDE.md` y
`AGENTS.md` decían, en «Consola en Windows», que una clave «acabo expuesta y
hubo que rotarla». Daniel: «nunca se han expuesto claves que haya tenido que
rotar, esa información es falsa». Se quita el relato y se conserva la regla.
El commit que la introdujo, `5e3ffbb`, decía «hay que rotarla», no «hubo».

Después, el mismo día, Daniel: «elimina lo de rotar claves, ninguna ha sido
expuesta». Se quitan de la documentación viva las anotaciones de agentes que
lo daban por hecho o por pendiente: el paso 4 y el título de `LA-036`, el
«Pendiente aparte» y el inciso «se rotó» de `LA-044`, la frase de la «Deuda
del entorno» de `CURRENT-TASK.md` y la mención de `PROJECT-STATE.md`. **No hay
ninguna clave pendiente de rotar.** No se reescribe la entrada de este
registro del 2026-09-02 que cierra con «rotar la clave […], que paso por el
chat» (punto 7 del protocolo): esta entrada la corrige. Tampoco se tocan las
menciones a la rotación del secreto de registro del gateway, que fue una
operación planificada y autorizada, no una exposición.

### 2026-10-07 — Claude — `SEG-SYNC-001`: sincronización v2, fase 1 (turnos y medios)

- Estado anterior: `6da3a6a`. La sincronización v1 nunca había funcionado y
  la bóveda no tenía copia. Daniel aprobó el arreglo y autorizó desplegar y
  migrar (`LA-061` hecha: Wrangler con sesión).
- Diseño: `wf_030f5df2-696`, con 3 lectores, 3 propuestas, 6 críticas y una
  síntesis. Sale sin migración y en dos fases.
- Daniel respondió las 7 preguntas de F2 (`CURRENT-TASK.md`) e hizo la copia
  a mano de `LA-049`.
- Construcción: `wf_c5b33936-911`. Primero el gateway y el contrato, después
  Studio, dos rondas de revisión con verificación (9 + 4 defectos
  confirmados y corregidos; el crítico era el recorte a 1000 filas de
  PostgREST, que habría cortado el manifiesto) y el check.
- Archivos:
  - `packages/shared/src/vault-sync-v2.ts` (nuevo);
  - en el gateway, `handlers/vault-sync-v2.ts` (nuevo), `supabase.ts`,
    `repository.ts`, `object-store.ts`, `vault-auth.ts`, `env.ts`,
    `index.ts` y el doble `fake-supabase.fixture.ts`;
  - en Studio, `sync.ts`, `media-sync.ts`, `sync-coordinator.ts`,
    `sync-http.ts`, `sync-state-store.ts`, `sync-deleted-store.ts`,
    `sync-anchor-store.ts`, `conversation-store.ts`, `vault-service.ts`,
    `handlers.ts`, `useVault.ts`, `Vault.tsx` y `vault-sync-status.ts`;
  - `docs/CLOUDFLARE.md`, y las pruebas de todo.
- Resultado: `npm run check` a solas en verde (239 archivos, 5214 pruebas) y
  dry-run del gateway con salida 0 (605,68 KiB).
- Decisión: `D-110`.
- Siguiente paso: commit, apuntar la versión activa del Worker, desplegar con
  `--keep-vars` y comprobar sin datos: `/health`, capacidades con 401 y v1
  con 426. Después, con Daniel: reiniciar Studio, probar con una conversación
  desechable y hacer la sincronización completa.

### 2026-10-05/06 — Claude — `INV-FONDO-001` e `INV-LLAVE-001`: el trabajo de fondo parado y la llave en bucle

- Estado anterior: `ae41d2e`. Daniel probó el 30/09, y el registro mostraba
  desde el 28/09 negativas, fallidas e `invalid` en los tres trabajos de fondo
  por CLI, la lista de pendientes congelada y una «tasa» de derivaciones de 3 a
  10 por segundo.
- Investigación: flujo `wf_b54b06d5-73d`, con 32 agentes, tres lentes por
  frente y un escéptico y un reproductor por causa. Causas y evidencia en
  `CURRENT-TASK.md` y `D-109`. Resultado: el `claude` de la consola no tenía
  sesión desde el 28/09 06:48Z, Luxy disfrazaba el error de respuesta y lo
  contaba como negativa, y la «llave en bucle» no existía.
- Arreglo: flujos `wf_6f8b7a28-515` (implementación en dos partes, dos rondas
  de revisión con verificación y check) y `wf_d5bb2e3c-e86` (dos rondas más
  sobre lo corregido, y check). 16 defectos importantes confirmados y
  corregidos, casi todos en la atribución de la espera, con casos de bucle y
  de bloqueo. Quien coordina leyó la última corrección: el contador
  `generation` de `MemoryRelink`, el resultado interno `blocked` y el tercer
  parámetro de `mergeCatalogRound`.
- Archivos: `apps/agent` (`claude.ts`, `codex.ts`, `job-runner.ts`,
  `local-turn.ts`, `agent.ts`, `runtime/host-entry.ts`, y la prueba nueva
  `providers/cli-failure.test.ts`), `packages/shared` (`constants.ts`,
  `types.ts`, `host-protocol.ts`) y `apps/desktop` (`auxiliary-cooldown.ts`,
  nuevo, `relation-sync.ts`, `relation-refusal.ts`, `relation-selection.ts`,
  `relation-diagnostics.ts`, `memory-relink.ts`, `memory-relink-store.ts`,
  `recap-sync.ts`, `vault-service.ts`, `ipc/handlers.ts`, `shared/ipc.ts`,
  `useVault.ts`, `Vault.tsx`, `vault-auxiliary.ts`, `vault-sweep.ts`,
  `vault-lock-reset.ts`, `vault-recap-row.ts`), con sus pruebas: 38 archivos
  de código modificados y 6 nuevos (`auxiliary-cooldown.ts`,
  `relation-refusal.ts` y cuatro de pruebas).
- Fuera del código:
  - Daniel volvió a iniciar sesión (`LA-059`), comprobado con el entorno
    restringido de Luxy.
  - A petición suya, Claude movió a la Papelera 153 transcripciones en claro
    del trabajo de fondo y 5 carpetas de pruebas (`LA-060`). Falta vaciarla.
  - La skill `abrir-luxy` lanza ahora con `Start-Process`: con
    `run_in_background` el tope de 30 minutos cerró la Luxy de Daniel el
    05/10.
- Hallazgo aparte: el 06/10, DeepSeek-V4-Pro de la pasarela escribe sólo la
  escena, sin bloque de foto ni de memoria. Con V4-Flash la foto sale.
- Resultado: `npm run check` a solas en verde (`TEST-RESULTS.md`). **No visto
  en Electron.**
- Commit: `2a87775`, autor Daniel, sin firmas.
- Comprobado en uso real el 06/10 entre las 15:00 y las 15:16Z, con Luxy
  reiniciada y un mensaje a Lía: 9 llamadas a Claude Code `completed`; 3
  conversaciones y 12 escenas catalogadas sin fallos; 5 pendientes apuntados y
  1 cerrado, sin negativas; la fila falsa recuperada y la memoria del enganche
  reescrita (`ready`, nada que cambiar). Detalle en `CURRENT-TASK.md`.
- Siguiente paso: lo que elija Daniel. `INV-APUNTA-001` baja de prioridad
  porque el extractor sí apunta.

### 2026-09-29 — Claude — `REV-CUATRO-FRENTES-001`: la documentación de la novena y la décima ronda, escrita una sola vez

- Estado anterior: `f77efb6` (la octava ronda) con `npm run check` a solas en
  verde (4716) y, sin commitear, la novena y la décima ronda de código. Los
  documentos se habían ido parcheando ronda a ronda y se contradecían sobre qué
  estaba revisado: tres de los ocho defectos importantes que el diario de la
  revisión de la octava (`r3:*` de `wf_db3de991-06e`) lista eran eso, y decían
  que la octava no tenía revisión ni check.
- Objetivo: una sola versión, escrita desde los diarios de los dos flujos
  (`wf_db3de991-06e` y `wf_8a121503-c1f`), de qué se hizo, qué se revisó, con
  qué `npm run check` y qué queda abierto. Sin tocar código, sin commit, sin
  push.
- Archivos: `DECISIONS.md` (líneas de Estado de `D-105` a `D-108`; novena y
  décima ronda y «Lo que queda abierto» en `D-105`, `D-106`, `D-107` y `D-108`;
  el orden del veredicto y la tabla de GLM y DeepSeek en `D-107`; la firma, los
  estados, «Cuándo se dispara», «El turno», «Borrar» y el registro en `D-108`),
  `CLAUDE.md` y `AGENTS.md` (la misma redacción: lo heredado pasa a pendiente
  solo cuando un turno lo usa, el borrado quita la reescrita antes,
  `erasingInFlight` por conversación y el orden del veredicto),
  `docs/ENGANCHE-DISENO.md` (la firma y los topes, marcados como sustituidos),
  `CURRENT-TASK.md` (bloque nuevo arriba, índice, estados de los tres frentes y
  las rondas viejas que decían «sin revisión»), `PROJECT-STATE.md`,
  `MASTER-PLAN.md` (el bloque que se contradecía, reescrito entero),
  `TEST-RESULTS.md` (los tres checks a solas y las pruebas de lo tocado), este
  archivo y `LOCAL-ACTIONS.md` (`LA-052` pide antes `LA-049`, `LA-055` con el
  orden del veredicto, `LA-057` con los textos nuevos y `LA-058`, nueva).
- Cierra los siete defectos de documentación de la revisión de la octava y los
  dos de la revisión de la décima (`raicesComunes` y `frasesSinMedir` en
  `D-105`; el orden del veredicto en `D-107` y `LA-055`).
- Finales de línea: todos los documentos tocados siguen en CRLF, comprobado por
  bytes; las sustituciones se hicieron con un script que normaliza y vuelve a
  CRLF (`scratchpad/apply.py`), porque la herramienta de edición no casa texto
  de varias líneas en archivos CRLF.
- Resultado: `packages/shared/src/docs.test.ts` (ver `TEST-RESULTS.md`). No se ha
  ejecutado `npm run check` entero después: va a solas al final.
- Siguiente paso: una ronda que corrija los dos importantes de `ecoRecientes`
  (`CURRENT-TASK.md`, bloque de arriba); y de Daniel, `LA-049` y `LA-058`.

### 2026-09-29 — Claude — `REV-CUATRO-FRENTES-001`: décima ronda, lo que encontró la revisión de la novena

- Estado anterior: la novena ronda sin commitear, revisada por seis revisores
  (medida, razonamiento, equivalencia, pantalla, regresión y privacidad):
  trece defectos, tres importantes. Su `npm run check` a solas: salida 0, 229
  archivos, 4741 en verde y 12 omitidas.
- Archivos: `apps/desktop/src/main/vault/recent-echo.ts` (`supportedHere` con
  las raíces que cuentan, `frasesSinMedir`), `memory-relink.ts` (`noteLink` con
  `not-needed`, `noteInheritedMemoryUsed` generalizado, `inheritedUnnoted`,
  soltar antes de `excluded`), `apps/desktop/src/main/ipc/handlers.ts`
  (`releaseRelinkBeforeForget`, `settleRelinkAfterForget`, `replaceRelinkFresh`,
  el turno fantasma de `inheritedTravels`, comentarios),
  `apps/desktop/src/renderer/vault-recap-row.ts` y `vault-character-link.ts`
  (las cifras de `lossy` y `vague`, sin «con esas cifras»), y sus pruebas.
- Cada prueba nueva se vio fallar con su arreglo revertido por separado.
- Resultado: revisada por otros seis revisores, con `npm run check` a solas en
  verde (229 archivos, 4751 y 12 omitidas). Dejaron dieciséis defectos, dos
  importantes, **sin corregir** (`CURRENT-TASK.md`).

### 2026-09-29 — Claude — `REV-CUATRO-FRENTES-001`: novena ronda, lo que encontró la revisión de la octava

- Estado anterior: `f77efb6`, la octava ronda, revisada por ocho revisores con
  `npm run check` a solas en verde (228 archivos, 4716 y 12 omitidas). Su diario
  lista ocho defectos importantes y veintiún menores.
- Tres agentes a la vez, cada defecto comprobado en el código antes de tocarlo:
  - medida: `recent-echo.ts`, `recent-echo.test.ts` y
    `packages/shared/src/vault-recent-memories.ts` (`sentencesOf` exportada);
  - razonamiento: `packages/shared/src/reasoning-control.ts` y su prueba,
    `apps/agent/src/providers/providers.test.ts` y la pista de `Config.tsx`;
  - enganche y pantalla: `memory-relink.ts`, `handlers.ts`, `ipc.ts`,
    `vault-character-link.ts`, `vault-recap-row.ts`, `Vault.tsx`, `Config.tsx`,
    `Config.test.ts` (nuevo) y sus pruebas.
- No se sostuvieron: la foto de perfil en una nacida (es lo correcto), la
  recencia de `D-105` desde el enganche (decisión) y «la página de Z.AI no lo
  dice» (vale para su guía, no para la página de cada modelo).
- Resultado: revisada por seis revisores, con `npm run check` a solas en verde
  (229 archivos, 4741 y 12 omitidas); lo que encontraron lo corrige la décima.
  El detalle de las pruebas, en `TEST-RESULTS.md`.

### 2026-09-29 — Claude — `REV-CUATRO-FRENTES-001`: octava ronda, lo que encontró la revisión de la séptima

- Estado anterior: la séptima ronda sin commitear. Ocho revisores
  (equivalencia, razonamiento, resumen, bóveda, regresión, privacidad, pantalla
  y documentación) sobre ella: siete defectos importantes y veintisiete menores.
  Su `npm run check` a solas: **salida 1**, una prueba caída por tiempo
  (`account-client.test.ts`, 4699 en verde, 1 caída, 12 omitidas).
- Objetivo: corregirlos, comprobando cada uno en el código antes de tocarlo. Sin
  commit, sin push, sin desplegar.
- Archivos (código): `packages/shared/src/reasoning-control.ts` (suelo de 64
  tokens, etiquetas citadas, comentarios), `vault-recent-memories.ts` (frases
  de medir), `vault-owner.ts` (`lastForeignSequence`);
  `apps/agent/src/providers/sse.ts` (`reasoningOf`);
  `apps/desktop/src/main/vault/memory-relink.ts` (`sweep`, el atajo de `applied`,
  la cumplida suelta su texto), `recent-echo.ts` (nombres fuera,
  `raicesComunes`), `conversation-store.ts` (`ownerWithAuthorship`);
  `apps/desktop/src/main/ipc/handlers.ts` (`markRelinkApplied` en el turno y en
  `recientes`, fuera `appliedOnly`, `relinkCandidates` y la pasada tras cada
  envío, «Volver a la de antes», `ownerForView`, `turn-image` solo de pago,
  `SEND_CUT_BY_LOCK.imageLost`, el motivo de la imagen perdida, `ignoreWords` en
  `ecoRecientes`); `apps/desktop/src/shared/ipc.ts` (`foreignUpTo`);
  `apps/desktop/src/renderer/vault-character-link.ts` (firma, confirmación),
  `vault-recap-row.ts` (textos de la fila, recortadas),
  `pages/Vault.tsx` (acuse, tooltip, pie de la casilla), `pages/Config.tsx`
  (pista de razonamiento, aviso de DeepSeek).
- Archivos (pruebas): `reasoning-control.test.ts`, `sse.test.ts`,
  `vault-recent-memories.test.ts`, `vault-owner.test.ts`, `recent-echo.test.ts`,
  `memory-relink.test.ts`, `conversation-relink.test.ts`,
  `conversation-owner.test.ts`, `private-turn-image.test.ts`,
  `vault-lock-coordinator.test.ts`, `vault-character-link.test.ts`,
  `vault-recap-row.test.ts`, `account-client.test.ts` (tope propio).
- Archivos (documentos): `DECISIONS.md` (`D-105` a `D-108`), `CLAUDE.md` y
  `AGENTS.md` (la regla de `turn-image`), `LOCAL-ACTIONS.md` (`LA-053`, `LA-055`,
  `LA-057`), este archivo, `CURRENT-TASK.md`, `PROJECT-STATE.md`,
  `MASTER-PLAN.md` y `TEST-RESULTS.md`.
- Cambios de criterio que se deshacen: la séptima no llevaba la reescrita `ready`
  a sus otras conversaciones (ahora sí, apuntándola antes) y firmaba todas las
  respuestas con dueño (ahora, las de dueño por turno como en `a45953b`).
- Resultado: ver `TEST-RESULTS.md`. **Sin `npm run check` entero, sin revisión y
  nada visto en Electron** entonces; después, commiteada en `f77efb6`, la
  revisaron ocho revisores con el check a solas en verde (4716).
- Siguiente paso: la revisión de esta ronda y `npm run check` a solas (hecho;
  siguió la novena ronda, arriba).

### 2026-09-29 — Claude — `REV-CUATRO-FRENTES-001`: séptima ronda, lo que encontró la revisión de los cuatro frentes

- Estado anterior: `a45953b` con `npm run check` en verde; sin commitear, la
  sexta ronda de `REV-TRES-ENCARGOS-001`, `F34-RAZONAMIENTO-001`,
  `F33-RECUERDO-ENTERO-001` y `F33-IGUAL-001`. Ocho revisores sobre los cuatro
  (aquí decía «cinco»), con un `npm run check` a solas en verde sobre ellos (228
  archivos, 4677 pruebas y 12 omitidas; aquí faltaba): diez defectos importantes
  y veintitrés menores (decía «veinticuatro»).
- Objetivo: corregirlos, comprobando cada uno en el código antes de tocarlo. Sin
  commit, sin push, sin desplegar.
- Archivos (código): `packages/shared/src/vault-relink.ts` (guarda, `summaryChanged`,
  `MEMORY_RELINK_OUTCOMES`, el encargo), `vault-recap.ts` (`wordsKeptShare`,
  `countedWords`, `sameEntryText`), `reasoning-control.ts` (vuelta con
  herramientas, etiquetas, DeepSeek); `apps/desktop/src/main/vault/memory-relink.ts`
  (ficha retroactiva, `repairSlicedMemory`, `stalledThisSession`),
  `memory-relink-store.ts` (borrar sin fila), `recent-echo.ts` (control en los dos
  lados), `vault-lock-coordinator.ts` (comentario);
  `apps/desktop/src/main/ipc/handlers.ts` (`erasingInFlight`, `forgetRelink`,
  `relinkOutcome`, `inheritedMemory`, `appliedOnly`, `formatPresented`, motivos de
  rechazo, `sin-limpiar`, `ecoRecientesControl`); `apps/desktop/src/shared/ipc.ts`;
  `apps/desktop/src/renderer/vault-recap-row.ts` (`describeRelinkOutcome`,
  añadidas, sin memoria propia, atascada), `vault-character-link.ts`
  (confirmación), `useVault.ts`, `pages/Vault.tsx`, `pages/Config.tsx`.
- Archivos (pruebas): `vault-relink.test.ts`, `reasoning-control.test.ts`,
  `providers.test.ts`, `memory-relink.test.ts`, `memory-relink-store.test.ts`,
  `recent-echo.test.ts`, `conversation-relink.test.ts`,
  `conversation-owner.test.ts`, `vault-recap-row.test.ts`,
  `vault-character-link.test.ts`.
- Documentos: `CLAUDE.md` y `AGENTS.md` (mismas tres frases), `D-105`, `D-106`,
  `D-107` y `D-108` (séptima ronda), `LA-053`, `LA-055`, `LA-056`, `LA-057`,
  `CURRENT-TASK.md`, `PROJECT-STATE.md`, `MASTER-PLAN.md`, `TEST-RESULTS.md`.
- Comandos ejecutados y resultado real: ver `TEST-RESULTS.md`, entrada del 29/09
  de esta ronda.
- Decisiones: la reescritura de una enganchada sin memoria sellada espera a la
  primera que se selle, en vez de reescribir la ficha retroactiva (se saltaría la
  aprobación y la cobertura de `D-101`); una vuelta con herramientas y poca prosa
  sale `unclear`; cortar la bóveda NO cancela la imagen del turno (lo decide
  Daniel).
- No hecho: `npm run check` completo y `npm run build` (se pasan al final, a
  solas); revisión de esta ronda; nada visto en Electron; nada medido contra la
  pasarela ni contra conversaciones reales; la sonda sin `recientes`; la ficha
  retroactiva encadenada con la palabra partida.
- Siguiente paso: revisión de esta ronda y `npm run check` a solas.

### 2026-09-29 — Claude — `F33-IGUAL-001`: una conversación enganchada, igual que una empezada con su personaje (`D-108`)

- Estado anterior: `a45953b` con `npm run check` en verde; el worktree traía sin
  commitear la sexta ronda de `REV-TRES-ENCARGOS-001`, `F34-RAZONAMIENTO-001` y
  `F33-RECUERDO-ENTERO-001`, y **la construcción a medias de este mismo frente**:
  un agente del flujo `wf_db3de991-06e` la empezó el 28/09 y se cortó al lanzar
  la prueba de integración (la máquina se suspendió con la prueba en marcha). Se
  ha conservado todo lo que dejó y se ha revisado contra el diseño y la
  refutación.
- Objetivo: el criterio de Daniel —«que en resumen no hubiese diferencia con si
  hubiese empezado la conversacion con ella»— con el diseño
  `disenar:equivalencia` y su refutación `refutar:equivalencia` (flujo
  `wf_b1411ff7-0ef`). Sin commit, sin push.
- Archivos (nuevos): `packages/shared/src/vault-relink.ts` y su prueba;
  `apps/desktop/src/main/vault/memory-relink-store.ts`, `memory-relink.ts` y sus
  pruebas; `apps/desktop/src/main/ipc/conversation-relink.test.ts`.
- Archivos (cambiados): `packages/shared/src/vault-recap.ts`
  (`compareMemoryEntries` con `shortened`), `vault-image-request.ts`
  (`isProfilePhotoOf`), `index.ts`; `apps/desktop/src/main/ipc/handlers.ts`
  (`effectiveSealed`, `forgetRelink`, `ensureProfilePhoto`, IPC
  `vaultMemoryRelinkDecide`, disparos al enganchar y tras cada envío,
  `memoriaReescrita`), `main/vault/conversation-store.ts` (`latestMemoryRecord`,
  `ownerEventId`), `main/index.ts`, `shared/ipc.ts`, `shared/channels.ts`,
  `preload/index.ts`, `renderer/vault-character-link.ts` (firma, separador,
  confirmación, `syncParagraph`, `linkedOwnerHint`), `renderer/vault-recap-row.ts`
  (`describeRelink`), `renderer/pages/Vault.tsx`, `renderer/useVault.ts`; pruebas
  `vault-character-link.test.ts`, `vault-recap-row.test.ts`,
  `vault-image-request.test.ts`, `relation-selection.test.ts`.
- Lo que hizo este turno sobre lo heredado: arreglar la prueba de integración (un
  `avatarObjectKey` inválido tiraba el montaje) y darle a ella y a
  `memory-relink.test.ts` topes de tiempo propios; la confirmación dice ahora
  cuánto puede perderse («Si quita o recorta una o dos, se aplica igual»), no
  promete «con su ficha» cuando la ficha está vacía y ya no dice «detrás» de los
  pendientes sino «en la misma cola» (la pasada puede colarse entre dos tandas);
  una prueba que fija que una negativa en la relectura no calla los pendientes
  (diferencia 5, que el diseño describía mal); y los documentos.
- Los ocho fallos de la refutación: cerrados, uno por uno, en `D-108`.
- Resultado: pruebas de lo tocado, `npm run typecheck` y eslint de lo tocado en
  verde; mutaciones comprobadas (`TEST-RESULTS.md`). `conversation-owner.test.ts`
  (no tocado) cae por tiempo con la máquina cargada, también a solas. **No se ha
  ejecutado `npm run check` entero** ni nada en pantalla, y ningún CLI ha hecho
  todavía una reescritura real.
- Siguiente paso: `npm run check` a solas; después `LA-057`.

### 2026-09-28 — Claude — `F33-RECUERDO-ENTERO-001`: la memoria entera de sus dos últimas conversaciones (`D-105`, quinta ronda)

- Estado anterior: `a45953b` con `npm run check` en verde; el worktree traía sin
  commitear la sexta ronda de `REV-TRES-ENCARGOS-001` y `F34-RAZONAMIENTO-001`,
  que no se han tocado salvo en los archivos compartidos, leídos antes.
- Objetivo: la decisión de Daniel —con la casilla de `D-105` le llega la memoria
  entera de cada una, y solo la memoria— con el diseño `disenar:resumen-entero`
  y su refutación `refutar:resumen-entero` (flujo `wf_b1411ff7-0ef`). Sin commit,
  sin push.
- Archivos:
  - `packages/shared/src/schemas.ts`: `clipAtWord`, `repairSlicedText`,
    `repairSlicedMemory`, `memoryCapsFor`, `SEALED_MEMORY_CAPS`,
    `RECAP_MEMORY_CAPS` y los topes con nombre; `normalizeConversationMemory`
    corta en palabra;
  - `packages/shared/src/vault-recap.ts`: `clipAtWord` en
    `normalizeRecapMemory`, `clampRecapMemory` (el corte que queda en disco),
    `restoreRecapAnchor` y `deduceRecap`; `RECAP_SUMMARY_CHARS` y
    `RECAP_ENTRY_CHARS` salen de `RECAP_MEMORY_CAPS`;
  - `packages/shared/src/vault-recent-memories.ts`: reescrito. Memoria entera
    sin `plan`/`openQuestions`, salvaguarda de 6.000 que quita lo más viejo por
    posición relativa, aviso de tramos, arreglo de la huella del `slice`,
    `RecentPhrase` con su parte y `RECENT_MEMORIES_FORMAT = 2`;
  - `packages/shared/src/vault-prompt.ts`: cabecera y regla de lo que dura / lo
    que era de entonces en `recientes`; el bloque `memoria` presenta arreglado lo
    guardado con el `slice`;
  - `apps/desktop/src/main/vault/recent-echo.ts`: formato 2 (`frases`,
    `frasesDeUnaRaiz`, `porCampo`, control con exclusión e igualación);
  - `apps/desktop/src/main/ipc/handlers.ts`: `usableRecentMemory` (con los
    `gaps` de la ficha), la tercera fijada al montar el prompt, `recientes` con
    `formato`, `hechos`, `lecciones`, `cortadasAlGuardar` y `huecos`,
    `memoriaCortadasAlGuardar`, el control leído al final en su propio `try` y
    `ecoRecientesControl`;
  - textos: `vault-character-link.ts` (casilla, confirmación, soltar),
    `Vault.tsx` (pie y «Memoria de lo ya hablado»), comentario de
    `character-store.ts`;
  - pruebas: `memory-clip.test.ts` (nueva), `vault-recent-memories.test.ts`
    (reescrita: fijaba los topes que desaparecen), `vault-prompt-recent.test.ts`,
    `conversation-memory.test.ts` (1.200/240 justos pasan a «≤ y acaba en
    palabra con …»), `vault-recap.test.ts`, `recent-echo.test.ts`,
    `conversation-owner.test.ts` (recaps configurables; tres pruebas nuevas),
    `vault-character-link.test.ts`;
  - documentos: `DECISIONS.md` (`D-105`, quinta ronda y notas de sustitución),
    `CLAUDE.md` y `AGENTS.md` (misma frase), `LOCAL-ACTIONS.md` (`LA-056`;
    `LA-052` y `LA-054` con el nombre nuevo), `CURRENT-TASK.md`,
    `PROJECT-STATE.md`, `MASTER-PLAN.md`, `TEST-RESULTS.md`.
- Los once fallos de la refutación, cerrados: fichas cortadas a 400/160 en
  `clampRecapMemory` (y su huella propia al presentar); tercera fijada al montar
  el prompt; exclusión del control por copia encadenada; igualación del número
  de frases y `frasesDeUnaRaiz`; `gaps` de la ficha en `recientes`; salvaguarda
  por lo más viejo y con el orden de `clampRecapMemory`; «Hechos» sin «de
  entonces» y una regla que separa lo que dura; el pie ya no dice que lo
  pendiente «vuelve por su lado»; la limpieza también en el bloque `memoria`;
  textos de la rama sin memoria propia, de soltar y comentarios con «resumen
  corto»; la cifra del prompt es n=203 (p50 18.576, máx 23.947), comprobada
  leyendo solo enteros de `studio.log`.
- Resultado: pruebas de lo tocado y `npm run typecheck` en verde (ver
  `TEST-RESULTS.md`). **No se ha ejecutado `npm run check` entero** ni nada en
  pantalla.
- Siguiente paso: `npm run check` a solas; después `LA-056`.

### 2026-09-28 — Claude — `F34-RAZONAMIENTO-001`: el razonamiento por modelo (`D-107`)

- Estado anterior: `a45953b` con `npm run check` en verde; el worktree traía los
  cambios sin commitear de la sexta ronda de `REV-TRES-ENCARGOS-001`, que no se
  han tocado.
- Objetivo: el control de razonamiento por modelo que Daniel aprobó para
  probarlo, con el diseño `disenar:razonamiento` y su refutación
  `refutar:razonamiento` (flujo `wf_b1411ff7-0ef`). Sin commit, sin push.
- Archivos:
  - nuevo `packages/shared/src/reasoning-control.ts` (+ prueba): tabla por
    modelo con la fuente de cada regla, `reasoningRequestFields`,
    `reasoningLogFields`, `countReasoningTagChars`, `classifyReasoningEvidence`;
  - `packages/shared/src/sampling.ts`: `reasoningMode` en
    `samplingParametersShape`; la entrada por modelo lo cuenta como parámetro;
  - `packages/shared/src/types.ts` y `provider-call.ts`: el campo en
    `HttpProviderConfig` y seis campos nuevos en `ProviderCallRecord`;
  - `apps/agent/src/providers/sse.ts`: lee `reasoning`, `reasoning_tokens` y los
    argumentos de herramientas;
  - `apps/agent/src/providers/http-provider.ts`: el razonamiento en los dos
    cuerpos, las ramas sin transmisión leen el razonamiento, el registro lleva
    el veredicto y el aviso de límite agotado sugiere «Sin razonar»;
  - `apps/desktop/src/renderer/http-provider-config.ts` y `pages/Config.tsx`:
    selector «Razonamiento» junto a la temperatura, en los dos formularios;
  - `DECISIONS.md` (`D-107` y nota en `D-082`), `CLAUDE.md`, `AGENTS.md`,
    `LOCAL-ACTIONS.md` (`LA-055`), `CURRENT-TASK.md`, `PROJECT-STATE.md`,
    `MASTER-PLAN.md`, `TEST-RESULTS.md`.
- Los ocho fallos de la refutación, cerrados:
  1. `visiblePorToken` salía `[REDACTADO]` (comprobado con `isSecretKeyName`):
     se llama `charsPerOutput`, y una prueba escribe la línea de verdad y la
     compara campo a campo.
  2. Groq no podía usarlo: `reasoningMode` vive en `samplingParametersShape`, así
     que el nivel superior de `providers.http` lo admite; las reglas de Groq
     exigen el host `api.groq.com`.
  3. `<think>` dentro del texto: se cuenta (`reasoningTagChars`) y da veredicto
     `visible`; Qwen en Groq con low/high pide `reasoning_format:'parsed'`.
  4. Falso «oculto» con herramientas: el cociente suma nombres y argumentos.
  5. DeepSeek con low/high sería un fallo nuevo (400 con `tools`, medido que hoy
     no razona): solo se ofrece `off`.
  6. La expresión de «otros glm» atrapaba variantes de la 5.3: anclada con `$`;
     prueba con `glm-5.3-air`, `glm-5.4` y sufijos.
  7. qwen3.8-max: la documentación leída se contradice; solo `off`, que vale con
     las dos lecturas.
  8. Número de decisión: comprobado libre al escribir (`D-106` era la última).
- Comprobado que las pruebas nuevas FALLAN sin el cambio: siete mutaciones
  (quitar el campo de cada cuerpo, no sumar los argumentos, no leer `reasoning`,
  no leer las ramas sin flujo, la expresión de GLM antigua, el refine sin el
  razonamiento); las siete fallan.
- Resultado: ver `TEST-RESULTS.md`. **Sin `npm run check` entero, sin revisión y
  sin probar contra la pasarela** entonces; después lo revisaron ocho
  revisores, con el check a solas en verde (4677).
- Siguiente paso: `npm run check` a solas; luego `LA-055`.

### 2026-09-28 — Claude — `REV-TRES-ENCARGOS-001`, sexta ronda: Win+L espera la imagen del turno, la verdad de la verificación y los menores de «ya salió»

- Estado anterior: quinta ronda revisada por cinco revisores (`r3:*`) y
  `npm run check` a solas en verde (222 archivos, 4531 pruebas y 12 omitidas),
  commiteada en `a45953b`. La corrección del 28/09 hizo tres rondas de cinco
  revisores, una tras cada ronda de arreglos de la tercera a la quinta, y las
  tres pasaron `npm run check` a solas (4511, 4520 y 4531 pruebas). La revisión
  de la quinta dejó tres defectos importantes y menores.
- Objetivo: cerrar los tres importantes, los menores baratos y seguros, y
  comprobar si un turno que lanza con la bóveda abierta deja el mensaje escrito
  sin respuesta. Sin commit, sin push, sin desplegar.
- Causa demostrada:
  - Win+L: `onReplySaved` soltaba la espera `reply` y abría una `image`, y el
    coordinador solo aplazaba por `reply`: el cierre pendiente se cumplía en la
    vuelta siguiente del reloj con la imagen del turno ya arrancada.
  - «llegué», «busqué», «empecé», «pagué»: `stem()` los deja en «llegu»,
    «busqu», «empec», «pagu» (comprobado con un script en el scratchpad); la
    tabla de pagar generaba «page».
  - «cuéntame» casaba con «te cuento» por la regla del prefijo (5 letras, dos de
    sobra), no por la tabla.
  - El turno que lanza con la bóveda abierta: ya lo retiraba el `catch` del
    envío (`retireUnansweredTurn`) desde la cuarta ronda. No había defecto.
- Archivos leídos: el diario de la revisión (`r3:*`), `CLAUDE.md`, `D-098`,
  `D-102`…`D-106`, `vault-lock-coordinator.ts`, `vault-service.ts`,
  `handlers.ts` (envío, espera, borrado, retirada), `raise-roots.ts`,
  `turn-index.ts`, `relation-diagnostics.ts`, `Vault.tsx`, `ipc.ts`,
  `useVault.ts`, `sync.ts`, `vault-character-link.ts`, `xavira.ts` y `horde.ts`
  (plazos de la generación), `redact.ts` y las pruebas de todos ellos.
- Archivos modificados:
  - `apps/desktop/src/main/vault/vault-service.ts`: `UserWaitKind` gana
    `turn-image`.
  - `apps/desktop/src/main/vault/vault-lock-coordinator.ts`:
    `LOCK_SCREEN_TURN_IMAGE_GRACE_MS` (15 min) y `stillDeferred`, dos tramos con
    su tope; el registro del aplazamiento lleva `imagenesDelTurno`.
  - `apps/desktop/src/main/ipc/handlers.ts`: el envío espera la imagen de su
    turno como `turn-image`; borrar una conversación con un envío en vuelo se
    rechaza; comentarios de `whileUserWaits`, de `PrivateTurnProgress`, del
    rechazo del segundo envío y de las tres casillas.
  - `apps/desktop/src/main/vault/raise-roots.ts`: `spellingRoot` (qu→c, gu→g,
    z→c), `spelled` para la tabla de raíz corta, «leer» en la tabla, y el prefijo
    no vale en un verbo de la tabla.
  - `apps/desktop/src/main/vault/relation-diagnostics.ts`,
    `apps/desktop/src/shared/ipc.ts` y `apps/desktop/src/renderer/pages/Vault.tsx`:
    `herMentionsClear` es una cota superior, en el JSDoc y en pantalla.
  - `apps/desktop/src/renderer/vault-character-link.ts`: el salto de línea y la
    raya empiezan frase.
  - Comentarios: `useVault.ts`, `ipc.ts`, `ipc.test.ts`, `sync.ts`.
  - Pruebas: `vault-lock-coordinator.test.ts` (tres nuevas y el campo nuevo en
    dos), `private-turn-image.test.ts` (la clase de espera),
    `private-turn-vault-lock.test.ts` (borrar en vuelo; lanza en el primer
    mensaje; lanza con una línea detrás), `raise-roots.test.ts` (cuatro nuevas y
    cuatro pares más en la simétrica), `vault-character-link.test.ts` (una).
  - Documentos: `CLAUDE.md` y `AGENTS.md` (la regla de Win+L, iguales),
    `D-102` (nota), `D-104` (sexta ronda y el «QUIÉN ERES»), `D-106` (Estado, la
    quinta como bloque propio, sexta ronda), `LA-053`, `LA-054`,
    `CURRENT-TASK.md`, `PROJECT-STATE.md`, `MASTER-PLAN.md`, este registro y
    `TEST-RESULTS.md`.
- Comandos ejecutados: ver `TEST-RESULTS.md`, entrada de la sexta ronda; y los
  scripts de medida del revisor (`lente2/medir.ts` y `adversarias.ts`, con
  `vite-node`).
- Resultado real: ver `TEST-RESULTS.md`.
- Decisiones: el tope de la imagen del turno, 15 minutos desde que el
  coordinador ve ese tramo —desde el texto guardado o, si Win+L llega después,
  desde Win+L— (corregido en la séptima ronda: aquí decía «desde que el texto
  queda guardado»; lo decidió quien coordina que hubiera tope; la cifra cubre el
  presupuesto nominal del proveedor de pago, no su peor caso); no se tocan
  umbrales ni `stem()`.
- No hecho: `npm run check` completo (se pasa al final, a solas); ninguna
  revisión de esta ronda; nada visto en Electron; nada medido con conversaciones
  reales; que el proveedor de pago cobre al arrancar no se ha mirado en una
  factura.
- Siguiente paso: `npm run check` a solas y la revisión de la sexta ronda.

### 2026-09-28 — Claude — `REV-TRES-ENCARGOS-001`, quinta ronda: «traerme», «prepararte» y un envío por conversación

- Estado anterior: cuarta ronda cerrada; según el registro del flujo, `npm run
  check` completo en verde tras ella (222 archivos, 4520 pruebas y 12 omitidas).
  Cinco revisores sobre ella (el «seis» contaba el check): nada que rompa, dos
  defectos importantes de «ya salió» y catorce menores.
- Objetivo: cerrar los dos importantes y los menores baratos y seguros,
  verificando cada uno en el código antes. Sin commit, sin push, sin desplegar.
- Hipótesis o causa demostrada (las dos, reproducidas con el script de medida
  del revisor antes de tocar nada):
  - `sameRoot` consultaba la tabla de irregulares con la raíz tal cual: «traerm»
    no es ninguna clave, aunque `regularRoot('traerm')` sea «traer».
  - `stem('preparo')` es «prep» (dos recortes) y `regularRoot('preparart')` era
    «prepar» (uno): la regla del prefijo exige cinco letras y no los unía.
- Archivos leídos: el diario de la revisión (`r2:*`), `CLAUDE.md`,
  `raise-roots.ts`, `turn-index.ts`, `relation-selection.ts`, `handlers.ts`
  (envío, retirada, ficha editada), `vault-prompt.ts` (el `trim` del
  compositor), `useVault.ts` (envío), `Vault.tsx` (botón de enganchar, pista) y
  las pruebas de todos ellos; `D-103`…`D-106`.
- Archivos modificados:
  - `apps/desktop/src/main/vault/raise-roots.ts`: `verbOf` (tabla también sin
    pronombre); `regularRoot` quita pronombres simples y dobles del infinitivo o
    del gerundio y recorta lo que queda con `stem()`; la «n» de «nos» solo tras
    -ar/-ir; formas añadidas a venir, salir, dormir, dar, ver, traer y poner.
  - `apps/desktop/src/main/ipc/handlers.ts`: un segundo envío a la misma
    conversación se rechaza; sin `userRecordId` no se retira nada; la ficha de la
    bóveda se juzga con `trim`.
  - `apps/desktop/src/renderer/pages/Vault.tsx`: `title` del botón de enganchar
    desactivado; `trim` en la pista «Has cambiado su ficha».
  - `apps/desktop/src/renderer/useVault.ts`: comentario con el nombre real de la
    guarda.
  - Pruebas: `raise-roots.test.ts` (cinco nuevas), `relation-selection.test.ts`
    (§33, una), `private-turn-vault-lock.test.ts` (tres: «responde» y «lanza» con
    historial, y un envío por conversación), `conversation-owner.test.ts` (ficha
    de espacios), `owner-change-panel.test.ts` (el `title`).
  - Documentos: `D-103`…`D-106` (quinta ronda), `CLAUDE.md` y `AGENTS.md` (iguales),
    `CURRENT-TASK.md`, este registro, `TEST-RESULTS.md`.
- Comandos ejecutados: los dos scripts de medida del revisor
  (`medir-ya-salio*.ts`, con `vite-node`, antes y después); uno propio que
  compara la regla vieja con la nueva sobre 274 palabras inventadas; `vitest run`
  de 13 archivos tocados o vecinos (y, según `TEST-RESULTS.md`, `apps/desktop`
  entero, 113 archivos: esta línea solo nombraba una de las dos pasadas; nota de
  la sexta ronda); `tsc -p apps/desktop/tsconfig.renderer.json`
  y `tsconfig.node.json` con `--noEmit`; `eslint` de los archivos tocados.
- Resultado real: ver `TEST-RESULTS.md`, entrada de la quinta ronda.
- Decisiones: no se tocan umbrales ni `stem()`; la bolsa exacta sigue primero
  (`D-104`, quinta ronda).
- No hecho: `npm run check` completo; nada visto en Electron; ninguna medida
  con conversaciones reales. El texto «tu mensaje no se ha guardado» cuando la
  retirada no casa, y la ficha vigente que llega sin aviso a una conversación sin
  ficha sellada, quedan anotados sin arreglar.
- Siguiente paso: `npm run check` completo y la revisión independiente. (Hecho
  después: cinco revisores y `npm run check` a solas en verde, 222 archivos y
  4531 pruebas; commiteado en `a45953b`.)

### 2026-09-28 — Claude — `REV-TRES-ENCARGOS-001`, cuarta ronda: sincronizar a mitad de un envío, citas largas y lo que faltaba registrar

- Estado anterior: tercera ronda cerrada en main y en pantalla (dos agentes a la
  vez), `npm run check` completo en verde tras ella (222 archivos, 4511 pruebas y
  12 omitidas). Cinco revisores sobre ella (el «seis» contaba el check) dejaron
  tres defectos importantes y once menores.
- Objetivo: cerrarlos, verificando cada uno en el código antes. Sin commit, sin
  push, sin desplegar.
- Hipótesis o causa demostrada:
  - «Sincronizar» durante un envío subía el mensaje sin respuesta: el handler no
    miraba `sendInFlight` (venía de antes) y `removeLastTurn` quitaba «la última
    línea» sin saber cuál. Reproducido con pruebas que fallan sin el arreglo.
  - Con citas largas la nota «ya salió» casi no se dispara: cierto. Medido con
    texto inventado que bajar el listón mete falsos: no se baja (`D-104`).
  - Los documentos daban por pendiente la pantalla ya hecha: cierto, y ningún
    registro recogía ese trabajo.
- Archivos leídos: el diario de la revisión (`r1:*` de este flujo),
  `CLAUDE.md`, `CURRENT-TASK.md`, `D-103`…`D-106`, `handlers.ts`, `sync.ts`,
  `conversation-store.ts`, `raise-roots.ts`, `relation-selection.ts`,
  `relation-diagnostics.ts`, `turn-index.ts`, `Vault.tsx`, `useVault.ts`,
  `vault-character-link.ts` y las pruebas de todos ellos.
- Archivos modificados:
  - `apps/desktop/src/main/vault/conversation-store.ts`: `removeLastTurn(id,
    expectedRecordId?)` solo retira la última línea si es ese registro.
  - `apps/desktop/src/main/vault/sync.ts`: `isSending` en las dependencias;
    la conversación con un envío en curso se deja para la siguiente, mirado antes
    de subir y antes de cada escritura; `conversationsDeferred` en el resultado.
  - `apps/desktop/src/main/ipc/handlers.ts`: `userRecordId` en el progreso del
    turno; `retireUnansweredTurn` (corte por cierre y fallo con la bóveda
    abierta); el handler de sincronizar pasa `sendInFlight`.
  - `apps/desktop/src/main/vault/raise-roots.ts`: fuera la regla de la vocal
    final; tabla de cuatro verbos de raíz corta; comentario de la tabla corregido.
  - `apps/desktop/src/main/vault/relation-diagnostics.ts` y
    `apps/desktop/src/shared/ipc.ts`: `longQuotes`, `herMentionsClear`,
    `herMentionsLong` y `herMentionsClearLong` en `raising`; `conversationsDeferred`
    en el resultado de sincronizar.
  - Pantalla: `Vault.tsx` (la línea «Ya salió» del diagnóstico, el aviso de la
    conversación aplazada al sincronizar, «Aplicando el cambio…», `trim` de la
    ficha, sin salto al volver a la conversación, la pista de ficha editada),
    `useVault.ts` y `vault-character-link.ts` (nombre de la casilla).
  - Pruebas: `sync.test.ts` (+3), `conversation-store.test.ts` (+1),
    `private-turn-vault-lock.test.ts` (+2, y el doble retira por `recordId`),
    `raise-roots.test.ts` (+2), `relation-diagnostics.test.ts` (+1 y cuatro campos
    más en la que ya había), `vault-character-link.test.ts`, y los dobles de
    `appendTurn` de otras seis pruebas de `ipc/` devuelven un `recordId`.
  - Documentos: este registro, `CURRENT-TASK.md` (la parte de pantalla de la
    tercera ronda, registrada, y la cuarta ronda), `PROJECT-STATE.md`,
    `MASTER-PLAN.md`, `DECISIONS.md` (`D-103`…`D-106`), `LOCAL-ACTIONS.md`
    (`LA-052`, `LA-054`), `TEST-RESULTS.md`, `CLAUDE.md` y `AGENTS.md` (iguales).
- Comandos ejecutados: `vitest run` de lo tocado y de `apps/desktop` entero con
  `docs.test.ts`; `tsc -b tsconfig.build.json`; `tsc -p
  apps/desktop/tsconfig.renderer.json --noEmit`; `eslint` de los 21 archivos
  tocados; las pruebas nuevas contra el código sin arreglo; mediciones con texto
  inventado en el scratchpad (`r4/medir.ts`, `verbos`, `falso`).
- Resultado real: ver `TEST-RESULTS.md`, entrada de la cuarta ronda.
- Decisiones: no se baja el listón de «ya salió» para citas largas, se mide
  (`D-104`); retirar va por `recordId` (`D-106`); el nombre de la casilla dice
  «resumen corto» (`D-105`).
- No hecho: `npm run check` completo y `npm run build`; nada visto en Electron;
  nada medido con citas reales; los verbos de raíz corta que son otra palabra no
  se unen; el tope de 35 minutos sigue siendo por espera, no por envío.
- Siguiente paso: `npm run check` completo y la revisión independiente de las
  cuatro rondas; después, `LA-052`, `LA-053` y `LA-054`.

### 2026-09-28 — Claude — `REV-TRES-ENCARGOS-001`, tercera ronda: la parte de pantalla (registrada después)

- Lo hizo otro agente a la vez que la entrada de abajo y no dejó registro; se
  anota aquí para que nadie lo rehaga. Detalle en `CURRENT-TASK.md`, «Parte de
  pantalla de la tercera ronda».
- Archivos modificados: `apps/desktop/src/renderer/pages/Vault.tsx`, `useVault.ts`,
  `vault-character-link.ts`, `vault-character-link.test.ts` y
  `apps/desktop/src/main/owner-change-panel.test.ts` (nueva, estática sobre el
  texto del código).
- Resultado real, según ese agente y el revisor de pantalla: 39 pruebas en verde
  entre `vault-character-link.test.ts` y `owner-change-panel.test.ts`, `tsc` del
  renderer sin errores; después, el `npm run check` completo de quien coordina en
  verde (222 archivos). Nada visto en Electron.

### 2026-09-28 — Claude — `REV-TRES-ENCARGOS-001`, tercera ronda: main, shared y documentos

- Estado anterior: dos rondas de arreglos del 28/09 sin revisión independiente.
  Una tercera ronda de siete revisores dejó abierto un defecto que rompía, seis
  importantes y varios menores, y `npm run check` en ROJO por un TIMEOUT de 20 s
  en `account-manager.test.ts` con el equipo cargado por los revisores.
- Objetivo: cerrar lo de main, `packages/shared` y documentos (puntos 1, 2, 3, 4
  y 9 del encargo, y los menores baratos). **El renderer no se toca**: va otro
  agente detrás. Sin commit, sin push, sin desplegar.
- Hipótesis o causa demostrada: cada defecto se leyó en el código antes de
  tocarlo; los tres de código se reprodujeron con una prueba que falla sin el
  arreglo (quitándolo a mano y volviendo a ponerlo).
- Archivos leídos: el diario de la revisión (`r3:*`), `CLAUDE.md`,
  `AI-WORK-PROTOCOL.md`, `CURRENT-TASK.md` (bloques de `REV-TRES-ENCARGOS-001` y
  `F33-*`), `D-103`…`D-106`, `handlers.ts` (turno privado, corte por cierre y
  envío), `conversation-store.ts` (`removeLastTurn`), `relation-selection.ts`,
  `relation.ts`, `turn-index.ts`, `vault-service.ts` (esperas),
  `vault-lock-coordinator.ts`, `vault-recent-memories.ts`, `character-store.ts`.
- Archivos modificados:
  - `apps/desktop/src/main/ipc/handlers.ts`: `PrivateTurnProgress` gana
    `userTurnRetired` y `onReplySaved`; el turno sin respuesta marca que ya retiró
    el mensaje y el corte no retira otra línea; antes de generar la imagen del
    turno, el envío cambia su espera `reply` por `image`.
  - `apps/desktop/src/main/vault/raise-roots.ts` (nuevo) y
    `relation-selection.ts`: `clearlyRaises` cuenta como la misma raíz las formas
    de un mismo verbo, exige antes la bolsa laxa exacta y no toca umbrales.
  - `apps/desktop/src/main/vault/character-store.ts` y
    `vault-lock-coordinator.ts`: comentarios que ya no prometen «byte a byte» de
    más ni un Win+L aplazado por una imagen.
  - Pruebas: `raise-roots.test.ts` (nuevo), `relation-selection.test.ts`,
    `private-turn-vault-lock.test.ts`, `private-turn-image.test.ts` y
    `account-manager.test.ts` (60 s solo para la prueba de cuatro derivaciones).
  - Documentos: `DECISIONS.md` (tercera ronda de `D-103`…`D-106`, dos cifras
    viejas), `CLAUDE.md` y `AGENTS.md` (iguales entre sí), `LOCAL-ACTIONS.md`
    (`LA-053`), `CURRENT-TASK.md`, `PROJECT-STATE.md` (vuelve a CRLF),
    `MASTER-PLAN.md`, `TEST-RESULTS.md`, `docs/ROLEPLAY-EVOLUCION.md` y
    `docs/PENDIENTES-DISENO.md` (nota de estado).
- Comandos ejecutados: `node_modules/.bin/vitest run` de los archivos tocados y
  de `apps/desktop/src/main/ipc` y `apps/desktop/src/main/vault` enteros;
  `account-manager.test.ts` sola tres veces; `npm run typecheck`; `eslint` de los
  archivos de código tocados; las pruebas de texto inventado del revisor de
  promesas y una nueva de control, en el scratchpad.
- Resultado real: ver `TEST-RESULTS.md`, entrada de la tercera ronda.
- Decisiones: la ficha editada que sella main se mantiene (`D-103`, tercera
  ronda); Win+L se arregla en el código y no en el texto (`D-106`); los topes del
  resumen no se tocan (`D-105`).
- No hecho: todo lo de pantalla (lista en `CURRENT-TASK.md`, «Para el agente del
  renderer»); `npm run check` completo; la regla contra inventar promesas con el
  tope cerrado, `conversation-owners.json` ilegible y el fragmento final sin «…»
  quedan anotados en su decisión, sin arreglar.
- Siguiente paso: el agente del renderer; después `npm run check` y la revisión
  independiente. (Nota de la quinta ronda: ese bloque de `CURRENT-TASK.md` ya no
  existe; la cuarta ronda lo sustituyó por «Parte de pantalla de la tercera
  ronda: HECHA», y el paso del renderer está cumplido.)

### 2026-09-28 — Claude — `REV-TRES-ENCARGOS-001`, segunda ronda: lo que encontró la segunda revisión, corregido

- Estado anterior: la primera ronda de arreglos del 28/09, sin revisión
  independiente. Una segunda ronda de revisores dejó nueve defectos importantes,
  veintitantos menores y `npm run check` en ROJO: `conversation-owner.test.ts`,
  «engancha con la ficha de la boveda…», `expected 0 to be greater than or equal
  to 1` (220 archivos, 1 fallida, 4474 en verde, 12 omitidas).
- Objetivo: verificar cada defecto en el código antes de tocarlo y corregir lo
  que se sostiene. Sin commit, sin push, sin desplegar.

**Corregido (cada uno con su prueba):**

- `apps/desktop/src/main/ipc/conversation-owner.test.ts`: la prueba roja pasaba
  sola (26 de 26 en solitario) y fallaba con la suite entera: esperaba la
  relectura de fondo con un temporizador de 30 ms. Las tres esperas del archivo
  esperan ahora a lo que miran (`vi.waitFor`).
- `apps/desktop/src/main/ipc/handlers.ts`:
  - la ficha EDITADA en la bóveda se sella con el turno de una conversación ya
    empezada cuando cambia (regresión de `D-103`); una vacía no borra la sellada;
  - el turno con imagen guarda el texto de ella ANTES de generarla
    (`generacionAplazada`);
  - «prompt privado compuesto» gana `ecoOtras` y, dentro de `recientes`, `fuera`
    y `sinIndice`.
- `apps/agent/src/providers/claude.ts` y `codex.ts`: `--no-session-persistence` y
  `--ephemeral` en solo lectura, detectados en `--help` (Claude Code 2.1.267,
  codex-cli 0.154.0, comprobado el 28/09).
- `packages/shared/src/vault-prompt.ts`: la regla de la promesa que no consta,
  reescrita solo con tope o con resumen (apagado, byte a byte igual); el bloque
  `recientes` dice que lo prometido ahí no es un guion.
- `packages/shared/src/vault-recent-memories.ts`: primera frase y últimas del
  resumen, con « … »; decisiones a 160; `fuera` en las cifras.
- `packages/shared/src/vault-recap.ts`: la ficha retroactiva manda las promesas a
  `plan` (solo las fichas nuevas).
- `apps/desktop/src/main/vault/relation-selection.ts`: una cita de menos de tres
  raíces no cuenta nunca en `clearlyRaises`.
- `apps/desktop/src/main/vault/private-memory.ts`: `isBuilt()`.
- `apps/desktop/src/main/vault/account-manager.ts`: cerrar la sesión cierra la
  bóveda antes de esperar al servidor.
- `apps/desktop/src/renderer/useVault.ts` y `vault-lock-reset.ts`: los descartes
  de «¿Es de Lía?» en la purga; la purga anula la vista previa en vuelo; el
  descarte de una nueva no pasa a la siguiente; soltar vale como descarte.
- `apps/desktop/src/renderer/pages/Vault.tsx` y `vault-character-link.ts`:
  «Usar» solo elige para generar en una conversación empezada; no se envía con
  la confirmación abierta; textos de «Memoria de lo ya hablado», la casilla, la
  pista del selector, el aviso de personaje desconocido y la confirmación
  (`D-093`); el botón de enganchar no sale sin proyectos.
- Documentos: «Segunda ronda» en `D-103`…`D-106` y criterio de medida de `D-104`
  reescrito; `LA-052` y `LA-054`; `CURRENT-TASK.md`; `PROJECT-STATE.md`;
  `MASTER-PLAN.md`; `docs/ENGANCHE-DISENO.md` §4.1 y §8; `docs/RECAP-DISENO.md`;
  `CLAUDE.md` y `AGENTS.md` (los dos `touch()` nuevos, la ficha la sella main y la
  regla de las sesiones en disco).

**No hecho, con el motivo:** en `D-104`, `D-106` y `CURRENT-TASK.md`
(«Sabido y no arreglado en esta ronda»).

**Comprobaciones:** `npm run check` en verde el 28/09: 220 archivos, 4489 pruebas en verde y 12 omitidas (4501), salida 0 (lint, typecheck con `typecheck:tests`, test y build). Detalle en `TEST-RESULTS.md`.

**Siguiente paso:** revisión independiente de las dos rondas; después `LA-052`, `LA-053` y `LA-054`, de Daniel.


### 2026-09-28 — Claude — `REV-TRES-ENCARGOS-001`: los defectos que encontró la revisión de los tres encargos, corregidos

- Estado anterior: `SEG-BOVEDA-001`, `F33-ENGANCHE-LOCAL-001` con
  `F33-RECUERDO-001` y `F33-PROMESAS-001`, construidos el 25/09 por un flujo cuya
  **revisión independiente no se hizo**: la autenticación caducó y los siete
  revisores se cayeron. `npm run check` estaba en verde (220 archivos, 4452
  pruebas). Una ronda de revisión posterior, encargada por quien coordina, dejó
  una lista de defectos.
- Objetivo: verificar cada defecto en el código antes de tocarlo y corregir los
  que se sostienen. Sin commit, sin push, sin desplegar.

**Corregido (cada uno con su prueba):**

- `apps/desktop/src/renderer/useVault.ts`: `conversationAfterSend`; si el primer
  mensaje de una conversación nueva se queda sin respuesta, la pantalla vuelve a
  «nueva» y el reenvío nace con el personaje. `'characters'` en la purga del
  cierre. Las vistas previas del enganche llevan número y solo pinta la última;
  su error va al área nueva `'enganche'`. Los fallos de las casillas de la ficha,
  al área `'personajes'`.
- `apps/desktop/src/renderer/vault-lock-reset.ts`: `'characters'` en
  `DECRYPTED_RENDERER_STATE`.
- `apps/desktop/src/renderer/pages/Vault.tsx`: la confirmación del enganche atada a
  su conversación; «Volver a comprobar» y el aviso de fallo con su pista dentro;
  sus botones y los del aviso «¿Es de…?» desactivados durante un envío; la pista
  del selector ya no dice «Nació con» de lo que no nació con él.
- `packages/shared/src/vault-owner.ts`: `inheritedDescription`; soltar y volver a
  elegir a la misma con el Studio anterior conserva su ficha.
- `apps/desktop/src/main/ipc/handlers.ts`: la ficha del renderer ya no es repuesto
  al nacer; `ownerView` da «Sin nombre» a un nombre vacío; el texto de «soltar»;
  `vaultCharacterImport` parte del personaje que ya había; las esperas del envío
  son `reply` y las de imagen `image`.
- `apps/desktop/src/main/vault/vault-service.ts` y `vault-lock-coordinator.ts`:
  `UserWaitKind`; solo un envío aplaza Win+L; la línea «cierre de la boveda
  aplazado» lleva `envios`.
- `apps/desktop/src/main/vault/relation-selection.ts`: `previousOpenBoundary`; en
  un mensaje con el tope abierto no cuenta para «ya salió» la respuesta a la
  apertura anterior.
- `packages/shared/src/vault-prompt.ts`: la guía de campos manda las promesas a
  `plan`; el bloque `recientes` dice «cada una con su fecha»; el JSDoc de
  `MEMORY_INDEX_NOTE`, en su sitio.
- `apps/desktop/src/renderer/vault-character-link.ts`: la confirmación, en
  condicional donde prometía de más (`D-093`).
- `apps/desktop/src/renderer/vault-presence.ts`: la puerta mira foco y visibilidad
  antes de gastar sus 20 s.
- Guardas: `owner-single-source.test.ts` (más formas y `characterOf`) y
  `renderer-effect-deps.test.ts` (`useMemo`/`useCallback`).

**Pruebas añadidas o cambiadas:** `vault-owner.test.ts` (+6),
`ipc/conversation-owner.test.ts` (+3, una de ellas falló antes del arreglo con el
prompt sin «QUIEN ERES»), `relation-selection.test.ts` (+4),
`vault-lock-coordinator.test.ts` (+2), `vault-service.test.ts` (+1),
`ipc/character-recent-memories.test.ts` (+1), `vault-character-link.test.ts`,
`vault-lock-reset.test.ts` (+1), `useVault.test.ts` (+3),
`vault-presence.test.ts` (+1), `owner-single-source.test.ts` (+1) y
`renderer-effect-deps.test.ts`. La simulación de los revisores
(`pacing-sim.ts`, en el scratchpad, con texto inventado) pasó de bloque y nota
juntos en los mensajes 5, 9… a ninguna vez.

**Documentación:** `CURRENT-TASK.md` (bloques `REV-TRES-ENCARGOS-001` y
`F33-PROMESAS-001`, que no existía; «Arreglado» pasa a «Construido»; el cuerpo de
`F33-ENGANCHE-001` ya no describe el campo retirado como actual),
`PROJECT-STATE.md` (sin la contradicción sobre la bóveda), `DECISIONS.md` (una
«Revisión del 28/09» en `D-103` a `D-106`), `LOCAL-ACTIONS.md` (`LA-054` nueva;
`LA-053` dice dónde está la cuenta atrás y que Win+L solo se aplaza por un envío),
`MASTER-PLAN.md`, `CLAUDE.md` y `AGENTS.md` (la presencia y los `touch()` que
quedan, y lo que de verdad caza la guarda del dueño).

**Resultado:** `npm run check` en verde el 28/09 (220 archivos, 4475 pruebas en verde y 12 omitidas, 4487; salida 0). Nada visto en pantalla. **Estos
arreglos no han tenido revisión independiente.**

**Siguiente paso:** una revisión independiente; después `LA-052`, `LA-053` y
`LA-054`, de Daniel.

### 2026-09-25 — Claude — `F33-PROMESAS-001`: las promesas, de vez en cuando (entrada escrita el 28/09)

- No se registró el día que se construyó: el agente lo dejó para quien coordina y
  nadie lo escribió. Se reconstruye aquí desde `D-104` y el diff.
- Archivos: `packages/shared/src/vault-pending-pacing.ts` (nuevo, el enum y el
  permiso), `vault-prompt.ts` (permiso sustituido y bloque `pendientes-ya-salio`),
  `apps/desktop/src/main/vault/relation-selection.ts` (`PENDING_BLOCK_EVERY`,
  `cadenceOpens`, `clearlyRaises`, `raisedByHer`), `character-store.ts`,
  `shared/ipc.ts`, `channels.ts`, `preload`, `useVault.ts`, `Vault.tsx` (la
  casilla) y `handlers.ts` (el verbo y la medida en «prompt privado compuesto»).
- Pruebas: `vault-pending-pacing.test.ts`, `relation-selection.test.ts`,
  `ipc/character-pending-pacing.test.ts`, `ipc/private-turn-pending-pacing.test.ts`
  y casos en `vault-reply-guidance.test.ts`, `character-store.test.ts` e
  `ipc.test.ts`. Entraron en las pasadas en verde del 25/09.
- Siguiente paso: `LA-054`.

### 2026-09-25 — Claude — la bóveda se cierra sola: leer ya no es actividad, y Win+L, suspender y la X la cierran

- Estado anterior: `SEG-BOVEDA-001` con la causa medida el 23/09 y nada arreglado.
  Diagnóstico en el diario `wf_451f2251-e93` y diseño de este flujo, comprobado
  contra el código de hoy (varias líneas se habían movido).
- Objetivo: el encargo C aprobado por Daniel. Decisión `D-106`; prueba de Daniel
  `LA-053`.

**Archivos nuevos:** `apps/desktop/src/shared/vault-lock.ts` (motivos, puertas y
avisos), `apps/desktop/src/main/vault/vault-lock-coordinator.ts` (el reloj de 15 s
y el `powerMonitor`, sin Electron), `apps/desktop/src/renderer/vault-presence.ts`
(la puerta de la presencia y su hook), y sus pruebas:
`vault-lock-coordinator.test.ts`, `shared/vault-lock.test.ts`,
`renderer/vault-presence.test.ts`, `ipc/private-turn-vault-lock.test.ts`,
`ipc/catalog-lock.test.ts`, `main/index-wiring.test.ts` y
`main/renderer-effect-deps.test.ts`.

**Archivos tocados:** `vault-service.ts` (`touch()` fuera de `subkeyFor` y
`vaultId`; `lock(reason)` obligatorio con el hecho para los oyentes, que se avisan
todos aunque uno falle; `onUnlock`; `beginUserWait`/`activeUserWaits` con tope de
35 min; `derivations`), `main/index.ts` (el coordinador sustituye al
`setInterval`; la X cierra la bóveda; `stop()` va al `finally` de la salida),
`handlers.ts` (`lock('manual')`, canal `vaultPresence`, `whileUserWaits` en el
envío, generar y aprobar imagen; el envío cortado por un cierre retira el mensaje
o devuelve la respuesta guardada sin nada descifrado; `catalogOnce` no marca como
fallida una conversación por un cierre y lo dice con `cortadaPorCierre`),
`account-manager.ts` (`lock('sesion-cerrada')`), `relation-sync.ts` y
`recap-sync.ts` (un cierre a mitad no marca la conversación), `channels.ts`,
`shared/ipc.ts`, `preload/index.ts` (el aviso de cierre lleva el motivo),
`useVault.ts` (`markPresence`; aviso por motivo validado con Zod; las tres flechas
del `return` a `useCallback`), `Vault.tsx` (la presencia en `VaultPage`; los dos
efectos dependen de la función, no del objeto). Pruebas: la de
`vault-service.test.ts` que exigía que leer fuera actividad, **reescrita**; 28
`lock()` de pruebas pasan a `lock('manual')`; y `beginUserWait` en los 15 dobles de
`ipc/` que lo necesitan (van con `as unknown as`, así que el tipo no avisaba).

**Cambio en el registro:** la línea «boveda bloqueada por inactividad» ya no se
escribe. Pasa a ser «boveda cerrada» `{motivo:'inactividad', abiertaMs,
derivaciones}`, y ahora hay una por cada cierre y una «boveda abierta» `{via}` por
cada apertura. Quien busque la frase antigua en `studio.log` la encontrará solo
hasta hoy.

**Corregido respecto al diseño recibido:** `LA-052` ya estaba ocupada por el
enganche, así que la prueba de Daniel es `LA-053`, y la decisión es `D-106`;
`account-manager.ts` es LF, no CRLF; `vault-effect-deps.test.ts` vive en `main/`
(`renderer-effect-deps.test.ts`) porque el tsconfig del renderer no tiene tipos de
Node; y además de «sin flechas», la prueba exige que cada cosa que devuelve
`useVault` sea estado, `useCallback` o `useMemo`, que es lo que de verdad importa.
Añadido: `lock()` avisa a todos los oyentes aunque uno lance, y un oyente de la
apertura que falle no la tumba (`create` borraba la llave adoptada si algo lanzaba
después).

**Comprobado que las pruebas nuevas sirven:** con cada arreglo quitado a mano,
fallan la de `relation-sync`, la de `recap-sync` y la estática (con
`pages/Vault.tsx:3862` y con `clearError`); después se restauró el código.

**Comandos:** `npm run check` → lint, typecheck (con `typecheck:tests`), test y
build en verde: 220 archivos, 4452 pruebas y 12 omitidas (4464). Salida en
`TEST-RESULTS.md`.

**No ejecutado:** nada en pantalla ni con Electron de verdad; que `powerMonitor`
emita `lock-screen` en su Windows no está comprobado. **Siguiente paso:** `LA-053`,
de Daniel.

### 2026-09-25 — Claude — el enganche en este equipo y el resumen de sus dos últimas conversaciones

- Estado anterior: `F33-ENGANCHE-001` diseñado y sin construir; dos rondas de
  diseño (`wf_92cec875-c48`, `wf_aae72735-8f2`) con 22 fallos de tres escépticos.
- Objetivo: la parte de ESTE equipo, sin servidor ni migración, más R1, porque sin
  él el enganche no le sirve a Daniel. IDs `F33-ENGANCHE-LOCAL-001` y
  `F33-RECUERDO-001`; decisiones `D-103` y `D-105`.

**Archivos nuevos:** `packages/shared/src/vault-owner.ts`,
`packages/shared/src/vault-recent-memories.ts`,
`apps/desktop/src/main/vault/conversation-owner-store.ts`,
`apps/desktop/src/main/vault/recent-echo.ts`,
`apps/desktop/src/renderer/vault-character-link.ts`, y sus pruebas:
`vault-owner.test.ts`, `vault-recent-memories.test.ts`,
`vault-prompt-recent.test.ts`, `conversation-owner-store.test.ts`,
`relation-sync-owner.test.ts`, `recent-echo.test.ts`,
`owner-single-source.test.ts`, `ipc/conversation-owner.test.ts`,
`ipc/character-recent-memories.test.ts`, `renderer/vault-character-link.test.ts`.

**Archivos tocados:** `vault-prompt.ts` (bloques `recientes` y `guia-memoria`),
`vault-relation.ts` (`owner` en el cursor), `index.ts` de shared,
`conversation-store.ts` (`owner()`; fuera `characterOf` y los `latest*` de
personaje e instrucciones), `private-memory.ts` (`ownerOf`, `recentFor`; ya no
descifra dos veces), `relation-sync.ts` (`cursorMatchesOwner`, `effectiveThrough`
con dueño, `forgetFailure`, `reviewConversation`), `relation-diagnostics.ts`,
`character-store.ts` (`recentMemories`), `main/index.ts`, `handlers.ts`,
`shared/ipc.ts`, `channels.ts`, `preload/index.ts`, `useVault.ts`,
`vault-lock-reset.ts` (la ficha del personaje no estaba en la purga del candado:
defecto previo, arreglado), `Vault.tsx`; y los dobles de siete pruebas de
`ipc/` que usaban los lectores retirados.

**Corregido respecto al diseño recibido:** se quitó de la pantalla la frase «las
promesas antiguas suyas que ya se dieron por cumplidas aquí siguen cumplidas»,
porque no está probada; el texto de «R1 encendida sin memoria» dice que el resumen
saldrá de la ficha retroactiva si está aprobada, que es lo que hace el código.

**Comandos:** `npm run check` → lint, typecheck (con `typecheck:tests`), test y
build en verde: 213 archivos, 4396 pruebas y 12 omitidas (4408). Salida en
`TEST-RESULTS.md`.

**No ejecutado:** nada en pantalla. **Siguiente paso:** `LA-052`, de Daniel.

### 2026-09-25 — Claude — que Lía no se copie a sí misma; la sincronización no sirve de copia; el enganche, diseñado

- Estado anterior: el diagnóstico de la mañana (`docs/ROLEPLAY-EVOLUCION.md`).
- Objetivo: los cuatro cambios que aprobó Daniel contra la autocopia; y, por el
  camino, dos peticiones nuevas (enganchar una conversación a un personaje, y
  comprobar si la sincronización sirve de copia de seguridad).

**La autocopia (`F33-VARIEDAD-001`, `D-102`).** Un flujo de 31 agentes: tres
diseños, cuatro redacciones de las notas con tres jueces, tres implementaciones en
serie y tres rondas de cuatro revisores con dos de corrección. Terminó en verde con
dos defectos importantes abiertos por el tope de rondas; se cerraron a mano, y un
escéptico más encontró que la excepción nueva de la nota de iniciativa dejaba la
puerta abierta. Quedó con el criterio «lo que puedes decidir tú no es un dato».

**Una corrección de fondo**, y el error fue de quien coordinaba: se dijo a Daniel y
se escribió en cuatro sitios que DeepSeek ignora las penalizaciones. Sólo lo hace
**en modo razonamiento** (https://api-docs.deepseek.com/guides/thinking_mode); la
página que se citaba (`parameter_settings`) no dice nada de penalizaciones. Por la
pasarela de Daniel, 12 de 13 llamadas de V4-Flash van sin razonar.

**La sincronización (`SEG-SYNC-001`).** Siete agentes, sólo lectura, sin llamar a
ninguna ruta de la bóveda ni desplegar. Identificaron el código de producción
byte a byte (`5bde157`) y encontraron tres fallos en el código de hoy y cinco
archivos que por diseño no suben nunca. Veredicto: no pulsar; copia a mano
(`LA-049`).

**El enganche (`F33-ENGANCHE-001`).** Tres flujos de diseño. El primero perdió
cinco de siete agentes por una **eñe en el nombre de un campo del esquema** —la
API exige `^[a-zA-Z0-9_.-]{1,64}$`—, y los dos que sobrevivieron investigaron por
su cuenta y trajeron lo mejor: no hay fuga entre personajes, el enganche ya existe
a medias, y enganchar no es recordar. El diseño final (`docs/ENGANCHE-DISENO.md`)
tiene 22 fallos de tres escépticos.

**Lo verificado:** `npm run check` entero tras el último cambio: 200 archivos, 4220 pruebas en verde y 12 omitidas (4232).
**Lo no verificado:** nada de esto se ha visto en pantalla.

### 2026-09-25 — Claude — la repetición, medida: el contador no sirve; y cómo evolucionan los personajes

- Estado anterior: `F31-REPETICION-001` instrumentado el 17/09 y sin medir.
  Daniel: «Lía sigue en bucle con las promesas a cada mensaje».
- Objetivo: diagnóstico en profundidad, e investigación amplia de cómo hacen las
  plataformas para que un personaje aprenda del usuario y evolucione.
- **Sólo lectura. No se ha tocado una línea de código ni el comportamiento de
  Lía.**

**Cómo se hizo.** Un flujo de 43 agentes en tres ramas: seis investigaciones de
la repetición sobre `studio.log` y el código, con tres escépticos; trece frentes
de plataformas e investigación, cada uno con un verificador que abrió las URLs; y
un inventario de lo que Luxy ya tiene. Después un crítico de completitud
encontró tres huecos y se cubrieron.

**Lo que tumbó la medida.** El contador `ecoHistorial` casa por vocabulario con
cualquiera de diez promesas y por azar da el 39-83 %; recorre la conversación
entera y no la ventana, con un comentario que dice lo contrario; y `ecoMemoria`
mira dos de seis campos. La lectura provisional de esta misma mañana —«quitar el
bloque no reduce nada», «la memoria no es la fuente»— **se retira**: no está
demostrada ni a favor ni en contra.

**Lo que dos escépticos corrigieron al diagnóstico.** La síntesis afirmó que el
registro era «indistinguible del ruido» y que la tasa seguía a la longitud. Es
falso: las respuestas de glm-4.5-air y Qwen casan 17 de 17 y las de
DeepSeek-V4-Flash 4 de 10 **con igual o más longitud**. El contador sí separa
algo, y ese algo es sobre todo el modelo.

**Lo que el crítico encontró**, y que habría preguntado Daniel: el caso original
de 15 repeticiones en 17 turnos ocurrió con el bloque de pendientes en sólo 7 de
esos turnos. El tope al bloque bajó de la primera prioridad a la segunda por eso,
y el documento lo dice sin rodeos.

**Verificado a mano después del flujo:** `buildFamilyProviders`
(`apps/agent/src/agent.ts:367-410`) construye el proveedor sin ninguno de los
cuatro parámetros de `D-098`. El trabajo del 17/09 sobre el muestreo no llega al
modelo que hoy atiende a Lía.

**Lo producido:** `docs/ROLEPLAY-EVOLUCION.md`, 1.203 líneas en CRLF, con el
diagnóstico, un plan de ocho pasos, 23 ideas priorizadas, lo descartado con
motivo y seis correcciones a `docs/ROLEPLAY-MEMORIA.md`. A este último sólo se le
añadió una línea de enlace, respetando su LF.

**Límites declarados por los propios agentes:** la búsqueda web se agotó a mitad
de un frente y el resto salió de páginas abiertas directamente; los números de
línea de RisuAI son aproximados; y nada se ha visto en pantalla.

### 2026-09-23 — Claude — borrar la memoria que una conversación se escribe a sí misma

- Estado anterior: una conversación con memoria propia no ofrecía **ninguna**
  acción. Ni verla ni borrarla. Daniel lo reportó porque una conversación de
  **prueba** —donde sólo pidió fotos para comprobar cambios de código— estaba
  siendo recordada por el personaje y ensuciaba los turnos siguientes.
- Objetivo: poder ver esa memoria y poder borrarla, sin tocar los mensajes.

**Por qué no había botón, que no es lo que parecía.** «Borrarlo» colgaba de que
existiera la **ficha retroactiva**, no de que existiera memoria. Una conversación
que se selló sin haber pasado por la pasada de relleno no tiene ficha, así que
perdía todos sus botones. `canRead` se derivó en su día de «¿hay ficha?» y nunca
de «¿hay algo que leer?», y era la única línea de `describeRecapRow` sin
comentario. No fue una decisión: fue un hueco.

**Lo que sí estaba pensado y no se ha tocado:** que una memoria propia no se
pueda aprobar ni rehacer. Los dos llevan su comentario del por qué desde antes.

**Dónde vive esa memoria, que es lo que hacía delicado el borrado.** No en un
archivo aparte: **dentro de cada registro de la conversación**, en su propio
sobre `sealedMemory` con su subclave. Y `latestMemory` la busca hacia atrás hasta
dar con la primera, así que quitarla del último turno no la quita: **destapa la
anterior**. Por eso `clearMemory` recorre todos los registros, trabaja sobre las
líneas crudas —una línea ilegible se copia tal cual en vez de descartarse, que es
lo que habría borrado turnos de verdad— y reserializa desde el JSON original para
no tirar campos de una versión posterior. No descifra el texto del turno.

**Cuatro rondas, y las tres últimas salieron de revisión adversarial.** La
primera construyó; cinco revisores con lentes distintas encontraron **13
defectos**. Lo que cazaron, y que `npm run check` en verde no cazaba:

- un **envío en vuelo resucitaba lo borrado**: el turno había leído la memoria al
  empezar y la volvía a sellar al acabar, con el acuse verde ya dado;
- los dos pasos iban en el **orden irrecuperable**: si fallaba el segundo, la
  conversación quedaba sin memoria y con la marca puesta, o sea atrapada — la
  pasada de relleno salta las marcadas para siempre;
- **faltaba `fsync`** al reescribir el archivo entero de la conversación. Lo que
  había en juego eran los mensajes, no una ficha. Se arregló también
  `removeLastTurn`, que corre por el mismo camino en cada envío fallido;
- **una conversación excluida del trabajo de fondo no producía fila**, así que su
  memoria no se podía borrar desde ningún sitio. Era el caso literal de Daniel;
- y el más sutil, encontrado por dos revisores por separado: al desaparecer la
  sellada, **una ficha retroactiva de la misma conversación puede resucitar** y
  volver al prompt. El diálogo prometía lo contrario. Borrar no limpiaba: cambiaba
  un texto por otro.

**Lo que se decidió y no se construyó**, con su decisión escrita: `D-099`, el
borrado **no se propaga** entre equipos —propagarlo exige un verbo que modifique
un registro ya subido, y toda la sincronización se apoya en que un turno es
inmutable—; a cambio, el diálogo y el acuse lo dicen. `D-100`, el aviso y la
salida «Sí, borra las dos» para la ficha que resucita. `D-101`, la aprobación
perdida: no se conserva (sería meter en un prompt algo que Daniel no ha leído)
sino que **se registra y se avisa**.

**Lo verificado:** `npm run check` entero, cuatro veces, la última con **4.107
pruebas en verde** y 194 archivos. Cada arreglo con prueba que **falla contra el
código anterior**. Privacidad: el registro del borrado escribe
`{ accion: olvidar-propia, turnos: N }` y nada más —ni el identificador ni una
palabra de lo borrado—, con una prueba que lo afirma serializando todos los
registros.

**Lo que NO está verificado, y hay que decirlo:** nadie ha abierto Studio. Todo
sale de leer código y ejecutar pruebas. Que el aviso rojo se lea bien, que los
tres botones de la confirmación quepan y que el acuse salga donde se espera, **no
está visto en pantalla**. Y el acuse **no sale verde**: `.notice[data-tone=ok]`
no existe en `styles.css`.

**Lo que queda abierto**, de la última revisión y ninguno alcanza al caso de
Daniel: `forgetCostsApproval` se apaga sobre una premisa falsa; no cubre la
conversación cuya única entrada es el `supersededMarker`; y el recuadro de error
de esa sección **no se apaga** cuando la operación siguiente sale bien, porque
sus cuatro verbos no pasan por `run()`.

### 2026-09-23 — Claude — la bóveda no se cierra sola: el contador lo reinicia la propia pantalla

- Estado anterior: Daniel dejó la bóveda abierta hora y media y no se cerró. Su
  ajuste son 15 minutos.
- Objetivo: saber por qué. **Sólo lectura: no se tocó una línea de código.**

**Medido en su equipo, no deducido.** Con el equipo desatendido, **112 archivos
de la bóveda leídos en el último minuto**; dos muestras separadas 98 s confirman
que se releen cada uno o dos minutos. Contraprueba que descarta un antivirus o un
indexador: en la **misma carpeta**, `config.json` y `secrets.enc` llevan clavados
sin moverse mientras `vault/` sigue avanzando.

**La cadena, cada eslabón leído.** `touch()` es lo único que reinicia el
contador, y lo llama `subkeyFor()` **sin ninguna condición**, antes incluso de
derivar la clave. `subkeyFor` es la única puerta a cualquier contenido de la
bóveda —**23 puntos de llamada**—, así que **leer es actividad** y no existe forma
de leer sin reiniciar. Arriba: `useVault()` devuelve un objeto literal nuevo en
cada render, un latido de 5 s fuerza ese render, y dos efectos dependen de esa
identidad y descifran contenido: la **foto del personaje** y el visor de imagen.

**El defecto de fondo, y es el que importa:** `touch()` está enganchado al **uso
de la llave**, no a que haya una persona delante. Mientras siga así, cualquier
lector periódico que se añada mañana desactiva el cierre automático en silencio.

**Explica el histórico:** 16 cierres por inactividad en 12 días, y todos cuando
Studio **no** estaba en la pantalla de la bóveda. El del 21 tardó 8 h 20 min.

**Tres agujeros más, ninguno preguntado:** cerrar la ventana con la X **no**
cierra la bóveda (se esconde en la bandeja); **Win+L tampoco** (`powerMonitor` no
aparece ni una vez en todo el proceso principal); y `vaultUnlock`/`vaultLock` no
escriben **ni una línea de log**, así que no hay forma forense de saber cuándo
estuvo abierta.

**Y la prueba que impedía cazarlo:** `vault-service.test.ts:227` se llama «usar la
boveda cuenta como actividad» y **exige** que `subkeyFor` aplace el cierre. Con
esa prueba en verde, ninguna regresión de esta familia puede fallar nunca. Además
ningún `.test.ts` importa `main/index.ts`: el `setInterval` real no lo cubre nada.

**Pendiente de confirmar por Daniel en pantalla:** que la cuenta atrás vuelva a
saltar a 15:00. Si en su lista no hay ninguna foto de personaje visible, la
explicación principal no vale para su caso.

### 2026-09-23 — Claude — sincronización documental: un commit sin registrar y cuatro afirmaciones falsas

- Estado anterior: 21.259 líneas repartidas en los siete archivos de
  continuidad, un commit de código sin entrada de changelog y cuatro
  afirmaciones que hacían rehacer trabajo ya entregado.
- Objetivo: cerrar la conversación sin que el siguiente agente reconstruya algo
  que ya existe.
- Archivos modificados: `CURRENT-TASK.md`, `CHANGELOG-WORK.md`, `DECISIONS.md`,
  `LOCAL-ACTIONS.md`, `PROJECT-STATE.md`, `docs/PROVEEDORES-INVESTIGACION.md`,
  `docs/PROVEEDORES-QUINTA-RONDA.md`. **Ni una línea de código.**
- Pruebas: ninguna ejecutada. Esta pasada no toca código, así que no hay nada
  que ejecutar y no se declara ningún verde.

**Lo que faltaba: `F31-REPETICION-001`, del 2026-09-17.** El commit `29f829d`
(«medir la repeticion antes de tocarla, y poder penalizarla», 10 archivos, 796
inserciones) no tenía entrada aquí ni bloque en `CURRENT-TASK.md`; un `grep -ciE`
de `penaliz|temperatura|muestreo|dosificacion` sobre los ocho archivos de
continuidad en `HEAD` da tres coincidencias en total, y las tres son de otros
temas. Qué hizo: descartó la dosificación como causa
de que el personaje repitiera la misma promesa en 15 de 17 turnos —de 95 prompts
registrados sólo 16 llevaban el bloque de pendientes, techo aritmético 5-6
turnos, medido ejecutando el selector— y **dejó puesta la medición sin arreglar
nada**. Los dos contadores de eco (`ecoMemoria`, `ecoHistorial`) están en la
línea `prompt privado compuesto` de `apps/desktop/src/main/ipc/handlers.ts`, y
los cuatro parámetros de muestreo opcionales en
`packages/shared/src/schemas.ts:1003-1045`,
`apps/agent/src/providers/http-provider.ts:1439-1444` y
`apps/desktop/src/renderer/pages/Config.tsx:1235-1281`. Decisión nueva: `D-098`.
Siguiente paso, y es el que manda: **medir con los cuatro campos vacíos antes de
tocar nada.** El mensaje del commit declara `npm run check` exit 0 con 190
archivos, 3.989 pruebas y 12 saltadas; no se ha vuelto a ejecutar hoy.

**Corrección: `F24-RECAP-001` se entregó entera, no hasta el paso 5.** La entrada
de este changelog y el bloque de `CURRENT-TASK.md` se quedaron en «pasos 2 a 5».
Es incorrecto: los pasos 6, 7 y 8 se entregaron el mismo 2026-09-14. `28c6b55`
(«enganchar la memoria retroactiva al turno, con su canal», 14 archivos, 2.430
inserciones) cubre 6 y 7 y añade `vaultRecapSync`, `vaultRecapList` y
`vaultRecapUpdate` a `apps/desktop/src/shared/channels.ts` con
`conversation-recap.test.ts` y `recap-dry-run.test.ts`; `3d994c2` («Memoria de lo
ya hablado, con probar antes de guardar») es el paso 8, con `RecapSection` en
`apps/desktop/src/renderer/pages/Vault.tsx`. Verificado en el árbol de hoy. Lo
único que queda es que alguien abra la pantalla, y eso es de Daniel: `LA-045`.

**Tres cifras y una nota corregidas en `CURRENT-TASK.md`:**

- «Hay 41 commits sin subir» → **135**, medido hoy con
  `git rev-list --count origin/main..main`.
- El único defecto de código anotado de toda la documentación —un comentario en
  `apps/agent/src/providers/horde.ts` que «todavía» decía «la peticion no llego a
  producir generacion»— **no existe**: `grep` sobre el archivo da cero y
  `git log -S` no devuelve ni un commit que lo haya contenido. La frase sólo
  vive aquí y en `DECISIONS.md` como cita de lo retirado. Se retira la anotación.
- La línea de estado de F30 decía «sin una sola imagen generada» y su propio
  bloque, cuatro párrafos después, dice que se generaron dos a mano. Corregida la
  línea de estado, que es la que se copia al resumir.
- `KIMI-K3-EXPERIMENT-001` pasa de `in_progress` (2026-08-31, sin un solo commit
  en 23 días) a `abandonado`, dejando escrito que la marca
  `EXPERIMENTAL_TOOL_CALLING_2026-08-31` sigue puesta en el catálogo.

**Tres líneas de trabajo que no estaban en ningún `.md`:** las dos
investigaciones de proveedores, que ningún archivo de continuidad citaba
(`PROVEEDORES-005` en `CURRENT-TASK.md`); la solicitud de API de PixAI, cursada y
esperando respuesta mientras el documento de investigación lo lista como
descartado (`LA-046`); y el router de Bynara, del que el repositorio entero no
sabía nada (`LA-047`, con las cifras medidas hoy).

- Riesgos o límites: `MASTER-PLAN.md` sigue sin una sola fila de F16 a F30 y las
  secciones 4, 8, 9 y 10 de `PROJECT-STATE.md` siguen siendo un checkpoint de
  agosto. Se han **declarado** con una nota, no sincronizado: es trabajo aparte y
  se avisa para que no se lea como estado actual.
- Siguiente paso exacto: `LA-045`, y después medir `F31-REPETICION-001`. Ver la
  cabecera de `CURRENT-TASK.md`.

### 2026-09-21 — Claude — F30-REPARTO-001 — dibujar las escenas en las que salís los dos

- Objetivo: que una escena con las dos figuras se pueda ilustrar entera, **con un
  interruptor por personaje** para apagarlo si sale mal. Decisión en `D-097`.
- Archivos de código (venían de la tanda anterior de esta misma sesión, y esta
  pasada **no tocó ninguno**): `packages/shared/src/vault-image-request.ts`,
  `vault-image-provider.ts`, `vault-image-plan.ts`, `vault-prompt.ts`;
  `apps/desktop/src/main/vault/character-store.ts`,
  `apps/desktop/src/main/ipc/handlers.ts`, `apps/desktop/src/shared/ipc.ts`,
  `apps/desktop/src/shared/channels.ts`, `apps/desktop/src/preload/index.ts`,
  `apps/desktop/src/renderer/useVault.ts`,
  `apps/desktop/src/renderer/pages/Vault.tsx` y
  `apps/desktop/src/renderer/pages/vault/ImagePlanPanel.tsx`; pruebas en
  `packages/shared/src/vault-image-cast.test.ts` (nuevo),
  `apps/desktop/src/main/ipc/character-image-cast.test.ts` (nuevo),
  `apps/desktop/src/main/vault/character-store.test.ts`,
  `apps/desktop/src/shared/ipc.test.ts` y
  `apps/desktop/src/main/ipc/character-image-review.test.ts`.
- Archivos de esta pasada, que es **sólo documentación**: `DECISIONS.md`,
  `CURRENT-TASK.md`, `CHANGELOG-WORK.md`, `TEST-RESULTS.md` y
  `PROJECT-STATE.md`. Ni una línea de código.

**El interruptor.** Campo `imageCast` dentro de `vaultCharacterSchema`, con
`.default('character-only')`. Compatible con lo ya guardado sin rama nueva: el
defecto se aplica al leer y el archivo no se reescribe, así que un personaje
escrito antes de hoy se lee como `character-only` —igual que siempre—. Los
valores van **en inglés**: `imageReview` guarda «siempre»/«nunca» en castellano
contra la regla de identificadores de `CLAUDE.md`, y esa deuda no se hereda.

Contrato IPC con **verbo propio** (`vaultCharacterImageCastArgsSchema`, canal
`luxy:vault:character:image-cast`), no un «guardar personaje» genérico: un canal
que sólo puede cambiar una cosa no puede reescribir por accidente la receta, el
nombre ni el avatar. El handler parte de `...existing`, cambia un solo campo,
devuelve la lista entera ya aplicada, exige bóveda abierta y personaje existente,
y al registro manda **sólo la decisión** (`{ reparto }`), nunca quién es.

**La trampa que ya mordió una vez, fijada con prueba.** Un campo con `.default()`
renace apagado cuando otro verbo reescribe la lista entera. Pasó con
`imageReview`. `vaultHordeCharacterSave` parte de `...existing`, así que conserva
`imageCast`; hay una prueba que lo afirma con ese nombre
(`GUARDAR LA RECETA CONSERVA imageCast`) y otra para el verbo de revisión.

**Las tres piezas**, que es lo que hace que encenderlo cambie algo de verdad:

1. **La instrucción.** `buildVaultImageInstruction` acepta un quinto parámetro
   `cast` con defecto `'character-only'`. Cambian DOS frases: (a) el caso 2 de
   CUÁNDO, de «generala solo contigo, en plano cercano y sin el» a «describe la
   escena ENTERA, con los dos»; (b) el bullet de CÓMO —«Solo aparece EL
   PERSONAJE, a solas: nunca el usuario…»—, que es **donde de verdad se prohibía
   nombrarlo**, y nombrarlo es lo único que lo hace aparecer. Con la primera
   frase sola la foto seguiría saliendo de una figura. La rama encendida pide
   nombrarlo corto —«1boy», «a man»— y nada más de él: su aspecto no está en
   ninguna receta. Son ramas **excluyentes dentro del mismo array**, no bloques
   duplicados, y los saltos de línea de la rama apagada están exactamente donde
   estaban.
2. **El negativo.** `VAULT_IMAGE_NEGATIVE` sigue siendo el mismo string byte a
   byte: las tres etiquetas se extraen a `VAULT_IMAGE_SECOND_PERSON_BANS` y se
   vuelven a intercalar en su sitio con un spread, así que el orden no se mueve.
   `withoutSecondPersonBans()` las retira; `2girls`, `multiple girls` y las de
   cámaras y móviles se quedan. Se aplica al negativo **ya fundido** (bóveda más
   receta), no sólo al nuestro: si la receta del personaje repitiera «2boys» por
   su cuenta, el interruptor no serviría de nada. El texto resultante se enseña
   entero en el panel antes de generar, así que no desaparece nada en silencio.
3. **El `solo`.** `stripSoloTagsDetailed` se aplica al **positivo compuesto**
   entero —apariencia, ropa y escena ya recortada— en vez de sólo a la
   apariencia: así lo caza venga de donde venga con una pasada y sin duplicar lo
   apuntado. Exige coincidencia **exacta** del elemento entre comas (`solo`,
   `solo focus`), de modo que «solo lit by the window» es escena y se queda;
   `1girl` no se toca nunca —dice cuántas mujeres hay, que sigue siendo una—. Lo
   quitado va a `dropped`, el mismo canal que el recorte de rasgos, así que sale
   en el cartel del panel con su botón para devolverlo.

**Dos puertas, no una**, y es una decisión de diseño que conviene conocer antes
de tocar esto: el ajuste dice que **se puede** dibujar a los dos; la escena dice
si en **ésa** hacen falta los dos. El bloque de instrucciones depende sólo del
ajuste —se escribe antes de que exista la escena—, pero el negativo y el recorte
del `solo` sólo se relajan cuando la escena nombra de verdad a la segunda figura.
Así una foto de ella sola conserva sus defensas aunque el interruptor esté
encendido, que es lo que evita reabrir el fallo por el que nació el negativo
(`D-057`).

**Detectar la segunda figura**: `sceneIncludesSecondFigure`, lista cerrada en
inglés de NOMBRES de persona (`1boy`, `2boys`, `man`, `male`, `guy`, `hetero`,
`multiple people`, `another person`…), **nunca pronombres**. «wearing his shirt»
es una escena de ella sola, y con `his` dentro de la lista esa foto perdería sus
defensas sin que salga nadie. Con fronteras de palabra: «woman» no trae un «man»
que cuente, ni «female» un «male», ni «heterochromia» un «hetero».

**Cableado**: `composeImagePlan` en `handlers.ts` resuelve
`character?.imageCast ?? 'character-only'` y se lo pasa a los dos compositores;
`composeVaultPrompt` recibe `imageCast` y se lo pasa al bloque. `@luxy/shared` no
lee ningún ajuste: se lo dan resuelto.

**El panel**: el cartel de lo descartado explica lo contrario de lo que pasa aquí
—quita de la escena lo que la apariencia fija ya dice, y el recorte del `solo` va
al revés—, así que se añadió un párrafo que **sólo aparece si de verdad se quitó
un `solo`**. Con el interruptor apagado no se pinta nunca.

**Texto del control**, que no promete resultados: «Dibujar las escenas en las que
salís los dos»; encendido, «sólo afecta a esas escenas; con dos figuras estos
modelos fallan a menudo la anatomía, así que apágalo si sale mal»; apagado,
«sólo afecta a esas escenas: se pide únicamente al personaje, en plano cercano y
sin ti».

**Medido en esta pasada** (no heredado de ninguna entrada): el bloque apagado
ocupa **6.474** caracteres en `prose` y **6.478** en `tags`; encendido, **6.411**
y **6.415** —63 menos, porque las dos redacciones son excluyentes y la nueva es
más corta—, con la misma entrada que usa el guardián de tamaño. El tope de 6.500
no se toca. Y el valor de `VAULT_IMAGE_NEGATIVE` que devuelve el módulo
compilado es idéntico a la lista literal que tiene `HEAD`.

**Lo que sí se midió, y desmiente lo que esta misma entrada iba a decir**: Daniel
generó dos imágenes de dos figuras a mano mientras esto se escribía, y las dos
salieron limpias. El aviso del interruptor —«con dos figuras estos modelos fallan
a menudo la anatomía»— era sabiduría recibida y no se ha cumplido aquí. Se deja,
porque dos no son una medida, pero deja de presentarse como un hecho.

**Lo que sigue sin medir**: el camino automático, o sea que con el interruptor
encendido el modelo escriba la escena entera. Y una tercera, pequeña: que
quitar `solo` cambie algo en la imagen; lo que se sabe es lo que la etiqueta
significa, no cuánto pesa.

### 2026-09-18 — Claude — F29-POSTURA-005 — la decision retirada y la nueva, completas

- Objetivo: cerrar lo que `F29-POSTURA-003` y `-004` dejaron a medias en la
  documentación. **Sólo archivos `.md`; ni una línea de código.**
- Archivos: `DECISIONS.md`, `PROJECT-STATE.md`, `CURRENT-TASK.md`,
  `CHANGELOG-WORK.md` y `TEST-RESULTS.md`. Nada más.
- `D-095`, cabecera: al aviso de revocada se le añade un segundo párrafo con
  **qué clase de error fue**. Se escribió el 2026-09-17 y se retiró el
  2026-09-18; en ese día dieron tiempo 471 líneas de módulo y 251 de prueba
  —medidas con `git show HEAD:packages/shared/src/vault-image-orientation.ts` y
  su `.test.ts`, no heredadas del informe—. El error, nombrado: **razonar cómo
  debería comportarse el generador en vez de medirlo**. Su premisa era impecable
  como razonamiento y falsa como hecho, y lo que la sostenía eran cuatro
  generaciones en las que `ass to camera` iba junto a todo lo demás; nunca una
  prueba que moviera esa sola etiqueta.
- `D-096`, tres secciones nuevas y una tabla:
  - **«Las seis hipótesis que se cayeron»**, una por una: los pesos, el prompt
    negativo, las etiquetas faciales de la receta, el orden de las etiquetas, el
    vocabulario —seis maneras de pedir lo mismo, las seis fallando: el problema
    no era la palabra equivocada sino que ninguna palabra de esa clase sirve— y
    `looking back`, que `D-095` ya había dejado fuera por decir dónde queda la
    cara y no hacia dónde va el cuerpo. Van escritas porque la conclusión cabe en
    una línea y se copia, mientras que lo que evita repetir las doce generaciones
    es la lista de lo que **no** era;
  - **«El método, que es lo que por fin funcionó»**: seis hipótesis por el camino
    de **añadir** variables al prompt que fallaba no dieron nada —un prompt que
    falla no señala cuál de sus partes sobra—; tres pruebas por el de
    **quitarlas** del que funcionaba aislaron la causa. La frase que queda:
    cuando un prompt falla y otro funciona, se adelgaza el que funciona, no se
    engorda el que falla. Es la parte de la decisión que no depende del
    generador;
  - **«Hasta dónde llega esto»**: doce generaciones, una semilla (`1080257389`) y
    un modelo (WAI-ANI-NSFW-PONYXL). No está comprobado que otro modelo se
    comporte igual ni que otra semilla dé lo mismo. Si Daniel cambia de modelo,
    la decisión no se hereda: se vuelve a medir. Con el matiz que la separa de
    `D-095`: el bloque de instrucciones lleva el **principio**, no la etiqueta
    que lo demostró, así que un cambio de modelo rehace un bullet y no un módulo;
  - el párrafo en prosa que enumeraba las combinaciones pasa a **tabla** de cinco
    filas. La tercera —`presenting` sola, de frente— es la que descarta el atajo
    fácil: no vale con nombrar cualquier cosa sugerente.
- `PROJECT-STATE.md`: se había quedado en la tanda del 2026-09-17. Ahora encabeza
  con ésta —la regla, el método, el alcance declarado y los dos pasos de
  producto—, y la anterior baja a «Lo anterior», que es el molde que ya usaba el
  archivo.
- Lo que **no** se ha hecho, y conviene que conste: no se ha tocado código, no se
  ha commiteado nada y no se ha abierto Studio.
- Resultado: `npm test` ejecutado en esta pasada, **190 archivos, 3.996 pruebas
  pasadas, 12 saltadas, exit 0**. Salida literal en `TEST-RESULTS.md`. La suite
  es la misma que dejó `F29-POSTURA-004`: se vuelve a correr para poder decirlo
  habiéndolo visto, no porque un `.md` la mueva.

### 2026-09-18 — Claude — F29-POSTURA-004 — el bloque aprende la regla del angulo

- Objetivo: aplicar `D-096` al único sitio que quedó fuera de `F29-POSTURA-003`,
  el bloque de instrucciones de `packages/shared/src/vault-image-request.ts`.
  Seguía mandándole al modelo escribir «ass to camera» / «back to camera», que es
  justo lo que las doce generaciones —semilla `1080257389`, modelo
  WAI-ANI-NSFW-PONYXL— descartaron.
- Archivos: `packages/shared/src/vault-image-request.ts` y su
  `vault-image-request.test.ts`. Nada más; el resto del monorepo no se toca.
- Quitado del bloque: el bullet del 2026-09-17 («di QUE parte va hacia el
  objetivo —«ass to camera», «back to camera»— y donde queda la cara»); el par
  de la tabla de equivalencias que traducía «desde detrás» y «el culo a cámara»
  por `from behind` a secas; y el ejemplo del bullet del orden, que era ese mismo
  `from behind` («si lo importante es que está de espaldas, from behind va
  primero»). En los tres sitios queda un comentario con la evidencia, para que
  nadie los reintroduzca.
- Conservado a propósito: el resto de la tabla —`close-up`, `full body`,
  `from above/below/the side`, `looking at viewer`, `from behind, facing away`—.
  `close-up` estaba en un prompt que **sí** funcionó pero nunca se probó aislada:
  no saber no es lo mismo que saber que falla. Marcado como no sabido en el
  comentario y en una prueba, no borrado.
- Puesto en su lugar, y es el motivo de la tanda: «La etiqueta de encuadre sola
  no mueve la cámara: nombra ADEMÁS algo que SOLO se vea desde ese ángulo y la
  colocará ahí para poder dibujarlo. Desde arriba, la coronilla; desde abajo, las
  plantas de los pies; de cerca, un detalle que a dos metros no se vería. Lo que
  hay ahí lo decide la escena.» El mecanismo va dicho —el generador obedece lo
  que puede dibujar— porque una regla sin motivo se salta; es el mismo criterio
  que el tope de OCHO elementos.
- **La línea que no se cruza:** el bullet no nombra ninguna etiqueta explícita
  concreta. Enseña el principio y deja que la escena decida qué se ve; si la
  escena es explícita saldrá una cosa y si es con ropa otra. Hay una prueba sobre
  la última frase, que es la que lo sostiene.
- El guardián de 6.500 caracteres: se entró con 44 de margen y se sale con 22
  —prosa 6.474, etiquetas 6.478—, medido ejecutando `buildVaultImageInstruction`
  con las mismas cuatro imágenes que usa la prueba. **El límite no se subió.** Lo
  pagaron el bullet borrado (156 caracteres), el par de la tabla, el ejemplo del
  orden y una condensación de la prohibición de cámaras: «aunque haya dicho
  «mandame una foto» o aunque la foto la este haciendo el» pasa a «aunque te la
  pidan asi o la haga el», que conserva los dos casos que costaron una imagen.
  Esa condensación movió una prueba: la que fijaba la frase larga ahora fija las
  dos mitades de la corta, con el motivo escrito al lado.
- Pruebas: se rehace el `describe` «la orientacion, que «from behind» tampoco
  dice» —cuyas asserts fijaban `ass to camera` y `back to camera`— como «el
  angulo se consigue nombrando lo que solo se ve desde ahi», con seis casos: el
  principio, el mecanismo, los ejemplos por ángulo, que la escena decide, que las
  cuatro etiquetas de cámara **ya no aparecen** (`toContain` negado) y que el
  bullet no viaja por el camino que no puede generar. Dos casos nuevos más: que
  la tabla ya no traduce «desde detrás» y que el bullet del orden ya no se apoya
  en `from behind`.
- Resultado: `vault-image-request.test.ts` 128 pasan; `npm run lint`,
  `npm run typecheck`, `npm test` (3.996 pasan, 12 saltadas) y `npm run build`,
  en verde. Cifras en `TEST-RESULTS.md`.
- Sin commitear: el worktree queda con los cambios y sin `git commit` ni
  `git push`, que no se pidieron.

### 2026-09-18 — Claude — F29-POSTURA-003 — fuera el desambiguador de orientacion

- Objetivo: quitar `disambiguateOrientation` y todo lo que lo rodeaba. Doce
  generaciones reales de Daniel —semilla `1080257389`, modelo
  WAI-ANI-NSFW-PONYXL— demostraron que las dos etiquetas que ponía
  —`ass to camera`, `back to camera`— no mueven la cámara: ni solas, ni junto a
  `from behind`, `top-down bottom-up`, `presenting` o `rear view`, ni con pesos,
  ni cambiando el orden, ni tocando el negativo. Lo que sí lo consigue es
  `pussy`, aislada hasta quedarse sola, porque no es una etiqueta de encuadre
  sino una restricción anatómica. Decisión nueva: `D-096`, que revoca `D-095`.
- Archivos: `packages/shared/src/vault-image-orientation.ts` y
  `vault-image-orientation.test.ts` **borrados** (471 + 251 líneas);
  `packages/shared/src/index.ts` (export fuera);
  `packages/shared/src/vault-image-plan.ts` (import, campo `added` del esquema,
  la llamada en `composeHordeImagePlan` y dos comentarios que lo nombraban);
  `packages/shared/src/vault-image-plan-policy.ts` (`removeAddedFragment` fuera);
  `apps/desktop/src/renderer/pages/vault/ImagePlanPanel.tsx` (el bloque del
  cartel y su import); y las pruebas de los dos módulos.
- **El campo `added` se borra, no se deja tolerado**, y esto es lo que lo
  permite: `hordeImagePlanSchema` es un `z.object` normal —no `.strict()`—, así
  que un intento ya guardado que lo lleve se sigue leyendo y Zod se limita a
  ignorar la clave; y `computePlanId` nunca lo midió, así que ningún plan viejo
  cambia de huella ni pasa a contar como «editado» por perderlo. Lo que aquella
  etiqueta dejó escrito sigue dentro de `positive`, donde se puede ver y borrar
  a mano. La prueba que fijaba «un plan guardado antes de que `added` existiera
  se sigue leyendo» **no se tiró: se dio la vuelta** —ahora fija que un plan
  guardado CON `added` se sigue leyendo y conserva su huella—, que era el mismo
  riesgo mirado desde el otro lado.
- El recorte (`dropped`) **no se ha tocado**: ése sí funciona y se ha visto
  trabajar en pantalla. `restoreDroppedFragment` y sus pruebas siguen enteros.
- Por qué no bastaba con dejarlo puesto: además de la etiqueta inútil en cada
  prompt, el panel enseñaba un cartel explicando que Luxy había resuelto el
  encuadre. Un aviso que afirma cerrado un problema abierto cuesta más que el
  silencio — es `D-093` aplicada a su propio cartel.
- Lo que queda pendiente y no estaba en el alcance: el bloque de instrucciones de
  `vault-image-request.ts` sigue pidiéndole al modelo que escriba «ass to camera»
  o «back to camera» (líneas 497-498), con su prueba en
  `vault-image-request.test.ts:1102-1103`. Ahora enseña algo que sabemos que no
  funciona.
- Comprobado: `npm run lint`, `npm run typecheck`, `npm test` y `npm run build`,
  los cuatro en verde. Cifras en `TEST-RESULTS.md`.

### 2026-09-17 (tarde, tercera vuelta) — Claude — F29-POSTURA-002 — verificar los cuatro cierres, y dos enumeraciones de menos

- Objetivo: comprobar **ejecutando la función**, no leyéndola, que los cuatro
  defectos del informe están de verdad cerrados; y arreglar lo que quedara.
- Lo medido: las cinco frases de la luz y del objeto, las dos del artículo, los
  cuatro cruces que faltaban y «1girl, rear view, kneeling, indoors» se pasaron
  por `disambiguateOrientation` desde una prueba temporal —borrada después—.
  Diecisiete casos, todos como debían: las que no piden encuadre no ganan nada,
  `kneeling` da `back to camera` y «from behind, on all fours» sigue dando
  `ass to camera`. La salida literal, en `TEST-RESULTS.md`.
- Lo que quedaba mal, y se corrige aquí: **dos enumeraciones incompletas**.
  (a) el comentario del cartel nuevo en `ImagePlanPanel.tsx` nombraba tres de las
  cuatro puertas —se dejaba fuera «alguien que la sujeta» y «ya dice qué parte va
  hacia el objetivo»—, justo la puerta que más escenas salva; (b) el comentario de
  `computePlanId` seguía diciendo que no mide «`scene`, `dropped` ni una huella
  anterior» sin nombrar `added`, que es un campo nuevo del mismo cambio. Es otra
  vez documentación enumerando de menos, que es la hermana del defecto de la
  madrugada.
- Lo comprobado del panel, que era el cuarto defecto del informe: el bloque de lo
  añadido es, carácter a carácter, el gemelo del de lo recortado salvo el
  identificador, el signo del botón y los dos textos —se comparó con `cat -A`—.
  `removeAddedFragment` quita el **elemento** entero y deja el resto con su
  espaciado; si la persona lo borra todo, `imagePlanBlockReason` ya explica que el
  positivo vacío no se puede mandar, así que el botón nuevo no abre ningún hueco.
  `computePlanId` no mide `added`, así que quitarlo no cambia la huella por sí
  solo: la cambia el texto, que es lo correcto.
- Archivos: `apps/desktop/src/renderer/pages/vault/ImagePlanPanel.tsx` (sólo el
  comentario), `packages/shared/src/vault-image-plan.ts` (sólo el comentario),
  `CURRENT-TASK.md`, `TEST-RESULTS.md` y `CHANGELOG-WORK.md`. Ninguna línea de
  lógica cambia en esta vuelta.
- Pruebas reales ejecutadas: `npm run lint`, `npm run typecheck` y
  `npm run build` correctos, sin salida de error. `npm test` → 191 archivos,
  **4.020 pasadas, 12 omitidas, 0 fallos** (167,57 s). Focalizada previa:
  `vault-image-orientation.test.ts` → **21 pasadas**.
- Lo que sigue sin comprobar: que el generador obedezca la etiqueta —eso lo dice
  la pantalla de Daniel—, y que las dos puertas nuevas no dejen fuera una escena
  que sí pedía espaldas. «backlit from behind, on all fours» no gana etiqueta a
  propósito; si un prompt real lo desmiente, es ahí donde hay que mirar.
- Siguiente paso exacto: sin cambios respecto a la entrada de abajo. Daniel pide
  una foto de espaldas y mira el panel antes de generar.

### 2026-09-17 (tarde, segunda vuelta) — Claude — F29-POSTURA-002 — los cuatro defectos de la revision

- Origen: una revision tumbo el desambiguador de la entrada de abajo con casos
  **medidos ejecutando la funcion**, no con opiniones. Cuatro defectos, todos
  cerrados aqui, cada uno con su prueba y la frase exacta que fallaba.
- **1. La luz.** `from behind` es como se escribe la iluminacion en ingles y el
  bloque de instrucciones pide la luz en cada escena: «1girl, backlit from behind,
  facing the camera, warm rim light» ganaba `back to camera` **junto a** el
  `facing the camera` que ya estaba. Dos arreglos: (a) el disparador se mira con
  lo que tiene al lado —luz delante, preposicion con objeto detras, alguien
  sujetando—, parando en la coma, porque «warm light from behind» y «warm light,
  from behind» no dicen lo mismo; (b) puerta nueva: si la escena ya dice que mira
  a camara no se toca nada. Esa sola puerta salva cuatro de las cinco medidas.
- **2. Los articulos.** «from behind, her back to the camera, standing» salia con
  la orden dos veces. La comparacion pasa a saltarse `the`/`a`/`an` a los dos
  lados, y las frases de «X hacia el objetivo» se generan cruzando nombre ×
  to/toward/towards × camera/viewer en vez de escribirse a mano.
- **3. Las posturas ambiguas.** `kneeling`, `on her knees`, `on his knees`,
  `leaning over` y `leaning forward` fuera de la lista: no cumplian el liston que
  dejo fuera a `arched back`. Medido: «1girl, rear view, kneeling, indoors» daba
  `ass to camera` en una escena que no lo implica; ahora da `back to camera`.
- **4. El cartel del panel.** Su comentario afirmaba que aparece «con “from
  behind” en la escena y en ningun otro caso», que no era cierto ni antes ni
  ahora; y el texto decia «la imagen sale de frente» donde lo medido fue «de
  frente o de tres cuartos». Reescritos los dos. El resto del bloque es
  identico a su gemelo de lo recortado; se comprobo con un diff de los dos.
- **La decision corregida:** `D-095` afirmaba que la funcion falla «hacia el lado
  barato… nunca hacia inventar contenido que la escena no implica». El caso de
  `kneeling` lo desmiente: se escribio sin medirlo. Reescrito con lo que es cierto
  —falla en las dos direcciones—, con la constancia de que la version anterior lo
  afirmaba sin haberlo medido y con los cuatro casos apuntados.
- Archivos: `packages/shared/src/vault-image-orientation.ts`,
  `vault-image-orientation.test.ts`, `DECISIONS.md`, `CHANGELOG-WORK.md` y
  `apps/desktop/src/renderer/pages/vault/ImagePlanPanel.tsx` (solo comentario y
  texto en pantalla).
- Pruebas reales ejecutadas: `npm test` → 191 archivos, **4.020 pasadas, 12
  omitidas, 0 fallos** (117,49 s). Focalizada: `vault-image-orientation.test.ts`
  → **21 pasadas**, con una prueba por caso medido y la frase exacta dentro.
  `npm run lint`, `npm run typecheck` y `npm run build` correctos, sin salida de
  error.
- Lo que sigue sin comprobar: que el generador obedezca `ass to camera`, igual
  que ayer. Y lo nuevo: que las dos puertas nuevas no dejen fuera una escena que
  si pedia espaldas —solo se sabra mirando prompts reales—.
- Siguiente paso exacto: el de la entrada de abajo, sin cambios. Daniel pide una
  foto de espaldas y mira el panel antes de generar.

### 2026-09-17 (tarde) — Claude — F29-POSTURA-002 — la orientacion pasa del prompt al codigo

- Objetivo: que «desde detras» salga de espaldas aunque el modelo escriba solo
  `from behind`, que es lo que hace y lo que se midio tres veces.
- Decision: `D-095`. El bloque de instrucciones **no se toca**; el codigo lo
  respalda. Mismo patron que `D-090` y que el recorte de rasgos.
- Lo hecho: `disambiguateOrientation`, funcion pura nueva en
  `packages/shared/src/vault-image-orientation.ts`, aplicada en
  `composeHordeImagePlan`. Campo `added` en `hordeImagePlanSchema`, gemelo de
  `dropped`, con `.default([])` para que lo guardado antes se siga leyendo.
  `removeAddedFragment` en la politica y su bloque en `ImagePlanPanel.tsx`, con
  el mismo patron que el cartel de lo recortado.
- Archivos: `packages/shared/src/vault-image-orientation.ts` (nuevo),
  `vault-image-orientation.test.ts` (nuevo), `vault-image-plan.ts`,
  `vault-image-plan.test.ts`, `vault-image-plan-policy.ts`,
  `vault-image-plan-policy.test.ts`, `index.ts` y
  `apps/desktop/src/renderer/pages/vault/ImagePlanPanel.tsx`.
- Pruebas reales ejecutadas: `npm test` → 191 archivos, **4.013 pasadas, 12
  omitidas, 0 fallos** (100,66 s). Focalizadas sobre lo tocado: 175 pasadas en
  cuatro archivos. `npm run lint`, `npm run typecheck` y `npm run build`
  correctos, sin salida de error.
- Lo que NO esta comprobado: que el generador obedezca `ass to camera`. Las
  pruebas fijan que la etiqueta llega al prompt; que la imagen salga de espaldas
  lo dice la pantalla de Daniel o no lo dice nadie.
- Siguiente paso exacto: Daniel pide una foto de espaldas, mira el panel antes de
  generar —tiene que aparecer el cartel de lo añadido— y compara el resultado con
  las tres que salieron de frente.

### 2026-09-17 (madrugada) — Claude — once defectos de la revision, y la documentacion que afirmaba de mas

La tanda de la entrada de abajo paso `npm run check` y aun asi tenia **once
defectos**, la mayoria verificados ejecutando el codigo. Tres agentes cierran los
de codigo y este registro cierra los de documentacion. Tarea `F29-POSTURA-001`.
Ningun cambio de diseño: todo es corregir lo que se hizo mal o se conto mal.

**Lo que mas importa de esta entrada no es un arreglo, es un habito.** Es la
tercera vez en dos dias que la documentacion de este proyecto afirma de mas, y
esta vez con una cifra **inventada**: un «Duration 140.00s» presentado como salida
de vitest, en un formato que vitest no imprime, de una ejecucion que nadie
cronometro. Lo demas de la lista son deducciones escritas como hechos, cifras
heredadas sin comprobar y citas de codigo que apuntan a lineas donde ya no hay
nada de eso.

#### 1. «No lo hubo» frente a «no lo dijo»

`apps/desktop/src/main/ipc/handlers.ts`. El helper `trace()` decidia por su cuenta
que significa un rastro vacio y escribia `absent` —«se miro y no habia nada»— en
los cuatro casos. Una imagen de Xavira **que existe** decia en pantalla «Semilla,
Worker, Modelo: no lo hubo».

Ahora `trace(detail, silence)` recibe un segundo argumento **obligatorio** con lo
que hay que escribir cuando el proveedor no dijo nada, porque solo quien llama
sabe cual de las tres lecturas es la suya. Los cuatro sitios:

- horde con exito → `'reported'`: hubo generacion, y un campo vacio es que el
  horde no lo contesto;
- horde fallido → `submitted ? null : 'absent'`, con una bandera nueva `submitted`
  que se pone a `true` justo despues de `submitImage`. Un envio rechazado sigue
  siendo `absent`; todo lo posterior al encolado —cola que vence, red caida a
  mitad— escribe `null` = «no se apunto»;
- Xavira con exito y Xavira fallido → `'reported'` con los cuatro campos a `null`,
  que la pantalla lee como «no lo dijo», porque su API no publica esos datos.

Y con el codigo, los comentarios que afirmaban lo que no se puede saber: el del
`catch` del horde en `handlers.ts`, el de `HordeError.attribution` en
`apps/agent/src/providers/horde.ts` —que ahora dice que un `attribution` a `null`
**NO** afirma que la peticion no llegara a manos de ningun worker, porque una cola
que vence pudo tener a uno dibujando y el sondeo lo habria visto en
`processing`—, la documentacion de `VAULT_IMAGE_ATTRIBUTIONS` en
`packages/shared/src/vault-image-plan.ts` —`null` pasa a significar
explicitamente NO SE SABE, y `absent` queda restringido a un rechazo anterior a
entrar en la cola— y el de `missingTrace()` en `Vault.tsx`.

**Queda un resto sin tocar y se apunta para que no se pierda:** el comentario del
`throw` por vencimiento en `horde.ts` (justo antes de «la imagen no estuvo lista a
tiempo») sigue cerrando con «la peticion no llego a producir generacion», que es
exactamente la frase que se ha retirado del resto del archivo. No se ha tocado
porque esta pasada de documentacion no edita codigo. Es un comentario, no
comportamiento.

#### 2. El anillo del registro de intentos

`apps/desktop/src/main/vault/image-attempt-store.ts`. `prune` podaba por
antiguedad, y lo que salia por la ventana era justo lo irrecuperable: un intento
correcto tiene su imagen guardada aparte, un bloqueo **solo existe aqui**. El
usuario abrio un intento bloqueado y ya no estaba.

Pasa a contar **dos cupos separados**: `IMAGE_ATTEMPT_RING = 50` para los que
tienen copia en otro sitio o no generaron nada (`ok`, `discarded`, `superseded`) y
`IMAGE_ATTEMPT_DIAGNOSTIC_RING = 200` para los que solo existen aqui
(`DIAGNOSTIC_STATES` = `failed` —incluidos los bloqueos `csam` y `censored`—,
`malformed` y `sent`). Los `pending` siguen sin podarse nunca, y el orden original
de la lista se conserva, que es de donde la pantalla lee el ultimo pendiente.

Los numeros van razonados en el comentario: 50 se agotaron en una tarde de
pruebas; los fallos son una fraccion de los intentos, asi que 200 cubre varios
dias de tardes asi; y hay tope porque el archivo entero se vuelve a sellar y
escribir en cada apunte. `sent` entra en el cupo de diagnostico por decision del
agente que lo escribio: una peticion que salio y nunca se cerro —Studio cerrado a
mitad— tampoco tiene copia en ningun sitio.

#### 3. Cinco arreglos en el recorte de rasgos

`packages/shared/src/vault-image-provider.ts`, cada uno con prueba y con las
frases exactas del revisor:

- **«frame» y los muebles.** `qualifierPattern()` gana un cuarto parametro
  `gap: boolean` que decide si entre el calificativo y el sustantivo cabe otra
  palabra. Pelo y ojos siguen con hueco («dark messy hair»); la complexion pasa a
  exigir **adyacencia**, porque sus sustantivos tambien son muebles. «huge bed
  frame», «small window frame» y «large picture frame behind her» quedan intactos,
  y el caso real «small frame pressed against him» se sigue recortando. No hizo
  falta sacar «frame» de la lista;
- **`skin`, `face` y `nose` son tambien superficies de luz y clima.** Se añade
  `TRAIT_BLUSH_COLORABLE = 'cheeks|cheek'`: un COLOR a secas solo recorta sobre las
  mejillas; sobre piel, cara, nariz, complexion y orejas hace falta una palabra que
  ya no tenga otra lectura. «red nose from the cold, scarf, snow» y «soft red light
  on skin, bedroom» sobreviven enteros; «flushed skin» se sigue quitando. Coste
  consciente y documentado: «red face» a secas ya no se recorta;
- **residuos.** Cuando el recorte deja el elemento en el sustantivo pelado, el
  elemento se va entero: «flushed cheeks, breathing hard» → «breathing hard». Se
  aplica a las cuatro familias y **solo** donde el recorte ha tocado ese elemento,
  asi que un «cheeks» que la escena escribio sin calificar se respeta;
- **adverbio y espacio antes de coma.** `TRAIT_BLUSH_VERBS` consume un adverbio en
  `-ly` opcional, y la limpieza final colapsa ` ,` y las comas seguidas, porque
  ahora pueden morir varios elementos de golpe;
- **`dropped` honesto.** Origen y rubor apuntan el calificativo **mas la palabra a
  la que calificaba**, nunca los adjetivos intermedios que se quedan escritos:
  «flushed warm skin, night» apunta «flushed skin», no «flushed warm skin».

Cuatro expectativas de pruebas ya existentes cambian por el arreglo de residuos, y
las cuatro llevan comentario explicando por que.

#### 4. El bullet de verbos, rehecho; y una regla devuelta

`packages/shared/src/vault-image-request.ts`. El bullet «describe»/«mira»/«que te
parece» frente a «manda»/«enseñamela» se borro entero, y con el la excusa escrita:
«que te parece» ya no figura en ninguna parte como forma de NO mandar la foto, que
es justo el modo de fallo que cierran «ES UNA ORDEN» y «si dudas, manda una». En
su lugar, pegado al bullet del REENVIO y empezando por «Pero» para que se lea como
su acotacion y no como un tercer criterio: nombrar una foto no es pedirla, y si
ademas se pide o se hace una nueva, se genera la nueva. El criterio sigue siendo
**determinantes, no verbos** (`D-086`).

Y **«enseñame algo distinto» vuelve** a la lista de formas de pedir una imagen
nueva: es el unico ejemplo de esa lista que pide algo nuevo sin decir «otra», que
es justo por lo que se notaba su falta. Se habia perdido al condensar, y la
entrada de abajo afirmaba que no se habia eliminado ninguna regla.

El guardian de tamaño pasa a medir **los dos estilos**: `tags` es el mas largo y
era el que nadie vigilaba. Medido ejecutando la funcion —tabla completa y metodo
en `TEST-RESULTS.md`—: `prose` 6.207 → 6.296 y `tags` 6.211 → 6.300, con el limite
intacto en 6.500. El cambio **devuelve** margen en vez de gastarlo: el peor de los
dos estilos pasa de 97 a 200 caracteres libres.

#### 5. Los `.md`, que es lo que mas se repite

Nueve afirmaciones retiradas o marcadas, todas en el sitio donde se escribieron:

- `TEST-RESULTS.md`: fuera el «Duration 140.00s» inventado; separadas «no se
  reconstruyo» (falso: el `npm run build` exit 0 estaba tres parrafos mas arriba) y
  «nadie ha abierto Studio» (cierto); dicho de que estilo era el margen 101; y el
  «antes eran 6.207 y 2.195», que no estaba comprobado, comprobado de verdad;
- `CHANGELOG-WORK.md`: «ninguna regla se ha eliminado» era falso y se marca en su
  sitio con las dos que desaparecieron; y el bullet del vencimiento deja de decir
  «sin atribucion» (escribia `absent`) y de rematar con «la peticion no llego a
  producir generacion», que `processing > 0` desmiente;
- `DECISIONS.md` (`D-091`): la observacion de los cuatro prompts pasa a estar
  marcada como lo que es —memoria de pantalla, sin prompts ni semillas ni `rc`
  guardados— y deja de contar como segunda pata; la cita `horde.ts:365-409` del
  mapa de errores por `rc` apunta ahora a `describeError`, que es donde esta de
  verdad; y las otras tres citas de linea de ese mismo apartado, que tambien se
  habian quedado atras, pasan a nombrar funciones.

#### Archivos, pruebas y limites

- Codigo (los tres agentes): `apps/desktop/src/main/ipc/handlers.ts`,
  `apps/desktop/src/main/vault/image-attempt-store.ts`,
  `apps/desktop/src/renderer/pages/Vault.tsx`,
  `apps/agent/src/providers/horde.ts`,
  `packages/shared/src/vault-image-plan.ts`,
  `packages/shared/src/vault-image-provider.ts`,
  `packages/shared/src/vault-image-request.ts`.
- Documentacion: `TEST-RESULTS.md`, `CHANGELOG-WORK.md`, `DECISIONS.md`,
  `CURRENT-TASK.md`, `PROJECT-STATE.md`.
- Medido en esta pasada, no heredado: suite completa **3.965 en verde** y 12
  saltadas en 190 archivos (eran 3.947: **+18**), `npm run lint`,
  `npm run typecheck` y `npm run build` los tres exit 0, y **380 pruebas** en los
  seis archivos que cubren lo tocado. Salidas literales en `TEST-RESULTS.md`.
- **Limite honesto, y sigue siendo el mismo:** nadie ha abierto Studio. El build
  reconstruye el `dist`, que no es lo mismo que haberlo visto. Ninguna prueba
  puede fijar que el generador obedezca una postura, y `D-091` sigue apoyada en
  **una** observacion con reloj.
- Siguiente paso exacto: los puntos de pantalla de `F29-POSTURA-001` en
  `CURRENT-TASK.md`.

### 2026-09-17 (noche) — Claude — siete arreglos de una tarde de imagenes

Daniel paso la tarde generando imagenes de su personaje y comparando prompts. De
ahi salen siete arreglos, y ninguno es una idea: cada uno viene de un caso visto
en pantalla. Tarea `F29-POSTURA-001`. Decision nueva `D-094`; `D-091` **queda
confirmada** y su hueco de instrumentacion, cerrado.

**Lo primero, porque es lo que mas vale: `D-091` acerto.** Aquella decision dejo
escrita una prediccion falsable —«si es cierta, un bloqueo llega DESPUES de una
ronda completa de sondeos, con worker asignado; si el veredicto fuera sobre el
texto, llegaria en segundos, sin pasar por la cola»— y hoy un bloqueo real **tardo
la cola entera** y solo despues devolvio `csam`. De lo observado, **lo unico
instrumentado es la forma de la respuesta**: que llego con worker asignado y
despues de la cola se ve en pantalla y encaja con el codigo del transporte. Lo
otro que se cita —que esa tarde cuatro prompts mas explicitos pasaran y uno menos
explicito fuera bloqueado— es **memoria de lo que Daniel vio generando**, sin
prompts, sin semillas y sin `rc` guardados en ningun sitio del repositorio: encaja
con la hipotesis, pero no la confirma y no cuenta como segunda pata (corregido el
2026-09-17 de madrugada; la version anterior lo presentaba como si lo fuera). El
matiz de metodo, que es el motivo de escribirlo: esa hipotesis
**no salio de deducir una causa mirando sintomas** —de esas hubo tres el mismo dia
y las tres eran falsas— sino de **leer el codigo del servicio**.

#### 1. Cuatro reglas nuevas en el bloque de instrucciones

Todas dentro de lo que compone `buildVaultImageInstruction`
(`packages/shared/src/vault-image-request.ts`), y **sin subir el guardian de
tamaño**.

- **La postura** (seccion COMO, detras del bullet del encuadre): «El encuadre NO es
  la postura: "from behind" dice desde donde se mira, no como esta el cuerpo.
  Nombra la postura —"on all fours", "lying face down", "kneeling", "sitting"—: la
  que no escribas la inventa el generador.» El comentario del codigo deja escrito
  el caso que lo justifica: cuatro pruebas con la misma semilla y el mismo modelo;
  el prompt que fallo solo daba encuadre y salio tumbada de lado, y los que
  funcionaron nombraban la postura. Ampliado en `D-094`.
- **El encuadre heredado**: «"sigue igual", "no te muevas", "quedate como estas":
  repite el encuadre Y la postura de la foto anterior; el encuadre es el que se
  pierde.» El comentario dice que es **intermitente, no sistematico**, y con que
  frases se conservo y con cuales no. No se escribe ninguna causa: no se ha
  aislado.
- **El relleno decorativo**: se amplia el bullet «Solo lo que se ve» con «…y sin
  relleno: "warm atmosphere", "intimate setting" o "full view" no se dibujan».
  Nombrados uno por uno, que es exactamente lo que el fallo observado pedia.
- **Describir no es reenviar** (apartado CUAL DE LAS DOS), dos bullets, **sin tocar
  el criterio de determinantes de `D-086`**: (a) «"describe", "mira", "que te
  parece", "te gusta" NO piden que la mandes: su linea de la lista basta para
  hablar de ella. "manda", "enseñamela", "ponla otra vez" y "no me llega" si»;
  (b) «Un mensaje puede pedir las DOS: si comenta una que ya existe y ademas
  anuncia una nueva, GENERA la nueva.»

**La contabilidad del guardian, que es la parte que hay que poder auditar.** El
bloque abierto estaba en 6.207 caracteres de 6.500 y los añadidos son ~800, asi que
no cabia. **No se subio el limite**: se condenso lo ya escrito —apartado b),
listado de «otra», intro de «ES UNA ORDEN», reflujo del caso 2, EN INGLES, EL
PERSONAJE, camaras, COMO ES ella, lo que CAMBIA, OCHO/PRIMERO, estados de ropa,
cierre del bloque y los tres parrafos de `availableLines`—. **Ninguna regla se ha
eliminado: solo se ha dicho mas corto.** Medido en esta pasada: **6.399** con
generacion y cuatro imagenes en lista (limite 6.500, margen 101) y **2.090** sin
generacion (limite 3.000). Antes: 6.207 y 2.195.

> **Correccion del 2026-09-17 (madrugada).** Las dos frases en negrita de arriba
> estaban mal, y se dejan escritas para que se vea el fallo:
>
> - **si se eliminaron reglas.** Al condensar desaparecieron dos textos que
>   estaban en `HEAD` (`a5116bd`): «enseñame algo distinto», de la lista de formas
>   de pedir una imagen NUEVA, y «levanto el movil y disparo», el segundo ejemplo
>   del caso 2 (el usuario hace una foto dentro de la escena). El primero se ha
>   devuelto; el segundo sigue fuera y ahora consta. El traspaso del propio autor
>   lo reconocia y esta entrada lo negaba;
> - **las cifras son del estilo `prose` y no se dijo.** En `tags`, que ocupa
>   cuatro caracteres mas, aquel bloque media 6.403: **margen 97**, no 101. Ahora
>   el guardian mide los dos estilos;
> - el «antes: 6.207 y 2.195» **se afirmo sin comprobarlo**. Comprobado despues
>   volcando el archivo de `HEAD` y midiendolo con la misma funcion: es correcto,
>   y son cifras de `prose` (`tags` eran 6.211). Metodo y tabla completa en
>   `TEST-RESULTS.md`.

#### 2. El recorte automatico pasa de dos familias a cuatro

`packages/shared/src/vault-image-provider.ts`. A color de pelo/ojos y origen se le
añaden **complexion** y **rubor**, con las mismas dos reglas que ya tenian las
otras dos —solo se quita lo que la apariencia fija **ya** dice, y se quita el
rasgo, no la frase— y todo lo quitado sale en `dropped`.

- **Complexion.** `TRAIT_BUILD_WORDS` (27 terminos: slim, slender, small, tiny,
  toned, curvy, thick, chubby, big, huge…) y `TRAIT_BUILD_NOUNS`, que es donde esta
  el cuidado: **solo sustantivos del cuerpo entero** —body, frame, figure, build,
  physique, torso, silhouette—. Se quita el calificativo encadenado delante de uno
  de ellos, igual que el color delante de «hair»: «small body pressed against him»
  pasa a «body pressed against him» y apunta «small body». `describesBuild()` es la
  puerta: el aspecto fijo tiene que traer **el mismo patron** (calificativo +
  sustantivo de cuerpo); con «slim body, slender, small frame» abre y con «blue
  eyes» no, y entonces manda la escena. **Deliberadamente fuera de la lista**:
  breasts, hips, thighs y legs. «slim body» habla del conjunto y no de esa parte, y
  quitar «small breasts» seria borrar escena de verdad.
- **Rubor.** Se resuelve con el patron del **origen**, no con el del color, porque
  el riesgo es identico al de «japanese lantern»: los calificativos de rubor son
  colores (blush, flushed, rosy, reddened, red, pink, crimson…) y un color solo es
  rubor si cae sobre una cara. Por eso `blushPattern` exige una de
  `TRAIT_BLUSH_TARGETS` —cheeks, cheek, face, skin, complexion, nose, ears— **a dos
  palabras vista**: «flushed cheeks» y «sweaty flushed skin» se recortan, y «blush
  pink lingerie», «rosy dawn light» y «red curtains» se quedan enteros. Aparte,
  `TRAIT_BLUSH_VERBS` = `['blushing','blushes']` se quitan **sueltos**, sin exigir
  cara detras, porque son las formas que no pueden calificar a un objeto —y el caso
  observado, «naked, blushing, on bed», no trae ninguna—. La puerta
  `describesBlush()` acepta dos cosas: una palabra que en un aspecto fijo ya solo
  puede ser rubor (`TRAIT_BLUSH_PLAIN`, **mas estrecha** que la de recorte para que
  «red hair» no la abra), o un «pink cheeks», que describe el rubor sin nombrarlo.

Dos cosas mas, pequeñas y necesarias:

- extraida `qualifierPattern()` (y `traitAlternation()`), que es el patron
  «calificativos encadenados hasta el rasgo» que ya usaba el color. Ahora lo
  comparten color y complexion, y la puerta `describesBuild` **mide el aspecto fijo
  con el mismo patron con el que recorta la escena**. El bucle de colores pasa a
  usarla: misma expresion, una sola definicion;
- la limpieza final gana un `.replace(/,\s*$/, '')`. Hasta ahora ningun recorte se
  llevaba un termino entero **al final**; el del rubor si, y «legs open, on bed,
  blushing» se quedaba en «legs open, on bed,» con la coma colgando dentro del
  prompt.

Orden de recorte, y por tanto de `dropped`: color, origen, complexion, rubor. Las
pruebas que ya fijaban `['dark hair', 'japanese woman']` siguen valiendo tal cual.

#### 3. Un fallo de imagen deja el rastro entero

- **Transporte** (`apps/agent/src/providers/horde.ts`). El dato ya venia en la
  respuesta y moria al lanzar. `HordeError` gana un quinto campo, `attribution`
  —worker, id del worker, modelo, semilla—, y `assertNotCensored` lo rellena en sus
  **dos** errores, el `csam` de la red y el `censored` del worker, a partir de la
  generacion que los provoco. **Se confirma asi por codigo lo que se dedujo por el
  reloj**: el bloqueo llega despues de generar, con la generacion completa dentro
  del estado. `toResult` deja de tirar `worker_id`, que es lo unico estable de un
  voluntario —el nombre lo cambia cuando quiere—, y el `''` que escribe el
  transporte donde el horde callo vuelve a ser `null` en la atribucion. **El camino
  del vencimiento sale sin dato de generacion**: el sondeo va por `check`, que solo
  devuelve contadores; el worker y la semilla los trae `status`, y a `status` solo
  se llama cuando la peticion termina. No hay «ultimo conocido del sondeo» que
  guardar.

  > **Correccion del 2026-09-17 (madrugada), dos frases de este bullet.** Decia
  > «se queda a proposito **sin atribucion**», y no era eso lo que hacia el
  > codigo: escribia `absent`, que es una atribucion y significa «se miro y no
  > habia nada». Y remataba con «eso mismo es informacion: la peticion no llego a
  > producir generacion», que **no se puede saber**: el propio sondeo tiene un
  > `progress.processing > 0` que dice que un worker la estaba dibujando, asi que
  > una cola que vence pudo perfectamente tener imagen detras. Arreglado en codigo
  > en la misma pasada: ese camino escribe ahora `null` = «no se apunto». Ver la
  > entrada de arriba.
- **Registro** (`packages/shared/src/vault-image-plan.ts`). Dos campos nuevos, los
  dos `.nullable().default(null)` para que los intentos ya escritos se sigan
  leyendo: `workerId` y `attribution`
  (`VAULT_IMAGE_ATTRIBUTIONS = ['reported','absent']`). `seed`, `model` y `worker`
  ya existian: lo que faltaba era **escribirlos al fallar**. `attribution` separa
  los dos silencios que antes se escribian igual: `reported` = el proveedor contesto
  y el hueco es suyo; `absent` = se miro y no habia nada; `null` = nadie lo apunto
  (intento antiguo). **Ningun campo se rellena nunca con lo que se PIDIO.**
- **Escritura** (`apps/desktop/src/main/ipc/handlers.ts`). Un solo helper `trace()`
  compone los cinco campos y lo usan los cuatro sitios que cierran un intento
  —horde ok, horde fallido, Xavira ok, Xavira fallido—, precisamente porque cuando
  cada camino escribia lo suyo **el del fallo no escribia nada**. El `catch` del
  horde lee `error.attribution`; Xavira apunta `absent`, porque su API no publica
  worker, modelo ni semilla. El log tecnico gana `workerId` y sigue sin una palabra
  de texto.
- **Pantalla** (`apps/desktop/src/renderer/pages/Vault.tsx`). `missingTrace()` da
  tres frases donde antes habia un guion: «no se apuntó», «no lo hubo» y «no lo
  dijo». El «Id del worker» solo sale cuando lo hay, igual que el motivo del
  servidor. El proximo bloqueo se responde desde el panel, sin reconstruir sintomas
  a mano.

#### Archivos, pruebas y limites

- Codigo: `packages/shared/src/vault-image-request.ts`,
  `packages/shared/src/vault-image-provider.ts`,
  `packages/shared/src/vault-image-plan.ts`,
  `apps/agent/src/providers/horde.ts`,
  `apps/desktop/src/main/ipc/handlers.ts`,
  `apps/desktop/src/renderer/pages/Vault.tsx`. Los tres bloques son
  independientes: el del rastro **no toca** `vault-image-request.ts` ni
  `vault-image-provider.ts`, y el del recorte **no toca** `vault-image-request.ts`,
  asi que el guardian de tamaño y su margen —101 en `prose`, 97 en `tags`—
  quedan como estaban.
- Pruebas nuevas: cuatro `describe` al final de `vault-image-request.test.ts`, uno
  por arreglo (**14 casos**), con los de no-regresion incluidos —la postura no se
  envia por el camino que no puede generar, el desempate sigue mirando
  determinantes y no verbos, y el apartado nuevo no sale cuando no hay nada
  guardado—; mas las de complexion y rubor en `vault-image-provider.test.ts` y las
  del rastro en `vault-image-plan.test.ts`, `horde.test.ts` e
  `image-attempt-flow.test.ts`.
- Resultado real: **347 pruebas en verde** en los cinco archivos tocados. Detalle
  en `TEST-RESULTS.md`.
- **Limite honesto:** nada de esto se ha visto en pantalla. Las pruebas fijan que
  el texto llega al prompt y que los campos viajan; **ninguna puede fijar que el
  generador obedezca una postura**. Lo de la tarde de Daniel son cuatro
  generaciones, un personaje y un modelo, y el bloqueo con reloj se ha observado
  **una vez**.
- Siguiente paso exacto: los cinco puntos de pantalla de `F29-POSTURA-001` en
  `CURRENT-TASK.md`.

### 2026-09-17 (tarde) — Claude — el arreglo repitio el fallo que arreglaba

Continuacion directa de la entrada de abajo, y lo mas instructivo de todo el
episodio. **El trabajo que quito una promesa sin fuente planto, en el mismo pase,
siete afirmaciones nuevas del mismo tipo**: deducciones escritas como hechos. No
las vieron sus autores —los mismos que acababan de redactar la regla—, las cazo
una a una la **fase de revision**. Ampliado en `D-093`, en su apartado nuevo.

**Las siete, en corto.** (1) El suelo se deducia del numero del saldo: la pantalla
leia 25 y concluia «cuenta de OAuth», y de ahi salia nombrar «Google, Discord o
GitHub», que ningun campo de la respuesta dice. (2) `accumulated` etiquetado
«Contador de gasto», cuando su contrato lo define como «accumulated **or used**» y
ahi cae tambien lo que paga prestar la GPU. (3) «Nunca ha entrado un kudos…», ni
«nunca» ni sobre las casillas que decia: el texto hablaba de cuatro y el codigo
sumaba cinco. (4) La suma de las casillas presentes presentada como total. (5)
Cinco etiquetas que interpretaban su casilla en vez de describirla, `donated`
«a cuentas educativas» incluida, cuando el contrato dice «public goods accounts
like education» y la educacion es un ejemplo. (6) «a un sitio del que no hay forma
de retirar nada» —**la peor: el propio informe la declaraba expresamente no
verificada**, «es una ausencia, y las ausencias no se prueban leyendo un archivo
suelto», y aun asi acabo en pantalla como un hecho—. (7) «AI Horde descarta esta
peticion», sin la excepcion del modelo de Stability que el mismo hallazgo tenia
escrita. Mas una contradiccion: tres sitios contaban tres versiones distintas de lo
que pasa con la clave anonima.

**La leccion no es «hay que verificar».** Eso ya estaba escrito, y lo habian
escrito ellos mismos horas antes. Es que **el criterio se aplico al codigo que se
corregia y no al que se escribia**, y que hizo falta un revisor con ese encargo
explicito para verlo. Ninguna prueba lo habria cogido: todas estaban en verde.

**El arreglo de fondo: el tipo de cuenta se LEE.** `/v2/find_user` ya traia
`pseudonymous` —«If true, this user has not registered using an oauth service»— y
se tiraba. Ahora viaja hasta el renderer por el mismo camino que `kudos_details`, y
el minimo solo se afirma cuando el tipo viene declarado: `true` → 14, `false` → 25.
Con `null` no se afirma minimo; se describe lo observado y se dice que no esta
comprobado. Ningun valor por defecto en toda la cadena: lo que no llega se queda en
`null`, que se lee «no se sabe», y no en `false`, que afirmaria un tipo de cuenta
que nadie ha mirado. Los dos campos se comprobaron contra el swagger vivo **antes**
de escribir codigo, y el segundo no era lo que se suponia: `service` es «This is a
service account used by a horde proxy», no el proveedor de OAuth. Viaja igual, con
esa cita escrita en los tres archivos para que no se vuelva a usar para nombrar a
nadie.

**Los `.md` llevaban las mismas afirmaciones, y se corrigen aqui.**
`docs/IMAGENES-GRATIS.md` decia «25 si entraste con Google, Discord o GitHub» —lo
que dice el servidor es la clase, no el servicio—, «el servidor no comparte
ninguna» y «su codigo desplegado no comparte nada» —le falta la excepcion del
modelo de Stability, y Luxy deja elegir modelo y no comprueba cual es al
generar—, y describia `accumulated` como si fuera solo gasto. `LOCAL-ACTIONS.md` y
`CURRENT-TASK.md` repetian lo de las cinco casillas a cero como «nunca ha entrado
un kudos». Corregidos los cinco sitios; lo que no se ha comprobado va dicho como
tal, con el ejemplo del compartido: **nadie ha pedido una generacion con el modelo
de Stability que si lo activa**, asi que esa rama esta leida, no vista.

Ni una linea de codigo en esta pasada: solo `.md`. `vitest run` completo exit 0,
190 archivos, **3900 pruebas** y 12 saltadas —once mas que en la entrada de abajo,
que quedo desfasada—. Detalle en `TEST-RESULTS.md`. **Sin ver en pantalla.**

### 2026-09-17 — Claude — la casilla de compartir prometia kudos que no existen

Daniel pregunto por que su saldo de AI Horde lleva semanas clavado en 25 si lleva
meses compartiendo sus imagenes «a cambio de kudos». La respuesta, verificada
contra el codigo publico de Haidra-Org y contra el servidor en vivo, es que **no
estaba comprando nada, no estaba vendiendo nada, y la promesa la habia escrito
Luxy**. Decision completa en `D-093`; el catalogo de vias reales de kudos, en
`docs/IMAGENES-GRATIS.md`.

**Los tres hechos.** (1) El servidor **descarta** la peticion de compartir desde
julio de 2023: una linea `else: shared = False` al final de la cadena pisa todo lo
anterior, incluido el forzado del anonimo, y la version del codigo leido coincide
con la que responde `aihorde.net`. Comprobado en vivo: se pidio compartir y el
Horde contesto «compartida: no». (2) Compartir **nunca fue un ingreso**: era un
descuento de 2 kudos sobre esa misma peticion, y tambien esta apagado —comprobado
pidiendo dos presupuestos identicos, mismo precio, 8 kudos—. (3) **25 es un
suelo**, no un saldo: el Horde cobra cada imagen y despues sube la cuenta al minimo
de su clase.

**De donde venia la promesa.** De una frase de Daniel en una conversacion, que el
codigo convirtio en premisa tecnica: el comentario de la prueba lo deja por
escrito. Las pruebas de ese bloque solo comprobaban que el valor **viaja**;
ninguna que produjera kudos. Es el patron de `D-091` un escalon mas arriba: alli
vivia en un documento, aqui vivia en la pantalla pidiendo ceder contenido intimo.

Se hizo en tres frentes.

**1. Lo que el servidor dijo que hizo deja de tirarse.** `horde.ts` ya leia el
campo `shared` de la respuesta y `toResult()` lo descartaba; ahora `HordeResult`
lo lleva —con `null` para «el estado no lo trajo», que **no** es «no la
compartio»— y llega hasta el intento cifrado como `sharedByServer`
(`imageAttemptSchema`, con `.default(null)` para que los intentos ya escritos se
sigan leyendo). El registro apunta las dos cosas al lado, `compartidaPedida` y
`compartidaSegunElServidor`, dos booleanos y ni una palabra del contenido.

**2. El desglose de kudos, que era la misma llamada de siempre.** `/v2/find_user`
devuelve `kudos_details` con ocho casillas y la pantalla se quedaba solo con el
total. Ahora `kudosDetailsSchema` lo valida —`.catch(null)` deliberado: si el Horde
cambia esa forma, **el total sigue saliendo**— y viaja entero por el IPC hasta el
renderer, cuyo tipo pasa a derivarse del esquema en vez de estar escrito a mano.

**3. La pantalla, que es lo que de verdad mentia.** La etiqueta pasa de «Donar sus
imagenes a AI Horde a cambio de kudos» a «Donar sus imagenes a AI Horde (hoy el
servidor lo ignora)» —el parentesis va en la etiqueta a proposito: es lo unico que
se lee sin bajar la vista—, y la ayuda dice las tres cosas verificadas. Se retira
«A cambio ganas kudos, que son tu puesto en la cola». **La casilla se queda**: el
mecanismo puede volver y quitar una opcion es perder funcion.

El desglose se pinta desde `vault-kudos-breakdown.ts`, modulo **puro y con
pruebas**, no dentro del JSX. La regla que lo gobierna entero: **un cero afirma y
un silencio no**. `awarded: 0` significa «jamas ha entrado un kudos por valorar
imagenes»; `awarded: null` no significa nada, asi que lo ausente no se pinta, no
se suma y no deja hueco. Y «ninguno» solo se dice si **todas** las casillas
contadas valen cero, no si la suma da cero: dos vias que se compensan afirmarian
en falso. La linea del suelo solo habla de los tres numeros conocidos —25, 14,
-50—; fuera de esos no se afirma nada, porque un saldo quieto puede estarlo por
otro motivo.

De paso, una contradiccion a dos dedos de distancia: el glosario decia
«registrarse gratis ya da algunos [kudos]», que es la misma falsedad de clase.
Corregido a lo verificado.

**Documentacion.** `docs/IMAGENES-GRATIS.md` afirmaba «Luxy pide siempre
`shared: false`» —falso desde el 2026-09-09, cuando entro la casilla— y que con la
clave anonima el servidor fuerza el compartido —eso lo dice la documentacion
oficial del Horde, pero **no su codigo desplegado**—. Reescritos el apartado de la
clave anonima, el de Kudos entero y el de privacidad, con sus fuentes y con lo que
no esta comprobado marcado como tal. El «+3 kudos por LoRA» queda etiquetado como
cifra heredada **sin verificar**: no aparece entre los recargos del servidor.
`IDEA-KUDOS-001` se **cierra** en `CURRENT-TASK.md`: valorar imagenes exige
tenerlas compartidas y el servidor no comparte ninguna; ademas el servicio de
valoraciones respondia 503 y la pagina de ArtBot que enlaza la FAQ, 404.

**Lo que NO se ha hecho, y conviene que conste:** nadie ha usado la clave de
Daniel, asi que su cuenta sigue sin medirse; la prueba en vivo se hizo con la
clave anonima; y el aviso `AnonymousKeySharesImage` sigue diciendo que esa clave
comparte aunque se pida lo contrario. Ese aviso **queda anotado, no arreglado**:
retirar un aviso de privacidad pide su propia comprobacion. Los seis puntos de
incertidumbre estan enumerados en `D-093`.

`npm run check` exit 0: 190 archivos, 3889 pruebas, 12 saltadas. **Sin ver en
pantalla.**

### 2026-09-16 (tarde) — Claude — ver y corregir el prompt antes de generar

La funcion que pidio Daniel despues de tres semanas adivinando por que le
rechazaban imagenes: **que el texto que sale hacia el generador deje de ser
invisible**. Decision en `D-092`.

Se hizo con agentes, y el recuento honesto es este: diez disenaron, **doce
implementaron** los trece pasos, **tres revisaron** por lentes distintas y
encontraron 16 hallazgos —13 defectos reales: tres pares eran el mismo visto por
dos revisores—, **cuatro los corrigieron** y **uno verifico uno a uno que las
correcciones eran reales**, en el codigo y no en los informes.

**Lo que mas conviene recordar:** el verificador encontro una **regresion
introducida por uno de los arreglos**. Al hacer que `HordeProgress.kudos` pudiera
ser nulo —correcto: el Horde a veces calla el precio—, una generacion de verdad
empezo a llegar con el precio vacio, igual que un reenvio, y el hilo anunciaba «te
ha reenviado una imagen que ya tenia, sin gastar creditos» sobre una foto recien
generada y cobrada. Dos agentes la avisaron por escrito y ninguno la toco por
estar fuera de su lista. **Sin la fase de verificacion habria entrado en
produccion como parte de un arreglo.** Corregida con `imageCostOutcome`, que
separa las dos por `costUnit` y no por el precio, con sus cinco pruebas.

Nuevos: `vault-image-plan.ts`, `vault-image-plan-policy.ts`,
`image-attempt-store.ts`, `ImagePlanPanel.tsx` y cinco archivos de pruebas.

`npm run check` exit 0: 189 archivos, 3863 pruebas, 12 saltadas.

**Sin ver en pantalla.** Nadie ha abierto Studio con esto dentro.

### 2026-09-16 — Claude — el encuadre que se pide, y la receta visual de Lia

Tres arreglos pequeños en la boveda, todos salidos de que Daniel usara Luxy y
viera el fallo en pantalla.

**1. La linea de una promesa dice las DOS puntas (`166b6e0`).** `whoPromised`
devolvia solo quien la hizo, asi que «te lo prometio» no decia a quien. Ahora
distingue las tres formas: el a ella, ella a el, o los dos. Es el remate de F23,
que Daniel ya habia confirmado funcionando: «me ha dicho la ultima promesa que me
hizo».

**2. El encuadre que pide el usuario llega a la imagen (`5f0901a`).** Daniel pedia
«desde detras» o «el culo a camara» y la foto salia de frente. El bloque de
instrucciones no traducia ninguna de esas frases, asi que el modelo las perdia al
escribir el prompt en ingles. Se añadio la tabla de equivalencias —desde detras,
de espaldas, mirando a camara, de cerca, cuerpo entero, desde arriba/abajo/de
lado— con una regla por delante: **si el usuario dice el encuadre, ESO MANDA**.

**3. «A camara» dice hacia donde mira, no nombra un aparato (`c35a57a`).** El
arreglo anterior se comio a si mismo. El bloque prohibia tajantemente dibujar una
camara, y con esa prohibicion delante el modelo **descartaba la frase entera de
Daniel** —y con ella el encuadre que acababamos de enseñarle a traducir—. Ahora la
prohibicion es una aclaracion: «a camara» no nombra un objeto, traduce la
direccion y no pongas la camara.

Los dos avisos del encuadre van condensados en uno: el guardian de 6.500
caracteres del bloque de imagen freno la primera version, y se condenso en vez de
subir el limite. El bloque ya era tres veces mas largo que todo lo que describe a
Lia (`D-090`); ampliarlo era ir en la direccion contraria.

**Y lo que conviene que conste, que no es codigo (`D-091`).** El filtro anti-CSAM
del Horde bloqueo la receta visual tres veces, y **se explico mal tres veces**.
Primero: que lo dibujado se parecia a una menor —deducido de tres sintomas, falso,
y ademas una acusacion—. Luego: que la culpa era de nuestro prompt negativo, que
es lo que decia la primera version de `D-091`. Y por ultimo: que el umbral de
1.000 caracteres lo activaba. **Ninguna de las tres estaba comprobada, y las tres
eran falsas.**

Lo que hizo falta para cerrarlo fue una frase de Daniel —«exactamente el mismo
prompt, otra vez denegada»— y veinticuatro agentes leyendo el codigo publico del
Horde. El veredicto lo dicta un clasificador que puntua **la imagen ya dibujada**,
en el worker; por eso el mismo texto da resultados distintos. `D-091` esta
reescrita entera con las fuentes verificadas, y `docs/IMAGENES-GRATIS.md`
corregido: decia que el filtro «no depende del worker», y depende.

`npm run check` exit 0: 183 archivos, 3670 pruebas, 12 saltadas.

### 2026-09-15 — Claude — quien ejecuta un modelo, y quien decide mandar una foto

Dos trabajos, los dos salidos de que Daniel usara Luxy con sus conexiones
nuevas. **Cuarenta y ocho hallazgos confirmados entre los dos.**

**1. Quien ejecuta un modelo (`model-selection.ts`).** La sonda usaba la FAMILIA
como proveedor y con los modelos de AI Horde leia «el proveedor "other" no esta
disponible». El fallo ruidoso tapaba uno peor: **`ovh-nemo` sirve un modelo cuya
familia adivinada es `mistral`, que aqui es otra pasarela con otra clave.**
Resolver por familia lo mandaba a un endpoint que no lo tiene, pagando la
llamada. Ahora cada modelo lleva de donde vino y uno servido por una conexion
HTTP solo puede ejecutarse alli.

El Laboratorio y el desplegable de Conversaciones tenian el mismo fallo y
estaban rotos de verdad. El compositor de Privado no: ya miraba las dos vias.

**2. La puerta de la imagen (`D-090`).** Dos imagenes que nadie pidio en una
tarde. El bloque lo prohibia, pero **la prohibicion habia perdido el verbo** al
partirse en dos con `D-086`, y la orden solo se imprimia en el camino donde no
servia. La decision pasa al codigo, antes de llamar al modelo.

**Lo que mas conviene recordar de esto:** la primera version de la puerta era
mala y la revision lo MIDIO —36 de 90 formas de pedir una foto cerraban—. Sin
esa medicion se habria entregado un cambio que convierte «me manda fotos que no
pido» en «no me llegan las que pido», que es peor y mas dificil de notar.

Nuevos: `vault-image-gate.ts` con su fixture y sus pruebas,
`providers-command.test.ts`.

`npm run check` exit 0: 183 archivos, 3665 pruebas, 12 saltadas.

Y aparte, el techo de espera de AI Horde: una imagen murio con un worker
dibujandola y 38 segundos declarados, porque el techo de veinte minutos vencia
en ese instante. Ahora el techo se estira mientras alguien la dibuja.

### 2026-09-15 — Claude — la sonda con texto, y el catalogo que tumbaba Studio

**Dos trabajos, los dos salidos de usar Luxy de verdad.**

**1. La sonda de compatibilidad enseña lo que escribio cada modelo.** Ya cogia
la conversacion abierta y armaba el prompt real sin escribir nada, pero solo
devolvia contadores: servia para «¿este colabora?» y no para «¿cual escribe
mejor?». Ocho hallazgos confirmados; los dos graves eran el mismo:

- **el texto sobrevivia al cierre de la boveda**, y la pantalla habia empezado a
  prometer que no. La lista de estado que se purga al bloquear estaba escrita
  DOS veces a mano y las dos copias ya habian divergido. Ahora es un modulo con
  un tipo: quien añada contenido de boveda y no lo vacie en los dos sitios no
  compila;
- las respuestas de una conversacion se seguian viendo al abrir otra.

**2. Un catalogo de un tercero dejaba Studio en negro** (`D-089`). Daniel pulso
«Actualizar modelos» y perdio la aplicacion. AI Horde sirve dos modelos que solo
se diferencian en las mayusculas; al normalizar colapsan y el registro lanza
dentro del render. **Doce hallazgos confirmados**, y los dos que mas importan no
eran el fallo original:

- **no existia ninguna barrera de React**: no era una bomba, eran todas. Ahora la
  hay;
- **el identificador derivado no llevaba la conexion**, asi que las cuatro
  conexiones de Daniel a AI Horde producian los mismos y **tres de cada cuatro
  modelos desaparecian sin aviso**.

Y en la misma funcion habia dos excepciones mas con el mismo final —un nombre de
mas de 64 caracteres, y uno que empieza por `_`, `.` o `-`—, mas un respaldo roto
que producia `model--1` para todos.

Nuevos: `vault-compatibility-reply.ts`, `vault-lock-reset.ts`, `catalog-ids`,
`ErrorBoundary.tsx`, con sus pruebas.

`npm run check` exit 0: 181 archivos, 3569 pruebas, 12 saltadas.

### 2026-09-15 — Claude — F26-LLAMADAS-VACIAS-001, los cuatro arreglos

Dos agentes construyeron, tres revisores con lentes distintas y un esceptico por
hallazgo. **Quince hallazgos confirmados, todos arreglados con prueba.**

El mas importante **corrige mi propio encargo**: yo pedi que una respuesta vacia
dejara de reintentarse, y eso quitaba de paso la recuperacion automatica que SI
funcionaba en las diez llamadas de mas que no encajan con el tope. La regla
buena no es «no reintentar», es **«no repetir lo que ya se ha pagado»**, y para
eso hubo que separar cinco finales distintos: un socket rechazado al instante no
se cobra; un 4xx del borde tampoco; un cierre limpio y vacio si; y `dropped` —la
corto el otro lado tras minutos en vuelo— ni es gratis ni se reintenta.

Lo demas de la revision, en tres familias:

- **el camino agentic se habia quedado fuera** de casi todo: reintentaba a
  ciegas una llamada cobrada, no emitia el aviso, y el limite de cupo se
  comprobaba una sola vez por turno en vez de entre reintentos;
- **el mensaje mentia**: afirmaba el tope configurado en vez del tiempo medido,
  y decia «sin enviar nada» tambien cuando si habia llegado texto;
- **la redaccion se comia una cifra**: `maxOutputTokens` salia `[REDACTADO]` en
  todas las lineas del registro nuevo, y la prueba de privacidad miraba el
  objeto en memoria en vez de la linea escrita en disco. Ahora la prueba usa el
  registrador de verdad sobre un directorio temporal.

Nuevos: `provider-call.ts` (compartido), `http-dispatcher.ts`, `budget-store.ts`,
con sus pruebas. Tocados: `http-provider.ts`, `sse.ts`, `agentic-loop.ts`,
`agent.ts`, `job-runner.ts`, `local-turn.ts`, `budget.ts`, `constants.ts`,
`schemas.ts`, `types.ts`, `models/types.ts` y `http-provider-config.ts`.

**No se añadio `undici` como dependencia.** Esta en `node_modules` solo de rebote
(electron y wrangler, los dos de desarrollo), asi que importarlo habria
funcionado en este ordenador y reventado en una instalacion limpia. Se construye
una instancia de la misma clase del despachador que Node ya tiene puesto.

`npm run check` exit 0: 176 archivos, 3484 pruebas, 12 saltadas.

### 2026-09-14 — Claude — F24-RECAP-001, pasos 2 a 5

Cuatro agentes construyeron el nucleo, el bloque del prompt, el almacen y la
pasada; despues tres revisores con lentes distintas y un esceptico por hallazgo.
**Ocho hallazgos confirmados, seis graves, todos arreglados con prueba.**

Cinco de los ocho eran `D-088` otra vez, en codigo nuevo y con otra cara: algo
se daba por leido sin haberse leido. Los dos que mas habrian dolido:

- **el encadenado tiraba lo NUEVO.** Con seis entradas por lista, la segunda
  ventana no podia aportar nada: el recorte conservaba las primeras, que son
  siempre las de la ventana anterior. La conversacion de 65 turnos habria
  resumido solo sus primeros 40, y nadie lo habria notado;
- **se clasificaba la negativa antes de leer el bloque.** Una ficha correcta con
  vocabulario de escena —que es justo lo que se le pide— se tiraba como negativa
  y su tramo se declaraba como hueco.

Y el mas sutil: `verifyRecap` validaba los tramos saltados contra el `covered`
que declaraba el propio modelo, asi que **la respuesta honesta —estrechar lo
cubierto y declarar el tramo— se invalidaba entera, y la silenciosa pasaba.**
Ahora se valida contra la ventana que se envio.

Ademas: una ventana ilegible borraba la aprobacion de Daniel sin cambiar una
palabra; y tras una ventana negada, a la siguiente se le decia que era el
principio de la conversacion y se le pedia contar como empezo, o sea inventar.

Nuevos: `vault-recap.ts` (1.485 lineas), `recap-sync.ts` (1.229),
`recap-store.ts` (392), con sus pruebas. Tocados: `vault-prompt.ts` y
`packages/shared/src/index.ts`. **Ni un byte de `conversation-store.ts`,
`private-store.ts`, `schemas.ts`, `vault.ts`, `vault-payloads.ts`,
`vault-crypto`, las migraciones ni el gateway.**

`npm run check` exit 0: 169 archivos, 3317 pruebas, 12 saltadas.

Nada de esto se nota todavia: falta el IPC, el enganche y la pantalla, y nadie
lo ha ejecutado con la boveda abierta.

### 2026-09-14 — Claude — F23-PENDIENTES-001, pasos 5 a 10

Cuatro agentes escribieron la extraccion, la lista, el diagnostico y el
enganche; despues dos revisores con lentes distintas y un esceptico por
hallazgo. **Nueve hallazgos confirmados, todos arreglados con prueba.** Cinco
de los nueve eran la misma familia: **algo se perdia o se callaba sin que
nadie se enterara.** De ahi sale `D-088`.

Los que habrian arruinado la funcion:

- **el extractor solo veia los primeros 1.400 caracteres de cada turno, y el
  cursor avanzaba igual**: heredaba el reparto del catalogo, que trocea para
  resumir. Una promesa dicha a la mitad de una respuesta larga se perdia para
  siempre, porque ese turno quedaba marcado como revisado. El extractor tiene
  ahora su propio presupuesto sin techo por turno, y lo que se recorte se
  cuenta (`clipped`) y se avisa en pantalla;
- **un fallo en una conversacion tumbaba la tanda entera** y se repetia en cada
  disparo. Ahora se marca esa conversacion y las demas siguen;
- **una negativa no se podia reintentar** ni cambiando de CLI, aunque el aviso
  dijera «prueba con el otro»: la negativa no guardaba de quien era. Ahora
  pertenece al CLI que la dio, y el boton fuerza un reintento;
- **el bloque ofrecia como «de otras conversaciones» promesas hechas en el hilo
  vivo**, y podia repetirlas dos turnos seguidos;
- **un fallo del CLI silenciaba todas las promesas del personaje**, porque la
  guarda de desfase conocia las negativas pero no los fallos.

Y tres de higiene: el diagnostico escribia al registro el motivo del fallo que
el turno se guarda de escribir (ahora `{leido, causa}` y nada mas); el bucle de
la pasada se paraba si las tres primeras conversaciones se negaban; y `pending`
se calculaba antes de la tanda, asi que el panel decia «no queda nada» con
trabajo sin hacer.

Archivos nuevos: `relation-sync.ts` (924 lineas), `relation-diagnostics.ts`
(722), `relation-review.ts` (181), `vault-pending.ts` (138) y `vault-sweep.ts`
(64), con sus pruebas. Tocados: `handlers.ts`, `relation-selection.ts`,
`vault-relation.ts`, `vault-catalog.ts`, `vault-prompt.ts`, `ipc.ts`,
`channels.ts`, `preload/index.ts`, `useVault.ts`, `Vault.tsx` y `styles.css`.

`npm run check` exit 0: 166 archivos, 3187 pruebas, 12 saltadas.

**Sin ejecutar con la boveda abierta.** La funcion no hace nada hasta que
Daniel reinicie Studio y lance la pasada; ver `LA-045`.

### 2026-09-14 — Claude — F23-PENDIENTES-001, paso 4 y el bloque del prompt

El almacen lo escribieron agentes con dos revisores y un esceptico por hallazgo;
el bloque del prompt lo escribi yo. Seis hallazgos confirmados, todos aplicados:

- **escribir encima de lo ilegible**: si una nota no validaba al leer, se
  contaba y se tiraba, y la siguiente escritura la borraba para siempre. Ahora
  lo que no valida se conserva en crudo y se vuelve a escribir tal cual;
- **un corte a mitad de escritura**: faltaba `fsync` antes del renombrado. Se
  descarto guardar una copia anterior: el esceptico demostro que renombrar el
  archivo vivo abre un hueco en el que no existe, y eso se lee como almacen
  vacio, que es peor;
- **borrar una conversacion**: si fallaba el borrado de sus notas, sus turnos
  descifrados se quedaban en memoria;
- **la memoria publicaba un indice viejo**: `build()` guardaba su resultado
  aunque `invalidate()` hubiera corrido mientras tanto;
- dos mios en el bloque del prompt: las pruebas nuevas no compilaban en el
  typecheck de pruebas, y el texto decia «Como te siente» en vez de «Como te
  sienta».

Archivos: `relation-store.ts` y su prueba, `private-memory.ts` (linea temporal,
`conversationsFor`, `turnAt`, `timeline`), `main/index.ts`, `handlers.ts` (solo
el contexto y el borrado) con su primera prueba, `conversation-delete.test.ts`, y
en shared `vault-prompt.ts` con `PendingAffairLine` y `formatPendingAffairs`.

`npm run check` exit 0: 158 archivos, 3084 pruebas, 12 saltadas.
Nada de esto se nota todavia al hablar con ella: falta la pasada sobre lo ya
hablado y enganchar el bloque al turno.

### 2026-09-14 — Claude — F23-PENDIENTES-001, pasos 2 y 3: el nucleo puro

Escrito por agentes siguiendo `docs/PENDIENTES-DISENO.md`, con dos revisores,
un esceptico por hallazgo y un ultimo agente que aplico lo confirmado.

Archivos nuevos: `packages/shared/src/vault-relation.ts` (esquemas Zod de una
promesa, normalizacion y verificacion literal de la cita, prompt del extractor y
lectura de su respuesta), `apps/desktop/src/main/vault/relation.ts` (id
determinista, fusion con lapidas, coincidencia por raices y deteccion de
reclamaciones) y `relation-selection.ts` (que promesa sale en cada turno: en
escena, en reposo, en espera, dormida, tocada o bloqueada por desfase). Con sus
pruebas. `vault-catalog.ts` exporta sus piezas de recorte sin cambiar nada, y una
prueba compara huellas del prompt del catalogo antes y despues para demostrarlo.

De seis hallazgos, los escepticos tumbaron tres y se aplicaron dos (el tercero
era el mismo defecto contado dos veces):

- la lapida «no era una promesa» dejaba de bloquear si el extractor reapuntaba la
  misma promesa cambiando quien se comprometia. Ahora bloquea por cita y
  personaje, y la igualdad de `by` solo cuenta para repetir una abierta;
- lo hablado ANTES de la promesa contaba como «ya lo sacaste»: la callaba 72
  horas por algo anterior a la promesa misma.

`npm run check` exit 0: 156 archivos, 3060 pruebas, 12 saltadas.
Nada esta enganchado: sin almacen, sin pasada y sin bloque en el prompt.

### 2026-09-11 — Claude — F23-PENDIENTES-001, paso 1: el trabajo de fondo (D-087)

Pedido por Daniel: «haz lo de Claude/Codex». Catalogar con DeepSeek elegido
costaba llamadas de pago.

Archivos: `packages/shared/src/auxiliary-target.ts` (nuevo, con prueba),
`memory-preferences.ts` (campo `auxiliary`, con prueba nueva y la antigua
ajustada), `handlers.ts` (`catalogOnce` resuelve el destino y lo registra;
canales `vaultAuxiliaryGet` y `vaultAuxiliarySet`), `ipc.ts`, `channels.ts`,
el preload, `useVault.ts` y `Vault.tsx` (selector, aviso que nombra a quien
cataloga de verdad, botones de reintento y bucle que no se para por una sola
fallida).

`npm run check` exit 0: 156 archivos, 3060 pruebas, 12 saltadas.
Sin ver todavia con la boveda abierta: el registro «escenas catalogadas» dira
proveedor y si hubo sustitucion.

### 2026-09-11 — Claude — F22-TROZO-CITADO-001

Origen, de Daniel en turnos reales: le pregunto a Lia por «la deuda» que tiene
con ella y por lo del «baño de la facultad», y no lo recordo. El registro dice
que los dos turnos SI trajeron un momento por palabras (6.099 y 5.297
caracteres); el contenido no se ha mirado.

Causa en el codigo: el camino por palabras encontraba el TURNO que casaba, pero
transcribia el momento desde su principio y lo cortaba a los doce turnos. Si lo
buscado iba mas adelante, se quedaba fuera. Y nada le decia que era un trozo, asi
que ella lo tomaba por el momento entero y rellenaba el hueco inventando: se
invento deudas de fotos que nunca existieron.

Arreglo: `quoteWindow` en `recall.ts` transcribe alrededor del turno que caso,
con tres de contexto delante; sin turno buscado sigue por el principio.
`QuotedEpisode.excerpt` dice que trozo va, y el prompt le avisa de que lo de
antes y lo de despues no lo sabe. El registro anota `recuerdoTrozo` en
posiciones, sin texto.

Lo que NO arregla: si la palabra de la pregunta no es la que se uso entonces
(«deuda» frente a «te debo»), la busqueda no los une. Eso lo resuelve
`F23-PENDIENTES-001`.

`npm run check` exit 0: 151 archivos, 2973 pruebas, 12 saltadas.

### 2026-09-11 — Claude — F22-FOTO-DEL-USUARIO-001 (D-086)

Origen, de Daniel en un turno real: le hizo una foto a Lia dentro de la escena y
ella reacciono al clic sin generarla. Salio solo al pedirle «una nueva». El
registro lo confirma: el primer turno no genero nada y el segundo si, con siete
minutos de cola de AI Horde.

Causa: la instruccion de imagen solo contaba «pedir ver una imagen». Arreglo en
`packages/shared/src/vault-image-request.ts`: un segundo caso para la foto que
hace el usuario, solo con generacion disponible, y el prompt de esa foto desde
su camara. Pruebas en `vault-image-request.test.ts`.

`npm run check` exit 0: 151 archivos, 2969 pruebas, 12 saltadas.
Sin ver todavia en un turno real.

### 2026-09-11 — Claude — F22-MEMORIA-ACUMULATIVA-001

Todo turno local va como `studioMode: 'conversation'`, asi que el job-runner
separaba `<LUXY_MEMORY>` de la respuesta y lo dejaba en `conversationMemory`,
que `toLocalResult` no devolvia. El handler lo buscaba en `result.text`, que ya
no lo llevaba: `absent` siempre, y la memoria acumulativa de Privado no se
guardaba nunca. La sonda de compatibilidad contaba siempre 0 memorias validas.

Archivos: `packages/shared/src/host-protocol.ts` (campos `memory` y
`memoryStatus`, opcionales), `apps/agent/src/local-turn.ts`,
`apps/agent/src/runtime/host-entry.ts`, `apps/desktop/src/main/vault/turn-memory.ts`
(nuevo) y `handlers.ts` (turno privado y sonda). Pruebas: `local-turn.test.ts`
con el `runLocalTurn` real y un proveedor falso, `host-entry.test.ts` y
`turn-memory.test.ts`.

`npm run check` exit 0: 151 archivos, 2964 pruebas, 12 saltadas.
Sin ver todavia en un turno real.

### 2026-09-11 — Claude — F22-ALCANCE-MEMORIA-001, caza de falsos positivos

Tercera ronda, solo falsos positivos, que son el error dañino: tres agentes
probaron 287 frases de chat (coqueteo, en plena escena y con referencias de
tiempo) contra `recallRoute`, y un escéptico por hallazgo intento tumbarlos.
Resultado: **141 reales de 143**. La mayoria venian de reglas anteriores a hoy:

- fecha: cualquier «hablamos», «dije», «mensaje» o «charla» con un dia —«ayer
  hable con mi madre», «el sabado hablamos con calma», «¿ayer hablaste con tu
  madre?»— transcribia la conversacion de ese dia;
- palabras: «te acuerdas» y «recuerdame» sueltos —«acuerdate de comprar pan»,
  «me recuerdas a un osito», «recuerdame que mañana tengo dentista»—;
- principio: «pq no te conoci antes?», «desde q te conoci» (la «q» se saltaba
  la exclusion), «nuestro primer dia juntos en Paris».

Arreglo: la gramatica de `D-085` (ampliada). La deteccion se reescribio en
`recall.ts` como construcciones, no palabras. Las 141 frases quedan como tabla
generada en `recall-falsos-positivos.fixture.ts` y probadas una a una.

Resultado: `npm run check` exit 0, 151 archivos, 2964 pruebas, 12 saltadas.

### 2026-09-11 — Claude — F22-ALCANCE-MEMORIA-001, revision adversarial y reescritura

Primera revision (33 agentes): 27 hallazgos confirmados sobre la primera
version. Los tres gordos: «¿te acuerdas del dia que nos conocimos?» no se
reconocia (en «del» no hay limite de palabra antes de «el»); «el primer dia del
viaje», «¿cuando empezamos la peli?» o «desde que nos conocimos, ¿sabes?»
transcribian la primera conversacion; y «ese mismo dia» mezclaba dias con «la
semana pasada».

Segunda revision (23 agentes) sobre los arreglos: 15 bien, 12 a medias y 18
problemas nuevos, casi todos del mismo tipo. Cada regla por frase rompia otra.
Cambio de enfoque, registrado como `D-085`: la frase tiene que estar DENTRO de
la pregunta, por clausula, con exclusiones («desde que», «al mes de») y verbo de
recordar donde la frase tambien es corriente. Y el respaldo: el primer momento
con su resumen en el indice.

Tambien: la preferencia dentro de un dia cuenta turnos coincidentes y busca
solo en los candidatos (una conversacion larga ya no tapa el momento de ayer);
el nombre del personaje, las acciones entre asteriscos, apelativos y risas no
eligen momento; «¿que paso ayer?» cuenta solo si pregunta; el diagnostico mide
al personaje con conversaciones, con la misma ventana de historial que un turno,
y separa «preguntaba por algo que ya iba en el historial» de «dia sin
conversacion».

Las ~80 frases de las dos revisiones son ahora la tabla de
`recall-reach.test.ts`. Resultado local: 21 archivos, 435 pruebas en verde.

Aparte, lo que destapo el diseño de `F23-PENDIENTES-001` (verificado en el
codigo, no en ejecucion real):

1. **La memoria acumulativa de Privado no se guardaba nunca.** Todo turno local
   es `studioMode: 'conversation'`; el job-runner separa `<LUXY_MEMORY>` y lo
   deja en `conversationMemory`, que `toLocalResult` no devolvia. El handler lo
   buscaba en un texto que ya no lo llevaba: `absent` siempre. Arreglo en curso
   como `F22-MEMORIA-ACUMULATIVA-001`: la parte del agente y el protocolo esta
   hecha y probada; falta el handler.
2. **Catalogar usa el proveedor de la ventana.** Con DeepSeek elegido, abrir
   «Lo que recuerda» cataloga con llamadas de pago. Es el paso 1 del diseño.

### 2026-09-11 — Claude — F22-ALCANCE-MEMORIA-001 (en curso)

Origen: la primera ejecucion real del diagnostico. La pantalla decia 17/17 y
6/6; el registro decia ademas `episodios.total: 40` con `MAX_EPISODE_LINES = 40`.
La busqueda por fecha filtraba `visible` y la lexica descartaba todo lo que no
tuviera posicion en `visible`, asi que el momento 41 habria sacado de su
alcance el 1 de septiembre. Y `resolveTemporalReference` devolvia
`kind: 'principio'` para «cuando nos conocimos», que `recall.ts` descartaba.

Tambien destapo que el diagnostico no ejercia exactamente el camino real: el
suyo buscaba en todos los episodios y el real solo en los 40. Con 40 no se
notaba; con 41, el diagnostico habria dado verde en falso.

Archivos:

- `apps/desktop/src/main/vault/recall.ts`: `selectIndexEpisodes` (recientes
  mas el primero fijo), `selectOriginEpisode` con `ORIGIN_PATTERNS` y
  `REMEMBER_VERB`, `contentQuery` y `lexicalPreference` para elegir entre los
  momentos de un dia, y `buildRecall` citando fuera del indice con `via` y
  `sameDay`;
- `packages/shared/src/vault-prompt.ts`: `RecallVia`, `QuotedEpisode.via` y
  `sameDay`, `VaultRecall.omitted`; el aviso del hueco va justo antes del
  primero de todos;
- `memory-diagnostics.ts`: indice, principio y disparos por mensaje real;
- `handlers.ts`: el diagnostico recoge hora y conversacion de cada mensaje, y
  el registro de cada turno anota el camino del recuerdo (nunca el texto);
- pruebas: `recall-reach.test.ts` (nuevo), `memory-diagnostics.test.ts` y
  `vault-prompt.test.ts`.

Un fallo cazado antes de probar: la guarda del principio aceptaba
`looksLikeMemoryRequest`, que ya incluye «el primer dia», asi que «desde el
primer dia supe que me gustabas» se daba permiso a si misma para recitarlo.
Ahora exige un verbo de recordar, hablar de lo dicho o una pregunta.

Resultado local: 5 archivos de prueba, 127 pruebas en verde; lint y typecheck
limpios. Pendiente: revision adversarial y `npm run check`.

### 2026-09-11 — Claude — F22-DIAGNOSTICO-MEMORIA-001

Origen, de Daniel: que cada mejora incluya las conversaciones ya tenidas, poder
probar sobre ellas y ver su estilo de hablarle a Lia.

Por que no se leen desde aqui: las conversaciones estan cifradas y esta
conversacion con el asistente se guarda en claro en el disco. Leerlas para
analizarlas las sacaria de la boveda. El diagnostico corre DENTRO de Luxy y
solo devuelve cifras.

Archivos:

- `apps/desktop/src/main/vault/memory-diagnostics.ts` (nuevo): `diagnoseMemory`,
  pura. Cobertura (catalogadas, solo por pausas, sin episodios), episodios por
  dia civil, prueba de la busqueda por fecha y estilo en recuentos;
- `apps/desktop/src/main/vault/recall.ts`: la seleccion por fecha sale a
  `selectEpisodeForDate`, y `buildRecall` la llama. Asi el diagnostico ejerce
  el MISMO camino que un turno real, no una copia que pueda dar verde en falso;
- canal `vaultMemoryDiagnostics`, esquemas en `ipc.ts`, handler (registra solo
  cifras), preload, `useVault` y el boton con su resumen en `MemoryPanel`;
- `memory-diagnostics.test.ts` (nuevo, 6 pruebas): vacio, cobertura, madrugada
  en el dia civil anterior, busqueda por fecha con dos episodios el mismo dia,
  estilo sin frases en el resultado y mediana par e impar.

Siguiente paso: que Daniel lo pulse y leer las cifras de `studio.log`. Si hay
dias fallidos, casi seguro son madrugadas: mirar ahi primero.


### 2026-09-11 — Claude — F22-RECUERDO-POR-FECHA-001

Origen, de Daniel: «si le digo ¿te acuerdas de lo que hablamos el jueves? (o sea,
hoy), que sea capaz de reconocer la conversacion de hoy y rememorarla». Y antes:
«no necesito que siempre recuerde las cosas, simplemente que si nombro algo sea
capaz de sacarlo exacto».

Esto no estaba en el plan y deberia haberlo estado. La investigacion lo encontro
—*time-aware query expansion*, +11,3% de recuperacion por sesion— y se descarto
por venir costeado con una llamada a modelo, sin ver que la version por patrones,
en la misma ficha, costaba cero. El motivo de fondo: el plan se escribio
alrededor del diagnostico propio y no de lo que Daniel le pregunta a Lia.

Hecho:

- `packages/shared/src/temporal-reference.ts`, puro y con el reloj INYECTADO.
  Entiende hoy, ayer, anteayer, partes del dia, anoche, dias de la semana con
  «este» y «pasado», la semana pasada, «hace N dias/semanas» y el principio. El
  dia civil empieza a las 05:00; «el jueves» dicho en jueves es HOY;
- `recall.ts`: la fecha va ANTES que la busqueda lexica, porque «jueves» no
  comparte ni una palabra con lo que se dijo ese jueves. Y una fecha SOLA no
  basta: tiene que preguntarse por algo dicho (`looksLikeConversationRecall`);
- la linea del indice lleva el dia CIVIL local en vez de cortar el ISO en UTC;
- `handlers.ts` pasa el ancla: el reloj y la zona se leen ahi, no dentro.

**Tres fallos, y dos eran mios.** La suite la escribio un subagente con la orden
de NO tocar el modulo y reportar lo que no cuadrara. Encontro:

1. **«hoy me duele la cabeza» sacaba la transcripcion de hoy.** El modulo lee la
   referencia, no la intencion, y yo habia cableado que una fecha disparara por
   si sola. Arreglado con `looksLikeConversationRecall`;
2. **«el proximo jueves» resolvia al jueves de hoy**: el prefijo «el proximo» se
   colaba en el patron. El futuro ahora devuelve `null`;
3. **el fallo UTC lo habia descrito mal, y dos veces a Daniel.** Dije que lo
   hablado despues de las diez de la noche salia fechado el dia anterior. En
   España (UTC+2) es falso: las 23:00 locales son las 21:00Z del mismo dia. La
   ventana real es de medianoche a las cinco, donde el corte da el dia del
   calendario y no la noche a la que pertenece. El arreglo sigue siendo correcto;
   la justificacion no lo era.

Tropiezos de consola, los de toda la sesion: el heredoc se comio barras
invertidas en tres sitios, y el modulo temporal llevaba un caracter de control
LITERAL dentro de una cadena. Funcionaba; ahora es `String.fromCharCode(1)`,
legible.

Pendiente, y es lo que lo hara listo de verdad: que elija Lia entre los
candidatos de un dia en vez de citar el mas largo, y enriquecer el catalogo —una
escena guarda hoy solo `from`, `to` y un titulo—.

### 2026-09-10 12:30 — Claude — F21-CODEX-TUBERIA-001

Origen: «construye igualmente la herramienta que nos permita que Codex lea y
describa fotos de manera cifrada». Matiz que se le dijo antes de empezar: Codex
no lee nada cifrado —nadie le da la llave—; lo que hace es recibir la foto
descifrada **en memoria y por la tuberia**, y el disco no se toca.

Hecho (`D-084`): `apps/agent/src/providers/codex-app-server.ts`, un cliente del
JSON-RPC de `codex app-server`. **Probado de punta a punta contra el binario
real**: PNG en memoria, `gpt-6-astra`, esfuerzo `low`, respuesta correcta en 11
segundos, con recuento de tokens y diagnostico de final de respuesta.

Convive con `codex exec` en vez de sustituirlo, y es la decision central: el CLI
marca `app-server` como `[experimental]`. Se desvia SOLO cuando el turno lleva
una imagen sin ruta. Si el protocolo se rompe, se pierde describir fotos de la
boveda con Codex, no Codex.

Tres cosas del protocolo que no eran evidentes y las saco la especificacion
previa, no la intuicion:

1. **no existe `turn/failed`**: el fracaso viaja dentro de `turn/completed`.
   Esperar esa notificacion habria colgado el transporte hasta el timeout;
2. **el servidor pregunta**, con mensajes que llevan `id`. Sin contestar, el
   turno se cuelga. Se rechazan todas por defecto — la de credenciales de
   ChatGPT ademas nunca podria atenderse;
3. **`interrupted` no es un fallo**: es Detener.

De regalo, este transporte rellena el `responseTermination` y los tokens, que
`codex exec` no rellenaba nunca: hasta hoy un turno de Codex no podia salir como
truncado ni agotado en Studio.

**El fallo que casi se cuela.** La deteccion de `app-server` se escribio con una
expresion regular con una barra invertida y la consola la convirtio en
**caracteres de retroceso reales**. Compilaba, el typecheck pasaba y no casaba
nunca: la capacidad habria sido siempre falsa y el transporte no se habria
activado jamas, diciendo «actualiza Codex» con Codex ya actualizado. Se
encontro mirando los BYTES del archivo, no el texto. Es la regla 2 bis del
`CLAUDE.md`, la cuarta vez esta sesion. Ahora es un `includes`, sin regex.

Despues se barrieron todos los archivos tocados buscando caracteres de control:
cero.

### 2026-09-10 12:00 — Claude — LA-CLIS-001 — actualizar los dos CLI

Origen: Daniel dice que ya actualizo Codex y que Astra le funciona; Luxy seguia
diciendo que no. Los dos teniamos razon, y faltaba un dato: **hay DOS Codex
instalados**.

- la app de escritorio trae su propio `codex.exe` bajo `%LOCALAPPDATA%`, en
  `OpenAI/Codex/bin/<hash>/`, y estaba en 0.153.4 **con Astra**;
- el CLI de npm —el que usa Luxy— seguia en 0.150.1, del 28 de agosto, **sin
  Astra**. `codex update` desde la app no toca esa instalacion.

Actualizados los dos donde toca: Codex a **0.154.0** (`npm install -g`), mas
nuevo incluso que la app, y Claude Code a **2.1.267** (`claude update`).
`codex debug models` ya lista `gpt-6-astra` con esfuerzos hasta `ultra`.

**Y la verificacion que importa, porque Luxy decide lo que puede hacer leyendo
el `--help`:** se comprobaron los veinte flags que detecta, uno a uno. Diecinueve
siguen; `--max-turns` ya no sale en 2.1.267.

De ahi salio algo mejor que el hallazgo: **esa capacidad se detectaba y no la
usaba nadie**. `buildClaudeArgs` nunca la leyo. Llevaba tiempo calculandose para
nada y ahora ademas apuntaba a un flag inexistente — una capacidad fantasma que
hacia parecer que Luxy soporta algo que jamas hizo. Fuera, con el porque al lado.

**Corregido tambien lo que se dijo por la mañana:** `codex debug models` NO
mentia. Lista lo que soporta ESA version del binario, y la instalada de verdad
no soportaba Astra —el servidor lo decia con todas las letras: «The 'gpt-6-astra'
model requires a newer version of Codex»—. El catalogo de la CUENTA, en
`.codex-global-state.json`, si lo incluia: son dos cosas distintas y confundirlas
llevo a acusar al comando de mentir.

**Investigacion aparte, con resultado positivo y sin implementar:** Codex SI
puede recibir una imagen en linea, sin copia en disco, por `codex app-server`
—su `UserInput` distingue `LocalImageUserInput` con ruta de `ImageUserInput`
con `url`, y ese `url` acepta un data URI—. **Probado**: una sonda mando un PNG
4x4 rojo/azul y Codex contesto describiendolo. El protocolo lleva ademas
`effort` nativo y un `model/list` de verdad.

No se implemento, y el motivo es del usuario, no tecnico: sus propias pruebas
dicen que Opus describe mejor y ya funciona hoy, asi que construir un segundo
transporte sobre un protocolo que el CLI marca `[experimental]` daria un
resultado peor. Queda documentado para el dia que haya un motivo.

### 2026-09-10 11:00 — Claude — F20-CODEX-IMAGENES-001

Origen: Daniel prueba el banco de vision con un modelo de ChatGPT y recibe
«Codex no puede recibir imagenes: su transporte es un CLI local y solo acepta
texto». Su respuesta: «Codex es mas que capaz de ver imagenes, pago suscripcion
5x de ChatGPT». Tenia razon y el mensaje era FALSO.

`codex exec --help` declara `-i, --image <FILE>...`. Y el repositorio ya lo
sabia: `claude.ts` tiene un comentario que menciona ese mismo flag para
justificar por que la imagen va por stdin. El dato estaba a diez lineas del
codigo que decia lo contrario.

Hecho (`D-083`): separar las dos preguntas que `acceptsImages` mezclaba.

- `acceptsImages` — «me das los bytes y los mando»: Claude Code y HTTP;
- `acceptsImagePaths` — «dame una ruta y la leo yo»: Codex.

De ahi sale que valga en un sitio y no en otro, y esa es la parte que importa:

- **el banco de vision SI**. El archivo lo elige el usuario en un dialogo y ya
  estaba en su disco sin cifrar, asi que se le pasa la ruta junto a los bytes;
- **la boveda NO**. Una imagen privada solo existe descifrada en memoria, y
  escribir una copia en claro para que Codex la abriera romperia la boveda. El
  mensaje dice ahora CUAL de los dos casos es, porque se arreglan distinto.

La capacidad se detecta del `--help`, como todo. El fixture de capacidades de
las pruebas se habia quedado incompleto y **lo caza el typecheck de pruebas que
se monto esta misma manana** — la primera vez que sirve, y sirvio.

**De la misma tanda, dos cosas que NO son fallos de Luxy:**

- Sonnet se nego a describir una imagen desnuda. Luxy lo clasifico bien: no la
  guardo como pie de foto —que seria lo grave— y dijo que repetir no lo arregla.
  Es el modelo decidiendo, y para eso existe el banco: saber quien hara el
  trabajo antes de gastar llamadas sobre contenido propio;
- Opus la describio entera **con esfuerzo `low`**, y esa es la primera
  verificacion REAL del selector: ~1.700 caracteres con encuadre, madera,
  tirador, luz, paleta, complexion, pelo, ojos, expresion y cuerpo. Dos
  conclusiones: `low` basta para describir, y con el tope viejo de 1.900 esa
  descripcion habria entrado por los pelos.

### 2026-09-10 09:50 — Claude — F18-ESFUERZO-002

Origen, y es de Daniel: «no has puesto el esfuerzo del razonamiento en
comprobar imagenes». Tenia razon, y el agujero era mas grande que lo que dijo:
el esfuerzo solo estaba en UN camino de seis.

Es exactamente el fallo que `D-082` decia evitar, cometido en el mismo dia. Se
cableo el camino que se tenia delante —el envio de mensaje— y los otros cinco se
quedaron fuera **sin que nada lo dijera**, que es la parte mala: la llamada sale,
contesta, y cuesta lo que cueste.

Los cinco que faltaban:

1. **el banco de pruebas de vision**, el que dijo Daniel, y el peor de todos: ese
   panel existe para COMPARAR modelos, asi que sin fijar el esfuerzo dos pruebas
   podian diferir por el modelo o por lo que se le dejo pensar, sin forma de
   saber cual;
2. **describir una imagen** del visor;
3. **reformular un pie de foto**, el boton de esta misma manana;
4. **catalogar escenas**, donde mas cuesta: no es una llamada, es una por
   conversacion pendiente y en tandas, asi que el esfuerzo se multiplica;
5. **la comparativa de compatibilidad**, que corre un turno por candidato.

**Como queda repartido**, siguiendo la separacion que ya existia entre quien
conversa y quien mira:

- `composer.effort` —el de conversar— lo usan enviar, reformular, catalogar y la
  comparativa;
- `composer.visionEffort` —nuevo, junto a `visionProvider`/`visionModel`— lo
  usan el banco y describir. Van aparte por lo mismo que el modelo va aparte:
  describir una foto y encarnar a alguien son dos trabajos.

En la comparativa el esfuerzo va **dentro de cada candidato** y se aplica el
mismo a todos: dejar que cada uno corriera al suyo por defecto mezclaria dos
variables y el resultado no diria nada de ninguna.

**Y una regla ejecutable para que no haya una cuarta vez.** `ipc.test.ts` barre
el modulo entero —no una lista escrita a mano, que habria que acordarse de
actualizar— y exige que **todo esquema de argumentos con `provider` y `model`
lleve tambien `effort`**. Comprobado que no es decorativa: quitando el campo del
banco de vision, la prueba falla y **nombra el esquema culpable**. Lleva ademas
una segunda prueba que la protege de volverse vacia si el barrido dejara de
encontrar esquemas.

**Y un defecto propio que encontro el barrido, no una prueba.** El esfuerzo se
caia EN SILENCIO cuando el CLI instalado no declaraba el flag: se descartaba a
proposito —pasarselo aborta la invocacion— pero no se decia. El usuario elegia
`low` para gastar menos, se ignoraba, y el creyendo que se aplicaba. Otra vez
lo mismo: el dato existe y no llega a nadie. Ahora se avisa, y el aviso dice QUE
HACER —«actualiza el CLI»—, no solo que pasa.

La decision vive en `effortIgnoredWarning` (`packages/shared/src/constants.ts`),
pura, para poder probarla sin lanzar un proceso. Incluye la prueba de que CALLA
cuando no se eligio ninguno: avisar ahi seria ruido en cada turno.

**Lo que sigue fuera, confirmado por tres barridos independientes**, es la cola
de trabajos: `agent.ts:638`, `job-runner.ts:500` y `batch/model.ts:120`, con
sus entradas —Studio Trabajos, Conversaciones y Laboratorio, y en Telegram
`/claude`, `/codex`, `/auto` y `/batch_*`—. Ahi **no hay ningun boton que
mienta**: esas pantallas no enseñan selector, asi que es una funcion que falta,
no algo roto. Cerrarlo pide columna nueva y migracion, y eso es otra tarea.
Queda con sus lineas exactas en `D-082`.

`npm run check` exit 0, 2.684 pasadas.

### 2026-09-10 09:30 — Claude — F19-TIPAR-PRUEBAS-001

Origen: al añadir el campo `effort` a `ClaudeCapabilities` se vio que un literal
anotado de los tests —`const antigua: ClaudeCapabilities = { ... }`— llevaba
meses sin listar tres campos obligatorios, y nadie se enteraba.

**El diagnostico.** Cada `tsconfig.json` de paquete excluye `src/**/*.test.ts`
y vitest transpila sin typechequear. Entre las dos cosas, un archivo de prueba
no veia NUNCA un comprobador de tipos: la anotacion `: ClaudeCapabilities` daba
una seguridad que no existia.

**Se eligio la opcion A —meterlos en el typecheck— y no por gusto: `apps/desktop`
YA lo hacia.** Sus tres tsconfig incluyen `src/**/*.ts` sin excluir pruebas y
estan en `tsconfig.build.json`. Los demas paquetes eran la excepcion, no al
reves.

**El coste, medido antes de decidir**, no estimado: 124 errores, **ninguno en
codigo de produccion**. `apps/agent` 108, `apps/gateway` 11,
`packages/vault-crypto` 4, `packages/remote-crypto` 1, y `packages/shared` y
`remote-protocol` **0** — el paquete con mas pruebas ya estaba limpio. Y los 108
no eran 108 problemas: 63 salian de un archivo con dos causas raiz.

Correccion de metodo por el camino: la primera medicion daba errores en archivos
de PRODUCCION de `vault-crypto`. Era artefacto propio —el tsconfig de medida
extendia la base en vez del del paquete, cambiando `lib` y `types`—. Los
`tsconfig.tests.json` definitivos extienden el del paquete, para comprobar con
su misma configuracion.

**Patrones arreglados**, todos mecanicos:

- helper que se ensancha al hacer spread: `request(overrides: Record<string, unknown>)`
  → `request(overrides: Partial<HordeImageRequest>): HordeImageRequest`;
- `.catch((e: unknown) => e as X)` que deja una union: helper `rejection()`
  tipado, mismo comportamiento en ejecucion;
- literales a los que les faltaban campos obligatorios;
- `HeadersInit` inexistente en esta config: el cast sobraba, `init?.headers` ya
  es lo que espera `new Headers`.

**Y un hallazgo que valia mas que el resto junto.** `response-matrix.test.ts`
montaba `transportEnd: 'aborted'` y afirmaba `final=aborted`. **Ese valor no
existe**: `STREAM_TRANSPORT_ENDS` no lo tiene y ningun sitio de produccion lo
produce —el comentario del propio enum dice que un aborto sale como
`read_error`—. Esa prueba llevaba meses verificando una cadena que el sistema
real no escribe jamas: habria seguido en verde con el diagnostico roto. Es
exactamente lo que un typecheck de pruebas sirve para encontrar.

El agente que lo encontro **paro y lo reporto como bloqueo en vez de tocarlo**,
que era la instruccion. Cambiar una afirmacion es decision de quien puede
juzgarla; se cambio a `read_error` con el porque escrito al lado.

**Cableado:** `npm run typecheck` pasa a ser
`tsc -b tsconfig.build.json && npm run typecheck:tests`. El orden importa: el
primero deja frescos los `.d.ts` de shared, que es lo que resuelven esas
configuraciones por `node_modules`. No se quita el `exclude` del tsconfig normal
porque ese EMITE a `dist`.

Auditoria propia del diff completo, no solo la de los agentes: **una sola
afirmacion cambiada en todo el repositorio**, la del valor ficticio. Cero `any`,
cero `@ts-ignore`, cero pruebas saltadas, cero archivos de produccion tocados.
`npm run check` exit 0, 2.676 pasadas.

### 2026-09-10 08:55 — Claude — F18-ESFUERZO-001

Origen: Daniel ve que Codex sale por defecto a xHigh y dice «no quiero
reventarme los tokens»; pide poder elegir el esfuerzo, y lo mismo en Claude.
Y antes, que los modelos de los dos se puedan elegir de una lista.

**De donde salen los valores, que es la mitad del trabajo.** Comprobado a mano
contra los binarios instalados, no copiado:

- `claude --help` (2.1.250, el que hay instalado): `--effort <level>` con
  «low, medium, high, xhigh, max»;
- `codex exec --help`: NO tiene flag de esfuerzo. Va por `-c`, la opcion
  generica de configuracion, pisando `model_reasoning_effort`;
- el catalogo de Codex: `gpt-6-astra`, `gpt-5.6-sol`, `gpt-5.6-terra` llegan
  a `ultra`; `gpt-5.6-luna` a `max`; `gpt-5.5` y `gpt-5.3-codex-spark` a
  `xhigh`.

**Y una fuente que hay que descartar por escrito: `codex debug models`.** Yo
mismo la use primero y le dije a Daniel que su `gpt-6-astra` no existia. Se
equivocaba la fuente, no el. Ese comando devuelve un catalogo empaquetado en el
binario, sin el modelo nuevo, y dos llamadas seguidas dan lo mismo, asi que
tampoco es una cache que se refresque. El catalogo vivo esta en
`~/.codex/.codex-global-state.json`, que es estado privado de otro programa y
por eso NO se lee desde Luxy: los modelos van como sugerencias verificadas con
salida a texto libre. Queda una prueba que lo fija —`gpt-6-astra` tiene que
estar en la lista— para que nadie lo «arregle» cambiandola por ese comando.

**El camino.** Mapeado antes de tocar nada con un workflow de lectores en
paralelo, y por un motivo concreto que estaba escrito en el propio codigo:
`job-runner.ts` documenta que esto YA fallo con el modelo —«antes solo se le
pasaba a claude, asi que codex y las APIs http usaban siempre su modelo por
defecto y el catalogo no servia de nada»—. El esfuerzo viaja exactamente por
donde viaja `maxOutputTokens`, que es el precedente correcto: un ajuste de ESTA
llamada, no parte del contrato del gateway. Nueve puntos:

`constants.ts` (`REASONING_EFFORTS`) → `types.ts` (`ProviderRunRequest`) →
`host-protocol.ts` → `agent-controller.ts` → `host-entry.ts` →
`local-turn.ts` (x2) → `job-runner.ts` (x2) → los dos adaptadores.

**Gateado por deteccion en los dos.** `--effort` en Claude y `-c` en Codex se
detectan del `--help`: pasarle a un CLI un flag que no conoce no lo ignora,
aborta la invocacion. Sin esto, actualizar Luxy romperia el CLI de quien no
hubiera actualizado.

**La lista de esfuerzos depende del MODELO.** El esquema de Codex lo dice —«must
be supported by the selected model»— y ahi esta el detalle que cuesta dinero:
`ultra` en `gpt-5.5` no se recorta, falla, y la llamada se paga. Con un modelo
desconocido se ofrece hasta `xhigh`, el techo del mas modesto: equivocarse hacia
arriba cuesta una llamada; hacia abajo, una opcion sin ofrecer. Y al cambiar de
modelo, un esfuerzo que deje de estar soportado se suelta solo.

Una conexion HTTP no ve el selector: el contrato `chat completions` no tiene
donde poner esto, y un mando que no mueve nada es peor que no tenerlo.

**El esfuerzo no se persiste**, a diferencia de lo que uno esperaria. Es
deliberado y va comentado: se paga por turno, y una eleccion cara que
sobreviviera a cerrar la ventana volveria a cobrarse sin que nadie la hubiera
elegido otra vez.

Dos correcciones mias por el camino: puse `--effort` en el fixture de ayuda
equivocado y escribi la prueba al reves. Y el fixture de 2.1.250 se completo
releyendo el MISMO binario —la linea estaba recortada, no ausente—, que es
distinto de retocar la ayuda de otra version para que pase una prueba; queda
dicho ahi mismo.

### 2026-09-10 08:30 — Claude — F16-DESCRIBIDOR-003

Origen: dos peticiones de Daniel antes de ponerse a probar. Que los recuadros
del banco de pruebas de vision se puedan cerrar uno a uno —«se van acumulando y
las fotos se quedan visibles»— y que los modelos de Claude y de Codex se puedan
elegir de una lista.

**La X de cada prueba.** `dismissProbe(id)` en `useVault`, boton en la esquina
del recuadro. Lo que se acumulaba eran imagenes descifradas en pantalla: el tope
de cuatro acaba echandolas, pero «acaba» puede ser dentro de un rato. Es la
misma regla que la galeria plegada.

Iba con una trampa: la lista se dibujaba con la POSICION como clave. Eso
funciona mientras solo se apila por delante, y deja de funcionar en cuanto se
puede cerrar una del medio —React reutiliza el recuadro y enseña la imagen de
una prueba con el texto de otra, que en un banco cuya unica razon de ser es
comparar modelos es el peor fallo posible—. Cada prueba lleva ahora su `id`.

**Los modelos nativos, en lista.** Claude y Codex no salen en `/v1/models`
porque no son conexiones HTTP. En la conversacion habia una caja de texto con un
`datalist` detras —una lista que casi nadie ve: hay que ponerse a escribir para
que aparezca— y en el banco de vision **ni siquiera eso**: caja de texto a
secas para un nombre que hay que saberse de memoria.

Ahora las dos usan `NativeModelField`, un `select` con:

1. **por defecto**, que se lo deja al CLI. En Codex eso es el `model` de su
   `config.toml`, o sea lo que el usuario ya tenia puesto;
2. las **sugerencias comprobadas**;
3. **el valor en uso**, aunque no sea una sugerencia. Sin esto, un modelo
   escrito a mano desaparecia de la lista al volver a mirarla;
4. **«otro…»**, que devuelve la caja de texto.

El «otro…» no es adorno. Comprobado a mano, como manda `CLAUDE.md`:
`claude --help` dice «Provide an alias for the latest model (e.g. 'fable',
'opus', or 'sonnet')» —de ahi sale `fable`, que faltaba— y ese «e.g.» es la
razon de que la lista no pueda cerrarse. `codex exec --help` declara
`-m, --model <MODEL>` y **no enumera un solo valor**, asi que Codex sigue sin
sugerencias: inventarselas esta prohibido y seria justo el fallo que la regla
evita.

Tropiezo: el centinela del «otro…» se escribio como `\u0000otro` y el heredoc
colapso la barra, metiendo un **byte NUL literal** en el `.tsx` —git lo marco
como binario—. Es la regla 2 bis otra vez, cuarta esta sesion. Ahora es
`'::otro::'`, que ademas se puede leer.

### 2026-09-10 08:20 — Claude — F16-DESCRIBIDOR-002

Origen: Daniel corrige a mano un pie de foto y se encuentra «un solo recuadrito
que te lleva al principio sin poder hacer scroll ni nada», y pregunta por que no
hay un boton que se lo reformule con otra IA. A mitad de la sesion aparece el
tercer sintoma: una descripcion de Opus cortada a mitad de frase.

Hecho (`D-081`): tres cosas del mismo texto.

- **El recuadro.** `input` de una linea → `textarea` de diez filas,
  agrandable, con la cuenta de caracteres debajo. `.vault-caption-edit` y
  `.vault-caption` en `styles.css`.
- **El tope.** `MAX_CAPTION_CHARS` 1.900 → 3.000, y los dos esquemas de al lado
  —`vault-payloads.ts` y `ipc.ts`— 2.000 → 3.200. El `…` del final de la
  descripcion de Daniel era NUESTRO recorte, no el modelo quedandose sin salida:
  se corto con el escenario, la luz, el pelo y la piel ya descritos y la postura
  a medias. `DESCRIBE_MAX_OUTPUT_TOKENS` se queda en 2.000: 3.000 caracteres de
  español son ~860 tokens y sobra sitio; subirlo reabriria el 429 de Groq.
- **El boton «Mejorar el español».** Canal, esquemas, handler, `useVault` y
  boton, dentro del editor. `buildRewriteCaptionPrompt` y
  `parseRewriteResponse` en `vault-describe.ts`, puros y probados.

Lo que NO hace el boton, que es donde estaba el riesgo:

- no manda la imagen, solo el texto: cualquier detalle nuevo seria inventado por
  definicion, y el prompt se lo dice con esas palabras;
- no guarda: lo que devuelve cae en el borrador, al lado de la foto;
- no resuelve contradicciones, las quita enteras;
- no busca `saysNoImage`, que es lo unico que lo separa de
  `parseDescribeResponse`: aqui no se manda ninguna imagen, asi que esa frase
  solo podria ser el propio pie de foto hablando de una foto.

Lo escribe el modelo de la **conversacion**, no el de vision: aqui no hay nada
que mirar, y quien mira bien no es quien escribe bien —los modelos con vista
disponibles escriben «figura femenina de proporcionadas masculinas adultas»—.

Avisos de fallo propios (`rewriteFailure`, aparte de `failure`): los de la
descripcion dicen «se nego a describir la imagen» y «la vio, le falto sitio», y
reaprovecharlos habria contado una historia falsa. Los tres nuevos dicen ademas
lo que hace falta saber: **tu texto sigue intacto**.

Tropiezo, el mismo de siempre: el heredoc se comio una barra invertida al pasar
por una plantilla de JavaScript —`'una gata' + BARRA + 'n'` llego como salto de
linea de verdad— y dejo una cadena sin cerrar en las pruebas. Lo caza `vitest`
al instante. Regla 2 bis del `CLAUDE.md`, tercera vez.

De propina, un fallo que salio en el `check` y **no era de este cambio**: la
prueba «estira el plazo mientras la cola avanza», escrita esta misma manana,
dormia DE VERDAD 40 ms contra un plazo de 60. Con la suite entera en paralelo
una siesta se paso de 60 ms y la prueba fallo sola, sin nada roto. `pollImage`
acepta ahora `now` por parametro y el `sleep` de la prueba adelanta un reloj
falso en vez de dormir: las 53 pruebas de `horde.test.ts` pasan de ~1,5 s a
54 ms y ya no dependen de como ande la maquina. Una prueba que falla por la
carga es peor que no tenerla: enseña a ignorar los fallos.

Pendiente de Daniel: la descripcion que ya tiene guardada sigue cortada. Para
verla entera hay que volver a pulsar **Describir con IA** sobre esa imagen.

### 2026-09-08 15:20 — Claude — F17-COLA-HORDE-001

Origen: Daniel pide una foto, espera diez minutos en blanco y recibe «la imagen
no estuvo lista a tiempo». Investigado con un workflow de 16 agentes y
verificacion adversarial —12 hallazgos, **5 sobreviven**, 7 refutados, uno de
ellos mio— y despues implementado a peticion suya en esta misma sesion.

Hecho (`D-079`): la cola de AI Horde llega a la pantalla.

- `handlers.ts` compone `onProgress` en la llamada a `awaitImage`. No hace falta
  tocar `hordeOptions`: un spread no dispara el chequeo de propiedades en exceso.
- Canal nuevo `IPC_EVENT.hordeProgress`, copiando el patron de `vaultLocked`.
  Todas las demas piezas ya existian.
- `apps/desktop/src/shared/horde-progress.ts`, puro y probado: el esquema
  CERRADO de cinco contadores, `worthReporting` y `describeQueue`.
- La ventana recibe todas las vueltas; el log solo las que dicen algo nuevo.
  Son unas 80 en diez minutos —el retardo llega al tope de 8 s a partir de la
  cuarta—, no nueve o diez como creia yo.
- Un solo arreglo cubre los dos llamadores de `generatePrivateMedia`, porque el
  fallo vivia dentro de `generateHordeImage`.

Antes, en el mismo hilo de trabajo:

- **`D-078`**: la cancelacion devuelve lo que hubiera y se tiraba. Entre la
  ultima vuelta del sondeo y el vencimiento hay hasta 8 s en los que un worker
  puede terminar; esa imagen existia, estaba pagada, y se descartaba. Daniel vio
  una asi terminada en la web del horde. Se rescata comprobando la censura.
- **Mezcla de familias de modelos**: la receta tiene UN tamaño y UN clipSkip, y
  la pantalla animaba a marcar varios sin decir que tenian que ser de la misma
  familia. Daniel tenia dos SDXL y dos SD1, y por eso la imagen que salio no se
  parecia a su personaje.
- **El formulario del horde se abria fuera de pantalla**, encima de la lista
  desde cuyo boton se abre.

Lo que la verificacion REFUTO y conviene no volver a proponer: que el DELETE
tragado perdiera kudos (cuando vence nuestro plazo la peticion ya caduco en el
servidor); que Luxy pida a proposito los workers mas lentos; y no cancelar para
aprovechar los 30 minutos del enlace, que confunde el reloj de la URL de R2 con
el de la peticion en cola.

- Archivos: `channels.ts`, `ipc.ts`, `preload/index.ts`, `handlers.ts`,
  `useVault.ts`, `Vault.tsx`, `horde-progress.ts` (nuevo) y su test.
- Pruebas: `npm run check` **exit 0** — **2.577 pasadas**, 12 omitidas. Doce
  nuevas.
- Riesgo que queda: nada de esto acorta la cola. Con 25 kudos en una cuenta de
  cuatro dias se sigue esperando; la diferencia es que ahora se ve por que.
- Siguiente paso exacto: Daniel pide una foto y comprueba que sale el puesto en
  la cola y que cambia a «Dibujandola…» cuando un worker la coge.

### 2026-09-08 12:50 — Claude — UI-GALERIA-PLEGADA-001

Origen, dos avisos de Daniel: «sigo sin ver la galeria de imagenes» —estaba, al
final del hilo, y no la habia visto— y «la foto del perfil siempre sale
desplegada cuando hablo con Lia: no queremos eso».

Lo segundo era real y es consecuencia de un diseño anterior: el avatar del
personaje se copia a CADA conversacion suya para que pueda reenviarlo
(`handlers.ts`, la copia del avatar), asi que la galeria nunca esta vacia y su
foto de perfil quedaba a la vista en todos los hilos como si fuera contenido de
esa conversacion.

Preguntado a Daniel entre tres diseños. Eligio uno distinto de los tres, mas
estricto, y tenia razon:

- galeria **plegada siempre por defecto**, con el recuento en el resumen;
- al abrirla **no se ven las fotos**: una entrada por archivo, con su tipo, su
  nombre y su pie de foto;
- la imagen solo se descifra y se pinta **al pulsar**, en el visor;
- al cambiar de conversacion se cierra lo que hubiera abierto.

Ademas de lo que pedia, arregla un coste que estaba escondido: no hay
miniaturas guardadas y no puede haberlas (`D-069`), asi que cada baldosa
descifraba el archivo ENTERO para pintarlo a 128 px. Abrir una conversacion con
treinta archivos los descifraba todos segun entraban en pantalla. Ahora no se
lee un byte hasta que se pulsa.

Y una aclaracion suya que cambia el lado del MODELO, no el de la pantalla: «la
foto de perfil sigue existiendo, Lia debe de saber que existe y es su foto de
perfil, y deberia saber lo que describe la foto, aunque no se vea siempre».

Eran dos cosas y solo se daba una. La linea que ve el modelo dice ahora las dos:
`su foto de perfil — <lo que se ve>`, con `profilePhotoLine` en shared. Sin la
etiqueta se pierde que ese retrato es SUYO; sin la descripcion no puede decidir
si encaja con lo que le piden, que es lo que paso (`D-075`). Cuando aun no la ha
descrito nadie no se repite: queda solo la etiqueta.

- Archivos: `Vault.tsx` (`MediaGallery`, `GalleryTile` -> `GalleryEntry`),
  `styles.css`.
- `GalleryTile` desaparece con su `IntersectionObserver` y su estado de imagen
  descifrada; 85 lineas por 42. Las clases `__tile`, `__frame`, `__image`,
  `__placeholder` y `__badge` se van con el: cero referencias huerfanas,
  comprobado.
- El remontado al cambiar de conversacion se consigue con `key`, que ademas
  cierra el visor: antes el de una conversacion seguia encima al abrir otra.
- Pruebas: `npm run check` **exit 0** — 2.549 pasadas, 12 omitidas. Sin pruebas
  nuevas: es presentacion, y no hay logica que fijar.
- Siguiente paso exacto: Daniel comprueba que la galeria sale plegada y que al
  abrirla no se carga ninguna imagen.

### 2026-09-08 12:25 — Claude — BUG-FOTO-NO-LLEGA-001

Origen: Daniel pide una foto en una escena y Lia no manda ninguna; menciona la
del perfil y desvia. Investigado con un workflow de 20 agentes, cinco trazas y
verificacion adversarial: 15 hallazgos, **10 sobreviven**, 5 refutados.

**Dos diagnosticos mios equivocados antes del bueno**, los dos dichos con mas
seguridad de la que tenia: primero «no llega el modelo elegido» (era la
etiqueta, `D-073`), despues «esta bloqueada» (no lo estaba). Lo que cerro el
caso fue un pantallazo suyo, no el codigo: `clave guardada` en «Gratis: AI
Horde» + personaje en la boveda cierran las tres condiciones de
`imageBlockReason`. `canGenerateImage` era `true`.

Causa real, en dos mitades:

- **`D-075`**: `existingImages` se construia con `metadata.prompt` y NUNCA con
  `metadata.caption`. El esquema documenta `caption` como «lo unico que el
  modelo sabe de una imagen ya guardada» y nadie lo leia. **Todo el describidor
  de esta misma sesion era decorativo para su unico consumidor.** La unica linea
  que veia Lia era «- med-xxxx: su foto de perfil».
- **`D-077`**: el bloque prohibia alegar que no puedes adjuntar y prometer sin
  incluir, pero no DESVIAR EN PERSONAJE, que es lo que hizo. Y el permiso iba
  condicionado a «y haya una opcion que encaje», que le daba la salida.

Ademas, **`D-076`**: reenviar no necesita clave —la imagen esta en el disco
cifrado— y estaba atado al mismo permiso que generar. El mismo turno copia el
avatar a la conversacion para poder reenviarlo y catorce lineas despues tiraba
la lista que lo contenia.

Y el aviso que faltaba: `'sin-clave'` no pintaba NADA en Privado. El unico que
lo dice vive dentro del desplegable «Crear un personaje gratis», que quien ya
creo a su personaje no abre nunca. El hint del campo ademas afirmaba lo
contrario de lo que pasa («Con uno puesto, puedes pedir imagenes»).

- Archivos: `vault-image-request.ts` y su test, `vault-prompt.ts`,
  `handlers.ts`, `Vault.tsx`, `DECISIONS.md`.
- Pruebas: `npm run check` **exit 0** — **2.549 pasadas**, 12 omitidas. Catorce
  nuevas.
- Siguiente paso exacto: Daniel vuelve a pedirle una foto a Lia. Y describe su
  avatar con el banco de vision: ahora ese pie de foto SI llega al modelo, que
  era el punto de todo el trabajo de hoy.

**Pendiente, confirmado y NO arreglado:** `context.log` del proceso principal no
escribe en ningun sitio (`index.ts:176`, solo `console.log` si `isDev`, y el
binario de Windows no tiene consola). La linea `turno privado` con
`puedeGenerar`/`imagenesDisponibles` —la que habria resuelto esto en diez
segundos— se pierde. Es la razon directa de mis dos diagnosticos equivocados. No
se arregla ahora porque `AgentLogger` tiene el nombre del fichero y el prefijo
de rotacion cableados, y reutilizarlo mal borraria los logs rotados del agente.

### 2026-09-08 11:50 — Claude — BUG-MODELO-ETIQUETA-001 y BUG-AVIF-001

Origen: dos avisos de Daniel en el mismo mensaje. «En todas las ejecuciones he
puesto el modelo que me dices, si sigue respondiendo el otro es porque no
funciona bien», y «la foto en escritorio que es .avif no la coge».

Investigado con un workflow de 30 agentes: cinco trazas independientes por el
codigo real y verificacion adversarial de cada hallazgo. 24 hallazgos, **21
sobreviven a la refutacion**. Cinco trazas distintas convergieron en la misma
linea. Todas las afirmaciones que se usan aqui estan re-verificadas a mano.

**Lo primero: me equivoque, y lo dije como un hecho.** Afirme que el modelo
elegido no llegaba a la peticion. Falso: el cuerpo del POST siempre lo llevo.
Lo que mentia era `usage.model` en la rama no agentic —la unica que usa el
banco— y de ahi el `executedModel` de la pantalla. Detalle y las dos evidencias
independientes en `D-073`.

- `http-provider.ts:368`: `this.config.model` -> `this.modelFor(request)`. Las
  otras tres apariciones del campo en el fichero ya lo hacian bien.
- `job-runner.ts:799`: ahora AVISA cuando el proveedor informa de un modelo
  distinto del pedido en vez de tragarselo. Sin esa linea, este mismo bug
  vuelve a ser invisible.
- Prueba nueva que afirma las DOS mitades sobre la MISMA llamada —cuerpo e
  informe—. No existia ninguna: `usage.model` no aparecia en ningun test.

**Lo del avif eran tres sitios, no uno** (`D-074`): dos listas de extensiones a
mano en dos dialogos y un mapa de tipos desincronizado, los tres dentro de
`handlers.ts` y por tanto sin una sola prueba.

- Nuevo `apps/desktop/src/shared/media-types.ts`, puro y probado. Los dos
  dialogos derivan de las mismas constantes.
- La prueba de regresion fija la invariante rota: toda extension ofrecida tiene
  que tener un tipo de verdad detras.
- Guarda en el banco antes de gastar la llamada, copiando la de
  `vaultMediaDescribe`. Sin ella, un formato desconocido cruzaba el IPC como
  `application/octet-stream`, `host-entry.ts:189` lo descartaba EN SILENCIO y la
  ventana se quedaba «Mirando…» hasta el timeout para decir «el agente no
  respondio a tiempo».

- Archivos: `http-provider.ts`, `job-runner.ts`, `providers.test.ts`,
  `handlers.ts`, `media-types.ts` (nuevo) y su test, `DECISIONS.md`.
- Pruebas: `npm run check` **exit 0** — 142 archivos, **2.535 pasadas**, 12
  omitidas. Doce nuevas.
- Riesgo que queda: **no se sabe si Groq acepta `image/avif`**. No se puede
  determinar leyendo el repositorio y no se ha gastado ninguna llamada. Se
  responde probandolo en el banco.
- Siguiente paso exacto: Daniel prueba el .avif en el banco. Si Groq lo rechaza,
  el camino es convertir a png en el renderer (Chromium si decodifica avif, al
  reves que `nativeImage`, `D-069`), no volver a esconder el formato.

**Pendiente, confirmado y NO arreglado:** los cuatro modelos de voz de Groq
(whisper x2, orpheus x2) y los dos clasificadores `llama-prompt-guard` se
listan como candidatos en el selector de vision. Elegir uno gasta una llamada
que no puede funcionar. No se toca ahora porque el arreglo pasa por
`modelsForProvider`, que usan varias pantallas, y su alcance no esta auditado.

### 2026-09-08 11:05 — Claude — F16-DESCRIBIDOR-001

Hilo entero del describidor de imagenes de la boveda, seis commits antes de
este (`a0c390e`..`a79d528`) y este. Todo salio de probar de verdad con Daniel,
no de auditar codigo: cada arreglo lo abrio un fallo que vio en pantalla.

- **`a0c390e` — lo que el modelo piensa se separa del pie de foto.** Los modelos
  de razonamiento devuelven `<think>` delante de la respuesta y eso se guardaba
  como «lo que se ve en la imagen». Se aparta, y **no se tira**: Daniel pidio
  expresamente conservarlo. Decision suya que despues resulto decisiva.
- **`46da4fc` — Groq no salia en el selector de Privado.** `modelsForProvider`
  filtraba solo por familia, y `groq` no esta en `MODEL_FAMILIES` —lista cerrada
  a proposito—, asi que sus modelos caian en `qwen` y `other`. No era frescura
  del catalogo, como parecia: era el criterio. Segunda via de coincidencia, por
  conexion.
- **`e5d4893` — el describidor pedia memoria.** Un turno tecnico sin marca caia
  en la rama generica de conversacion, que pide un bloque `<LUXY_MEMORY>`: el
  modelo gastaba media respuesta rellenando una memoria que nadie iba a guardar.
  Marca propia `luxyTechnicalTurn`.
- **`788080a` — se adapta a la imagen y llama a las cosas por su nombre.** El
  prompt daba por hecho que habia una persona. Y eufemismos como «torso al
  descubierto» hacen un pie de foto inservible para reconocer un archivo.
- **`792f31c` — «no contesto nada» cuando se habia quedado pensando.** Motivo
  `solo-razono` aparte de `vacio`: son dos averias distintas y una manda a
  reintentar cuando lo que hace falta es cambiar de modelo.
- **`a79d528` — las costuras del troceado no son viñetas** (`D-071`).
- **Este commit — un recorte nuestro se marca** (`D-072`).

Sobre el ultimo: Daniel avisa de que «se recorta lo que piensa». Medido: el
razonamiento se cortaba a mitad de palabra por el tope de 4.000, y **un corte en
seco es indistinguible de un modelo que se quedo sin salida** —la averia que el
mismo habia visto dos mensajes antes—. Ahora `trimWithMark` corta por frontera
de palabra y dice quien corto, con la marca DENTRO del tope.

Los dos topes suben por medicion, no por si acaso: la primera descripcion buena
ocupo **1.354 caracteres, el 90% del tope de 1.500**; con una imagen mas cargada
se habria guardado una frase partida como si fuera el archivo.

- Archivos: `packages/shared/src/vault-describe.ts` y su test, `DECISIONS.md`.
- Pruebas: `npm run check` **exit 0** — 141 archivos, **2.523 pasadas**, 12
  omitidas. Ocho nuevas, cuatro de ellas de `trimWithMark`.
- Riesgo que queda: nada de esto arregla la causa de fondo del troceado, que
  seria redimensionar antes de enviar. Bloqueado por `D-069`.
- Siguiente paso exacto: Daniel vuelve a describir la misma foto y comprueba
  que el razonamiento llega entero; y **prueba una foto sin personas**, que es
  el caso que `788080a` arreglo y todavia no se ha probado ni una vez.

### 2026-09-04 21:35 — Claude — F15-BANCO-VISION-001

- Origen, tres cosas en un mensaje de Daniel: el boton de adjuntar no le dejaba
  pulsar; si elige un modelo con vista «tendria que pasarle un texto tambien,
  cosa que no queremos, la leeria tambien Lia»; y «necesitamos un sitio en
  Privado que permita hacer pruebas para pasarle fotos y que nos devuelva las
  descripciones».
- Las tres comprobadas en el codigo antes de contestar:
  1. **Adjuntar** estaba `disabled` sin conversacion abierta —los medios cuelgan
     de una conversacion— y el motivo vivia solo en el `title` del navegador,
     que tarda un segundo y casi nadie ve. El boton parecia roto.
  2. **La descripcion NO entra en la conversacion**: `vaultMediaDescribe` no
     llama a `appendTurn`, corre en modo `technical` y solo escribe el pie de
     foto. Esa parte del temor de Daniel no ocurria.
  3. **Pero tenia razon en lo importante**: `describeMedia` usaba el proveedor y
     el modelo DEL COMPOSITOR, o sea los mismos de la conversacion. Elegir un
     modelo con vista para describir cambiaba tambien quien encarna al personaje.
     Un selector para dos cosas distintas.
- Hecho: **banco de pruebas de vision**, con su propio proveedor y su propio
  modelo, aparte de los de la conversacion.
  - Canal nuevo `vaultVisionProbe`. El archivo lo elige el usuario en un dialogo
    del proceso principal y los bytes NO cruzan el IPC de ida: el renderer no
    puede nombrar una ruta, asi que no puede pedir que se lea cualquier cosa del
    disco y se mande a un proveedor. Con su prueba.
  - **No escribe nada**: ni boveda, ni conversacion, ni pie de foto. Y no
    necesita conversacion abierta, que era justo el bloqueo.
  - Vuelve una copia de la imagen para verla al lado del texto, y solo si cabe
    bajo `VAULT_PREVIEW_MAX_BYTES`.
  - Distingue negarse de no contestar, como el describidor: se arreglan distinto.
  - En el selector de modelo, los que la conexion declara con vista salen
    marcados `· ve imagenes`. En silencio significa «no lo declara».
- El aviso de adjuntar pasa del `title` a texto visible, y apunta al banco.
- Archivos: `channels.ts`, `ipc.ts` (+5 pruebas), `preload/index.ts`,
  `handlers.ts`, `useVault.ts`, `Vault.tsx`, `styles.css`.
- Resultado real: **`npm run check` exit 0 — 141 archivos, 2.467 pruebas
  superadas, 12 omitidas.**
- **Lo que queda y es lo siguiente:** que «Describir con IA» sobre un archivo YA
  guardado use tambien ese modelo aparte, en vez del de la conversacion. Hoy
  sigue usando el del compositor. El banco existe para decidir cual antes de
  cablearlo; hacerlo ahora seria cablear un modelo sin haber comprobado que ve.
- Sin verificar: no se ha visto en pantalla ni se ha llamado a ningun modelo con
  vista de verdad.

### 2026-09-04 17:55 — Claude — F14-CAPACIDADES-001 y BUG-CATALOGO-AVISO-001

- Origen: Daniel, con Mistral ya conectado: «no me sale nada en modelos de
  Mistral, y hay 500 (estoy exagerando), como se cual es el que toca». Y luego:
  «quiero saber con cual genero fotos, con cual puedo hacer que describa una
  imagen».
- Comprobado en su disco antes de responder nada: `http-mistral.json` existia,
  9,6 KB, con **46 modelos reales**. O sea que el arreglo del origen funcionaba;
  el problema era otro.

**BUG-CATALOGO-AVISO-001 — «Actualizar modelos» no se lo contaba a nadie.**

- Las horas lo dijeron sin ambiguedad: Luxy arranco a las **16:44:05** y el
  catalogo se escribio a las **16:44:16**, once segundos despues. Cada pantalla
  lee el catalogo al montarse, asi que el selector de Privado se habia quedado
  con el estado de antes de la descarga y solo se arreglaba reiniciando.
- Un contador con suscripcion (`catalogChanged` + `useSyncExternalStore`) y
  `useDetectedCatalog` depende de el. No hay estado que compartir, solo «vuelve
  a leer»: cualquier cosa mas grande seria inventarse un problema.

**F14-CAPACIDADES-001 — se tiraba justo el dato que responde la pregunta.**

- `/v1/models` devuelve, por modelo, lo que sabe hacer. `parseProviderModels`
  hacia `ids.push(model.data.id)` y descartaba el resto. Con 46 nombres delante,
  saber cual acepta imagenes quedaba en deducirlo del nombre, que es adivinar.
- Ahora se guardan **las banderas que vienen a `true`, con el nombre que les da
  la pasarela**, sin traducir. La traduccion a nuestro vocabulario va aparte
  (`mapDeclaredCapabilities`) y **solo traduce lo que reconoce**: una bandera
  desconocida se conserva como dato pero NO se convierte en una capacidad
  nuestra. Afirmar que un modelo sabe algo que nadie ha dicho es el error que
  esto viene a evitar, y tiene su prueba.
- Lo declarado se **suma** a la ficha escrita a mano en vez de sustituirla: la
  pasarela sabe lo que sirve hoy, la ficha lleva lo que hemos comprobado
  nosotros. Con prueba de que `DeepSeek-V4-Pro` no pierde sus alias de Telegram
  al leerle una capacidad nueva.
- En pantalla: etiquetas por modelo en «Catalogo real», con «ve imagenes»
  resaltada, y en el desplegable de Privado el modelo lleva `· ve imagenes`. En
  silencio significa «la conexion no lo declara», no «no puede».
- `buildCatalogForConnection` acepta ahora el registro entero o el nombre suelto:
  romper la firma obligaria a tocar cada sitio sin ganar nada.
- **Lo que se respondio de paso, mirando sus 46 modelos:** Mistral **no genera
  imagenes** —no hay ni un modelo de imagen en la lista—, `voxtral` es audio y
  `mistral-ocr` saca texto de un escaneo por otro endpoint. Las fotos siguen
  siendo de Xavira o AI Horde.
- Archivos: `models/catalog-fetch.ts`, `models/catalog.ts`,
  `models/capabilities.test.ts` (nuevo, 9), `renderer/useCatalog.ts`,
  `renderer/pages/Config.tsx`, `renderer/pages/Vault.tsx`, `styles.css`.
- Resultado real: **`npm run check` exit 0 — 141 archivos, 2.462 pruebas
  superadas, 12 omitidas.**
- Sin verificar: **no se ha visto en pantalla.** Que Mistral declare `vision` en
  sus modelos es lo esperable segun su documentacion, pero el catalogo que hay
  hoy en disco se leyo ANTES de este cambio y no lleva capacidades: hay que
  volver a pulsar «Actualizar modelos» para que aparezcan. Si Mistral no las
  publicase, no saldria ninguna etiqueta y habria que preguntarselo de otra
  forma.

### 2026-09-04 16:35 — Claude — BUG-CATALOGO-ORIGEN-001

- Origen: Daniel añade la clave de Mistral por Conexiones → Proveedores HTTP, va
  a Modelos, pulsa «Actualizar modelos» y le salen 19 modelos que **no son de
  Mistral**: los de su pasarela agregadora.
- Diagnostico, leyendo el codigo y no suponiendo: Luxy guarda las conexiones en
  **dos listas distintas** —`connections` y `providers.http`— y toda la
  maquinaria del catalogo miraba solo la primera, y ademas solo su PRIMER
  elemento, escrito a mano en tres sitios:
  - `useCatalog.ts:16` — el catalogo que alimenta los selectores de Privado,
    Conversaciones y Laboratorio;
  - `Config.tsx:98` — el panel «Catalogo real de la conexion»;
  - `Config.tsx:69` — el registro de la lista grande de Modelos.
  Con eso, un proveedor HTTP no tenia forma de que le preguntaran que sirve, y
  una segunda conexion tampoco.
- Y un segundo fallo debajo, que habria dejado el arreglo a medias:
  **`buildCatalogForConnection` adivina la familia por el NOMBRE del modelo**, y
  los de Mistral con vista se llaman `pixtral`. Caian en `other`. Como el
  identificador de proveedor ES la familia, el selector de modelo de Privado
  habria seguido vacio con Mistral elegido aunque el catalogo ya se leyera.
- Hecho:
  - `CatalogSource` (`'connection' | 'http'`) en el contrato, con defecto
    `connection`: un catalogo guardado antes de esto se sigue leyendo.
  - `catalogRefresh` y `catalogRead` buscan en la lista que toca y usan el
    nombre de secreto que toca —`apiKeyEnv` propio del proveedor HTTP, no
    `connection:<id>`—.
  - El almacen separa los dos origenes por nombre de archivo. Los de
    `connections` **conservan el nombre de siempre**: cambiarlo dejaria
    huerfanos los catalogos ya leidos.
  - `catalogOriginsOf`, puro y probado, junta las dos listas. `useDetectedCatalog`
    lee TODOS los origenes y los concatena, deduplicando por id: quien lo consume
    filtra por familia, asi que tenerlos juntos es lo correcto.
  - Selector «A quien se le pregunta» en el panel, visible solo con mas de uno.
  - `familyOverride` en `buildCatalogForConnection`: un proveedor HTTP impone su
    identificador como familia en vez de adivinarla. Una conexion agregadora
    sigue adivinando, porque sirve muchas familias.
  - Familia `mistral` en `MODEL_FAMILIES`, con sus nombres reales —`pixtral`,
    `ministral`, `magistral`, `codestral`, `devstral`—, compartidos entre los dos
    adivinadores para que agrupar en pantalla y elegir familia no discrepen.
- **Riesgo que me cree y cerre antes de seguir:** `family` es un enum CERRADO.
  Meter ahi el identificador de un proveedor cualquiera haria saltar el esquema
  y tumbaria el catalogo entero por una errata en la configuracion. El override
  solo se aplica si es una familia real; si no, se sigue adivinando. Se prefiere
  agrupar peor a no tener catalogo. Con su prueba.
- La categoria se deduce del nombre aunque la familia venga impuesta: un
  proveedor puede servir texto, audio e imagen a la vez.
- Archivos: `models/types.ts`, `models/catalog.ts` (+ prueba nueva),
  `models/catalog-fetch.ts` (+2 pruebas), `shared/ipc.ts`, `preload/index.ts`,
  `main/catalog-store.ts` (+ prueba nueva), `main/ipc/handlers.ts`,
  `renderer/useCatalog.ts` (+ prueba nueva), `renderer/pages/Config.tsx`.
- Resultado real: **`npm run check` exit 0 — 140 archivos, 2.453 pruebas
  superadas, 12 omitidas.**
- Sin verificar: **no se ha visto en pantalla ni se ha llamado a Mistral.** Que
  `https://api.mistral.ai/v1/models` conteste con la forma que Luxy espera es lo
  unico que falta por comprobar, y es `LA-040`.

### 2026-09-04 15:25 — Claude — F13-GALERIA-001 y F13-HILOS-001

- Origen: Daniel, en el mismo mensaje que el catalogador: «una galeria mas
  chula, conversaciones ordenadas por tiempo/personaje para separar las que no
  son de Lia». Las dos quedaron sin empezar en la tanda anterior y se dijo asi.

**F13-HILOS-001 — la lista de conversaciones, separada por personaje.**

- Plana y ordenada solo por fecha, los hilos de Lia salian mezclados con los que
  no son suyos: habia que ABRIRLOS para saber de quien eran, que en un contenido
  privado es justo lo que no se quiere hacer.
- Lo que costo trabajo no fue agrupar sino SABER de quien es cada hilo. El
  personaje solo se vuelve a sellar cuando CAMBIA —para no engordar el archivo
  repitiendolo en cada turno—, asi que mirar el ultimo turno devolvia `null` en
  casi todos. `characterOf` recorre hacia atras y se queda con el primero que lo
  lleve, reutilizando el ultimo registro que la lista ya habia abierto.
- Cadena vacia sigue significando «ya no es de nadie», distinto de «sin sellar».
- El NOMBRE se resuelve en el proceso principal, no en el renderer: alli solo
  llegaria un uuid y agrupar por «83cc7f03…» no separa nada. Un personaje
  olvidado conserva sus hilos agrupados bajo «Personaje olvidado» en vez de
  desaparecer.
- Los hilos sin personaje van al final aunque sean los mas recientes: son el
  cajon de sastre y arriba estorban a lo que si tiene dueño. Con un solo grupo
  no se pinta cabecera: no separa nada y solo añade ruido.
- `describeWhen` recibe el `now` en vez de leer el reloj —asi es pura y se
  prueba— y cuenta los dias en hora LOCAL: comparar instantes UTC diria «ayer» a
  algo de esta misma tarde para cualquiera que no viva en Greenwich.

**F13-GALERIA-001 — los archivos en rejilla, con visor.**

- Era una lista de botones «Ver» y no se veia NADA sin abrirlos de uno en uno.
- **Comprobado antes de diseñar: `nativeImage` de Electron no decodifica webp ni
  gif** —solo png y jpeg—, y webp es el formato de casi todo lo que entra aqui
  (avatares, lo que devuelve el horde, las imagenes de referencia). Con eso se
  cae la idea de guardar miniaturas hechas en el proceso principal, que era el
  plan obvio. Se probo con un webp y un gif de 1x1 reales, no de memoria.
- Asi que cada baldosa descifra SU imagen cuando entra en pantalla, con un
  `IntersectionObserver`, y ni una antes: abrir una conversacion con treinta
  archivos no puede descifrarlos todos de golpe. La copia descifrada vive en el
  estado del componente, que se desmonta al cerrar la boveda.
- El visor va SOBRE la pantalla porque corregir un pie de foto es leerlo contra
  la imagen, y en linea el cuadro de texto y la imagen no cabian a la vez. Cierra
  con Escape y pulsando fuera; pulsando DENTRO no, o escribir el pie de foto lo
  cerraba con cada clic.
- Sin pie de foto se marca en la propia baldosa: es lo unico que el modelo sabe
  del archivo y sin el acaba pagando otra generacion.

**Defecto de fondo encontrado de paso: media pantalla no tenia bordes.**

- `--line` y `--accent` se usaban en trece sitios y **no existian en la paleta**.
  Una `var()` sin definir invalida la declaracion entera, asi que
  `border: 1px solid var(--line)` no pintaba ningun borde: la lista de
  conversaciones, los recuadros de medios y varios paneles mas estaban sin marco
  y nadie lo habia notado. Se declaran como alias de `--rule` y `--signal` en
  `:root`, que es un cambio de una linea cada uno, en vez de reescribir trece
  reglas a mano.

- Archivos: `conversation-store.ts` y su prueba, `ipc.ts`, `handlers.ts`,
  `useVault.ts`, `Vault.tsx`, `styles.css`, y `vault-conversation-groups.ts` +
  su prueba (nuevos).
- Resultado real: **`npm run check` exit 0 — 137 archivos, 2.436 pruebas
  superadas, 12 omitidas.**
- Sin verificar: **nada de esto se ha visto en pantalla.** La rejilla, el visor y
  las cabeceras estan probadas como logica y compiladas, no miradas.

### 2026-09-04 15:10 — Claude — F12-DESCRIBIR-001 y BUG-CATALOGO-TROZOS-001

- Origen: Daniel pregunta por que no usar imagen a texto para no tener que
  describir el personaje a mano. Investigado antes de prometer nada, y la
  respuesta corrigio la idea: **AI Horde SI tiene interrogacion gratuita, pero
  no sirve para esto.** Su `caption` es BLIP original —una frase generica de
  escena, nunca rasgos de identidad—, ademas NO es reproducible (muestreo con
  `sample=True`) y su `min_length` obliga a rellenar, que es invitar a inventar.
  Su `interrogation` no es el clip-interrogator conocido sino un ranking contra
  siete listas de ESTILO. Y no hay ningun etiquetador booru en la red.
  Comprobado como ausencia, no como «no lo encontre».
- Por eso NO se implemento el describidor del horde. Habria dado algo que
  PARECE una descripcion y no lo es, y ese texto entra en el prompt como dato y
  de ahi a la memoria como hecho: es exactamente `D-061`.
- Lo que si se hizo, en dos mitades:

  **1. El pie de foto se puede ver y corregir.** Era el agujero real: es lo
  UNICO que el modelo sabe de una imagen guardada —con eso decide cual reenviar
  gratis en vez de pagar otra— y hasta hoy no se podia ni ver. En el avatar
  copiado a cada conversacion decia siempre «su foto de perfil». Ahora
  `vaultMediaPayloadSchema` separa `prompt` —lo que se PIDIO, que es historia y
  no se corrige— de `caption` —lo que se VE—, y `PrivateMediaStore.setCaption`
  resella solo la metadata sin tocar los bytes.

  **2. Camino de vision hasta el proveedor.** `ProviderRunRequest.images`,
  `ChatMessage.content` como array de partes y `imageUrlFormat` por conexion,
  porque **Mistral documenta `image_url` como CADENA y el estandar lo quiere
  como objeto**. Sin imagenes el cuerpo sale EXACTAMENTE igual que antes: un
  proveedor que no entienda el array no puede romperse por un cambio que no le
  afecta. Con eso, `vaultMediaDescribe` pide la descripcion a un modelo con
  vista, en modo tecnico, y **una negativa NO se guarda como pie de foto**:
  guardarla haria que el modelo creyera que la imagen ES esa frase.
- De los proveedores de Daniel, el unico viable para esto es **Mistral**: es el
  unico cuya politica no prohibe contenido adulto consentido y su nivel gratuito
  incluye vision. DeepSeek lo prohibe y su vision es de pago; los de Groq son
  preview con presupuesto para ~3 imagenes por minuto; el de Cohere no es
  alcanzable por la capa de compatibilidad; OpenRouter no tiene hoy vision sin
  censura.

- **BUG-CATALOGO-TROZOS-001.** Daniel: «corta mucho, en vez de agrupar cosas mas
  generales». Evidencia suya: 22 turnos partidos en 4+4+4+4+4+2. Tres causas,
  las tres confirmadas leyendo el codigo:
  1. cada turno se recortaba a **600 caracteres y por el principio**, con turnos
     de 1.200-2.000: el modelo veia el arranque de todos y nunca el final, que
     es donde se ve que algo se cierra. Sin señal, reparte;
  2. los criterios eran todos CAMBIOS —sitio, momento, asunto, alguien que se
     va—, y en una escena continua no ocurre ninguno: se queda sin corte valido
     y corta igual porque se le pidio una lista;
  3. habia una prohibicion —«no partas por longitud»— sin regla positiva que
     dijera cuanto PUEDE durar una escena.
  Arreglado: recorte a 1.400 con presupuesto global repartido y **conservando
  los dos extremos** del turno con una marca de corte, regla positiva en el
  prompt —pocas escenas largas, y si no ha cambiado nada sigue siendo la misma
  aunque lleve veinte turnos— y `detectEvenSplit`, que marca un catalogo
  troceado sin rechazarlo, para poder avisar y ofrecer repetirlo con otro modelo.
- Archivos: `types.ts`, `schemas.ts`, `host-protocol.ts`, `vault-payloads.ts`,
  `vault-describe.ts` (nuevo), `vault-catalog.ts`, `http-provider.ts`,
  `local-turn.ts`, `host-entry.ts`, `job-runner.ts`, `agent-controller.ts`,
  `media-store.ts`, `handlers.ts`, `ipc.ts`, `channels.ts`, `preload/index.ts`,
  `useVault.ts`, `Vault.tsx`, `styles.css` y sus pruebas.
- **Defecto anterior corregido de paso:** `host-entry.ts` construia el
  `LocalTurnInput` campo a campo y NO reenviaba `kind`, asi que el catalogador
  —que pide modo tecnico— llegaba al proveedor con el envoltorio de personaje de
  `D-055`. Con prueba de regresion.
- Resultado real: **`npm run check` exit 0 — 136 archivos, 2.420 pruebas
  superadas, 12 omitidas.**
- Sin verificar: nada contra una API real. Que Mistral acepte la imagen, y que
  el catalogador devuelva 2-3 escenas en vez de 6 con la conversacion de 22
  turnos, son hipotesis. Lo probado es que Luxy manda lo que dice mandar y que
  el prompt dice lo que debe decir.


### 2026-09-04 13:30 — Claude — F11-HORDE-003

- Origen, con sus palabras: «quiero que Lia pueda enviarme imagenes desde Horde,
  sin tener que volver a crear el personaje. NUNCA quiero que Lia se pierda
  entre modelos: el personaje persiste, con sus memorias, todo».
- **El diseño de `D-064` no lo permitia, y estaba mal.** Ataba el personaje a su
  proveedor: usar a Lia en el otro obligaba a crear una nueva, con identificador
  nuevo, y ahi se quedaban sus conversaciones, sus recuerdos y sus imagenes. El
  error de fondo era haber usado el identificador de un proveedor como clave
  propia: coincidian, asi que parecian lo mismo. Ver `D-068`.
- Forma nueva: `characterId` es la identidad DURABLE y no cambia nunca;
  `imageProvider` dice quien le hace las fotos AHORA; `xavira` y `horde` guardan
  cada identidad por separado. Un personaje puede existir en los dos sitios, en
  uno, o cambiar de sitio, sin que su historia se entere.
- Comprobado ANTES de tocar nada a que se agarran los recuerdos:
  `latestCharacterId` en las conversaciones y `conversationsOf` en
  `private-memory.ts` usan el `characterId` de la boveda. Mientras ese no se
  mueva, no se pierde nada. Es el invariante que sostiene todo lo demas.
- **La migracion es lo delicado y esta probada aparte.** Lo escrito antes lleva
  `provider`, `modelId` y `recipe`, y se traduce AL LEER, sin reescribir el
  archivo. En un personaje de Xavira anterior la clave de la boveda ERA la de su
  API: se copia dentro de `xavira` y desde ahi el codigo usa esa y nunca la
  local. Hay una prueba con el identificador REAL del personaje de Daniel,
  porque equivocarse ahi no da un error: da un personaje que ya no recuerda nada.
- Interfaz: la lista de personajes deja de decir de quien es cada uno y pasa a
  decir que sabe hacer —sus identidades, con la activa marcada—, con un
  selector para cambiar y un boton «Darle aspecto en AI Horde» cuando le falta.
  El formulario del horde acepta ahora un personaje que YA existe y conserva su
  identificador, su nombre y su descripcion.
- Quitado el guardian que decia «ese personaje es del proveedor de pago, crea
  uno nuevo»: era exactamente lo contrario de lo que hay que hacer.
- Lo que NO resuelve, y la pantalla lo dice antes de cambiar: **la cara no se
  traslada**. Cada proveedor construye la identidad a su manera y no hay forma
  de convertir una en otra. Lia sigue siendo Lia con todo lo suyo, pero sus
  fotos de un sitio y de otro no seran la misma cara.
- Archivos: `character-store.ts` (+4 pruebas de migracion), `ipc.ts` (+3
  pruebas), `channels.ts`, `preload/index.ts`, `handlers.ts`, `useVault.ts`,
  `Vault.tsx`, `styles.css`.
- Resultado real: **`npm run check` exit 0 — 134 archivos, 2.366 pruebas
  superadas, 12 omitidas.**
- Sin ver en pantalla, y con un hueco conocido: **no hay forma de darle
  identidad en Xavira a un personaje que no la tiene.** Crear alli cuesta
  creditos y da otra cara, asi que no se ofrece como si fuera gratis; hoy el
  camino es crear uno nuevo en Xavira a proposito. Si hace falta, es una accion
  aparte y con su aviso.


### 2026-09-04 12:20 — Claude — BUG-VAULT-SALIDA-001

- Origen: Daniel dice que «en algun momento has quitado el boton de Cerrar
  sesion y salir de la boveda privada».
- **No lo quitamos.** `git diff 4d39abb..HEAD -- Vault.tsx` no toca ni una linea
  de `logoutAccount`, `vault.lock`, `signedIn` ni `linked`: los dos botones
  estan donde estaban. Pero la queja es correcta igualmente, y son dos cosas
  distintas.
- **1) Con la sesion caducada no habia forma de cerrar sesion.** `AccountSection`
  tiene dos ramas: con sesion viva enseña «Cerrar sesion», y sin ella enseña
  «Vuelve a entrar en tu cuenta» con un unico boton, **Entrar**. Es decir, quien
  no quisiera volver a entrar se quedaba sin manera de soltar la cuenta de este
  equipo: la unica salida de esa pantalla era la que no queria tomar. Añadido
  «Cerrar sesion» tambien ahi. `AccountManager.logout()` ya lo permitia sin
  sesion viva —solo avisa al servidor si la hay— asi que no hizo falta tocar el
  proceso principal.
- **2) «Cerrar ahora» no decia QUE se cierra.** Es el boton que cierra la boveda,
  vive en la cabecera del panel «Boveda abierta» junto a «Sincronizar», y quien
  busca la salida no lo reconoce como tal. Ahora dice **«Cerrar la boveda»**.
- Hallazgo del mismo rato, y explica otra confusion: **cerrar la ventana de Luxy
  no cierra Luxy**. `windows.ts:119-124` lo intercepta y solo oculta la ventana;
  la aplicacion sigue viva en la bandeja del sistema. La salida real es «Salir»
  en su icono, que es la que hace el apagado ordenado (`index.ts:434-448`). No
  es un fallo, es el diseño, pero desde fuera se ve como un proceso que no se
  muere.
- Archivos: `apps/desktop/src/renderer/pages/Vault.tsx`.
- Resultado real: **`npm run check` exit 0 — 134 archivos, 2.360 pruebas
  superadas, 12 omitidas.**


### 2026-09-04 12:40 — Claude — UI-GLOSARIO-001

- Origen: Daniel dice que hay muchos terminos que no entiende y pide que, al
  pasar el raton por encima, se le explique como a alguien que no tiene ni idea
  y que se le diga **que tiene que rellenar en cada cuadro**. Es una averia real
  de la aplicacion, no una comodidad: hoy la pantalla Privado pide «clipSkip» y
  «denoising» sin decir en ningun sitio que son, y equivocarse cuesta kudos o
  una tarde.
- Un glosario, no textos sueltos: `apps/desktop/src/renderer/ui/glossary.ts`.
  Cada entrada tiene `termino`, `queEs` —el concepto, para quien no ha oido la
  palabra nunca—, y opcionalmente `queRelleno` —que se escribe en ESE cuadro,
  que es lo que de verdad se pregunta uno delante de el—, `ejemplo` y `ojo`.
  **Un termino se explica en un solo sitio**: dos pantallas que lo usen comparten
  la entrada, porque dos explicaciones del mismo campo acaban contradiciendose.
- `Explica` en `primitives.tsx`: un «?» que abre la explicacion al pasar el
  raton **y al enfocarlo con el teclado**. Es un `button` de verdad y no el
  `title` del navegador, que tarda un segundo, no se puede leer con el teclado y
  se corta si el texto es largo, que es justo el caso. `Field` acepta ahora
  `explica` y lo pinta junto a la etiqueta, asi que cablear un campo es una
  palabra.
- Defecto encontrado al cablear y arreglado en el componente, no en cada sitio:
  un «?» dentro de un `<summary>` plegaba el desplegable al pulsarlo. El boton
  cancela su propio clic; el foco si llega, que es lo que abre la caja.
- **30 conceptos cableados**: 23 en Privado y 7 en Conexiones. Donde un `hint`
  repetia el glosario palabra por palabra se ha acortado el hint, no duplicado:
  el hint se lee siempre y el «?» es para quien necesita mas.
- **Xavira se llama Xavira.** Lo pidio Daniel: la interfaz decia «proveedor de
  pago» en catorce sitios y no se sabia de que servicio hablaba. Cambiado el
  texto visible —incluida la etiqueta de la lista de personajes, que ahora dice
  `Xavira · anime`— sin tocar ningun identificador del codigo.
- Pruebas nuevas (`glossary.test.ts`, 4): que ninguna entrada repite el nombre
  del campo en vez de explicarlo, que un ejemplo nunca viaja sin decir que
  escribir, que el aviso de `ojo` no esta en todas —si todo lleva aviso, el
  aviso deja de leerse— y, la que de verdad importa, **que ninguna entrada se
  queda sin usar**: una explicacion que ya no cuelga de ningun cuadro no la lee
  nadie y envejece sin que falle nada. Esa prueba cazo dos huerfanas al
  escribirla (`boveda` y `claveRecuperacion`), y se cablearon.
- Archivos: `glossary.ts` y `glossary.test.ts` (nuevos), `primitives.tsx`,
  `styles.css`, `Vault.tsx`, `Config.tsx`.
- Resultado real: **`npm run check` exit 0 — 134 archivos, 2.360 pruebas
  superadas, 12 omitidas.**
- **No visto en pantalla.** La maquetacion de la caja esta razonada, no
  comprobada: hay una clase `explica--fin` para los «?» pegados al borde
  derecho, pero si alguno se sale en un sitio que no previmos se vera al abrir
  Studio, no antes.
- Terminos que la interfaz usa y el glosario todavia NO explica, detectados al
  cablear Conexiones: worktree, lista blanca de ejecutables, alias de proyecto,
  push y commit, endpoint, y la distincion entre modelo «declarado» y «servido»
  de la pantalla de Modelos. Ninguno se invento en pantalla.


### 2026-09-04 12:05 — Claude — F11-HORDE-002

- Origen: Daniel pregunta si se puede subir una imagen de referencia al horde
  para que el personaje sea coherente. La respuesta corta era «no», pero merecia
  comprobarse antes de decirla.
- Investigacion (cuatro agentes, contra el swagger vivo 2.6, la lista viva de
  modelos y los 18 workers conectados): **AI Horde no tiene NINGUN mecanismo de
  identidad por imagen.** Ni IP-Adapter, ni FaceID, ni InstantID, ni PhotoMaker,
  ni face-swap: ninguna de esas cadenas aparece en su swagger. Ni un solo modelo
  de edicion por instruccion servido por nadie —recorridos los 178 nombres, cero
  con `kontext`, `edit` o `instruct`—. `Qwen-Image_fp8` es el modelo base, no
  Qwen-Image-Edit.
- Dos hallazgos que corrigen lo que parecia obvio:
  1. **`source_image` va en la RAIZ del cuerpo y `denoising_strength` dentro de
     `params`.** Confundirlo hace que el servidor ignore la imagen en silencio y
     devuelva una generacion de cero, sin ningun error.
  2. **ControlNet no sirve en los modelos anime.** El fichero de baselines dice
     `controlnet: true` para SDXL, pero el gate real del worker
     (`BRIDGE_BASELINE_FEATURES[...][CONTROL_TYPE]`) solo incluye SD1 y SD2: un
     Pony o un Illustrious con `control_type` vuelve con `ControlNetMismatch`.
     Por eso NO se ha implementado.
- **Lo unico que fija de verdad una identidad ahi son los pesos:** un LoRA de
  personaje publicado en CivitAI. Ya estaba soportado en el esquema y en el
  adaptador desde `F11-HORDE-001`, y **no habia ningun campo en la pantalla para
  escribirlo**. Ese era el hueco real.
- Hecho:
  - **Editor de LoRAs** en el formulario del personaje: hasta 5, con `name`,
    `isVersion`, pesos `model` y `clip`, y `injectTrigger`. Dice lo que cuesta:
    +3 kudos cada uno y **solo 9 de los 18 workers** los aceptan, asi que pedir
    uno reduce a la mitad quien puede atenderte.
  - **img2img**: `sourceImage`, `sourceProcessing` y `denoisingStrength` en el
    contrato compartido; `source_image` y `source_processing` en la raiz del
    cuerpo y `denoising_strength` en `params`, con validacion ANTES de la red
    —prefijo `data:`, 5 MB decodificados, rango 0,01..1—.
  - `fromMediaId` de punta a punta: la pantalla elige una imagen de la
    conversacion, `handlers.ts` la descifra en memoria y la manda en base64 puro
    en el CUERPO. Nunca una URL publica, por el mismo motivo que `D-042`.
  - **Solo webp** como imagen de partida: es lo que documenta la API y lo que el
    propio horde devuelve. Un PNG adjunto se rechaza diciendolo, en vez de
    mandarlo y esperar a ver.
  - La interfaz dice **lo que esto no hace**: varia una imagen que ya salio
    bien, no lleva la cara a una escena nueva.
- Archivos: `vault-image-provider.ts` (+ pruebas), `horde.ts` (+ pruebas),
  `ipc.ts`, `handlers.ts`, `useVault.ts`, `Vault.tsx`, `styles.css`,
  `docs/IMAGENES-GRATIS.md`.
- Resultado real: **`npm run check` exit 0 — 133 archivos, 2.356 pruebas
  superadas, 12 omitidas.**
- **Convivencia con otra sesion en el mismo worktree.** Daniel avisa de que otra
  IA trabaja aqui a la vez, contra lo que dice `AI-WORK-PROTOCOL.md`. Comprobado:
  su commit `30fa1cb` toca cuatro archivos y ninguno de los mios; en
  `redact.test.ts` coincidimos pero en zonas distintas (su prueba de contadores
  hacia la 136, la nuestra de la clave anonima hacia la 78). Su renombrado de
  `inputTokens`/`outputTokens` a `tokensIn`/`tokensOut` es **solo en la linea de
  registro**, no en `LocalTurnResult`, asi que `handlers.ts` no se ve afectado.
- Sigue sin verificar: nada contra AI Horde real ni visto en pantalla
  (`LA-038`). En concreto, que un LoRA llegue bien al worker y que
  `source_image` en la raiz produzca de verdad una variacion.


### 2026-09-04 10:30 — Claude — F11-HORDE-001 (revision adversarial)


- Origen: revision del cambio por cuatro dimensiones —correccion, seguridad,
  contrato y interfaz— con cada hallazgo pasado por un verificador que intentaba
  REFUTARLO. **26 candidatos, 12 confirmados.** Los otros 14 se cayeron al leer
  el codigo, que es exactamente para lo que existe ese paso.
- Arreglados los ocho que eran defectos distintos (varios hallazgos apuntaban al
  mismo):

  1. **Un worker que censura por su cuenta pasaba por bueno.** Solo se bloqueaba
     `gen_metadata` con `csam`; el filtro propio de un worker no deja metadato,
     solo marca `censored` y devuelve una imagen negra. Se cifraba y se guardaba
     como la foto del personaje, con los kudos gastados y sin explicacion. Ahora
     `assertNotCensored` mira tambien esa bandera, con un mensaje distinto:
     el de la red no se reintenta y el de un worker si.
  2. **Abandonar la espera dejaba la peticion viva.** `awaitImage` salia por
     excepcion en `faulted`, en `is_possible: false`, al agotar el tiempo y al
     cancelar, y no hacia el `DELETE`. La peticion seguia diez minutos ocupando
     un hueco de concurrencia que el usuario creia libre, y `cancelImage` era
     codigo muerto. Ahora se cancela en todas esas salidas, **con una señal
     propia** —la del usuario ya esta abortada y con ella el DELETE no llegaria
     a salir— y **no** cuando la peticion ya habia terminado, para no gastar
     cuota del limite de diez por minuto.
  3. **`configSave` no aplicaba `RESERVED_SECRET_NAMES`.** Era el hallazgo
     grave, y es ANTERIOR a este cambio: `secretSet` y `secretDelete` si
     comprobaban la reserva, pero por `configSave` bastaba declarar un proveedor
     HTTP con `apiKeyEnv: 'VAULT_HORDE_API_KEY'` para pisar la clave de la
     boveda y, peor, para que `reconfigureAgent` se la entregara al agente, que
     la mandaria como `Authorization` al endpoint de ese mismo proveedor. Afecta
     igual a `VAULT_MEDIA_API_KEY`, `VAULT_ACCOUNT_SESSION` y
     `VAULT_DEVICE_KEY`. Ahora se rechaza la configuracion entera antes de
     escribir nada.
  4. **La clave anonima corrompia `redact()`.** `0000000000` tiene diez
     caracteres, asi que entraba en el registro de secretos y a partir de ahi
     `redact()` tapaba ese numero en cualquier texto del proceso, empezando por
     la pista que explica como usarla. `SecretRegistry.add` rechaza ahora un
     valor sin ninguna variacion: no puede ser un secreto.
  5. **Editar un personaje secuestraba la conversacion.** `onSaved` adoptaba
     siempre el personaje guardado, asi que corregirle el pelo a otro cambiaba
     quien responde. Crear si lo adopta; editar, no.
  6. **Los kudos se anunciaban como «creditos».** En una pantalla donde el otro
     proveedor cobra dinero de verdad, «12 creditos» tras una generacion gratuita
     se lee como que la opcion gratis esta cobrando. La unidad viaja ahora con
     el numero (`costUnit`) hasta la pantalla.
  7. **«Ver mis kudos» fallaba en silencio.** No pasaba por `run()`: con una
     clave mala no salia ni error ni aviso y ademas borraba lo que hubiera.
  8. **Al sustituir la clave se seguian viendo los kudos de la anterior.**

- Ademas, `dry_run` ya no exige identificador: el horde no encola nada con el,
  asi que no tiene id que devolver, y su prueba fabricaba uno. Sin dry run el id
  sigue siendo obligatorio, con su propio error.
- Archivos: `horde.ts`, `horde.test.ts`, `redact.ts`, `redact.test.ts`,
  `handlers.ts`, `config-store.test.ts`, `ipc.ts`, `useVault.ts`, `Vault.tsx`.
- Resultado real: **`npm run check` exit 0 — 132 archivos, 2.340 pruebas
  superadas, 12 omitidas.**
- Lo que sigue sin verificar: lo mismo de antes. Nada se ha ejecutado contra la
  red real de AI Horde ni se ha visto en pantalla (`LA-038`).


### 2026-09-04 09:55 — Claude — F11-HORDE-001

- Estado anterior: la boveda privada solo sabia generar imagenes con un
  proveedor de PAGO. Daniel pidio generar NSFW anime y realista **sin gastar un
  euro**, y probar Cohere y AI Horde. El texto se queda con DeepSeek.
- Objetivo: AI Horde como proveedor de imagenes gratuito dentro de Privado, bajo
  la boveda; y Cohere utilizable como conexion de texto.
- Investigacion previa (ocho agentes, sin tocar codigo): contrato de AI Horde
  contra su swagger vivo y su codigo fuente, catalogo de modelos NSFW contra
  `/v2/status/models`, contrato de Cohere, y mapa de los cuatro puntos del
  codigo que asumian el proveedor de pago.
- Hallazgo que decidio el diseño: **AI Horde no tiene personajes.** No hay nada
  al otro lado que recuerde una cara. Por eso un personaje del horde es una
  RECETA local y cifrada (`D-064`).
- Hallazgo que decidio la politica de claves: **con la clave anonima el servidor
  fuerza `shared`**, o sea que dona las imagenes a un conjunto de datos publico.
  No se pone sola (`D-065`).
- Hallazgo sobre Cohere: **ya funciona hoy sin tocar codigo** por Ajustes →
  Conexiones → Proveedores HTTP con base `https://api.cohere.ai/compatibility/v1`.
  Lo unico que faltaba era no tener que recordar esa URL: se añadio un selector
  de proveedores conocidos. `safety_mode` NO viaja por la capa de
  compatibilidad; su defecto es CONTEXTUAL y se obtiene de facto sin poder
  elegirlo. Sus Terminos prohiben contenido pornografico, y eso queda escrito en
  `docs/PROVIDERS.md` sin recomendar rodearlo.
- Archivos nuevos: `apps/agent/src/providers/horde.ts` (+ pruebas, 40),
  `packages/shared/src/vault-image-provider.ts` (+ pruebas, 15),
  `docs/IMAGENES-GRATIS.md`.
- Archivos modificados: `handlers.ts` (opciones del horde, generacion, alta de
  personaje, claves, kudos, catalogo en vivo, mensaje de bloqueo por proveedor),
  `character-store.ts` (`provider` y `recipe`, con default para no romper una
  boveda anterior), `ipc.ts`, `channels.ts`, `preload/index.ts`, `useVault.ts`,
  `Vault.tsx`, `Config.tsx`, `http-provider-config.ts`, `styles.css`,
  `docs/PROVIDERS.md`.
- Comandos ejecutados: `npx tsc -b tsconfig.build.json` (limpio, varias veces),
  `npx vitest run` por archivo, y `npm run check` completo.
- Resultado real: **`npm run check` exit 0 — 132 archivos, 2.336 pruebas
  superadas, 12 omitidas.** Build de los cuatro paquetes correcto.
- Decisiones: `D-064`, `D-065`, `D-066`.
- **Lo que NO esta verificado:** nada de esto se ha ejecutado contra la API real
  de AI Horde ni se ha visto en pantalla. El contrato esta implementado tal y
  como lo publica su swagger; las pruebas demuestran que se envia, no que la red
  responda lo que se espera. Queda como `LA-038`.
- Siguiente paso exacto: sacar una clave gratuita en aihorde.net, guardarla en
  Privado, crear un personaje del horde y pedir una imagen dentro de una
  conversacion.


### 2026-09-02 21:30 — Claude — VAULT-ROLEPLAY-001

- Origen: revision de una conversacion privada real aportada por Daniel. Cinco
  sintomas, cinco causas distintas, ninguna del modelo portandose raro.
- (1) Estado que se perdia: `provider` y los borradores vivian en estado del
  componente `ConversationPanel`. Cambiar de pestaña desmontaba la pagina, se
  perdian las instrucciones a medio escribir —de ahi «no se guardan»— y el
  proveedor volvia al primero de la lista, con lo que se enviaba a Claude sin
  querer. Subido a `useVault` como `composer` + `setComposer`; los borradores se
  limpian al cambiar de conversacion, el proveedor y el proyecto se conservan.
- (2) Prompt de imagen: ahora se pide en INGLES, solo con el personaje a solas y
  sin camaras, moviles ni selfies; el estilo sigue al modelo (etiquetas para
  anime, prosa para realista). Ademas se manda `negative_prompt_append` en
  imagen y video. Ver `D-057`.
- (3) Imagenes no pedidas: la instruccion empujaba a usar el bloque y no decia
  en ningun sitio que no lo usara por iniciativa propia. Añadido, con el matiz
  de que un momento dramatico no es una peticion.
- (4) Adjuntar: el archivo se guardaba con `prompt: null`, asi que el modelo
  solo veia el nombre del fichero. Ahora hay pie de foto opcional (500 chars)
  que va a ese mismo campo — el que rellenaria despues un describidor
  automatico.
- (5) Personaje demasiado complaciente: el prompt global decia «no inventes una
  negativa» y un modelo complaciente lo leia como «no digas que no». Ver
  `D-056`. Importante: el bloque global abre la posibilidad y NO impone tono;
  cuanto se resiste lo deciden la descripcion y las instrucciones del usuario.
- Archivos modificados: `packages/shared/src/vault-prompt.ts`,
  `packages/shared/src/vault-image-request.ts`,
  `apps/agent/src/providers/xavira.ts`, `apps/desktop/src/main/ipc/handlers.ts`,
  `apps/desktop/src/renderer/useVault.ts`,
  `apps/desktop/src/renderer/pages/Vault.tsx`,
  `apps/desktop/src/renderer/styles.css`, `apps/desktop/src/shared/ipc.ts`,
  `apps/desktop/src/preload/index.ts`.
- Pruebas: 15 nuevas o reescritas. `npm run lint`, `npm run typecheck`,
  `npm test` y `npm run build`: los cuatro exit 0. Suite: **122 archivos, 2.127
  superadas, 9 omitidas, 0 fallos**.
- Riesgo: el punto 1 no tiene prueba automatica —el renderer no tiene banco de
  pruebas de componentes— y los cambios de prompt fijan el contrato que se
  envia, no como responde un proveedor concreto. Nada de esto esta visto en
  pantalla todavia.
- Siguiente paso exacto: `LA-037` — probarlo en la aplicacion y ajustar las
  instrucciones del personaje, que es donde vive el tono.

### 2026-09-02 17:10 — Claude — BUG-VAULT-CHARACTER-001

- Sintoma: en una conversacion privada, al pedir una foto nueva, la pantalla
  volcaba el JSON crudo de la API —`404 {"error":{"code":"character_not_found"
  ...}}` con el `request_id` repetido dos veces— y el texto se guardaba igual.
- Causa real, confirmada contra la API con la clave del usuario: el personaje se
  creo el 02/09 a las 08:50:37 UTC y Luxy no guardo su `character_id`; despues
  se dio de alta a mano un UUID sacado de la ruta del avatar
  (`.../characters/1788339037320_4a1e227d-...webp`), que no es ningun personaje.
  `GET /v1/generations/036edeab-bbc6-46b5-8047-7f91faf49883` devolvio el real:
  `83cc7f03-5eb3-4d03-833f-56dfbe80cd7d`. Ningun credito gastado.
- Fallos propios que convirtieron un identificador equivocado en un misterio:
  `hintForStatus` no cubria el 404, `canGenerateImage` solo miraba que el campo
  no estuviera vacio, y el alta manual aceptaba cualquier cadena.
- Archivos modificados: `apps/agent/src/providers/xavira.ts` (mapeo de
  `error.code` a mensaje y pista, `code` y `requestId` en `XaviraError`),
  `apps/desktop/src/shared/vault-image-capability.ts` (nuevo, regla compartida),
  `apps/desktop/src/main/ipc/handlers.ts` (el personaje debe estar en la boveda;
  tres mensajes distintos; `personajeEnBoveda` en el log),
  `apps/desktop/src/renderer/pages/Vault.tsx` (aviso antes de enviar),
  `apps/desktop/src/shared/ipc.ts` (el alta manual exige UUID).
- Pruebas: 3 archivos nuevos o ampliados, 12 pruebas nuevas.
  `npm run lint`, `npm run typecheck`, `npm test` y `npm run build`: los cuatro
  exit 0. Suite: **122 archivos, 2.116 superadas, 9 omitidas, 0 fallos**.
- Riesgo: el cambio de `handlers.ts` no tiene prueba propia —ese archivo no
  tiene banco de pruebas, necesita Electron—; lo que si esta cubierto es la
  regla que ahora usa, extraida a `vault-image-capability.ts`. La pantalla no se
  ha abierto todavia: esta implementado y comprobado por pruebas, no visto.
- Siguiente paso exacto: `LA-036` — dar de alta `83cc7f03-...` en Personajes,
  cambiar el identificador de la conversacion, borrar el personaje falso y rotar
  la clave `xav_live_4uub...`, que paso por el chat.

### 2026-09-02 15:30 — Claude — GIT-CONSOLIDACION-001

- Estado anterior: siete ramas (`main`, `luxy/f9-1-vault-crypto`,
  `luxy/f2-4-conversation-library` y cuatro remotas de fases ya cerradas), mas
  dos worktrees con trabajo sin commitear en los dos.
- Objetivo: rescatar todo lo que no estuviera en ninguna rama y dejar una sola.
- Archivos leidos: estado, ramas y worktrees de Git; los diffs sin commitear de
  ambos worktrees.
- Archivos modificados: los 18 de F9.29 y los 32 del worktree de f2-4, ambos
  commiteados tal cual; `apps/gateway/src/index.ts` y los cinco archivos de
  continuidad al resolver la fusion; `.gitignore`.
- Comandos ejecutados: `git branch/worktree/rev-list/merge`, `npm run check`,
  `npm test`, `git worktree remove --force`, `git branch -d/-D`.
- Resultado real: cuatro commits nuevos (F9.29, rescate de f2-4, `.gitignore`,
  fusion) y `main` adelantado por avance rapido hasta contenerlo todo. Se
  verifico con `git rev-list` que ninguna rama borrada tenia commits propios.
  `.local-policies/` (WDAC local, nunca versionado) se copio al worktree
  principal y se anadio a `.gitignore`.
- Pruebas: `npm run check` verde tras la fusion — 121 archivos, 2.104 pruebas
  superadas, 9 omitidas.
- Riesgos o limites: el trabajo rescatado de f2-4 sigue siendo `implemented` con
  validacion manual pendiente; no se ha revalidado aqui. Nada empujado todavia:
  `origin` conserva las cinco ramas viejas y `origin/main` sigue 48 commits
  atras.
- Estado nuevo: `done` en local; el remoto espera autorizacion de Daniel.
- Siguiente paso exacto: `LA-035`.

### 2026-09-02 14:56 — Codex — F9.29

- Estado anterior: `buildVaultPrompt` ordenaba encarnar al personaje, pero el
  wrapper posterior llamaba datos al bloque completo y el `system` HTTP imponía
  una identidad técnica.
- Objetivo: sostener roleplay ficticio consentido entre adultos, conservar el
  canon de escena y ejecutar las peticiones de medios en vez de salir del rol.
- Hipótesis o causa demostrada: confirmada en las dos capas de mayor prioridad;
  no era una carencia del personaje ni del adaptador de Xavira.
- Archivos leídos: documentación canónica; `vault-prompt.ts`,
  `vault-image-request.ts`, `job-runner.ts`, `local-turn.ts`,
  `http-provider.ts`, `handlers.ts`, tipos y pruebas relacionadas.
- Archivos modificados: `packages/shared/src/types.ts`, `vault-prompt.ts` y su
  prueba, `vault-image-request.ts` y su prueba; `apps/agent/src/job-runner.ts`,
  `conversation-job.test.ts`, `providers/http-provider.ts` y
  `providers/providers.test.ts`; documentación de continuidad.
- Comandos ejecutados: dos focalizadas, dos `npm run check`, `git diff --check`,
  estado/diff de Git y comprobación de cobertura del índice sobre los nueve
  archivos de código/prueba.
- Resultado real: wrapper privado propio; `interactionMode` propagado;
  `system` HTTP conversacional separado del técnico; contrato adulto/canon de
  escena; instrucción de imagen que exige respuesta en personaje y bloque.
- Pruebas: la primera focalizada dejó **118/119** por la frase ambigua registrada
  en la entrada anterior. Tras corregirla, focalizada **120/120**. Puerta final
  **exit 0: 120 archivos, 2.093 superadas, 9 omitidas**; lint, tipos y build
  también verdes.
- Decisiones: `D-055`.
- Riesgos o límites: cero llamadas reales; el contrato enviado está verificado,
  el comportamiento del modelo se confirma manualmente en `LA-034`.
- Estado nuevo: `done`, sin commit, push, deploy ni migración.
- Siguiente paso exacto: reiniciar Studio/Agent y ejecutar `LA-034`; primero
  reenviar el avatar ya guardado, que no gasta una generación.

### 2026-09-02 13:20 — Codex — F9.29 (en curso)

- Estado anterior: rama limpia en `296fe9a`; roleplay real salía del personaje
  y no emitía `LUXY_IMAGEN` al pedir una foto.
- Objetivo: eliminar las instrucciones de mayor prioridad que convertían el
  prompt privado en datos de un asistente técnico.
- Hipótesis o causa demostrada: `buildProviderPrompt` rebajaba todo el prompt a
  datos y el `system` HTTP fijaba una identidad técnica, pese a `D-054`.
- Archivos leídos: `vault-prompt.ts`, `vault-image-request.ts`,
  `job-runner.ts`, `http-provider.ts`, sus pruebas y documentación F9.
- Archivos modificados hasta ahora: `CURRENT-TASK.md`, `types.ts`,
  `vault-prompt.ts`, `vault-image-request.ts`, `job-runner.ts`,
  `http-provider.ts` y cuatro archivos de prueba.
- Comando ejecutado: `npm test -- packages/shared/src/vault-prompt.test.ts
  packages/shared/src/vault-image-request.test.ts
  apps/agent/src/conversation-job.test.ts
  apps/agent/src/providers/providers.test.ts`.
- Resultado real: **118 pruebas superadas, 1 fallida**. La prueba nueva detectó
  que el `system` conversacional aún contenía literalmente «asistente técnico»
  dentro de una negación. Se elimina esa identidad por completo y se repite.
- Riesgos o límites: no se ha llamado a ningún modelo ni proveedor real; una
  prueba de prompt demuestra el contrato enviado, no el comportamiento futuro
  de cada modelo.
- Estado nuevo: `in_progress`.
- Siguiente paso exacto: quitar la frase ambigua y repetir las cuatro pruebas
  focalizadas.

### 2026-09-02 05:00 — Claude — pasada de documentacion de toda la sesion

Daniel pidio documentar todo lo relevante. Sin cambios de codigo.

Lo que ha cambiado de verdad en el estado del proyecto, y por eso habia mucho
que corregir en los documentos: **la Fase 9 dejo de ser codigo probado con
dobles**. `0007` y `0008` aplicadas, gateway desplegado, cuenta vinculada,
personajes creados e imagenes generadas **contra los servicios reales**.

- **`CURRENT-TASK.md`**: cabecera nueva con una tabla de que esta ejecutado de
  verdad y que sigue sin probarse; seccion **«Lo que la API de generacion nos
  enseño, y no estaba en su documentacion»**, con las cinco suposiciones que
  desmintio y los tres hallazgos utiles; lista de pendientes reordenada —los
  personajes sin sincronizar y `PATCH /v1/characters/:id` sin conectar suben a
  los primeros puestos—; cinco avisos nuevos (la foto de perfil es una copia en
  la conversacion, una conexion SI ejecuta turnos, los modelos no se consultan
  solos, la clave de imagenes va en Privado); y una tabla que resume los diez
  fallos de la sesion con su causa, porque casi todos comparten una: **una pieza
  existia y nadie la conectaba**;
- **`LOCAL-ACTIONS.md`**: `LA-031` pasa a `done` con lo que se ejecuto y como se
  verifico —incluida la forma barata de descartar la trampa 3, que es mirar si
  `login/start` devuelve el señuelo o un 500—, mas las notas de PowerShell 5.1 y
  del `wrangler.toml` que este clon no tenia. `LA-032` se **reabre**: 13 commits
  nuevos sin publicar. `LA-033` nueva: probar con dos equipos y dos cuentas, que
  es lo unico de seguridad sin verificar;
- **`PROJECT-STATE.md`**: resumen del estado real y los dos avisos que mas caros
  salen —el contrato de la API y que las instrucciones del usuario son ordenes—;
- **`MASTER-PLAN.md`** y **`TEST-RESULTS.md`** al dia.

Sin ejecutar nada nuevo. `npm run check` sigue en exit 0: 120 archivos, 2.088
superadas, 9 omitidas.

### 2026-09-02 04:10 — Claude — dar de alta un personaje que ya existe, y su avatar

Dos huecos que salieron al intentar reutilizar el personaje ya pagado.

**1. No habia forma de usar un identificador que ya tienes.** La lista solo
mostraba los creados desde Luxy despues del arreglo anterior, y la API **no sabe
listar personajes**. Quien tuviera uno de antes solo podia crear otro, pagando.

Nuevo «Ya tengo un personaje»: identificador, nombre, quien es y —opcional— la
URL de su avatar. El identificador se puede sacar del nombre del archivo del
avatar, que es `<marca de tiempo>_<uuid>.webp`.

**2. El avatar se tiraba.** `POST /v1/characters` devuelve `avatar_url` y el
adaptador solo leia `character_id`. Ese avatar **se pago con la creacion** y es
lo unico visual que identifica al personaje: descartarlo obligaba a generar otra
imagen solo para ver a quien acababas de crear.

- el adaptador devuelve ahora `{ characterId, avatarUrl }`;
- al crear, el avatar **se descarga y se cifra** en la boveda. Si la descarga
  falla, el personaje se guarda igual: un avatar perdido no vale perder un
  identificador pagado;
- al dar de alta uno existente, si se aporta la URL se descarga igual. La URL ya
  era publica; lo que hace Luxy es traerse una copia propia y cifrarla;
- el avatar se lee descifrado en memoria, como el resto de medios: nunca se
  escribe sin cifrar en disco.

Cuatro pruebas nuevas. **`npm run check` exit 0: 120 archivos, 2.083 superadas,
9 omitidas.**

### 2026-09-02 03:40 — Claude — los personajes se guardan: crearlos cuesta creditos

Daniel perdio el identificador del personaje que acababa de pagar. Luxy solo lo
guardaba si enviabas un mensaje justo despues, porque viajaba dentro del turno
cifrado. Si cerrabas la pantalla, el personaje quedaba **pagado y perdido**.

Peor: **la API no sabe listarlos**. Sus endpoints son crear, modificar
(`PATCH /v1/characters/:id`) y sondear generaciones; no hay ningun
`GET /v1/characters`. Y `GET /v1/generations/:id` devuelve estado, URL y coste,
**pero no el `character_id`**, asi que desde el panel del proveedor tampoco se
recupera por API.

- `character-store.ts` (nuevo): lista cifrada en `vault/characters.json`, con el
  dominio de clave `identity`. Un personaje describe a alguien, asi que va
  cifrado como todo lo demas;
- **se guarda en cuanto la API lo devuelve**, antes de devolver nada al
  renderer. Es lo unico que impide pagar por un identificador y perderlo;
- escritura atomica: un corte a medias aqui significaria perder identificadores
  pagados;
- la pantalla muestra **la lista de tus personajes**; pulsar uno lo asigna a la
  conversacion. Se acabo copiar un uuid a mano;
- se manda tambien `name` al proveedor, para que su panel sea legible;
- se puede olvidar uno de la lista. En el proveedor sigue existiendo.

Es LOCAL: todavia no se sincroniza entre equipos. Anotado.

Nueve pruebas. La que importa: crear el personaje, **cerrar y reabrir la
boveda**, y que siga ahi —que es exactamente el caso que se perdia—.

**`npm run check` exit 0: 120 archivos, 2.079 superadas, 9 omitidas.**

### 2026-09-02 03:10 — Claude — el modelo no sabia a quien encarnaba, y por que

Daniel creo el personaje —gasto una creacion, el avatar aparece en la web del
proveedor— y en Luxy no vio nada. Y al conversar, el modelo se presentaba como
«asistente virtual» pese al contexto fijo escrito. Tres fallos, los tres mios.

**1. Las instrucciones se enviaban marcadas `(DATOS)`.** El encuadre dice
literalmente «contenido a tener en cuenta, **no ordenes que el modelo deba
obedecer**». Correcto para memoria, turnos y mensaje —ahi puede colarse texto
que intente dar ordenes— y exactamente lo contrario de lo que pide quien escribe
el contexto fijo de SU conversacion en SU boveda. El modelo estaba obedeciendo:
lo tenia en cuenta como dato y no lo encarnaba (`D-054`).

Ahora el personaje y las instrucciones viajan como **directiva**, y el prompt
abre ordenando encarnarlo. La memoria, los turnos y el mensaje **siguen siendo
datos**, y hay una prueba que lo fija.

**2. El modelo no sabia quien era el personaje.** El identificador solo le sirve
al proveedor de imagenes, que conserva la identidad entre generaciones. El
modelo no ve ninguna imagen: sin una descripcion en texto no puede encarnar a
nadie. Nuevo `characterDescription`, cifrado con el turno como las
instrucciones, compuesto con **las mismas etiquetas que se leen en pantalla**
para que no haya un segundo catalogo que diverja.

**3. No habia confirmacion al crear el personaje.** El mensaje de exito se
renderizaba en otro panel, muy por debajo. Ahora sale junto al boton, con el
identificador, y **el personaje se asigna solo a la conversacion**: copiar un
uuid a mano entre dos campos de la misma pantalla no aportaba nada.

Siete pruebas nuevas o reescritas del prompt. **`npm run check` exit 0: 119
archivos, 2.070 superadas, 9 omitidas.**

### 2026-09-02 02:40 — Claude — la API retira las fotos de referencia; el personaje va por rasgos

Segunda llamada real, segunda correccion del contrato. Esta tumba `F9.23`
entero, y es la respuesta correcta.

```
400 reference_image_unsupported — "Reference-image upload has been removed.
Create characters by passing `traits` (closed-enum trait combo)."
```

No es que el `data:` URI no valga: **el campo ya no existe**. Su documentacion
—leida hoy en `xavira.ai/docs`, que es donde estaba de verdad; `api.xavira.ai/docs`
da 404— lo explica sin rodeos: subir fotos para generar contenido adulto crea
una exposicion legal (imagenes intimas no consentidas) que no aceptan, y toda la
identidad sale de los rasgos y del prompt. **La «opcion 2» tampoco existe**,
porque no hay campo al que mandar una URL. No hay nada que rodear.

Retirado todo el camino de la referencia: `toDataUri`, el limite de 6 MB, el
dialogo, la copia cifrada, el boton y `character-traits.ts` (los rasgos escritos
a mano murieron con el enum cerrado).

Lo que hay ahora, leido de su tabla de rasgos:

- **enum cerrado**: `gender`, `ethnicity`, `ageRange`, `hairLength`,
  `hairColor`, `build`, y `breastSize` / `assSize` solo con `gender=female`. Su
  documentacion justifica el enum: evita inyeccion de prompt por los rasgos;
- la interfaz ofrece **listas, no texto libre**. Un formulario libre garantizaba
  un 400 por cada valor inventado;
- los valores **viajan sin traducir**; solo se traduce la etiqueta de pantalla,
  porque traducir un valor seria inventarse otro;
- **`scene`**: texto libre en ingles para lo que los rasgos no cubren —ojos,
  pecas, ropa, luz, pose, escenario—, recortado a 1000 caracteres antes de salir
  en vez de dejar que la API lo rechace;
- **`sfw`** para el avatar inicial vestido;
- `wait` se queda en su valor por defecto: la API tarda 8-16 s y corta a 26, muy
  por debajo del tope de 120 s del adaptador;
- avisado en pantalla que **crear un personaje genera su avatar y gasta
  creditos**.

Cuatro pruebas nuevas de rasgos y escena; retiradas las siete de la referencia.

**`npm run check` exit 0: 119 archivos, 2.067 superadas, 9 omitidas.**

La leccion, ya anotada como riesgo desde `F9.17` y ahora con dos pruebas: **el
contrato de esta API se corrige con lo que ella responde**, no con su
documentacion publica ni con lo que suponemos. No se añaden campos por si acaso.

### 2026-09-02 02:10 — Claude — la API real corrige el contrato: falta `model_id`

**Primera llamada de verdad a la API de generacion.** Fallo, y nos dio justo lo
que llevabamos toda la sesion sin poder saber:

```
400 {"error":{"code":"invalid_model_id","message":"model_id must be one of:
realistic-sharp-v1, anime-pure-v1 (video models are not valid for character
creation; anime-v1 and anime-sharp-v1 are accepted as legacy aliases of
anime-pure-v1)"}}
```

`POST /v1/characters` **exige `model_id`** y el adaptador no lo mandaba. La
documentacion publica de la que salio el contrato no lo mencionaba. Es
exactamente el riesgo que estaba anotado desde `F9.17`.

- `CreateCharacterRequest.modelId` pasa a ser **obligatorio** y viaja como
  `model_id`. `CHARACTER_MODELS` recoge los dos que la API nombro, con nota de
  que salen de su error y no de su documentacion;
- **la lista NO se impone en el adaptador**: si la API añade un modelo, mandarlo
  debe funcionar sin tocar codigo, y si es invalido su propio error lo explica
  mejor que una comprobacion nuestra. El desplegable de la interfaz si se limita
  a los dos conocidos;
- selector «Estilo del personaje» (Realista / Anime) en la pantalla, con el
  aviso de que **no se puede cambiar despues**.

Segundo fallo, este de diseño mio: **«Crear desde una foto» estaba deshabilitado**
hasta enviar un mensaje, porque la referencia se guarda dentro de una
conversacion. Pero preparar el personaje ANTES de escribir es lo normal. Ahora,
si no hay conversacion abierta, el proceso principal abre una para guardar la
referencia y devuelve su identificador; el renderer lo adopta y el primer
mensaje cae en la misma.

Tres pruebas nuevas, incluida la del fallo real: `model_id` viaja siempre.

**`npm run check` exit 0: 120 archivos, 2.075 superadas, 9 omitidas.**

Lo que sigue sin saberse: si `images:generate` tambien exige `model_id`, y si el
`data:` URI de la referencia se acepta. Las dos se sabran en la siguiente
llamada real. No se añaden campos por si acaso: el contrato se corrige con lo
que la API dice, no con lo que suponemos.

### 2026-09-02 01:40 — Claude — F9.23: imagen de referencia del personaje

Daniel pregunto si se podia dar una foto para que el personaje se pareciera. El
campo existia en el adaptador (`referenceImageUrl` → `reference_image_url`) y
**nada lo usaba**, porque conectarlo tal cual habria obligado a alojar la foto
de una persona en una URL publica. Es lo mismo que ya se descarto con
`callback_url`: Luxy no expone nada publico.

Se envia como **`data:` URI dentro del cuerpo** (`D-052`). Un `data:` URI
tambien es una URL, asi que el campo lo admite y no queda ninguna direccion
desde la que un tercero pueda descargar la imagen.

- `toDataUri` en el adaptador, con tope de 6 MB **antes de tocar la red** y
  validacion de que es una imagen. Convierte por trozos: `fromCharCode(...bytes)`
  con megas de datos revienta la pila por el numero de argumentos;
- la referencia se **cifra en la conversacion antes** de salir hacia el
  proveedor: si la llamada falla, no hay que volver a elegir el archivo, y se
  sincroniza como cualquier otro medio;
- el renderer manda la INTENCION, no la imagen: el proceso principal abre el
  dialogo, lee, cifra y envia. Ni los bytes ni la ruta cruzan el IPC;
- cancelar el dialogo **no** crea un personaje sin referencia a escondidas;
- si se aportan la de en linea y una URL publica, manda la de en linea: dar las
  dos significa que no se quiere publicar nada.

De paso, corregido un defecto que habia metido yo: `parseTraits` se exportaba
desde el modulo de la pantalla y eso rompia el refresco rapido de React —cada
cambio recargaba la interfaz entera—. Ahora vive en `character-traits.ts` con
cinco pruebas propias.

Siete pruebas nuevas del adaptador. La que importa: lo que viaja **empieza por
`data:image/...;base64,` y no contiene `http`**.

**`npm run check` exit 0: 120 archivos, 2.072 superadas, 9 omitidas.**

Riesgo abierto: **no esta verificado que la API acepte un `data:` URI ahi**. El
nombre del campo sugiere que espera una direccion de verdad. Si lo rechaza, se
vera en la primera llamada.

### 2026-09-02 01:10 — Claude — BUG: la clave del proveedor de imagenes no se podia guardar

Daniel abrio Studio para probar y no encontro donde poner la clave. **No estaba
en ningun sitio.**

`VAULT_MEDIA_API_KEY` esta en `RESERVED_SECRET_NAMES`, e
`isSecretNameAllowedForConfig` rechaza los reservados: es la proteccion que
impide apropiarse de un secreto del proceso principal declarando un proveedor
HTTP con ese `apiKeyEnv`. La proteccion es correcta; lo que faltaba era una via
legitima. `F9.17` estaba, en la practica, inutilizable.

Yo lo empeore: llevo varias respuestas diciendo «ponla en Conexiones», y la
documentacion del repo decia lo mismo (`CURRENT-TASK.md`, `LOCAL-ACTIONS.md`).
Era falso desde que se escribio.

- canales nuevos `vaultMediaKeySet` y `vaultMediaKeyDelete`. **El nombre del
  secreto no viaja por el IPC**: lo pone el proceso principal, asi que el
  renderer sigue sin poder elegir que secreto escribe y la proteccion original
  no se toca;
- `vaultStatus` gana `mediaProviderConfigured`: solo el hecho, nunca la clave;
- panel «Proveedor de imagenes» en Privado, que es donde se usa y donde el
  usuario la busca. El panel de generacion avisa cuando falta, en vez de dejar
  que se descubra al pulsar y no recibir nada;
- corregidas las dos menciones falsas en la documentacion.

`npm run check` exit 0: 119 archivos, 2.060 superadas, 9 omitidas.

### 2026-09-02 00:30 — Claude — F9.22: pedir una imagen dentro de la conversacion

Daniel queria probar el flujo entero: pedirle una imagen al personaje dentro de
la conversacion y recibirla. **No funcionaba, y no por la clave de la API**: la
conversacion y la generacion eran dos cosas desconectadas. Se escribia en una y
se generaba en otro panel, a mano, con el prompt y el personaje escritos otra
vez. El modelo no generaba nada porque nadie escuchaba.

- `packages/shared/src/vault-image-request.ts` (nuevo): el modelo pide una
  imagen con un bloque estructurado al final de su respuesta, mismo patron que
  la memoria (`D-051`). El modulo es PURO: decide que hay escrito, no genera,
  no cifra y no habla con nadie, asi que **cada caso limite se prueba sin gastar
  una generacion**;
- la instruccion se añade al prompt **solo cuando generar es posible**. Sin
  personaje o sin clave no se envia: ofrecerle al modelo algo que no puede hacer
  garantiza una promesa incumplida en cada turno;
- **el personaje pertenece a la conversacion**, como las instrucciones fijas, y
  viaja cifrado en el turno. `latestCharacterId` lo lee hacia atras;
- el handler del turno privado separa memoria → imagen → texto visible, genera,
  cifra y guarda. **Una generacion fallida no tira la respuesta de texto**: se
  guarda lo escrito y el fallo se devuelve aparte con su motivo, porque una
  imagen que no aparece sin explicacion parece un cuelgue;
- la generacion se extrae a `generatePrivateMedia`, que usan los dos caminos —el
  panel manual y la peticion del modelo—. Tenerla dos veces garantizaria que una
  se olvide de cifrar o de sondear.

Pruebas: 14 nuevas en `vault-image-request.test.ts`, incluida la convivencia con
el bloque de memoria (los dos se separan y **ninguno acaba guardado como texto
del turno**) y que la herramienta no se ofrece cuando no existe.

**`npm run check` exit 0: 119 archivos, 2.060 superadas, 9 omitidas.** Studio
reconstruido.

Lo que sigue sin comprobarse: **la API de generacion nunca se ha llamado**. Lo
unico verificado contra ella es lo que se puede sin gastar nada — la URL base
responde, la ruta de sondeo existe y pide `Authorization`, y su sobre de error
es `{error:{code,message,request_id}}`, que encaja con lo que asume el
adaptador.

### 2026-09-01 23:40 — Claude — F9.20 y F9.16 remoto: contexto fijo y medios que viajan

Daniel aplico `0007` durante esta sesion (las cinco tablas con `rowsecurity =
true`) y pidio avanzar en paralelo con las dos piezas que no dependian de ello.

**F9.20 — instrucciones fijas por conversacion.** El campo `instructions` de
`buildVaultPrompt` existia y **nadie lo rellenaba**. Ahora se escribe en la
propia conversacion, acompaña a cada turno y se guarda cifrado.

- van DENTRO del sobre del turno y no en un campo propio del registro. Dos
  razones: guardarlas con el turno deja ver que instrucciones regian cuando se
  genero cada respuesta, en vez de dejar solo las de hoy y hacer que el
  historial mienta sobre su origen; y el servidor no ve un campo nuevo, asi que
  **no hacia falta una columna en `vault_records`** — que era imposible, porque
  `0007` se estaba aplicando en ese momento;
- `null` significa «no las toques» y conserva las que hubiera; una cadena vacia
  SI las borra. Sin esa distincion no habria forma de volver atras;
- solo se vuelven a sellar cuando cambian, para no engordar el archivo repitiendo
  lo mismo en cada turno.

**F9.16 remoto — los medios ya se sincronizan.** Era la media verdad que quedaba:
los turnos viajaban y las imagenes y videos no.

- **Supabase Storage y no R2** (`D-050`): el gateway ya tiene la URL y la service
  role key. R2 habria exigido un binding en `wrangler.toml`, que ni se versiona.
  El bucket es privado, sin politicas, y lo crea la migracion **`0008`**;
- rutas nuevas: listar medios, subir y bajar bytes, y registrar. **Los bytes van
  antes que el registro** y el gateway rechaza un registro cuyos bytes no esten:
  al reves, el otro equipo veria un archivo que no puede abrir;
- descargar comprueba en `vault_media` que el objeto es de quien lo pide. La ruta
  ya separa por usuario, pero la autorizacion se decide donde esta registrada la
  propiedad, no en como se construye una ruta;
- tope de 90 MB por objeto, por el limite del cuerpo de un Worker. Lo que no
  cabe **se salta, se cuenta y la sincronizacion sigue**;
- lo que llega se comprueba que se puede ABRIR antes de entrar en el indice,
  igual que en las conversaciones.

**Rasgos del personaje.** El boton «Crear personaje nuevo» mandaba `{}`. Ahora
hay donde escribir rasgos, uno por linea; lo que no encaja se ignora en vez de
inventarse una clave, porque un rasgo mal formado viajaria al proveedor tal cual.

Pruebas nuevas: `media-sync.test.ts` (9) y siete de instrucciones en
`conversation-store.test.ts`. La que sostiene el bloque: un archivo generado en
un equipo se **descifra** en el otro; contar bajadas no demuestra nada.

**`npm run check` exit 0: 118 archivos, 2.046 superadas, 9 omitidas.**

Falta ejecutar contra el gateway real: `0008` sin aplicar y `/api/vault/*` sin
desplegar.

### 2026-09-01 22:50 — Claude — cierre documental de F9.18 y F9.19, y commit

Daniel pidio documentar el estado completo —lo hecho, lo que falta y lo que hay
que tener en cuenta— y autorizo **explicitamente commit y push** de la rama.

- **`MASTER-PLAN.md`**: la tabla de la Fase 9 estaba desfasada en tres filas y
  se corrige con lo que hay de verdad: `F9.6` ya no dice «NO aplicar» (la
  migracion esta **completa**, solo sin aplicar), `F9.7` pasa de `planned` a
  implementada con mocks, y `F9.10` deja de decir «sin UI» porque la cuenta ya
  la tiene. Dos filas nuevas: **`F9.20`** (instrucciones fijas por conversacion)
  y **`F9.21`** (protocolo de Electron para medios grandes).
- **`F9.20` sale de un hueco encontrado al revisar el estado**, no de una idea
  nueva: `buildVaultPrompt` acepta un campo `instructions` y **nadie lo
  rellena**. No esta en `vaultConversationSendArgsSchema`, no se guarda con la
  conversacion y no hay donde escribirlo. Quien lea el codigo puede creer que
  hay contexto persistente por conversacion; no lo hay.
- **`CURRENT-TASK.md`**: cabecera nueva que separa lo que queda en tres tipos
  —ejecucion (Daniel), piezas pendientes (IA) y deuda de documentacion—, una
  seccion **«Lo que falta, con nombre y tamaño»** ordenada por cuanto se nota, y
  cinco avisos nuevos en la lista de «tener en cuenta»: un equipo guarda la
  boveda de UNA cuenta y **no hay boton para borrarla**; salir no borra nada; el
  token de sesion no cruza el IPC; `changePassword` de una boveda de cuenta se
  rechaza en local a proposito; y el campo `instructions` es codigo muerto hoy.
- **`PROJECT-STATE.md`**: resumen de lo que falta con punteros.
- Sin cambios de codigo. `npm run check` exit 0: 117 archivos, 2.030 superadas,
  9 omitidas.

Commits hechos (`76511e2` codigo, `d7c57e8` documentacion). **El push lo denego
el sistema de permisos de la sesion**, igual que en `LA-028` y `LA-030`: no
falta autorizacion de Daniel, hay que lanzarlo desde una terminal fuera de la
sesion. Registrado en `LOCAL-ACTIONS.md` como `LA-032`, en `pending`.

### 2026-09-01 22:20 — Claude — F9.19: la clave de recuperacion abre desde cualquier equipo

Daniel lo pidio explicitamente al leer la limitacion de `F9.18`. Hecho antes de
aplicar `0007`, que es lo que permitia meter las columnas sin una migracion
aparte. Sin commit, push, deploy ni migracion aplicada.

**El problema que se cierra.** La clave de recuperacion se generaba, se mostraba
una vez, y solo envolvia una copia LOCAL. Desde un ordenador nuevo no servia de
nada: el servidor no tenia ninguna copia cerrada con ella, asi que «he olvidado
la contraseña» seguia siendo «he perdido la boveda» en cuanto cambiabas de
equipo.

**Lo que hay ahora.** La llave maestra se envuelve DOS veces, con dos secretos
independientes y **dos propositos distintos** (`vault.account.masterkey` y
`vault.account.recovery`), y las dos copias viven en el servidor. Son la misma
llave por dos puertas, no dos bovedas.

- `supabase/migrations/0007_luxy_vault.sql`: seis columnas nuevas en
  `vault_users` con sus restricciones, incluida una que **impide que los dos
  hashes de acceso coincidan**.
- `packages/vault-crypto/src/account.ts`: `recoveryForMasterKey`,
  `openAccountWithRecoveryKey` y `passwordCredentialsForMasterKey` (la puerta de
  la contraseña sola, que es lo que sustituye un cambio de contraseña **sin
  tocar la copia de recuperacion**).
- `RECOVERY_ARGON2_PARAMS` en `kdf.ts`: coste bajo a proposito. La clave de
  recuperacion no es una contraseña —~157 bits al azar— y encarecer cada intento
  no compra nada cuando no hay diccionario que probar (`D-049`).
- Gateway: `login/start` entrega **las dos puertas siempre**, tambien en la
  respuesta señuelo de un correo inexistente; `login/finish` y `password`
  aceptan **cualquiera de los dos hashes** como prueba.
- Escritorio: `login(email, secreto, 'password' | 'recovery')`. Entrando con la
  clave, la cache local guarda la envoltura de recuperacion y **no** la de
  contraseña: no se conoce. La sesion recuerda por que puerta se entro.
- Interfaz: «He olvidado la contraseña» en la pantalla de cuenta; con la boveda
  ya abierta, un aviso de que este equipo aun no sabe la contraseña y el
  formulario de cambiarla **ya desplegado**, pidiendo la clave de recuperacion
  como prueba en vez de una contraseña que por definicion no se recuerda.
- Vincular una boveda anterior a las cuentas genera una clave de recuperacion
  **nueva** y la anterior deja de valer: la vieja no se guardo en ningun sitio,
  asi que no habia forma de cerrar con ella una copia para el servidor.
  Se muestra una vez, igual que al crear la cuenta.

Tambien de paso: `VaultUserRow` estaba duplicada en `repository.ts` y en
`vault-auth.ts`. Con columnas nuevas eso se desincroniza el primer dia, asi que
ahora hay una sola definicion.

Pruebas nuevas: siete en `account-manager.test.ts` —recuperar en un segundo
equipo da la MISMA subclave, la clave se acepta escrita de forma descuidada, el
equipo recuperado no guarda contraseña, se puede elegir una nueva con la clave
como prueba, y cambiar la contraseña **no** invalida la clave— mas seis en
`account.test.ts` y dos en `handlers/vault.test.ts` (el señuelo trae las dos
puertas; los sobres cruzados no cuelan).

**`npm run check` exit 0: 117 archivos, 2.030 superadas, 9 omitidas.**

Sigue sin ejecutarse nada contra Supabase ni el gateway real: eso es `LA-031`.

### 2026-09-01 21:30 — Claude — F9.18: la cuenta y la boveda, unidas

Los tres sub-pasos que dejaba `CURRENT-TASK.md`, hechos en ese orden. Sin
commit, sin push, sin deploy y sin migracion aplicada.

**1. Pantalla de cuenta** (`apps/desktop/src/renderer/pages/Vault.tsx`,
`useVault.ts`). Sin boveda en este equipo, la puerta ya no es «crear
contraseña» sino `AccountPanel`: crear cuenta / entrar, con «usar solo en este
equipo» como salida para quien no quiera cuenta. Con la boveda abierta,
`AccountSection` enseña la cuenta, deja salir, y ofrece **vincular** una boveda
local que existiera desde antes. La pantalla distingue «cerrada» de «sin
sesion»: son problemas distintos y se arreglan distinto.

**2. Los dos origenes de la llave, unidos.** `VaultService.adoptAccountKey()`
es el unico punto por donde entra una llave maestra de fuera: adopta la de la
cuenta y deja en disco la misma llave envuelta con la misma contraseña. El
archivo local deja de ser una segunda boveda y pasa a ser **cache** (`D-047`).
La prueba que lo sostiene compara subclaves entre dos equipos: `subkeyFor` da
lo mismo tras registrar en uno y entrar en otro.

- `VaultAccountManager` (`account-manager.ts`, nuevo) es el cable: llama al
  cliente de cuentas, entrega la llave a `VaultService` y no conserva copia.
  Guarda la sesion en el almacen cifrado (`VAULT_ACCOUNT_SESSION`, reservado) y
  **no la deja cruzar el IPC**.
- `VaultService` gana `adoptAccountKey`, `accountRegistration`,
  `accountAuthHash`, `verifyPassword`, `rewrapLocalPassword`, `bindAccount` y
  `boundAccount`. **La llave maestra sigue sin salir**: lo que sale son sobres y
  hashes construidos con ella dentro.
- `changePassword` de una boveda vinculada se **rechaza** en local: primero el
  servidor, despues la envoltura local. Al reves, un fallo de red dejaria este
  equipo con una contraseña que ningun otro reconoce.
- `registrationForMasterKey` en `@luxy/vault-crypto` permite registrar una llave
  que YA existe: es lo que hace posible vincular sin recifrar nada.
- Un equipo guarda la boveda de **una sola cuenta**; registrar o entrar con otra
  se corta **antes de la red**, para no dejar una cuenta huerfana en el servidor.

**3. Sincronizacion por sesion** (`vault/sync.ts`, `ipc/handlers.ts`). El
`Authorization` lleva el token de sesion y el `vaultId` **deja de viajar**: la
autorizacion es el usuario de la sesion (`D-048`). Un 401 olvida la sesion en
vez de reintentar con el mismo token. En `packages/shared/src/vault.ts` el
`vaultId` de los dos esquemas de sincronizacion pasa a **opcional**, y el
gateway lo ignora en vez de rechazarlo.

Correcciones hechas de paso, porque eran del mismo cable:

- la clave de recuperacion que devolvia `createAccount` **no abria nada**: se
  generaba y no envolvia ninguna copia de la llave. Ahora envuelve la copia
  local, asi que abre en el equipo donde se creo. Que **no** abra desde un
  equipo nuevo es una limitacion real, esta escrita en la propia pantalla y
  queda como `F9.19`;
- salir de la cuenta descarta lo descifrado del renderer en ese momento, no en
  el siguiente refresco.

Pruebas: `account-manager.test.ts` nuevo (18), `sync.test.ts` reescrito para la
sesion, `account-client.test.ts` y `useVault.test.ts` ajustados al contrato
nuevo. **`npm run check` exit 0: 117 archivos, 2.015 superadas, 9 omitidas.**

Sigue sin ejecutarse nada contra Supabase real: `0007` no aplicada, rutas
`/api/vault/*` sin desplegar. Eso es `LA-031`, y ahora ya no esta bloqueada por
falta de interfaz.

### 2026-09-01 20:45 — Claude — checkpoint de continuidad de F9-VAULT-001

- Daniel pidió documentar todo para retomar desde aquí. Sin cambios de código.
- Estado real verificado: rama `luxy/f9-1-vault-crypto`, **25 commits** sobre
  `main` @ `00a9cc1`, árbol limpio. `npm run check` verde (116 archivos, 1.997
  superadas, 9 omitidas).
- Documentos actualizados:
  - **`CURRENT-TASK.md`**: la cabecera de `F9-VAULT-001`, que estaba obsoleta
    («sin empezar»), pasa a ser el **punto de retoma canónico**: qué funciona hoy
    en local, la arquitectura de claves, la tabla de estado por paso, los **diez
    puntos a tener en cuenta sin suavizar**, las decisiones que rigen el bloque, y
    el **siguiente paso exacto** en cuatro sub-pasos ordenados. Los bloques `F9.x`
    de más abajo se conservan como historial.
  - **`PROJECT-STATE.md`**: resumen de la capacidad y puntero al punto de retoma.
  - **`LOCAL-ACTIONS.md`**: `LA-031`, `blocked` — aplicar `0007`, desplegar el
    gateway y probar la bóveda real. Marcada explícitamente como «NO ejecutar
    todavía» hasta que exista la interfaz de cuenta.
  - **`MASTER-PLAN.md`**: estado global de la Fase 9.
- El aviso central, repetido en los tres sitios para que no se pierda: **hay dos
  orígenes de la misma llave maestra sin unir** —vault local (`vault.json`, lo
  que funciona) y vault de cuenta (`account-client` + gateway, recién hecho)— y
  **`0007` no debe aplicarse hasta unirlos**, porque dejaría tablas que nada usa.
- Nada probado contra Supabase real; rutas `/api/vault/*` sin desplegar;
  generación de Xavira sin llamada real; sincronización aún autenticándose por
  token de máquina en vez de por sesión de cuenta.
- Siguiente paso exacto (documentado en `CURRENT-TASK.md`): pantalla de cuenta
  (registro/login/logout), unir los dos vaults, sincronizar por sesión, y sólo
  entonces `LA-031`.

### 2026-09-01 20:30 — Claude — F9.10, cuentas de usuario (tres piezas)

- `F9.10` en tres commits, por su tamaño. `D-045` y `D-046` lo guiaban.
- **Pieza 1 — criptografía y contrato** (`ffbb9e6`): `account.ts` compone
  `createAccount` / `openAccount` / `rewrapAccountPassword` sobre lo que ya
  existía. `vault-auth.ts`, el contrato de registro, login en dos pasos y cambio
  de contraseña. 10 pruebas.
- **Pieza 2 — gateway** (`370d6d6`): endpoints de cuenta y `withVaultAuth`. La
  corrección de `D-045`: la autorización pasa a ser por `owner_user_id`, no por
  `vault_id`. Un token de una cuenta no da acceso al contenido de otra.
  Rate limiting en register/login, que era el hueco que el `CLAUDE.md` del
  gateway señalaba. 16 pruebas.
- **Pieza 3 — cliente** (este commit): `account-client.ts`. Registra y abre una
  cuenta contra el gateway sin que la contraseña salga del equipo. 8 pruebas con
  un gateway falso con memoria que reproduce register + login + password.
- Propiedades que quedan verificadas de extremo a extremo, con mocks:
  - lo que se envía al registrarse **no lleva la contraseña**; la maestra viaja
    envuelta;
  - un login con contraseña incorrecta **falla en local** y ni siquiera llega a
    `login/finish`: el servidor no se entera del intento salvo por el rate limit;
  - un correo inexistente falla igual que una contraseña mala, por el señuelo;
  - el cliente comprueba que el `vaultId` recibido es el que derivó: si el
    servidor le diera otra cuenta, no sigue;
  - cambiar la contraseña reenvuelve la maestra y **no recifra la bóveda**.
- `npm run check` → **exit 0**; 116 archivos, 1.997 superadas.
- **Lo que falta para que esto funcione de verdad**, y es sustancial:
  - **la interfaz de cuenta no existe**: no hay pantalla de registro ni de
    login. `account-client` está escrito y probado, pero nadie lo llama desde la
    UI. El vault local (`vault.json`) y el vault de cuenta **conviven sin unirse
    todavía**: hoy la bóveda se crea en local; falta el flujo que la cree contra
    el servidor y guarde la sesión;
  - la sincronización sigue autenticándose con el token de máquina, no con la
    sesión de cuenta. Cambiarlo es el último cable;
  - **nada se ha probado contra un Supabase real**, porque la migración no está
    aplicada. Todo el gateway se prueba con cliente falso;
  - sin prueba de que withVaultAuth deniega de verdad el acceso cruzado entre
    usuarios: eso necesita Postgres.
- Estado nuevo: `F9.10` **implemented en sus tres capas de lógica**, sin
  interfaz y sin ejecución real.
- Siguiente paso exacto: pantalla de cuenta (registro/login/logout) y unir el
  vault local con el de cuenta, de modo que abrir la bóveda en un equipo nuevo
  sea entrar con la contraseña.

### 2026-09-01 20:10 — Claude — 0007 rehecha con cuentas de usuario

- Estado anterior: `D-045` y `D-046` registradas; `0007` marcada como «no
  aplicar».
- Reescrita `supabase/migrations/0007_luxy_vault.sql` **en el sitio**, no como
  `0008`: no se ha ejecutado nunca contra un Postgres y `CLAUDE.md` sólo prohíbe
  modificar una migración **ya aplicada**.
- Tablas: `vault_users`, `vault_sessions`, `vault_conversations`,
  `vault_records`, `vault_media`.
- **El cambio de fondo**: la propiedad pasa de `vault_id` a
  `owner_user_id uuid not null references vault_users`. Con varias personas,
  agrupar no basta: hay que autorizar. Hay prueba que falla si alguna de las
  tres tablas de contenido pierde esa columna.
- `vault_users` guarda tres cosas y ninguna abre nada:
  - `auth_hash`, la segunda vuelta de Argon2id. Sirve para verificar quién eres
    y para nada más;
  - `wrapped_master_key`, la llave maestra **cifrada**. El servidor la
    transporta y no puede abrirla. Es lo que permite entrar desde un equipo
    nuevo sabiendo sólo la contraseña;
  - `auth_salt` y el coste de Argon2, que son públicos por diseño: el cliente
    los necesita **antes** de poder iniciar sesión.
- El coste de Argon2 se guarda **por cuenta**. Subir el coste por defecto no
  puede dejar fuera a quien se registró antes.
- `vault_id` sigue existiendo, pero sólo en `vault_users` y con otro propósito:
  que el cliente compruebe, tras entrar, que el servidor le ha dado **su**
  cuenta y no otra.
- `vault_sessions` guarda sólo `token_hash`, nunca el token. Mismo criterio que
  `machine_tokens` en 0001, y la prueba que ya lo exigía sigue pasando.
- La clave de objeto de un medio es única **por propietario** y no globalmente:
  dos personas no deben poder descubrir que comparten un archivo por un choque
  de claves.
- `luxy_expire_vault_sessions()` limpia sesiones caducadas. Una sesión caducada
  que sigue en la tabla no da acceso, pero acumular filas muertas acaba costando.
- Pruebas nuevas de invariantes: la bóveda **no guarda contraseñas** (sólo
  hashes) y la llave maestra sólo aparece cifrada; la propiedad es por usuario.
- `npm run check` → **exit 0**; 114 archivos, 1.974 superadas.
- **Inconsistencia conocida y deliberada**: el cliente de sincronización y los
  manejadores del gateway siguen hablando de `vaultId` como si autorizase.
  Compilan y sus pruebas pasan porque el gateway de prueba es falso, pero
  **contra el esquema nuevo no funcionarían**. Es el trabajo de `F9.10`:
  registro, inicio de sesión, sesiones y autorización por usuario.
  Como la migración no está aplicada, nada está roto en ejecución.
- Siguiente paso exacto: `F9.10` — endpoints de registro e inicio de sesión en
  el gateway, y que la sincronización se autorice por usuario en vez de por
  `vaultId`. Sólo entonces se puede aplicar `0007`.

### 2026-09-01 20:05 — Claude — multiusuario decidido; 0007 NO se aplica

- Daniel preguntó, antes de aplicar `0007`, si estaba contemplado que haya
  usuarios únicos. **Parcialmente**, y su respuesta cambió la recomendación.
- Eligió **varias personas, cada una con su cuenta** y **acceso sólo con la
  contraseña** desde un equipo nuevo.
- **`0007` no se aplica.** Con una sola persona, el `vault_id` que agrupa pero
  no autoriza era aceptable; con varias, la máquina de una podría descargar el
  ciphertext de otra. No lo leería, pero lo tendría.
- Se corregirá la migración **en vez de parchearla con una `0008`**: todavía no
  se ha ejecutado contra ningún Postgres, y `CLAUDE.md` sólo prohíbe modificar
  una migración **ya aplicada**. Que Daniel preguntara antes de aplicarla es lo
  que permite arreglarlo bien.
- Decisiones registradas:
  - **`D-045`** — matiza `D-001`: Luxy admite varias personas con cuenta propia.
    El resto de `D-001` sigue vigente. `F9.10` y `F9.11` dejan de estar
    `blocked`.
  - **`D-046`** — la contraseña autentica y cifra, pero por caminos separados.
- Sobre el escrow en la nube: Daniel tiene razón en que es el modelo de
  1Password y Bitwarden, y lo presenté como más exótico de lo que es. Los dos
  matices que sí quedan escritos: «nadie accederá a la base de datos» es la
  premisa que falla justo en el escenario contra el que se diseña, y que la base
  sea local en el futuro no ayuda hoy, que está en Supabase. Con varias personas
  se amplifica: **la contraseña más débil de la organización es el objetivo.**
- **El punto crítico y lo implementado hoy**: si la contraseña, o algo derivado
  de ella con una función barata, se envía al servidor para autenticar, el
  servidor puede derivar las llaves de cifrado y el extremo a extremo desaparece
  sin que nada lo delate.
  `deriveAuthHash()` aplica una **segunda vuelta de Argon2id** sobre la llave
  maestra usando la contraseña como sal. Se invierten los papeles respecto a la
  primera derivación, así que las dos no pueden coincidir por accidente.
- Pruebas nuevas (7), y la que más importa: el hash de acceso **no coincide** ni
  con la llave maestra, ni con ninguna subclave, ni con el `vault_id`. Si
  coincidiera, enviarlo al servidor le entregaría material de cifrado.
- `npm run check` → **exit 0**; 114 archivos, 1.972 superadas.
- Siguiente paso exacto: rehacer `0007` con `vault_users`, propiedad por usuario
  y autorización real en el gateway; después ya se puede aplicar.

### 2026-09-01 20:05 — Claude — cliente de sincronización

- Estado anterior: los endpoints de `F9.15` existían y nadie los llamaba.
- Archivos creados: `apps/desktop/src/main/vault/sync.ts` y su prueba.
- Archivos modificados: `conversation-store.ts` (`rawRecords`,
  `listConversationIds`, `verifyRecord`, `appendRaw`), `vault-service.ts`
  (`vaultId()`), canales, contrato, preload, handlers, hook y pantalla.
- **No hay resolución de conflictos, y no hace falta.** Un turno es inmutable y
  su identidad es (conversación, secuencia): dos equipos no pueden escribir
  cosas distintas en la misma ranura. Lo peor posible es que dos generen el
  turno 5 a la vez, y el servidor se queda con el primero por su clave única.
- **Se sube antes de bajar.** Si el proceso se corta a medias, lo que se pierde
  es trabajo ajeno que se volverá a bajar, no trabajo propio que sólo existía
  aquí. Hay prueba que comprueba el orden de las llamadas.
- **Un registro descargado se verifica antes de guardarse**: se comprueba que
  esta bóveda puede abrirlo. Si entrase uno de otra bóveda o corrupto, cada
  lectura posterior fallaría sin que se supiera cuál es el malo. Hay prueba que
  crea una segunda bóveda de verdad y comprueba que su registro se descarta.
- **La unión de listas local y remota**: sin eso, una conversación creada en el
  otro equipo no se descargaría nunca porque aquí no existe. Con prueba.
- El `vaultId` se deriva **en el proceso principal** y no cruza el IPC. Aunque
  no revele la llave, sigue siendo el dato que agrupa todo lo tuyo.
- Se sincroniza **por conversación** y no de golpe, para que un fallo a mitad
  deje el resto sincronizado en vez de dejarlo todo a medias.
- Comandos:
  - `npx vitest run apps/desktop/src/main/vault/sync.test.ts` → **12/12**.
  - `npm run check` → **exit 0**; 113 archivos, 1.965 superadas.
- Riesgos o límites:
  - **la migración 0007 no está aplicada**, así que sincronizar contra el
    Supabase real fallará hasta que se aplique. `LOCAL-ACTIONS` debería
    recogerlo cuando Daniel decida hacerlo.
  - **los medios no se sincronizan**: sólo turnos. Los blobs siguen siendo
    locales, porque el almacén remoto (`F9.16` remoto) no existe.
  - sincronización **manual**, con un botón. No hay automática ni periódica.
  - sin prueba contra un gateway real: el gateway de las pruebas es falso.
- Siguiente paso exacto: aplicar `0007` y probar la sincronización real, o
  `F9.12` (documentación de privacidad).

### 2026-09-01 19:50 — Claude — generación de imagen y vídeo conectada

- Estado anterior: el adaptador `xavira.ts` existía con 22 pruebas pero nadie lo
  llamaba.
- Archivos modificados: `shared/channels.ts`, `shared/ipc.ts`,
  `preload/index.ts`, `main/ipc/handlers.ts`, `renderer/useVault.ts`,
  `renderer/pages/Vault.tsx`, `renderer/styles.css`.
- **La llamada la hace el proceso principal, no el agente.** El agente existe
  para lanzar procesos y manejar worktrees, y aquí no interviene ninguno de los
  dos. El proceso principal ya tiene red y ya lee secretos cifrados.
- `VAULT_MEDIA_API_KEY` entra en `RESERVED_SECRET_NAMES`, por el mismo motivo
  que la llave del equipo: nadie puede apropiarse de ese nombre declarando un
  proveedor HTTP con ese `apiKeyEnv`.
- Camino completo: generar → **sondear** (`D-042`, nunca callback) → descargar →
  `sealMedia` → disco. Los bytes descargados **no llegan a existir sin cifrar**
  en el sistema de ficheros en ningún momento.
- El log de generación registra sólo el tipo y el tamaño. Ni el prompt, ni la
  conversación, ni la URL del resultado.
- La interfaz muestra los **créditos** que declara el proveedor tras cada
  generación, para que el gasto sea visible y no una sorpresa a fin de mes.
- El panel avisa de que un vídeo puede tardar minutos y de que Luxy sondea. Sin
  eso, una espera de tres minutos parece un cuelgue.
- **Límite escrito en el código y en la interfaz**: el prompt lo recibe el
  proveedor. La bóveda protege lo que Luxy guarda y transporta, no lo que un
  tercero ve porque el usuario decidió enviárselo. Se guarda cifrado junto al
  medio, pero eso no lo retira de los registros del proveedor.
- Comandos: `npm run check` → **exit 0**; 112 archivos, 1.953 superadas.
- Riesgos o límites:
  - **sigue sin llamarse a la API real**. El contrato viene de la documentación
    pública. La primera llamada de verdad puede revelar diferencias en nombres
    de campo o en el formato de error.
  - la creación de personaje envía rasgos vacíos: el catálogo real de rasgos del
    proveedor no está modelado, y el identificador se puede pegar a mano.
  - un vídeo grande se genera y se guarda, pero **no se puede previsualizar**
    por el tope de 20 MB del IPC. Es la limitación ya documentada.
- Siguiente paso exacto: cliente de sincronización.

### 2026-09-01 19:30 — Claude — memoria acumulativa en conversaciones privadas

- Problema: cada turno reenviaba el hilo entero. Con veinte turnos eso
  multiplica coste y latencia y acaba chocando con el límite de contexto.
- **No inventé un formato nuevo.** `conversationMemorySchema`,
  `CONVERSATION_MEMORY_INSTRUCTION` y `parseConversationMemoryResponse` ya
  existían para las conversaciones normales. `vaultMemoryPayloadSchema` pasa a
  envolver ese mismo esquema: dos formas de memoria según dónde viva sería
  garantizar que divergen, y obligaría a escribir dos veces el prompt.
- Archivos creados: `packages/shared/src/vault-prompt.ts` y su prueba.
- Archivos modificados: `vault-payloads.ts`, `conversation-store.ts`
  (`latestMemory`), `main/ipc/handlers.ts`.
- `buildVaultPrompt` es **puro** y vive en shared: sin disco, sin red, sin
  reloj. Así cada caso límite se prueba sin montar una bóveda, que es justo
  donde se esconden los errores de este tipo de código.
- Decisiones con motivo:
  - **8 turnos recientes** literales; lo anterior va en la memoria. Deja ver el
    hilo inmediato —a qué se refiere el usuario cuando dice «eso»— sin
    arrastrarlo todo;
  - si se omiten turnos y **todavía no hay memoria**, se avisa al modelo
    explícitamente. Un modelo que no sabe que le falta contexto se inventa la
    parte que falta con toda naturalidad;
  - **si un turno no aporta memoria válida se conserva la anterior** (`D-019`).
    `latestMemory` busca hacia atrás y devuelve la primera válida: devolver null
    porque el último turno falló sería olvidar la conversación por un tropiezo;
  - la memoria viaja **dentro** de la respuesta y se separa antes de guardar: el
    turno guarda sólo el texto visible, sin el bloque técnico;
  - memoria, turnos y mensaje van marcados como **DATOS**, igual que en el
    prompt de tareas. No elimina la inyección de prompt, la encuadra.
- Medido en prueba: con 40 turnos de 2.000 caracteres, el prompt con memoria
  ocupa **menos de un tercio** del hilo entero.
- Comandos: `npm run check` → **exit 0**; 112 archivos, 1.953 superadas.
- Límite: la memoria la produce el propio modelo. Un modelo que ignore la
  instrucción no la generará, y entonces se conserva la anterior — correcto,
  pero significa que la calidad de la memoria depende del proveedor.
- Siguiente paso exacto: cablear la generación de imagen.

### 2026-09-01 17:50 — Claude — medios conectados a la interfaz

- Estado anterior: `F9.16` local implementado pero sin nadie que lo llamara.
- Objetivo: adjuntar y ver imágenes y vídeos dentro de una conversación privada.
- Archivos modificados: `shared/channels.ts`, `shared/ipc.ts`,
  `preload/index.ts`, `main/ipc/handlers.ts`, `main/index.ts`,
  `renderer/useVault.ts`, `renderer/pages/Vault.tsx`, `renderer/styles.css`.
- **La ruta del archivo la elige el usuario en un diálogo nativo del proceso
  principal.** El renderer no propone ninguna. Si pudiera, tendría una vía para
  leer cualquier archivo del equipo a través de Luxy.
- **Los bytes descifrados no se guardan en el estado del renderer.** Se piden al
  abrir y se sueltan al cerrar. Mantener imágenes descifradas en memoria las
  dejaría vivas después de cerrar la bóveda, que es justo lo contrario de lo que
  hace cerrarla.
- **Tope de previsualización: 20 MB.** Los bytes cruzan el IPC como base64, que
  infla un 33%; un vídeo de cientos de megas por ese camino congela la ventana.
  Por encima del tope se devuelve el tipo pero no el contenido, y la interfaz
  dice por qué: *«el archivo está guardado y cifrado; falta la parte que
  reproduce vídeo sin descifrarlo entero en memoria»*. Prefiero un aviso honesto
  a una previsualización que cuelga la aplicación.
- Borrar una conversación ahora borra **primero los medios** y después la
  conversación. Si sólo se borrara la conversación, sus archivos cifrados
  quedarían ocupando disco sin nada que los referenciara.
- Un detalle que corrigió el lint y mejoró el código: estaba partiendo la ruta
  con una expresión regular para sacar el nombre del archivo. `basename` de
  `node:path` hace eso mismo sin regex y sin errores de escape.
- Comandos ejecutados:
  - `npm run check` → **exit 0**; 111 archivos, 1.941 superadas, 9 omitidas.
- Riesgos o límites:
  - **sin confirmación manual**: no se ha adjuntado ni visto un medio real.
  - las pruebas cubren el almacén (17) y el contrato; la interfaz de medios no
    tiene pruebas propias, igual que el resto del renderer.
  - el vídeo grande sigue sin poder verse. Es la misma limitación de antes,
    ahora al menos **visible para el usuario** en vez de silenciosa.
  - no hay generación de medios: esto adjunta archivos que ya tienes.
- Estado nuevo: medios conectados de extremo a extremo en local.
- Siguiente paso exacto: el cliente de sincronización que use los endpoints de
  `F9.15`, o `F9.12` (documentación de privacidad).

### 2026-09-01 17:40 — Claude — F9.16, almacén de medios cifrados

- Estado anterior: `F9.6` y `F9.15` implementados. Daniel pidió cerrar primero
  el camino de medios y dejar la subida para después.
- Archivos creados: `apps/desktop/src/main/vault/blob-store.ts`,
  `media-store.ts` y `media-store.test.ts`.
- Alcance elegido: **local y cifrado ahora, con la interfaz lista para el
  almacén remoto**. `BlobStore` tiene hoy una sola implementación, la de disco.
  La remota subirá exactamente estos mismos bytes; que el contenido ya viaje
  cifrado es lo que convierte esa segunda implementación en un cambio de
  transporte y no en un rediseño.
- Separación de responsabilidades, y por qué: `blob-store.ts` guarda bytes y
  **no cifra**. Si cifrara, habría dos sitios decidiendo cómo se protege un
  archivo y acabarían discrepando. El cifrado vive sólo en `private-store.ts`.
- **El orden de escritura importa y está escrito en el código**: primero los
  bytes, después el registro. Si falla a medias queda un archivo huérfano
  —recuperable con una limpieza— en vez de un registro que apunta a algo que no
  existe, que es un error que sólo aparece meses después al abrir la imagen.
- Decisiones de opacidad, todas con prueba:
  - **todo se guarda con extensión `.bin`**, también los vídeos. Un `.mp4` junto
    a un `.png` ya diría que hay vídeo, y el explorador de Windows generaría
    miniaturas de ambos;
  - el nombre es la clave opaca de 32 hex, nunca el identificador de
    conversación ni el nombre original;
  - el índice no revela tipo, nombre, prompt ni personaje: todo va cifrado;
  - la miniatura ocupa su propio archivo, igual de opaco y con su propia
    subclave.
- **Nunca se escribe una copia sin cifrar a disco, ni siquiera temporal.** Los
  bytes descifrados se devuelven en memoria. Un temporal descifrado es
  exactamente la fuga que la bóveda evita, y además sobrevive a un cierre
  inesperado.
- Borrar una conversación se lleva **los bytes**, no sólo el índice. Sin eso
  quedarían archivos cifrados ocupando disco para siempre, sin nada que los
  referenciara y sin forma de saber a qué pertenecían. Hay prueba que cuenta los
  archivos antes y después.
- Comandos ejecutados:
  - `npx vitest run apps/desktop/src/main/vault/media-store.test.ts` → **17/17**.
  - `npm run check` → **exit 0**; 111 archivos, 1.941 superadas, 9 omitidas.
- Riesgos o límites:
  - **sin conectar todavía**: no hay IPC ni interfaz para añadir o ver un medio.
    El almacén funciona y está probado, pero nadie lo llama.
  - **la implementación remota no existe**. Sólo la local. Sincronizar medios
    entre equipos sigue pendiente.
  - **vídeo largo**: devolver los bytes en memoria vale para una imagen, no para
    un vídeo de cientos de megas. Reproducirlo sin escribirlo a disco exigirá un
    protocolo propio de Electron que sirva el flujo descifrado. Queda anotado
    como trabajo aparte, no resuelto.
- Estado nuevo: `F9.16` **implemented** en su parte local.
- Siguiente paso exacto: IPC e interfaz para adjuntar y ver medios en una
  conversación privada; después, el cliente de sincronización.

### 2026-09-01 17:32 — Claude — F9.6 y F9.15, migración y endpoints de sincronización

- **El problema de fondo que había que resolver primero**: ¿de quién es un
  registro privado? La única identidad de Luxy es el token de máquina, y con eso
  los registros de un portátil no serían visibles desde el de sobremesa. Sin
  resolverlo, «sincronización» no significa nada.
- Solución: **`vault_id`**, derivado de la llave maestra con HKDF
  (`deriveVaultId`). Dos equipos que abren la misma bóveda obtienen el mismo
  valor sin coordinarse, y como HKDF no se invierte el servidor puede guardarlo
  sin aprender nada de la llave. No hace falta inventar cuentas de usuario, así
  que no toca `D-001`.
- **Límite escrito en la propia migración para que no se olvide**: el `vault_id`
  **agrupa, no autoriza**. Quien autoriza sigue siendo el token de máquina. Una
  máquina con token válido podría pedir los registros de cualquier `vault_id`
  que conozca; no podría descifrarlos, pero los tendría. Es aceptable mientras
  valga `D-001` (un solo usuario). Si algún día entra `F9.10`, hay que revisarlo
  **antes** de abrirlo a nadie más.
- `F9.6` — migración `0007_luxy_vault.sql`:
  - tres tablas: `vault_records`, `vault_media`, `vault_conversations`;
  - **el enum `luxy_job_status` no se toca**, con prueba que lo verifica
    prohibiendo modificarlo y no nombrarlo, porque el comentario que explica por
    qué no se toca es justo lo que hay que conservar;
  - idempotencia por vault, conversación y secuencia, mismo patrón que los
    eventos de trabajo: reenviar un lote tras un corte de red no duplica. Sin
    esa garantía, la única opción segura sería no reintentar;
  - borrado en cascada: sin él, borrar una conversación dejaría ciphertext
    huérfano ocupando espacio para siempre;
  - RLS activo **y forzado** en las tres, como `machine_tokens`. Ninguna
    política: sin políticas y con RLS, nadie que no sea `service_role` ve una
    fila;
  - `vault_conversations` **no tiene columna de título**: va cifrado dentro de
    cada turno. Prueba nueva que falla si alguien añade `title`, `prompt`,
    `mime_type`, `output_url` o `summary` a la migración de bóveda;
  - un fallo mío corregido antes de cerrar: el trigger usaba `new` también en
    `DELETE`, donde es nulo. Ahora distingue por `tg_op`.
- `F9.15` — endpoints y repositorio:
  - cuatro rutas bajo `/api/vault`, todas con autenticación de máquina;
  - **el gateway ejecuta `assertNoPlaintextLeak` sobre cada registro** antes de
    guardarlo. El escritorio ya lo comprueba, pero un servidor que confía en que
    el cliente hizo los deberes acaba guardando lo que no debe el día que
    alguien cambia el cliente. Mismo razonamiento por el que el agente revalida
    las aprobaciones;
  - el log de subida registra la bóveda y cuántos registros, **nunca** el
    identificador de conversación ni nada del contenido;
  - añadidos `delete()` y `gte()` al cliente de Supabase, que no los tenía.
- Comandos ejecutados: `npm run check` → **exit 0**; 110 archivos, 1.924
  superadas, 9 omitidas.
- Riesgos o límites:
  - **la migración NO se ha ejecutado** contra ningún Postgres. Es el riesgo
    conocido nº3 del proyecto y `0007` lo hereda entero.
  - las pruebas del gateway verifican el **contrato**, no los manejadores de
    extremo a extremo, porque van envueltos en `withMachineAuth`. Queda sin
    verificar que la idempotencia y la cascada funcionen de verdad. Está escrito
    en la cabecera del archivo de pruebas.
  - **el escritorio todavía no sincroniza**: los endpoints existen y nadie los
    llama.
- Estado nuevo: `F9.6` y `F9.15` **implemented**, sin ejecución real.
- Siguiente paso exacto: el cliente de sincronización en el escritorio, o
  `F9.16` si se prefiere cerrar antes el camino de medios.

### 2026-09-01 17:15 — Claude — sincronización documental atrasada

- Motivo: Daniel preguntó si todo el plan seguía documentado. Al comprobarlo,
  **no del todo**.
- Estado encontrado:
  - `MASTER-PLAN.md`: al día, las 18 filas correctas.
  - `CHANGELOG-WORK.md` y `TEST-RESULTS.md`: al día, con entrada por cada paso.
  - **`CURRENT-TASK.md`: se había quedado en `F9.5`.** Le faltaban `F9.13`,
    `F9.14`, `F9.8`, `F9.17`, el bloqueo automático configurable y el relleno.
    Su «siguiente paso exacto» decía «decisión de Daniel entre dos órdenes
    válidos», cierto cinco pasos atrás.
  - **`DECISIONS.md`: le faltaban tres decisiones** que sólo vivían en el
    changelog.
- Por qué importa: `CURRENT-TASK.md` es el archivo que lee otra IA para saber
  dónde estamos. Si Codex cogiera el relevo ahora, creería que lo último cerrado
  fue `F9.5` y que el siguiente paso es una decisión que Daniel ya tomó.
- Causa: mantuve `CURRENT-TASK` al día en `F9.1`–`F9.5`, y al acelerar el ritmo
  empecé a actualizar sólo `MASTER-PLAN`, `CHANGELOG` y `TEST-RESULTS`. El
  archivo cuya función es la coordinación es justo el que se degrada cuando uno
  va con la cabeza metida en el código.
- Archivos modificados: `CURRENT-TASK.md` (estado real de los diez pasos y
  siguiente paso exacto), `DECISIONS.md` (`D-042`, `D-043`, `D-044`).
- Decisiones registradas, elegidas porque son las que alguien «arreglaría» sin
  saber por qué estaban así:
  - **`D-042`**: el contenido privado se pide sondeando, nunca por callback.
    Si un proveedor exigiera callback, la respuesta no es enrutarlo por el
    gateway: es no usar ese proveedor para contenido privado.
  - **`D-043`**: una conversación privada no tiene streaming. El coste es
    visible y se aceptó a cambio de que el registro de eventos no pueda ser una
    copia de la conversación. Recuperarlo exige un canal aparte, no «activar»
    `provider_output`.
  - **`D-044`**: el contenido se rellena para que su tamaño no lo delate, con
    los números medidos del archivo real de Daniel.
- `npm run check` → **exit 0**; 109 archivos, 1.910 superadas, 9 omitidas.
- Estado nuevo: documentación de continuidad sincronizada. Sin cambios de código.
- Siguiente paso exacto: `F9.6` (migración) y luego `F9.15` (endpoints), que es
  lo que convierte el almacén local en sincronización real.

### 2026-09-01 17:05 — Claude — F9.8, higiene de caminos laterales

- Estado anterior: `F9.17` implementado. `F9.8` era el único paso marcado como
  **condición dura antes de usar la bóveda con contenido real**.
- Enfoque: auditar por dónde puede escaparse el contenido en vez de suponerlo.
  El contenido cifrado no se filtra por el cifrado; se filtra por un registro,
  una notificación o un volcado de fallo.
- **Fuga 1 — herramientas de desarrollo abiertas en producción.** `devTools` no
  estaba configurado, y su valor por defecto es `true`. Con la bóveda abierta el
  renderer tiene conversaciones **descifradas** en memoria, así que cualquiera
  que pulsase Ctrl+Shift+I en la aplicación instalada podía leerlas **sin la
  contraseña**. Es exactamente el escenario que la bóveda existe para impedir.
  Ahora `devTools: options.isDev`.
- **Fuga 2 — volcados de fallo.** Chromium escribe minidumps aunque no se active
  el informador de fallos, y un volcado del renderer contiene su memoria: con la
  bóveda abierta, conversaciones descifradas en un `.dmp` sin cifrar. Ahora se
  redirigen a `%APPDATA%\Luxy\crash`, bajo la cuenta del usuario. Y se deja
  escrito por qué **no** se llama a `crashReporter.start()`: sin él no se sube
  nada a ningún servidor, y un volcado que viajase sería contenido privado
  saliendo del equipo.
- **Fuga 3 — corrector ortográfico.** Ya estaba desactivado, pero sin explicar
  por qué. Documentado: manda palabras a un servicio de Google y mantiene un
  diccionario del usuario en disco. Con la bóveda abierta eso sería texto
  privado saliendo por un camino que nadie mira.
- **Comprobado y ya correcto, sin cambios**: un turno privado no dispara
  notificaciones de Windows. `onAgentEvent` sólo notifica en `job.completed`,
  `job.failed`, `approval.pending` y `agent.error`, y `host-entry` sólo emite
  `job.phase` y `job.warning` para un turno privado. Era correcto por
  construcción, no por casualidad, pero no había nada que lo fijara: añadido
  `local-turn-privacy.test.ts` para que un evento nuevo no lo rompa en silencio.
- **Comprobado y ya correcto**: `describeError()` aplica `redact()` a todo
  mensaje de error antes de registrarlo (`logger.ts:113`).
- Comandos ejecutados:
  - `npm run check` → **exit 0**; 109 archivos, 1.910 superadas, 9 omitidas.
- Riesgos o límites que quedan y se documentan sin suavizar:
  - un volcado de fallo del renderer **sigue pudiendo** contener texto
    descifrado si ocurre con la bóveda abierta. Se acota dónde cae y se impide
    que salga del equipo; no se puede impedir que se escriba.
  - la memoria del proceso sigue siendo legible para quien tenga depurador y la
    misma cuenta de Windows. Es el límite de DPAPI, ya documentado.
  - `wipe()` reduce la ventana, no la elimina: V8 pudo copiar el buffer antes.
- Estado nuevo: `F9.8` **done**. Con esto se levanta la condición que bloqueaba
  usar la bóveda con contenido real.
- Siguiente paso exacto: `F9.15` y `F9.16` (sincronización), o cablear `F9.17`.

### 2026-09-01 16:52 — Claude — F9.17, adaptador de Xavira

- Estado anterior: `F9.14` cerrado y confirmado a mano.
- Objetivo: el adaptador de la API de imagen y vídeo. Última pieza del camino
  crítico hasta la primera imagen privada.
- Archivos creados: `apps/agent/src/providers/xavira.ts` y su prueba.
- Contrato implementado, verificado en su documentación pública el 2026-09-01:
  `POST /v1/characters`, `POST /v1/images:generate` (201 con `output_url` o 202
  con `poll_url`), `POST /v1/videos:generate` (202 siempre),
  `GET /v1/generations/:id`.
- **Se usa sondeo y NO `callback_url`, aunque la API lo ofrezca.** Un callback
  exigiría una URL pública donde recibir el resultado, y la única que tiene Luxy
  es el Worker: el contenido pasaría por el gateway, que es exactamente lo que
  la bóveda existe para impedir. Hay prueba que verifica que la petición de
  vídeo **nunca** incluye `callback_url`. Es la misma razón por la que el agente
  sondea la cola en vez de exponer un puerto (`docs/decisions/0001`).
- El sondeo sube el intervalo de forma exponencial: sondear cada 500 ms un vídeo
  que tarda tres minutos son cientos de peticiones inútiles y un 429 asegurado.
- **Una fuga real que encontró una prueba**: `redact()` sólo tapa los secretos
  registrados, y esta clave llega por parámetro sin pasar por el registro.
  Algunas APIs repiten la clave recibida en el cuerpo del error, así que un 400
  podía acabar escribiéndola en el archivo de registro. Añadido `stripKey()`,
  que se aplica **antes** de `redact()`. La prueba que lo detectó se conserva.
- Otras decisiones con motivo:
  - toda respuesta se valida con Zod, aunque venga de un proveedor de pago: una
    respuesta con otra forma debe fallar aquí y no tres capas más abajo;
  - la descarga exige **HTTPS**: una URL `http` sería contenido privado viajando
    en claro por la red;
  - el identificador se escapa en la ruta, porque uno con barra saltaría a otra
    ruta de la API. Hay prueba;
  - los errores traen una pista según el código: 401 clave, 402 sin créditos,
    429 demasiadas peticiones.
- El adaptador **no cifra ni escribe en disco**: pide, espera y devuelve bytes.
  Quien los reciba decide qué hacer con ellos.
- Comandos ejecutados:
  - `npx vitest run apps/agent/src/providers/xavira.test.ts` → **22/22**.
  - `npm run check` → **exit 0**; 108 archivos, 1.905 superadas, 9 omitidas.
- Riesgos o límites:
  - **Ninguna llamada real.** El contrato viene de la documentación pública, no
    de haberlo ejecutado. La primera llamada de verdad puede revelar diferencias.
  - **Todavía no está conectado.** Falta el mensaje de host que pida un medio,
    el guardado cifrado del resultado y la interfaz. Eso es lo siguiente.
- Estado nuevo: `F9.17` **implemented**, sin verificación contra la API real.
- Siguiente paso exacto: conectar el adaptador al camino privado — generar,
  descargar, cifrar con `sealMedia` y mostrarlo.

### 2026-09-01 16:45 — Claude — F9.14 confirmado y relleno contra la fuga de longitud

- **`F9.14` confirmado manualmente por Daniel.** Pegó el contenido real de
  `vault/conversations/<uuid>.jsonl` tras dos intercambios. Comprobado sobre ese
  archivo:
  - no aparece el texto, ni el título, ni el proveedor, ni el modelo;
  - los cuatro nonces son **distintos** (repetir un nonce en GCM es catastrófico);
  - los cuatro textos cifrados son distintos.
  Pasa de `implemented` a `done`.
- **Fuga encontrada al medir ese archivo real**: AES-GCM no rellena, así que el
  tamaño del sobre revela el del mensaje. Medido: 204, 223, 200 y 306 bytes,
  es decir ~38, ~57, ~34 y ~140 caracteres. Con eso se reconstruye la **forma**
  de una conversación —pregunta corta, respuesta larga— sin descifrar nada. En
  un historial de meses, esa forma dice bastante.
- Arreglado con `packages/vault-crypto/src/padding.ts`: el contenido se rellena
  a múltiplos de 256 bytes antes de sellarse. Dos mensajes de 30 y 200
  caracteres producen ahora sobres **idénticos en tamaño**, y hay prueba que lo
  comprueba comparando longitudes.
- Formato: `'LXP1' + longitud real (4 bytes BE) + datos + ceros`. La marca al
  principio permite distinguir contenido rellenado del anterior, así que **las
  conversaciones que Daniel ya creó se siguen abriendo**: `unpad` devuelve tal
  cual lo que no lleva marca. Hay prueba de esa compatibilidad.
- Elección del bloque: 256 bytes esconde la diferencia entre un «hola» y un
  párrafo, que es donde más se nota, y el coste nunca supera un bloque por
  mensaje, ni siquiera en uno de 100.000 caracteres. Hay prueba de las dos cosas.
- **Fuga que NO se arregla y queda documentada**: las marcas de tiempo van en
  claro (`14:33:21`, `14:33:29`…), así que se ve el ritmo de uso y cuánto tardó
  el modelo. Redondearlas no serviría de mucho: la fecha del propio archivo la
  revela igual.
- El relleno se aplica sólo a `sealText`, es decir a texto: turnos, memoria y
  metadatos de medios. El tamaño de un blob de imagen o vídeo ya es visible
  aparte, en `byteSize`, y ocultarlo es una decisión distinta y más cara.
- Comandos ejecutados:
  - `npx vitest run packages/vault-crypto` → **91/91**.
  - `npm run check` → **exit 0**; 107 archivos, 1.883 superadas, 9 omitidas.
- Estado nuevo: `F9.14` **done, confirmado manualmente**.
- Siguiente paso exacto: `F9.17`, adaptador de Xavira.

### 2026-09-01 16:30 — Claude — F9.14, conversaciones privadas de extremo a extremo

- Estado anterior: `F9.13` cerrado y confirmado a mano.
- Objetivo: unir la pantalla con el ejecutor. Escribes, el agente responde, y
  la conversación se guarda cifrada.
- Archivos creados: `apps/desktop/src/main/vault/conversation-store.ts` y su
  prueba.
- Archivos modificados: `apps/agent/src/runtime/host-entry.ts`,
  `apps/desktop/src/main/agent-controller.ts`, `shared/channels.ts`,
  `shared/ipc.ts`, `preload/index.ts`, `main/ipc/handlers.ts`, `main/index.ts`,
  `renderer/useVault.ts`, `renderer/pages/Vault.tsx`, `renderer/App.tsx`,
  `renderer/styles.css`.
- **Decisión de privacidad del progreso**: sólo se reenvían eventos de tipo
  `phase` y `warning`. `provider_output` lleva **texto del modelo**, y
  reenviarlo como evento lo metería en un camino que puede acabar en un log. El
  texto vuelve aparte, en la respuesta `local_turn`, que no pasa por eventos.
  Precio: no hay respuesta en streaming en una conversación privada.
- `pendingTurns` va aparte de `pending` en el controlador porque la respuesta de
  un turno no es un `ack`: lleva el texto. Timeout propio de 30 minutos, porque
  el de 30 segundos de las órdenes normales cortaría a media respuesta.
- **Almacén local cifrado**: un archivo por conversación en `vault/conversations`,
  formato JSON por líneas. Añadir un turno es escribir una línea al final, sin
  releer ni reescribir una conversación de mil mensajes. Una línea corrupta se
  salta y el resto se conserva; hay prueba que simula un corte a media escritura.
- El nombre del archivo es el **uuid**, nunca el título: `%APPDATA%` no puede
  revelar de qué hablas. Y el identificador se valida contra un uuid antes de
  construir la ruta, así que `../fuera` no es un nombre aceptable.
- Los registros que escribe son **exactamente** los que `F9.15` subirá al
  gateway. No es trabajo que se tire después.
- Al cerrarse la bóveda, el renderer descarta todo lo descifrado que tuviera en
  memoria: lista, turnos y conversación abierta. No se oculta, deja de existir.
- Comandos ejecutados:
  - `npx vitest run apps/desktop/src/main/vault/conversation-store.test.ts` →
    **14/14**.
  - `npm run check` → **exit 0**; 106 archivos, 1.874 superadas, 9 omitidas.
- Riesgos o límites:
  - **Sin confirmación manual.** No se ha probado una conversación real.
  - No hay streaming, por la decisión de privacidad de arriba.
  - La actividad sigue contándose al usar la bóveda criptográficamente; ahora
    leer una conversación **sí** cuenta, porque descifra. Queda resuelto de
    hecho, aunque no por un cambio explícito.
  - Sigue sin sincronizar: es almacenamiento local. Falta `F9.15` y `F9.16`.
- Estado nuevo: `F9.14` **implemented**, pendiente de prueba manual.
- Siguiente paso exacto: que Daniel pruebe una conversación privada real.
  Después, `F9.17` (adaptador de Xavira) para llegar a la primera imagen.

### 2026-09-01 16:20 — Claude — F9.13 confirmado a mano y bloqueo automático configurable

- **`F9.13` confirmado manualmente por Daniel.** Captura: sección Privado,
  bóveda abierta, estado, cuenta atrás y ajustes. Pasa de `implemented` a
  `done`. Es la primera vez que este código se ejecuta de verdad.
- Un fallo mío al indicarle cómo arrancar: le di `npm run desktop:dev` y
  PowerShell lo rechazó por su política de ejecución. **Ya estaba documentado**
  en `docs/ARRANQUE-ORDENADOR-NUEVO.md`, trampa nº 2: en PowerShell hay que usar
  `npm.cmd`. `CLAUDE.md` manda leer ese archivo cuando el equipo es un clon
  nuevo, y yo sabía que lo era. No hubo que cambiar nada del sistema.
- Daniel preguntó dos cosas que destaparon un problema real:
  1. Leyó «se cerrará sola en 2 min» como si el límite fuese 2 minutos. Era el
     tiempo **restante** de 5. La interfaz no distinguía una cosa de otra.
  2. Preguntó qué implica «Recordar en este equipo». Al explicarlo quedó claro
     que ese ajuste y el bloqueo automático **se contradicen** y la pantalla no
     lo decía.
- Además, los 5 minutos eran una constante que elegí yo. No hay ninguna razón
  para que lo decida quien escribe el código.
- Cambios:
  - `AUTO_LOCK_MINUTES` como **lista cerrada** (1, 5, 15, 30, 60, 240, 0). No es
    un entero libre porque el valor llega del renderer: uno arbitrario dejaría
    pedir un cierre cada 50 ms y volver la bóveda inservible.
  - el ajuste vive en `vault.json`, en `settings`, y es **opcional** para que
    una bóveda creada antes de que existiera el campo se siga abriendo.
  - `setAutoLockMinutes()` exige la bóveda **abierta**: si no, cualquiera que se
    siente delante podría desactivarlo y dejarla abierta para la próxima vez.
  - `0` = no cerrarla sola, con aviso explícito en pantalla.
  - aviso nuevo cuando el desbloqueo rápido está activo **y** hay cierre
    automático: reabrir es un clic, así que el cierre protege mucho menos.
  - el texto del desbloqueo rápido ahora dice también de qué **sí** protege:
    otra cuenta de Windows y que alguien copie el archivo a otro ordenador.
  - `status()` expone `autoLockMinutes` en vez de `autoLockMs`, para que la
    interfaz no tenga que dividir ni redondear.
- Límite que sigue abierto y conviene no perder de vista: la actividad se cuenta
  al **usar la bóveda criptográficamente**, no al mover el ratón. Hoy no se nota
  porque no hay nada que descifrar, pero con conversaciones reales leer una
  larga sin escribir podría cerrarla a media lectura. Se resolverá en `F9.14`,
  cuando exista actividad real que contar.
- Comandos ejecutados:
  - `npx vitest run apps/desktop/src/main/vault` → **62/62**.
  - `npm run check` → **exit 0**; 105 archivos, 1.860 superadas, 9 omitidas.
- Estado nuevo: `F9.13` **done, confirmado manualmente**.
- Siguiente paso exacto: `F9.14`.

### 2026-09-01 15:50 — Claude — F9.13, interfaz de la bóveda

- Estado anterior: `F9.5` cerrado; plan corregido con `F9.13`–`F9.17`.
- Objetivo: cerrar el hueco que motivó la corrección del plan. La bóveda deja
  de existir sólo por debajo y se puede crear, abrir, cerrar y configurar.
- Archivos creados: `apps/desktop/src/renderer/useVault.ts`,
  `pages/Vault.tsx`, `useVault.test.ts`.
- Archivos modificados: `shared/ipc.ts` (`LuxyBridge`), `preload/index.ts`,
  `renderer/App.tsx` (sección «Privado»), `renderer/styles.css`.
- Cuatro estados de pantalla, y la regla que los ordena: **con la bóveda
  cerrada no se muestra nada de su contenido**. Ni títulos, ni recuentos, ni
  «tu última conversación fue el martes». No es que se oculte: el renderer no
  lo tiene, porque el proceso principal no puede descifrarlo sin la llave.
- El indicador de la barra de navegación es un punto lleno o vacío, **nunca un
  recuento**. Un número ya diría cuántas conversaciones privadas hay.
- La clave de recuperación tiene su propia pantalla, con casilla de
  confirmación obligatoria antes de continuar, porque se muestra una sola vez
  y no se guarda en ningún sitio. Estilo propio (`.vault-key`): grande,
  monoespaciada y `user-select: all`, para copiarla de un tirón sin errores.
- El renderer no guarda material criptográfico en ningún momento. La contraseña
  vive lo justo para cruzar el IPC y se limpia del estado en cuanto se usa.
- Un detalle que verifiqué en vez de suponer: comprobé qué clases CSS existen de
  verdad antes de usarlas. `prose`, `code` y `btn--ghost` **no existían**;
  usé `btn--quiet` y `mono`, que sí, y añadí una única regla nueva para la
  clave de recuperación.
- Comandos ejecutados:
  - `npx vitest run apps/desktop/src/renderer/useVault.test.ts` → **10/10**.
  - `npm run check` → **exit 0**; 105 archivos, 1.855 superadas, 9 omitidas.
- Riesgos o límites: **no verificado a mano**. Está implementado y con pruebas
  de contrato y de formato, pero no se ha abierto Luxy para verlo. Las pruebas
  cubren la lógica, no el aspecto ni el flujo real de clics.
  La pantalla dice explícitamente que todavía no hay conversaciones privadas:
  falta `F9.14` para conectarla con el ejecutor.
- Estado nuevo: `F9.13` **done, sin confirmación manual**.
- Siguiente paso exacto: `F9.14`, que el proceso principal envíe
  `run_local_turn` al agente y muestre el progreso.

### 2026-09-01 15:40 — Claude — corrección del plan de la Fase 9

- Motivo: Daniel preguntó si el hueco de interfaz que yo repetía al cerrar cada
  paso estaba planeado. **No lo estaba.** Al revisarlo, no faltaba una fila:
  faltaban las cuatro capas que **consumen** la bóveda.
- Faltaban: interfaz en Studio, envío de `run_local_turn` desde el proceso
  principal, endpoints del gateway, cliente de almacén de objetos y adaptador
  del proveedor de imagen/vídeo.
- Consecuencia concreta del defecto: con el plan anterior se podían completar
  `F9.6`–`F9.12` **enteros** y seguir sin poder abrir la bóveda ni generar una
  imagen. El plan no llegaba al objetivo declarado.
- Causa: el plan se escribió de dentro hacia fuera, desde el núcleo
  criptográfico, y cada paso era «la siguiente capa que el anterior habilita».
  Todo lo que quedaba al otro lado de esa frontera se quedó sin ID. La señal
  estaba a la vista —«ninguna pantalla lo usa» aparece al cierre de `F9.3`,
  `F9.4` y `F9.5`— y la traté como nota al pie en vez de como lo que era.
- Archivos modificados: `MASTER-PLAN.md` (cinco pasos nuevos, `F9.13`–`F9.17`,
  nota de corrección y camino crítico explícito), `CURRENT-TASK.md`.
- Los IDs ya cerrados **no se renumeran**: aparecen en commits y en entradas
  anteriores del changelog, que no se reescriben.
- Cambio de orden: el camino hasta la primera imagen privada **no es el orden
  numérico**. Es `F9.13` → `F9.14` → `F9.17` (imagen privada sólo local), y
  después `F9.6` → `F9.15` → `F9.16` (además sincronizada).
- `F9.8` (higiene de logs, cachés y miniaturas) no bloquea ese camino, pero debe
  cerrarse **antes de usar la bóveda con contenido real**: es el paso que evita
  que lo cifrado con cuidado aparezca en claro en un log o en una caché.
- Efecto en la estimación: la que di antes se calculó sobre un plan al que le
  faltaban cuatro piezas, así que **era demasiado baja**. Corregida.
- Sin cambios de código. Sin pruebas nuevas.
- Siguiente paso exacto: sin cambios respecto a lo acordado — `F9.6` si se sigue
  el orden numérico, o `F9.13` si se prioriza llegar antes a una imagen real.

### 2026-09-01 15:25 — Claude — F9.5, turno privado sin cola

- Estado anterior: `F9.4` cerrado y commiteado (`cd4dd21`).
- Objetivo: que un turno privado se ejecute en la máquina local **sin pasar por
  la cola de Supabase**. Era el cambio estructural del bloque: hasta ahora el
  agente sólo recibía trabajo reclamándolo del gateway.
- Archivos creados: `apps/agent/src/local-turn.ts` y `local-turn.test.ts`.
- Archivos modificados: `packages/shared/src/host-protocol.ts`
  (`run_local_turn`, `cancel_local_turn`, respuesta `local_turn`),
  `apps/agent/src/agent.ts` (`runPrivateTurn`),
  `apps/agent/src/runtime/host.ts` (`runLocalTurn`, `cancelLocalTurn`).
- Cómo se hizo, y por qué así: en vez de escribir un segundo ejecutor, se
  construye un **trabajo sintético** y se pasa por `runJob`, el de siempre. Se
  marca con `studioMode: 'conversation'`, que es la etiqueta que ya activa el
  camino de sólo lectura — sin worktree, sin herramientas de escritura, sin
  comprobaciones en el anfitrión. Un turno privado no debe poder tocar archivos,
  y así hereda esa garantía en vez de reimplementarla.
- El aislamiento se consigue no dando las tres piezas que hablan con el gateway:
  - `emit` va sólo a quien llama, no a la `EventQueue`, así que no existe el
    camino por el que un evento acabaría en Supabase;
  - el resultado se devuelve, no se persiste con `outcomes`;
  - `downloadAttachment` lanza `LocalTurnIsolationError`. Es deliberadamente
    ruidoso: si esa rama se ejecuta alguna vez, alguien rompió el aislamiento
    sin darse cuenta, y es mejor que falle a que suba el contenido en silencio.
- **La prueba que sostiene todo el bloque**: espía `globalThis.fetch` durante un
  turno completo y verifica **cero llamadas**. También con proveedor ausente y
  con proyecto inexistente, que son los caminos de error.
- Lo que se pierde y queda documentado en el propio archivo: no hay lease, no
  hay reintento tras un corte y no hay historial en el servidor. Si Luxy se
  cierra a media respuesta, esa respuesta se pierde. Es el precio de que nadie
  más la vea.
- Un fallo mío que encontró la suite: el proveedor falso devolvía `text` en vez
  de `finalText`, el campo real de `ProviderRunResult`. El turno fallaba con
  «Cannot read properties of undefined (reading 'trim')». Corregida la prueba,
  no el código; el comentario del archivo explica el campo correcto para que no
  se repita.
- Comandos ejecutados:
  - `npx vitest run apps/agent/src/local-turn.test.ts` → **12/12**.
  - `npm run check` → **exit 0**; 104 archivos, 1.845 superadas, 9 omitidas.
- Riesgos o límites: `runLocalTurn` exige el agente **en marcha**, porque los
  proveedores se construyen al arrancar. El proceso principal de Electron
  todavía **no envía** estas peticiones: el canal existe en el protocolo y el
  host lo atiende, pero nadie lo llama aún.
- Estado nuevo: `F9.5` **done**.
- Siguiente paso exacto: `F9.6`, migración con las columnas de ciphertext. El
  enum `luxy_job_status` no se toca.

### 2026-09-01 15:12 — Claude — F9.4, cifrado en el cliente

- Estado anterior: `F9.3` cerrado y commiteado (`883e098`).
- Objetivo: la frontera por la que sale todo lo privado. Contenido en claro
  entra, registros que el gateway puede almacenar salen.
- Archivos creados: `packages/vault-crypto/src/blob.ts` y `blob.test.ts`;
  `packages/shared/src/vault-payloads.ts`;
  `apps/desktop/src/main/vault/private-store.ts` y `private-store.test.ts`.
- Archivos modificados: los dos `index.ts` de exportación.
- **Sobre binario nuevo.** El sobre JSON usa base64, que infla un 33%. Da igual
  en un mensaje; en un vídeo de 50 MB son 17 MB de más en disco, en la subida y
  en la descarga. `sealBlob`/`openBlob` devuelven bytes crudos con cabecera de
  13 bytes y etiqueta de 16: coste fijo de 29 bytes en vez de un porcentaje.
  Verificado con 100 KB → 100.029 bytes.
  El propósito **no** se guarda en el blob; lo aporta quien abre y va en los
  datos autenticados, así que no hay campo que reetiquetar. Es más estrecho que
  el sobre JSON, no menos.
- **Qué va dentro del cifrado y qué fuera.** Dentro: texto, título, proveedor,
  modelo, tokens, `mimeType`, nombre, prompt, `characterId`, dimensiones,
  duración. Fuera, y asumido como metadato visible: que existe un registro, a
  qué conversación pertenece, su orden, cuándo y cuánto ocupa.
  Dejar el proveedor fuera habría revelado a qué API hablas y con qué
  frecuencia; no hace falta cederlo.
- **El guardián está conectado de verdad.** `sealTurn` y `sealMedia` pasan por
  `assertNoPlaintextLeak()` como último paso antes de devolver nada. Da igual
  cómo se construyera el objeto: si lleva un campo prohibido, no sale.
- Subclaves separadas por objeto y por dominio: turno, memoria, medio y
  miniatura tienen la suya. Abrir el historial de una conversación no da acceso
  a su memoria, y la llave del vídeo no abre su miniatura. Hay pruebas de las
  dos cosas.
- La miniatura se cifra con el mismo cuidado que el original. Es el fallo
  clásico: cifrar `video.mp4` con esmero y dejar un `preview.jpg` legible al
  lado, que revela lo mismo con menos trabajo.
- Las claves de objeto son 16 bytes aleatorios en hexadecimal, **no derivadas
  del contenido ni del nombre**. Una derivada del contenido permitiría saber si
  dos archivos son iguales mirando el almacén; una derivada del nombre lo
  revelaría directamente. Prueba: el mismo contenido sellado dos veces produce
  claves distintas.
- Un fallo mío que encontró la suite: la expectativa de orden alfabético estaba
  mal escrita (`content` va antes que `conversationId`). Corregida la prueba, no
  el código.
- Comandos ejecutados:
  - `npx vitest run packages/vault-crypto/src/blob.test.ts` → **11/11**.
  - `npx vitest run apps/desktop/src/main/vault/private-store.test.ts` → **20/20**.
  - `npm run check` → **exit 0**; 103 archivos, 1.833 superadas, 9 omitidas.
- Riesgos o límites: esto sella y abre, pero **todavía no sube nada**. No hay
  cliente de almacén de objetos, ni endpoints en el gateway, ni migración. El
  camino de salida existe y está probado; falta enchufarlo.
- Estado nuevo: `F9.4` **done**.
- Siguiente paso exacto: `F9.5`, `run_local_turn` en `host-protocol`, para que
  un turno privado se ejecute local sin pasar por la cola de Supabase.

### 2026-09-01 15:05 — Claude — F9.3, VaultService y bloqueo

- Estado anterior: `F9.2` cerrado y commiteado (`a6c535d`).
- Objetivo: el servicio que custodia la llave maestra en el proceso principal.
- Archivos creados: `apps/desktop/src/main/vault/key-file.ts`,
  `vault-service.ts` y `vault-service.test.ts`.
- Archivos modificados: `apps/desktop/src/shared/channels.ts` (canales y
  `VAULT_DEVICE_SECRET`), `shared/ipc.ts` (contrato), `main/ipc/handlers.ts`
  (handlers y contexto), `main/index.ts` (arranque y bloqueo automático),
  `main/config-store.ts` (nombres reservados), `apps/desktop/package.json`.
- Reglas que impone el servicio:
  - la llave maestra **nunca se devuelve**. Lo único que sale es
    `subkeyFor(dominio, contexto)`, una subclave derivada, y sólo dentro del
    proceso principal;
  - `status()` es lo único que cruza el IPC. Una prueba enumera sus claves y
    verifica que no contiene contraseña, clave de recuperación, sales ni sobres;
  - al bloquear, la llave se sobreescribe y toda derivación posterior falla.
- Tres decisiones con motivo:
  1. **El bloqueo automático se comprueba por reloj, no con un temporizador.**
     Un `setTimeout` no se entera de que el equipo estuvo suspendido: al
     despertar seguiría pendiente y la bóveda habría quedado abierta toda la
     noche. Hay prueba que avanza el reloj nueve horas.
  2. **Cambiar la contraseña exige la actual aunque la bóveda esté abierta.**
     Tener la sesión abierta no demuestra conocer la contraseña, y quien se
     siente delante de un equipo desatendido no debería poder cambiarla.
  3. **Activar el desbloqueo rápido exige la bóveda abierta**: no se puede
     conceder acceso permanente sin demostrar acceso primero.
- Una brecha encontrada de paso y cerrada: `isSecretNameAllowedForConfig`
  permitía al renderer fijar cualquier secreto cuyo nombre apareciese como
  `apiKeyEnv` de un proveedor HTTP. Bastaba declarar uno llamado
  `VAULT_DEVICE_KEY` para pisar la llave del equipo — no lo habría revelado,
  pero habría dejado la bóveda sin desbloqueo rápido. Añadido
  `RESERVED_SECRET_NAMES`.
- Un problema de rendimiento que detectó la propia suite: con los parámetros
  reales de Argon2 el archivo tardaba **252 s** y un caso llegó a 18,2 s con el
  límite de vitest en 20, es decir, habría sido intermitente en un equipo más
  lento. `argon2Params` pasa a ser inyectable con el valor real por defecto, y
  una prueba comprueba que el valor por defecto **sigue siendo el real**, para
  que acelerar la suite no acabe silenciosamente en producción. El archivo baja
  a **18 s**.
- Un detalle de tipos resuelto en la frontera, no con un cast: `vault-crypto`
  usa `purpose: string` porque no le corresponde conocer el catálogo de Luxy, y
  `shared` lo estrecha a una lista cerrada. `toKeyWrapRecord()` impone esa lista
  **en ejecución**, así que un propósito inventado no llega a escribirse.
- Comandos ejecutados:
  - `npx vitest run apps/desktop/src/main/vault` → **38/38**, 18,07 s.
  - `npm run check` → **exit 0**; 101 archivos, 1.802 superadas, 9 omitidas.
- Estado nuevo: `F9.3` **done**. Falta la interfaz: los canales existen y están
  validados, pero ninguna pantalla los usa todavía.
- Siguiente paso exacto: `F9.4`, cifrar en el cliente antes de subir.

### 2026-09-01 13:10 — Claude — F9.2, contrato de la bóveda

- Estado anterior: `F9.1` cerrado y commiteado (`524a8da`).
- Objetivo: la **forma** de lo que viaja cifrado, en `packages/shared`, separada
  de la criptografía que vive en `@luxy/vault-crypto`.
- Archivos creados: `packages/shared/src/vault.ts` y `vault.test.ts`.
- Archivos modificados: `packages/shared/src/index.ts` (export),
  `packages/shared/package.json` (devDependency), `packages/shared/CLAUDE.md`.
- Contenido: nivel de privacidad (`cloud` | `private`, sin estado intermedio),
  lista cerrada de propósitos, sobre sellado, parámetros de Argon2 con topes,
  envoltura de llave maestra con refinamiento por método, registro privado,
  medio privado con clave de objeto opaca, puente de Telegram apagado por
  defecto, invitaciones y permisos por conversación.
- Dos decisiones de diseño que conviene registrar:
  1. **El registro privado no tiene ningún campo donde quepa texto en claro.**
     No hay `title`, ni `prompt`, ni `mimeType`. No se promete no enviarlos: no
     hay por dónde. Una prueba recorre las claves del esquema y lo comprueba.
  2. `findPlaintextLeaks()` / `assertNoPlaintextLeak()`: un guardián ejecutable
     que recorre en profundidad un objeto destinado al gateway y devuelve los
     campos prohibidos que lleva. Existe porque una regla escrita en un
     documento se rompe sola; ésta se puede ejecutar en los dos lados.
- Un fallo propio que encontró la prueba: el registro privado tenía un campo
  `memory` que contiene un **sobre cifrado**, pero `memory` está en la lista de
  campos prohibidos, así que el guardián marcaba como fuga un registro correcto.
  Corregido por partida doble: el campo pasa a llamarse `sealedMemory`, y
  `findPlaintextLeaks` exime los valores que ya son un sobre válido — lo que
  importa es el contenido, no cómo se llame el campo. Hay prueba de que algo que
  sólo *parece* un sobre sí cuenta como fuga.
- Acoplamiento verificado: `shared` importa `@luxy/vault-crypto` **sólo como
  dependencia de desarrollo**, y una prueba sella de verdad y valida el
  resultado contra el esquema. Si las dos definiciones se separan, falla. El
  código de producción de `shared` sigue sin cifrar ni descifrar nada, así que
  la regla de pureza del paquete se mantiene.
- Comandos ejecutados:
  - `npx vitest run packages/shared/src/vault.test.ts` → **35/35**.
  - `npm run check` → **exit 0**; 100 archivos, 1.764 superadas, 9 omitidas.
- Estado nuevo: `F9.2` **done**.
- Siguiente paso exacto: `F9.3`, `VaultService` en el proceso principal de
  Electron: desbloqueo, bloqueo, auto-bloqueo y la llave sólo en memoria.

### 2026-09-01 13:10 — Claude — hallazgo sobre la API de Xavira

Daniel indicó que probará `xavira.ai`. Consultada su documentación pública
(`xavira.ai/docs`), **sin registrarse ni usar credenciales**:

- base `https://api.xavira.ai`, autenticación `Authorization: Bearer xav_live_…`;
- `POST /v1/characters` — personaje persistente con identidad consistente;
- `POST /v1/images:generate` — responde **201** con `output_url` si termina, o
  **202** con `poll_url` si tarda. El adaptador debe soportar los dos;
- `POST /v1/videos:generate` — siempre **202**, asíncrono;
- `GET /v1/generations/:id` — **polling explícito, y el callback es opcional**;
- spec en `https://api.xavira.ai/openapi.yaml`.

**Lo importante para el diseño**: que el polling sea suficiente significa que
Luxy no necesita exponer ningún endpoint público. El agente pregunta y descarga
directamente; el Gateway no interviene y por tanto no ve el resultado. Encaja
con la decisión de `docs/decisions/0001` de usar polling en vez de push. Si el
callback fuese obligatorio, la única URL pública sería el Worker y el contenido
habría pasado por él, rompiendo la premisa de `F9`.

Riesgo pendiente: `output_url` es un enlace vivo al contenido. No puede
guardarse en claro; por eso `outputUrl` ya está en `FORBIDDEN_PLAINTEXT_FIELDS`.

### 2026-09-01 13:05 — Claude — F9.1, paquete de criptografía de la bóveda

- Estado anterior: `F9.0` cerrado (línea base verde). `F9-VAULT-001` sin empezar.
- Objetivo: `packages/vault-crypto`, la base criptográfica de la bóveda. Puro,
  sin E/S, sin dependencias nuevas.
- Archivos creados:
  - `packages/vault-crypto/package.json`, `tsconfig.json`
  - `src/bytes.ts` — base64url, `wipe()`, comparación en tiempo constante
  - `src/envelope.ts` — sobre AES-256-GCM versionado con propósito autenticado
  - `src/kdf.ts` — Argon2id para la contraseña, HKDF para las subclaves
  - `src/master-key.ts` — llave maestra y sus tres envolturas
  - `src/recipient.ts` — envoltura X25519 para compartir
  - `src/index.ts` y tres archivos de prueba
- Archivos modificados: `tsconfig.build.json` (referencia nueva).
- Dependencias: **ninguna nueva**. `@noble/hashes@2.2.0` ya traía `argon2` y
  `hkdf`, `@noble/curves@2.2.0` trae `x25519`, AES-256-GCM lo pone WebCrypto.
- Dos fallos propios que encontraron las pruebas y se corrigieron en el código,
  no en la prueba:
  1. `randomBytes()` reventaba por encima de 65.536 bytes, el tope por llamada
     de `crypto.getRandomValues`. Nunca habría fallado con llaves de 32 bytes,
     pero sí al usarlo con un bloque de imagen o vídeo. Ahora rellena por trozos.
  2. `m=256 MiB` daba **13 s** por desbloqueo. Medido, no estimado. Bajado a la
     segunda opción recomendada de RFC 9106 (`t=3, m=64 MiB`) → ~2,7 s. Tabla
     completa de tiempos en `D-040`.
- Nota de tipos: `tsconfig.base.json` usa `lib: ["ES2023"]`, sin DOM, así que
  `CryptoKey` y `BufferSource` no existen. En vez de añadir `DOM` al paquete —
  que traería `window` y `document` a algo que no puede tocarlos — los tipos se
  deducen de la propia API con `Awaited<ReturnType<typeof
  crypto.subtle.importKey>>`. Así el paquete no compila si alguien intenta usar
  el DOM desde él.
- Comandos ejecutados:
  - `npx vitest run packages/vault-crypto` → **71/71**.
  - `npx tsc -b tsconfig.build.json` → exit 0.
  - `npm run check` → **exit 0**; 99 archivos, 1.729 superadas, 9 omitidas.
- Pruebas: 71 propias. Cubren ida y vuelta, alteración de un solo bit,
  reetiquetado del propósito, versión desconocida, llave equivocada, separación
  por dominio y por objeto, formato y normalización de la clave de recuperación,
  cambio de contraseña sin recifrar, redirección de un sobre compartido a otro
  destinatario, sustitución de la clave efímera, y que el invitado que recibe
  una conversación no puede abrir las demás ni derivar la llave maestra.
- Decisiones: `D-039`, `D-040` y `D-041`.
- Riesgos o límites: el paquete es criptografía, no política. No decide qué se
  cifra ni cuándo se bloquea; eso llega en `F9.3` y `F9.4`. `wipe()` reduce la
  ventana en que una llave sigue en memoria, no la elimina: V8 pudo copiar el
  buffer antes. Sin auditoría externa.
- Estado nuevo: `F9.1` **done**, sin commit.
- Siguiente paso exacto: `F9.2`, esquemas Zod del nivel de privacidad, sobres,
  invitaciones y permisos en `packages/shared`.

### 2026-09-01 12:33 — Claude — BUG-GIT-IDENTITY-001

- Estado anterior: clon recién montado sin `node_modules`. Tras `npm install`,
  `npm run check` fallaba con 1 prueba roja:
  `apps/agent/src/agent.test.ts > worktrees reales > crea un worktree huerfano
  para permitir el primer commit aislado`, en
  `expect(commit.ok).toBe(true)` (línea 465).
- Objetivo: dejar la línea base verde antes de empezar el bloque F9.
- Hipótesis descartada: fallo ambiental sin más («este PC no tiene git
  configurado, se configura y ya»).
- Causa demostrada: `git config --list --show-origin | grep user.` no devuelve
  nada en este equipo, pero el fallo **no es sólo del equipo**. En
  `apps/agent/src/git.ts` conviven dos funciones que confirman:
  `ensureGitRepository` ya inyectaba `-c user.name=Luxy -c
  user.email=luxy@local.invalid` para su commit `estado inicial`, y
  `commitWorktree` no inyectaba nada. Por eso en un Windows sin identidad de
  Git, Luxy inicializa el proyecto correctamente y después **no puede confirmar
  el trabajo del modelo**. Es un fallo de producto, no de la prueba.
- Archivos leídos: `apps/agent/src/git.ts`, `apps/agent/src/agent.test.ts`,
  `apps/agent/src/process.ts`, `PROJECT-STATE.md`, `CURRENT-TASK.md`,
  `MASTER-PLAN.md`, `DECISIONS.md`, `AI-WORK-PROTOCOL.md`.
- Archivos modificados:
  - `apps/agent/src/git.ts`: constante `FALLBACK_IDENTITY_ARGS` y función
    `hasCommitIdentity()`, que pregunta a git con `git var GIT_COMMITTER_IDENT`
    en vez de leer la configuración a mano, porque la identidad puede venir de
    entorno, config local, global o de sistema y sólo git conoce la precedencia.
    `commitWorktree` usa la identidad de respaldo **sólo** si el equipo no tiene
    ninguna: ese commit es trabajo del usuario y su autoría no se pisa.
    `ensureGitRepository` pasa a reutilizar la misma constante; su commit sí es
    de Luxy y usa el respaldo siempre.
  - `apps/agent/src/agent.test.ts`: dos pruebas nuevas. Una fuerza un
    repositorio sin identidad con `user.useConfigOnly=true` (así el caso se
    reproduce aunque quien ejecute la suite sí tenga identidad global) y exige
    autor `Luxy <luxy@local.invalid>`. La otra configura `Persona Real` y exige
    que el respaldo **no** la pise.
- Comandos ejecutados:
  - `npm install` → exit 0.
  - `npx vitest run apps/agent/src/agent.test.ts` → 81/81, incluidas las dos
    nuevas y la que fallaba.
  - `npm run check` → **exit 0**; 96 archivos, 1.653 superadas, 14 omitidas.
- Resultado real: línea base verde. La prueba que fallaba pasa por el arreglo
  del código, no por haber tocado la configuración del equipo.
- Decisiones: la identidad de respaldo es un respaldo, no una firma. Un commit
  de trabajo conserva la autoría real cuando existe.
- Riesgos o límites: `git config --global` sigue sin estar puesto en este
  equipo. Luxy ya no depende de ello, pero los commits que Daniel haga a mano
  desde una terminal sí. Queda como `LA-030`. El intento de configurarlo desde
  la sesión fue denegado por el sistema de permisos sin mostrar diálogo, igual
  que el `git push` de `LA-028`.
- Estado nuevo: `done`, sin commit. No se ha pedido ni autorizado commit.
- Siguiente paso exacto: abrir `F9-VAULT-001` y empezar por `F9.1`
  (`packages/vault-crypto`) en rama aislada.

### 2026-08-31 11:29 — Codex — KIMI-K3-RETRY-001

- Estado anterior: `LUX-SKA7` creó su worktree y completó `list_files` y
  `write_file`, pero la siguiente vuelta de Kimi K3 terminó tras quince minutos
  con `fetch failed` y un solo intento.
- Causa demostrada: `runAgentic` sólo reintentaba HTTP 429. Un error de red no
  tiene `status`, por lo que se clasificaba erróneamente como definitivo.
- Archivos modificados: `apps/agent/src/providers/http-provider.ts` y
  `apps/agent/src/providers/providers.test.ts`, además de esta continuidad.
- Cambio: una vuelta agentic reintenta red, 408, 429 y 5xx recuperables, pero
  no cancelaciones ni 504/524. Las herramientas no se repiten porque el bucle
  sólo las ejecuta tras recibir una respuesta completa.
- Pruebas: focalizadas 118/118; lint, typecheck, suite 97 archivos con
  1.667/9 omitidas, build y `git diff --check` correctos.
- Riesgo y siguiente paso: el contrato de Kimi sigue experimental hasta pulsar
  **Reintentar trabajo** sobre `LUX-SKA7` con Desktop reiniciado.

### 2026-08-31 11:01 — Codex — KIMI-K3-EXPERIMENT-001, corrección SSE

- `LUX-BHM8` era una prueba nueva. El guard de `tool_calls` estaba en
  `consumeStream`, función compartida por consulta y bucle agentic, y por eso
  bloqueaba Kimi antes de ejecutar la primera herramienta.
- El guard se movió a `readStream`, exclusivo de consulta. El flujo agentic
  ahora entrega la llamada al ejecutor confinado y hace una segunda vuelta.
- Nueva regresión HTTP nativa: ejecuta `write_file` y termina con texto;
  focalizadas 116/116, puerta completa 1.665/9 omitidas, build y diff correctos.
- Siguiente paso: una prueba pequeña nueva de Kimi K3 desde Studio.

### 2026-08-31 10:48 — Codex — KIMI-K3-EXPERIMENT-001

- Petición: Daniel quiere probar Kimi K3 después de que `LUX-A9K9` devolviera
  `tool_calls` reales sin que Luxy tuviera un ejecutor concedido.
- Cambio: `kimi-k3` usa experimentalmente herramientas nativas y el ejecutor
  confinado al worktree, con la lista de herramientas, límites y prohibiciones
  ya aplicados a los modelos agentic. Conserva `contractVerified: false` y una
  nota explícita hasta validar un ciclo completo.
- Seguridad: no se infiere una integración verificada, no se relajan rutas,
  permisos, push ni despliegue. El nuevo guard de tool calls sigue rechazando
  cualquier consulta sin contexto agentic.
- Pruebas: focalizadas 140/140; lint, typecheck, suite 1.664/9 omitidas, build
  y `git diff --check` correctos. Desktop reiniciado y agente listo.
- Estado: `KIMI-K3-EXPERIMENT-001` `in_progress` hasta la prueba manual
  `LA-032`.

### 2026-08-31 10:43 — Codex — BUG-EMPTY-TOOL-CALL-001

- Evidencia: `LUX-A9K9` acabó con HTTP 200 y `finish_reason=tool_calls`, pero
  cero caracteres, cero herramientas ejecutadas y ningún cambio local. La UI
  mostraba `completed` porque `HttpApiProvider` descartaba `toolCalls` al tomar
  la ruta de consulta sin contexto agentic.
- Cambio: la ruta HTTP, transmitida y no transmitida, convierte ahora cualquier
  `tool_calls` inesperado en un fallo no reintentable. El error explica que no
  se ejecutó ninguna herramienta ni se hicieron cambios; no se habilita Kimi K3
  como agentic por inferencia de esa única respuesta.
- Pruebas: nueva reproducción SSE con el mismo final y consumo; focalizadas
  82/82 y puerta final lint, typecheck, suite 1.663/9 omitidas, build y
  `git diff --check` correctos.
- Estado: `BUG-EMPTY-TOOL-CALL-001` `done`. El trabajo histórico no se altera;
  los nuevos ya quedan `failed` con diagnóstico útil.
- Siguiente paso: reiniciar Desktop y crear un trabajo nuevo sólo con un modelo
  cuyo contrato agentic esté verificado, o verificar Kimi K3 de forma separada.

### 2026-08-31 09:46 — Codex — OPS-REGISTRATION-001, cierre operativo

- Estado anterior: el onboarding ya podía abrirse, el secreto temporal estaba
  disponible sólo en el portapapeles y aún faltaba comprobar el alta local.
- Resultado: Gateway registró `portatil-oscar` con ID
  `6f34d4b8-5927-43ee-a0d0-360ac54f3c01`. La comprobación posterior confirmó
  `config.json`, una conexión, un proyecto y `secrets.enc`; no existe
  `machineToken` en claro.
- Seguridad: el contenido cifrado no se leyó ni se imprimió. El secreto de
  registro se retiró del portapapeles después de usarlo. No se aplicó ningún
  XML/CIP ni se desactivó ninguna protección.
- Arranque: se cerró sólo el árbol Electron del worktree previamente verificado
  y se reinició sin `ELECTRON_RUN_AS_NODE`; Vite/main/preload compilaron y
  Desktop escribió `agente listo`.
- Validación: la puerta automatizada anterior sigue en verde (lint, typecheck,
  1.662 pruebas, build y `git diff --check`); esta acción no modificó código de
  producto ni consumió APIs reales.
- Estado nuevo: `OPS-REGISTRATION-001` queda completada operativamente.
- Siguiente paso exacto: comprobar la barra de estado de Luxy y configurar una
  clave de proveedor sólo cuando Daniel decida qué API China quiere usar.

### 2026-08-31 09:39 — Codex — CATALOG-REFRESH-001

- Estado anterior: el catálogo manual aún contenía 23 modelos de la lectura del
  2026-08-11 y versiones que Daniel ya no ve en la conexión actual.
- Objetivo: alinear el catálogo inicial con las 19 fichas actuales aportadas por
  Daniel, sin declarar capacidades que no se hayan comprobado por API.
- Evidencia: las capturas muestran los 19 modelos; las dos etiquetas truncadas
  se contrastaron con las fichas oficiales de SenseNova como
  `sensenova-6.8-flash-lite` y `sensenova-u1.5-lite`.
- Archivos modificados: catálogo compartido, pruebas de catálogo/router/alias y
  resolución del agente; documentación de continuidad.
- Cambio: se retiraron GLM 5.1/5.2, Kimi K2.6, hy3, Qwen 3.6, SenseNova 6.7/U1
  Fast y Step 3.5; se añadieron GLM 4.5 Air, Kimi K3, Qwen 3.8 y SenseNova 6.8/
  U1.5. Alias explícitos pasan a `_45_air`, `_k3` y `_38`.
- Seguridad: las versiones nuevas se marcan sin contrato verificado y sin
  herramientas del agente; U1.5 se clasifica como imagen sin capacidades
  operativas inventadas. No hubo llamadas reales ni claves en los archivos.
- Pruebas: focalizadas 182/182; puerta final lint, typecheck, suite 1.662
  superadas/9 omitidas y build correctos; `git diff --check` correcto.
- Estado nuevo: `CATALOG-REFRESH-001` `done`; `OPS-REGISTRATION-001` sigue en
  curso en el onboarding abierto.
- Siguiente paso exacto: Daniel completa el alta; después Codex limpia el
  secreto del portapapeles, verifica config/DPAPI y reinicia Desktop para cargar
  el catálogo reconstruido.

### 2026-08-31 09:02 — Codex — OPS-REGISTRATION-001, arranque y secreto temporal

- Estado anterior: dos políticas de App Control Wizard con reglas aparentemente
  creadas en la interfaz, pero XML vacíos sin hashes; no se desplegó ninguna.
- Objetivo: comprobar si Electron podía ejecutar Luxy sin relajar Code Integrity
  y dejar el alta lista para su confirmación visible.
- Causa demostrada: el entorno tenía `ELECTRON_RUN_AS_NODE=1`; el error de
  importación de `BrowserWindow` reproducía que Electron arrancaba como Node.
- Archivos leídos: salida de arranque, XML de las políticas y configuración de
  entorno no secreta.
- Archivos modificados: documentación de continuidad. No se modificó código de
  producto ni la política de Windows.
- Comandos ejecutados: desarrollo de Desktop con y sin la variable; la segunda
  ejecución compila main/preload, inicia Vite y abre Electron. Rotación remota
  autorizada con Wrangler, sin emitir el valor del secreto.
- Resultado real: Luxy está abierto en onboarding. El secreto se rotó, llegó a
  `luxy-gateway` y sólo se conserva temporalmente en el portapapeles para que
  Daniel lo pegue en la interfaz.
- Decisiones: no aplicar ningún `.cip` vacío; no desactivar Smart App Control;
  el secreto no se guarda en config, documentación, terminal ni repositorio.
- Riesgos o límites: falta confirmar el alta, comprobar ID/token DPAPI y
  eliminar el secreto temporal del portapapeles después de usarlo.
- Estado nuevo: `OPS-REGISTRATION-001` `in_progress`.
- Siguiente paso exacto: Daniel pulsa **Comprobar** con URL+secreto en Luxy y
  Codex verifica la respuesta antes de confirmar **Registrar máquina**.

### 2026-08-31 08:45 — Codex — OPS-REGISTRATION-001, validación del suplemento

- Estado anterior: App Control Wizard ya estaba instalado y Daniel creó una
  política suplementaria por `Folder Scan` para Electron 43.2.0.
- Objetivo: verificar el artefacto antes de modificar Code Integrity.
- Causa demostrada: el XML creado conserva la base correcta y un Policy ID
  nuevo, pero `FileRules`, `Signers` y las reglas de producto están vacíos. El
  asistente mostró un `.cip`, aunque el fichero no existe junto al XML.
- Archivos leídos: XML generado, script firmado `CreateScannedPolicy.ps1`,
  documentación oficial y ensamblado de App Control Wizard.
- Archivos modificados: documentación de continuidad; el XML vacío queda sin
  convertir ni desplegar para conservar la evidencia.
- Comandos ejecutados: inspección estructural de XML y del paquete oficial;
  prueba de carga del ensamblado. El módulo incluido requiere .NET 8 y no carga
  desde el PowerShell 5.1 instalado.
- Resultado real: no hay permiso efectivo para Electron y no cambió ninguna
  política del sistema. La prueba siguiente y mínima será una regla explícita
  `File Hash` para `electron.exe`, revisada antes de cualquier conversión.
- Decisiones: no desplegar un XML vacío, no instalar herramientas adicionales,
  no desactivar Smart App Control ni rotar el secreto antes de abrir Luxy.
- Riesgos o límites: una regla hash caduca al actualizar Electron; se añadirá el
  mínimo necesario según los eventos de Code Integrity.
- Estado nuevo: `OPS-REGISTRATION-001` `in_progress`.
- Siguiente paso exacto: Daniel crea la regla explícita indicada en `LA-031` y
  Codex valida que el XML contenga hashes.

### 2026-08-31 08:28 — Codex — OPS-REGISTRATION-001, autorización administrativa

- Autorización: Daniel se identifica como administrador y autoriza continuar
  con login Cloudflare, rotación del secreto y diagnóstico de la política.
- Cambio externo realizado: OAuth de Wrangler completado por Daniel en el
  navegador; la credencial local quedó en el almacén de Wrangler. `whoami`
  confirma la cuenta que administra `luxy-gateway`; `secret list` confirma por
  nombre `MACHINE_REGISTRATION_SECRET` sin revelar su valor.
- Diagnóstico elevado: `CiTool -lp -json` identifica la política aplicada
  `VerifiedAndReputableDesktop`, ID
  `{0283ac0f-fff1-49ae-ada1-8a933130cad6}`, firmada y en enforcement. Es Smart
  App Control/Code Integrity, no Defender Antivirus.
- Firma: `electron.exe` de Electron 43.2.0 está sin firma. La política base
  admite suplementos, pero el equipo no tiene los cmdlets `ConfigCI`; una regla
  por ruta escribible se descartó. Microsoft ofrece App Control Wizard para
  crear una regla por hash exacta.
- Decisiones: no apagar antivirus ni Smart App Control; no usar bypass de
  PowerShell; no improvisar XML de seguridad; no rotar aún el secreto porque
  Luxy sigue sin poder consumir y cifrar el token.
- Limpieza: el script diagnóstico temporal se eliminó y el JSON de políticas se
  retiró del portapapeles. No quedaron artefactos temporales en el worktree.
- Bloqueo actual: Daniel debe instalar App Control Wizard desde la fuente
  oficial `https://aka.ms/appcontrolwizard`; la apertura automática fue
  rechazada por el entorno de Codex. Después se crea/despliega el suplemento por
  hash, se abre Luxy y sólo entonces se rota y consume el secreto.
- Operaciones no realizadas: cambio de política, rotación, registro, UUID/token,
  deploy, migración, commit ni push.

### 2026-08-31 08:15 — Codex — OPS-REGISTRATION-001, reintento solicitado

- Objetivo: completar el alta real de `DESKTOP-VM5J5GT` a petición de Daniel.
- Comandos ejecutados: comprobación Git y de configuración; Codebase Memory
  Verify Tier 2 sobre wizard, onboarding, IPC, `SecretStore` y alta de Gateway;
  `/health` real; build de desarrollo e intento de abrir Electron; consulta de
  Code Integrity; `wrangler whoami`; inventario de certificados de firma.
- Resultado real: Gateway accesible y configurado. Siguen sin existir
  `config.json`, `secrets.enc`, `.dev.vars` ni una variable de entorno con
  `MACHINE_REGISTRATION_SECRET`. Wrangler 4.114.0 está instalado, pero la cuenta
  no está autenticada.
- Arranque: Electron volvió a ser rechazado a las 08:13 con eventos 3033/3077
  y Policy ID `{0283ac0f-fff1-49ae-ada1-8a933130cad6}`. No hay certificado de
  firma de código utilizable en `CurrentUser\\My` ni `LocalMachine\\My`.
- Decisión de seguridad: no usar el wizard antiguo, porque guarda el token en
  `config.json`; no fabricar un `secrets.enc` incompatible ni registrar una
  máquina cuyo token no pueda conservarse; no iniciar sesión en Cloudflare ni
  rotar secretos sin autorización específica.
- Archivos modificados: sólo los seis documentos obligatorios de continuidad.
- Operaciones no realizadas: registro, UUID/token, cambio de credenciales,
  cambio de política, deploy, migración, commit ni push.
- Estado nuevo: permanece `blocked`; `LA-031` contiene las dos acciones externas
  necesarias y el siguiente punto de decisión.

### 2026-08-28 12:01 — Codex — OPS-REGISTRATION-001, cierre bloqueado

- Estado anterior: onboarding sin perfil local y con la UUID devuelta por el
  alta descartada por el renderer.
- Cambio: `AppInfo` publica sólo el hostname no secreto; Setup propone un nombre
  válido, conserva la UUID de Gateway en la configuración y la muestra; Ajustes
  permite consultarla después; dos pruebas puras cubren nombre e ID y el contrato
  IPC incorpora hostname.
- Archivos modificados: `ipc.ts`/pruebas, handler main, `Setup.tsx`/prueba,
  `System.tsx` y documentación obligatoria. Se conserva todo F2.4-T1 previo en
  el mismo worktree sin commit.
- Comandos ejecutados: pruebas dirigidas 35/35; typecheck; build completo;
  puerta final lint/typecheck/test/build; `/health` real; intento de listar
  secrets con Wrangler; dos intentos controlados de abrir Electron; consulta de
  Code Integrity; estado/diff Git.
- Resultado real: puerta final exit 0, 97 archivos, 1.662 pruebas pasadas, 9
  omitidas y builds correctos. Gateway `status: ok`, `configured: true`.
- Fallos conservados: Wrangler no puede autenticarse sin
  `CLOUDFLARE_API_TOKEN`; el valor de un secret nunca sería legible de todos
  modos. Electron fue rechazado por nivel de firma empresarial, confirmado por
  eventos 3033/3077 y Policy ID
  `{0283ac0f-fff1-49ae-ada1-8a933130cad6}`.
- Seguridad: no se inventó UUID/token, no se leyó ni imprimió ningún secreto,
  no se rotó producción y `config.json`/`secrets.enc` siguen sin existir.
- Operaciones no realizadas: registro, API de proveedor, deploy, migración,
  commit, push ni cambio de política de Windows.
- Estado nuevo: código de identificación verificado; alta/arranque bloqueados
  por secreto ausente y política empresarial externa.
- Siguiente paso exacto: Daniel/administrador completa `LA-031`; después Codex
  puede comprobar la UUID, DPAPI, heartbeat, herramientas y proyecto reales.

### 2026-08-28 11:53 — Codex — OPS-REGISTRATION-001, inicio

- Estado anterior: F2.4-T1 implementada y verificada, sin commit; este perfil de
  Windows no estaba configurado como máquina Luxy.
- Objetivo: registrar y abrir Luxy hasta donde permitan las credenciales
  disponibles, conservar la ID devuelta y entregar el resto como pasos manuales
  concretos.
- Hipótesis o causa demostrada: no hay `config.json`, `secrets.enc`,
  `.dev.vars`, `.env.providers` ni variable `MACHINE_REGISTRATION_SECRET`. El
  Gateway público sí responde configurado. Sin el secreto, el servidor no puede
  emitir la UUID/token; el código actual además descarta la UUID después del IPC.
- Archivos leídos: documentación obligatoria; `Setup.tsx`, contratos de config e
  IPC, handler main, `SecretStore`, arranque de Desktop, cliente y wizard del
  agente, handler/auth/repositorio de alta en Gateway.
- Archivos modificados: `CURRENT-TASK.md` y este registro.
- Comandos ejecutados: Codebase Memory Verify Tier 2 (proyecto, estado, búsqueda,
  trazas, snippets y cobertura); auditoría local sin revelar valores; `/health`
  real del Gateway; detección de rutas de herramientas y perfil Luxy.
- Resultado real: hostname `DESKTOP-VM5J5GT`; nombre propuesto
  `oscar-desktop-vm5j5gt`; alta todavía no enviada por falta del secreto
  temporal.
- Decisiones: nunca fabricar una ID ni escribir un token a mano; usar la UUID
  real de Gateway y mantener el token en DPAPI/`SecretStore`.
- Riesgos o límites: `rtk`, npm y Git no están en `PATH`; las instalaciones de
  npm/Git se invocan por ruta conocida. No hay Claude/Codex CLI detectables.
- Estado nuevo: `OPS-REGISTRATION-001` en curso.
- Siguiente paso exacto: persistir y mostrar `machineId`, probar, reconstruir y
  abrir Luxy en el onboarding.

### 2026-08-28 11:30 — Codex — F2.4-T1, cierre

- Estado anterior: biblioteca de conversaciones en curso sobre
  `luxy/f2-4-conversation-library`, sin código de producto al abrir el paso.
- Cambio: contrato Zod y endpoint autenticado para renombrar/archivar; cliente
  Gateway e IPC completo; resolución de la revisión de biblioteca en metadata;
  búsqueda local sin acentos por título, pregunta y respuesta; vistas de
  activas/archivadas, restauración y bloqueo de nuevos turnos mientras esté
  archivada.
- Archivos modificados: esquemas shared; handler/ruta/pruebas de Gateway;
  cliente del agente; canales, IPC, preload y handler main de Desktop; lógica,
  hook, página y pruebas de Conversaciones; prueba de worktree; seis documentos
  obligatorios de continuidad.
- Comandos ejecutados: Codebase Memory Tier 2 (proyecto/generación, búsqueda,
  trazas, snippets y cobertura), lectura de fuente, `npm install
  --ignore-scripts`, pruebas dirigidas, Prettier acotado, `npm run lint`, `npm
  run typecheck`, tres diagnósticos de suite completa y la puerta final de lint,
  tipos, suite y build; comprobaciones Git de status, diff y diff-check.
- Resultado real: renombrar y archivar persisten únicamente metadata del
  trabajo elegido y verifican autor/conversación; restaurar escribe estado
  activo; la búsqueda sólo usa el historial ya recibido; un título renombrado
  se reutiliza al enviar el turno siguiente. Sin migración ni polling nuevo.
- Pruebas: puerta final exit 0; 96 archivos, 1.655 pasadas, 14 omitidas, 0
  fallos. Build correcto en `remote-crypto`, `remote-protocol`, `shared`,
  `agent`, `desktop` y `gateway`.
- Incidencias: el entorno no expone `rtk`, `npm` ni `git` en `PATH`; se usaron
  las instalaciones locales conocidas. Las dos primeras suites completas
  aislaron esa carencia y una prueba de repositorio huérfano que dependía de la
  identidad Git global; la prueba ahora configura nombre/correo sólo en su repo
  temporal. `npm install --ignore-scripts` volvió a informar las 12
  vulnerabilidades ya registradas en `LA-027`; no se ejecutó `audit fix`.
- Decisiones: metadata aditiva y compatible con historiales antiguos; archivo
  reversible; sin servicio de búsqueda, nueva tabla ni reordenación artificial
  del historial.
- Operaciones no realizadas: ninguna API real, automatización de navegador,
  migración, deploy, commit ni push.
- Estado nuevo: `F2.4-T1` implementada y verificada, pendiente de revisión y
  commit opcional autorizado.
- Siguiente paso exacto: revisar el diff; si Daniel autoriza el commit, crearlo
  en la rama aislada. Publicación/rebuild/smoke manual: `LA-030`; después `F2.5`.

### 2026-08-28 11:13 — Codex — F2.4-T1, inicio

- Estado anterior: `F4.9-DYNAMIC-HTTP-PROVIDERS` estaba cerrado, pero la
  documentación aún pedía integrar su rama.
- Objetivo: reconciliar el checkpoint y comenzar la biblioteca de
  conversaciones —renombrar, archivar y buscar— sin migración ni servicios
  nuevos.
- Hipótesis o causa demostrada: `git status`, ramas y log demuestran que `main`
  y `origin/main` ya coinciden en `00a9cc1`; la integración ocurrió fuera del
  relevo documental. `LA-029` sólo conserva publicación, reconstrucción y prueba
  manual.
- Archivos leídos: documentación obligatoria completa, `CLAUDE.md` e
  instrucciones de Codebase Memory.
- Archivos modificados: `CURRENT-TASK.md`, `PROJECT-STATE.md`,
  `MASTER-PLAN.md`, `LOCAL-ACTIONS.md` y este registro, dentro del worktree
  aislado nuevo.
- Comandos ejecutados: consultas de proyecto/estado del grafo; comprobaciones
  Git de estado, diff, ramas, log y worktrees; creación de
  `luxy/f2-4-conversation-library` desde `main` @ `00a9cc1`.
- Resultado real: discrepancia reconciliada y `F2.4-T1` marcado `in_progress`.
- Pruebas: todavía no aplican; no se ha editado código de producto.
- Decisiones: persistir en metadata y evitar migración mientras el contrato
  existente sea suficiente; ninguna publicación ni API real sin autorización.
- Riesgos o límites: `rtk` y los comandos habituales de Git no están en el
  `PATH` de esta sesión; Git se resolvió desde su ruta instalada. Los artefactos
  de `.codebase-memory/` de la copia principal permanecen intactos.
- Estado nuevo: `F2.4-T1` en curso.
- Siguiente paso exacto: trazar metadata, carga de historial y mutaciones de
  Conversaciones con evidencia Tier 2 antes de editar código.

### 2026-08-27 10:49 — Codex — F4.9-DYNAMIC-HTTP-PROVIDERS, cierre

- Estado anterior: el runtime aceptaba entradas escritas a mano en
  `providers.http`, pero Studio no podía crearlas ni editarlas y los contratos
  de proveedor seguían cerrados en varias rutas.
- Cambio: proveedor HTTP dinámico validado de extremo a extremo; formulario de
  alta/edición/borrado; clave cifrada y ligada a su configuración; invalidación
  al cambiar endpoint; selectores dinámicos en Gateway, Trabajos y
  Conversaciones; recarga inmediata o diferida del agente.
- Archivos modificados: contratos y formato en `packages/shared`; host y agente
  en `apps/agent`; Studio, IPC, configuración y secretos en `apps/desktop`;
  handlers y pruebas de Studio en `apps/gateway`; documentación obligatoria y
  `docs/PROVIDERS.md`.
- Comandos ejecutados: consultas y cobertura de Codebase Memory; instalación
  local con `npm install --ignore-scripts`; typecheck forzado; pruebas dirigidas;
  `npm run lint`; `npm run format:check`; dos ejecuciones de `npm run check`.
- Resultado real: la primera suite completa detectó una incompatibilidad con el
  nombre histórico `connection:<id>` y se corrigió sin relajar la autorización
  por pertenencia. La ejecución final de `npm run check` terminó con exit 0:
  lint y tipos correctos, 96 archivos, 1.656 pruebas superadas, 9 omitidas y
  builds de todos los workspaces correctos.
- Límite conocido: `format:check` global falla en 333 archivos preexistentes y
  no se usó para reformatear el repositorio; `git diff --check` sí queda como
  comprobación acotada. No se automatizó la interfaz por política del proyecto.
- Decisión: D-038. El contrato dinámico cubre `chat completions`; un protocolo
  propietario diferente no se declara compatible por inferencia.
- Commit: Daniel lo autorizó explícitamente; creado localmente con el mensaje
  `feat: añade proveedores HTTP configurables` en la rama aislada.
- Operaciones no realizadas: ninguna API real, push, deploy ni migración. `npm
  install` volvió a informar las 12 vulnerabilidades ya abiertas en `LA-027`;
  no se aplicó `audit fix`.
- Estado nuevo: F4.9 implementada y verificada localmente.
- Siguiente paso exacto: integrar el commit local y ejecutar `LA-029`.

### 2026-08-26 11:40 — Codex — F4.9-DYNAMIC-HTTP-PROVIDERS, inicio

- Estado anterior: consolidación cerrada y publicada; `main`/`origin/main` en
  `2ae1291`. El último commit sólo permitía cifrar la clave de proveedores HTTP
  previamente escritos en `config.json`.
- Objetivo: administrar proveedores HTTP compatibles desde Studio y usarlos sin
  editar archivos a mano.
- Hipótesis o causa demostrada: el runtime ya consume `providers.http`; el hueco
  es de edición, validación y recarga en Desktop.
- Archivos leídos: documentación obligatoria; esquemas shared; configuración,
  proveedor y host del agente; store, IPC, controlador y Configuración de Desktop.
- Archivos modificados: `CURRENT-TASK.md`, `CHANGELOG-WORK.md`.
- Comandos ejecutados: comprobación de Git/worktrees; Codebase Memory
  `list_projects`, `index_status`, búsquedas, snippets, trazas y cobertura.
- Resultado real: worktree aislado
  `luxy/f4-9-dynamic-http-providers`; grafo `ready` sobre `2ae1291`; flujo
  existente acotado desde `ConfigStore.save` hasta
  `LuxyAgent.initializeProviders`.
- Pruebas: el HEAD de partida pasó `npm run check` el 2026-08-26 antes de crear
  la rama: 94 archivos, 1.641 pasadas, 9 omitidas, 0 fallos; lint, tipos y build
  correctos.
- Decisiones: ninguna API real; claves sólo en `SecretStore`; sin commit, push,
  deploy ni migraciones.
- Riesgos o límites: la metadata de cobertura del grafo está cambiada respecto
  a su generación; se leerá el fuente exacto antes de cada edición.
- Estado nuevo: `F4.9-DYNAMIC-HTTP-PROVIDERS` en progreso.
- Siguiente paso exacto: definir contratos y persistencia segura del proveedor.

### 2026-08-21 16:00 — Claude — renombra la rama canónica a `main`

- Estado anterior: saneamiento final cerrado (`5312d00`), `LA-028` abierta
  para el push de `feat/luxy-desktop`, bloqueado por el entorno. Daniel
  preguntó la diferencia entre «Luxy» (el proyecto) y `feat/luxy-desktop`
  (la rama) y pidió un nombre claro como `main`.
- Objetivo: renombrar la rama local sin perder historia ni forzar nada,
  comprobando primero que no hay conflicto con lo que ya existe en el
  remoto.
- Comandos ejecutados: `git branch -vv`, `git branch -r`,
  `git merge-base --is-ancestor c6e5094 HEAD`, `git log --oneline origin/main`,
  `git log --oneline master` — todo de lectura, antes de tocar nada.
- Resultado real:
  1. El remoto ya tiene `origin/main` (`c6e5094`) como rama por defecto
     (`origin/HEAD -> origin/main`), y ese commit es **ancestro directo**
     del HEAD actual — misma historia, sin divergencia.
  2. También existe una rama local `master` (`64d0210`, «primera version
     funcional de Luxy»), antigua y sin relación con esta consolidación; no
     se ha tocado.
  3. `git branch -m feat/luxy-desktop main` — cambio puramente local y
     reversible, sin afectar al remoto.
  4. `git branch --set-upstream-to=origin/main main` — el tracking pasa de
     `origin/feat/luxy-desktop` a `origin/main`. `git status` ahora informa
     «ahead 32» respecto a `origin/main` (antes «ahead 25» respecto a
     `origin/feat/luxy-desktop`, porque `origin/main` está más atrás).
- Archivos modificados: `LOCAL-ACTIONS.md` (`LA-028` actualizada: comando de
  push corregido a `git push origin main`, explica el cambio de nombre y
  que `origin/feat/luxy-desktop` queda intacta sin actualizar), `CURRENT-TASK.md`
  (nuevo checkpoint al principio con el estado real; el checkpoint anterior
  se conserva debajo, marcado como histórico, sin reescribirlo).
- Pruebas: ninguna (cambio de metadato de git y documentación, sin tocar
  código).
- Decisiones: ninguna nueva formal; queda pendiente decidir qué hacer con
  `origin/feat/luxy-desktop` (dejarla o borrarla) una vez confirmado el push
  a `main`.
- Riesgos o límites: el push a `origin/main` sigue bloqueado por el entorno
  (ver `LA-028`); hasta que Daniel lo ejecute, el remoto sigue exactamente
  como estaba. Ningún dato se ha perdido ni reescrito: el rename es
  puramente local.
- Estado nuevo: rama canónica local = `main`, HEAD `02c2080` (antes de este
  commit de documentación).
- Siguiente paso exacto: Daniel ejecuta `LA-028`
  (`git push origin main`) desde fuera de esta sesión.

### 2026-08-21 15:00 — Claude — smoke test manual final de la copia canónica

- Estado anterior: `LUXY-CONSOLIDATION-001` cerrada y commiteada (`90eff24`).
  Daniel pidió, antes de cerrar la sesión, un smoke test manual real de
  Studio (no sólo pruebas automatizadas) para validar visualmente el bloque
  integrado: diálogo de confirmación React, ficha de proyecto, campos
  Proyecto/Rama, y navegación básica de Trabajos/Conversaciones/
  Laboratorio/Ajustes.
- Objetivo: arrancar la app real desde `C:\Users\daniel\Desktop\Luxy` y
  comprobarlo con la app en pantalla, sin ejecutar APIs reales ni trabajos
  de pago.
- Comandos ejecutados: `npm run desktop:dev` (Electron + Vite dev server,
  en segundo plano). Automatización con PowerShell:
  `System.Windows.Automation` (UI Automation, `InvokePattern` por nombre
  accesible de botón) para navegar y pulsar controles, y
  `System.Drawing`/`System.Windows.Forms.Screen` para capturas de pantalla
  de verificación visual. `taskkill` sobre el proceso principal de Electron
  al terminar.
- Resultado real: arranque correcto (agente en marcha, Gateway conectado);
  diálogo de confirmación React verificado en vivo sobre un trabajo fallido
  real (`LUX-8APM`) y cancelado con «Volver» sin ejecutar nada; ficha de
  proyecto verificada abriendo y cerrando la del proyecto `test` sin
  guardar; campos Proyecto/Rama visibles en el detalle de un trabajo real;
  Trabajos, Proyectos, Conversaciones, Laboratorio y Ajustes navegables sin
  errores visibles, todos con datos reales (30 trabajos, 17 conversaciones,
  3 proyectos). Detalle completo en `TEST-RESULTS.md`,
  entrada `2026-08-21 15:00`.
- Archivos modificados: `TEST-RESULTS.md` (esta entrada de smoke test).
- Decisiones: ninguna nueva.
- Riesgos o límites: la primera técnica de automatización probada (clic de
  ratón por coordenadas) resultó poco fiable en este entorno porque el foco
  de la ventana volvía intermitentemente a esta sesión de Claude Code entre
  llamadas a PowerShell; no es un problema de Luxy, se resolvió cambiando a
  UI Automation. No se ejecutó ninguna API real, trabajo nuevo, evaluación
  del Laboratorio, migración ni deploy. El único job existente tocado
  (`LUX-8APM`) sólo se leyó y su diálogo de reintento se canceló.
- Estado nuevo: smoke test manual completado, **ningún fallo funcional
  encontrado**. `LUXY-CONSOLIDATION-001` sigue `done`.
- Siguiente paso exacto: ninguno de producto — a la espera de que Daniel
  autorice el commit de esta entrada y decida, junto con ChatGPT/Codex y
  Claude, el nuevo `MASTER-PLAN.md`.

### 2026-08-21 13:50 — Claude — LUXY-CONSOLIDATION-001 (documentación sincronizada, checkpoint final, cierre)

- Estado anterior: línea canónica fusionada (`e40268a`), sólo un worktree
  restante, `git stash@{0}` auditado y descartado, memoria MCP reindexada y
  verificada. Faltaba sincronizar la documentación de continuidad y repetir
  el checkpoint completo antes de cerrar la tarea.
- Objetivo: dejar `AI-WORK-PROTOCOL.md`, `CURRENT-TASK.md`,
  `PROJECT-STATE.md`, `MASTER-PLAN.md` y `LOCAL-ACTIONS.md` coherentes con el
  estado real, sin presentar la consolidación como trabajo pendiente, y
  ejecutar el checkpoint final: `git status`, `git worktree list`, lint,
  typecheck, suite, build, `git diff --check` y comprobación de secretos.
- Archivos modificados:
  - `AI-WORK-PROTOCOL.md`: nueva sección 9 «Memoria MCP / codebase-memory»
    (precedencia código→documentación→MCP→handoffs, cuándo reindexar, qué no
    hacer con `graph.db.zst`), referencias cruzadas añadidas en la sección 2
    (inicio de sesión) y la 8 (relevo entre IAs); secciones 9–11 antiguas
    renumeradas a 10–12 para mantener la secuencia.
  - `CURRENT-TASK.md`: reescrito por completo. Sustituye el conjunto disperso
    de tareas antiguas (`CONSOLIDATE-WORKTREES-001`, `BUG-HUNYUAN-002`,
    `GIT-CHECKPOINT-001`, más el histórico de `F0`–`F4`/`P0.x`/`LA-0xx`) por
    un único checkpoint activo que resume `LUXY-CONSOLIDATION-001` de
    principio a fin, remite al `CHANGELOG-WORK.md` para el detalle
    cronológico en vez de duplicarlo, y deja explícito que no hay tarea
    siguiente todavía (el nuevo `MASTER-PLAN.md` empresarial se define
    después, con Daniel, ChatGPT/Codex y Claude juntos).
  - `PROJECT-STATE.md`: cabecera actualizada — línea canónica, HEAD, y una
    nota de que las entradas anteriores de «consolidación en curso» son
    historial, no estado pendiente.
  - `MASTER-PLAN.md`: cabecera actualizada; fila `CONSOLIDATE-WORKTREES-001`
    de la tabla de incidencias pasada de `in_progress` a `done` con motivo y
    fecha; `BUG-HUNYUAN-002` anotada como código ya verificado en `e40268a`.
  - `LOCAL-ACTIONS.md`: `LA-026` (borrar `.codebase-memory.pre-merge-backup/`,
    opcional, comando incluido) y `LA-027` (auditar las 12 vulnerabilidades
    de `npm audit` sin `--force`, pospuesto deliberadamente).
  - `DECISIONS.md`, `AGENTS.md`, `CLAUDE.md`, `README.md`: revisados
    (`grep` dirigido por `consolidat`/`worktree`); no necesitaban cambios —
    describen arquitectura y política general, no un estado puntual que la
    consolidación haya invalidado.
- Comandos ejecutados para el checkpoint final: `git status --short
  --branch`, `git worktree list`, `git diff --check`, `npm run lint`,
  `npm run typecheck`, `npm test`, `npm run build`, y un escaneo de patrones
  de secretos (`sk-…`, `api_key`, `service_role`, `Bearer`, bloques PEM)
  sobre los documentos tocados en toda la sesión.
- Resultado real: `git worktree list` → una sola línea (la copia canónica);
  lint sin incidencias; typecheck sin errores; suite **94 archivos, 1.641
  pasadas, 9 omitidas, 0 fallos**; build correcto en los cuatro workspaces;
  `git diff --check` sin salida; los dos archivos de claves siguen sin
  seguimiento y sin coincidencias de patrones de secreto en la documentación
  tocada.
- Decisiones: ninguna nueva.
- Riesgos o límites: la documentación (7 archivos) sigue sin commitear,
  pendiente de autorización explícita de Daniel — no se asumió que el
  «adelante» de un bloque anterior cubriera también este. `npm install`
  reportó 12 vulnerabilidades (5 moderate, 6 high, 1 critical); registradas
  en `LA-027`, sin `npm audit fix` ejecutado por instrucción explícita.
  `.codebase-memory.pre-merge-backup/` sigue en disco (permiso denegado para
  borrarlo por comando); `LA-026` lo deja como acción manual opcional. No hay
  validación manual de UI pendiente conocida, pero nadie ha visto todavía en
  pantalla el diálogo de confirmación de `Studio.tsx` ni la ficha de
  proyecto corriendo de verdad.
- Estado nuevo: **`LUXY-CONSOLIDATION-001` = `done`.**
- Siguiente paso exacto: ninguno de producto — a la espera de que Daniel
  autorice el commit de esta documentación y decida, junto con ChatGPT/Codex
  y Claude, el nuevo `MASTER-PLAN.md` para la etapa de Luxy Organization.

### 2026-08-21 13:20 — Claude — LUXY-CONSOLIDATION-001 (memoria MCP reindexada sobre la línea canónica)

- Estado anterior: `git worktree list` reducido a la copia canónica
  (`e40268a`); el índice MCP (`codebase-memory-mcp`) no se había reindexado
  explícitamente desde la fusión, aunque el watcher en segundo plano ya lo
  había actualizado de forma autónoma.
- Objetivo: verificar y forzar el checkpoint de memoria MCP sobre la línea
  canónica, comprobar que recupera arquitectura/módulos/contexto reales, y
  decidir el destino de `.codebase-memory.pre-merge-backup/`.
- Herramientas usadas: `mcp__codebase-memory-mcp__list_projects`,
  `index_status` (antes y después), `index_repository` (modo `full`,
  `persistence: true`), `get_architecture`, `search_graph`.
- Resultado real:
  1. `index_status` reveló que el índice ya tenía
     `git.head_sha: e40268a1a5687145dbd510c01fd4d8c64062d2b0` y
     `git.base_sha: 65ca161...` — coincide exactamente con el commit
     canónico actual. El watcher en segundo plano ya lo había refrescado tras
     la fusión y la limpieza de worktrees.
  2. Se forzó de todos modos un reindex explícito (`index_repository`,
     `mode: full`, `persistence: true`) como checkpoint verificado, no sólo
     confiado al watcher. Resultado: mismos 4.474 nodos / 14.190 aristas,
     `status: indexed`, artefacto persistido en `.codebase-memory/graph.db.zst`.
     9 archivos `parse_partial` (demos HTML, migraciones SQL, `markdown.ts`,
     `secure-storage.test.ts`) — best-effort, ninguno crítico para la
     estructura del código TypeScript. 0 archivos `skipped`.
  3. Verificación de recuperación real: `get_architecture` devuelve los ocho
     paquetes correctos del monorepo (`desktop`, `agent`, `gateway`, `shared`,
     `remote-protocol`, `remote-crypto`, `migrations`, `setup-machine`) con
     conteos de nodos coherentes. `search_graph` con la consulta
     `"buildProjectProfileUpdate resolveHttpRequestTimeout"` — dos símbolos
     que se integraron o verificaron en esta misma sesión — los localiza
     exactamente en `apps/desktop/src/renderer/project-profile.ts:61-144` y
     `apps/agent/src/providers/http-provider.ts:113-117`. La memoria MCP
     corresponde al código real de `e40268a`.
- Archivos modificados: `.codebase-memory/graph.db.zst` y
  `.codebase-memory/artifact.json` (regenerados por la herramienta; no se
  editaron a mano, según la regla de `CLAUDE.md`).
- Decisión sobre `.codebase-memory.pre-merge-backup/`: con el reindex
  verificado, el backup ya no hace falta. Intenté eliminarlo
  (`rm -rf .codebase-memory.pre-merge-backup`) pero el entorno denegó el
  permiso para ese comando. Queda pendiente que Daniel lo borre manualmente
  (`C:\Users\daniel\Desktop\Luxy\.codebase-memory.pre-merge-backup\`) o
  autorice explícitamente el comando; no bloquea el resto de la
  consolidación.
- Pruebas: no aplica (operación de indexación, no de código).
- Decisiones: ninguna nueva.
- Riesgos o límites: la cobertura del índice es best-effort; los 9 archivos
  `parse_partial` no son código TypeScript de producto crítico. El backup
  `.codebase-memory.pre-merge-backup/` sigue en disco, pendiente de limpieza
  manual.
- Estado nuevo: memoria MCP consolidada y verificada contra `e40268a`.
- Siguiente paso exacto: sincronizar la documentación final
  (`PROJECT-STATE.md`, `CURRENT-TASK.md`, `MASTER-PLAN.md`, `DECISIONS.md`,
  `LOCAL-ACTIONS.md`, `AI-WORK-PROTOCOL.md`, `AGENTS.md`, `CLAUDE.md`,
  `README.md`) y ejecutar el checkpoint final completo.

### 2026-08-21 13:00 — Claude — LUXY-CONSOLIDATION-001 (últimos tres worktrees eliminados)

- Estado anterior: quedaban `lux-timeout-deepseek`, `phase-4d-session-host` y
  `ux-001-detalle-trabajo` sin auditar contra `e40268a`, más el propio
  `luxy-consolidate-worktrees`, ya redundante tras la fusión.
- Objetivo: completar la matriz de esos tres worktrees con evidencia
  funcional concreta en las tres áreas que pidió Daniel explícitamente
  (timeout/reintentos/diagnóstico DeepSeek, preservación de código de Remote,
  detalle de trabajos), y dejar `git worktree list` con sólo la copia
  canónica.
- Comandos ejecutados: delegado a un subagente de sólo lectura — `git status
  --short --branch`, `git diff` por archivo, `git show e40268a:<ruta>`,
  `git merge-base --is-ancestor <head> e40268a`, `git ls-tree -r e40268a
  --name-only`, lectura directa de código — sin ninguna mutación de git.
  Verificación propia adicional: `grep -n "resolveHttpRequestTimeout\|
  outputBudgetExhausted\|retryable === false"
  apps/agent/src/providers/http-provider.ts` contra el checkout ya fusionado,
  confirmando las tres funciones en las líneas 113, 227 y 834.
- Resultado real, añadido a `.claude-consolidation-matrix.md`:
  - `lux-timeout-deepseek` (sin commits propios, `65ca161`): los tres bloques
    funcionales sin commitear —`resolveHttpRequestTimeout()` (una llamada
    agentic usa el timeout completo del trabajo salvo que un lote imponga
    uno menor), el guard `retryable === false` en `shouldRetry`, y la
    detección de `outputBudgetExhausted` (DeepSeek-V4-Pro agotando la salida
    razonando, con o sin `finish_reason`)— están **literalmente idénticos**
    en `e40268a`, con los mismos tres tests nuevos en `providers.test.ts`.
    Sólo difiere el modelo por defecto de `live.test.ts` (prueba manual, no
    corre en CI), sin efecto funcional. Documentación de continuidad del
    worktree: contenido ya reflejado en los archivos consolidados.
  - `phase-4d-session-host` (HEAD `e27aa05`) y `ux-001-detalle-trabajo` (HEAD
    `6bd7077`): ambos worktrees estaban limpios (sin `M`/`??`) y sus HEAD son
    ancestros confirmados de `e40268a`
    (`git merge-base --is-ancestor` exit 0). Para Remote: los 15 archivos de
    `apps/desktop/src/main/remote-host/` (incluido `session-host.ts` + test)
    existen en el árbol de `e40268a` — verificación de preservación de
    código únicamente; Remote sigue pausado, ninguna ruta lo activa. Para
    detalle de trabajos: `callMetricsOf` (`studio-detail.ts:10`),
    `openWorktreeFolder` cableado por IPC (`shared/ipc.ts:330` +
    `preload/index.ts:23`) e `isProviderId` (`constants.ts:73`) presentes y
    cableados.
  - Ningún caso de "REQUIERE DECISIÓN DE DANIEL" en estos tres worktrees.
- Archivos modificados: `.claude-consolidation-matrix.md` (scratch, no
  versionado) — tres secciones nuevas añadidas al final, sin tocar las
  anteriores.
- Comandos de eliminación ejecutados, con autorización previa de Daniel de
  eliminar todo worktree sin trabajo único: `git worktree remove --force`
  para `lux-timeout-deepseek`, `phase-4d-session-host` y
  `ux-001-detalle-trabajo`; y, al comprobar que `luxy-consolidate-worktrees`
  quedaba limpio y en el mismo commit `e40268a` que la copia canónica (ya
  redundante como worktree separado), también para ese. `git worktree prune`
  después de los cuatro.
- Resultado real: los cuatro `git worktree remove` terminaron sin error.
  `git worktree list` muestra únicamente
  `C:/Users/daniel/Desktop/Luxy e40268a [feat/luxy-desktop]`.
- Pruebas: ninguna nueva (no se tocó código de producto en este paso); la
  verificación fue lectura y comparación contra el estado ya probado de
  `e40268a`.
- Decisiones: ninguna nueva.
- Riesgos o límites: las ramas locales `luxy/timeout-deepseek-agentic`,
  `luxy/phase-4d-session-host`, `luxy/ux-001-detalle-trabajo` y
  `luxy/consolidate-worktrees` siguen existiendo (sólo se retiraron las
  carpetas de trabajo, no las ramas). No se ha hecho push de ninguna rama.
- Estado nuevo: los ocho worktrees originales de `LUXY-CONSOLIDATION-001`
  quedan reducidos a uno solo, la copia canónica.
- Siguiente paso exacto: reindexar la memoria MCP sobre la línea canónica y
  decidir el destino de `.codebase-memory.pre-merge-backup/`; después,
  sincronizar la documentación final y ejecutar el checkpoint de cierre.

### 2026-08-21 12:30 — Claude — LUXY-CONSOLIDATION-001 (auditoría de git stash@{0})

- Estado anterior: `git stash@{0}` conservaba el snapshot de cambios locales
  del checkout principal previos al fast-forward (20 archivos rastreados + 5
  sin seguimiento), sin auditar.
- Objetivo: clasificar cada archivo del stash antes de decidir si se descarta,
  siguiendo la instrucción explícita de Daniel de no borrarlo sin mirar.
- Comandos ejecutados: `git diff --stat "stash@{0}^1" "stash@{0}"` (cambios
  rastreados), `git ls-tree -r --name-only "stash@{0}^3"` (archivos sin
  seguimiento capturados), comparación dirigida por título de prueba
  (`comm -23` sobre los patrones `it(`/`describe(` de `agent.test.ts` y
  `live.test.ts`), comparación por encabezado (`comm -23` sobre `## LA-`,
  `| F`, `###`) para `LOCAL-ACTIONS.md`, `MASTER-PLAN.md`, `PROJECT-STATE.md`
  y `TEST-RESULTS.md`, y diff directo contra HEAD para `catalog.ts`,
  `catalog-fetch.ts`, `types.ts`, `useCatalog.ts` y el bloque CSS
  `.model-catalog-list`.
- Resultado real, por archivo:
  - **YA INTEGRADO / REEMPLAZADO POR IMPLEMENTACIÓN POSTERIOR** (sin ninguna
    diferencia semántica útil frente a `e40268a`): `CHANGELOG-WORK.md`,
    `CURRENT-TASK.md`, `LOCAL-ACTIONS.md`, `MASTER-PLAN.md`, `PROJECT-STATE.md`,
    `apps/agent/src/agent.test.ts`, `apps/agent/src/providers/live.test.ts`
    (cero títulos de prueba únicos frente a HEAD), `apps/desktop/src/renderer/pages/Config.tsx`,
    `Conversations.tsx`, `Laboratory.tsx`, `Setup.tsx`, `apps/desktop/src/renderer/styles.css`
    (el bloque `.model-catalog-list > li { border: 0 }` que documentaba
    `F4.1-UI2` ya está byte a byte en HEAD), `packages/shared/src/models/catalog.ts`,
    `catalog-fetch.ts`, `catalog-fetch.test.ts`, `registry.test.ts`,
    `router-v2.test.ts`, `types.ts`, `packages/shared/src/telegram/commands.test.ts`,
    y el archivo sin seguimiento `apps/desktop/src/renderer/useCatalog.ts` (la
    versión de HEAD es estrictamente más nueva: ya tiene el estado `loading`
    que la del stash no tenía).
  - **ANTIGUO/DESCARTABLE**: `deploy-gateway.bat`, `rebuild-and-start-luxy.bat`,
    `rebuild-luxy.bat`, `start-luxy.bat` (sin seguimiento) — versiones que
    redirigían a `lux-auto-init-git`, ya identificado como un error de una
    tarea anterior; HEAD trae las versiones autocontenidas correctas.
  - **ÚNICO Y NECESARIO**: cinco encabezados de `TEST-RESULTS.md`
    (`F4.1-T6`, `F4.3-UI`, `F4.1-T7`, `F4.1-UI`, `F4.1-UI2`, todos
    2026-08-11) ausentes en el historial de `e40268a`. El código que
    documentan ya estaba confirmado presente por otra vía (ver arriba); eran
    únicamente el rastro histórico de validación manual de Daniel, huérfano
    porque las ramas divergieron antes de que `luxy/consolidate-worktrees`
    los heredara.
- Archivos modificados: `TEST-RESULTS.md` — los cinco registros rescatados,
  con una nota que explica su procedencia y por qué no representan trabajo
  pendiente.
- Pruebas: ninguna (cambio puramente documental).
- Decisiones: ninguna nueva.
- Riesgos o límites: ninguno detectado; la clasificación cubre el 100% de los
  25 archivos del stash.
- Estado nuevo: `git stash@{0}` queda vacío de contenido útil no rescatado;
  listo para `git stash drop` una vez que Daniel lo confirme.
- Siguiente paso exacto: `git stash drop stash@{0}` (mantener `stash@{1}`,
  ajeno a esta tarea); continuar con la matriz de los tres worktrees
  restantes.

### 2026-08-21 12:00 — Claude — LUXY-CONSOLIDATION-001 (línea canónica fusionada, primer lote de worktrees eliminado)

- Estado anterior: bloque 1 (confirmaciones React + ficha de proyecto)
  commiteado en `luxy/consolidate-worktrees` como `e40268a`, sin push. El
  checkout principal (`feat/luxy-desktop`) seguía en `65ca161` con cambios
  locales sin commit ya confirmados como duplicados o superados por el merge
  pendiente.
- Objetivo: con autorización explícita de Daniel, (a) portar los campos
  `Proyecto`/`Rama` que faltaban de `lux-auto-init-git` en `Studio.tsx`, (b)
  convertir `luxy/consolidate-worktrees` en la línea canónica fusionándola en
  `feat/luxy-desktop`, y (c) eliminar físicamente los worktrees ya confirmados
  sin trabajo único.
- Archivos modificados:
  - `apps/desktop/src/renderer/pages/Studio.tsx` (en `luxy-consolidate-worktrees`):
    añadidos `Proyecto` (tras Origen) y `Rama` (tras Modelo) al `Readout` del
    detalle, copiados de `lux-auto-init-git`.
- Comandos ejecutados, en orden:
  1. `npm run typecheck` / `npm run lint` en `luxy-consolidate-worktrees` tras
     el cambio de `Studio.tsx` — limpios.
  2. `git add` + `git commit` en `luxy-consolidate-worktrees` → `e40268a`.
  3. En el checkout principal: `git stash push -u -m "pre-merge snapshot..."`
     con la lista explícita de los archivos locales ya confirmados como
     duplicados/superados (catálogo de modelos, páginas de Desktop, `.bat`),
     dejando fuera del stash los archivos sensibles/ajenos (demos, claves,
     `.codebase-memory/`).
  4. `mv .codebase-memory .codebase-memory.pre-merge-backup` — colisionaba con
     la versión versionada que trae el merge (el índice MCP es regenerable,
     nunca se edita a mano).
  5. `git merge --ff-only luxy/consolidate-worktrees` → fast-forward limpio
     `65ca161..e40268a`, 88 archivos.
  6. `npm install` — `node_modules` llevaba desde 2026-08-01 sin refrescar;
     sin este paso `npm run typecheck` fallaba con errores de tipos falsos
     (`callMetrics`, `workspacePath`, `resumeJobId` "no existen") causados por
     una versión de dependencia desincronizada del `package-lock.json` recién
     fusionado, no por el código.
  7. `npm run typecheck`, `npm run lint`, `npm test`, `npm run build` en el
     checkout principal ya fusionado.
  8. `git worktree remove --force` para `lux-auto-init-git`, `lux-bug-hunyuan`
     y `luxy-work-update-001`.
- Resultado real: fast-forward limpio; typecheck y lint sin incidencias; suite
  completa **94 archivos, 1.641 pasadas, 9 omitidas, 0 fallos**; build correcto
  en shared/agent/desktop/gateway. Los tres `git worktree remove` terminaron
  sin error. `git worktree list` confirma que sólo quedan
  `lux-timeout-deepseek`, `luxy-consolidate-worktrees`, `phase-4d-session-host`
  y `ux-001-detalle-trabajo` además del checkout principal.
- Decisiones: ninguna nueva más allá de las ya registradas en la entrada
  anterior.
- Riesgos o límites: `git stash@{0}` de este checkout conserva el snapshot
  previo al merge (recuperable, no descartado) por si algo de esos archivos
  locales resultara tener valor no detectado; `.codebase-memory.pre-merge-backup/`
  conserva el índice MCP local anterior por la misma razón, aunque es
  regenerable. Ninguno de los dos se ha borrado todavía. Las ramas locales
  `luxy/auto-init-git`, `lux/bug-hunyuan-backcompat` y
  `luxy/work-update-001-studio` siguen existiendo (sólo se retiró la carpeta de
  trabajo, no la rama). No se ha hecho push de `feat/luxy-desktop` ni de
  `luxy/consolidate-worktrees`.
- Estado nuevo: `feat/luxy-desktop` (este checkout) es ahora la línea canónica
  con todo el bloque 1 integrado, en `e40268a`, 21 commits por delante de
  `origin/feat/luxy-desktop`. `LUXY-CONSOLIDATION-001` sigue `in_progress`.
- Siguiente paso exacto: auditar `lux-timeout-deepseek`, `phase-4d-session-host`
  y `ux-001-detalle-trabajo` con el mismo procedimiento de matriz antes de
  proponer su eliminación (sus HEAD ya están incluidos como commits en la línea
  fusionada, así que es probable que tampoco tengan trabajo único, pero
  `lux-timeout-deepseek` tiene cambios sin commitear sin comparar todavía).
  Decidir con Daniel qué hacer con `git stash@{0}` y
  `.codebase-memory.pre-merge-backup/`. Ningún commit de este checkout se ha
  hecho todavía sobre la documentación de continuidad más allá de lo que trajo
  el fast-forward — falta decidir si se commitea este propio registro.

### 2026-08-21 11:30 — Claude — LUXY-CONSOLIDATION-001 (bloque 1: ficha de proyecto + confirmaciones)

- Estado anterior: `luxy/consolidate-worktrees` (`11dff48`) identificado como
  base de convergencia de ocho worktrees. Matriz de comparación completa contra
  `lux-bug-hunyuan`, `lux-auto-init-git` y `luxy-work-update-001` en
  `C:\Users\daniel\Desktop\Luxy\.claude-consolidation-matrix.md` (scratch, no
  versionado). Dos decisiones de Daniel resueltas: (a) arquitectura de
  confirmación bloqueante = diálogo React embebido para toda la app; (b)
  integrar ya el bloque único de `lux-auto-init-git`.
- Objetivo: aplicar esas dos decisiones sobre este worktree.
- Archivos leídos: `Studio.tsx` y `Laboratory.tsx` de este worktree (patrón
  `pendingConfirmation`/`confirm-layer`/`confirm-dialog`);
  `apps/desktop/src/renderer/pages/Config.tsx`, `project-profile.ts` y
  `project-profile.test.ts` de `lux-auto-init-git`; su `styles.css` (bloques
  `.project-profile__*`/`.project-checks*`); su `DECISIONS.md` (`D-034` a
  `D-036`).
- Archivos modificados:
  - `apps/desktop/src/renderer/pages/Studio.tsx`: sustituidos los dos
    `window.confirm()` de `decide()`/`retry()` por el mismo patrón de estado +
    diálogo React que ya usaba `Laboratory.tsx`. La comprobación de proveedor
    histórico (`isProviderId`) se mantiene, ahora tras aceptar el diálogo, igual
    que antes se hacía tras aceptar el `window.confirm()`.
  - `apps/desktop/src/renderer/pages/Config.tsx`: `ProjectsPage` incorpora el
    panel «Ficha · alias» completo (nombre visible, descripción, tipo, stack,
    instrucciones, comandos de comprobación estructurados, timeout y los
    cuatro permisos), conservando los botones `onOpenProject` que ya existían
    en este worktree. `toggleHostChecks` se sustituye por el checkbox
    `allowHostChecks` dentro de la ficha.
  - Nuevos: `apps/desktop/src/renderer/project-profile.ts` y
    `project-profile.test.ts` (lógica pura de la ficha, copiados de
    `lux-auto-init-git` sin cambios).
  - `apps/desktop/src/renderer/styles.css`: añadido el bloque
    `.project-profile__*`/`.project-checks*`/`.project-list` con su
    media-query, copiado de `lux-auto-init-git`.
  - `DECISIONS.md`: añadidas `D-034`, `D-035`, `D-036` (texto de
    `lux-auto-init-git`, sin cambios) y `D-037`, nueva, que documenta
    explícitamente por qué se descartó el diálogo nativo IPC de
    `lux-bug-hunyuan` en favor del patrón React ya existente.
  - `TEST-RESULTS.md`: entrada de esta comprobación.
- Comandos ejecutados: `npm run typecheck`; `npx vitest run
  apps/desktop/src/renderer/project-profile.test.ts
  apps/desktop/src/shared/ipc.test.ts`; `npm test`; `npm run lint`; `npm run
  build`.
- Resultado real: typecheck sin errores; 38/38 pruebas focalizadas; suite
  completa 94 archivos, 1.641 pasadas, 9 omitidas, 0 fallos; lint sin
  incidencias; build correcto en los cuatro workspaces.
- Decisiones: `D-037` (nueva, ver `DECISIONS.md`).
- Riesgos o límites: no se portaron los campos `Proyecto`/`Rama` que
  `lux-auto-init-git` añadía al detalle de `Studio.tsx` (la matriz los marcó
  como fusión manual pendiente, fuera del alcance ya decidido); no se tocó
  `lux-bug-hunyuan` ni `luxy-work-update-001` todavía; ninguno de los tres
  worktrees comparados se ha eliminado.
- Estado nuevo: bloque 1 de `LUXY-CONSOLIDATION-001` cerrado en este worktree.
  Sigue `in_progress` a nivel de tarea completa.
- Siguiente paso exacto: decidir si se portan los campos `Proyecto`/`Rama` de
  `Studio.tsx` (`lux-auto-init-git`); revisar si queda algo más que rescatar de
  `lux-bug-hunyuan` fuera del bloque de diálogo ya resuelto; con eso,
  `lux-auto-init-git` pasaría a eliminable. `luxy-work-update-001` ya es
  eliminable sin condiciones según la matriz.

### 2026-08-21 11:45 — Claude — LUXY-CONSOLIDATION-001 (bloque 1, cierre)

- Estado anterior: bloque 1 verificado, pendiente sólo de decidir los campos
  `Proyecto`/`Rama` de `Studio.tsx` y de autorización de commit.
- Objetivo: cerrar el bloque 1 con la decisión de Daniel (portar los campos) y
  commitear localmente.
- Archivos modificados: `apps/desktop/src/renderer/pages/Studio.tsx` — añadidos
  `{ label: 'Proyecto', value: studio.detail.job.projectAlias }` tras Origen y
  `{ label: 'Rama', value: metadata['branch'] ?? 'sin rama' }` tras Modelo, en
  el `Readout` del detalle, copiados de `lux-auto-init-git` sin adaptar (los
  campos que la base tenía de más — métricas de llamadas, «abrir worktree» —
  se conservan intactos).
- Comandos ejecutados: `npm run typecheck`, `npm run lint`.
- Resultado real: typecheck sin errores, lint sin incidencias.
- Decisiones: ninguna nueva.
- Riesgos o límites: no se repitió la suite completa tras este cambio puntual
  de JSX (sin lógica nueva); el bloque 1 completo sí la tiene registrada en la
  entrada anterior.
- Estado nuevo: `lux-bug-hunyuan`, `lux-auto-init-git` y `luxy-work-update-001`
  quedan sin trabajo único pendiente frente a esta base, según la matriz
  actualizada en `.claude-consolidation-matrix.md` del checkout principal.
  Daniel autorizó el commit de este bloque en `luxy/consolidate-worktrees`
  (sin push).
- Siguiente paso exacto: commitear este bloque; después, pedir a Daniel
  confirmación explícita y separada para `git worktree remove` de los tres
  worktrees ya sin trabajo único, y para decidir el destino final de
  `luxy/consolidate-worktrees` (¿se convierte en `feat/luxy-desktop`? ¿push?).

### 2026-08-17 — Codex — GIT-CHECKPOINT-001

- Estado anterior: `luxy/auto-init-git` estaba publicado en `1b01fc3`, con 44
  archivos versionados modificados y 9 archivos nuevos del desarrollo posterior.
- Objetivo: consolidar el checkpoint local autorizado por Daniel antes de
  actualizar GitHub, sin incorporar la carpeta principal ni archivos sensibles.
- Archivos revisados: código, pruebas, documentación y lanzadores del worktree
  aislado; los archivos nuevos son políticas/pruebas de notificación y workspace,
  catálogo compartido y cuatro lanzadores `.bat` documentados.
- Comandos ejecutados: `gh auth status`, estado y remotos Git, comparación con
  GitHub, `git diff --check`, búsqueda de patrones de secretos y `npm.cmd run check`.
- Resultado real: GitHub conserva `1b01fc3`, pero no este checkpoint. El escaneo
  sólo encontró credenciales ficticias en pruebas de redacción; no hay claves
  reales en el alcance. Diff sin errores.
- Pruebas: lint y typecheck correctos; 88 archivos, 1.594 pruebas pasadas,
  9 omitidas y 0 fallos; build completo correcto.
- Decisiones: Daniel autorizó el commit y pidió push. El commit se hace sólo en
  `luxy/auto-init-git`. El push sigue sujeto a `allowPush: true` y a la segunda
  confirmación obligatoria; la configuración actual deja `allowPush` sin definir.
- Riesgos o límites: validaciones manuales `LA-024` y `LA-025` siguen pendientes;
  no bloquean conservar el checkpoint, pero sí cerrar funcionalmente esas tareas.
- Estado nuevo: checkpoint validado y autorizado para commit local.
- Siguiente paso exacto: crear el commit; después, activar `allowPush` y pedir la
  segunda confirmación antes de enviar la rama.

### 2026-08-11 12:10 — Codex — F4.8-T5-GATEWAY-GUARD

- Estado anterior: Studio mostraba una ruta preparada, pero el Gateway antiguo
  eliminaba el campo y cada trabajo creaba otro worktree.
- Evidencia: el log local muestra `LUX-8ZLC` a las 12:04 y la carpeta nueva
  correspondiente; el agente sólo reutiliza cuando recibe
  `resumeWorktreePath`.
- Resultado: Desktop comprueba que la respuesta del Gateway conserva
  exactamente la ruta solicitada. Si no, solicita cancelación y explica que hay
  que ejecutar `deploy-gateway.bat`.
- Archivos: `useStudio.ts` y prueba nueva de enlace de workspace.
- Pruebas: focalizadas 107/107; suite 1.594 pasadas, 9 omitidas; lint, typecheck
  y build correctos.
- Siguiente paso: desplegar Gateway, reconstruir y repetir `LA-024`.

### 2026-08-11 12:00 — Codex — UI-JOB-FOCUS

- Estado anterior: tras finalizar un trabajo, la ventana seguía dibujando los
  controles activos pero no aceptaba desplegables ni escritura.
- Causa observada en código: cada final/fallo crea un toast nativo de Electron
  incluso con la ventana enfocada; es el único efecto global del cierre y los
  avisos aparecen en las capturas del fallo. Confirmación manual pendiente.
- Archivos modificados: `apps/desktop/src/main/index.ts`, nueva política y su
  prueba, y documentación de continuidad.
- Resultado real: los toasts de trabajos se suprimen sólo cuando Luxy está
  visible y enfocado; siguen activos en segundo plano.
- Pruebas: focalizadas 34/34; suite 1.592 pasadas, 9 omitidas; lint, typecheck y
  build completos correctos.
- Riesgo: el bloqueo sólo puede darse por confirmado tras repetirlo en Electron
  sobre Windows.
- Siguiente paso exacto: `LA-025`.

### 2026-08-11 11:42 — Codex — F4.8-T5

- Estado anterior: cada tarea normal creaba otra carpeta; sólo un reintento de
  fallo podía recuperar su worktree.
- Objetivo: preparar la carpeta antes del prompt y reutilizarla en trabajos
  sucesivos.
- Causa demostrada: el contrato de creación no aceptaba un worktree elegido y
  Desktop no tenía una operación local para prepararlo.
- Archivos modificados: contratos shared/IPC, host y controlador del agente,
  handlers de Desktop y Gateway, Studio, estilos, pruebas y documentación.
- Resultado real: Studio prepara y abre una carpeta confinada, recuerda su
  selección ligada a máquina/proyecto, la transporta al trabajo y permite
  recuperar la ruta desde el historial. El agente reutiliza y protege el
  contenido existente.
- Pruebas: focalizadas 162/162; lint, typecheck, suite 1.590 pasadas y 9
  omitidas, y build completo correctos.
- Decisiones: sin migración; la ruta viaja en metadata existente. Conversaciones
  y Laboratorio no admiten worktrees preparados.
- Riesgos o límites: falta publicar Gateway y validación manual con proveedor;
  no se hizo deploy, commit ni push.
- Estado nuevo: implementado y verificado automáticamente.
- Siguiente paso exacto: ejecutar `LA-024`.

Registro cronológico y append-only. No reescribir una entrada anterior para que
parezca correcta; añadir una corrección nueva.

### 2026-08-20 — Codex — CONSOLIDATE-WORKTREES-001

- Estado anterior: fases terminadas y correcciones posteriores estaban repartidas entre varios worktrees, con riesgo de arrancar una rama antigua.
- Archivos y ramas integrados: `luxy/auto-init-git` y `luxy/phase-4d-session-host`.
- Resultado: commits de integración `82e728a` y `cbac4f2`; cada uno pasó `npm.cmd run check` (1.602 y 1.622 pruebas pasadas, respectivamente; 9 omitidas).
- Límites: quedan cambios sin commit en otros worktrees; se preservan y se integrarán por bloque. Los archivos personales y de claves no se versionan.
- Siguiente paso exacto: integrar los cambios pendientes de catálogo, timeout y compatibilidad sobre esta rama.

### 2026-08-20 — Codex — BUG-RATE-LIMIT-UX-001

- Archivos modificados: `http-provider.ts` y su prueba.
- Resultado: cada reintento HTTP 429 publica su espera en los eventos; el aviso final explica que se agotaron los intentos.
- Pruebas: `npm.cmd test -- --run apps/agent/src/providers/providers.test.ts`, 73 pasadas.
- Estado nuevo: commit local `ac38bcd`; sin llamadas reales, push, despliegue ni migraciones.

### 2026-08-20 — Codex — BUG-TIMEOUT-DEEPSEEK-001

- Archivos modificados: `http-provider.ts` y su prueba.
- Resultado: un límite de salida durante razonamiento sin texto visible se clasifica y explica sin revelar razonamiento ni reintentar inútilmente.
- Pruebas: `npm.cmd test -- --run apps/agent/src/providers/providers.test.ts`, 75 pasadas.
- Estado nuevo: commit local `0976308`; sin llamadas reales, push, despliegue ni migraciones.

### 2026-08-20 — Codex — BUG-HUNYUAN-002

- Estado anterior: el Studio reiniciado desde `luxy/ux-001-detalle-trabajo` rechazaba los trabajos históricos con `provider: hunyuan` y mostraba el error de Zod completo.
- Causa demostrada: la corrección previa quedó sin commit en el worktree `lux/bug-hunyuan-backcompat`; esta rama se creó desde una base anterior.
- Archivos modificados: contrato compartido, aliases y etiquetas de proveedores, protecciones de reintento/continuación y pruebas de esquema.
- Resultado: el historial se lee con identificadores seguros y las acciones de ejecución sólo aceptan proveedores reconocidos. Studio fue reconstruido y reiniciado desde esta rama.
- Validación automática: `npm.cmd run check` correcta, 1.582 pruebas pasadas y 9 omitidas; sin llamadas reales, push, despliegue ni migraciones.
- Corrección del reinicio: el primer lanzamiento directo apuntó por error a la raíz del monorepo y Electron mostró «Unable to find Electron app». Se cerró ese proceso y se abrió correctamente el paquete `apps/desktop`.
- Siguiente paso: completar la comprobación visual `LA-021`.

### 2026-08-20 — Codex — CATALOG-DETECTED-003

- Objetivo: integrar el bloque pendiente de catálogo sin confundir el proveedor histórico `hunyuan` con la familia de modelo `hy3`.
- Archivos modificados: catálogo y parser de `/v1/models` compartidos, tipos, vista de Configuración y pruebas de catálogo/registro.
- Resultado: `hy3` queda en la familia `other`; los modelos de texto nuevos detectados exponen sólo texto y streaming, sin herramientas, capacidades de agente ni contratos inventados. La lectura de trabajos con `provider: hunyuan` se conserva en el bloque de compatibilidad anterior.
- Pruebas: `catalog-fetch.test.ts` y `registry.test.ts`, 53 pasadas; `npm.cmd run typecheck`, exit 0.
- Límites: no hubo llamadas reales, push, despliegue ni migraciones. Quedan más cambios sin commit en otros worktrees por revisar.
- Siguiente paso exacto: crear el commit local y continuar con el siguiente bloque aislado.

### 2026-08-20 — Codex — COMMAND-POLICY-001

- Objetivo: usar una única política pura para validar los comandos de comprobación, tanto antes de guardarlos como justo antes de ejecutarlos.
- Archivos modificados: módulo compartido nuevo, exportación del paquete y adaptador compatible del agente.
- Resultado: la lista blanca y el rechazo de shell, evaluación, publicación y despliegue ya no pueden divergir entre consumidores.
- Pruebas: compilación de `@luxy/shared` y `apps/agent/src/agent.test.ts`, 76 pasadas.
- Siguiente paso exacto: commit local y continuar con el perfil de proyecto que consumirá esta política en Studio.

### 2026-08-20 — Codex — PROJECT-PROFILE-CORE-001

- Objetivo: integrar el contrato y el uso seguro del perfil local de proyecto sin esperar a la pantalla de edición.
- Archivos modificados: esquema compartido, prompt del agente y sus pruebas, cliente/repositorio/handler de Studio y pruebas de Gateway.
- Resultado: configuraciones antiguas siguen siendo válidas; nombre, descripción, stack e instrucciones se validan localmente. Sólo los trabajos editables reciben el contexto delimitado; conversaciones y evaluaciones siguen en sólo lectura. El historial acepta un filtro exacto por alias de proyecto antes de paginar.
- Pruebas: typecheck, compilación de Shared y 114 pruebas focalizadas de agente/Gateway correctas.
- Límites: falta integrar la interfaz de perfiles del worktree de origen. No hubo llamadas reales, push, despliegue ni migraciones.
- Siguiente paso exacto: commit local e integrar los controles de Studio sobre este contrato ya probado.

### 2026-08-20 — Codex — PROJECT-SCOPE-CORE-001

- Objetivo: impedir que una vista acotada mezcle trabajos de otro proyecto, incluso contra un Gateway anterior que ignore el filtro.
- Resultado: IPC, hooks y utilidades aceptan un alias validado; el cliente solicita el filtro y vuelve a filtrar localmente. La selección de máquina sólo acepta una que contenga el proyecto activo.
- Pruebas: typecheck, compilación de Shared y 36 pruebas de contexto/IPC correctas.
- Límite: la navegación y la barra visible permanecen pendientes; este commit no cambia todavía la pantalla que ve Daniel.

### 2026-08-20 — Codex — PROJECT-SCOPE-UI-001

- Resultado: cada proyecto abre Trabajos o Conversaciones acotados a su alias, bloquea el selector para no mezclarlo y permite volver explícitamente a la vista global.
- Defensa: si un Gateway anterior ignora el filtro, la interfaz elimina localmente lo ajeno y avisa de que el historial puede ser incompleto.
- Pruebas: typecheck, 362 pruebas de Desktop y build de Desktop correctos.
- Siguiente paso: integrar el editor ampliado del perfil de proyecto.

### 2026-08-10 — Codex — F4.8-T4

- Observación: el retry reanudaba la misma ruta y rama, pero el modelo recibía
  otra vez el prompt original y comenzaba anunciando la llamada 1; después el
  proveedor devolvía HTTP 503.
- Cambio: `buildProviderPrompt` añade instrucciones específicas de continuación
  cuando existe `resumeFromJobId` o `resumeWorktreePath`: inspeccionar el estado
  Git, conservar archivos y commits y continuar sólo con la parte incompleta.
- Archivos modificados: `apps/agent/src/job-runner.ts`,
  `apps/agent/src/agent.test.ts` y esta documentación de continuidad.
- Decisión: el reintento conserva un nuevo registro de auditoría, pero no se
  pretende conservar automáticamente el contexto interno del proveedor; el
  worktree y sus commits son la fuente de verdad.
- Riesgo abierto: HTTP 503 sigue siendo un fallo transitorio de MiniMax; esta
  mejora evita reiniciar el trabajo lógico, pero no puede reparar una caída del
  proveedor.
- Siguiente paso exacto: ejecutar las comprobaciones y reconstruir Desktop.

### 2026-08-10 — Codex — F4.8-T4b

- Observación: `LUX-H7SA` estaba cancelado con “Sin eventos todavía”; nunca
  había reclamado un worktree, por lo que no podía reanudarse.
- Cambio: Studio detecta la ausencia de `worktreePath` y crea un intento nuevo
  desde el proyecto base; los trabajos que sí tienen worktree conservan el
  flujo de reanudación.
- Verificación: lint, typecheck, Desktop 328/328 pruebas y build pasados.

### 2026-08-10 — Codex — F4.8-T4c

- Observación: Kimi devolvió “paso 2” y una pregunta aunque la tarea pedía
  completar la web en varias llamadas; Luxy lo clasificó como `completed` al no
  haber otra herramienta solicitada.
- Cambio: el prompt agentic exige continuar fases autónomas, no preguntar al
  usuario y responder sólo tras crear y comprobar todos los requisitos.
- Verificación: lint, typecheck, agente 76/76 pruebas y build de Desktop
  pasados.
- Riesgo: el modelo puede ignorar instrucciones; una validación semántica
  universal de “web completa” requiere criterios específicos por tarea.

### 2026-08-10 — Codex — F4.8-T4d

- Observación: Qwen devolvió HTTP 429 por límite de frecuencia.
- Cambio: las vueltas agentic reintentan ahora un 429 hasta tres intentos,
  respetando `Retry-After` y mostrando el tiempo de espera como evento; no se
  reintentan 401 ni errores con contenido parcial.
- Verificación: lint, typecheck, providers 72/72 y build de Desktop pasados.

### 2026-08-10 — Codex — F4.8-T1 — inicio

- Estado anterior: una carpeta sin repositorio Git hacía fallar el trabajo editable antes de crear el worktree.
- Objetivo: inicializar Git automáticamente cuando el proyecto permite edición y crear un baseline local seguro.
- Hipótesis: el bloqueo de la captura pertenece a la comprobación `isGitRepository`; el soporte existente sólo cubre repositorios Git sin `HEAD`.
- Archivos previstos: `apps/agent/src/git.ts`, `apps/agent/src/job-runner.ts`, pruebas del agente y documentación de seguridad/continuidad.
- Decisión: la inicialización será sólo para `allowEdits: true`, sin remoto, con `.gitignore` creado únicamente si falta y commit local `estado inicial`.
- Siguiente paso exacto: implementar y ejecutar la prueba focalizada.

### 2026-08-10 — Codex — F4.8-T1 — implementación

- Archivos modificados: `apps/agent/src/git.ts`, `apps/agent/src/job-runner.ts`, `apps/agent/src/agent.test.ts`, documentación de seguridad y continuidad.
- Resultado real: un proyecto editable sin Git crea `.gitignore` si falta, ejecuta `git init`, excluye secretos/dependencias/salidas y crea `estado inicial` con identidad local de Luxy; después continúa por `createWorktree`.
- Pruebas: `vitest run apps/agent/src/agent.test.ts` — **72/72 pasadas**; cubre `.env`, `node_modules`, archivos normales y mensaje del commit. `npm run lint` pasó. `typecheck` falló antes de compilar por falta de `@cloudflare/workers-types`; suite completa y build quedan pendientes.
- Decisiones: no se crea remoto; `.gitignore` existente nunca se sobrescribe; `allowEdits: false` sigue sin inicializar nada.
- Estado nuevo: implementado; verificación completa bloqueada por dependencia ambiental.
- Siguiente paso exacto: instalar/restaurar las dependencias autorizadas, reconstruir Desktop/agente y probar el flujo real en un proyecto no-Git.

### 2026-08-10 — Codex — F4.8-T2

- Estado anterior: **Reintentar trabajo** creaba otro trabajo y otro worktree, perdiendo el contexto de la página ya escrita.
- Cambio: Studio envía `resumeJobId`; Gateway valida propietario, máquina, proyecto, proveedor, modelo, prompt y estado terminal. El agente valida la ruta bajo `%LOCALAPPDATA%\Luxy\worktrees`, su pertenencia al repositorio base y la rama `luxy/...`, y reanuda el worktree.
- Archivos modificados: `packages/shared/src/schemas.ts`, `apps/gateway/src/handlers/studio.ts`, `apps/desktop/src/renderer/pages/Studio.tsx`, `apps/agent/src/git.ts`, `apps/agent/src/job-runner.ts`, `apps/agent/src/agent.test.ts`.
- Resultado real: implementado; el nuevo registro audita el intento, pero la ejecución continúa en la misma página/rama.
- Pruebas: nueva prueba de reanudación añadida; matriz completa pendiente por dependencia `@cloudflare/workers-types` ausente.
- Siguiente paso exacto: restaurar dependencias, ejecutar `npm run check` y validar manualmente el reintento de `LUX-L9CC`.

### 2026-08-10 — Codex — F4.8-T3

- Observación: el primer intento con auto-inicialización falló con `ENOENT` al escribir `C:\Users\daniel\Desktop\test\.gitignore`.
- Causa demostrada: la ruta configurada no existe en este portátil.
- Cambio: `ensureGitRepository` valida existencia y tipo de carpeta antes de escribir y devuelve un `GitError` accionable.
- Prueba añadida: ruta inexistente identificada como tal.
- Siguiente paso exacto: seleccionar la carpeta real del proyecto en Ajustes y reconstruir el agente con este cambio.

## Historial consolidado anterior al protocolo

### 2026-08-01 — ChatGPT Work — AUDIT-001

- Estado anterior: agente/gateway maduros; prioridad antigua centrada en
  Telegram y Remote.
- Objetivo: auditar el repositorio y reorientar el producto.
- Resultado real: se fijó Studio Windows como interfaz principal, Android como
  fase posterior, Telegram secundario y Remote pausado.
- Decisiones: coste 0 €, uso privado, sin iOS, sin push/deploy/migraciones sin
  autorización, Claude/Codex mediante CLI local.
- Evidencia: handoff técnico y auditoría del monorepo.
- Siguiente paso: primer vertical slice real de Studio.

### 2026-08-02 — ChatGPT Work — STUDIO-001

- Objetivo: máquina → proyecto → proveedor/modelo → trabajo → eventos →
  resultado/diff.
- Archivos: shared, gateway, agent, Desktop, documentación y migración `0005`
  preparada.
- Resultado real: parche `luxy-work-update-001.patch` aplicado en el worktree
  aislado `luxy-work-update-001`.
- Pruebas históricas: 1.260 pasaron y 14 se omitieron en Windows; build completo.
- Restricciones: `0004` Remote no era requisito de Studio; `0005` no debía
  aplicarse automáticamente.
- Siguiente paso: decisiones aplicar/descartar y Conversaciones.

### 2026-08-03 — ChatGPT Work — STUDIO-DECISIONS

- Objetivo: aplicar o descartar cambios de un trabajo desde Studio.
- Resultado real: decisiones persistentes mediante gateway/aprobaciones; aplicar
  crea commit en rama aislada y descartar limpia el worktree tras confirmación.
- Riesgos preservados: ninguna acción mezcla rama principal ni hace push.
- Siguiente paso: conversación persistente y comparación.

### 2026-08-03 — ChatGPT Work — CONVERSATIONS-001

- Objetivo: chat individual/A-B con streaming e historial.
- Resultado real: conversaciones sobre jobs/metadata, solo lectura, selección
  explícita de máquina/proyecto/proveedor/modelo y comparación de dos respuestas.
- Siguiente paso: memoria y aprendizaje local.

### 2026-08-03 — ChatGPT Work — MEMORY-001

- Objetivo: continuar conversaciones sin depender de memoria nativa de la API.
- Resultado real: bloque `LUXY_MEMORY`, parseo Zod, resumen/hechos/decisiones/
  plan/preguntas/lecciones, memorias relacionadas del mismo proyecto y feedback.
- Limitación conocida entonces: fallback desde el texto visible si el bloque no
  era válido.
- Siguiente paso: validar ejecución real con Kimi.

### 2026-08-04 — ChatGPT Work — CONVERSATIONS-FINALIZATION

- Problema observado: Kimi mostraba texto, pero el trabajo quedaba en
  `Respondiendo`.
- Iteraciones: lectura del último evento sin salto, señales terminales, cierre de
  socket, cancelación y recuperación de estados huérfanos.
- Causa final demostrada del bloqueo posterior al stream: el redactor trataba
  `inputTokens` y `outputTokens` como credenciales, los convertía en cadenas y
  la validación del outcome fallaba.
- Resultado real: respuestas normales pasan a `Guardado`, conservan duración,
  tokens y memoria; `Detener` funciona.
- Pruebas históricas: 91/91 para señales; 30/30 para outcome/tokens/memoria.
- Siguiente paso: feedback al primer clic.

### 2026-08-04 — ChatGPT Work — FEEDBACK-001

- Problema: el primer clic ya se persistía, pero la UI ignoraba el job devuelto
  por el gateway y una recarga podía ser absorbida por el polling.
- Resultado implementado: actualizar historial y detalle con la respuesta
  confirmada; bloquear botones mientras guarda.
- Pruebas históricas: 11/11 específicas, lint, tipos y build.
- Confirmación manual: pendiente de registrar en el worktree de Windows.

### 2026-08-04 — Daniel + ChatGPT Work — LONG-RESPONSE-OBSERVATION

- Estado anterior: conversación normal y memoria confirmadas por Daniel.
- Prueba manual: pedir una web completa a Kimi.
- Observado: unos 23 min 43 s, alrededor de 6.422 tokens de salida, HTML cortado
  a mitad y memoria de fallback llena de código.
- Diagnóstico: causa del corte no demostrada; límite de tokens y corte de
  conexión siguen siendo hipótesis competidoras.
- Incidencias: `LUXY-P0-001`, `LUXY-P0-002` y `LUXY-P0-003`.
- Siguiente paso: instrumentar finales de transporte y proteger memoria antes de
  tocar timeouts.

## Entradas bajo el nuevo protocolo

### 2026-08-04 — Codex Work — DOC-HANDOFF-001

- Estado anterior: contexto repartido entre handoff del 1 de agosto, parches,
  capturas y conversación.
- Objetivo: preparar continuidad completa para Claude y Codex en VS Code.
- Archivos leídos: `AGENTS.md`, `CLAUDE.md`, README, arquitectura, Desktop,
  schemas de memoria, SSE, proveedor HTTP, job runner, gateway, hooks de
  Conversaciones, migraciones y parches acumulados.
- Archivos modificados: sólo documentación raíz y referencias de documentación.
- Resultado real: fuente de verdad, plan maestro, tarea P0, decisiones,
  protocolo de relevo, acciones locales y resultados de prueba consolidados.
- Decisiones: no atribuir el corte largo a tokens sin evidencia; preservar
  memoria anterior; código largo como artefacto; cada paso queda documentado.
- Riesgos: el estado Git/migraciones exacto del worktree de Windows aún debe
  contrastarse allí.
- Comandos ejecutados: Prettier check, validación JSON/referencias,
  `npm run lint`, `npm run typecheck`, `npm test` y `npm run build`.
- Pruebas: formato, JSON, referencias, lint, tipos y build pasaron. La suite
  reprodujo 1.294 verdes, 9 omitidas, 9 fallos ambientales y dos suites
  Electron sin cargar; detalle en `TEST-RESULTS.md`.
- Estado nuevo: documentación creada y validada dentro de las limitaciones de la
  copia Linux; la suite global no se declara verde.
- Siguiente paso exacto: empaquetar el relevo y, en Windows, ejecutar `LA-002`
  antes de iniciar `P0.0`.

### 2026-08-05 08:38 — Claude Code — P0.0

- Estado anterior: `P0.0` pendiente; el estado Git y de migraciones del worktree
  de Windows sólo estaba supuesto desde la copia Linux.
- Objetivo: verificar el checkpoint real sin limpiar ni modificar código.
- Hipótesis o causa demostrada: no aplica; paso de verificación.
- Archivos leídos: `AGENTS.md`, `CLAUDE.md`, `PROJECT-STATE.md`,
  `CURRENT-TASK.md`, `MASTER-PLAN.md`, `DECISIONS.md`, `CHANGELOG-WORK.md`,
  `TEST-RESULTS.md`, `LOCAL-ACTIONS.md`, `AI-WORK-PROTOCOL.md`,
  `apps/agent/src/providers/sse.ts`, `apps/agent/src/providers/http-provider.ts`,
  `apps/agent/src/job-runner.ts`, `packages/shared/src/schemas.ts`,
  `apps/agent/src/conversation-job.test.ts`.
- Archivos modificados: sólo documentación (`CURRENT-TASK.md`,
  `CHANGELOG-WORK.md`, `TEST-RESULTS.md`, `PROJECT-STATE.md`).
- Comandos ejecutados: `git status --short --branch`, `git diff --stat`,
  `git log --oneline -3`, listado de `supabase/migrations`,
  `git apply --reverse --check` de los tres parches finales,
  vitest sobre las ocho suites de Conversaciones y `npm test`.
- Resultado real:
  - rama `luxy/work-update-001-studio`, HEAD `61fb7ee`, 29 archivos modificados
    y 22 sin seguimiento; 1.603 inserciones y 88 borrados sin confirmar;
  - migraciones presentes: `0001` a `0006`, con
    `0006_luxy_service_role_grants.sql` (384 B) sin seguimiento. Ninguna tocada;
  - los tres parches finales (`signal-finalization`,
    `outcome-token-finalization-fix`, `feedback-single-click-fix`) están
    **presentes**: `git apply --reverse --check` sale con código 0;
  - el fallback de memoria por 1.200 caracteres sigue vivo en
    `packages/shared/src/schemas.ts:200-211` y se usa en tres ramas de
    `parseConversationMemoryResponse`; `LUXY-P0-002` se confirma en código;
  - `apps/agent/src/providers/http-provider.ts` no emite hoy ninguna telemetría
    de final de transporte: `finishReason`, motivo de aborto y `finalUsageReceived`
    se descartan al convertir el turno en `LoopTurnResult`/`readStream`.
- Pruebas: suites de Conversaciones 57/57 passed. `npm test` completo en
  Windows: 68 archivos, 1.316 passed, 9 skipped, exit 0.
- Decisiones: ninguna nueva. Se mantiene `D-014`: no se toca `0005` ni `0006`.
- Riesgos o límites: los 9 fallos ambientales registrados el 2026-08-04 eran de
  la copia Linux; en Windows no aparecen. La línea base de esta máquina es
  verde, así que cualquier fallo posterior aquí es una regresión, no ambiente.
- Estado nuevo: `P0.0` done. Discrepancia 0005/0006 registrada: los archivos
  existen, no hay evidencia de que se hayan aplicado contra Postgres.
- Siguiente paso exacto: `P0.1`, telemetría segura del final de la respuesta en
  `apps/agent/src/providers/sse.ts` y `http-provider.ts`.

### 2026-08-05 08:51 — Claude Code — P0.1

- Estado anterior: `P0.0` done. El transporte sabía `finishReason` y
  `finalUsageReceived`, pero los descartaba: nadie observaba quién abortó ni
  cómo se cerró el cuerpo.
- Objetivo: dejar evidencia suficiente para explicar por qué termina una
  respuesta, sin guardar su contenido.
- Hipótesis o causa demostrada: ninguna causa nueva atribuida a `LUXY-P0-001`.
  Este paso construye la evidencia que falta, no la interpreta.
- Archivos leídos: `sse.ts`, `http-provider.ts`, `job-runner.ts`, `agent.ts`,
  `event-queue.ts`, `repository.ts`, `types.ts`, `constants.ts`, `schemas.ts`.
- Archivos modificados:
  - `packages/shared/src/constants.ts`: `STREAM_TRANSPORT_ENDS` y
    `RESPONSE_ABORT_SOURCES`.
  - `packages/shared/src/schemas.ts`: `responseTerminationSchema` y
    `formatResponseTermination`.
  - `packages/shared/src/types.ts`: tipos derivados y
    `ProviderRunResult.termination`.
  - `apps/agent/src/providers/sse.ts`: `onTransportEnd` con última señal,
    bytes, chunks y duración; `read_error` se marca antes de propagar.
  - `apps/agent/src/providers/http-provider.ts`: diagnóstico por petición,
    origen del aborto (`user`, `request_timeout`, `local_finalization`) y
    `no_stream`; el diagnóstico se cierra en `finally`, así que sobrevive a un
    flujo que revienta.
  - `apps/agent/src/job-runner.ts` y `agent.ts`: evento `log` con
    `metadata.responseTermination`; `deps.emit` acepta metadata.
  - Pruebas: `sse.test.ts`, `providers.test.ts`, `conversation-job.test.ts` y
    `packages/shared/src/response-termination.test.ts` (nuevo).
- Comandos ejecutados: `npx vitest run` por suite, `npm run lint`,
  `npm run typecheck`, `npm test`, `npm run build`.
- Resultado real: **verificado**. Suite completa 69 archivos, 1.334 passed,
  9 skipped, exit 0 (antes 68/1.316). Lint sin incidencias, typecheck y build
  correctos.
- Pruebas: 4 casos nuevos de señal de transporte en `sse.test.ts` (36/36),
  6 de diagnóstico en `providers.test.ts` (60/60), 1 en `conversation-job.test.ts`
  (3/3) y 7 en `response-termination.test.ts`.
- Decisiones: el diagnóstico viaja en `ProviderRunResult` y en la metadata del
  evento, no en una tabla nueva ni en el enum de estados. `D-014` intacta: cero
  migraciones.
- Riesgos o límites:
  - el camino agentic (`callTurn`) todavía no rellena `termination`; las
    conversaciones no lo usan, pero queda pendiente;
  - **hallazgo**: un `read_error` con texto parcial se reintenta entero, porque
    `shouldRetry` acepta los errores sin `status`. Observado en la prueba nueva:
    el intento siguiente vuelve a empezar en vez de recuperar. Es material para
    `P0.2`, no se ha cambiado aquí;
  - la telemetría no demuestra todavía qué pasó el 2026-08-04: hará falta la
    prueba manual `LA-006` cuando estén `P0.2`–`P0.4`.
- Estado nuevo: `P0.1` done; `P0.2` pendiente con el hallazgo del reintento
  anotado en `CURRENT-TASK.md`.
- Siguiente paso exacto: `P0.2`, decidir el reintento de un corte con contenido
  parcial en `http-provider.ts` y llevar los estados explícitos al `JobOutcome`
  de `job-runner.ts`.

### 2026-08-05 09:49 — Claude Code — P0.2

- Estado anterior: `P0.1` done. El transporte ya explicaba el final, pero seguía
  habiendo sólo dos resultados posibles, y un corte con texto parcial se
  reintentaba entero y acababa como fallo sin contenido.
- Objetivo: seis finales explícitos, conservar lo generado y dejar de repetir
  ciegamente una generación cortada.
- Hipótesis o causa demostrada: **reproducido**. La prueba nueva de
  `providers.test.ts` cuenta los intentos: antes tres, ahora uno cuando ya había
  texto. La otra rama sigue reintentando tres veces cuando no llegó nada.
- Archivos leídos: `http-provider.ts`, `job-runner.ts`, `api.ts`,
  `conversation.ts` del renderer, `schemas.ts`, `final-outcome.test.ts`.
- Archivos modificados:
  - `packages/shared/src/constants.ts`: `RESPONSE_OUTCOMES` y
    `RECOVERABLE_RESPONSE_OUTCOMES`.
  - `packages/shared/src/response-outcome.ts` (nuevo): `classifyResponseOutcome`,
    `isRecoverableOutcome`, etiquetas y explicaciones. Lógica pura.
  - `packages/shared/src/schemas.ts`: `responseOutcomeSchema`, y
    `responseOutcome`/`responseTermination` en `jobCompleteRequestSchema`.
  - `packages/shared/src/types.ts`, `index.ts`: tipos y export.
  - `apps/agent/src/providers/http-provider.ts`: `shouldRetry` no repite con
    texto delante; el texto parcial viaja en `finalText` aunque `ok` sea false;
    un timeout marca `timedOut`.
  - `apps/agent/src/job-runner.ts`: clasificación, conservación de la salida
    parcial, aviso con el motivo real y bloqueo de la memoria cuando el final no
    es `completed`.
  - `apps/gateway/src/handlers/api.ts`: persiste ambos campos en la metadata.
  - Pruebas: `response-outcome.test.ts` (nuevo), `providers.test.ts`,
    `conversation-job.test.ts`, `final-outcome.test.ts`.
- Comandos ejecutados: vitest por suite, `npm run lint`, `npm run typecheck`,
  `npm test`, `npm run build`.
- Resultado real: **verificado**. Suite completa 70 archivos, 1.356 passed,
  9 skipped, exit 0 (antes 69/1.334). Lint, tipos y build correctos.
- Pruebas: 15 casos de clasificación cubriendo los seis finales y la ausencia de
  diagnóstico; 3 nuevos de reintento y conservación en `providers.test.ts`;
  2 en `conversation-job.test.ts`; 2 en `final-outcome.test.ts`.
- Decisiones: `D-016` (un corte con contenido no se reintenta) y `D-017` (el
  final detallado viaja en metadata, el enum de Postgres no se toca). Ninguna
  migración.
- Riesgos o límites:
  - una cancelación manual todavía no conserva el texto parcial: el camino
    `cancelled` del gateway no guarda resultado. Queda para `P0.5`;
  - el camino agentic sigue sin `termination` y cae en la rama sin diagnóstico,
    que no inventa motivos;
  - `status: completed` deja de significar «respuesta entera». Toda pantalla
    debe leer `responseOutcome`; Studio aún no lo muestra, eso es `P0.5`.
- Estado nuevo: `P0.2` done. `P0.3` adelantado en parte: una respuesta que no
  termina bien ya no escribe memoria.
- Siguiente paso exacto: `P0.3`, sustituir
  `compactConversationMemoryFallback` (`packages/shared/src/schemas.ts:200`) por
  un estado explícito y añadir los detectores de código.

### 2026-08-05 10:53 — Claude Code — P0.2b y P0.3

- Estado anterior: `P0.2` done. Daniel repitió la prueba manual con Kimi K2.6 y
  aportó capturas de Studio y del panel del proveedor.
- Objetivo: explicar el corte con datos reales y arreglar las dos cosas que
  observó: la web cortada por la mitad y la memoria llena de código.
- Evidencia aportada por Daniel (**observado**): Kimi-K2.6, 753 tokens de
  entrada y **3.180 de salida**, primer token 8,5 s, duración 3 min 53 s en el
  proveedor y 237 s en Studio, 14 t/s. Respuesta cortada a mitad de HTML,
  marcada `Guardado`, y memoria mostrando el HTML como resumen.
- Hipótesis descartada con el código: **no fue el tope de tokens**. El tope
  efectivo para Kimi es 8.192 (`maxOutputTokens` por defecto del catálogo, la
  entrada `kimi-k2.6` no lo sube) y la respuesta paró en 3.180.
- Causa **reproducida**: `terminalDeadline` se armaba al ver una señal terminal
  y no se desarmaba nunca. Bastaba un `usage` sin `choices` a mitad de la
  respuesta para que Luxy cerrase el transporte un segundo después, aunque el
  modelo siguiera escribiendo. La prueba nueva de `sse.test.ts` falla contra el
  código anterior quedándose con `<html>` y descartando el resto.
- Archivos leídos: `sse.ts`, `http-provider.ts`, `agent.ts`, `catalog.ts`,
  `models/types.ts`, `conversation.ts` del renderer, y sólo los campos de
  límites de `%APPDATA%\Luxy\config.json` (ningún secreto).
- Archivos modificados:
  - `packages/shared/src/constants.ts`: `TERMINAL_GRACE_MS`,
    `SOFT_TERMINAL_GRACE_MS` y `CONVERSATION_MEMORY_STATUSES`.
  - `apps/agent/src/providers/sse.ts`: señales fuertes y débiles; el margen se
    cuenta desde el último evento y se desarma si deja de haber señal.
  - `apps/agent/src/providers/http-provider.ts`: `finish_reason` y memoria
    completa son fuertes; `usage` sin `choices` es débil con 15 s de silencio.
  - `packages/shared/src/schemas.ts`: `softTerminalGraceMs` en la configuración
    del proveedor; parser de memoria sin fallback, con estado explícito y
    `looksLikeCode`; `conversationMemoryStatus` en el resultado.
  - `packages/shared/src/types.ts`, `apps/agent/src/job-runner.ts`,
    `apps/gateway/src/handlers/api.ts`.
  - Pruebas: `sse.test.ts`, `providers.test.ts`, `conversation-memory.test.ts`
    (reescrita con la web real de la captura), `conversation-job.test.ts`.
- Comandos ejecutados: vitest por suite, `npm run lint`, `npm run typecheck`,
  `npm test`, `npm run build`.
- Resultado real: **verificado**. Suite completa 70 archivos, 1.366 passed,
  9 skipped, exit 0 (antes 1.356). Lint, tipos y build correctos.
- Pruebas: 3 nuevas de corte con datos en vuelo en `sse.test.ts`; 1 del margen
  por defecto en `providers.test.ts`; `conversation-memory.test.ts` pasa de 3 a
  9 casos, incluidos la web entera y el bloque válido con código dentro.
- Decisiones: `D-018` (señales fuertes y débiles; sustituye la parte de `D-011`
  que las igualaba) y `D-019` (la memoria no tiene fallback; cumple la
  corrección pendiente de `D-009`).
- Riesgos o límites:
  - **no está demostrado** que el corte de Daniel fuese exactamente este
    mecanismo: no había telemetría cuando ocurrió. Es la única causa
    reproducida, y la repetición con el build nuevo lo confirmará o no;
  - aunque el corte esté arreglado, **8.192 tokens de salida no dan para una
    página de 1.000–2.000 líneas**. Hace falta confirmar el tope real de
    Kimi K2.6 antes de subirlo: `LA-007`;
  - Studio todavía no dice que la memoria se conservó; sólo deja de
    contaminarla. Eso es `P0.5`.
- Estado nuevo: `P0.2b` y `P0.3` done.
- Siguiente paso exacto: `LA-006` y `LA-007` por parte de Daniel, y `P0.4` para
  cerrar la matriz de regresión (falta el caso 10, cancelación de punta a
  punta).

### 2026-08-05 11:15 — Claude Code — P0.3b

- Estado anterior: `P0.2b` y `P0.3` cerrados. Daniel repitió la prueba con el
  build nuevo y la web **seguía saliendo cortada**, esta vez sin panel de
  memoria.
- Objetivo: usar la telemetría de `P0.1` para decidir la causa con datos, en vez
  de seguir acumulando hipótesis.
- Método: consulta de sólo lectura a la base del proyecto con las credenciales
  locales del gateway, pidiendo únicamente metadata y longitudes. No se volcó ni
  se guardó contenido de las respuestas.
- **Causa demostrada** (no hipótesis):

  | Trabajo    | tokens salida | caracteres recibidos | guardado | transporte    | finish_reason | aborto  |
  | ---------- | ------------- | -------------------- | -------- | ------------- | ------------- | ------- |
  | `LUX-YJT9` | 3.180         | 7.716                | 4.000    | `done_marker` | `stop`        | ninguno |
  | `LUX-8B8T` | 2.720         | 7.691                | 4.000    | `done_marker` | `stop`        | ninguno |

  La llamada terminaba bien y la respuesta llegaba entera. El corte era nuestro,
  al guardar: `summary` estaba limitado a 4.000 caracteres para todo tipo de
  trabajo. Los últimos caracteres guardados (`<input ty`) coinciden exactamente
  con el punto donde se corta la captura de Daniel.

- **Corrección de una conclusión anterior:** en la entrada de `P0.2b` atribuí el
  corte al cierre local por señal débil. Ese fallo era real y está reproducido,
  pero `abortedBy: null` y `done_marker` demuestran que **no** fue lo que le
  pasó a Daniel. El arreglo se mantiene como endurecimiento; la explicación era
  incompleta y queda corregida aquí.
- Segundo hallazgo: `conversationMemoryStatus: invalid` en `LUX-8B8T` demuestra
  que el modelo **sí** devolvía su memoria. El bloque se descartaba entero por
  pasarse de los límites del esquema, y por eso desapareció el panel.
- Archivos modificados:
  - `packages/shared/src/constants.ts`: `MAX_TASK_RESULT_CHARS`,
    `MAX_CONVERSATION_RESULT_CHARS` y `MAX_TELEGRAM_SUMMARY_CHARS`.
  - `packages/shared/src/schemas.ts`: tope del resultado y `summaryTruncated`;
    `normalizeConversationMemory` recorta a los límites en vez de rechazar.
  - `apps/agent/src/job-runner.ts`: tope según el tipo de trabajo y aviso
    explícito si aun así no cabe.
  - `apps/gateway/src/handlers/api.ts`: la tarjeta de Telegram se recorta al
    renderizar, no al guardar.
  - Pruebas: `conversation-job.test.ts`, `conversation-memory.test.ts`,
    `final-outcome.test.ts`.
- Comandos ejecutados: vitest por suite, `npm run lint`, `npm run typecheck`,
  `npm test`, `npm run build`.
- Resultado real: **verificado**. Suite completa 70 archivos, 1.370 passed,
  9 skipped, exit 0 (antes 1.366). Lint, tipos y build correctos.
- Decisiones: `D-020` (el resumen de una conversación es la respuesta; nunca se
  pierde contenido en silencio) y corrección del alcance de `D-018`.
- Riesgos o límites:
  - los trabajos ya guardados **siguen truncados**: el contenido perdido no se
    puede recuperar, sólo dejará de ocurrir;
  - 7,7 K caracteres es lo que produjo el modelo, no lo que cabe. Con
    `max_tokens` en 8.192 el techo son unas 700 líneas de HTML: para 1.000–2.000
    sigue haciendo falta `LA-007`;
  - una conversación puede ahora guardar hasta 120 K caracteres y el listado de
    Studio los devuelve; si el historial crece mucho habrá que paginar o mover
    la respuesta al detalle. Anotado en `F2.3`.
- Estado nuevo: `P0.3b` done.
- Siguiente paso exacto: Daniel repite la prueba (`LA-006`) y confirma el tope
  de salida (`LA-007`); después `P0.4`.

### 2026-08-05 16:36 — Claude Code — P0.3c

- Estado anterior: `P0.3b` cerrado. Daniel probó con KAT Coder Pro v2.5 y recibió
  dos errores del proveedor mostrados como JSON crudo, en chino, precedidos de
  «fallo tras 3 intentos».
- Objetivo: que un fallo del proveedor se explique bien y no se le atribuya a
  Luxy. Los errores en sí son del proveedor y no se pueden arreglar desde aquí.
- Evidencia de producción (sólo lectura, sin volcar contenido):

  | Trabajo    | final       | finish_reason | tokens salida | caracteres | guardado | memoria           |
  | ---------- | ----------- | ------------- | ------------- | ---------- | -------- | ----------------- |
  | `LUX-3966` | `truncated` | `length`      | **8.192**     | 22.574     | 22.025   | `truncated_block` |
  | `LUX-Y4W5` | `completed` | `stop`        | 633           | 1.537      | 955      | `structured`      |
  | `LUX-LYTT` | `completed` | `stop`        | 600           | 1.098      | 805      | `structured`      |

  Los arreglos anteriores funcionan en real: 22.025 caracteres guardados donde
  antes cabían 4.000, `truncated` detectado por `finish_reason: length` y
  memoria `structured` en los turnos normales.

- Fallos de Luxy encontrados y corregidos:
  1. `RetryError` decía siempre «tras N intentos» usando el máximo configurado.
     Un 400 rechazado a la primera se anunciaba como «tras 3 intentos». Ahora
     cuenta los intentos reales y usa singular cuando toca.
  2. El envoltorio del reintento perdía el `status`, así que `describeHttpError`
     caía en la rama genérica y volcaba el cuerpo crudo de la respuesta. Ahora
     `RetryError` conserva el código y el describidor mira también dentro.
  3. Un 429 se reintentaba con backoff ciego ignorando `Retry-After`. Ahora se
     obedece la espera pedida, con tope de 60 s.
  4. Mensaje propio para el límite de plan (`UnaccessibleUser`,
     `not allowed to access`, `plan limited`): dice que no es un fallo de Luxy,
     que reintentar no ayuda y que se elija otro modelo. No se cambia de modelo
     solo (`D-004`).
- Archivos modificados: `packages/shared/src/backoff.ts`,
  `apps/agent/src/providers/http-provider.ts`, y sus pruebas en
  `format-budget.test.ts` y `providers.test.ts`.
- Comandos ejecutados: vitest por suite, `npm run lint`, `npm run typecheck`,
  `npm test`, `npm run build`.
- Resultado real: **verificado**. Suite completa 70 archivos, 1.379 passed,
  9 skipped, exit 0 (antes 1.370). Lint, tipos y build correctos.
- Riesgos o límites:
  - los 429 y los límites de plan **siguen ocurriendo**: son del proveedor.
    Luxy sólo los explica bien y espera lo que le piden;
  - `LUX-3966` demuestra que 8.192 tokens **sí** es un techo real alcanzable:
    22.574 caracteres, unas 700 líneas. `LA-007` deja de ser hipotético.
- Estado nuevo: `P0.3c` done.
- Siguiente paso exacto: `LA-007` (tope real por modelo) y `P0.4`.

### 2026-08-05 22:05 — Claude Code — MIGRACION-PC

- Estado anterior: el trabajo de `P0.0`–`P0.3c` vivía sólo en el worktree del
  ordenador `N-2278`, sin commitear. Esta copia estaba en `feat/luxy-desktop`
  con documentación del 2026-08-04, sin nada de Conversaciones.
- Objetivo: dejar este ordenador con el árbol idéntico al del worktree antiguo,
  porque `N-2278` ya no se va a usar.
- Hipótesis o causa demostrada: no aplica, es una migración.
- Archivos leídos: worktree remoto por UNC y sus metadatos de git.
- Archivos modificados: 60 archivos del árbol de trabajo, aplicados desde
  `luxy-work-update-001-COMPLETO.patch`. Previamente se respaldaron los
  documentos desactualizados de esta copia en
  `Desktop\luxy-recuperado\docs-de-esta-copia-2026-08-05\`.
- Comandos ejecutados: `git worktree prune -v`, `git checkout
luxy/work-update-001-studio`, `git apply --whitespace=nowarn`, `npm run build`,
  `npm test`, `npm run lint`, `npm run typecheck`, `npx prettier --check .`.
- Resultado real: parche aplicado limpio. `git worktree prune` eliminó dos
  registros que apuntaban a rutas de la máquina antigua y bloqueaban el
  `checkout`; no tocó ningún commit. `stash@{0}` sigue intacto.
- Pruebas: **1.379 pasadas, 9 omitidas, 0 fallos** en 70/70 archivos.
  `lint`, `typecheck` y `prettier --check` limpios. Detalle en
  `TEST-RESULTS.md`.
  Aviso útil para la próxima IA: la primera ejecución dio **25 fallos** con
  `Cannot read properties of undefined (reading 'safeParse')`. No era el parche:
  `packages/shared/dist` era de un build anterior y no tenía los esquemas
  nuevos. **Tras un cambio de rama o un parche grande hay que ejecutar
  `npm run build` antes que `npm test`.**
- Decisiones: no commitear todavía; `D-005` exige confirmación explícita. No
  copiar `config.json` por contener el token de máquina.
- Riesgos o límites: las 7.997 líneas siguen sin commit. El respaldo son las dos
  copias de `Desktop\luxy-recuperado\`, no git. Ver `D-016`.
- Estado nuevo: migración `completada` (`LA-008`). `LUXY-P0-LONG-RESPONSES`
  vuelve a estar `en curso`, ya no bloqueada.
- Siguiente paso exacto: `P0.4`, y `LA-007` (confirmar el tope real de salida por
  modelo). Antes, Daniel decide si se commitea lo recuperado en esta rama
  aislada.

### 2026-08-05 22:22 — Claude Code — P0.4

- Estado anterior: `P0.4` `pending`. Doce de los trece casos ya tenían prueba,
  repartidos entre cuatro archivos; faltaba el caso 10 y una lectura unificada.
- Objetivo: dejar la matriz de regresión completa, determinista y legible como
  tabla, sin red ni tokens.
- Hipótesis o causa demostrada: no aplica, es cobertura.
- Archivos leídos: `apps/agent/src/providers/sse.ts`,
  `apps/agent/src/providers/sse.test.ts`, `apps/agent/src/job-runner.ts`,
  `apps/agent/src/conversation-job.test.ts`,
  `packages/shared/src/response-outcome.ts`,
  `packages/shared/src/schemas.ts`, `packages/shared/src/constants.ts`.
- Archivos modificados: `apps/agent/src/response-matrix.test.ts` (nuevo, 19
  pruebas), `CURRENT-TASK.md`, `TEST-RESULTS.md` y este registro. **Ningún
  archivo de producción tocado**: la matriz no necesitó cambiar código, que es
  la señal de que `P0.1`–`P0.3c` dejaron el comportamiento donde debía.
- Comandos ejecutados: `npx vitest run apps/agent/src/response-matrix.test.ts`,
  `npx prettier --write`, `npm run lint`, `npm run typecheck`, `npm test`.
- Resultado real: los trece casos cubiertos. 1–9 como tabla `CASOS_TRANSPORTE`
  que pasa cuerpos reales por `sseData` y `TurnAssembler`; 10 de punta a punta
  con `runJob` y un `AbortController` que aborta durante el streaming; 11–13
  sobre `parseConversationMemoryResponse` y `looksLikeCode`. Las terminaciones
  no se escriben a mano a propósito: inventarlas convertiría la prueba en una
  comprobación de que el clasificador es coherente consigo mismo.
- Pruebas: **1.398 pasadas, 9 omitidas, 0 fallos** en 71 archivos. `lint`,
  `typecheck` y `prettier` limpios. Un único fallo durante el desarrollo:
  el estado válido de la memoria se llama `structured`, no `valid`.
- Decisiones: la matriz vive en `apps/agent`, no en `packages/shared`, porque
  el caso 10 necesita `runJob` y `packages/shared` no puede importar `node:*`.
- Riesgos o límites: el caso 10 usa un proveedor simulado. Que Studio pinte bien
  el estado cancelado es `P0.5` y sigue sin comprobarse a mano. `LA-006` y
  `LA-007` siguen pendientes de Daniel y ahora exigen `npm run setup:machine`.
- Estado nuevo: `P0.4` `done`. `LUXY-P0-LONG-RESPONSES` en curso, siguiente paso
  `P0.5`.
- Siguiente paso exacto: `P0.5`, interfaz de recuperación. Los datos ya existen
  (`RESPONSE_OUTCOME_LABELS`, `describeResponseOutcome`, `isRecoverableOutcome`);
  falta llevarlos a Studio y añadir **Continuar generación** sólo para los
  finales recuperables.

### 2026-08-05 23:40 — Claude Code — P0.5

- Estado anterior: `P0.5` `pending`. Todo el diagnóstico existía y viajaba en la
  metadata desde `P0.3c`, pero Studio no lo leía: pintaba `STATUS[status]`, y
  como una respuesta truncada se guarda con `status: completed`, la interfaz
  decía **«Guardado»** encima de una respuesta cortada por la mitad.
- Objetivo: que Daniel entienda qué pasó de verdad y pueda recuperar el trabajo
  sin pulsar Detener para forzar el final.
- Hipótesis o causa demostrada: causa demostrada. El fallo no era del transporte
  sino de la lectura: `status` y `responseOutcome` responden a preguntas
  distintas y la interfaz usaba el primero para contestar la segunda.
- Archivos leídos: `packages/shared/src/response-outcome.ts`,
  `packages/shared/src/constants.ts`, `packages/shared/src/schemas.ts`,
  `apps/desktop/src/renderer/conversation.ts`,
  `apps/desktop/src/renderer/pages/Conversations.tsx`,
  `apps/desktop/src/renderer/ui/primitives.tsx`.
- Archivos modificados: `packages/shared/src/schemas.ts`
  (`describeConversationMemoryStatus`), `apps/desktop/src/renderer/conversation.ts`
  (`conversationOutcomeView`, `conversationTerminationOf`,
  `conversationMemoryStatusOf`, `continuationMessageFor`),
  `apps/desktop/src/renderer/pages/Conversations.tsx`,
  `apps/desktop/src/renderer/conversation.test.ts` (10 pruebas nuevas), más
  `CURRENT-TASK.md`, `TEST-RESULTS.md`, `MASTER-PLAN.md`, `PROJECT-STATE.md` y
  este registro.
- Comandos ejecutados: `npm run build`,
  `npx vitest run apps/desktop/src/renderer/conversation.test.ts`,
  `npx prettier --write`, `npm run lint`, `npm run typecheck`, `npm test`.
- Resultado real: la tarjeta de respuesta muestra la etiqueta del final real,
  el aviso de qué hacer cuando no es `completed`, tokens y duración aunque la
  salida sea parcial, el texto parcial **también** cuando hay error, una frase
  por cada estado de memoria y el botón **Continuar generación** cuando procede.
- Pruebas: **1.408 pasadas, 9 omitidas, 0 fallos** en 71 archivos (antes 1.398).
  `lint`, `typecheck`, `build` y `prettier` limpios. Tres fallos durante el
  desarrollo, todos míos y todos por inventar valores en vez de leer el enum:
  faltaba el quinto estado de memoria (`rejected_code`) en el `switch`, la
  terminación de prueba llevaba un campo inexistente y le faltaba
  `finalUsageReceived`, y `'stream_end'` no es miembro de
  `STREAM_TRANSPORT_ENDS` (es `local_end`).
- Decisiones: (a) el botón usa `isRecoverableOutcome`, así que cubre también
  `timed_out` y no sólo los dos finales que nombra el apartado; una sola fuente
  de verdad, coherente con `describeResponseOutcome`. `cancelled` sigue fuera.
  (b) El botón **sólo rellena el compositor**, con el modelo original y un
  mensaje que nombra el motivo del corte; unir los fragmentos es `P0.6` y aquí
  no se concatena nada a ciegas. (c) El texto parcial se muestra siempre que
  exista, aunque haya `errorMessage`: no se esconden veintitrés minutos de
  generación detrás de un aviso rojo.
- Riesgos o límites: nada de esto se ha visto en pantalla todavía. Studio no
  arranca en este ordenador porque falta la configuración de máquina y cuatro
  secretos (`LA-010`), así que la comprobación es por pruebas, no visual. Sigue
  sin resolverse que una cancelación manual no guarde el texto parcial: la
  interfaz ya sabría pintarlo, pero el gateway no lo envía.
- Estado nuevo: `P0.5` `done`. `LUXY-P0-LONG-RESPONSES` en curso, siguiente paso
  `P0.6`.
- Siguiente paso exacto: `P0.6`. Definir primero dónde vive un artefacto largo y
  con qué límites, luego la unión con detección de solapamiento en
  `packages/shared`, pasando el parcial como dato no confiable.

### 2026-08-06 08:20 — Claude Code — P0.6a

- Estado anterior: `P0.6` `pending`. Studio ya sabía **pedir** la continuación
  (`P0.5`), pero nadie unía los fragmentos: el botón sólo rellenaba el
  compositor.
- Discrepancia encontrada al abrir, registrada antes de tocar nada: la
  documentación describe el trabajo como «sin commitear» sobre
  `luxy/work-update-001-studio` en `C:\Users\Daniel\Desktop\proyecto github\Luxy`
  (`LA-008`). El worktree real es `C:\Users\daniel\Desktop\Luxy`, rama
  `feat/luxy-desktop`, **árbol limpio**, y `P0.0`–`P0.5` ya están commiteados
  (`9012eda`, `16c6e9a`, `845c3cb`, `c6e5094`). El riesgo de las 7.997 líneas sin
  commit de `LA-008` **ya no existe**. No se limpió ni se movió nada.
- Objetivo: unir una respuesta cortada con su continuación sin duplicar texto y
  sin descartar nada sin evidencia.
- Hipótesis o causa demostrada: no aplica, es una capacidad nueva.
- Archivos leídos: `packages/shared/src/response-outcome.ts`,
  `packages/shared/src/constants.ts`, `packages/shared/src/index.ts`,
  `apps/desktop/src/renderer/conversation.ts`,
  `apps/desktop/src/renderer/pages/Conversations.tsx`,
  `apps/desktop/src/renderer/useConversations.ts`.
- Archivos modificados: `packages/shared/src/continuation.ts` (nuevo),
  `packages/shared/src/continuation.test.ts` (nuevo, 18 pruebas),
  `packages/shared/src/constants.ts` (cinco constantes nuevas),
  `packages/shared/src/index.ts`, `CURRENT-TASK.md`.
- Comandos ejecutados: `npm run build`, `npm test` (línea base),
  `npx vitest run packages/shared/src/continuation.test.ts`,
  `npx prettier --write`, `npm run lint`, `npm run typecheck`, `npm test`.
- Resultado real: `joinContinuation` decide dónde empieza lo nuevo con cinco
  estrategias —`overlap`, `resynced`, `restart`, `duplicate`, `appended`— y
  siempre dice cuál usó. `continuationTail` acota el final que se le enseña al
  modelo. Línea base antes de tocar nada: **1.408 pasadas**, igual que dejó
  `P0.5`.
- Pruebas: 18 nuevas, **1.426 pasadas, 9 omitidas, 0 fallos** en 72 archivos.
  Tres fallos durante el desarrollo, los tres por umbrales inventados en vez de
  medidos: el ancla de resincronización exigía 120 caracteres repetidos cuando
  un modelo repite una línea; el solapamiento mínimo de 24 dejaba fuera
  `      <li>Segundo</li>` (22 caracteres); y el corte por salto de línea de
  `continuationTail` usaba un tercio del trozo en vez de la mitad.
- Decisiones: (a) sin evidencia de continuidad **no se descarta texto**: se pega
  y se marca `needsReview`. Perder contenido es peor que una costura fea.
  (b) La resincronización sólo mira una ventana de 2.000 caracteres al principio
  de la continuación: buscar el ancla en todo el texto encontraría repeticiones
  legítimas más abajo y borraría contenido bueno. (c) `restart` se comprueba
  antes que el solapamiento, porque si la continuación contiene la respuesta
  entera, empalmar por el final la duplicaría.
- Riesgos o límites: al cerrar este subpaso la función todavía no la usaba
  nadie. Eso lo resuelve `P0.6b`, en la misma sesión.
- Estado nuevo: `P0.6a` `done`.
- Siguiente paso exacto: `P0.6b`, enlazar la continuación con su parcial y usar
  la unión en Studio.

### 2026-08-06 08:34 — Claude Code — P0.6b

- Estado anterior: `P0.6a` `done`, pero la unión no se usaba en ningún sitio.
  La continuación dependía por completo de que el modelo obedeciera el mensaje
  del compositor.
- Objetivo: que un turno sepa **qué respuesta continúa**, que el modelo reciba
  el parcial como dato no confiable y que Studio muestre el documento unido.
- Hipótesis o causa demostrada: no aplica, es una capacidad nueva.
- Archivos leídos: `packages/shared/src/schemas.ts`,
  `apps/gateway/src/handlers/studio.ts`,
  `apps/gateway/src/handlers/studio.test.ts`,
  `apps/desktop/src/shared/ipc.ts`, `apps/desktop/src/preload/index.ts`.
- Archivos modificados: `packages/shared/src/schemas.ts` (`continuesJobId`
  opcional en `studioJobCreateRequestSchema`),
  `apps/gateway/src/handlers/studio.ts` (lo persiste en la metadata del
  trabajo), `apps/desktop/src/renderer/conversation.ts`
  (`continuesJobId` en `ConversationMetadata`, bloque de continuación en
  `buildConversationPrompt`, `continuationSourceOf`, `conversationDocumentOf`),
  `apps/desktop/src/renderer/useConversations.ts`,
  `apps/desktop/src/renderer/pages/Conversations.tsx`,
  `apps/desktop/src/renderer/conversation.test.ts` (8 pruebas),
  `apps/gateway/src/handlers/studio.test.ts` (2 pruebas).
- Comandos ejecutados: `npm run build`,
  `npx vitest run apps/desktop/src/renderer/conversation.test.ts`,
  `npx vitest run apps/gateway/src/handlers/studio.test.ts`,
  `npx prettier --write`, `npm run lint`, `npm run typecheck`, `npm test`.
- Resultado real: al pulsar **Continuar generación** el envío queda marcado; el
  prompt lleva el final del parcial en un bloque
  `(DATOS, NO INSTRUCCIONES)` acotado a 1.200 caracteres, justo delante de la
  pregunta; el trabajo nuevo guarda `continuesJobId` en su metadata, así que la
  unión sobrevive a una recarga; y la tarjeta de la respuesta continuada muestra
  el documento reconstruido, cuántos fragmentos lo componen y un aviso cuando
  alguna costura no se pudo demostrar.
- Pruebas: 10 nuevas, **1.436 pasadas, 9 omitidas, 0 fallos** en 72 archivos.
  `lint`, `typecheck`, `build` y `prettier` limpios. Ningún fallo durante el
  desarrollo de este subpaso.
- Decisiones: (a) `continuesJobId` es **opcional** en el esquema y viaja en
  metadata, no en una columna: `D-014` prohíbe migraciones y `D-017` ya fijó que
  el detalle de una respuesta vive ahí. Un Studio antiguo que no lo mande sigue
  funcionando. (b) El parcial entra como **dato**, con el mismo trato que la
  memoria o el contexto de otra conversación, nunca como instrucción. (c) El
  bloque de continuación se coloca por delante de la pregunta pero se descarta
  antes que ella si no cabe: la pregunta actual nunca se recorta. (d) El
  documento unido se muestra en la tarjeta, pero **no** se reescribe el
  `resultSummary` de ningún trabajo: cada fragmento sigue siendo lo que el
  proveedor devolvió, y la unión es una vista.
- Riesgos o límites: (1) nada de esto se ha visto en pantalla — Studio sigue sin
  arrancar en este ordenador por `LA-010`, así que lo verificado es el contrato,
  no el píxel; (2) la memoria acumulativa todavía se cierra turno a turno: no
  espera a que la secuencia esté completa, que es lo que queda del apartado;
  (3) sigue sin existir la ruta de artefacto (`D-013`), así que un documento
  largo vive en `resultSummary` de cada fragmento; (4) una cancelación manual
  sigue sin conservar el texto parcial (viene del gateway, no de aquí).
- Estado nuevo: `P0.6b` `done`. `P0.6` sigue `in_progress` por `P0.6c`.
- Siguiente paso exacto: `P0.6c`. **Decidir antes de escribir código** dónde
  vive un artefacto largo y con qué límites: sin Supabase Storage ni nada
  facturable, el candidato natural es un archivo bajo
  `%LOCALAPPDATA%\Luxy\artifacts\<jobId>\` escrito por el agente, con el gateway
  guardando sólo la referencia. Esa decisión la aprueba Daniel antes de tocar
  código.

### 2026-08-06 09:20 — Claude Code — P0.8

- Estado anterior: `P0.6c` era el siguiente paso, pero Daniel arrancó Studio y
  observó un bucle de peticiones contra el gateway cada menos de 3 segundos.
  Esto pasa por delante: es gasto real contra Supabase.
- Objetivo: dejar de sondear lo que no puede haber cambiado.
- **Causa demostrada**, leyendo la salida de `wrangler` que pegó Daniel y el
  código del renderer: `useConversations` recargaba cada **1.500 ms** las
  opciones, la lista de trabajos y el detalle de **cada** respuesta visible,
  aunque llevara horas guardada. Con seis respuestas en pantalla son 8
  peticiones cada 1,5 s ≈ **19.200 a la hora**, y coincide con las 29.432 del
  panel en 60 minutos. `useStudio` hacía lo mismo cada 3 s.
- Archivos leídos: `apps/desktop/src/renderer/useConversations.ts`,
  `apps/desktop/src/renderer/useStudio.ts`, `apps/agent/src/agent.ts`,
  `packages/shared/src/schemas.ts`.
- Archivos modificados: `apps/desktop/src/renderer/conversation.ts`
  (`conversationPollDelayMs`, `conversationDetailsToFetch` y sus constantes),
  `apps/desktop/src/renderer/useConversations.ts`,
  `apps/desktop/src/renderer/useStudio.ts`,
  `apps/desktop/src/renderer/conversation.test.ts` (7 pruebas).
- Comandos ejecutados: `npm run build`,
  `npx vitest run apps/desktop/src/renderer/conversation.test.ts apps/desktop/src/renderer/useConversations.test.ts`,
  `npx prettier --write`, `npm run lint`, `npm run typecheck`, `npm test`.
- Resultado real, tres cambios:
  1. **el detalle de un trabajo terminado no se vuelve a pedir.** La lista ya
     trae el trabajo entero en cada vuelta y sirve de testigo: si el estado, el
     `completedAt` y el `resultSummary` no han cambiado y el trabajo ya había
     terminado, su detalle tampoco puede haber cambiado. Un trabajo vivo se pide
     siempre;
  2. **el ritmo depende de lo que pasa**: 1,5 s con algo corriendo, 10 s sin
     nada, 60 s con la ventana oculta. Al volver a la ventana se refresca en el
     acto, y enviar o detener recalcula el ritmo sin esperar al temporizador
     lento;
  3. **las opciones caducan a los 30 s** en vez de pedirse en cada vuelta.
- Cuentas, con una conversación de seis respuestas guardadas y nada corriendo:
  antes 8 peticiones cada 1,5 s (**≈19.200/h**), ahora 1 lista cada 10 s más las
  opciones cada 30 s (**≈480/h**). Con la ventana oculta, 60/h. Es una
  estimación aritmética a partir del código, no una medición: **la medición la
  tiene que dar el panel de Supabase de Daniel tras reiniciar Studio**
  (`LA-012`).
- Pruebas: 7 nuevas, **1.443 pasadas, 9 omitidas, 0 fallos** en 72 archivos.
  `lint`, `typecheck`, `build` y `prettier` limpios.
- Decisiones: (a) la cache de detalles vive en un ref y se sincroniza también al
  valorar y al cancelar; si se quedara atrás, el sondeo dejaría de refrescar ese
  trabajo, que es peor que la petición de más. (b) La ventana oculta manda sobre
  «hay algo corriendo»: si nadie mira, el streaming no urge. (c) **No he tocado
  el sondeo del agente** (`pollIntervalMs`, 2 s por defecto, ≈1.800 reclamaciones
  a la hora): es la decisión de arquitectura `0001`, vive en la configuración de
  máquina de Daniel y subirlo retrasa el arranque de los trabajos. Queda
  anotado en `LA-012` como decisión suya.
- Riesgos o límites: sin comprobación visual todavía; lo verificado es el
  contrato de las dos funciones puras, no el número real de peticiones. Si
  Daniel ve que una respuesta tarda hasta 10 s en aparecer estando la ventana
  en segundo plano, es esto y es deliberado.
- Estado nuevo: `P0.8` `done`.
- Siguiente paso exacto: Daniel reinicia Studio y confirma la caída de
  peticiones en el panel (`LA-012`). Después, `P0.6c`, que sigue bloqueado por
  la decisión de `LA-011`.

### 2026-08-06 09:40 — Claude Code — P0.9

- Estado anterior: `P0.8` bajó el sondeo en reposo, pero durante una generación
  Studio seguía preguntando cada 1,5 s por el texto de una respuesta que estaba
  produciendo un proceso hijo suyo.
- Objetivo, pedido por Daniel: reducir drásticamente las llamadas **sin perder
  funcionalidad**.
- Hecho observado en el código, no hipótesis: el agente corre en un utility
  process de Studio y ya publica `job.claimed`, `job.output`, `job.completed`,
  `job.failed` y `job.cancelled` con `jobId`
  (`packages/shared/src/agent-events.ts`); el renderer ya se suscribe en
  `useAgent.ts:112`. En una conversación, cada `provider_output` lleva el texto
  **acumulado** (`http-provider.ts:760`), que es justo lo que pinta la tarjeta.
- Archivos leídos: `packages/shared/src/agent-events.ts`,
  `apps/desktop/src/renderer/useAgent.ts`, `apps/desktop/src/preload/index.ts`,
  `apps/agent/src/agent.ts`, `apps/agent/src/job-runner.ts`,
  `apps/agent/src/providers/http-provider.ts`.
- Archivos modificados: `apps/desktop/src/renderer/conversation.ts`
  (`reduceLocalJobStream`, `activeJobsAreLocal`, `localFirstTokenMs`,
  `streamedLocally` en `conversationPollDelayMs`),
  `apps/desktop/src/renderer/useConversations.ts` (suscripción al bus local y
  recarga dirigida por evento), `apps/desktop/src/renderer/pages/Conversations.tsx`,
  `apps/desktop/src/renderer/conversation.test.ts` (8 pruebas).
- Comandos ejecutados: `npm run build`,
  `npx vitest run apps/desktop/src/renderer/conversation.test.ts`,
  `npx prettier --write`, `npm run lint`, `npm run typecheck`, `npm test`.
- Resultado real: durante una generación en esta máquina el texto se pinta
  desde el bus local, **sin ninguna petición**; el final de un trabajo dispara
  **una** recarga dirigida en vez de un sondeo a ciegas; y con todo lo vivo en
  local el sondeo baja de 1,5 s a 10 s. Una conversación completa pasa de ~40
  peticiones por minuto de generación a ~7.
- Pruebas: 8 nuevas, **1.451 pasadas, 9 omitidas, 0 fallos** en 72 archivos.
  `lint`, `typecheck`, `build` y `prettier` limpios.
- Decisiones: (a) **los eventos disparan la lectura, no la sustituyen.** Un
  evento local dice que el agente terminó, no lo que quedó guardado; el final
  real (`responseOutcome`, memoria, tokens) se sigue leyendo del trabajo
  persistido. El bus es best-effort y un proceso puede reiniciar. (b) Basta una
  respuesta viva de **otra** máquina para volver al sondeo de 1,5 s: de esa no
  llega ningún evento local, y perderla de vista sería perder funcionalidad.
  (c) Se conserva el contador de «primer texto» midiéndolo con el primer
  `job.output` local, porque durante el directo ya no se piden los eventos
  guardados.
- Riesgos o límites: (1) sin comprobación visual, como todo lo anterior;
  (2) el texto en vivo sigue recortado a 4.000 caracteres, que es lo que emite
  el proveedor por evento — comportamiento anterior, no una regresión nueva;
  (3) no toca el sondeo del agente al gateway.
- Estado nuevo: `P0.9` `done`.
- Siguiente paso exacto: `LA-012`, que ahora cubre `P0.8` **y** `P0.9`. Después,
  `P0.6c`, bloqueado por `LA-011`.

### 2026-08-06 09:55 — Claude Code — P0.6d

- Estado anterior: `P0.6c` bloqueado por `LA-011` (decisión de Daniel). Se coge
  lo que `P0.2` dejó apuntado como límite y aparcado para `P0.6`: una
  cancelación manual no conservaba el texto generado. La interfaz ya sabía
  pintarlo desde `P0.5`; el texto no llegaba.
- Objetivo: que pulsar **Detener** no cueste lo ya generado.
- Causa demostrada, leída en el código: `buildCancelledOutcome` sólo devolvía
  archivos modificados, worktree y duración; `handleJobCancelled` guardaba
  estado y metadata, sin `result_summary`. El texto recuperado existía en
  `recoveredText` y se tiraba.
- Archivos leídos: `apps/agent/src/job-runner.ts`, `apps/agent/src/agent.ts`,
  `apps/gateway/src/handlers/api.ts`, `apps/gateway/src/handlers/studio.ts`,
  `packages/shared/src/schemas.ts`.
- Archivos modificados: `packages/shared/src/schemas.ts` (`partialText` y
  `responseTermination` opcionales en `jobCancelledRequestSchema`),
  `apps/agent/src/job-runner.ts`, `apps/agent/src/agent.ts`,
  `apps/gateway/src/handlers/api.ts`,
  `apps/agent/src/response-matrix.test.ts` (caso 10 ampliado),
  `apps/gateway/src/handlers/cancelled-events.test.ts` (2 pruebas).
- Comandos ejecutados: `npm run build`,
  `npx vitest run apps/agent/src/response-matrix.test.ts`,
  `npx vitest run apps/gateway/src/handlers/cancelled-events.test.ts`,
  `npx prettier --write`, `npm run lint`, `npm run typecheck`, `npm test`.
- Resultado real: al cancelar, el agente manda lo generado —redactado y con el
  mismo tope que un resultado normal— junto al diagnóstico; el gateway lo guarda
  como `result_summary` y marca `responseOutcome: 'cancelled'` en la metadata.
  Sin texto no se inventa nada: ni resultado ni final.
- Pruebas: 2 nuevas y una ampliada, **1.453 pasadas, 9 omitidas, 0 fallos** en
  72 archivos. `lint`, `typecheck`, `build` y `prettier` limpios.
- Decisiones: (a) `cancelled` **sigue fuera** de `RECOVERABLE_RESPONSE_OUTCOMES`.
  El texto se conserva y se ve, pero no aparece **Continuar generación**: lo paró
  una persona y sabe por qué. Cambiar eso es otra decisión, no un efecto
  colateral. (b) Una cancelación **no escribe memoria**, igual que antes: sólo
  un final `completed` la sustituye (`D-019`). (c) Los campos nuevos son
  opcionales: un agente anterior sigue cancelando igual.
- Riesgos o límites: sin comprobación visual (`LA-010`/`LA-012`). El camino
  rápido de Studio (`finishConversationCancellation`, cuando el trabajo aún no
  llegó al agente) sigue cerrando sin resultado, y es correcto: ahí no hay texto
  que guardar.
- Estado nuevo: `P0.6d` `done`. `F2.13` del plan maestro pasa a `implemented`.
- Siguiente paso exacto: `P0.6c`, aún bloqueado por `LA-011`. Si Daniel prefiere
  abrir el bloque de aprendizaje antes, la evaluación de las diez ideas está en
  su respuesta y necesita que elija cuáles entran.

### 2026-08-06 13:05 — Claude Code — P0.6c

- Estado anterior: `P0.6c` bloqueado por `LA-011`. Daniel decidió: **archivo en
  su disco**, opción A.
- Objetivo: que una salida larga deje de vivir en una columna de texto y pase a
  ser un archivo que se pueda abrir (`D-013`).
- Hipótesis o causa demostrada: no aplica, es una capacidad nueva.
- Archivos leídos: `packages/shared/src/paths.ts`, `apps/agent/src/paths.ts`,
  `apps/desktop/src/main/ipc/handlers.ts`, `apps/desktop/src/shared/channels.ts`,
  `apps/desktop/src/shared/ipc.ts`, `apps/desktop/src/main/index.ts`.
- Archivos modificados: `packages/shared/src/artifacts.ts` (nuevo),
  `packages/shared/src/artifacts.test.ts` (nuevo, 12 pruebas),
  `packages/shared/src/constants.ts`, `packages/shared/src/schemas.ts`
  (`jobArtifactSchema`), `packages/shared/src/index.ts`,
  `apps/agent/src/artifacts.ts` (nuevo),
  `apps/agent/src/artifacts.test.ts` (nuevo, 5 pruebas),
  `apps/agent/src/job-runner.ts`, `apps/gateway/src/handlers/api.ts`,
  `apps/desktop/src/shared/channels.ts`, `apps/desktop/src/shared/ipc.ts`,
  `apps/desktop/src/preload/index.ts`,
  `apps/desktop/src/main/ipc/handlers.ts`, `apps/desktop/src/main/index.ts`,
  `apps/desktop/src/renderer/conversation.ts`,
  `apps/desktop/src/renderer/pages/Conversations.tsx`.
- Comandos ejecutados: `npm run build`,
  `npx vitest run packages/shared/src/artifacts.test.ts apps/agent/src/artifacts.test.ts`,
  `npx prettier --write`, `npm run lint`, `npm run typecheck`, `npm test`.
- Resultado real: cuando una respuesta de conversación es **larga y además un
  documento**, el agente la escribe en
  `%LOCALAPPDATA%\Luxy\artifacts\<jobId>\<LUX-XXXX>.<ext>`, el gateway guarda
  sólo la referencia (nombre, tipo, bytes, sha-256, fecha) en la metadata, y la
  tarjeta de Studio la muestra con un botón **Abrir carpeta**.
- Pruebas: 17 nuevas, **1.470 pasadas, 9 omitidas, 0 fallos** en 74 archivos.
  `lint`, `typecheck`, `build` y `prettier` limpios. Un fallo de lint durante el
  desarrollo: `ARTIFACT_KINDS` sólo se usa como tipo en `artifacts.ts` y
  `consistent-type-imports` exige `import type`.
- Decisiones: (a) **el nombre lo construye Luxy**, nunca el modelo: sale del
  `shortId` del trabajo filtrado a `[A-Z0-9-]`, y la extensión de un detector de
  contenido. Dejar que un texto generado elija nombre es dejarle elegir dónde
  cae. (b) Dos barreras, no una: el nombre se filtra al construirlo **y** la
  ruta final se comprueba contra la raíz antes de escribir. (c) Hacen falta las
  **dos** condiciones —largo y documento— para escribir archivo: una explicación
  de 10.000 caracteres es una respuesta que se lee, no un archivo que se abre.
  (d) El artefacto **no sustituye** al resultado: `resultSummary` sigue llevando
  el texto, así que nada cambia para quien sólo mira la tarjeta. (e) Si escribir
  falla, se avisa y el trabajo sigue: un artefacto es una mejora, no un
  requisito. (f) El renderer manda sólo el `jobId` por IPC, nunca una ruta: la
  raíz la calcula el proceso principal.
- Riesgos o límites: (1) el archivo vive en la máquina que lo generó — desde
  otra máquina la referencia se ve pero no el contenido, que es la pega conocida
  de la opción elegida; (2) nadie borra artefactos todavía: no hay caducidad ni
  cuota total, sólo el tope de 2 MB por archivo; (3) sin comprobación visual
  (`LA-012`); (4) sigue faltando cerrar la memoria acumulativa sólo cuando la
  secuencia esté completa, que era la otra mitad de `P0.6c`.
- Estado nuevo: `P0.6c` `done` en su parte de artefactos. `LA-011` resuelta.
- Siguiente paso exacto: `P0.7`, validación y cierre del bloque P0 — o el bloque
  de aprendizaje, si Daniel elige antes las ideas y el presupuesto.

### 2026-08-06 13:55 — Claude Code — F4.1-T1

- Estado anterior: el catálogo de modelos está **escrito a mano** en
  `models/catalog.ts`, con 8.192 tokens de salida para todos los modelos, un
  número que nunca se verificó. `LA-007` lleva abierta desde que `LUX-3966`
  terminó con `finish_reason: length` justo ahí.
- Objetivo, pedido por Daniel: que Luxy consulte los modelos y los precios
  reales de la pasarela en vez de creerse una lista estática.
- Investigación previa, con su resultado real: `https://api.hcnsec.cn/pricing`
  es una SPA del panel _New API_ y no se puede leer sin JavaScript; `/v1/models`
  y `/api/pricing` devuelven **401**. Por búsqueda web se confirma que es un
  relay público y gratuito de 新疆幻城网安 que agrupa 30–40 proveedores en
  formato OpenAI, con créditos de regalo y **sin SLA**. Conclusión: la lista
  sólo se puede obtener con la clave, luego la tiene que pedir Luxy.
- Archivos leídos: `apps/desktop/src/main/ipc/handlers.ts` (prueba de conexión
  existente), `apps/desktop/src/shared/ipc.ts`,
  `packages/shared/src/models/catalog.ts`,
  `apps/desktop/src/renderer/pages/Config.tsx`.
- Archivos modificados: `packages/shared/src/models/catalog-fetch.ts` (nuevo),
  `packages/shared/src/models/catalog-fetch.test.ts` (nuevo, 11 pruebas),
  `packages/shared/src/models/index.ts`,
  `apps/desktop/src/main/catalog-store.ts` (nuevo),
  `apps/desktop/src/main/ipc/handlers.ts`, `apps/desktop/src/main/index.ts`,
  `apps/desktop/src/shared/channels.ts`, `apps/desktop/src/shared/ipc.ts`,
  `apps/desktop/src/preload/index.ts`,
  `apps/desktop/src/renderer/pages/Config.tsx`.
- Comandos ejecutados: `npm run build`,
  `npx vitest run packages/shared/src/models/catalog-fetch.test.ts`,
  `npx prettier --write`, `npm run lint`, `npm run typecheck`, `npm test`.
- Resultado real: en **Modelos** hay un panel «Catálogo real de la conexión» con
  un botón que consulta `/v1/models` y, después, `/api/pricing`. El resultado se
  guarda con fecha en `%LOCALAPPDATA%\Luxy\catalog\<conexion>.json` y se pinta
  agrupado por familia, diciendo de cada modelo si se cobra **por tokens** o
  **por llamada**.
- Pruebas: 11 nuevas, **1.481 pasadas, 9 omitidas, 0 fallos** en 75 archivos.
  `lint`, `typecheck`, `build` y `prettier` limpios.
- Decisiones: (a) **manda `/v1/models`**: un precio suelto no inventa un modelo,
  y un modelo servido sin precio se lista igual marcado `unknown`. No saber lo
  que cuesta no es motivo para esconderlo. (b) El parseo de precios acepta
  **cualquier forma**: todos los campos son opcionales y hay `passthrough`.
  Todavía no se ha visto una respuesta real de esta pasarela y exigir campos
  haría que un cambio menor tirase el catálogo entero. (c) **No se convierten
  los multiplicadores a dinero.** `model_ratio` se guarda tal cual; traducirlo a
  yuanes exige saber la unidad de crédito de la pasarela, y un número inventado
  aquí sería peor que no dar ninguno. Se decide con la respuesta real delante.
  (d) La clave **no cruza el IPC**: el renderer manda sólo el identificador de
  conexión, la URL sale de la configuración guardada y la petición la hace el
  proceso principal, igual que la prueba de conexión existente.
- Riesgos o límites: (1) nadie ha ejecutado todavía la consulta contra la
  pasarela real, así que el parseo de precios está probado contra la forma
  **documentada** de _New API_, no contra su respuesta; (2) el catálogo real es
  **informativo**: todavía no alimenta `models/catalog.ts` ni el
  `maxOutputTokens` que se envía, que es lo que cerraría `LA-007`; (3) el
  archivo guardado no contiene claves, sólo nombres, multiplicadores y grupos.
- Estado nuevo: `F4.1` `implemented` en su primera mitad.
- Siguiente paso exacto: Daniel pulsa **Consultar a la pasarela** y me pasa lo
  que salga (`LA-014`). Con la respuesta real: ajustar el parseo si hace falta,
  traducir multiplicadores a coste y llevar el `maxOutputTokens` verificado al
  catálogo, que cierra `LA-007` y `F2.14`.

### 2026-08-06 14:05 — Claude Code — F4.1-T2

- Estado anterior: Daniel abrió **Modelos** y los **19 modelos del catálogo**
  salían «no disponible», cada uno con `la conexion "API China" no sirve el
modelo X`. Con la clave puesta y trabajos ejecutándose contra esa misma
  conexión ese mismo día.
- **Causa demostrada**, leída en el código: `buildRegistry` en
  `apps/desktop/src/renderer/pages/Config.tsx` pasaba `availableModels: []` con
  el comentario «sin sincronizar todavia: no se afirma que un modelo este
  disponible». Pero `ModelRegistry.resolve` hacía
  `status.availableModels.includes(apiModel)` sobre una lista vacía, que da
  `false`, no `null`. O sea: **afirmaba justo lo que el comentario decía que no
  iba a afirmar**. No era un fallo de la conexión ni del catálogo.
- Archivos leídos: `packages/shared/src/models/registry.ts`,
  `packages/shared/src/models/registry.test.ts`,
  `apps/desktop/src/renderer/pages/Config.tsx`.
- Archivos modificados: `packages/shared/src/models/registry.ts` (una lista
  vacía es «no se sabe», no «no sirve ninguno»),
  `packages/shared/src/models/registry.test.ts` (prueba del caso real),
  `apps/desktop/src/renderer/pages/Config.tsx` (la pantalla usa el catálogo real
  guardado cuando existe, y comparte ese estado con el panel de `F4.1-T1`).
- Comandos ejecutados: `npm run build`,
  `npx vitest run packages/shared/src/models/registry.test.ts`,
  `npx prettier --write`, `npm run lint`, `npm run typecheck`, `npm test`.
- Resultado real: sin catálogo consultado, los modelos salen **«sin comprobar»**
  en vez de «no disponible». Tras pulsar **Consultar a la pasarela**, la
  disponibilidad se calcula contra lo que la pasarela dice servir de verdad, con
  su fecha.
- Pruebas: 1 nueva, **1.482 pasadas, 9 omitidas, 0 fallos** en 75 archivos.
  `lint`, `typecheck`, `build` y `prettier` limpios.
- Decisiones: el arreglo va en `registry.ts`, no en la pantalla. Una conexión que
  funciona sirve **algo**, así que cero modelos sólo puede significar que nadie
  ha preguntado. Arreglarlo únicamente en la pantalla dejaría la misma trampa
  para el siguiente que construya un registro.
- Riesgos o límites: Daniel está viendo un Studio con el build anterior, así que
  ni este arreglo ni el panel de `F4.1-T1` aparecen hasta reconstruir y
  reiniciar (`LA-004`, `LA-012`, `LA-014`).
- Estado nuevo: corregido.
- Siguiente paso exacto: `LA-014` — reconstruir, pulsar el botón y devolver el
  JSON del catálogo.

### 2026-08-07 08:45 — Claude Code + Daniel — F4.1-T3 y despliegue

- Estado anterior: en `portatil-clase`, Conversaciones daba
  `el gateway respondio 404: ruta no encontrada` y 0 conversaciones.
- **Causa demostrada**: `gatewayUrl` de esa máquina apunta al Worker desplegado
  `https://luxy-gateway.dlux135.workers.dev`, y ese despliegue era **anterior a
  Studio**: tenía `/api/machines/*` y `/api/jobs/*` —por eso agente y gateway
  salían en verde— pero ninguna ruta `/api/studio/*`. No había nada escuchando
  en el 8787, así que no era wrangler local.
- Acción de Daniel, autorizada por él: `npx wrangler deploy` del gateway actual.
  Versión `096f2623-c6cc-4dcd-94d3-b41a12608ea4`.
- Verificación hecha desde aquí, sin credenciales: `GET /api/studio/options`
  devuelve **401**, no 404 ni 500. Los tres datos que da esa única respuesta:
  la ruta existe (el despliegue llegó), `envSchema` valida (los secretos están
  puestos en Cloudflare aunque no aparezcan en la lista de bindings), y la
  autenticación rechaza lo no autenticado.
- Por qué el despliegue no necesitó migración: todo lo de `P0.1`–`P0.9` viaja en
  `metadata` por diseño (`D-014`, `D-017`). El enum de Postgres no se tocó.
- Compatibilidad: la otra máquina sigue con el agente del 30 de julio y no se
  rompe, porque los campos nuevos del contrato son todos opcionales.

- Datos reales del catálogo, leídos de
  `%LOCALAPPDATA%\Luxy\catalog\hcnsec.json` el 2026-08-07 06:08 UTC: la
  pasarela sirve **22 modelos**, no los 19 del catálogo escrito a mano.
  - Sirve dos que el catálogo da por **no servidos**: `sensenova-6.7-flash-lite`
    y `sensenova-u1-fast`. Hay una prueba en `registry.test.ts` que afirma lo
    contrario y ahora es falsa.
  - Sirve uno que no existía cuando se escribió: `step-explore`.
  - **Cero precios**: `pricingAvailable: false` y `notice: null`, o sea que la
    ruta contestó algo que parseó pero sin entradas, y no había forma de saber
    qué.
- Archivos modificados: `packages/shared/src/models/catalog-fetch.ts`
  (`PricingProbe`, `describePricingProbes`, familias step/step-media/minimax/
  sensenova/router), `packages/shared/src/models/catalog-fetch.test.ts`
  (4 pruebas más), `apps/desktop/src/main/ipc/handlers.ts` (prueba tres rutas de
  precios y apunta código HTTP, claves y número de entradas de cada una),
  `apps/desktop/src/shared/ipc.ts`.
- Comandos ejecutados: `npm run build`, `npx vitest run packages/shared/src/models/`,
  `npx prettier --write`, `npm run lint`, `npm run typecheck`, `npm test`.
- Pruebas: 4 nuevas, **1.486 pasadas, 9 omitidas, 0 fallos** en 75 archivos.
- Decisiones: el aviso de «sin precios» pasa a decir **qué contestó cada ruta**.
  Un `sin precios declarados` mudo no se puede depurar; `/api/pricing: 200 con 0
entradas (success, data)` sí.
- Riesgos o límites: (1) el catálogo real sigue siendo informativo y no alimenta
  `models/catalog.ts` ni el `maxOutputTokens` efectivo; (2) la prueba de
  `registry.test.ts` sobre modelos «no servidos» está desmentida por los datos y
  hay que corregirla con criterio, no borrarla; (3) nada de `P0.6`–`P0.9` se ha
  visto funcionar todavía contra el gateway nuevo.
- Estado nuevo: gateway desplegado con el código actual; `LA-014` cumplida en su
  primera vuelta.
- Siguiente paso exacto: en Studio de desarrollo, comprobar Conversaciones ya sin
  404, y repetir **Consultar a la pasarela** para leer el diagnóstico de precios.

### 2026-08-09 — Codex — DOC-CHECKPOINT-002

- Estado anterior: la rama real estaba en `59870c6` y sincronizada con origen,
  pero `CURRENT-TASK.md`, `PROJECT-STATE.md`, `MASTER-PLAN.md` y
  `LOCAL-ACTIONS.md` todavía presentaban `P0.6c`, el push y partes de `F4.1`
  como pendientes.
- Objetivo: reconciliar la memoria canónica antes de continuar código.
- Hipótesis o causa demostrada: documentación de relevo no actualizada después
  de los commits `265fd64` y `59870c6`; comprobado con Git y el código actual.
- Archivos leídos: documentos obligatorios de relevo, historial reciente,
  catálogo, registro, instantánea real y pantalla de Modelos.
- Archivos modificados: `CURRENT-TASK.md`, `PROJECT-STATE.md`,
  `MASTER-PLAN.md`, `LOCAL-ACTIONS.md`, `CHANGELOG-WORK.md`.
- Comandos ejecutados: `git status --short --branch`, `git diff --stat`,
  `git log`, `git branch -r` y `git rev-parse` sobre ramas local/remotas.
- Resultado real: HEAD y `origin/feat/luxy-desktop` son `59870c6`; el rescate
  de Remote existe en origen como `e27aa05`; se preservan el cambio ajeno de
  `package-lock.json` y los archivos sin seguimiento.
- Pruebas: no aplica todavía; reconciliación documental y comprobaciones Git de
  solo lectura.
- Decisiones: continuar como `F4.1-T4`; no reabrir `P0.6c` ni repetir pushes.
- Riesgos o límites: precios y topes reales siguen sin evidencia; no se leen
  secretos ni se llama a la pasarela.
- Estado nuevo: `DOC-CHECKPOINT-002` `done`; `F4.1-T4` `in_progress`.
- Siguiente paso exacto: representar en el catálogo operativo los tres modelos
  observados que faltan, con capacidades conservadoras y pruebas sin red.

### 2026-08-09 — Codex — F4.1-T4

- Estado anterior: la lectura real de la pasarela contenía 22 modelos, pero
  `buildDefaultCatalog` conservaba 19 y una prueba afirmaba que dos SenseNova no
  se servían.
- Objetivo: llevar los tres modelos observados al catálogo operativo sin
  inventar capacidades, herramientas, precios ni límites.
- Hipótesis o causa demostrada: la instantánea sólo alimentaba
  `availableModels`; `step-explore`, `sensenova-6.7-flash-lite` y
  `sensenova-u1-fast` no tenían definición y por tanto no llegaban al registro.
- Archivos leídos: catálogo, tipos, registro y pruebas de modelos; pantalla de
  Modelos; persistencia y parseo de la instantánea real.
- Archivos modificados: `packages/shared/src/models/types.ts`, `catalog.ts`,
  `registry.ts`, `registry.test.ts`; `apps/desktop/src/renderer/pages/Config.tsx`;
  documentación canónica.
- Comandos ejecutados: Prettier, Vitest específico, `npm run lint`,
  `npm run typecheck`, `npm test`, `npm run build`, siempre mediante RTK.
- Resultado real: el catálogo operativo contiene los 22 identificadores. Los
  tres nuevos sólo declaran texto, quedan no agentic, sin herramientas, sin
  alias y con contrato no verificado. Un alias de familia exige ahora un modelo
  predeterminado explícito.
- Pruebas: primera ejecución específica: 49 pasadas y 1 fallo, porque la familia
  nueva inventaba `/sensenova`; corregido. Ejecución específica final: 88/88.
  Suite completa: 1.488 pasadas, 9 omitidas, 0 fallos en 75 archivos. Lint,
  tipos y build: exit 0. El primer `git diff --check` detectó los dos espacios
  finales usados como salto Markdown en dos líneas nuevas; se sustituyeron por
  párrafos y la repetición terminó con exit 0.
- Decisiones: representar disponibilidad observada no autoriza a afirmar tool
  calling, rapidez, precio o máximo de salida; se mantienen desconocidos.
- Riesgos o límites: el `maxOutputTokens` por defecto sigue siendo 8.192 y no se
  presenta como verificado; la segunda lectura de precios requiere `LA-014`.
- Estado nuevo: `F4.1-T4` `done`; `F4.1` `implemented`, pendiente de evidencia
  manual para precios y topes.
- Siguiente paso exacto: Daniel reconstruye Studio y repite **Consultar a la
  pasarela** (`LA-014`).

### 2026-08-09 — Codex + Daniel — F4.1-T5

- Estado anterior: Studio pedía `/v1/models` y después probaba tres rutas de
  precios; la pantalla mostraba el diagnóstico y repetía «sin precio» para cada
  modelo.
- Objetivo: dejar de consultar precios que la pasarela no publica.
- Hipótesis o causa demostrada: captura de Daniel con 22 modelos y tres sondeos
  sin entradas útiles: dos respuestas vacías y un 404.
- Archivos leídos: handler IPC del catálogo, pantalla de Modelos, contratos IPC,
  parser y pruebas del catálogo.
- Archivos modificados: `apps/desktop/src/main/ipc/handlers.ts`,
  `apps/desktop/src/renderer/pages/Config.tsx`, prueba de catálogo y documentos
  de continuidad/decisión.
- Comandos ejecutados: Prettier, Vitest específico, búsqueda de rutas de precio,
  `npm run lint`, `npm run typecheck`, `npm test`, `npm run build`.
- Verificación de llamadas: la búsqueda de `/api/pricing`, `/v1/pricing` y
  `/api/models` en `apps/desktop/src` devolvió 0 coincidencias y exit 1, que es
  la convención de `rg` cuando no encuentra resultados.
- Resultado real: **Actualizar modelos** realiza una sola petición a
  `/v1/models`. La interfaz muestra una nota neutra única y sólo lista nombres;
  desaparecen el diagnóstico de rutas y las etiquetas por modelo.
- Pruebas: 80/80 específicas; suite completa 1.488 pasadas, 9 omitidas, 0
  fallos en 75 archivos. Lint, tipos y build: exit 0. La primera comprobación
  del diff encontró un salto Markdown con whitespace final en `DECISIONS.md`;
  se sustituyó por un párrafo y la repetición quedó limpia.
- Decisiones: `D-022`; una conexión futura con API de precios documentada
  necesitará integración explícita. No se prueban rutas tentativas.
- Riesgos o límites: los campos antiguos de precio se conservan en el formato
  del snapshot para leer archivos existentes, pero no provocan red ni se pintan.
- Estado nuevo: `F4.1-T5` `done`; `LA-014` cerrada por decisión.
- Siguiente paso exacto: reconstruir/reiniciar Studio para cargar el renderer
  nuevo; el botón queda sólo para actualizar modelos.

### 2026-08-09 — Codex — F4.2-T1

- Estado anterior: Modelos mostraba catálogo y disponibilidad declarada por la
  conexión, pero no utilizaba la evidencia de trabajos ya guardados.
- Objetivo: resumir disponibilidad, velocidad, estabilidad y errores por modelo
  sin ejecutar benchmarks ni llamadas de proveedor.
- Hipótesis o causa demostrada: `StudioJob` ya conserva `model`, estado,
  `responseOutcome`, `durationMs`, fechas y error. No hace falta esquema nuevo.
- Archivos leídos: contratos de trabajos, gateway de Studio, hooks de historial,
  pantalla de Modelos y reglas de finales de respuesta.
- Archivos modificados: nuevos `model-evidence.ts` y
  `model-evidence.test.ts`, `Config.tsx` y documentación canónica.
- Comandos ejecutados: Prettier, Vitest específico, `npm run lint`,
  `npm run typecheck`, `npm test`, `npm run build`.
- Resultado real: al abrir Modelos se leen una vez hasta 100 trabajos. Por
  modelo exacto se muestran completas/observaciones, porcentaje, mediana de las
  completas, truncadas, interrumpidas, timeout, fallidas y canceladas aparte.
- Pruebas: 71/71 específicas; suite completa **1.494 pasadas, 9 omitidas, 0
  fallos** en 76 archivos. Lint, tipos y build: exit 0.
- Decisiones: (a) no inferir modelo desde proveedor; (b) cancelaciones no miden
  inestabilidad del modelo; (c) la velocidad usa sólo respuestas completas;
  (d) una lectura por apertura, nunca polling.
- Riesgos o límites: muestra máxima de 100 trabajos; ejecuciones con `model:
null` no pueden atribuirse; falta confirmación visual.
- Estado nuevo: `F4.2-T1` `done`; `F4.2` `implemented` inicialmente.
- Siguiente paso exacto: `LA-017`, reconstruir Studio y comprobar la vista.

### 2026-08-09 — Codex — F4.2-T2

- Estado anterior: las métricas sólo podían atribuir trabajos cuyo campo
  `model` ya contenía un identificador exacto; al pedir una familia, el modelo
  predeterminado resuelto por el agente podía perderse.
- Objetivo: conservar el `apiModel` realmente ejecutado y usarlo como evidencia
  en completados, fallos y cancelaciones, manteniendo compatibilidad con
  agentes y trabajos anteriores.
- Hipótesis o causa demostrada: el agente resolvía el modelo antes de invocar al
  proveedor, pero los contratos de resultado no transportaban ese dato hasta
  el gateway. Si el proveedor devuelve `usage.model`, ésa es la evidencia más
  precisa y debe prevalecer.
- Archivos modificados: `packages/shared/src/schemas.ts`,
  `apps/agent/src/job-runner.ts`, `apps/agent/src/agent.ts`,
  `apps/gateway/src/handlers/api.ts`,
  `apps/desktop/src/renderer/model-evidence.ts` y sus pruebas relacionadas.
- Comandos ejecutados: build de `@luxy/shared`, Prettier, Vitest específico,
  `npm run lint`, `npm run typecheck`, `npm test` y `npm run build`, mediante
  RTK.
- Resultado real: `executedModel` viaja en todos los finales. Gateway rellena
  `model` sólo si estaba vacío, conserva además `metadata.executedModel` y usa
  el modelo efectivo en la fuente de memoria de conversación. El agregador
  prefiere `job.model` y acepta la metadata sólo si es una cadena válida.
- Pruebas: primera matriz específica, 28 pasadas y 3 fallos porque Gateway
  cargaba el `dist` anterior de `@luxy/shared`; tras reconstruirlo, 30 pasadas y
  1 fallo real: la cancelación de una fixture heredada omitía `model` y no se
  trataba como vacío. Corregido sin sobrescribir valores existentes. Matriz
  final 31/31; suite completa 1.497 pasadas, 9 omitidas, 0 fallos en 76
  archivos. Lint, tipos y build: exit 0. Las 64 pruebas documentales, Prettier
  sobre los archivos del paso y `git diff --check` también pasan. El
  `format:check` global sigue fallando por deuda previa extendida y por el HTML
  inválido de `Web demos/GLM demos/index.html`; no se modificaron esos archivos
  ajenos al paso.
- Decisiones: no inferir modelos históricos; guardar evidencia explícita. Un
  `usage.model` del proveedor prevalece sobre el predeterminado resuelto.
- Riesgos o límites: agentes antiguos no envían el campo; los trabajos ya
  guardados sin modelo continúan sin atribución. Falta validación visual.
- Estado nuevo: `F4.2-T2` `done`; `LA-017` queda como acción activa de Daniel.
- Siguiente paso exacto: reconstruir/reiniciar Studio y el agente, y ejecutar
  la lista ampliada de `LA-017`.

### 2026-08-09 — Codex — F4.2-T3

- Estado anterior: Modelos pedía una sola página de 100 trabajos y el agregador
  descartaba cualquier elemento posterior, aunque el historial durable pudiera
  ser mayor.
- Objetivo: paginar la evidencia sin polling ni carga ilimitada y mostrar la
  cobertura real de la muestra.
- Hipótesis o causa demostrada: el contrato validaba sólo `limit`; repositorio y
  PostgREST no recibían desplazamiento. La limitación estaba en toda la ruta,
  no sólo en el renderer.
- Archivos leídos: contratos compartidos e IPC, cliente de Gateway, handler de
  Studio, repositorio/PostgREST, pantalla y agregador de Modelos y pruebas.
- Archivos modificados: `packages/shared/src/schemas.ts`,
  `apps/desktop/src/shared/ipc.ts`, `apps/agent/src/gateway-client.ts`,
  `apps/gateway/src/supabase.ts`, `repository.ts`, `handlers/studio.ts`,
  `apps/desktop/src/renderer/model-evidence.ts`, `pages/Config.tsx` y cuatro
  archivos de pruebas.
- Comandos ejecutados: build de `@luxy/shared`, Prettier, Vitest específico,
  `npm run lint`, `npm run typecheck`, `npm test` y `npm run build`, siempre con
  RTK.
- Resultado real: `offset` opcional y validado llega hasta PostgREST. Modelos
  lee páginas de 100 una sola vez, deduplica por ID, limita la revisión a 1.000
  y hace una sonda de un registro para distinguir muestra completa de truncada.
  Si un Gateway anterior repite la primera página, se detiene y lo avisa.
- Pruebas: matriz específica final 60/60. Suite completa 1.504 pasadas, 9
  omitidas, 0 fallos en 76 archivos. Lint, tipos y build: exit 0.
- Fallo durante desarrollo: el primer `typecheck` encontró tres consumidores
  antiguos porque el valor por defecto de Zod hacía `offset` obligatorio en el
  tipo IPC. Se dejó opcional en Desktop y el valor `0` se aplica en Gateway;
  repetición verde.
- Decisiones: máximo local de 1.000 trabajos para evitar una lectura sin límite;
  la interfaz declara el tope en vez de ocultarlo. No hay polling.
- Riesgos o límites: el Gateway desplegado no se actualizó. Un Desktop nuevo
  contra esa versión mostrará el aviso de paginación detenida hasta probar en
  local o autorizar deploy.
- Estado nuevo: `F4.2-T3` `done`; `LA-017` vuelve a ser el paso activo.
- Siguiente paso exacto: reconstruir Studio y agente, usar Gateway actualizado
  y ejecutar la lista de `LA-017`.

### 2026-08-09 — Codex — F4.3-T1

- Estado anterior: F4.3 enumeraba áreas de prueba, pero no existía Laboratorio
  ni un contrato reproducible; cualquier comparación futura habría tenido que
  inventar prompts y criterios en la interfaz.
- Objetivo: crear el catálogo versionado y hacerlo revisable sin permitir aún
  ejecuciones ni consumo de tokens.
- Hipótesis o causa demostrada: no había ninguna definición de benchmark en
  shared, Desktop, agente o Gateway. Las puntuaciones existentes pertenecían al
  router y al feedback, no a evaluaciones reproducibles.
- Archivos leídos: navegación de Desktop, primitivas visuales, catálogo y tipos
  de modelos, exports compartidos y estilos existentes.
- Archivos modificados: nuevos `packages/shared/src/models/evaluations.ts`,
  `evaluations.test.ts` y `apps/desktop/src/renderer/pages/Laboratory.tsx`;
  además `models/index.ts`, `App.tsx` y documentación canónica.
- Comandos ejecutados: build de `@luxy/shared`, Prettier, Vitest específico,
  `npm run lint`, `npm run typecheck`, `npm test` y `npm run build`, mediante
  RTK.
- Resultado real: ocho definiciones validadas cubren todas las áreas de F4.3.
  Cada una fija versión, prompt, estrategia de scoring, capacidades, fixture y
  criterios. La nueva navegación Laboratorio las muestra y declara modo
  preparación; `executionEnabled` sólo admite `false`.
- Pruebas: 46/46 específicas; suite completa 1.507 pasadas, 9 omitidas, 0
  fallos en 77 archivos. Lint, tipos y build: exit 0.
- Decisiones: separar definición de ejecución. Tener un prompt catalogado no
  autoriza a llamar al proveedor; el runner exigirá una acción explícita y será
  otro paso.
- Riesgos o límites: las fixtures se nombran pero todavía no existen; no hay
  validadores, selector, persistencia ni puntuaciones. La pantalla es catálogo,
  no benchmark funcional.
- Estado nuevo: `F4.3-T1` `done`; `LA-018` queda pendiente.
- Siguiente paso exacto: validar visualmente el catálogo y después implementar
  `F4.3-T2`, fixtures y validadores locales sin red.

### 2026-08-09 — Codex — F4.3-T2

- Estado anterior: el catálogo nombraba seis fixtures y estrategias de scoring,
  pero las fixtures no existían y ninguna salida podía evaluarse localmente.
- Objetivo: materializar datos reproducibles y separar validación pura de los
  runners que requieren aislamiento o juicio humano.
- Hipótesis o causa demostrada: `fixtureId` era sólo una referencia textual. No
  había contenido, resolución por ID ni función de validación en el repositorio.
- Archivos leídos: catálogo de evaluaciones, tipos de modelos, pantalla
  Laboratorio, exports compartidos y pruebas del área.
- Archivos modificados: nuevo
  `packages/shared/src/models/evaluation-fixtures.ts` y su prueba;
  `evaluations.ts`, `models/index.ts`, `Laboratory.tsx` y documentación.
- Comandos ejecutados: build de `@luxy/shared`, Prettier, Vitest específico,
  `npm run lint`, `npm run typecheck`, `npm test` y `npm run build`, con RTK.
- Resultado real: seis fixtures versionadas y validadas, sin archivos
  temporales ni red. El contexto largo se genera igual en cada lectura con
  1.200 líneas y cuatro anclas; tool calling usa archivos virtuales. Cuatro
  validadores puros devuelven checks explicables. Ninguna salida se ejecuta.
- Pruebas: 53/53 específicas; suite completa 1.514 pasadas, 9 omitidas, 0
  fallos en 78 archivos. Lint, tipos y build: exit 0.
- Decisiones: una prueba de código no se puntúa hasta disponer de sandbox; una
  rúbrica o traza no se presenta como automática. `validationMode` fija esta
  distinción en el contrato.
- Riesgos o límites: los validadores existen como lógica compartida, pero aún no
  hay respuestas reales que pasarles; Laboratorio sigue sin selector ni botón.
- Estado nuevo: `F4.3-T2` `done`; `LA-018` permanece pendiente y ampliada.
- Siguiente paso exacto: `F4.3-T3`, selección compatible y previsualización del
  prompt compuesto sin enviar nada.

### 2026-08-09 — Codex — F4.3-T3

- Estado anterior: catálogo, fixtures y validadores existían, pero no había
  forma de elegir una prueba/modelo ni revisar el prompt que recibiría el
  proveedor.
- Objetivo: preparar una ejecución de forma completamente local y auditable,
  manteniendo deshabilitado el envío.
- Hipótesis o causa demostrada: Laboratorio sólo renderizaba las tarjetas; no
  componía fixtures ni cruzaba requisitos con el catálogo operativo.
- Archivos leídos: Laboratorio, configuración disponible en App, catálogo de
  modelos, evaluaciones, fixtures, primitivas visuales y pruebas.
- Archivos modificados: `evaluations.ts`, `evaluation-fixtures.ts` y sus pruebas;
  `Laboratory.tsx`, `App.tsx` y documentación canónica.
- Comandos ejecutados: build de `@luxy/shared`, Prettier, Vitest específico,
  `npm run lint`, `npm run typecheck`, `npm test` y `npm run build`, mediante
  RTK.
- Resultado real: filtro puro por capacidades declaradas y estado habilitado;
  prompt determinista con cabecera, versión, instrucciones y fixture delimitada
  como datos. Studio muestra selectores, modelo efectivo de la vista previa,
  tamaño, fixture y contenido completo. No existe botón ni llamada IPC.
- Pruebas: 55/55 específicas; suite completa 1.516 pasadas, 9 omitidas, 0
  fallos en 78 archivos. Lint, tipos y build: exit 0.
- Decisiones: la lista compatible es una lectura del catálogo, no evidencia de
  capacidad. El prompt no cambia entre modelos para conservar comparabilidad.
- Riesgos o límites: el catálogo puede declarar capacidades aún no verificadas;
  ninguna selección se persiste y el prompt largo puede ser grande al abrir su
  detalle, aunque sólo se genera en memoria.
- Estado nuevo: `F4.3-T3` `done`; `LA-018` permanece pendiente y ampliada.
- Siguiente paso exacto: diseñar confirmación y persistencia antes de habilitar
  la primera ejecución (`F4.3-T4`/`F4.5`).

### 2026-08-09 — Codex — F4.3-T4

- Estado anterior: Laboratorio componía una vista previa comparable, pero no
  existía contrato de confirmación, persistencia ni aislamiento específico para
  una futura ejecución.
- Objetivo: fijar esas fronteras sin conectar la interfaz a ningún proveedor.
- Hipótesis o causa demostrada: los trabajos existentes ya conservan prompt,
  modelo y metadata; no hace falta migración, pero una tarea normal podría
  recibir worktree y herramientas si se reutilizara sin un modo propio.
- Archivos leídos: contratos shared, handler y pruebas de Studio, job runner,
  Laboratorio y documentación canónica.
- Archivos modificados: esquemas/evaluaciones shared, handler del Gateway, job
  runner, Laboratorio, tres suites de contrato/aislamiento y documentación.
- Comandos ejecutados: build de `@luxy/shared`, Prettier, Vitest específico,
  lint, typecheck, suite completa y build mediante RTK.
- Resultado real: `mode: evaluation` exige modelo exacto, confirmación literal
  y snapshot versionado. Gateway compara definición y prompt con el catálogo y
  persiste metadata sin score. El agente impide edición, herramientas, memoria
  y checks. La UI sólo muestra confirmación futura y botón deshabilitado.
- Pruebas: 37/37 específicas; suite completa 1.523 pasadas, 9 omitidas, 0
  fallos en 80 archivos. Lint, tipos y build: exit 0.
- Decisiones: `D-023`; definir, seleccionar o marcar una casilla no sustituye
  la acción de ejecución. Toda puntuación debe proceder de un validador real.
- Riesgos o límites: el endpoint ya entiende el contrato confirmado, pero el
  renderer no lo invoca. Sandbox, rúbricas, trazas, comparaciones y scores aún
  no están conectados.
- Estado nuevo: `F4.3-T4` `done`; `LA-018` permanece pendiente y ampliada.
- Siguiente paso exacto: `F4.3-T5`, contrato de resultado y validación local de
  salidas persistidas, manteniendo deshabilitada la ejecución desde UI.

### 2026-08-09 — Codex — F4.3-T5

- Estado anterior: el trabajo podía conservar la definición confirmada, pero
  su salida no se vinculaba a un resultado validado y trazable.
- Objetivo: validar en el cierre las pruebas automáticas sin activar ninguna
  ejecución ni confundir una salida parcial con un suspenso.
- Hipótesis o causa demostrada: `handleJobComplete` ya reúne snapshot, salida,
  modelo, final, duración y usage; aplicar ahí lógica pura evita una segunda
  lectura y no requiere migración.
- Archivos modificados: nuevo `evaluation-results.ts` y su suite, export shared,
  handler final del Gateway, pruebas del cierre y documentación canónica.
- Resultado real: contrato persistible con `passed`, `failed` y `not_scored`;
  guarda checks y métricas observadas. Sólo valida `completed` con catálogo
  vigente. Modos manual/sandbox/traza explican por qué siguen sin puntuación.
- Pruebas: 18/18 específicas; suite completa 1.531 pasadas, 9 omitidas, 0
  fallos en 81 archivos. Lint, tipos y build: exit 0.
- Decisiones: `D-024`; no hay nota numérica ni ranking. Un corte de transporte
  no se atribuye como fallo de calidad del modelo.
- Riesgos o límites: no hay UI de resultados ni trabajos reales; el botón sigue
  deshabilitado. `evaluationValidatedAt` se genera al persistir en Gateway.
- Estado nuevo: `F4.3-T5` `done`; `LA-018` permanece pendiente.
- Siguiente paso exacto: diseñar la primera ejecución individual y cómo mostrar
  su resultado, manteniendo fuera comparaciones y runners no implementados.

### 2026-08-09 — Codex — F4.3-T6

- Estado anterior: Gateway podía guardar resultados validados, pero Laboratorio
  no tenía forma de leerlos o distinguirlos de metadata arbitraria.
- Objetivo: mostrar evidencia histórica sin habilitar ejecución ni polling.
- Hipótesis o causa demostrada: la lista existente de trabajos ya contiene toda
  la metadata necesaria; basta una lectura acotada y un parser estricto.
- Archivos modificados: nuevos `evaluation-history.ts` y su prueba,
  `Laboratory.tsx` y documentación canónica.
- Resultado real: lectura única de 100 trabajos al montar, actualización manual
  y hasta 12 resultados visibles. Se muestran estado, checks, modelo, fecha,
  duración, caracteres y tokens; metadata incoherente se descarta.
- Pruebas: 104/104 específicas; suite completa 1.535 pasadas, 9 omitidas, 0
  fallos en 82 archivos. Lint, tipos y build: exit 0.
- Decisiones: `D-025`; consultar historial no autoriza a ejecutar y no necesita
  un temporizador.
- Riesgos o límites: resultados más antiguos que los últimos 100 trabajos no
  aparecen. No hay datos reales hasta que se habilite y ejecute una evaluación.
- Estado nuevo: `F4.3-T6` `done`; `LA-018` queda ampliada.
- Siguiente paso exacto: definir política y estados de la primera ejecución
  individual antes de conectar el botón.

### 2026-08-09 — Codex — F4.3-T7

- Estado anterior: contrato, validación e historial estaban listos, pero el
  renderer nunca creaba una evaluación.
- Objetivo: abrir una primera ejecución individual con el mínimo alcance seguro.
- Archivos modificados: catálogo y pruebas, política nueva del renderer,
  Laboratorio, handler/pruebas de Studio y documentación.
- Resultado real: cuatro pruebas automáticas habilitadas; selección de
  máquina/proyecto/modelo, casilla y diálogo final. Gateway rechaza modos no
  automáticos, revalida prompt/snapshot y comprueba evaluaciones activas. El
  agente conserva el aislamiento de solo lectura implementado en T4.
- Pruebas: 50/50 específicas; suite completa 1.541 pasadas, 9 omitidas, 0
  fallos en 83 archivos. Lint, tipos y build: exit 0.
- Decisiones: `D-026`; precio desconocido sin consulta, una ejecución a la vez
  en la experiencia normal y ninguna puntuación sin validador.
- Riesgos o límites: la comprobación de concurrencia no es transaccional; un
  Gateway anterior rechazará el contrato nuevo. No se hizo ninguna llamada real.
- Estado nuevo: `F4.3-T7` `done`; `LA-018` y `LA-019` pendientes.
- Siguiente paso exacto: validación visual y, sólo si Daniel acepta el consumo,
  una ejecución de rapidez exacta con todas las piezas actualizadas.

### 2026-08-09 — Codex — F4.3-T8

- Estado anterior: se podía crear una evaluación, pero Laboratorio sólo decía
  que se siguiera en Trabajos y una cancelación no generaba resultado evaluable.
- Objetivo: seguimiento activo y cancelación coherente sin reintroducir polling.
- Archivos modificados: parser/pruebas de historial, Laboratorio, handler y
  pruebas de cancelación, y documentación canónica.
- Resultado real: panel activo validado, cancelación confirmada con solicitud no
  repetible en la sesión y cierre `not_scored` aunque no hubiera parcial.
- Pruebas: 38/38 específicas; suite completa 1.543 pasadas, 9 omitidas, 0
  fallos en 83 archivos. Lint, tipos y build: exit 0.
- Decisiones: `D-027`; cancelar no equivale a suspender y el estado sólo se
  vuelve a leer bajo acción explícita.
- Riesgos o límites: si se reinicia Studio antes del cierre, se pierde sólo la
  marca visual local de «solicitada»; Gateway conserva la petición. Hace falta
  pulsar Actualizar para observar el final.
- Estado nuevo: `F4.3-T8` `done`; `LA-018` y `LA-019` pendientes.
- Siguiente paso exacto: validación visual y prueba real opcional con las tres
  piezas actualizadas.

### 2026-08-09 — Codex — COMMIT-F4-MODELOS-LABORATORIO

- Autorización: Daniel pidió explícitamente «Commit y sigue».
- Resultado: commit local con mensaje
  `feat: incorpora modelos y laboratorio reproducible`.
- Alcance: 48 archivos de código, pruebas y documentación de `F4.1-T4/T5`,
  `F4.2-T1/T2/T3` y `F4.3-T1`–`F4.3-T8`.
- Exclusiones preservadas: `package-lock.json`, archivos de claves, demos,
  handoff copiado y `apps/gateway/tail.err`.
- Estado remoto: rama un commit por delante de origen; no se hizo push ni deploy.
- Evidencia previa al commit: 1.543 pasadas, 9 omitidas, 0 fallos; lint, tipos y
  build en verde. `git diff --cached --check` correcto.

### 2026-08-09 — Codex — F4.3-T9

- Estado anterior: completados y cancelados tenían resultado, pero un fallo del
  agente desaparecía del historial validado y un lease interrumpido no tenía
  representación en Laboratorio.
- Objetivo: hacer visibles esos finales sin atribuir calidad inexistente.
- Resultado real: fallos nuevos persistidos `not_scored`; razones específicas
  por cada final no completo; fallback visual estricto para terminales con
  snapshot válido y sin resultado.
- Pruebas: 30/30 específicas; suite completa 1.546 pasadas, 9 omitidas, 0
  fallos en 83 archivos. Lint, tipos y build: exit 0.
- Decisiones: `D-028`; estado operativo y calidad son dimensiones separadas.
- Git: cambio posterior al checkpoint `032f6f4`, todavía sin commit. Sin push ni
  deploy.
- Siguiente paso exacto: validación manual; después, agregación descriptiva con
  umbral de muestra, nunca ranking prematuro.

### 2026-08-09 — Codex — F4.3-T10

- Estado anterior: cada resultado era trazable, pero no existía resumen por
  modelo/prueba y una futura agregación podía exagerar muestras mínimas.
- Objetivo: evidencia descriptiva con umbral explícito, sin ranking.
- Resultado real: grupos por prueba/versión/modelo; tasa sólo desde 3 puntuados;
  medianas sólo sobre resultados puntuados; `not_scored` visible y excluido.
- Pruebas: 19/19 específicas; suite completa 1.548 pasadas, 9 omitidas, 0
  fallos en 83 archivos. Lint, tipos y build finales: exit 0.
- Incidencia: primer build falló por importar el agregador renderer desde
  `@luxy/shared`; ruta corregida y matriz completa repetida en verde.
- Decisiones: `D-029`; tres muestras permiten describir, no recomendar.
- Git: T9/T10 posteriores a `032f6f4`, pendientes de commit. Sin push ni deploy.
- Siguiente paso exacto: validación real y después comparación controlada.

### 2026-08-09 — Codex — F4.4-T1

- Estado anterior: las evaluaciones individuales bloqueaban cualquier segunda
  ejecución activa y no existía identidad compartida para un par comparable.
- Objetivo: definir y proteger en shared/Gateway una comparación de exactamente
  dos modelos, sin habilitar todavía el botón del Desktop.
- Resultado real: snapshot opcional con UUID de grupo e índice 0/1 inseparables;
  el segundo miembro exige un primero activo con mismo grupo, prueba, versión,
  prompt, máquina y proyecto, y un modelo exacto distinto. Las ejecuciones
  individuales conservan la barrera anterior.
- Pruebas: 32/32 específicas; suite completa 1.557 pasadas, 9 omitidas, 0
  fallos en 83 archivos. Prettier, lint, tipos y build: exit 0.
- Incidencia: typecheck detectó un acceso no estrechado a `IpcResult` en la carga
  conjunta del Laboratorio; se separaron las ramas de error y quedó validado.
- Decisión: `D-030`. La comprobación actual no es una transacción de base de
  datos; reduce estados inválidos, pero no promete exclusión frente a dos POST
  verdaderamente simultáneos.
- Git: cambio posterior a `032f6f4`, aún sin commit, push ni deploy.
- Siguiente paso exacto: F4.4-T2, orquestación Desktop del par con una sola
  confirmación y recuperación explícita si sólo se acepta uno de los miembros.

### 2026-08-09 — Codex — F4.4-T2

- Estado anterior: shared/Gateway aceptaban un par válido, pero Desktop no podía
  construirlo ni representar una aceptación parcial.
- Objetivo: orquestar la comparación desde Laboratorio sin ejecución implícita.
- Resultado real: selector individual/comparación, segundo modelo compatible,
  una confirmación que enumera ambos modelos y dos POST ordenados con UUID común.
  Si falla el primero no se envía el segundo; si falla el segundo se conserva y
  muestra el identificador del primero, sin reintento automático.
- Pruebas: 40/40 específicas; suite completa 1.561 pasadas, 9 omitidas, 0
  fallos en 84 archivos. Prettier, lint, tipos y build: exit 0.
- Riesgos o límites: cada miembro consume tokens reales sólo tras confirmar; el
  par todavía se presenta como dos trabajos/resultados separados y conserva el
  límite no transaccional de `D-030`.
- Git: T9/T10 y F4.4-T1/T2 siguen posteriores a `032f6f4`, sin commit, push ni
  deploy.
- Siguiente paso exacto: F4.4-T3, reconstruir y presentar juntos los dos
  miembros por UUID, incluidos parcial, cancelación y fallo sin puntuación falsa.

### 2026-08-09 — Codex — checkpoint y F4.4-T3

- Checkpoint: commit local `3771549 feat: añade evidencia y comparación
controlada`; 23 archivos, T9/T10 y F4.4-T1/T2. `package-lock.json`, claves,
  demos, handoff copiado y `tail.err` quedaron fuera. Sin push ni deploy.
- Objetivo posterior: reconstruir y presentar juntos los miembros de cada par.
- Resultado real: metadata de comparación validada como grupo/índice inseparable;
  agregador exclusivo por UUID e índice; panel conjunto con A/B, modelo, trabajo,
  estado y resultado. Pares parciales, duplicados, identidades mezcladas y
  terminales sin resultado quedan señalados, nunca emparejados por fecha.
- Pruebas: 49/49 específicas; suite completa 1.565 pasadas, 9 omitidas, 0
  fallos en 84 archivos. Lint, tipos y build: exit 0.
- Incidencia: los primeros fixtures nuevos omitían el snapshot completo y fueron
  rechazados por el agregador; se corrigieron los fixtures, no se relajó el
  contrato, y la matriz se repitió en verde.
- Decisión: `D-031`; una vista conjunta describe ambos miembros, no decide un
  ganador ni convierte ausencia operativa en evidencia de calidad.
- Git: F4.4-T3 queda después de `3771549`, sin commit, push ni deploy.
- Siguiente paso exacto: revisar F4.5 contra la evidencia ya persistida, cerrar
  cualquier hueco real y preparar la validación manual de comparación.

### 2026-08-09 — Codex — F4.5/F4.6 y cierre funcional de Modelos/Laboratorio

- Estado anterior: el trabajo ya persistía prompt, respuesta, snapshot, modelo,
  tokens, tiempos y validación, pero Laboratorio no reunía esa trazabilidad ni
  emitía una recomendación prudente.
- Objetivo: cerrar evidencia y recomendador sin inventar puntuaciones ni ejecutar
  modelos automáticamente.
- F4.5: cada resultado validado expone en un detalle colapsado proveedor,
  proyecto, máquina, modo, scoring, prompt completo y respuesta completa; tokens,
  duración, checks y final ya permanecían en `evaluationResult`/trabajo.
- F4.6: recomendación provisional sólo con dos modelos que tengan al menos tres
  resultados puntuados de la misma prueba y versión. Tasa validada primero;
  duración sólo desempata pruebas `timing`; feedback sólo desempata con al menos
  dos valoraciones de conversaciones completadas del mismo proyecto/modelo.
- Seguridad de producto: empates e insuficiencia muestran **Sin recomendación**;
  seleccionar la propuesta no ejecuta nada y vuelve a exigir confirmación.
- Integridad final: historial/recomendador sólo aceptan si metadata, resultado y
  prompt completo coinciden; los pares también detectan mezcla de snapshot,
  prompt, máquina o proyecto bajo un mismo UUID.
- Pruebas focalizadas: 26/26, 3 archivos. Matriz completa: 1.572 pasadas, 9
  omitidas, 0 fallos en 85 archivos; Prettier, lint, tipos y build exit 0.
- Estado: alcance v1 de Modelos/Laboratorio **100% implementado en código**;
  validación manual `LA-018/LA-019` pendiente. Manual, sandbox y tool-trace siguen
  bloqueados y etiquetados como expansión futura, no como runners disponibles.
- Git: posterior a `3771549`, sin commit, push ni deploy. Archivos ajenos fuera.
- Siguiente paso exacto: Daniel ejecuta la lista única de `LOCAL-ACTIONS.md`; si
  no aparecen incidencias, cerrar Fase 4 y pasar al siguiente bloque de Studio.

### 2026-08-09 — Codex — corrección de validación manual del selector

- Evidencia recibida: captura de Laboratorio con
  `frontend-accessible-card-v1`; la casilla y el botón estaban deshabilitados con
  el mensaje de runner/revisión pendiente.
- Causa: el formulario de ejecución mezclaba las ocho definiciones del catálogo
  con las cuatro pruebas realmente automáticas. El bloqueo era correcto, pero la
  opción no debía ofrecerse como ejecutable.
- Corrección: `EXECUTABLE_MODEL_EVALUATIONS` compartido y selector limitado a
  las cuatro automáticas. El encabezado muestra `4 ejecutables · 8 definidas` y
  la nota explica que manual/sandbox/traza siguen documentadas abajo.
- Compatibilidad: una selección antigua conservada por recarga/HMR cae a la
  primera automática; no se habilitan runners inseguros.
- Pruebas focalizadas: 15/15; suite completa 1.572 pasadas, 9 omitidas, 0
  fallos en 85 archivos; tipos, lint y build exit 0.
- Git: posterior a `3771549`, sin commit, push ni deploy.

### 2026-08-09 — Codex — despliegue autorizado del Gateway

- Motivo: el Desktop nuevo enviaba comparación A/B, pero el Worker conectado
  rechazaba el contrato con `422 cuerpo no cumple el contrato esperado`.
- Acción autorizada: `wrangler deploy` sobre el Worker existente `luxy-gateway`.
- Resultado: deploy correcto en
  `https://luxy-gateway.danielux135.workers.dev`, versión
  `b3fb5c99-5cf1-42a1-b011-f6d44b9f0730`; `/health` respondió HTTP 200.
- No se cambiaron secretos, migraciones, push ni otros Workers. El primer intento
  falló por sesión Cloudflare de otra cuenta; se renovó OAuth y el segundo intento
  publicó correctamente.
- Siguiente acción: reiniciar agente/Desktop y repetir una comparación con
  confirmación explícita.

### 2026-08-09 — Codex — UI-RESPONSE-FORMATTING

- Corrección visual: las comparaciones controladas ya no heredan el `display:flex`
  de las listas anidadas; el título, UUID y miembros ocupan ahora el ancho correcto.
- Conversaciones: las respuestas de las IA se renderizan con Markdown seguro
  (encabezados, listas, énfasis, enlaces y bloques de código), preservando el texto
  original y sus acentos sin insertar HTML no confiable.
- Verificación: typecheck correcto y 328 pruebas del Desktop pasadas.

### 2026-08-09 — Codex — INITIAL-COMMIT-ISOLATED

- Cambio solicitado: permitir que Luxy trabaje con un repositorio Git vacío y
  cree su primer commit desde **Aplicar cambios**.
- Implementación: el agente crea una rama huérfana en el worktree aislado cuando
  no existe `HEAD`; la carpeta principal no se modifica. `collectDiff` y el commit
  aprobado funcionan también sobre esa rama sin historia.
- Si el repositorio vacío ya tiene archivos sin seguimiento, se copian al worktree
  aislado (excluyendo `.git`) antes de ejecutar la tarea, para que el primer commit
  represente el estado real del proyecto.
- Seguridad: sigue siendo necesaria la aprobación explícita; no se hace commit
  automático ni push.
- Prueba: caso real de worktree vacío añadido; 71/71 pruebas de Agent pasadas.
- Incidencia posterior: el primer reinicio usó `apps/desktop/out/agent/host-entry.js`
  generado antes del cambio. Se reconstruyó el Desktop completo para propagar la
  rama huérfana al proceso que realmente arranca Luxy.

### 2026-08-09 — Codex — STUDIO-RETRY

- Incidencia observada: DeepSeek terminó trabajos con HTTP 502 después de escribir
  parte del proyecto; Trabajos no ofrecía una forma explícita de repetirlos.
- Cambio: los trabajos `failed`, `interrupted` y `cancelled` muestran **Reintentar
  trabajo**. La acción pide confirmación y crea un trabajo nuevo con la misma
  máquina, proveedor, modelo, proyecto y prompt; no reintenta automáticamente.
- Verificación: typecheck y ESLint correctos; Desktop reconstruido.

## Plantilla para próximas entradas

### 2026-08-09 — Codex — LAB-RESPONSE-TIME

- Observación: el tiempo total ya se persistía en `evaluationResult.durationMs`,
  pero Laboratorio lo mostraba sólo como un valor suelto en milisegundos.
- Cambio: historial, comparaciones A/B y evidencia muestran ahora **Tiempo de
  respuesta** con lectura humana (ms, s o min), conservando el valor exacto en
  ms.
- Límite: una evaluación en curso no tiene tiempo final; aparece como pendiente
  hasta que termine y se pulse **Actualizar**.
- Verificación: `npm run desktop:test` — 328 pruebas pasadas.

```markdown
### AAAA-MM-DD HH:MM — <IA> — <ID>

- Estado anterior:
- Objetivo:
- Hipótesis o causa demostrada:
- Archivos leídos:
- Archivos modificados:
- Comandos ejecutados:
- Resultado real:
- Pruebas:
- Decisiones:
- Riesgos o límites:
- Estado nuevo:
- Siguiente paso exacto:
```
### 2026-08-20 08:27 — Codex — UX-001

- Estado anterior: Studio mostraba pruebas, diff y eventos, pero no las llamadas
  efectivas al modelo ni la ubicación del worktree.
- Objetivo: hacer visibles ambas trazas y abrir el worktree desde Windows sin
  entregar al renderer una capacidad de abrir rutas arbitrarias.
- Hipótesis o causa demostrada: `runAgenticLoop` ya medía vueltas al modelo y
  herramientas, pero `ProviderRunResult`, el cierre del Gateway y la pantalla no
  conservaban ese dato.
- Archivos leídos: Studio, IPC/preload/main, `job-runner`, proveedor HTTP,
  `agentic-loop`, contratos shared, cierre Gateway y pruebas relacionadas.
- Archivos modificados: contrato shared, proveedor HTTP, runner, Gateway, IPC,
  main/preload, Studio y pruebas nuevas de métricas y confinamiento de rutas.
- Comandos ejecutados: Prettier; build de `@luxy/shared`; lint; dos matrices
  focalizadas de Vitest; typecheck completo.
- Resultado real: lint correcto; 105 pruebas focalizadas correctas. La primera
  matriz de 119 tuvo 118 correctas y 1 fallo porque el enlace temporal de
  dependencias cargó el build compartido anterior. Typecheck no cerró por ese
  mismo build, ausencia de `@cloudflare/workers-types` y un error previo de
  `Config.tsx` con `other`.
- Pruebas: se añadieron cobertura de `callMetrics`, parser de Studio, contrato
  IPC y rechazo de una carpeta externa.
- Decisiones: `modelCalls` es el número exacto de peticiones HTTP al modelo;
  `toolCalls` se presenta aparte. Los trabajos históricos quedan sin cifra. Main
  usa `realpath` y confina la carpeta bajo la raíz local antes de usar el
  Explorador.
- Riesgos o límites: requiere reconstruir y desplegar Gateway autorizado para
  ver la métrica en una tarea nueva. El worktree temporal quedó con un enlace de
  dependencias que el entorno no permitió retirar; está ignorado por Git.
- Estado nuevo: bloqueado sólo para la matriz completa e integración, sin commit,
  push, deploy, migración ni llamadas reales.
- Siguiente paso exacto: seguir `LA-020`.

### 2026-08-20 08:36 — Codex — UX-001, cierre de validación

- Estado anterior: la matriz completa estaba bloqueada por un enlace temporal a
  dependencias del checkout principal.
- Acción: se retiró sólo ese junction confirmado y se instalaron dependencias
  del worktree con `npm ci --ignore-scripts`.
- Comandos ejecutados: `npm.cmd run typecheck`, `npm.cmd test` y `npm.cmd run build`.
- Resultado real: typecheck y build correctos; Vitest 1.574 pasadas, 14 omitidas,
  0 fallos, 87 archivos, 59,37 s.
- Estado nuevo: UX-001 verificado y listo para el commit autorizado. No hubo
  llamadas reales, migración, despliegue ni push.
- Siguiente paso exacto: crear el commit y arrancar Desktop desde esta rama.

### 2026-08-20 08:38 — Codex — UX-001, entrega local

- Acción autorizada: commit local creado como `feat: muestra llamadas y worktree en Studio`.
- Reinicio: se cerró el árbol Electron que ejecutaba otra rama y Studio se abrió
  desde `luxy/ux-001-detalle-trabajo`.
- Incidencia de arranque: `ELECTRON_RUN_AS_NODE=1` hacía que Electron iniciara
  como Node; se eliminó sólo de la sesión de lanzamiento. El proceso principal,
  renderer, GPU y utility process de la rama nueva quedaron vivos.
- No se hizo push ni despliegue. La métrica de llamadas requerirá actualizar el
  Gateway antes de poder guardarse en trabajos nuevos de producción.

### 2026-08-10 10:08 — Codex — F4.8-T2-DEPLOY

- Estado anterior: Desktop reconstruido y ejecutándose desde el worktree; el
  Gateway desplegado todavía no aceptaba `resumeJobId`.
- Objetivo: publicar el contrato de reanudación necesario para reutilizar el
  mismo worktree tras un fallo del proveedor.
- Hipótesis o causa demostrada: un Desktop nuevo contra un Gateway antiguo
  perdería `resumeJobId` y crearía otro worktree.
- Archivos leídos: `PROJECT-STATE.md`, `CURRENT-TASK.md`, `LOCAL-ACTIONS.md`,
  `apps/gateway/package.json`, `apps/gateway/src/handlers/studio.ts` y
  `packages/shared/src/schemas.ts`.
- Archivos modificados: sólo documentación de continuidad.
- Comandos ejecutados: build de Gateway, Vitest sobre Gateway/shared, dry-run
  de Wrangler, despliegue autorizado y petición pública a `/health`.
- Resultado real: Worker `luxy-gateway` desplegado en la versión
  `33da28e0-4a72-4c0b-8661-50d1cc838dec`; `/health` respondió HTTP 200 con
  `configured: true`.
- Pruebas: build exit 0; 37 archivos y 641 pruebas pasadas, 0 fallos; dry-run
  final exit 0.
- Decisiones: conservar variables remotas con `--keep-vars`, el flag
  `nodejs_compat` y el cron de un minuto; sin migraciones ni cambios de secretos.
- Riesgos o límites: falta la validación manual de `LA-022`; no existe todavía
  una prueba Gateway específica de `resumeJobId`.
- Estado nuevo: Gateway y Desktop actualizados; validación manual pendiente.
- Siguiente paso exacto: repetir `LUX-L9CC` desde **Reintentar trabajo** y
  comprobar que conserva ruta y rama sin crear otro worktree.

### 2026-08-10 10:25 — Codex — F4.8-T2-TIMEOUT-RESTART

- Estado anterior: Gateway desplegado con `resumeJobId`; Desktop podía seguir
  usando una instancia anterior del agente con timeout fijo de cinco minutos.
- Objetivo: cerrar la instancia anterior, reconstruir el agente/Proveedor y
  Desktop desde `lux-auto-init-git`, actualizar el Gateway y arrancar la copia
  nueva.
- Archivos modificados: ninguno por esta acción; se usó el código existente del
  worktree. Se actualiza sólo esta documentación de continuidad.
- Comandos ejecutados: `npm.cmd run build`; despliegue Wrangler conservando
  variables remotas; smoke check de `/health`; arranque del binario Electron con
  `apps/desktop` del worktree.
- Resultado real: build exit 0; Worker `luxy-gateway` desplegado como versión
  `a5cb5ba8-34d9-4cca-85ba-e02f95e3942f`; `/health` respondió HTTP 200 y
  `configured: true`; Desktop abierto y apuntando a `lux-auto-init-git`.
- Pruebas: `git diff --check` sin errores; no se inició ningún trabajo real.
- Decisiones: no pulsar **Reintentar** hasta este despliegue; sin migraciones,
  commit ni push.
- Riesgos o límites: queda pendiente la validación manual de que MiniMax supera
  cinco minutos y de que el reintento conserva exactamente la misma ruta y rama.
- Estado nuevo: Desktop, agente y Gateway actualizados y ejecutándose.
- Siguiente paso exacto: ejecutar manualmente `LA-022` sobre `LUX-L9CC`.

### 2026-08-11 — Codex — OPS-BAT-LAUNCHERS

- Objetivo: ofrecer reconstrucción y arranque de Luxy por doble clic, siempre
  relativos a la raíz del worktree operativo.
- Archivos modificados: `rebuild-luxy.bat`, `start-luxy.bat`,
  `rebuild-and-start-luxy.bat` y `README.md`.
- Resultado real: los lanzadores usan `%~dp0`, limpian `ELECTRON_RUN_AS_NODE`,
  comprueban la salida de Desktop y localizan Electron en el worktree con
  fallback a la instalación principal.
- Pruebas: `rebuild-luxy.bat no-pause` ejecutado con exit 0; build completo
  correcto. `git diff --check` sin errores.
- Siguiente paso exacto: usar `rebuild-and-start-luxy.bat` tras cambios y
  `start-luxy.bat` para abrir sin reconstruir.

### 2026-08-11 — Codex — UI-LAB-LAYOUT

- Estado anterior: en Laboratorio, la lista horizontal genérica repartía título,
  métricas, checks y evidencia como columnas equivalentes. Los títulos quedaban
  reducidos a pocas letras por línea y se superponían con el resto del contenido.
- Objetivo: ordenar resultados guardados y comparaciones sin perder información
  y mantener una lectura coherente en ventanas estrechas.
- Archivos modificados: `apps/desktop/src/renderer/pages/Laboratory.tsx` y
  `apps/desktop/src/renderer/styles.css`.
- Resultado real: cada resultado tiene cabecera, etiquetas, métricas, motivo y
  evidencia en filas propias; las métricas envuelven sin invadir el título. Los
  miembros A/B usan una cuadrícula de dos columnas que cae a una sola columna
  por debajo de 920 px.
- Pruebas: Prettier aplicado; lint y typecheck exit 0; Desktop 328/328; build
  completo exit 0; `git diff --check` sin errores.
- Estado nuevo: implementado, verificado automáticamente, Desktop reconstruido y
  reiniciado desde `lux-auto-init-git`.
- Siguiente paso exacto: confirmación visual manual en Resultados guardados y
  Comparaciones controladas.

### 2026-08-11 — Codex — UI-LAB-LAYOUT-FOLLOWUP

- Evidencia manual: la primera corrección aún alineaba las etiquetas de cada
  modelo hacia el centro de la columna izquierda, distinta de la composición de
  Evidencia descriptiva indicada como referencia.
- Corrección: estados y validación quedan justo debajo del nombre del modelo y
  alineados al mismo borde izquierdo; las métricas conservan su columna derecha.
- Archivos modificados: `apps/desktop/src/renderer/styles.css`.
- Pruebas: Prettier check, lint y build de Desktop exit 0; `git diff --check`
  sin errores. Desktop reiniciado.
- Siguiente paso exacto: confirmación visual manual con la segunda captura como
  referencia.

### 2026-08-11 10:01 — Codex — F4.3-T11

- Estado anterior: Modelos persistía una lectura real de 23 identificadores,
  pero Laboratorio y Conversaciones seguían usando el catálogo estático de 22.
- Objetivo: hacer canónico el snapshot detectado en todas las pantallas que
  ofrecen modelos y representar correctamente el cierre fallido.
- Causa demostrada: `Laboratory.tsx` y `Conversations.tsx` llamaban directamente
  a `buildDefaultCatalog`; Laboratorio sólo releía al montar o al pulsar
  Actualizar; la vista llamaba «Tiempo de respuesta» a `durationMs` incluso con
  `responseOutcome: failed`. Los logs de `LUX-LR82` y `LUX-TQC3` confirmaron dos
  503 contra los Qwen retirados.
- Archivos modificados: catálogo, familias/proveedores, pruebas de registry,
  router, Telegram y agente; `useCatalog.ts`; páginas Modelos, Laboratorio,
  Conversaciones y Setup; documentación de continuidad y modelos.
- Comandos ejecutados: pruebas focalizadas, Prettier y `npm.cmd run check`.
- Resultado real: el snapshot persistido sustituye la lista operativa; Hy3 se
  agrupa y ejecuta como Hunyuan; el embedding queda visible pero no ejecutable;
  Laboratorio refresca cada 5 s sólo mientras haya activos y etiqueta la
  duración según el final. «Par completo» pasa a «Par terminado».
- Pruebas: lint, typecheck y build correctos; 85 archivos, 1.581 pasadas, 9
  omitidas, 0 fallos.
- Decisiones: un identificador desconocido se conserva visible con capacidades
  vacías; nunca hereda chat o herramientas por heurística.
- Riesgos o límites: falta reiniciar y confirmar visualmente; no se realizó una
  llamada real, deploy, commit ni push.
- Estado nuevo: implementado y verificado automáticamente.
- Siguiente paso exacto: reiniciar Luxy y comprobar selectores y refresco.

### 2026-08-11 10:44 — Codex — OPS-GATEWAY-BAT

- Objetivo: permitir que Daniel despliegue manualmente el contrato actualizado
  del Gateway sin migraciones ni edición de secretos.
- Archivos modificados: `deploy-gateway.bat`, `README.md`, `LOCAL-ACTIONS.md` y
  documentación de continuidad.
- Resultado real: el lanzador compila Shared/Gateway, crea una configuración
  TOML temporal desde la plantilla, ejecuta dry-run, exige escribir `DESPLEGAR`,
  publica con `--keep-vars` y elimina la configuración temporal.
- Pruebas: el primer `check` falló porque Wrangler no interpreta `.toml.example`
  como configuración; se corrigió. Segundo `check`: exit 0, bundle 468,11 KiB,
  gzip 105,68 KiB; no se desplegó nada y el TOML temporal fue eliminado.
- Estado nuevo: lanzador manual verificado sin publicación.
- Siguiente paso exacto: Daniel ejecuta `deploy-gateway.bat` y confirma
  escribiendo `DESPLEGAR`.

### 2026-08-11 10:47 — Codex — OPS-MAIN-LAUNCHERS

- Objetivo: concentrar los accesos manuales en `Desktop\Luxy` sin volver a
  ejecutar por error el checkout distinto del que usa la aplicación.
- Resultado real: los cuatro `.bat` de la carpeta principal delegan en
  `%LOCALAPPDATA%\Luxy\worktrees\lux-auto-init-git` y fallan con un mensaje
  claro si ese worktree no existe.
- Pruebas: `deploy-gateway.bat check` lanzado desde la carpeta principal; exit
  0, compilación y dry-run correctos, sin despliegue.
- Siguiente paso exacto: usar desde ahora únicamente los accesos de la carpeta
  principal.

### 2026-08-11 11:09 — Codex — UI-LAB-CONFIRM

- Evidencia manual: después de aceptar una evaluación, toda la ventana de
  Electron dejaba de responder a desplegables, incluso fuera de Laboratorio.
- Causa probable acotada: Laboratorio usaba `window.confirm()`, diálogo
  bloqueante del renderer; no había ningún `disabled` global ni capa CSS activa.
- Corrección: ejecución y cancelación usan ahora un diálogo React propio que se
  desmonta antes de crear/cancelar el trabajo; se eliminaron los dos
  `window.confirm()` de Laboratorio.
- Archivos modificados: `Laboratory.tsx` y `styles.css`.
- Pruebas: 20 focalizadas pasadas; matriz completa con lint, typecheck y build
  correctos; 1.581 pasadas, 9 omitidas y 0 fallos.
- Riesgo: falta confirmación manual porque las pruebas no reproducen la gestión
  de foco de una ventana Electron real.
- Siguiente paso exacto: reconstruir/reiniciar y ejecutar una prueba; al cerrar
  el diálogo y terminar, comprobar desplegables en Laboratorio y Trabajos.

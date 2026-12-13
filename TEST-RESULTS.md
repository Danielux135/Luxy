# Luxy — resultados de comprobación

### Luxy Remote · Retirada duradera, permisos con Hello, rechazo con motivo y dirección local · 13/12/2026

Prueba física del 13/12 con 9143ba1 en los dos equipos: reconexión con un clic sin preguntar, texto en una ventana de administrador y corte inmediato al retirar el permiso. No consta el mensaje del visor tras la retirada ni se probó el rechazo manual de una asistencia puntual.

Pruebas nuevas o cambiadas: `remote-identity.test.ts` (campos y firma de la versión anterior, retirada que no llega al archivo, retirada sin ninguna escritura posible), `attended-receiver-remembered.test.ts` (rechazo con motivo, aviso y reintento), `access-flow.test.ts` (texto del visor) y `local-addresses.test.ts`. Ensayo en Electron 43.2.0 con una ventana oculta y los permisos denegados: sin el ajuste sólo ofrece un nombre «.local»; con él, la IPv4 privada. Suite completa: 7449 pasan, 0 fallan, 14 omitidas; lint, typecheck y build en verde. **Sin comprobar entre dos equipos:** la conexión con la dirección real y el rechazo con motivo.

### Luxy Remote · Tolera el desfase de reloj entre equipos y aclara el consentimiento del control recordado

`clock.test.ts` fija el borde del margen: `clockReached(mark, mark)` y `+5 s` valen, el límite inferior `mark - CLOCK_SKEW_TOLERANCE_MS` entra por inclusión y un milisegundo más atrás no. Las pruebas de verificación (`remote-access.test.ts`, `admin-request.test.ts`, `admin-enrollment.test.ts`) y del buzón (`remote-enrollment-mailbox.test.ts`) comprueban que un verificador hasta el margen por detrás de la emisión acepta y que, pasado el margen, rechaza; la caducidad sigue rechazándose sin margen. `local-control-confirmation.test.ts` comprueba que el alta lanza el diálogo con el argumento `saved` y la asistencia puntual sin él. Suite completa: 7440 pasan, 0 fallan, 14 omitidas; lint, typecheck (código y pruebas) y build en verde, con el diálogo de C# recompilado. Sin ejecución física todavía.

### Luxy Remote · Recuerda el control elevado sin Hello para reconectar con un clic

Pruebas del visor (`access-flow.test.ts`): la reconexión de un clic por sólo-clave no abre el panel de Hello ni llama al autenticador y el proof no lleva aserción; el alta sólo-clave acepta un reto `connect` sin factor y avisa con `null` para guardar el marcador. Pruebas del anfitrión (`attended-receiver-remembered.test.ts`): el alta sólo-clave con Luxy elevado guarda el permiso con `elevatedControl` y sin credencial; la reconexión desatendida sólo-clave concede control y acciona la entrada (este test habría fallado sin el arreglo de `confirmsRememberedAccess`); la pausa del menú de bandeja bloquea la entrada remota y se libera una sola vez. `attended-access.test.ts`: la guarda exige que la biometría del gateway coincida con la del permiso local, en ambos sentidos. `attended-receiver.test.ts`: el control administrativo se sigue excluyendo al pedir archivos o en un recordado sin `elevatedControl`. Suite completa: 7437 pasan, 0 fallan, 14 omitidas; lint, typecheck y build en verde. Sin ejecución física todavía; la revisión adversarial automática la bloquearon los safeguards de ciberseguridad.

### Luxy Remote · Separa la asistencia puntual del acceso recordado

La prueba de integración recrea el anfitrión tras el alta y tras retirar el permiso con un gateway simulado inaccesible. Al recargar el perfil, una respuesta desactualizada del directorio no restablece el permiso. Dos aparatos con el mismo nombre conservan sus identidades y pueden solicitar asistencia puntual. Las pruebas del visor cubren el factor ausente o sustituido, el clic repetido y la cancelación de una comprobación pendiente al cerrar la página.

### Luxy Remote · Aísla por aparato la retirada del acceso recordado

La prueba del menú cubre dos situaciones con identidades independientes. Cuando se retira el permiso del visor activo se cierra su sesión. Si el activo es otro, conserva su sesión y recupera la entrada al cerrarse el diálogo local aunque siga pendiente el acuse del gateway.

### Luxy Remote · Verifica la reconexión recordada y la retirada del permiso

La prueba usa identidades efímeras y un autenticador simulado. Tras el alta, el mismo aparato responde a un reto nuevo ligado a otra sesión. Retirar la concesión invalida una prueba pendiente e impide emitir retos con ese permiso.

### Luxy Remote · Abre el visor portátil en un equipo nuevo sin registrar Studio

Las pruebas de arranque distinguen un perfil nuevo, uno con configuración propia y una configuración inválida. El arranque del visor conserva los accesos de la aplicación instalada.

### Luxy Remote · Habilita el control atendido en el escritorio interactivo

Las pruebas del diálogo nativo y del despachador cubren el rechazo de la entrada no autorizada, la caducidad del permiso y la liberación de teclas y botones pendientes. Los ensayos de captura y entrada utilizan ventanas de prueba.

### Luxy Remote · Documenta los límites de entrada de Windows en el anfitrión

El ensayo de protección de entrada verifica la denegación en un destino protegido y comprueba que el despachador libere las pulsaciones pendientes.

### Luxy Remote · Documenta las comprobaciones del consentimiento de entrada

El ensayo de consentimiento distingue la petición de control de su concesión. También comprueba que la entrada siga bloqueada antes de que el anfitrión autorice la sesión.

### Luxy Remote · Aclara la solicitud de control y cierra los avisos de acceso caducados

Las pruebas contrastan el mensaje del visor y la decisión del anfitrión con el permiso de entrada marcado o desmarcado. También comprueban el cierre de un diálogo de una solicitud caducada.

### Luxy Remote · Documenta el alta y la autenticación del acceso recordado

La cobertura del acceso recordado incluye un alta expresa, una reconexión con prueba fresca, la denegación de una prueba de otro intento y la retirada del permiso sin borrar el emparejamiento.

### Luxy Remote · Documenta los controles de sesión y las opciones de sonido

Las pruebas de pantalla completa cubren la barra superior, la salida por teclado y la liberación de los botones del ratón al volver al control local. Las de sonido comprueban la autorización de la pista, el destino de reproducción y la restauración del estado de audio.

### 10/12/2026 · Cambios de perfil y códec

En un único PC Windows, el emisor y el visor de Luxy transmitieron vídeo mediante WebRTC y UDP local. Se contrastaron los controles del visor, las confirmaciones del anfitrión, los parámetros del codificador y la pista RTP decodificada. En la misma sesión, Por defecto aplicó 96 FPS y 5 Mbps a 1080p, Ahorro pasó a 12 FPS y 1,5 Mbps, y Personalizado a 30 FPS, 3,2 Mbps y 1280 × 720. Volver a Por defecto restauró los valores originales. También se aplicaron en caliente 144 FPS máximos a 720p, la preferencia de detalle y la prioridad de fluidez. Estas cifras son límites configurados.

Al reconectar, el vídeo llegó primero en H.264 y después en VP8, con el perfil conservado. Otra tanda retrasó en el banco 550 ms la activación del anfitrión. Las tres conexiones recuperaron la selección después del primer envío rechazado, incluidos los 720p con VP8. El formulario también pasó en Electron a 320 y 1000 píxeles de ancho y aceptó 144 FPS como límite personalizado.

El banco reproducible está en la rama local `codex/luxy-profile-product-diagnostic`, commit `e0b3e32`. Se ejecuta con `node apps/desktop/diagnostics/video-profiles/verify.mjs`. La opción `--delayed-active` añade el retraso de activación.

La comprobación general terminó con ESLint, TypeScript y compilación correctos, 7.246 pruebas aprobadas y 19 omitidas. En la revisión de producto `77e56b2`, el texto del visor identificó H264 y VP8 de acuerdo con los informes RTP de las conexiones reales.

Las copias completas de ambos equipos tienen el mismo `app.asar`, SHA-256 `a76a0ce8b4061d373ff974de9ab96042e75eb7ccebd635eca82a780a58ec0979`. Un primer instalador del sobremesa omitía 154 archivos de `@luxy/agent/dist`. Se repusieron y se comprobaron las 506 referencias de módulos a partir del proceso principal. El mando de empaquetado desde la raíz compila sus dependencias antes de generar la aplicación.

### 2026-12-09 — F8-REMOTE-001.8.4 · medición del codificador

Las pruebas de `sender-stats` y `capture-ipc` verifican que 40 fotogramas codificados con 250 ms de tiempo acumulado adicional producen `meanEncodeTimeMs = 6.25`. La duración va desde que el codificador recibe el fotograma hasta que entrega su salida. `sourceFramesDelta` cuenta lo que WebRTC observa a la entrada del codificador, después de la adaptación de la pista. Los campos ausentes, los cambios de implementación y los reinicios de contadores conservan el resto del informe. Los registros anteriores siguen siendo válidos. La prueba física corresponde a LA-094.

### 2026-12-04 — F8-REMOTE-001.8 · caudal adaptativo y diagnóstico de las pausas

Con el techo fijo de 5 Mbps, Daniel observó 8,3 imágenes distintas/s en 10 s a 1080p, un peor segundo de cero, cero segundos a 60 y cero marcas inválidas. Entre 15:41 y 15:51 CET se guardaron 119 muestras del anfitrión. Las medianas de origen y codificación fueron 35 y 34 FPS, el RTT mediano fue 870 ms y el máximo 6,27 s. El visor de esa prueba no guardaba la hora de inicio.

Pasaron 219 pruebas focalizadas con Vitest, ESLint y la compilación TypeScript del proyecto. En dos pares WebRTC locales de Electron a 1080p, con un patrón sintético de 11 cambios/s y pérdida y RTT simulados en el informe de control, el emisor negoció 5 Mbps, aplicó 3,75 Mbps sin reconectar y aceptó después 3,2 Mbps y 45 FPS de un perfil manual. Con el visor visible, el patrón midió 11,1 imágenes distintas/s y el peor segundo fue 11. En una ventana oculta, los contadores de decodificación y presentación siguieron alrededor de 11/s y el lector observó 1,0 imagen distinta/s. La prueba física del ajuste continúa abierta.

### 2026-12-04 — F8-REMOTE-001.8 · pausas del visor a 1080p

Daniel observó vídeo fluido durante las ráfagas y pausas entre ellas. El patrón de 10 s a 1920 × 1080 presentó 6,4 imágenes distintas/s, con un peor segundo de cero y ninguna marca inválida. El registro del anfitrión mostró una tasa de salida VP8 de 25–46 FPS en varias muestras durante la acumulación de pérdidas, cerca de la de la fuente. El vídeo se envió en varias muestras a 10–16,5 Mbps y el RTT alcanzó 2,17 s. El contador de pérdidas acumuladas aumentó de cero a más de 71.000. Una negociación local aislada en Electron mantuvo el nuevo techo de 5 Mbps tras la respuesta y conservó el límite de 90 FPS y la resolución sin escalar. La mejora entre los equipos sigue pendiente de verificar.

### 2026-12-04 — F8-REMOTE-001.8 · repetición física con H.264

La repetición de Daniel presentó 8,0 imágenes distintas/s a 1920 × 1080 en diez segundos. El peor segundo tuvo cinco imágenes y todas las muestras tenían una marca válida. Los registros del anfitrión confirmaron H.264, 0–9 FPS de salida durante la caída y 0 paquetes perdidos en las muestras. La latencia de ida y vuelta fue de 30–46 ms durante ese tramo. Más tarde la misma sesión reportó 64 FPS de salida, un dato distinto de las imágenes presentadas en el visor. Se restaura la selección anterior. Sigue pendiente medir entre los dos equipos con las métricas de fuente, codificación y transporte añadidas al registro del anfitrión.

La prueba con una sesión simulada en Electron verificó que el cuadro se oculta por completo, se restaura desde el menú y se puede minimizar de nuevo. Cortar desde la bandeja restableció el icono. Un menú de una sesión anterior no afectó a otra sesión. Pasaron 200 pruebas de consentimiento, aviso, bandeja, captura y códecs, y se generó el instalador de escritorio.

### 2026-12-04 — F8-REMOTE-001.8 · prueba física de 1080p y aviso de sesión

Daniel confirmó que la franja amarilla desapareció. En 10 s a 1920 × 1080 el visor presentó 24,4 imágenes distintas/s. El peor segundo tuvo 2 imágenes y ninguno alcanzó 60. Todas las muestras llevaban una marca válida.

En el mismo PC, el ensayo de dos pares WebRTC con fuente RGBA sintética a 1920 × 1080 presentó 95 imágenes distintas en 8,000 s con VP8 (11,9/s). Al dar prioridad a H.264 en el mismo ensayo presentó 255 en 8,003 s (31,9/s). Se restauró la fixture tras la comparación. El ensayo local con Windows Graphics Capture se detuvo antes de producir una oferta y no dio una medida comparable. La consulta de Chromium declaró H.264 compatible y fluido para 1080p60. Queda medir el cambio con la captura real y dos PCs.

En Electron para Windows, el aviso se plegó de 370 × 52 a 212 × 40, conservó su posición y actualizó el texto de control a vista. El botón «Cortar» despachó una sola acción y una sesión nueva se abrió desplegada. Pasaron 142 pruebas de captura, códecs, aviso y sesión. También pasaron ESLint focalizado, la compilación TypeScript y el build de Desktop.

### 2026-12-04 — F38-MARIPOSA-006 · vuelo al lector

`verify.mjs --flight` en Electron para Windows, desde el botón **Nueva conversación** de Inicio, con datos ficticios. En cada cuadro observado se comparó la caja de cada trazado del SVG con la barra, los márgenes y los textos «Conversaciones», «Nueva conversación», la pregunta y la indicación del lector vacío. Las cuatro ventanas pasaron. El número de batidos cuenta las aperturas con recuperación de altura en la parte central del descenso.

| Ventana (px CSS) | Vuelo | Batidos con recuperación | Avance lateral al frenar |
| --- | ---: | ---: | ---: |
| 392 × 601 | 5.878 ms | 5 | 24 px |
| 841 × 641 | 6.653 ms | 5 | 25 px |
| 1121 × 721 | 8.054 ms | 7 | 25 px |
| 1281 × 821 | 8.543 ms | 7 | 21 px |

Pasaron las 25 pruebas focales de `flight.test.ts` y `wingbeat.test.ts`. Cubren la variación del aleteo, el intervalo de planeo, la fase al redirigir y los dos lados de paso. Incluyen un margen estrecho y un mensaje a la altura de la salida. `--approach` comprobó la carga interrumpida, el regreso y la llegada breve a Ajustes en las dos ventanas. Pasaron también el diagnóstico general, el movimiento reducido, Intro y Espacio, el cambio de tamaño en vuelo, las once secciones (`--routes`) y las vistas de una bóveda ficticia (`--private`).

La grabación final de `--landing` midió 8.111 ms entre el clic y el aterrizaje, siete aperturas con recuperación, 23 px de avance lateral al frenar y 242 pinturas en vuelo. La mayor separación entre pinturas fue de 103 ms. Se descartaron tomas simultáneas a la suite que superaron el límite de captura. La [demo](docs/demos/luxy-vuelo.mp4) conserva los tiempos de Electron.

`npm.cmd run check` pasó en Windows. Vitest completó 7.202 pruebas y omitió 14 en 294,15 s. Pasaron lint, los tipos de producción y pruebas y el build de todos los paquetes. También se comprobó la fixture aislada con TypeScript y las referencias de `tsconfig.renderer.json`.

### 2026-12-03 — F38-MARIPOSA-005 · aterrizaje y seis gestos

- **Vuelo al editor.** En Windows se grabaron dos tomas desde «Nueva conversación» con el renderer de Studio en Electron, el mismo tamaño de ventana y datos ficticios. El vuelo anterior duró 8.305 ms y el final 8.311 ms. La nueva toma midió 24 px de avance lateral al abrir las alas y seis batidos con sustentación durante el descenso. Las capturas aceptadas tuvieron 248 pinturas en vuelo cada una. La comparación conserva el mismo encuadre y escala en ambos lados, con 288 fotogramas a 30 fps. [Comparación](docs/demos/luxy-aterrizaje.mp4).
- **Ventanas y carga.** El diagnóstico general pasó en 1.281 × 821 y 392 × 601 píxeles CSS. La llegada lateral midió 22 y 18 px, y el trayecto a Ajustes 543 y 525 ms. `--approach` comprobó la trayectoria del centro sin cruzar el título, la carga que termina durante un vuelo y el regreso a Inicio con una petición pendiente. El recorrido general también dejó posar la mariposa en la cabecera durante la espera antes de liberar la carga, cambió el tamaño en vuelo y ejercitó una redirección. El cambio de coordenadas nativas se proyectó en el renderer aislado.
- **Interacción y prioridad.** Se midieron las transformaciones de alas, cuerpo y figura de los seis gestos. Pasaron los clics repetidos en un mismo cuadro y a mitad de gesto, la salida de una vueltecita al pulsar Volver o abrir el buscador y el paso de un saludo a una tarea. Se probaron streaming, aprobación, éxito, error y cancelación con eventos de trabajos ficticios. Se comprobaron el ajuste de movimiento de Luxy y la preferencia del sistema emulada. Intro y Espacio activaron la pose estática sin perder el foco. Pasaron también los recorridos de las once secciones y de Privado.
- **Aplicación compilada.** Se cargaron los bundles de main, preload y renderer con su IPC normal. Una configuración temporal sin token y la red bloqueada permitieron entrar desde «Nueva conversación» y volver con el historial. El ensayo mantuvo oculta la ventana y aisló la bandeja y los atajos. La prueba de ejecución de tareas usó los datos ficticios del diagnóstico de Electron.
- **Repositorio.** `npm run check` pasó lint, tipos de producción y pruebas, Vitest y la compilación. Pasaron 7.196 pruebas en 401 archivos, con 14 pruebas omitidas. También se comprobó el tipo de la fixture de Electron con el tsconfig del renderer.

### 2026-12-03 — F38-MARIPOSA-004 · vuelta al mismo posadero

La regresión se reprodujo en `flight.test.ts`: el movimiento anterior de una mascota de 36 px dejaba entre 85 y 183 px² entre los dos tramos. Sobre las pestañas reales de Ajustes, la toma final de Electron midió 2.073 ms, 2.282 px², tres cierres de ala y una inclinación máxima de 28°. Se recibieron 62 imágenes del vuelo, con 84 ms como mayor intervalo. La página de Seguridad ya estaba activa cuando la mariposa despegó. Al aterrizar pasó directamente a reposo.

Las pruebas focales cubren una percha interior, el techo del contenido, los bordes de la ventana, el descenso final y el cambio de destino desde mitad de la vuelta. El recorrido general de Electron y el de Privado pasaron en ventana grande y pequeña, con datos ficticios. El general incluyó redirección, carga lenta, estados de trabajo, control del foco, cambio de tamaño y movimiento reducido. La demostración completa dura 8,33 s. Su recorte fijo tiene 86 fotogramas a 30 fps y dura 2,87 s. [Ver el vuelo local en Ajustes](docs/demos/luxy-vuelta.mp4).

En la primera ejecución de `npm.cmd run check` falló un caso de acreditación de escritorio remoto en `admin-request-menu.test.ts` mientras se ejecutaban diagnósticos de Electron. Las 17 pruebas de ese archivo pasaron al repetirlo por separado.

La ejecución final de `npm.cmd run check` pasó completa en Windows, incluidos lint, tipos y compilación. Vitest aprobó 7.192 pruebas y omitió 14 en 290,34 s.

El recorrido definitivo de las once secciones pasó en 1281 × 821 y 392 × 601. En ambas ventanas se midió la vuelta entre pestañas y se eligió una tercera a medio vuelo. La mariposa terminó en la última sin repetir el despegue. Pasaron el desplazamiento del diálogo de Modelos y la devolución del foco al botón que lo abrió, las 19 pruebas de vuelo, actividad y alas, y los tipos de la fixture.

### 2026-12-03 — F38-MARIPOSA-003 · navegación por todo Studio

`npm.cmd run check` pasó en Windows. Lint, tipos y compilación correctos, 7.189 pruebas aprobadas y 14 omitidas. Las dos pruebas de geometría nuevas exigen que la mascota se desplace más de 45 px y aterrice en el punto de partida al cambiar de sección entre dos títulos que comparten posición.

El diagnóstico de Electron usó IPC ficticio, ventanas aisladas y datos en memoria. `--routes` recorrió los once destinos reales desde Explorar en 1281 × 821 y 392 × 601, midió el vuelo, comprobó el gesto de aterrizaje, la posición, el foco y el espacio de los controles. También pasó por las pestañas de Ajustes, Laboratorio y Registros, el Atlas de Modelos y ambas direcciones del historial. Una actualización de Registros quedó pendiente y terminó con éxito. Un fallo de catálogo mostró el signo y su causa en Modelos. `--private` pasó por Biblioteca, Visión, Cuenta, Conversación y Archivos en ambos tamaños.

El diagnóstico general pasó con dos tareas consecutivas, streaming, aprobación, fallo, cancelación, cambio de tamaño, redirección durante el vuelo, carga lenta, ventana oculta, movimiento reducido y seguimiento de un equipo remoto desde Ajustes. Se corrigió el reinicio del aleteo que aparecía al asignar el ID definitivo al primer hilo. FFprobe confirmó que la demo del nuevo recorrido dura 6,07 s, con 182 fotogramas H.264 a 30 fps. El vuelo grabado de Proyectos a Ajustes duró 927 ms.

En Modelos se verificaron también la comparación de dos fichas, el posadero dentro del banco de pruebas al desplazar su contenido y la devolución del foco al cerrar el diálogo. En movimiento reducido el cambio a Seguridad fue directo. No se conectaron proveedores ni se accedió a una bóveda personal.

### 2026-12-03 — F38-MARIPOSA-002 · descenso visible a tamaño real

`npm.cmd run check` pasó en Windows. Lint, tipos, 7.187 pruebas aprobadas y 14 omitidas, y compilación completa. Vitest terminó en 268,06 s con 401 archivos aprobados y uno omitido. Las 14 pruebas específicas de la mariposa incluyen un destino que se desplaza gradualmente y la posición real de llegada.

La demo definitiva se grabó en la ventana aislada de Electron con reloj real y dos tareas ficticias. Del clic al aterrizaje transcurrieron 8.306 ms. Llegaron 248 imágenes durante el vuelo. En la parte central del descenso el diagnóstico de las matrices SVG detectó seis aperturas con recuperación de altura. La bajada máxima del tórax en sus ventanas de muestreo fue de 170 px CSS/s. El dibujo conserva los ocho trazados y trece colores del SVG adjunto.

El recorrido completo de navegación, avisos, streaming, foco, cambio de tamaño, redirección y movimiento reducido pasó con los últimos cambios. En 1281 × 821 el vuelo duró 9.638 ms y se midieron ocho recuperaciones. En 392 × 601 duró 5.826 ms con cuatro recuperaciones. Las velocidades máximas de bajada muestreadas fueron 172 y 174 px CSS/s, respectivamente. La vista se podía utilizar ya durante el despegue.

En el vídeo de 1402 × 902, la mayor pérdida de altura en 0,10 s bajó de 52,4 a 23,3 píxeles de imagen. A los 7,73–7,90 s y 8,27–8,43 s se observan dos recuperaciones en la silueta pintada de unos 8 y 16 px. FFprobe leyó 439 cuadros en la toma completa de 14,63 s y 108 cuadros en el recorte fijo de 3,60 s. Ambos van a 30 fps. El recorte no altera escala ni velocidad. Se comprobó también el ritmo de descenso, el barrido lateral y que los estados abierto y cerrado de las alas duren varios fotogramas.

### 2026-12-03 — F38-MARIPOSA-002 · cuatro alas y planeo

Tras el comentario de Daniel sobre la demo de cadencia, se grabó el vuelo articulado con el reloj de Electron. En la grabación final duró 3.608 ms. Se recibieron 107 imágenes durante el vuelo, con un intervalo máximo de 91 ms. La grabación anterior a ésta se descartó al detectar una pausa de captura de 190 ms. FFprobe leyó 298 fotogramas H.264 en la demo de 9,93 s y 156 en el detalle de 5,2 s. Ambos van a 30 fps. El detalle conserva los tiempos de la ventana completa y un encuadre fijo.

El diagnóstico completo pasó en 1281 × 821 y 392 × 601. En esas ventanas el vuelo tardó 4.278 y 2.494 ms. También pasaron el cambio de tamaño, las reacciones a tareas simuladas, la redirección y el movimiento reducido. La comprobación de tipos incluyó por separado la fixture aislada.

La silueta pintada avanzó un máximo de unos 22 px entre dos fotogramas durante el viraje y menos de 1 px en el último ajuste. En la reapertura del batido de mitad del descenso, el par posterior siguió al anterior con uno o dos fotogramas de retraso. Se verificaron los ocho trazados y los trece colores contra el SVG del ZIP. Pasaron las 12 pruebas focales de actividad, mecánica de alas y geometría. Incluyen dos impulsos ligados a la apertura, planeo continuado de más de 220 ms y continuidad de la pose al redirigir.

### 2026-12-03 — F38-MARIPOSA-002 · primera corrección de cadencia

El diagnóstico de Electron volvió a recorrer los estados con datos ficticios. El vuelo Inicio → Conversaciones tardó 4.230 ms en 1281 × 821 y 2.483 ms en 392 × 601. Se muestrearon 121 y 72 posiciones respectivamente. Pasaron la redirección, el cambio de tamaño, los avisos, la navegación con una tarea en curso y el movimiento reducido.

La demo se grabó en otra ventana de Electron con el reloj real. El vuelo duró 3.601 ms. La captura recibió 107 imágenes durante el vuelo con un intervalo máximo de 65 ms. FFprobe verificó 299 fotogramas a 30 fps en 9,97 s. Al seguir la silueta azul y violeta del MP4, el desplazamiento máximo medido entre fotogramas fue de unos 14 px, frente a unos 196 px en la demo anterior. En la aproximación descendió a menos de 1 px por fotograma. Los 5 casos de geometría pasaron en Vitest.

### 2026-12-03 — F38-MARIPOSA-001 · vuelo y actividad en Studio

`npm.cmd run check` pasó en Windows. Lint, tipos y build completos. Vitest aprobó **7.180 pruebas**, omitió 14 y terminó en 279,58 s. Se repitieron lint y tipos tras ajustar la composición. Las siete pruebas focales cubren geometría e interrupción, streaming, deduplicación, cancelación, tareas privadas y decisiones de trabajos. Pasaron también las cuatro guardas del renderer de la bóveda y el diagnóstico previo de fuentes de respuesta.

`node_modules\.bin\electron.cmd apps/desktop/diagnostics/butterfly/verify.mjs` pasó con el renderer real en una ventana fuera de pantalla. El área medida fue de 1281 × 821 y 392 × 601 píxeles CSS. El ensayo abrió Inicio, recorrió Conversaciones y Ajustes, volvió durante un vuelo, redimensionó la ventana, retuvo la respuesta de historial y soltó esa espera. Comprobó una sola figura, que la navegación pintara a tiempo, el aterrizaje junto al aviso visible, foco, geometría respecto a controles, los tres saludos y la bienvenida única. Comprobó dos turnos consecutivos, conservación del aleteo durante el streaming, éxito, fallo con su mensaje, deduplicación, cancelación, una tarea remota que terminó en Ajustes y la configuración inicial estrecha.

En el mismo ensayo se emularon las preferencias de movimiento de Windows y de Luxy. Se ejerció la pausa con un cambio de visibilidad simulado. Para comprobar el fundido, la fixture proyectó en el renderer fuera de pantalla las coordenadas obtenidas al mover la ventana de Electron. Sin bóveda personal, proveedores reales ni recorrido físico entre monitores.

Con `--demo` se grabaron el vuelo y dos turnos ficticios en un MP4 H.264 de 6,13 s, 1402 × 902 y 30 fps. Durante el vuelo el diagnóstico avanzó el reloj de dibujo fotograma a fotograma para evitar pérdidas en la captura. FFprobe leyó los 184 fotogramas y se inspeccionó visualmente el arco. Se contrastaron los ocho trazados y la paleta con el SVG del ZIP.

### 2026-12-03 — PROV-ERRORES-001 · cada fallo HTTP explicado con el motivo del proveedor

`npm run check` terminó con código 0: lint, tipos de producción y de pruebas, **7.173 pruebas aprobadas y 14 omitidas** (398 archivos aprobados y uno omitido, 271,18 s de Vitest) y build completo. La última comprobación registrada tenía 7.140 pruebas en 397 archivos; el archivo nuevo es `http-failure.test.ts`.

La primera pasada, lanzada antes del último cambio, falló solo en `xavira.test.ts` con «imageKeyPlace is not a function»: las pruebas del agente leen `@luxy/shared` compilado, y esa función todavía no lo estaba. La repetición sobre el código final pasó entera. Ninguna prueba llama a una API real: los cuerpos de error, los 401, 403, 429 y 5xx y los reintentos son respuestas construidas a mano.

**No comprobado a ojo en la aplicación real**: hace falta reconstruir y reiniciar Luxy. La comprobación se hizo con la carpeta sin commit de Codex (`apps/desktop/src/renderer/butterfly/`) en el árbol.

### 2026-12-01 — F38-COMPARAR-002 · integridad del ensayo en Modelos y Laboratorio

`npm run check` terminó con código 0. Lint y tipos correctos, **7.140 pruebas aprobadas y 14 omitidas** (397 archivos aprobados y uno omitido, 214,84 s de Vitest), y build completo. Pasaron por separado las 36 pruebas de `apps/gateway/src/handlers/studio.test.ts` y 16 pruebas focales del flujo de escritorio.

El diagnóstico `node_modules\.bin\electron.cmd apps/desktop/diagnostics/catalog-pair/verify.mjs` falló antes de la corrección al reabrir el panel durante el primer envío. Después pasó con reintento de lectura, pérdida del acuse de cualquiera de los dos miembros y visualización de los trabajos realmente guardados. La misma ventana aislada comprobó el Laboratorio independiente: envío individual al equipo y proyecto elegidos, recuperación tras un fallo de opciones, cancelación atendida, finalización mientras el diálogo estaba abierto, historial y comparación libre. Se comprobó el tipado de la fixture y se volvió a ejecutar tras el ajuste de sus aserciones. El diagnóstico previo `model-atlas/verify.mjs` pasó. Todas las interacciones usaron datos simulados sin llamadas a modelos reales.

### 2026-12-01 — F38-COMPARAR-001 · ensayar la pareja desde Modelos

`npm run check` terminó con código 0: lint, tipos de producción y pruebas, **7.138 pruebas aprobadas y 14 omitidas** (397 archivos aprobados y uno omitido, 222,98 s de Vitest) y compilación completa. Se repitieron ESLint y `tsc -b tsconfig.build.json` para el cambio de error por origen. Las cinco pruebas nuevas cubren resolución de la pareja, historial de parciales y procedencia local, con límite y almacenamiento dañado.

Desde la raíz, `node_modules\.bin\electron.cmd apps/desktop/diagnostics/catalog-pair/verify.mjs` comprobó selección desde las fichas, ausencia de envíos al abrir y cancelar, consentimiento invalidado al cambiar de proyecto y exactamente dos trabajos tras confirmar. Comparó modelo, proveedor, prompt, máquina, proyecto, UUID e índices; leyó ambas respuestas guardadas y devolvió el foco a la ficha. También verificó el rechazo parcial y su reapertura, la lectura con opciones de equipo fallidas, otro catálogo ilegible y el cierre durante el primer envío. Pasó el diagnóstico existente `apps/desktop/diagnostics/model-atlas/verify.mjs`. Ventanas ocultas con datos simulados y red bloqueada; la instalación habitual quedó fuera del ensayo.

### 2026-12-01 — UI-LATIDO-001 · «Último latido» no se actualizaba nunca

`npm run check` en verde: **7133 pruebas aprobadas y 14 omitidas, 395 archivos aprobados y uno omitido**, y build completo. Cinco pruebas nuevas, todas de `applyHeartbeat`: que anota el latido que el host no republica, que no toca el resto del estado, que devuelve el **mismo** objeto si la marca se repite —`HeartbeatTrace` dibuja un pico cuando el valor cambia, así que repetirla repintaría sin noticia—, que sin agente no se inventa uno, y que un latido posterior sustituye al anterior.

La función se extrajo precisamente para poder probarla: no existía **ninguna** prueba de `useAgent` ni de los eventos del agente en el renderer, y el fallo llevaba ahí desde que se añadió el campo.

**No comprobado a ojo en la aplicación real.** Vive en el renderer, así que hace falta reconstruir y reiniciar Luxy para verlo.

### 2026-12-01 — OPS-SONDEO-002 · Un trabajo que espera a una persona no se sondea deprisa

Suite de escritorio completa antes de la comprobación general: **248 archivos y 3552 pruebas aprobadas**, 119,68 s, sin ningún fallo. Era la que importaba, porque el cambio vive entero en el renderer.

`npm run check` en verde: **7128 pruebas aprobadas y 14 omitidas, 394 archivos aprobados y uno omitido**, y build completo. Son **cuatro pruebas nuevas**, todas en `conversation.test.ts`: que un trabajo esperando a una persona baja al ritmo de reposo y que la ventana oculta sigue mandando por encima; que con un trabajo de verdad en marcha entre los activos manda el ritmo rápido; que sin nada activo no se espera a nadie, ni con un terminado ni con uno cancelado; y la que separa los dos conceptos, `isConversationRunning` cierto y `isAwaitingPerson` también, porque en la interfaz ese trabajo sigue en curso.

No se ejecutó ninguna API real y no se tocó Postgres. **No se ha reinstalado Luxy**, así que el efecto no está comprobado en la aplicación real, y **no se ha medido** el consumo en el panel de Cloudflare. Como el cambio vive en el renderer, no surte efecto hasta reconstruir y reiniciar: es el paso 2 de `LA-095`.

### 2026-12-01 — OPS-SONDEO-001 · Revisión adversarial y correcciones

Continúa la entrada anterior de este mismo día. El diff se sometió a una revisión adversarial de 93 agentes: seis dimensiones de búsqueda y tres escépticos por hallazgo, con instrucción explícita de refutar en la duda. Resultado: **29 hallazgos, 15 confirmados y 14 refutados**. Los 15 confirmados están corregidos y cada uno tiene su prueba de regresión.

El más grave era una regresión propia que ninguna prueba cubría: el claim esperaba a `drainApprovals`, mientras el control ya usaba `void` con el comentario de que un git lento no debe retrasarlo. Como en reposo el claim es el único canal, una aprobación de push —cinco minutos de techo— dejaba a la máquina sin nadie que escribiera `last_seen_at`. No lo habría detectado ninguna suite: las pruebas nuevas inyectan un cliente falso con esperas instantáneas, así que ninguna aprobación llegaba a bloquear el bucle. Lo encontró la lectura del código, no la ejecución.

Dos de los 14 refutados traían una observación cierta que el propio escéptico reconocía al refutar el titular, y se atendieron: identificadores nuevos en castellano, renombrados a inglés en `poll-rhythm.ts`, `agent.ts` y `api.ts`; y un comentario de `gateway-client.ts` que afirmaba que el techo del ritmo más el timeout caben en la ventana de presencia, invariante que nadie comprueba, reescrito para decirlo.

`npm run check` final en verde: **7124 pruebas aprobadas y 14 omitidas, 394 archivos aprobados y uno omitido, 208,15 s**, y build completo. **53 de esas pruebas son nuevas de esta tarea**, contadas archivo a archivo contra `HEAD`: `poll-rhythm.test.ts` 0 → 14, `claim.test.ts` 4 → 17, `lease.test.ts` 5 → 12, `repository.test.ts` 11 → 15 y `agent.test.ts` 89 → 104. El resto del crecimiento del total viene de los commits `ea9bec3` y `28289be`, que otra sesión dejó en este mismo checkout mientras duraba el trabajo; su propia medición de 7117 ya se tomó con este cambio presente en el árbol.

Sigue **sin desplegar, sin instalar y sin medir** en el panel de Cloudflare (`LA-095`).

### 2026-11-30 — F38-ATLAS-001 · Atlas de modelos 3D

Pasaron `npm.cmd run lint`, `npm.cmd run typecheck`, `npm.cmd run build` y `npm.cmd test -- --maxWorkers=5 --minWorkers=1 --reporter=dot` en la carpeta de trabajo, con el cambio paralelo de sondeo presente: **7117 aprobadas, 14 omitidas** (394 archivos aprobados y uno omitido; 362,44 s). Pasaron además 41 pruebas focales: medición fechada y atribuible, ceros no utilizables, catálogo sin fecha, campos de precio inaccesibles, alias, origen ambiguo, modelos sólo medidos y proyección.

`node_modules\.bin\electron.cmd apps/desktop/diagnostics/model-atlas/verify.mjs` pasó con dos catálogos ficticios y red bloqueada. Comprobó una lectura de historial, estado de carga y error, giro, inclinación y centrado desde teclado, selección de punto hueco, fechas independientes, paginación, salto a un modelo completo, cambio de origen sin heredar velocidad y una columna a 325 píxeles. También pasó `diagnostics/response-sources/verify.mjs` con su lanzador compartido. No se abrió el perfil habitual ni se gastaron tokens.

### 2026-12-01 — OPS-SONDEO-001 · El sondeo del agente es la presencia

Antes de las pruebas nuevas, el cambio puso en rojo nueve pruebas en dos archivos (`claim.test.ts` y `lease.test.ts`), todas con `TypeError: deps.repo.recordHeartbeat is not a function`: el repo falso de esos manejadores sólo exponía `claimJob`, `getJobById` y `renewLease`. Era el fallo esperado, y se arregló ampliando el andamio antes de añadir afirmaciones.

**La primera pasada de `npm run check` falló**, y no en las pruebas: `tsc -p apps/gateway/tsconfig.tests.json` dio cinco errores en `claim.test.ts` —dos `TS2352` y tres `TS2493`— porque el doble de `recordHeartbeat` se declaró sin parámetros y `mock.calls` quedaba como tupla vacía. `vitest` había pasado en verde sobre ese mismo archivo, que es exactamente el hueco que documenta `CLAUDE.md`: vitest transpila sin comprobar tipos y el tsconfig normal excluye las pruebas. Se corrigió tipando los parámetros del doble.

Segunda pasada de `npm run check` (lint, tipos, pruebas y build) en verde: **7110 pruebas aprobadas y 14 omitidas, 393 archivos aprobados y uno omitido, 203,47 s**, y el build completo de los cuatro paquetes. Son 46 pruebas más que las 7064 de `OPS-PUSH-001`, repartidas así: 14 de `poll-rhythm.test.ts` (la serie del ritmo con el azar fijado a 0,5, que ninguna espera agote la ventana de presencia, que el lease corto manda sobre la presencia y la vuelta al suelo en un paso), 11 de `claim.test.ts` (el latido en las dos ramas y sobre todo en la de `job: null`, que unas capacidades inválidas no tumben el claim, que un fallo del latido no cueste el trabajo ya reclamado, y la respuesta real parseada con un esquema extendido que sí exige los campos nuevos), 6 de `lease.test.ts` (presencia con y sin renovación, y las aprobaciones de la máquina), 4 de `repository.test.ts` (el filtro por máquina viajando en la consulta, dos consultas en total y el recorte aplicado al final) y 11 de `agent.test.ts` (una vuelta de sondeo hace **una** petición y no tres, se reclama sin proveedores, las capacidades dejan de repetirse, el latido se apaga y vuelve según la ventana, un silencio no borra la caché de aprobaciones, los flancos de conexión y el 401 avisado una sola vez).

Comprobado también por separado antes de la suite completa: `tsc -b` de cada paquete, y `tsc -p apps/agent/tsconfig.tests.json` y el del gateway tras la corrección.

No se ejecutó ninguna API real, no se tocó Postgres, **no se desplegó el gateway y no se midió el consumo real en el panel de Cloudflare**. La cifra de ~6.500 peticiones diarias en reposo es aritmética sobre el código y la configuración real de esta máquina, no una medición: eso es `LA-095`.

### 2026-11-30 — OPS-PUSH-001 · Separación de autorizaciones Git

Antes del cambio fallaron tres comprobaciones: faltaba la distinción en las guías, el perfil de desarrollo vetaba el push normal y un CLI simulado sin capacidad de bloquear herramientas ejecutaba el encargo de escritura. Después pasaron 362 pruebas focales en cuatro archivos. Se compararon los permisos con la revisión anterior: ninguna regla de `allow` añadida, una única denegación retirada del perfil de desarrollo y ningún cambio en el ejecutor de aprobaciones. Pasaron `npm.cmd run lint`, `npm.cmd run typecheck`, `npm.cmd run build` y `npm.cmd test -- --maxWorkers=5 --minWorkers=1 --reporter=dot`: 7064 pruebas aprobadas y 14 omitidas (392 archivos aprobados y uno omitido; 299,34 s). No se publicó para probar la regla.

### 2026-11-30 — F38-FRASE-001 · ¿Cómo sabe esto?

Pasaron `npm.cmd run lint`, `npm.cmd run typecheck`, `npm.cmd run build` y `npm.cmd test -- --maxWorkers=5 --minWorkers=1 --reporter=dot` (392 archivos y 7063 pruebas aprobadas; un archivo y 14 pruebas omitidas, 195,53 s). La primera suite completa dio cuatro timeouts en tres archivos; los tres pasaron por separado (130 pruebas) y la repetición completa pasó sin ampliar plazos. Una prueba de alteración del índice había fallado antes porque la mutación no tocaba ningún byte; ahora exige una alteración efectiva antes de afirmar que la huella la detecta.

`node_modules\.bin\electron.cmd apps/desktop/diagnostics/response-sources/verify.mjs` terminó con código 0 en dos ejecuciones, con perfil ficticio, ventana oculta y red bloqueada en el renderer. Comprobó clic por coordenadas dentro de texto en negrita, frase entera, fuente y selección de teclado en Studio, respuesta sin coincidencia, retorno de foco, número de mensaje en Privado y retirada del contenido al desmontar. En la última salida, después del mensaje de éxito, Chromium indicó dos avisos de estado de GPU. Las pruebas del IPC comprueban por separado el bloqueo real del servicio de bóveda, la asociación al envío y la ausencia de contenido en los registros. No se usó el perfil personal ni una API de modelos.

### 2026-11-30 — F38-ISLA-003 · Isla bajo demanda, arrastre y ajustes

Pasaron `npm run lint`, `npm run typecheck`, `npm run build` y `npm test -- --maxWorkers=6 --minWorkers=1` (7052 aprobadas y 14 omitidas). Se verificaron el ZIP y sus 149 archivos. Tras la salida ordenada y la instalación en la ruta habitual, Windows enumeró solo la ventana principal de Luxy y el proceso registró Ctrl + Shift + Espacio. Se verificó por accesibilidad que el panel instalado mostraba «Solo al abrirla» seleccionado, «Siempre visible» desmarcado y «Abrir la barra» habilitado. Para verificar la sesión real se usó el estado de los controles porque una captura dirigida a Studio devolvió otra ventana.

El banco de Electron usó un perfil sintético en un escritorio de Windows independiente. Pasaron 11 comprobaciones del host, el preload y los controles. Windows devolvió HTCAPTION sobre el asa y HTCLIENT sobre los botones y el editor en compacto, vista previa y compositor. Mensajes de movimiento dirigidos a la ventana desplazaron su rectángulo y provocaron los eventos nativos de Electron. El guardado sobrevivió a la reconstrucción del host. También se probaron la selección de esquina, el restablecimiento, el retorno desde Ajustes con borrador y la retirada de la isla al abrir Privado.

Se comprobaron 14 composiciones de la isla en Electron, incluyendo los dos temas y el compositor a 300 píxeles. Los controles del panel de ajustes respondieron a 322 píxeles. Las comprobaciones se hicieron con datos ficticios, sin mover el puntero del escritorio del usuario.

### 2026-11-30 — F38-ISLA-002 · Atajo al reanudar y edición instalada

Antes de corregir el host fallaron las tres pruebas nuevas de reanudación y bloqueo. Después pasaron las diez de host y documento de confianza, incluida la recuperación de una combinación que otra aplicación libera. Pasaron `npm run lint`, `npm run typecheck`, `npm run build` y `npm test -- --maxWorkers=6 --minWorkers=1`, con 7041 aprobadas y 14 omitidas.

En el equipo se observó que la ventana flotante faltaba y la tecla global alternativa estaba libre antes de la intervención. El ejecutable anterior carecía de «Probar la obra en directo». Después del reinicio, el registro del proceso nuevo confirmó Ctrl + Shift + Espacio y Windows mostró Studio y la isla. En la pantalla instalada se encontraron «Cerrar ejemplo», «Ejemplo de la obra», «La obra en directo» y «Cambios hasta aquí». La distribución y el ZIP validaron 149 archivos, y la verificación comparó los módulos de Studio, preloads, agente y captura nativa con la compilación.

### 2026-11-29 — F38-OBRA-001 · Maqueta de Trabajos

Pasaron `npm run lint`, `npm run typecheck`, `npm run build` y `npm test -- --maxWorkers=5 --minWorkers=1` (7037 aprobadas, 14 omitidas, 4 min 27 s). Pasaron también las tres pruebas del ejecutor para comprobaciones bloqueadas. El paquete de Windows coincide con las 27 salidas compiladas de Studio, los preloads, el agente y la captura nativa. Se validaron los 149 archivos de la distribución y la integridad del ZIP. El actualizador local pasó en modo de verificación, sin cambiar la sesión abierta.

Un repositorio Git temporal partió con cambios heredados. El agente leyó un archivo, lo editó dos veces y recuperó su contenido inicial. El inspector distinguió las dos revisiones y la diferencia vacía al final. La primera suite detectó que un archivo creado a mitad del trabajo aparecía en el catálogo inicial. Tras corregirlo, las 11 pruebas de grabación, recorrido temporal e historial antiguo pasaron en 13 segundos. La papelera se probó con grabaciones válidas, un diario dañado y una carpeta que cambió durante el descarte.

En Electron aislado se comprobó la maqueta con datos de prueba, en claro y oscuro, a 325 píxeles de ancho y con movimiento reducido. Desde la pantalla real de Trabajos se abrió el ejemplo y se seleccionaron dos trabajos distintos de la cola. Los cuatro diálogos de Aplicar y Descartar mostraron el identificador correspondiente. Volver recibió el foco y canceló las cuatro operaciones. Esta prueba no abrió ninguna ventana de escritorio ni envió decisiones o peticiones de red.

### 2026-11-29 — F38-ISLA-001 · Isla de escritorio

Pasaron `npm run lint`, `npm run typecheck` y `npm run build`. La ejecución completa de Vitest aprobó 6977 pruebas con 14 omitidas. Tras los ajustes de foco y atajo pasaron de nuevo las 34 pruebas de la isla, más las dos pruebas de cancelación del cliente de trabajos. Se probaron en Electron los modos oscuro, claro y de movimiento reducido, una ventana estrecha, ampliación, envío de texto/imagen y resultado con proveedor simulado.

En Windows real se verificaron una selección de WPF antes y después de perder foco, captura de la ventana elegida y OCR. Un origen con contraseña y una identidad caducada fueron rechazados. En un host aislado pasaron hover por puntero físico sin tomar el foco, apertura global, entrada de teclado, resultado simulado, Escape y cierre por Privado. La edición empaquetada incluyó el capturador y el preload separado. Se observaron sus dos ventanas en ejecución tras la instalación. Ningún ensayo de consulta consumió una generación real.

### 2026-11-29 — F38-FUENTES-001 · Seguir una frase hasta el envío

Pasaron `npm run lint`, `npm run typecheck`, `npm run build` y la suite completa con `npm test -- --maxWorkers=4 --minWorkers=1`. La ejecución final aprobó 6970 pruebas en 370 archivos, con 14 pruebas omitidas.

En el renderer de Electron, el ejemplo de imprenta pasó de dos coincidencias a una y a cero al retirar sus turnos. El borrador seguía en **Texto completo**. Se repuso una fuente, se cerró con Escape y el foco volvió al botón de Inicio. La ventana y sus controles cupieron a 1366 × 850 y 390 × 844. Se comprobó también la preferencia de movimiento reducido de Electron.

En Conversaciones se retiró un turno de un hilo ficticio. El texto mostrado antes del envío coincidió exactamente con el que recibió el doble de `createStudioJob` y con el que abrió **Ver fuentes** en la respuesta. Seleccionar una palabra de la respuesta inició la búsqueda con esa palabra. En un envío antiguo se mostró el texto registrado como una sola fuente. Los ensayos utilizaron datos ficticios y ninguna conexión de red.

En Privado se probaron el selector de últimos mensajes, la persistencia de esa elección hasta enviar y el bloqueo del inspector. Las pruebas del manejador comparan los bloques del recibo con el texto entregado a `runLocalTurn`, cubren el cambio de sesión durante la espera y comprueban que el recibo no se añade al registro ni a los turnos que se guardan. Se verificaron el límite de tamaño del recibo, el retiro del texto al cambiar de hilo y la ventana efectiva de historial al medir autocopia y recuperar una ficha.

La compilación definitiva se empaquetó para Windows x64. Veintidós archivos del paquete coincidieron byte a byte con la compilación, y se verificaron también el agente, el capturador y el marcador de Remote. Se cerró la edición anterior por su menú, se conservó su carpeta y se abrió la nueva desde el destino del acceso habitual. En la ventana instalada se abrió la demostración y se comprobaron la frase, las dos fuentes y el control de retirada. El ZIP portátil contiene 149 archivos verificados, ocupa 153951640 bytes y tiene SHA-256 `e3d9e2d8223e7fb74b64bf09cbbc2705d0cb09268158011537e75d42fa7c54f7`.

### 2026-11-29 — F38-CORTE-001 · Localizar y citar desde el lector

Se reprodujo en Electron el defecto original de las fichas que atravesaban el título. En el nuevo flujo se usó un hilo ficticio de 18 turnos para encontrar una frase en ambos lados del intercambio, mover la aguja, citar el texto completo y una selección, ir a su turno y comprobar la integridad del borrador al deshacer. En Privado se usaron 36 mensajes ficticios para localizar una respuesta por su secuencia y comprobar que bloquear la bóveda desmonta el diálogo y retira el texto. Los ensayos se hicieron sin llamadas a modelos.

El renderer de entrega se recorrió a 1366 × 850 y 390 × 844, con movimiento normal y reducido. Tras insertar se verificaron foco, cursor al final y visibilidad del texto añadido. El borrador se editó dentro y fuera del diálogo, se conservó el sufijo al deshacer y desapareció la acción cuando se modificó la cita. Ctrl+Enter dentro del diálogo no envió el mensaje. En la captura de Privado la aguja cayó en el píxel 186 para una posición prevista de 186,79.

Compilación, lint y tipos pasaron. La suite final aprobó **6942 pruebas, con 14 omitidas**, en 440,83 s. Se comprobaron 22 archivos empaquetados, además del agente, la captura y el marcador del diagnóstico. El ejecutable respondió en el destino del acceso habitual y expuso «Corte del hilo: buscar y citar» en Conversaciones. El ZIP portátil contiene 149 archivos verificados, mide 153919922 bytes y su SHA-256 es `b52fbce4395b00ec1ea520246a42198c25610be550a1ddb6a3e64d57e8f99f5b`.

### 2026-11-29 — F38-RELIEVE-001 · Interacción tridimensional

Se verificó el renderer compilado en Electron con perfiles ficticios. En el anterior, Inicio tenía cero elementos en perspectiva o con matrices 3D al cabo de un segundo. En el nuevo, el cambio de cámara presentó 19 matrices distintas en 19 muestras. Se probaron clics sobre las tres superficies, giro por arrastre, recentrado, vista cenital y apertura de la ficha elegida. Se recorrieron ventanas de 320 a 1366 px y casos con sólo hilos, aprobación local pendiente, fallo y muestra parcial de 100 registros. La bandeja permitió abrir el octavo hilo de esa muestra.

El fichero de conversaciones desplazó más de 20 px durante el arrastre normal y cero con movimiento reducido, y en ambos casos cambió la ficha al soltar. Se verificó apertura explícita, búsqueda, archivo y conservación del borrador. El mapa de visitas volvió dos pasos y permitió recorrer de nuevo ambos destinos sin perder el camino, a 390 y 1366 px. La cronología de Laboratorio mostró la diferencia entre primer texto y duración final, mantuvo «Sin dato» en ensayos antiguos y detuvo la reproducción al cambiar de pareja. Las pruebas de interfaz no emitieron peticiones externas ni ejecutaron modelos. La grabación de demostración se obtuvo de los fotogramas de Electron.

Pasaron lint, tipos y compilación. La suite completa terminó con **6926 pruebas aprobadas y 14 omitidas** en 610,43 s. Se compararon los 21 archivos del paquete de escritorio con la compilación y se comprobaron el agente, el componente de captura y el marcador de diagnóstico. El ejecutable instalado responde en el destino del acceso habitual. Se probaron la vista cenital y la apertura de una bandeja en la sesión del equipo. El portátil contiene 149 archivos verificados, 153908928 bytes y SHA-256 `952ae36a23ed4b67b8ef2876a5a4fbb0da3ba5ca4163023107d11879b84b0805`.

### 2026-11-29 — F38-PUESTO-001 · Mesa de trabajo y papelera en el hilo

En el renderer integrado de Electron, con cuentas y contenidos ficticios, se recorrieron Inicio, Explorar, Conversaciones, Trabajos, Laboratorio, Proyectos, Conexiones, Modelos, Registros, Ajustes y Privado a 390 y 1366 px. Se verificaron la vista previa y el salto de origen, las diferencias entre modelos de la misma fuente, el contexto de un incidente y el editor visible. En Privado, una búsqueda entre 32 mensajes llevó a la secuencia 4, conservó el borrador y mantuvo el compositor en las mismas coordenadas a 21 px. En la ventana de 390 × 844 el documento midió 844 px de alto.

La prueba de traslado cubrió contraseña incorrecta, elevación de acceso rápido, renovación mediante clave de recuperación, denegación por cuenta y error del servicio. Verificar la identidad mantuvo el hilo abierto. Sólo el botón final movió el identificador ficticio. Los ensayos de interfaz bloquearon las peticiones externas. Se compararon 21 archivos del paquete con la compilación además del agente, el componente de captura nativo y el marcador de diagnóstico.

`npm run lint`, `npm run typecheck` y `npm run build` terminaron correctamente. La primera pasada de Vitest tuvo un timeout en job-runner-agentic.test.ts y un error al limpiar su carpeta temporal. La repetición íntegra, con cuatro procesos y los mismos plazos, terminó con **6895 pruebas aprobadas y 14 omitidas** en 427,94 s. La instalación se comprobó abriendo la identificación dentro del hilo y cancelándola. El archivo portátil contiene 149 entradas verificadas, 153887945 bytes y SHA-256 `4957e6bb160ae08074be7f5b1d6e5edaf39477b3848a201347c89bf140ccdc12`.

### 2026-11-29 — F38-FLUJO-001 · Exploración, lectura y recortes

Resultado final de lint, tipos y compilación correcto. La suite completa aprobó 6860 pruebas en 345 archivos, con 14 pruebas omitidas y un archivo omitido. Se compararon los 22 archivos de la aplicación empaquetada con el resultado de compilación y se verificaron el agente, los binarios nativos y el marcador de diagnóstico. El acceso del menú Inicio coincide con el ejecutable en marcha y su ventana muestra los controles nuevos. Se comprobaron los CRC de los 149 archivos del ZIP. Tamaño de 153866067 bytes y SHA-256 `4e716ed42f7d7aca6cf28a113d69dbbe6a9c5455f01a842432f03777e6ed1e88`.

Se recorrieron las once secciones desde Explorar en Electron a 390 y 1366 píxeles. Se verificaron el foco de búsqueda, atrás y adelante, la entrada a Archivadas con registros y vacía, la puerta de la papelera con la bóveda cerrada y la acción nueva tarea. La carta se probó con seis tramos de actividad, selección de cada una de 18 estaciones en ventana estrecha, cambio de proyecto y movimiento reducido. Se grabaron las transiciones con un perfil de ensayo.

En Conversaciones se encontraron dos respuestas por la misma frase. Se recortó parte de la primera y la segunda entera, se invirtió el orden, se volvió a una pregunta anterior a la última y se preparó un mensaje con las dos atribuciones y el borrador previo. La retirada de una fuente bloqueó la preparación. Se comprobó el resaltado literal de expresiones compartidas y su retirada al desaparecer la segunda fuente. No se enviaron esos mensajes. En Privado se probó un hilo de 52 turnos. El editor siguió visible a 390 × 700 y 1366 × 850, Ctrl+Intro desde arriba llevó a la respuesta simulada y bloquear la bóveda eliminó los borradores. Se usaron datos ficticios y el tráfico HTTP se bloqueó durante los ensayos.

### 2026-11-29 — F38-MESA-001 · Escritorio reconstruido

Con la aplicación compilada y perfiles de ensayo aislados se recorrieron las once secciones a 390 y 1366 píxeles en Electron. Se comprobaron el retorno al hilo exacto, archivar y restaurar sin perder la lectura, cancelar el traslado a la papelera, buscar secciones con el teclado y devolver el foco con Escape. En ambos tamaños el atlas abrió el trabajo de la estación seleccionada. El cuaderno mostró el recuento por archivo, los binarios y las incidencias reales de la muestra. El lector alternó entre dos respuestas del mismo turno y entre las preguntas del hilo.

Los ensayos de catálogo cubrieron dos orígenes con el mismo ID, selección fuera del filtro y fallo de refresco. En Laboratorio se comprobó la correspondencia exacta entre las mediciones y el par elegido. En Privado se probaron el archivo de un hilo, el borrador al navegar y su retirada al bloquear. También se sustituyó la cuenta antes de que terminara una lectura de la cuenta anterior. No se utilizaron conversaciones personales ni se ejecutaron modelos para estas comprobaciones.

El empaquetado se repitió al finalizar la compilación porque una primera preparación coincidió con la sustitución de un recurso generado. Se compararon los 23 archivos de código y recursos de la aplicación empaquetada con la compilación final, además del agente, los binarios nativos y el marcador r7. El ZIP contiene 149 archivos y se comprobaron todos los CRC. Tamaño de 154004271 bytes y SHA-256 `b4a6fd5f8d8f93a6ac7e7194928c73bd9365e9017330cb3dddbb429402875871`. La ventana que abrió el ejecutable del acceso de Windows respondió y su árbol de accesibilidad mostró la nueva portada, el atlas y el buscador.

Pasaron `npm run lint`, `npm run typecheck`, `npm test` y `npm run build`. Con el empaquetado en paralelo, el ensayo de sincronización de 22 conversaciones, una de ellas con 450 turnos, agotó su plazo de 20 segundos. Se repitió la suite con el mismo plazo y los mismos casos una vez terminado el paquete. Esa comprobación pasó en 8325 ms. En la última ejecución pasaron 6824 pruebas y se omitieron 14, con 337 archivos aprobados y uno omitido.

### 2026-11-29 — F38-HISTORIAL-001 · Entrega de escritorio

Pasaron `npm run lint`, `npm run typecheck` (incluidas pruebas), `npm test` y `npm run build`. La ejecución final de Vitest registró 6777 pruebas aprobadas y 14 omitidas, en 328 archivos aprobados y uno omitido. La prueba con el proceso real de Electron comprobó la interfaz en ventanas de 390 y 1366 píxeles con datos sintéticos. Se verificaron búsqueda, carpetas visibles, traslado, apertura exclusiva de la papelera, vencimiento, restauración, exportación opcional de PDF/ZIP y botón para localizar el trabajo recuperado.

Se compararon 22 archivos del paquete con el resultado de compilación, además de agente, captura nativa y marcador r7. El ZIP de Windows x64 contiene 149 archivos. Se leyeron todas sus entradas y se validaron los CRC. Tamaño de 153814739 bytes y SHA-256 `f7bb7233233420ceb829f7e5b981cdb94685bd1f47a95e6e7900d6067a1ca24b`. El acceso del menú Inicio se leyó después de actualizarlo. Las comprobaciones de producción y del entorno aislado se detallan a continuación.


### 2026-11-29 — Recuperación de archivos y caducidad de la papelera

Cloudflare sirve la versión `4c8c9ad7-11ec-40e4-8853-f4a21b940ab9`
de `luxy-gateway` al 100 %. La comprobación pública obtuvo 200 en
`/health`, 410 en el antiguo borrado permanente y 401 en las quince rutas
protegidas probadas sin credenciales. Coincidieron los catorce bindings, la
configuración de ejecución y el cron de un minuto con la versión anterior.

El ensayo positivo ejecutó el JavaScript recuperado de producción en
`workerd`, mediante Miniflare. Se cargaron las migraciones del producto en
PostgreSQL aislado con PGlite. Un adaptador local reprodujo las peticiones
HTTP de PostgREST y Storage, guardó los objetos como archivos temporales y
registró su tamaño en la tabla de Storage del ensayo. Se crearon dos cuentas
de prueba y se vinculó la primera como propietaria de esa base aislada.

- Un archivo sintético de 4.194.427 bytes se cifró mediante `@luxy/vault-crypto`
  en dos fragmentos. Un commit prematuro y una subida con la huella incorrecta
  obtuvieron 409. Reenviar los fragmentos correctos permitió completar el
  commit y recuperar el mismo recibo. Entre sus fechas mediaban 168 horas.
- Una segunda cuenta obtuvo 403 al preparar o leer el elemento. Tras retirar
  una conversación, el feed anunció el cambio y la descarga habitual de su
  medio obtuvo 404. Una prueba de restauración incorrecta obtuvo 403.
- La cuenta propietaria descargó y descifró ambos fragmentos. El contenido
  recuperado coincidió byte por byte. Después de restaurar, el medio y el
  registro de la conversación volvieron a estar disponibles. El cron retiró
  los fragmentos de la papelera y conservó el medio activo.
- Un segundo ciclo adelantó ocho días las fechas de la copia dentro del
  ensayo. Las peticiones de lectura del manifiesto y del fragmento obtuvieron
  410 antes del cron. Tras ejecutar el cron del Worker, el feed anunció la
  purga y se comprobó la desaparición de los archivos y de sus referencias.

- La ampliación de memoria sincronizada incluyó dos retiradas de memoria del
  mismo hilo, un turno recibido con retraso y una memoria nueva. Restaurar
  primero la más reciente y después la primera recuperó cada sobre en su
  turno, conservó la memoria nueva y dejó intactos todos los mensajes. El
  feed anterior siguió entregando cambios de conversaciones y medios.

En la versión inicial pasaron 359 pruebas de gateway y aprobaciones del
agente. Al incluir la memoria se repitió la batería entera del gateway, con
325 pruebas aprobadas, y pasaron las 34 pruebas de descarte local de trabajos
y presentación del estado de sincronización.
La comprobación positiva de almacenamiento, recuperación y purga se realizó
en el entorno aislado. En producción se comprobó la identidad y la
disponibilidad del despliegue sin utilizar una sesión ni contenido personales.

El ensayo histórico de 720p con `node apps/desktop/diagnostics/direct-udp/verify.mjs --motion-local --wgc --r4` pasó con su generador y su lectura originales. Se repitió `npm.cmd run check` tras integrar el ajuste del banco histórico. El proceso completo terminó con código 0, con 6716 pruebas superadas y 14 omitidas (314 archivos superados y uno omitido). La referencia histórica se conserva para facilitar comparaciones. Este ensayo es independiente del umbral estricto de r7.

### 2026-11-27 — F8-REMOTE-001.8 — ZIP de ensayo para ambos Windows

`scripts/package-remote-diagnostics.ps1 -DateStamp 20261127 -Revision 7` terminó con código 0. El ZIP de Windows x64 ocupa 148.876.831 bytes y su SHA-256 es `6f2f94e92667ee2e82375695ee40cfac2d701b0e2c416b081fa14ce312f46d1a`. El empaquetador comparó los binarios y recursos de vídeo y del visor con los compilados y leyó todas las entradas del ZIP. Se verificó el hash por segunda vez antes de abrirlo.

Con el ejecutable y el ASAR extraídos del ZIP y un perfil aislado, se ejecutaron las funciones de apertura que usa el producto. La ventana del patrón cargó sus recursos, presentó el contador y la firma correctos a 1920 × 1080 y se cerró con Esc. La ventana del visor cargó el formulario y el preload del paquete. El botón de medida pidió esperar a la imagen al pulsarlo sin vídeo. La prueba no arrancó el agente personal. La conexión real, la aceptación local del permiso de Windows, el borde y la fluidez en dos equipos quedan en LA-094.

### 2026-11-27 — F8-REMOTE-001.8.4.1 — rendimiento de la ruta de vídeo y control de regresiones

`npm.cmd run check` terminó con código 0, con lint, tipos, pruebas y compilación. Pasaron 6716 pruebas y se omitieron 14 (314 archivos superados y uno omitido). El auxiliar superó el verificador nativo de ventana propia y pasaron las 80 pruebas focales del transporte de vídeo. Tres mutaciones independientes hicieron fallar sus pruebas al suprimir la revalidación justo antes de entregar la textura, la invalidación de una lectura tardía del monitor anterior o el consumo de la confirmación para repetir una imagen. Restaurados los controles, pasaron los cuatro ensayos focales de main y los once del preload. Ocho pruebas del patrón y del medidor pasaron. Omitir la comprobación de su firma o contar fotogramas repetidos hizo fallar sus pruebas.

`node apps/desktop/diagnostics/direct-udp/verify.mjs --motion-local --wgc --visible --require-1080p60` terminó con código 1 por cadencia insuficiente. Con la pantalla de 144 Hz del portátil, una ventana sintética, WGC, dos pares WebRTC y el visor visible, VP8 automático presentó 358 imágenes distintas en 8,001 s (44,7/s) a 1920 × 1080. La fuente dibujó 465 cambios, WGC entregó 409 texturas, el codificador envió 376 imágenes y el visor decodificó 375. La primera imagen tardó 764 ms. En la mejor toma con `--prefer-h264` se presentaron 412 imágenes distintas en 8,001 s (51,5/s). La velocidad de la fuente también varió. LA-094 mide diez segundos en dos equipos separados. Sigue abierta la meta de 60 imágenes distintas/s.

### 2026-11-27 — F8-REMOTE-001.8.5 — permiso de Windows y paquete de captura

`node apps/desktop/native/windows-capture/verify.mjs` pasó con la ventana sintética. El auxiliar ordinario sin identidad respondió con el código 20, y el inspector sin paquete registrado devolvió 10. En una compilación de prueba aislada, tres mutaciones (ignorar la denegación, conservar el borde, omitir la lectura de la propiedad tras solicitarlo) hicieron fallar el ensayo nativo con código 5. El control inicial y la restauración devolvieron 0. Cinco pruebas del anfitrión con `vitest run apps/desktop/src/main/remote-host/borderless-host.test.ts` pasaron. En el portátil, el alias privado de una aplicación de consola MSIX instalada conservó identidad, PID, los 256 valores de un byte por stdin/stdout y el código de salida. Falta instalar el capturador de Luxy, aceptar el diálogo de Windows y observar ambos escritorios de LA-094.

### 2026-11-27 — F8-REMOTE-001.8.3 — canal de archivos

`vitest run` de nueve suites focales: 239 pruebas superadas. En `remote-file-webrtc.test.ts`, dos procesos de presentación de Electron, el puente IPC y dos pares WebRTC locales usaron carpetas temporales. Con `LUXY_FILE_BOUNDARY=1`, el visor recibió 268.435.456 bytes, y el anfitrión 498.017 bytes. Ambos archivos dieron el mismo SHA-256 que sus respectivos originales. En el volumen NTFS se comprobaron el nombre, la marca de zona, la publicación sin sobreescritura y la limpieza tras corte. Mutaciones detectadas al retirar consentimiento, verificación de SHA y tamaño, posición, nombre, permiso por sentido, limitación de la entrada y limpieza. LA-094 conserva la prueba física.

### 2026-11-27 — F8-REMOTE-001.8.1 y .8.2 — visor y entrada de prueba

Con Electron 43.2.0, un perfil aislado y los componentes de Vite, la ventana mostró el formulario, conservó la clave no exportable al reabrir y bloqueó nuevas ventanas y la navegación externa. Con un campo sintético se comprobaron clic, arrastre, rueda, escritura, Ctrl+V como pulsación y liberación por F6. Vitest pasó 265 pruebas de 16 archivos. Cuatro mutaciones aisladas de las guardas de ventana, cambio de gateway, solo vista y liberación por F6 ocasionaron cinco fallos en el lote de 51 pruebas. Pendiente la ejecución en los equipos de Daniel.

### 2026-11-27 — LA-092/093 — conexión entre casa y el portátil con r6 y observación del vídeo

Daniel confirmó que la conexión funciona y que ve el vídeo mejor que antes. Al compararlo con Chrome Remote Desktop, apreció en este último mayor fluidez y dejó abierta la comparación de calidad de imagen. En el portátil se comprobó el proceso `Luxy.exe` de la carpeta r6. El último estado comunicado del router era con la redirección retirada. En casa queda sin verificar la versión exacta del anfitrión. Tampoco se registraron estadísticas del par ICE elegido, de la resolución recibida o de los fps en estas redes. LA-093 queda abierta para confirmar el corte desde casa y la vuelta del visor al estado inicial. LA-092 queda abierta para las lecturas de fps con movimiento. Daniel observó una franja amarilla al abrir Luxy mientras miraba el PC de casa mediante Chrome Remote Desktop. R6 conserva el indicador de captura de Windows. Daniel confirmó que la franja aparece exclusivamente al conectar los dos equipos con Luxy. La correlación que observa en casa concuerda con el borde que dibuja Windows Graphics Capture. La comprobación funcional del botón **Cortar** se registra por separado.

`npm.cmd run check` completó lint, tipos, pruebas y compilación. Pasaron 6646 pruebas, se omitieron 14 y hubo 305 archivos de pruebas (304 superados y 1 omitido).

### 2026-11-27 — F8-REMOTE-001.5.4 — conexión directa automática

- `node apps/desktop/diagnostics/direct-udp/verify.mjs --bilateral-local`. En el portátil, dos Chromium 150 y dos routers simulados usaron exclusivamente tráfico local y una imagen sintética. Se pasó cada candidata UDP por la clase que usa el producto en ambos extremos y por el validador de la señalización de Luxy. El simulador sustituyó las direcciones por direcciones locales aisladas y conservó el puerto real de Chromium y los metadatos de la línea de medios. En un extremo la dirección observada llegó primero y en el otro llegó primero la candidata. La primera entrada fue descartada hasta que el equipo remoto envió su propia comprobación.
- Cuando ambos routers conservaron los puertos, cada extremo seleccionó el destino UDP correspondiente al otro. Se recibieron un mensaje y los píxeles esperados de un fotograma de 160 × 96. Cuando cambiaron los dos puertos, ambos intentaron los destinos publicados, los paquetes llegaron a los puertos equivocados y faltaron ruta, mensaje e imagen. Ambos escenarios terminaron con cero peticiones web y cero permisos solicitados.
- `node apps/desktop/diagnostics/direct-udp/verify.mjs --stun-local`. Un observador UDP local descubrió un puerto traducido diferente. El control con un puerto erróneo quedó sin ruta. Con el puerto observado se verificaron tráfico bilateral, mensaje, fotograma y corte. Este observador pertenece al banco de pruebas. En el mismo portátil pasó también el ensayo anterior de puerto fijo al ejecutar el comando sin opciones.
- Entre las redes reales queda por ejecutar LA-093. R6 conserva la negociación de los candidatos IPv4 e IPv6 nativos que aporte WebRTC. La prueba de dos NAT se hizo en IPv4. LA-080 contabilizó cero IPv6 globales preferidas en la interfaz de casa. La conexión física por IPv6 y la compatibilidad de este recorrido en móviles siguen sin comprobar.

#### Comprobación integral y paquete r6

- `npm.cmd run check` terminó con código 0. Pasaron lint, comprobación de tipos, pruebas y compilación. Vitest registró 6646 pruebas superadas y 14 omitidas en 305 archivos (304 superados y uno omitido). Las omisiones corresponden a proveedores en vivo (12), `executor` (1) y `confine` (1).
- En las pruebas por retirada, adelantar el fin de candidatos hizo fallar las comprobaciones de orden, enviar sin volver a comprobar el permiso falló tras la revocación y recuperar la preferencia antigua reactivó indebidamente el puerto fijo. Retirar la comprobación de plataforma atribuyó la IPv4 del portátil a cinco casos de visor móvil o plataforma desconocida. Las pruebas pasaron con los controles restituidos.
- `scripts/package-remote-diagnostics.ps1 -DateStamp 20261127 -Revision 6` produjo `Luxy-Remote-Diagnostico-Windows-x64-20261127-r6.zip` (148835227 bytes). SHA-256 `9a84bf88dd391bfb03589e05275fed9d0a1831d0386b6d1002fae89ad8ef5869`. Se verificaron las 147 entradas y los 1473 archivos del ASAR y su directorio desempaquetado. El servidor del visor del ZIP funcionó en loopback con un observador simulado y rechazó orígenes y enlaces no autorizados. LA-093 sigue pendiente entre el PC de casa y el portátil.

### 2026-11-27 — F8-REMOTE-001.4.2.4 — fluidez del vídeo r5

#### Mediciones de laboratorio de r5

Se distinguen la frecuencia de lectura del capturador y la frecuencia de presentación en el visor. El límite de 30 solicitudes por segundo del host es un límite de trabajo. La cifra que muestra el visor se calcula a partir de los fotogramas de vídeo presentados en el intervalo.

Windows x64, en el mismo portátil. Dos extremos Electron negociaron WebRTC y seleccionaron un par UDP que pertenecía al propio equipo. La fuente fue una ventana de ensayo de 1920 × 1080 en movimiento. El auxiliar de Windows capturó sólo esa ventana y pasó por el lector, IPC, control de permiso y de monitor, renderer y emisor de producción. El visor presentó vídeo AV1 de 1280 × 720. Se leyó el marcador dibujado en los píxeles recibidos durante ocho segundos por sesión para contar cambios distintos. No se grabó la pantalla.

- R4 (`a183d02`), dos sesiones. Se presentaron 71 y 73 fotogramas distintos (8,9 y 9,1 fps). La mediana entre imágenes distintas fue de 117 ms y el percentil 95, de 133 ms. La indicación del visor r5 al recibir estos vídeos osciló entre 8 y 9 fps.
- En r5 se presentaron 206, 194 y 211 fotogramas distintos en las tres sesiones (25,7, 24,2 y 26,4 fps). El percentil 95 del intervalo entre imágenes distintas fue de 50, 67 y 50 ms. La primera imagen se presentó a los 559, 670 y 571 ms. El contador del visor indicó entre 22 y 28 fps en sus intervalos de dos segundos. Estas medidas corresponden a la prueba en un solo ordenador. La mediana entre imágenes distintas fue de 33 ms en las tres sesiones. No hubo marcadores repetidos o inválidos en las muestras. La primera imagen con r4 se presentó a los 565 y 532 ms.
- Comandos ejecutados en la raíz: `node apps/desktop/diagnostics/direct-udp/verify.mjs --motion-local --wgc --r4` y `node apps/desktop/diagnostics/direct-udp/verify.mjs --motion-local --wgc`. El primero toma de Git las fuentes de captura de r4 y utiliza la misma ventana de prueba que r5.
- Verificación por retirada. Sin el límite de plazo entre lecturas en el proceso principal falló la prueba de cadencia. Sin descontar el tiempo de lectura en el renderer, la prueba de movimiento obtuvo 20 fotogramas donde esperaba 30. Sin la revalidación durante una copia GPU pendiente falló el ensayo nativo. Las tres pruebas volvieron a pasar al restituir cada protección.

#### Comprobación integral y paquete r5

- `npm.cmd run check` completó lint, comprobación de tipos, Vitest y compilación de los espacios de trabajo. Pasaron 6629 pruebas y se omitieron 14 (6643 en 305 archivos, 304 con pruebas superadas y uno omitido). Las omitidas corresponden a los proveedores en vivo (12) y a dos casos de `executor` y `confine`.

La comprobación física está en LA-092. El experimento entre los dos Windows se registra por separado de las medidas locales.

- `node apps/desktop/native/windows-capture/verify.mjs` pasó con la selección de la ventana de prueba, repintado y fotograma inmóvil, revocación durante una copia pendiente, cierre de la tubería e inactividad. El ejecutable de producción rechazó los argumentos de prueba. También pasó el ensayo previo `node apps/desktop/diagnostics/direct-udp/verify.mjs --bilateral-local`.
- `scripts/package-remote-diagnostics.ps1 -DateStamp 20261127 -Revision 5` produjo `Luxy-Remote-Diagnostico-Windows-x64-20261127-r5.zip` (148832483 bytes, 147 entradas). SHA-256 `e07c0a1d0b446126561a173998ac217554016ad44f09cffe7a79a5cb9718ec76`. Se verificaron los archivos del ZIP. En comparación con r4, los módulos empaquetados de Trabajos, Conversaciones y Privado son idénticos. Se comprobó la correspondencia del hash de integridad de Luxy.exe con el ASAR de ambas versiones.

### 2026-11-27 — LA-089/091 — primera imagen y movimiento entre redes en solo vista

- Daniel confirmó el éxito en un intento posterior al de las 13:22:37. La imagen aportada muestra el escritorio del PC de casa en el visor del portátil, el estado «Conectado en modo de visualización» y el monitor 24GM77. Las 13:27 corresponden al reloj visible en la captura. No se midió el instante de inicio ni el tiempo hasta el primer fotograma. Daniel movió una ventana en casa y confirmó que el visor reflejó el movimiento. Consideró mejorable la calidad. No se aportaron mediciones de resolución, fotogramas por segundo ni caudal.
- El portátil y el PC de casa permanecían en redes distintas. R4 transporta el vídeo directamente entre los equipos. En el escritorio de casa se ve la lista de Vodafone Station con la regla `Luxy-prueba` activa, protocolo UDP, puertos externo e interno 49352. El diagnóstico del par seleccionado de esta sesión sigue pendiente. La regla visible acredita su configuración durante el ensayo exitoso. El uso efectivo de ese puerto y el estado de la regla en el intento anterior de las 13:22:37 permanecen indeterminados.
- Daniel comunicó que retiró la regla temporal mientras seguía abierta la misma sesión y que ésta continuó activa. El corte en casa y la vuelta del visor al estado inicial quedaron pendientes. La continuidad observada no acredita una negociación nueva entre las dos redes con la regla retirada. La prueba de segundo monitor y entrada por ratón y teclado quedan en LA-081. El acceso desde bloqueo o tras un reinicio y el descubrimiento automático sin regla conservan sus criterios propios.

**Control local adicional de selección de ruta.** En dos ventanas de Chromium con perfiles de prueba se anunciaron A y B, en ese orden, con la misma IPv4 de loopback y puertos distintos. Ambos recibieron comprobaciones. Al retrasar 3,2 s la respuesta de A, los dos extremos seleccionaron B, llegó un mensaje y se presentó el patrón de vídeo antes de habilitar A. La comprobación inversa seleccionó A cuando B respondía tarde. En una repetición se cotejó también la transacción de respuesta del puerto demorado. Se verificó la selección por las estadísticas de ambos extremos. Este ensayo de ICE usa dos candidatos ya conocidos; el descubrimiento automático entre las redes reales sigue pendiente.

### 2026-11-27 — LA-089/091 — intento físico de las 13:22:37 con estado de redirección desconocido

- Daniel comunicó primero que había redirigido el puerto y luego que quizá no llegó a aplicar los cambios en el router. Quedaron sin confirmar la creación de la regla, su activación durante la sesión y su retirada.
- En el visor, desde la solicitud, se recibió la autorización a +3.978 ms y se autenticó la oferta a +4.751 ms. Se anunció una pista de vídeo a +4.755 ms. El gateway confirmó la respuesta a +4.784 ms. A +4.805 ms se aplicó el primer candidato del anfitrión. El visor pasó a comprobar rutas a +4.806 ms y registró la interrupción WebRTC a +19.829 ms. No se registraron un par seleccionado ni la presentación de un primer fotograma.
- En el host, desde la aceptación de las 13:22:37, `direct_ipv4_port_ready` a +398 ms, captura adquirida a +740 ms, oferta enviada a +790 ms y `direct_ipv4_candidate_sent` a +817 ms. Se verificó la respuesta y se pidió la entrega al proceso de captura a +833 ms. El host recibió la señalización ICE del visor a +856 ms y registró `viewer_ended` a +15.899 ms.
- En el visor transcurrieron 15.023 ms entre el comienzo de comprobación ICE y la interrupción, frente a 15.007 ms en el intento de las 12:43:28. Son intervalos medidos en cada traza del visor. Con el estado desconocido del router en la segunda sesión, la comparación no permite determinar el efecto de activar una redirección. Las trazas tampoco determinan qué puertos probó ICE ni si llegaron datagramas al PC. Queda pendiente la lectura de la lista y, si está la regla temporal, confirmar su retirada.

### 2026-11-27 — F8-REMOTE-001.5.3 — candidatos bilaterales con filtros de entrada

- `node apps/desktop/diagnostics/direct-udp/verify.mjs --bilateral-local` arranca dos instancias WebRTC con perfiles locales de ensayo. El banco representa los dos routers en direcciones de loopback y proporciona a cada extremo la dirección exterior del otro. El puerto propuesto procede del candidato UDP local de Chromium. El intercambio de esas direcciones simula el trabajo del gateway. No se consulta un servicio público, no se toca el router doméstico ni se envían imágenes de la pantalla real.
- La primera comprobación entrante fue descartada. Tras comprobar que ambos peers enviaron tráfico hacia el otro, con los dos puertos conservados se seleccionaron los extremos esperados en ambos lados, llegó un mensaje y se verificaron píxeles rojos y verdes de un fotograma de 160 × 96. En sesiones nuevas con ambos puertos traducidos, las comprobaciones llegaron a dos puertos equivocados y se observó ausencia de conexión, datos y vídeo. Se modelaron filtros que abren el paso al enviar a ese destino. La combinación de redes de Daniel queda por probar. Los tres modos del banco se ejecutan desde la raíz del repositorio.
- En la repetición independiente llegó la imagen antes de que la lectura puntual de estadísticas confirmara el par del anfitrión. Se corrigió el ensayo para esperar y verificar ambos pares dentro del plazo. Se comprobaron, por extremo, el protocolo, el puerto local y el destino seleccionado. Pasaron doce repeticiones consecutivas y una repetición independiente. También pasaron los modos de puerto fijo y de observador STUN. `npm.cmd run check` terminó correctamente con 6.626 pruebas aprobadas y 14 omitidas.

### 2026-11-27 — F8-REMOTE-001.5.2 — puerto UDP traducido y primer fotograma

- Desde la raíz, `node apps/desktop/diagnostics/direct-udp/verify.mjs --stun-local` ejecuta dos peers de Electron con una imagen sintética en el portátil. Oferta y respuesta se autentican. Un traductor local simula el mapeo del router. Un observador STUN devuelve al cliente ICE el puerto de origen real del datagrama mediante `XOR-MAPPED-ADDRESS`. El observador sólo atiende peticiones Binding. Los medios pasan por el traductor que representa el router.
- Con sólo oferta y respuesta, el visor no seleccionó par ni recibió imagen o datos. Al alterar únicamente el puerto del candidato y apuntarlo a un puerto reservado que descarta paquetes, se comprobaron al menos dos intentos ICE recibidos allí y ninguna ruta, dato ni imagen. Con el candidato original descubierto por Chromium, `getStats()` confirmó la IP y el puerto observados, el protocolo UDP y el tipo remoto `srflx`. El anfitrión aprendió el candidato del visor al recibir sus comprobaciones. Se recibió un mensaje, se distinguieron los dos colores del vídeo de 160 × 96 y el visor observó el corte del anfitrión.
- Se mantuvo el ensayo de puerto fijo sin argumentos. El ensayo nuevo representa un mapeo independiente del destino. La asignación y el filtrado de los routers reales quedan por verificar. El anfitrión y el visor instalados siguen en r4. Los comandos no requieren el router, el gateway ni los perfiles de Daniel.
- `npm.cmd run check` pasó con 303 archivos y 6.626 pruebas aprobadas, 1 archivo y 14 pruebas omitidas. Se repitió el ensayo Electron y se ejecutaron las 67 pruebas de documentación tras actualizar los resultados.

### 2026-11-27 — LA-089/091 — segundo intento físico con puerto fijo a las 12:43:28

- Anfitrión, desde aceptar: Electron aceptó configurar UDP 49352 a +398 ms, se adquirió la pantalla a +742 ms, la oferta salió a +795 ms y el envío del candidato IPv4 adicional obtuvo acuse del gateway a +819 ms. A +835 ms se verificó la respuesta y se solicitó su entrega al proceso de captura. El host recibió señalización ICE del visor a +856 ms y su fin de sesión a +15.888 ms (`viewer_ended`).
- Portátil, desde solicitar: autorización a +4.684 ms, oferta autenticada a +5.461 ms, candidato del host aplicado a +5.513 ms, ICE comprobando rutas a +5.514 ms y cierre con «Se interrumpió la conexión WebRTC» a +20.521 ms. Transcurrieron 15.007 ms entre los dos últimos hitos. Daniel confirmó pantalla en negro todo el intento. El visor no registró un par confirmado ni primera imagen; la marca `rtcFailed` agrupa varios estados del navegador. El acuse de la candidata es de señalización y no mide la entrada de datagramas al PC. La causa concreta sigue sin determinar.
- Daniel consultó el router de casa y encontró vacía la lista de redirecciones de puertos. Queda confirmada la ausencia de una regla manual entrante para UDP 49352. Esto por sí solo no identifica la causa exacta de la interrupción. Daniel autorizó la prueba comparativa de LA-091 con una sola redirección UDP 49352 al mismo puerto en la IPv4 LAN actual del PC. Quedan pendientes el único intento **Solo ver**, su resultado y la confirmación de retirada. Continúa la investigación de la conexión directa automática.
- `npm.cmd run check` pasó con 303 archivos aprobados y 1 omitido, 6.626 pruebas aprobadas y 14 omitidas.

### 2026-11-27 — LA-089 — intento de solo vista entre dos redes a las 12:33:43

- En casa, tiempos desde la aceptación: captura adquirida a +689 ms, oferta enviada a +1.165 ms, respuesta verificada y entrega al proceso de captura solicitada a +1.248 ms, señalización ICE del visor recibida a +1.277 ms. El host recibió el cierre del visor a +90.623 ms. El diagnóstico no confirma que el proceso de captura aplicara respuesta y candidato. En este intento no constan hitos del puerto fijo.
- En el portátil, tiempos desde la solicitud: autorización recibida a +10.403 ms, oferta autenticada a +11.562 ms, pista de vídeo anunciada a +11.571 ms, respuesta confirmada por el gateway a +11.612 ms y primer candidato del host aplicado a +11.646 ms. El plazo venció a +100.889 ms, 90.486 ms después de recibir autorización. El visor quedó esperando imagen. La pista negociada no acredita un fotograma recibido. Ningún registro confirma qué punto del trayecto impidió establecer la ruta ni que el firewall de casa sea la causa.
- Próxima comprobación en LA-089: activar sólo en el anfitrión la preferencia de UDP 49352 y repetir una vez con las mismas redes. `direct_ipv4_port_ready` acredita que Electron aceptó configurar el rango; `direct_ipv4_candidate_sent`, el envío de la candidata con acuse del gateway. El alcance se verifica en el visor con ruta seleccionada, primera imagen y movimiento visible. Los ajustes de red están en LA-091 y precisan autorización aparte.

- `npm.cmd run check` pasó en esta revisión documental con 303 archivos de pruebas aprobados, 1 omitido, 6.626 pruebas aprobadas y 14 omitidas. Se verificaron también las entradas de continuidad y sus finales CRLF.

### 2026-11-27 — F8-REMOTE-001.5.1 — puerto directo del anfitrión por IPv4

- `npm.cmd run check` pasó con 303 archivos de pruebas aprobados y 1 omitido, 6.626 pruebas pasadas y 14 omitidas. Pasaron ESLint, tipos, Vitest y la compilación. Las suites cubren habilitación local por gateway, caducidad del consentimiento, observación IPv4, candidatas WebRTC originales y adicionales, y los hitos del visor y del anfitrión.
- `node apps/desktop/diagnostics/direct-udp/verify.mjs` ejecutó dos peers en particiones de prueba de Electron 43.2.0, Chromium 150.0.7871.129. Hubo dos candidatas del anfitrión en UDP 49352. Hasta entregar la candidata, no se observó par seleccionado ni datos ni imagen. Tras entregarla, se comprobó el par por `selectedCandidatePairId`, la recepción de los colores de una imagen de 160 × 96 y de un mensaje, y el cierre del canal en el visor al cortar en el host. El ensayo usó el constructor de candidatas del producto y sustituyó únicamente la dirección pública por la del propio portátil antes de entregarla. Se registraron cero peticiones HTTP/WS y cero solicitudes de permisos. Sigue pendiente el cruce del router de casa.
- Verificación real por mutación. En el host, retirar cada una de seis barreras de validación de dirección, componente y puerto o de revalidación de permiso produjo al menos una prueba fallida. En las preferencias del puerto hubo 5 fallos al eliminar la comprobación de consentimiento inicial, y uno por cambio al retirar la revisión de consentimiento, el límite de respuesta o el rechazo de una redirección. En el visor, aceptar un par de reserva o no comparar el puerto produjo un fallo por mutante. En Electron, retirar el puerto fijo falló en `fixedPort` y omitir la entrega de la candidata falló en `selectedManualRoute`.
- El empaquetador verificó el ZIP completo de Windows x64 y sus ejecutables. `apps/desktop/release/Luxy-Remote-Diagnostico-20261127-r4/Luxy-Remote-Diagnostico-Windows-x64-20261127-r4.zip`, 148.831.928 bytes, SHA-256 `b522ed9454be63643a518008fa4a5937b463b7dec3e0ef500458fb77bef1d080`. LA-089/091 recogen la prueba física desde otra red. El mapeo y la regla de Windows precisan autorización aparte.
- Reinicio real en `DESKTOP-VM5J5GT`. Tras cancelar Daniel la conversación, r3 indicó «Nada en curso» y salió normalmente. R4 abrió el perfil existente. En Inicio se verificaron el agente en marcha y **Escritorio remoto → Controlar otro PC**. Se dejó ese panel visible sin solicitar una sesión.

### 2026-11-27 — F8-REMOTE-001.4.2.3 — captura continua, primera imagen y diagnóstico tras la oferta

- **Dos equipos físicos, revisión r2.** En LA-089, r2 adquirió la pantalla (+828 ms), obtuvo acuse de la oferta (+1.377 ms) y terminó (+95.627 ms). El portátil recibió la autorización y agotó el plazo de 100 s desde su solicitud. Daniel confirmó que eran dos redes diferentes. En este intento quedaron sin medir la respuesta, ICE y la recepción de vídeo.
- **Captura de Windows.** Se ejecutó `node apps/desktop/native/windows-capture/verify.mjs` con una ventana propia y colores conocidos. Una sola sesión WGC entregó los cambios y la pantalla inmóvil devolvió una indicación sin píxeles. Una ventana superpuesta ajena quedó excluida. El auxiliar terminó al dejar de recibir solicitudes durante cinco segundos. La recreación de la sesión en cada lectura y la retirada del vigilante de inactividad hicieron fallar sus pruebas respectivas. Pasaron las 83 pruebas dirigidas de captura, incluidos los límites de refresco y el descarte de la imagen tras corte, revocación o cambio de monitor.
- **Vídeo estático.** Dos peers reales de Electron/Chromium con señalización aislada negociaron después del primer dibujo. Antes de la corrección del repintado hubo canal de monitores e ICE conectado y 124 lecturas sin primer fotograma. Con la corrección, una sola imagen sintética de origen, la oferta demorada 1,5 s y el visor de producción bastaron para presentar el vídeo. Tras 24 lecturas, el receptor midió 1280 × 720 y los colores esperados. Se verificaron las firmas, el aviso de primer fotograma, el cierre de la pista y las lecturas denegadas antes del permiso y después del corte. Los dos extremos usaban el mismo portátil. El ensayo no necesitó infraestructura externa.
- **Negociación.** Pasaron las 93 pruebas del anfitrión y las 76 del visor. En el anfitrión se probó el acuse de oferta sin respuesta, la firma rechazada y el fin de candidatos sin una ruta nueva. El caso de fin de candidatos marcó dos rutas inexistentes antes de la corrección. En el visor, retirar el aviso de primer fotograma hizo fallar la prueba que distingue la pista recibida de la imagen presentada. Se probaron también ambos lados del plazo, la respuesta con acuse y los estados ICE. La traza del visor se conserva en la pestaña y la del anfitrión se limita a la distribución diagnóstica. En Chromium, el panel de diagnóstico con 14 hitos se pudo desplegar a 360 y 1040 píxeles de ancho tras el vencimiento simulado. No se generaron solicitudes externas.
- **Paquete y arranque.** Se verificaron las 147 entradas del ZIP r3 y los 17 archivos compilados relevantes de la copia extraída. El ZIP x64 del 27/11 ocupa 148.829.033 bytes, con SHA-256 `384d99e1e62a8d93caa92cf6af5a4f2175a037fb6496bb88726a479b96e4a755`. Se confirmó el arranque del ejecutable r3 en el portátil con el perfil existente, su agente en marcha, el botón de Remote y las tres secciones de Studio. En el visor de la copia abierta figuraba el emparejamiento de casa.
- **Suite completa.** `npm run check` terminó con código 0. La repetición con las fuentes finales dio 301 archivos de pruebas aprobados, uno omitido, 6.539 pruebas pasadas y 14 omitidas. ESLint, comprobación de tipos y compilación terminaron con éxito. `git diff --check` pasó.

### 2026-11-27 — F38-LISTA-MODELOS-003 — elección conservada fuera de la lista

Antes de corregir el selector, las dos variantes de la prueba React de `provider-catalog.test.ts` recibían «Buscar entre 49 modelos» al pasar 48 modelos y una elección externa. Tras el cambio, la prueba focal de ese archivo, `model-picker.test.ts` y `model-picker-usage.test.ts` pasó las 41 pruebas en 1,63 s. Se comprueban el valor seleccionado, su etiqueta durante la carga, el total buscable y el cambio de cero a una coincidencia al incorporar el modelo. Después, `npm run check` terminó con código 0 (ESLint, tipos, suite completa y compilación).

### 2026-11-27 — F38-LISTA-MODELOS-002 — paridad del catálogo de chats y trabajos

El primer `npm run typecheck` señaló cadenas sin validar en la lista del agente y la posibilidad de un proveedor vacío en los formularios. La repetición pasó tras comprobar los ids con el esquema de Studio y descartar el destino vacío. La primera prueba focal pasó en cinco archivos (54 pruebas en 3,54 s). La segunda incluyó el renderizado React, los refrescos del puente y el enlace de las continuaciones (7 archivos, 62 pruebas en 2,89 s). El primer `npm run check` completó ESLint, los tipos de producción y pruebas, Vitest (301 archivos y 6.519 pruebas en verde, un archivo y 14 pruebas omitidos; 154,36 s) y la compilación de todos los espacios de trabajo.

Tras enlazar los proveedores con el estado vivo del agente y cubrir la retirada de una elección en Privado, la repetición final de `npm run check` terminó con código 0. Pasaron ESLint, la comprobación de tipos con sus pruebas, Vitest (301 archivos con 6.520 pruebas en verde, un archivo y 14 pruebas omitidos, 173,27 s) y el build de todos los espacios de trabajo. El selector reconstruido se abre con `start-luxy.bat` desde esta copia.

Lectura local de los catálogos ya guardados y renderizado en memoria del selector React con las dos modalidades, una con entrada libre y la otra con elección del catálogo. Se compararon todos los valores de las opciones en el mismo orden, incluyendo el predeterminado. Las dos modalidades dieron los mismos modelos de chat: Mistral 46, Groq 4, Horde Cydonia 27, Bynara 61 y NanoGPT 646. Las fechas de las lecturas almacenadas son 04/09/2026 para Mistral, 24/09/2026 para Groq, Horde y Bynara, y 14/10/2026 para NanoGPT. No había archivo de catálogo para OVH Nemo ni Ollama. En esos dos casos se renderizaron el predeterminado, la entrada manual y el refresco. El ensayo no abrió una conversación privada, no inició el agente ni consultó las pasarelas. La interacción con el perfil habitual queda en LA-090.

### 2026-11-26 — F8-REMOTE-001.4.2.2 — captura Windows y vídeo entre dos peers de prueba

En LA-088 el PC de casa aceptó solo vista y terminó con `display_denied` a +322 ms. En Electron 43.2.0 la llamada a `getDisplayMedia` llegó como `media` con una lista vacía, antes del selector de pantalla. Se reprodujo la denegación en un perfil aislado. La revisión r2 usa un auxiliar Windows x64 para el monitor seleccionado. El renderer carece de permiso para adquirir medios.

**Adquisición nativa.** El ensayo explícito `node apps/desktop/native/windows-capture/verify.mjs` usa Windows Graphics Capture sobre una ventana creada por el propio comprobador. El lector TypeScript de producción recibió tres fotogramas de 166 × 96, de 63.744 bytes RGBA cada uno. Se comprobaron dos colores, el canal alfa y la exclusión de una segunda ventana verde superpuesta. La compilación distribuible rechaza el modo de ventana de prueba. La frontera por monitor físico del PC de casa sigue pendiente en LA-089.

**Codificación y transporte.** El renderer, preload, IPC y orquestación del anfitrión se probaron en Electron 43.2.0 y Chromium 150 con dos fuentes RGBA sintéticas. Un segundo peer en el mismo portátil recibió la pista y comprobó dos fotogramas decodificados a 1280 × 720 y otros dos a 320 × 180 tras el cambio de fuente. La misma pista siguió viva entre monitores y terminó al cortar. El receptor recibió un mensaje de monitores por el canal fiable `luxy-control`. Los extremos de la pareja ICE estaban asignados al mismo equipo. La prueba restringida inicialmente a 127/8 no obtuvo candidatos. El ensayo posterior utilizó las direcciones propias comprobadas, sin STUN, TURN, gateway ni peticiones HTTP/WS. La cámara de prueba, el micrófono de prueba, ambos juntos y las dos peticiones de captura directa fueron denegados. Antes de la autorización y después del corte, la lectura de fotogramas devolvió `null`.

La primera ejecución de `npm.cmd run check` dio un fallo en `native-video.test.ts` al comprobar que el codificador recibía las dos alturas. Cargó la clase antes del ajuste y la prueba después. Pasaron 6.509 pruebas y quedaron 14 omitidas. Con los archivos estabilizados pasaron las 30 pruebas del renderer, tanto en orden habitual como aleatorio. La segunda ejecución de `npm.cmd run check` completó ESLint, tipos, Vitest y la compilación de todos los espacios de trabajo con código 0. Pasaron 299 archivos y 6.510 pruebas. Se omitieron un archivo y 14 pruebas. La verificación focal de ESLint detectó importaciones de Node ausentes en el ejecutor nativo de pruebas recién incorporado y volvió a pasar tras añadirlas.

Se detectaron 30 mutaciones temporales: diez en la autorización/lector de main, diez en el renderer y diez en el auxiliar Windows. El auxiliar de prueba bloqueado antes de WGC terminó al recibir EOF y escribió cero bytes. Sin EOF actuó su temporizador independiente a los 5,11 segundos. Al retirar esa protección la prueba tuvo que terminar el proceso desde fuera. El ejecutable ordinario rechazó el modo de ventana sintética, las órdenes inválidas y la geometría inexistente. Las notificaciones y las condiciones de bloqueo se ensayaron con datos de prueba. La captura de un monitor real, el rendimiento del PC de casa y el corte físico conservan LA-089.

**Paquete Windows x64.** `scripts/package-remote-diagnostics.ps1 -DateStamp 20261126 -Revision 2` generó `Luxy-Remote-Diagnostico-Windows-x64-20261126-r2.zip`, de 148.824.935 bytes, SHA-256 `8d5066b938f05f57ba58c92cebd0496c79155c7bef404bea4a9e494a6fe2c89c`. Se cotejaron las 147 entradas, los 16 archivos compilados del ASAR, el agente externo y el auxiliar x64 `resources/native/windows-capture.exe`. El ejecutable distribuido ocupa 16.384 bytes y su SHA-256 es `56b0d8fdafcd3e2c1d4c2320d0b4aa5ac81fb7c98ee8ad63d321e66bcb178053`. La huella del ZIP inicial de LA-088 se conservó.

### 2026-11-26 — F8-REMOTE-001.4.2.1 — diagnóstico del arranque del anfitrión atendido

En LA-081, tres intentos de solo vista terminaron antes de conectarse. El último duró 355 ms desde la aceptación local hasta el fallo de transporte. La búsqueda del puerto del visor en WebRTC Internals dio 0/0. Estos datos dejan abierta la causa hasta repetir el intento en casa (LA-088).

El primer `npm.cmd run check` dio un fallo en la lectura de un informe en disco. Pasaron 6.484 pruebas y se omitieron 14. Bajo carga, la prueba leyó el primer hito mientras estaba pendiente la escritura del fallo. Se sustituyó el sondeo del disco por la espera explícita al escritor. La prueba del receptor espera también la escritura antes de leer desde una instancia nueva. La segunda ejecución de `npm.cmd run check` completó ESLint, tipos, Vitest y compilación con código 0. Pasaron 297 archivos y 6.485 pruebas. Quedaron omitidos un archivo y 14 pruebas.

Se retiraron o alteraron temporalmente 40 protecciones u observaciones. Las pruebas detectaron las 12 mutaciones de sesión, las 10 de captura y las 18 de persistencia y salida. Entre ellas se comprobaron la activación tras consentimiento, las listas cerradas de nombres, la conservación del primer fallo y la escritura final al salir.

El host probó el envío de aceptación fallido antes de pedir pantallas, el fallo de captura antes de producir oferta, la firma y envío de la oferta y el acuse del gateway. También probó el cierre del canal durante el envío y el rechazo posterior de su promesa. Pasaron 76 pruebas de sesión y 29 del receptor. La prueba de integración dio permiso de solo vista, abrió el informe desde el menú y recuperó el mismo resultado desde disco.

Con Electron 43.2.0 y Chromium 150.0.7871.129, un vídeo sintético de 160 × 90 produjo una oferta WebRTC y los cinco hitos de captura en la edición diagnóstica. La ruta ordinaria produjo una oferta y cero hitos de diagnóstico. Una captura denegada produjo `display_requested` y `display_denied`. El ensayo hizo cero solicitudes externas. Se comprobó por separado la entrada de diagnóstico en cinco menús nativos construidos en dos perfiles de prueba. La activación programática mostró el estado inicial y, tras un fallo sintético, el informe persistido. Queda el clic en la bandeja de Windows del PC de casa.

`scripts/package-remote-diagnostics.ps1 -DateStamp 20261126` compiló los espacios de trabajo y usó electron-builder con el destino `--win --x64 --dir --publish never`. El ZIP ocupa 148.813.710 bytes y su SHA-256 es `774ecfd99df8de2786861bbab5f07e8f0de179aedfe570a026ad0deed2d3ac4f`. Las 146 entradas coincidieron con la carpeta preparada y los 16 ficheros de `out/` del ASAR coincidieron con la compilación. Se verificaron los binarios AMD64 de Luxy y Koffi, el agente externo y el marcador de la copia de ensayo. El lector cargado desde ese ASAR recuperó el primer fallo después de una salida ordenada, con datos sintéticos.

### 2026-11-26 — F8-REMOTE-001.4.1.3 — submenú nativo de Luxy Remote en Windows

En el PC de casa se reprodujo el fallo dos veces. Un clic en «Luxy Remote…» cerró el menú sin mostrar opciones, incluso con Studio en primer plano. El código anterior abría un segundo menú flotante desde el primero. La revisión exacta del binario en ejecución quedó sin confirmar.

`npm.cmd run check` terminó con código 0 tras completar ESLint, tipos, Vitest y compilación. Pasaron 295 archivos y 6.419 pruebas. Se omitieron un archivo y 14 pruebas. Las cuatro pruebas de bandeja detectaron seis mutaciones en el gesto, la actualización de pares, los latidos, el doble clic y las dos rutas de posicionamiento. Las 76 pruebas focalizadas del receptor, alta y peticiones administrativas pasaron. Se detectaron por separado la reintroducción del segundo menú flotante y la retirada del diagnóstico cuando falta la configuración.

En Electron 43.2.0 para Windows se construyeron cuatro menús con el código real de la bandeja y el receptor, datos sintéticos y una bandeja de Electron simulada. Cada raíz nativa tuvo 13 elementos y «Luxy Remote» tuvo tipo submenú. Sin configuración aparecieron Historial y Estado. Con configuración aparecieron ocho acciones, incluida «Emparejar un aparato…». Con dos pares, sólo el activo figuró en «Recibir solicitudes de». El ensayo abrió cero ventanas y no mostró un menú en Explorer. La comprobación visual del nuevo paquete corresponde a LA-081.

El instalador NSIS x64 por usuario, `Luxy-Remote-Host-20261126.exe`, se generó con `electron-builder --win nsis --x64 --publish never` y ocupó 102.887.348 bytes. Su SHA-256 es `d1b9f1446241db717502e66d9838afeffa550c51dc6012973958d05ff940fd5a`. El `resources/app.asar` extraído del instalador coincide byte a byte con el de `win-unpacked` (SHA-256 `e9988223be8f5f01f1413f4a7430163547540c98dfc085d01071639ba746198e`). Sus 16 ficheros de `out/` coinciden con la compilación final.

### 2026-11-26 — F8-REMOTE-001.4.1.2 — abrir el visor desde Inicio

El primer `npm.cmd run check` se detuvo en ESLint por un `import()` usado como tipo en `remote-viewer.test.ts`. Se pasó a `import type`. El segundo `npm.cmd run check` terminó con código 0 y completó lint, tipos, pruebas y compilación. Vitest pasó 294 archivos y 6.415 pruebas. Se omitieron un archivo y 14 pruebas.

Las pruebas del visor y del servidor pasaron 87/87. Al cambiar de gateway en el mismo puerto, la pestaña previa recibió 409 y el segundo gateway recibió cero peticiones destinadas al primero. Pasaron 30/30 pruebas del lanzador y el servidor, y 102/102 de interfaz y contrato (los grupos incluyen pruebas compartidas). Al retirar protecciones por separado se detectaron las 8 mutaciones del visor/servidor, las 9 del lanzador y las 8 de interfaz y contrato. Se comprobaron, entre otros casos, doble clic, puerto ocupado, cambio de gateway durante la apertura y cierre de Luxy.

Se generó el instalador NSIS x64 con `electron-builder --win nsis --x64 --publish never` y Electron local 43.2.0. Se extrajo del instalador `resources/app.asar` y se cotejó con el de `win-unpacked`. Sus 16 archivos de `out/` coincidieron byte a byte con la compilación de la matriz. SHA-256 del instalador: `b0fa6515e190b6342a901a118083390b9b443f036770c5801583553cf430fd97`.

En Electron 43.2.0, con un perfil aislado, se invocó el botón «Controlar otro PC» del paquete desde un árbol React de prueba. El preload, el canal IPC y el servidor fueron los empaquetados. La llamada de apertura al sistema, simulada, recibió una vez `http://localhost:47831`. Inicio indicó «Visor abierto». Por HTTP se obtuvieron el formulario y los recursos JS (148.592 bytes) y CSS (1.994 bytes), ambos idénticos a los del ASAR. Se repitió sobre el ASAR definitivo de SHA-256 `14b765afa8d4c2007841508b1a6e46f041bafdec25ff0bebc8b7cb4766800e54`. La instalación en el perfil de Daniel, el navegador real y la conexión con el PC de casa se comprueban en LA-081.

### 2026-11-25 — LA-079 — gateway publicado y verificado en producción

Daniel confirmó que la cuenta de producción usa Workers Free. La API de Cloudflare confirmó el subdominio `danielux135`, el servicio `luxy-gateway` y la versión anterior `bc69f4e0-c988-4c3c-a176-38d242729f37`. Con Wrangler 4.114.0, `wrangler deploy --keep-vars` publicó los dos Durable Objects y mantuvo el cron `*/1 * * * *`. Una consulta posterior al historial de despliegues confirmó que la versión `0c463644-9986-4a0d-a337-dea60b40d313` recibía el 100 % del tráfico.

`node scripts/check-remote-gateway.mjs https://luxy-gateway.danielux135.workers.dev` terminó con código 0. `GET /health` devolvió HTTP 200 con `service=luxy-gateway`, `status=ok`, `configured=true`, `remote.signaling=true` y `remote.enrollment=true`. Los tres POST con `{}` sin firma a `/api/remote/signaling/ticket`, `/api/remote/enrollment/mailbox` y `/api/remote/admin/requests` devolvieron HTTP 400 con `error.code=malformed`.

Las huellas SHA-256 del host Windows x64 y del visor coincidieron con `SHA256.txt` en el portátil. La comprobación de una sesión con un par real corresponde a LA-081.

El comando `npm.cmd run check` terminó con código 0. Pasaron 291 archivos y 6.384 pruebas. Se omitieron un archivo y 14 pruebas.

### 2026-11-25 — LA-079 — preparación local del despliegue autorizado

Daniel autorizó el despliegue. La comparación del TOML privado antes y después confirmó que sólo se añadieron los dos bindings de Durable Objects y sus dos tags de migración SQLite. Con Wrangler 4.114.0, `wrangler deploy --dry-run --keep-vars` terminó correctamente. El paquete ocupó 649,32 KiB (152,65 KiB gzip) y exportó `RemoteSignalRoom`, `RemoteEnrollmentMailbox` y `default`.

La sesión OAuth previa había caducado. Dos intentos de `wrangler login` abrieron el consentimiento de Cloudflare y agotaron la espera del código de autorización del navegador. Quedan pendientes la confirmación del plan Workers Free en la cuenta, la publicación y la verificación de la versión pública con el comprobador de LA-079.

`npm.cmd run check` terminó con código 0. Pasaron 291 archivos y 6.384 pruebas. Se omitieron un archivo y 14 pruebas.

### 2026-11-25 — LA-078 — esquema y permisos verificados en producción

Daniel autorizó expresamente la operación sobre `luxy-studio-test`. El destino estaba `ACTIVE_HEALTHY`. El inventario previo encontró cero relaciones y funciones de Remote, el historial de migraciones vacío y los requisitos presentes (roles, función de UUID y tabla de Studio).

Las migraciones 0004, 0009 y 0010 se aplicaron en una única sentencia, dentro de una sola transacción. La sentencia comprobó posibles colisiones antes de crear los objetos y exigió que pasaran los 37 controles antes de confirmar. Una segunda llamada, posterior a la confirmación, devolvió 37/37. Se verificaron cinco tablas con RLS, tres funciones y la secuencia. El historial registró una entrada, `luxy_remote_0004_0009_0010`, versión `20261125122433`.

Las pruebas con datos de emparejamiento y la retirada temporal de una protección se realizaron únicamente en la base de ensayo. LA-078 quedó completa. La verificación del gateway y la sesión atendida entre dos Windows corresponden a LA-079 y LA-081.

`npm.cmd run check` terminó con código 0. Pasaron 291 archivos y 6.384 pruebas. Se omitieron un archivo y 14 pruebas.

### 2026-11-25 — LA-079 — comprobación previa del gateway

Desde el portátil, `GET /health` respondió HTTP 200 con `service=luxy-gateway`, `status=ok` y `configured=true`. La respuesta omitió los dos campos `remote.signaling` y `remote.enrollment`. `node scripts/check-remote-gateway.mjs` terminó con código 1 y mostró «Comprobación fallida. Falta el binding de señalización o del buzón de alta en el gateway.». El script se detuvo antes de consultar las rutas de ticket, buzón de alta y solicitud administrativa.

La respuesta es compatible con un endpoint de una versión anterior. Para conocer el estado de los dos bindings hace falta comprobar en Cloudflare la versión y la configuración desplegadas. Un analizador TOML comprobó en modo de sólo lectura las cuatro entradas conocidas en el nivel que usa `wrangler deploy`. La configuración local carecía de `REMOTE_SIGNAL_ROOMS`, `REMOTE_ENROLLMENT_MAILBOXES`, `remote-signal-room-v1` y `remote-enrollment-mailbox-v1`. Las cuatro estaban en la configuración de ejemplo. La configuración y el despliegue siguieron intactos. Cualquier despliegue queda sujeto a la autorización de Daniel.

### 2026-11-25 — LA-078 — migraciones, permisos y emparejamiento en la base de ensayo

Daniel autorizó a Codex a ejecutar los pasos 1 a 3 en el proyecto independiente de ensayo. El catálogo inicial devolvió cero coincidencias y el historial estaba vacío. Antes de 0004 pasaba 1 de los 37 controles de `remote_permissions.sql`. Después de aplicar 0004 y 0009 pasaban 13. Con 0010 pasaron los 37. El historial recogió las tres migraciones.

`remote_pairing_orders.sql` ejercitó la función de confirmación con el rol `service_role`. Pasaron los dos órdenes, primero el host y primero el controlador. La transacción terminó con `rollback`. Los recuentos de dispositivos y códigos fueron cero antes y después. En otra transacción se concedió temporalmente `SELECT` a `anon` sobre `remote_devices`. Falló exclusivamente la comprobación de ese privilegio. Tras `rollback` pasaron otra vez los 37 controles.

El destino de producción sólo recibió las dos consultas de catálogo del inventario previo. La aplicación de migraciones y la verificación de permisos allí siguen pendientes del paso 4 de Daniel. La sesión física entre ambos Windows sigue pendiente en LA-081.

`npm.cmd run check` terminó con código 0. Pasaron 291 archivos y 6.384 pruebas. Se omitieron un archivo y 14 pruebas.

### 2026-11-25 — LA-078 — catálogo del proyecto real

Daniel ejecutó dos consultas de sólo lectura en `luxy-studio-test` (main, producción). La búsqueda de `public.remote_devices` y de la firma de confirmación devolvió `NULL` en ambas columnas. La búsqueda en `pg_class` de relaciones `remote_*` y en `pg_proc` de las tres funciones previstas devolvió «Success. No rows returned» en el esquema `public`. Los resultados corresponden al estado observable del catálogo. El historial de ejecución de migraciones, los permisos efectivos y el emparejamiento quedan fuera de esas consultas.

Daniel creó el proyecto independiente `luxy-remote-ensayo`. El panel mostraba `Healthy` y «No migrations». Las comprobaciones posteriores de esta base constan en la entrada de ensayo del mismo día.

`npm.cmd run check` terminó con código 0. Pasaron 291 archivos y 6.384 pruebas. Se omitieron un archivo y 14 pruebas.

### 2026-11-25 — F8-REMOTE-001.5 — inventario remoto de LA-087

La consulta de la placa identificó la ASUS Z170 PRO GAMING. La Intel I219-V estaba activa y figuraba en `powercfg /devicequery wake_programmable` y `powercfg /devicequery wake_armed`. Tanto la consulta de energía de Windows como la propiedad avanzada indicaron paquete mágico deshabilitado. La ficha del equipo y el menú LAN del router no mostraron una orden de encendido. Siguen pendientes la confirmación de Vodafone y la prueba presencial desde S5.

En los dos ZIP de LA-081 del portátil se comprobaron todas las entradas por CRC y ambas huellas SHA-256 coincidieron con `SHA256.txt`. El ZIP del host contiene `Luxy.exe` AMD64 en su raíz y el del visor contiene `serve.mjs` en la raíz. Quedan por probar los paquetes entre los dos equipos con el host atendido.

Se arrancó el visor distribuido desde una carpeta temporal extraída, con Node 24.22.1 y un origen HTTPS ficticio. El HTML, el JavaScript, el CSS y `/config.json` dieron HTTP 200 en loopback. El JS y el CSS recibidos coincidieron byte por byte con el ZIP. La configuración y la política de seguridad contenían los orígenes esperados. Al cerrar el proceso se comprobó que el puerto quedó libre. Este ensayo no cursa una petición a Supabase ni al gateway.

`npm.cmd run check` terminó con código 0. Pasaron 291 archivos y 6.384 pruebas. Se omitieron un archivo y 14 pruebas.

### 2026-11-25 — F8-REMOTE-001.5 — alcance de la investigación de D-119

Se contrastó el inventario de LA-080 y LA-084 con documentación de Microsoft, Vodafone, IETF, W3C y Cloudflare. El encendido físico desde S5, la aplicación del router, la selección real de un repetidor y las rutas con datos móviles siguen sin probarse. LA-087 recoge el inventario y el ensayo local y externo de encendido.

Windows PowerShell 5.1 analizó los siete bloques de consulta de LA-087 sin errores de sintaxis. El repositorio pasó `npm.cmd run check` con código 0. Pasaron lint, tipos y compilación. Vitest aprobó 6.384 pruebas en 291 archivos y omitió 14 en un archivo.

### 2026-11-25 — LA-080 — comparación de la IPv4 en el PC de casa

El panel del router mostró una IPv4 de Internet en la categoría pública «otra». Daniel consultó desde el PC de casa la ruta `/cdn-cgi/trace` del gateway de Luxy con `curl.exe -4`. Los cuatro octetos del resultado coincidieron con los del panel. Ethernet había devuelto cero direcciones IPv6 globales en estado `Preferred`. LA-080 queda completada. La estabilidad de la dirección y el funcionamiento de una sesión entrante desde otra red siguen sin comprobar.

El repositorio pasó `npm.cmd run check` con código 0. Pasaron lint, tipos y compilación. Vitest aprobó 6.384 pruebas en 291 archivos y omitió 14 en un archivo.

### 2026-11-25 — LA-080 — IPv6 en el PC de casa

Daniel ejecutó la consulta de PowerShell del paso 4 de LA-080 en el PC de casa. El primer intento falló porque PowerShell no reconoció una expresión del filtro y su recuento se descartó. La repetición con el filtro por propiedades terminó sin error y devolvió `0` direcciones IPv6 de `2000::/3` en estado `Preferred` en Ethernet. Siguen sin comprobarse la IPv4 WAN del router y su coincidencia con la IPv4 de salida.

La comprobación del repositorio con `npm.cmd run check` terminó con código 0. Pasaron lint, tipos, compilación y 6.384 pruebas en 291 archivos. Se omitieron 14 pruebas en un archivo.

### 2026-11-24 — LA-084 — inventario del PC de casa

Daniel ejecutó las consultas en el host de casa. `Win32_OperatingSystem` devolvió Windows 11 Pro, versión `10.0.22631`, compilación `22631`. `Win32_ComputerSystem.SystemType` devolvió `x64-based PC`. `powercfg /a` indicó que S1, S2, S3, el modo de espera S0 de bajo consumo, hibernación, suspensión híbrida e inicio rápido no estaban disponibles en la configuración probada. Quedan para LA-083 las pruebas operativas con bloqueo y reinicio.

El repositorio pasó `npm.cmd run check` (código 0). Lint, tipos y compilación terminaron correctamente. Vitest aprobó 291 archivos y 6.384 pruebas. Quedaron omitidos un archivo y 14 pruebas.

### 2026-11-24 — LA-085 — prueba personal en el portátil

Comprobación del repositorio con `npm.cmd run check`, código 0. Pasaron lint, tipos, compilación y 6.384 pruebas en 291 archivos. Quedaron omitidos 14 casos en un archivo.

Daniel probó Windows Hello en su portátil Windows 11 Home desde Google Chrome (versión instalada 157.0.8103.79). Se vio el mensaje de firma, reto, presencia y verificación de usuario comprobados. Tras cancelar otro intento, la página indicó que el autenticador no completó la operación. Daniel repitió la prueba justo después de una verificación válida y confirmó que Windows le pidió el PIN como la primera vez. Con esta observación se cierra LA-085 para esta combinación de portátil, navegador y autenticador. El alta ante el host y su retirada se comprueban en LA-086.

### 2026-11-24 — F8-REMOTE-001.6.2.7 — selección del autenticador integrado

La repetición de `npm.cmd run check` terminó con código 0. Pasaron lint, tipos y compilación. Vitest aprobó 291 archivos y 6.384 pruebas, con un archivo y 14 pruebas omitidos.

La consulta de disponibilidad de Windows devolvió `S_OK` y `TRUE` en el portátil controlador. La página local sirvió el botón «Usar Windows Hello en este equipo». Para verificar LA-085 falta que Daniel cree la credencial con ese botón y observe si el portátil solicita un gesto en cada intento.

Las 13 pruebas del diagnóstico pasaron (10 de la página y 3 del servidor). En la página se comprobaron la selección del autenticador integrado, el uso de la credencial del alta por transporte interno y el rechazo de respuestas de otro autenticador. Quitar cada una de diez comprobaciones en copias en memoria hizo fallar al menos una prueba. Se comprobó la cancelación y que se conserva la credencial anterior si el navegador indica que el método integrado no está disponible.

La primera ejecución de `npm.cmd run check` terminó con `Error: Worker exited unexpectedly`. Una invocación accidental de pnpm movió ocho dependencias a `node_modules/.ignored` y descargó siete elementos en la caché de usuario. Se restituyeron las ocho carpetas originales. Sus versiones coincidieron con `package-lock.json` y `npm.cmd ls --depth=0 --offline` pasó.

### 2026-11-24 — F8-REMOTE-001.6.2.6 — petición de reto y acuse de lectura

`npm run check` en el repositorio terminó con código 0. Pasaron lint, tipos y compilación. Vitest aprobó 290 archivos y 6.374 pruebas, con un archivo y 14 pruebas omitidos. El visor verificó la recuperación de su referencia al recargar la pestaña, reenvío idéntico y cancelación. En Chromium 150 con claves de prueba se observaron cinco POST firmados y cero llamadas al autenticador para la solicitud previa. Ni el envío ni el acuse alteraron una sesión. En el host pasaron 17 pruebas del menú. Se reforzó la comprobación del cambio de credencial mientras se preparaba la petición HTTP y la retirada de esa protección hizo fallar la prueba. Las suites detectaron 13 mutaciones del visor, 13 del host y 17 de la biblioteca, el Worker y el almacenamiento.

Ensayo con el Worker completo y dos Durable Objects SQLite en workerd, sin salidas externas, con un registro simulado. De 51 peticiones firmadas se admitieron 50 nonces. El firmante revocado recibió 401 antes del consumo del nonce. Se comprobó la caducidad y el aislamiento entre el buzón de alta y el de solicitudes. En una primera versión una publicación de B pudo reaparecer tras una cancelación anterior de A. Tras conservar marcas de cancelación por UUID, el mismo envío tardío dio 409 y B permaneció ausente. También se canceló B con A aún activa y A conservó su aviso. El acuse pasó la verificación de lectura y fue rechazado por los esquemas de orden y de resultado aplicado. El comprobador de LA-079 rechazó siete configuraciones o respuestas incorrectas.

Regresión del límite de D-118 sobre el código de cierre final. Se cotejó el SHA-256 de 108 archivos antes y después del ensayo. En cuatro escenarios de workerd la liberación de la entrada de prueba y el cierre de su puerto de captura ocurrieron a los 29.053, 44.674, 44.681 y 44.974 ms desde la última autorización válida (revocación, renovación HTTP retenida, acuse WebSocket perdido y vencimiento en el host). Otro par siguió activo en los cuatro. En Electron la pista de vídeo sintético y el emisor WebRTC de loopback se cerraron a los 45.014 ms desde el inicio y los bytes permanecieron estables entre los segundos 58 y 61. El ensayo físico permanece en LA-081.

Empaquetado Windows x64 desde la compilación final, con Electron local y sin publicar. El `app.asar` contenía el visor, las exportaciones de la ceremonia y del recibo, el permiso de 45.000 ms y el módulo nativo correcto. Los dos ZIP de LA-081 pasaron la comprobación de integridad y sus SHA-256 coincidieron al calcularlos desde PowerShell 5.1 con `certutil.exe`. El host ocupa 153.713.730 bytes y el visor 54.903 bytes. Desde el visor extraído se sirvieron el HTML, los dos recursos y la configuración en loopback con HTTP 200. Quedan la aceptación con Windows y sus monitores en LA-081 y el gesto del autenticador real en LA-085.

### 2026-11-24 — F8-REMOTE-001.6.2.5 — efecto y recibo de una orden administrativa en el host atendido

`npm run check` en la copia del índice aprobó 287 archivos y 6.338 pruebas, con un archivo y 14 pruebas omitidos. `npm.cmd run test:remote-admin` usa el host de sesión, la identidad, el registro y las firmas del producto, con pares, factor, red y entrada de prueba aislados. La comprobación retiró el permiso tras verificar las dos firmas y dejó expirar el reto justo antes del efecto. El corte válido de A liberó su entrada y cerró su captura manteniendo B activa. Al perderse la confirmación de revocación del gateway, el recibo distinguió el veto local de la respuesta pendiente. Se reintentó con un reto nuevo y se revocó también un aparato con sesión activa. El recibo se cotejó con el pin del host, el actor, el destino y la sesión.

Las pruebas detectaron 23 mutaciones de biblioteca, 13 en los recorridos del host y 10 al contrastar el ensayo de integración. Hay protecciones compartidas entre las dos últimas tandas. El ensayo final se restauró y pasó. La verificación del gesto físico y la administración desde otra máquina no se ejecutaron en esta prueba.

### 2026-11-24 — F8-REMOTE-001.6.2.4 — transporte del alta por el gateway propio

`npm run check` en la copia del índice del buzón. Vitest aprobó 285 archivos y 6.294 pruebas. Quedaron un archivo y 14 pruebas omitidos. Con el Worker completo en workerd y dos Durable Objects SQLite, se hicieron 24 peticiones firmadas contra un registro de pares simulado. Una de dos respuestas simultáneas obtuvo 200 y la otra 409. El reenvío idéntico obtuvo 200. El host descifró la respuesta, comprobó las dos firmas y rechazó un segundo canje. Cancelar hizo desaparecer la oferta. Al llegar a la caducidad ya no se pudo leer ni republicar. Un segundo par permaneció aislado y la revocación cortó las consultas del primero. No hubo tráfico externo.

Chromium 150 de Electron 43.2.0 generó la respuesta en un contexto local seguro con una identidad WebCrypto y un autenticador sintético. El visor envió un sobre cifrado y el comprobador independiente lo abrió. Se probó el mismo cifrado con un productor OpenSSL. En pruebas enfocadas se detectaron 18 mutaciones de criptografía, 16 del host, 17 del visor y 16 de autorización y almacenamiento del gateway. Las comprobaciones del gateway desde PowerShell rechazaron seis configuraciones o respuestas incorrectas, incluido un binding ausente y una ruta de buzón que devolvía 404.

### 2026-11-24 — F8-REMOTE-001.6.2.3 — alta manual de credenciales de corte

`npm run check` en la copia del índice del alta manual. Vitest aprobó 282 archivos y 6.234 pruebas, con un archivo y 14 pruebas omitidos. En las pruebas enfocadas pasaron 38 casos de la ceremonia criptográfica, 20 de alta en el host, 25 de su bandeja y 13 del visor. El host validó la respuesta emitida por el visor con dos claves de prueba independientes y rechazó el segundo canje. Se probaron cancelación, caducidad con reloj monótono, revalidación después del diálogo y retirada de la credencial. Las pruebas detectaron las 42 mutaciones (16 en la biblioteca, 12 en el host y 14 en el visor). LA-085 sigue siendo necesaria para observar si el autenticador pide PIN o biometría en cada intento. LA-086 comprueba el alta y la retirada en los equipos reales.

### 2026-11-24 — F8-REMOTE-001.6.2.2 — comprobante de corte firmado

`npm run check` en la copia exacta del código de este subpaso. Vitest aprobó 279 archivos y 6.163 pruebas, con un archivo y 14 pruebas omitidos. En cinco suites del host pasaron 146 pruebas. El proceso firmó el resultado de la limpieza aun cuando seguía pendiente el envío de `session.end`. Se comprobaron los estados parciales de entrada y captura, el límite de pares y el ámbito del perfil al cambiar el gateway. Se retiraron 15 protecciones del host y las suites detectaron las 15.

Pasaron 30 pruebas nuevas de firma y del visor, además de siete de sesión. El ensayo de la interfaz utilizó el HTML y `main.ts` con DOM y transporte de prueba. Al modificar cada una de 17 protecciones falló la prueba correspondiente. El comprobante se verifica con la clave previamente emparejada. El estado que devuelve Windows se confirma con los dos equipos en LA-081.

### 2026-11-24 — F8-REMOTE-001.4.1.1 — entrada de texto del visor

`npm run check` en la copia del índice del visor terminó con código 0. Pasaron 276 archivos y 6.117 pruebas, con un archivo y 14 pruebas omitidos. Se probaron por separado 12 mutaciones de entrada, cada una provocó un fallo y las 16 pruebas correspondientes pasaron tras restaurar el código. En Chromium 150 de Electron 43.2.0, el HTML y el código de producción mantuvieron el campo oculto en sólo vista, enviaron una sola composición y un solo AltGr, respetaron el foco local y borraron el borrador en pausa y cierre. El transporte de la prueba y los eventos de teclado eran sintéticos. La validación física sigue en LA-081 y LA-082.

### 2026-11-24 — F8-REMOTE-001.3.1 — preparación de la base Remote y del gateway

`npm run check` terminó con código 0 en la copia del índice del cambio SQL. Vitest aprobó 275 archivos y omitió uno, con 6.114 pruebas aprobadas y 14 omitidas. Se retiraron por separado nueve permisos o restricciones de 0010 en copias locales. Los nueve provocaron un fallo de aserción y las 49 pruebas estructurales de migraciones pasaron otra vez al restaurarlos.

Desde Windows PowerShell 5.1, la comprobación de LA-079 leyó la salud y envió una petición sin firma al Worker real en workerd local: salud 200, configurado, ticket 400 con `malformed`. Rechazó un 404, una redirección, una salud sin configurar y un cuerpo con otro código. También detectó una configuración incompleta de prueba que devolvía 500 aun con salud 200. Los scripts SQL quedan para el proyecto de pruebas de Daniel en LA-078. No se ejecutó SQL en ninguna base.

### 2026-11-24 — F8-REMOTE-001.6.2.1 — destinatario del corte e historial del host

En el repositorio principal, `npm run check` aprobó lint, tipos, pruebas y compilación. Vitest aprobó 275 archivos y omitió uno, con 6.112 pruebas aprobadas y 14 omitidas. Se empaquetó desde esa compilación en Windows x64 con Electron local mediante `electron-builder --win --x64 --dir --publish never`. La sonda cargó el protocolo del propio `app.asar`, leyó `REALTIME_TICKET_TTL_MS === 45000`, resolvió las importaciones del proceso principal y cargó Koffi x64. El paquete se verificó en el portátil sin instalarlo.

Repetición de los cuatro escenarios de workerd con el código final de este subpaso. Coincidieron los hashes de las 60 fuentes antes y después del ensayo. Desde el inicio del caso hasta el cierre de captura se midieron 28,940 s al revocar sólo en el gateway, 44,537 s al retener la respuesta HTTP, 44,537 s al perder el acuse WebSocket y 44,828 s al perder también el aviso al host. En este último escenario A seguía cerrada a los 60,006 s y el cierre ocurrió 44,974 s después de la última concesión recibida por el host. A emitió un único resultado de limpieza por caso, con la captura cerrada y la entrada de prueba liberada. B recibió sólo sus mensajes y pudo iniciar sesión en los cuatro. El proceso de vídeo tenía el mismo código que en el ensayo con Electron de .6.1.1.

En las cuatro suites de cierre e historial pasaron 103 pruebas. Se comprobó que se registra el veto aunque la respuesta del gateway siga pendiente y que se puede registrar esa respuesta aunque el cierre de captura no haya terminado. Un fallo al consultar o liberar la entrada quedó sin confirmar. Una liberación reintentada se atribuyó a la sesión de A mientras B conservaba sólo vista. Pasaron las pruebas de lectura del historial antiguo. Las 12 mutaciones del historial y la mutación independiente del botón fallaron por aserción y sus pruebas volvieron a pasar al restaurar las protecciones.

El botón «Cortar» actuó sobre la sesión que lo creó. En la prueba con dos sesiones sucesivas del mismo par, un clic tardío del indicador anterior conservó la segunda sesión. El botón actual la terminó una sola vez. Al volver a dirigir el botón a la sesión activa en ese instante, la prueba falló porque encontró terminada la segunda.

`npm.cmd run diagnose:admin-intent --workspace @luxy/remote-crypto` compiló y ejecutó el verificador local con la clave de identidad del administrador y una clave ES256 independiente para el factor. Aceptó el corte de la sesión concreta y la revocación del aparato indicado. Rechazó la reutilización del reto, el cambio del aparato afectado y la pérdida de autoridad mientras se comprobaban las firmas. Es un ensayo en memoria. No genera un alta administrativa ni constituye la prueba física de LA-085. En el paquete de criptografía pasaron 143 pruebas. Las pruebas fallaron al retirar cada una de las 20 protecciones sometidas a mutación y volvieron a pasar al restaurarlas.

### 2026-11-24 — F8-REMOTE-001.6.1.1 — caducidad de la autorización de D-118

En una copia limpia de los archivos del índice, `npm run check` terminó con código 0 (lint, tipos, pruebas y compilación). Vitest aprobó 275 archivos y omitió uno, con 6.077 pruebas aprobadas y 19 omitidas. Cinco de las 19 dependen del bundle, que se genera al final del comando. Después de compilar, `vitest run apps/desktop/src/main/packaging.test.ts` aprobó 7/7 en esa misma copia, incluidas las cinco. Quedaron las 14 omisiones habituales.

Antes del cambio, una repetición con el código de `2cfcc48` seguía activa a los 61,015 s y soltó la entrada a los 77,929 s. El ensayo anterior había medido 77,765 s. En el portátil, con la corrección, workerd ejecutó el Worker y la sala reales por loopback con base, diálogo, captura y botón de prueba. Los tiempos se cuentan desde la inyección del fallo o la petición de baja del aparato A.

| Caso | Botón liberado | Captura cerrada |
| --- | ---: | ---: |
| Revocación sólo en el gateway | 28,636 s | 28,636 s |
| Se retiene la respuesta HTTP de renovación | 44,067 s | 44,068 s |
| Se pierde el acuse WebSocket | 43,887 s | 43,887 s |
| Se pierden el acuse y el aviso de desconexión al host | 44,131 s | 44,131 s |

Desde la última concesión recibida por el host, el mayor de los cuatro tiempos hasta disponer la captura fue de 44,401 s. En el último caso se comprobó a los 60,001 s que la sesión seguía cerrada. B conservó sus mensajes propios (7, 7, 7 y 8), recibió cero de A y pudo iniciar sesión en cada ensayo.

Electron 43.2.0, Chromium 150, pista de lienzo animado y dos conexiones WebRTC reales en loopback. La última orden llegó a los 159 ms. El proceso de captura detuvo la pista y cerró su conexión a los 45,028 s por su propio temporizador. Entre los segundos 46 y 61 el receptor se mantuvo en 520 fotogramas y 109.563 bytes RTP, mientras el lienzo siguió dibujando. La prueba física de los dos Windows y la liberación ante UAC real siguen en las LA existentes.

Las pruebas de regresión congelan el reloj justo antes de 45.000 ms, al vencer y en el entorno de los 60.000 ms. Se probaron relojes civil y monotónico por separado, una renovación tardía y la ausencia de alarma o de acuse. Se retiraron y restauraron 36 protecciones en copias de prueba (15 de protocolo, 15 del host y captura y 6 del gateway). Cada mutación produjo como mínimo un fallo de aserción. La prueba compara el límite con tiempos literales independientes de la configuración.

### 2026-11-24 — F8-REMOTE-001.6.1 — D-118

`npm run check` terminó con código 0. Lint, tipos y compilación correctos. Vitest: 274 archivos aprobados y uno omitido, 6.050 pruebas aprobadas y 14 omitidas.

El recorrido local de la bandeja, con workerd real y base, captura y entrada de prueba, vetó el par seleccionado, conservó el otro y soltó la entrada antes de la respuesta del gateway. El registro del éxito en ambos lados llegó a los 35 ms. Un ticket anterior a la baja obtuvo 403 al canjearse. En una sesión ya establecida, al revocar sólo en el gateway, la renovación fue rechazada y el host liberó la entrada a los 77,765 s. La lectura de la base y la apertura del WebSocket son operaciones distintas.

Windows x64: `inputAvailable()` devolvió true en el escritorio ordinario, tanto en Node como en Electron 43.2.0 con Koffi del paquete x64. La sonda mantuvo cero ventanas y no envió entrada. UAC y cambios de foco se ejercitaron en pruebas con dobles. Se comprobó HTTP por ambos loopbacks y el diagnóstico verificó firmas ES256 sintéticas de un solo uso. Quedan pendientes la interacción real del autenticador (LA-085), los dos Windows (.4.2), y la consola bloqueada y anterior al inicio de sesión (LA-083/084).

Se ejecutaron 90 mutaciones dirigidas: 6 de autorización del protocolo, 16 de entrada y liberaciones, 12 de aviso al visor, 15 de registro/revocación y cambio de sesión, 1 de clasificación del consentimiento caducado, 4 del servidor del visor, 12 del diagnóstico de factor, 13 de contraste del directorio y 11 de admisión del WebSocket. Al principio, retirar el rechazo del PID cero no falló: la prueba sólo comprobaba el resultado y su doble fallaba más tarde. Se añadió la comprobación de que nunca se abre ese proceso y se repitió. Todas las variantes definitivas fallaron por aserción y, restauradas las protecciones, sus pruebas volvieron a verde.

### 2026-11-24 — F8-REMOTE-001.4.1

El empaquetado x64 con `electron-builder --win --x64 --dir --publish never` en el repositorio, con Electron local y sin descarga ni firma, produjo `win-unpacked`. Una sonda en Electron 43.2 resolvió las trece importaciones externas y cargó el módulo de entrada Koffi (`sizeof('uint32_t') === 4`). El agente y el preload de captura estaban en el paquete. Una copia de trabajo temporal con dependencias enlazadas había dado un falso negativo de Koffi. Quedan por probar el instalador y la entrada en el PC físico.

npm run check completo: 268 archivos en verde y uno omitido, 5934 pruebas en verde y 14 omitidas. Build de producción y prueba HTTP real de HTML, JS, CSS, política de contenido y configuración en loopback. Renderers reales de captura y visor, SessionHost, InputDispatcher y sala workerd: cuatro y tres fotogramas de dos pantallas sintéticas en dos ensayos, cambio sin renegociar, clic y liberación en el centro de la segunda. La identidad del visor recuperó su clave privada no extraíble desde IndexedDB. PostgREST, consentimiento, puente de captura y backend de entrada eran de prueba. Ocho mutaciones del visor, una de monitores y tres del aviso hicieron fallar al menos una prueba cada una. Los dos ordenadores físicos y DPI mixto figuran en LA-081; edición del host, en LA-084.

### 2026-11-24 — F8-REMOTE-001.3

npm run check completo: 262 archivos pasaron y uno omitido, 5907 pruebas verdes y 14 omitidas. Un primer lint del refuerzo detectó un import de tipo, corregido. Workerd local aisló dos parejas, denegó un tercero y rechazó el ticket reutilizado. Cerrar sólo el WebSocket del host llegó al otro cliente en 10,216 s, sin afectar a la segunda pareja. PostgREST simulado. Retirar 25 defensas de gateway/transporte y cinco de consentimiento/captura hizo fallar pruebas; el caso del autor del sobre necesitó una aserción adicional. Otras once regresiones fallaron con el host anterior y pasaron con el corregido. Producción pendiente de LA-078 y LA-079.

### 2026-11-24 — F8-REMOTE-001.2

npm run check, salida 0. 257 archivos en verde y uno omitido, 5877 pruebas en verde y 14 omitidas. Las 16 mutaciones de defensas fallaron: 7 de firma, identidad y ciclo de emparejamiento y 9 de la estructura SQL. La suite enfocada pasó 288 pruebas en 14 archivos. El SQL de 0009 queda sin aplicar ni ejecutar en PostgreSQL (LA-078).

### 2026-11-24 — F8-REMOTE-001.1

npm run check completo, salida 0. 256 archivos pasaron y uno se omitió, 5857 pruebas en verde y 14 omitidas. Lint, tipos y build correctos. Comparados los párrafos de worktrees y sus CRLF. No se probó acceso remoto.

### 2026-11-09 — CLI-SESION-001 — arreglo de la sesión de Codex y prueba en Luxy

- Tras ver en Luxy «Codex usa una clave de API»: `codexSessionFromStatus`
  lee las dos salidas y no da clave sin «API key». Prueba nueva en
  `cli-failure.test.ts` con un Codex falso que escribe por la salida de
  errores, como el real.
- `npm run check` con salida 0: **256 archivos, 5857 en verde y 14
  omitidas (5871)**, y build.
- Después, solo un comentario en `cli-account.ts`: `tsc -b` y
  `npm run desktop:build` en verde.
- En Luxy (`LA-077`): inicio de sesión de Claude con `session:
  "subscription"`; `claude auth status --json` da `authMethod:
  "claude.ai"` y `subscriptionType: "max"`; turno de Privado con `opus`
  `completed`; Daniel: «Todo bien».

### 2026-11-09 — CLI-SESION-001 — check completo

- Sin commitear, sobre `80d450e`.
- Primer `npm run check`: lint y typecheck en verde; **2 pruebas en rojo**,
  las dos por el cambio: `providers.test.ts` exigía «claude» en el mensaje
  de sesión (ahora dice «Inicio > Cuentas») y `renderer-effect-deps.test.ts`
  rechazó `loginShortcut` calculado en el `return` de `useVault` (pasó a
  `useMemo`).
- Segundo `npm run check` con salida 0: **256 archivos, 5855 en verde y 14
  omitidas (5869)**. Build de los paquetes, el escritorio y el gateway, sin
  errores.
- Pruebas nuevas: `shared/cli-account.test.ts` (24), `agent/process.test.ts`
  (3, con un proceso real que pide un código), `agent/cli-account.test.ts`
  (5), `desktop/main/cli-accounts.test.ts` (15),
  `desktop/renderer/cli-accounts.test.ts` (12), y casos añadidos en
  `model-selection.test.ts` (5) e `ipc.test.ts` (5).
- No visto en Luxy: `LA-077`.

### 2026-10-22 — CONV-MEMORIA-001 — check sobre la unión con `main` (`2760d3b`)

- Rama `luxy/conversaciones-memoria-001`, un solo commit encima de `2760d3b`
  (`F42-HERRAMIENTAS-HTTP-001`), tras renumerar `D-114`, `LA-075` y `LA-076`.
- `npm run check` con salida 0: **250 archivos, 5756 en verde y 13 omitidas
  (5769)**, 278 s de pruebas. Build del agente, del escritorio y del gateway,
  sin errores.
- Después, solo cambian documentos de continuidad: `docs.test.ts` a solas
  sobre el estado final, **67 de 67 en verde**.

### 2026-10-22 — F42-HERRAMIENTAS-HTTP-001 B12 a B14 — check completo

- En serie, con salida 0: `npm run lint` (12 s), `npm run typecheck` (22 s),
  `npm test` (169 s: **249 archivos y 1 omitido, 5700 en verde y 13
  omitidas, 5713**) y `npm run build` (9 s).
- Con `agentic-loop.ts` y `http-provider.ts` de `HEAD` (`0417771`),
  `agentic-loop.test.ts` y `providers.test.ts`: **13 fallan y 215 pasan**.
  Restaurados después, con la misma suma SHA-256.
- Sin probar en Luxy: es `LA-074`.

### 2026-10-22 — F42-HERRAMIENTAS-HTTP-001 B10 y B11 — check completo

- En serie, con salida 0: `npm run lint` (13 s), `npm run typecheck` (34 s),
  `npm test` (138 s: **248 archivos y 1 omitido, 5654 en verde y 13
  omitidas, 5667**) y `npm run build` (8 s).
- Con el `http-provider.ts` anterior, «una entrada de providers.http sin
  marca no hereda la ficha de fábrica» falla (1 de 30 en los dos archivos
  del corte); con el nuevo, pasa.

### 2026-10-22 — F42-HERRAMIENTAS-HTTP-001 B9 — «Continuar en este worktree» con su proveedor

- Primera pasada en serie: `npm run lint` con salida 0; **`npm run
  typecheck` con salida 1**: tres `TS2322` en `studio-workspace.test.ts`, el
  literal `'ollama'` no es un `ProviderId` sin conversión; `npm test` con
  salida 0 (**248 archivos y 1 omitido, 5647 en verde y 13 omitidas,
  5660**); `npm run build` con salida 0.
- Tras convertir el literal en la prueba: `npm run typecheck` y
  `npm run lint` con salida 0, y `studio-workspace.test.ts` 12 de 12.
- `LA-073`, de Daniel, el 22/10: LUX-NARG (el corte), LUX-LFWE (herramientas
  nativas, 6 llamadas y 8 herramientas) y LUX-SZNU (continuar, que salió con
  Claude Code: el fallo que arregla `B9`).

### 2026-10-22 — F42-HERRAMIENTAS-HTTP-001 B7 — check sobre la unión con `main`

- En serie, con salida 0: `npm run lint` (13 s), `npm run typecheck` (34 s),
  `npm test` (149 s: **248 archivos y 1 omitido, 5644 en verde y 13
  omitidas, 5657**) y `npm run build`.
- Con el corte de A sin el proveedor, «un modelo marcado en «Ajustes por
  modelo» no se corta» falla; con el proveedor, pasa.

### 2026-10-21 — F42-HERRAMIENTAS-HTTP-001 — prueba en vivo de Daniel contra Ollama Cloud

- `live.test.ts -t "tool_calls nativos"` con `minimax-m3.1-flash` en
  `https://ollama.com/v1`, lanzada por Daniel en su consola: **1 fallo de 1**
  (esperaba `read_file`, llegó `list_files`), 11 omitidas, 2,28 s. La llamada
  nativa funcionó: llegó al menos un `tool_calls` con el esquema de Luxy. Los
  argumentos no se comprobaron.

### 2026-10-21 — F42-HERRAMIENTAS-HTTP-001 (D-113) — lint, typecheck, pruebas y build

- En serie y por separado, en el worktree de la rama tras `npm ci`:
  `npm run lint` con salida 0 (12 s); `npm run typecheck` con salida 0
  (141 s); `npm test` con salida 0 en 157 s: **246 archivos y 1 omitido, 5618
  en verde y 18 omitidas (5636)**, las omitidas son las de `live.test.ts`;
  `npm run build` con salida 0: agente, escritorio y gateway.
- Antes del cambio en `job-runner.ts` y `http-provider.ts` (restaurados del
  commit), `job-runner-agentic.test.ts` daba **6 fallos de 16**: los cinco de
  un modelo marcado y el de `runJob`. Con el cambio, 16 de 16.
- Prettier sobre los archivos tocados: lo que marca es anterior a este paso
  (y los CRLF).
- Los documentos se escribieron después; `docs.test.ts` a solas sobre el
  estado final, con la regla nueva de `modelTools`: **67 de 67 en verde**.

### 2026-10-21 — CONV-MEMORIA-001 — check sobre la rama rebasada

- Rama `luxy/conversaciones-memoria-001` commiteada y rebasada sobre `fe575c6`
  (`REV-CODEX agent-03.L6`, que no toca ningún archivo de la rama). Rebase
  sin conflictos.
- `npm run check` con salida 0: **247 archivos, 5654 en verde y 13 omitidas
  (5667)**, 182 s de pruebas. Build del agente, del escritorio y del gateway,
  sin errores.

### 2026-10-21 — CONV-MEMORIA-001.6 — la lista para elegir qué conversaciones recordar

- Rama `luxy/conversaciones-memoria-001`, mismo worktree que la entrada de
  abajo.
- Comprobación inversa: «sin elegir ninguna, el prompt sale byte a byte como
  sin otras conversaciones» y la prueba que lo usa fallan si la memoria vuelve
  a entrar sola (mutación); «guarda las conversaciones que este turno eligio
  recordar» falla con el `studio.ts` anterior. Tras la revisión, ocho
  mutaciones de `conversation.ts`, una cada vez y restaurando el archivo: sin
  reserva para las elegidas, sin ignorar proyecto ni modelos, sin pista de
  recuerdo, sin plegar el plural, sin siglas, sin tope de frecuencia, reparto
  a partes iguales y «cuántas caben» por reparto teórico. Cada una tumbó al
  menos una prueba. La del reparto a partes iguales no la cazaba ninguna
  hasta exigir que las dos resumidas entraran enteras.
- Tercer `npm run check`, con la lista antes de la revisión, salida 0:
  **247 archivos, 5641 en verde y 13 omitidas (5654)**.
- Cuarto, tras corregir los 19 hallazgos, salida 0 en 159 s de pruebas:
  **247 archivos, 5654 en verde y 13 omitidas (5667)**. Build del agente, del
  escritorio y del gateway, sin errores.
- `docs.test.ts` a solas sobre los documentos finales: **66 de 66 en verde**.
- Formato: `prettier --check --end-of-line auto` sobre los archivos tocados.
  Los cuatro que estaban limpios en `HEAD` (`conversation.ts`,
  `conversation.test.ts`, `Conversations.tsx`, `studio-conversation.test.ts`)
  se formatearon conservando CRLF; los otros ya venían sin formatear en
  `HEAD` y no se tocaron. `format:check` no forma parte de `npm run check`.
- **No ejecutado:** nada en Luxy, nada contra Ollama, el gateway sin
  desplegar.

### 2026-10-21 — CONV-MEMORIA-001 — check completo dos veces, en la rama `luxy/conversaciones-memoria-001`

- Worktree aparte (`%USERPROFILE%\.claude\worktrees\luxy-conversaciones-memoria`,
  desde `aba8ae3`), con su propio `npm install`. Base: `npm run build` con
  salida 0 antes de tocar nada.
- Pruebas nuevas vistas rojas con el código anterior, devolviendo cada archivo
  o trozo a su versión previa y restaurándolo después: primera tanda, 4 del
  agente (cola de eventos ×2, `system` de Conversaciones, primera palabra) y 3
  de Studio (archivada, reparto, media marca); tras la revisión, 9 (señal de
  herramienta, `system` sin conexión, primera palabra visible ×2, último
  intercambio recortado, título vigente, fecha local, par del servidor ×2). En
  cada caso fallaron exactamente esas y el resto pasó.
- Primer `npm run check` (lint, typecheck, pruebas y build) con salida 0 en
  233 s de pruebas: **247 archivos, 5619 en verde y 13 omitidas (5632)**, las
  de `live.test.ts` y una de `confine.test.ts`.
- Segundo, tras corregir los 17 hallazgos de la revisión, con salida 0:
  **247 archivos, 5627 en verde y 13 omitidas (5640)**. Build del agente, del
  escritorio y del gateway, sin errores.
- Los documentos de continuidad se escribieron mientras corría el segundo.
  Después, `docs.test.ts` a solas sobre el estado final: **66 de 66 en
  verde**.
- **No ejecutado:** nada en Luxy ni contra Ollama, ni el gateway desplegado
  (`LA-075`, `LA-076`).

### 2026-10-21 — PROVEEDORES-007.1 (D-112) — check completo

- `npm run check` (lint, typecheck, pruebas y build) con salida 0 en 199 s:
  **245 archivos, 5562 en verde y 13 omitidas (5575)**. Build del agente, del
  escritorio y del gateway, sin errores.
- Los documentos de continuidad se escribieron mientras corría. Después,
  `docs.test.ts` a solas sobre el estado final: **66 de 66 en verde**.

### 2026-10-20 — REV-CODEX-02 y la prueba de identidad — lint, typecheck y pruebas, sin build

- Primera pasada, con los documentos de la revisión ya copiados: `npm test`
  con salida 1, **1 fallo de 5546**: `agent.test.ts` › «confirma con
  identidad de respaldo cuando el equipo no tiene ninguna» (esperaba
  `Luxy <luxy@local.invalid>`, salió la identidad global de Daniel, puesta
  ese mismo día). Era la prueba, no el código: ver CHANGELOG.
- Tras aislar la prueba de `HOME`: esa prueba y su gemela («conserva la
  identidad del usuario») en verde a solas; después, en serie y con salida 0,
  `npm run lint`, `npm run typecheck` y `npm test`: **244 archivos, 5534 en
  verde y 12 omitidas (5546)**, las de `live.test.ts`.
- **No ejecutado: `npm run build`**: sólo cambian una prueba y documentos.

### 2026-10-20 — F41 aparcado y LA-071 — sólo pruebas (cambian documentos)

- `npm test` con salida 0: **244 archivos, 5534 en verde y 12 omitidas
  (5546)**, las de `live.test.ts`; antes, `docs.test.ts` a solas, 66 en verde.
- Sólo cambian `CURRENT-TASK.md`, `CHANGELOG-WORK.md`, `LOCAL-ACTIONS.md` y
  este archivo; los cuatro siguen en CRLF.
- **No ejecutado: `npm run lint`, `npm run typecheck` ni `npm run build`**,
  porque no cambia código.

### 2026-10-14 — F40-FOTO-NUEVA-001 — lint, typecheck y pruebas, sin build

- Comprobación final del flujo `wf_86df134a-914`, en serie y con salida 0:
  `npm run lint`, `npm run typecheck` y `npm test`: **244 archivos, 5534 en
  verde y 12 omitidas (5546)**, las de `live.test.ts`. 140 s.
- Pruebas nuevas vistas rojas antes del código: en `vault-image-gate.test.ts`
  (las dos frases literales del 14/10 piden una nueva; tablas `PIDE_NUEVA`,
  `NO_PIDE_NUEVA` y `LIMITES_PISTA`; todas las formas del bullet de GENERAR
  abren la puerta tras una imagen), en `vault-image-request.test.ts`, en
  `private-turn-image.test.ts`, en `useVault.test.ts` y en
  `turn-image-placement.test.ts` (nuevo).
- Finales de línea: ningún `w/mixed`.
- **No ejecutado: `npm run build` ni Studio, ni ninguna llamada al modelo.**
  Ninguna prueba fija qué elige el modelo: sólo qué se le dice.

### 2026-10-14 — F38-LISTA-MODELOS-001 — lint, typecheck y pruebas, sin build

- Comprobación final del flujo `wf_e6733667-fa8`, sin otro agente en marcha
  y en serie, los tres con salida 0:
  - `npm run lint`: sin avisos;
  - `npm run typecheck`: los paquetes, el renderer y las pruebas;
  - `npm test`: **243 archivos, 5487 en verde y 12 omitidas (5499)**, las
    de `live.test.ts`. 183 s.
- Pruebas nuevas, vistas rojas antes del código: `model-picker.test.ts`
  (23) y `model-picker-usage.test.ts` (13); en
  `http-provider-config.test.ts`, las de `modelsWithOwnSettings`; en
  `renderer-effect-deps.test.ts`, el caso del hook partido en varias líneas.
- Medido en solo lectura con el catálogo guardado real de NanoGPT (646
  modelos): 55 grupos, «gemma dark» da 5; construir la lista 2-4 ms,
  filtrar menos de 0,4 ms por tecla. Con lista corta, el marcado generado
  con `renderToStaticMarkup` es idéntico al de antes.
- Finales de línea: ningún `w/mixed`.
- **No ejecutado: `npm run build`** (hay una Luxy abierta que corre desde
  `apps/desktop/out`) **ni Studio en Electron.**

### 2026-10-14 — DOCS-DUPLICADOS-001 — la prueba de números repetidos

- `node_modules/.bin/vitest run packages/shared/src/docs.test.ts`, con la
  prueba nueva y antes de renumerar: «Tests 1 failed | 65 passed (66)», con
  el mensaje «LOCAL-ACTIONS.md repite cabecera: LA-031, LA-032, LA-030,
  LA-023, LA-022». Apuntada a una copia de `DECISIONS.md` con un `D-050`
  repetido: «DECISIONS.md repite cabecera: D-050».
- Después de renumerar: «Tests 66 passed (66)». `npm run lint` y
  `npm run typecheck` con salida 0 (los ejecutó el agente que aplicó).
- `grep -o '^## LA-[0-9]*' LOCAL-ACTIONS.md | sort | uniq -d` sale vacío, y
  el equivalente con `D-` en `DECISIONS.md` también.
- `npm test` entero no se ejecutó: el único archivo de código tocado es
  `docs.test.ts`.

### 2026-10-13 — F36-RAZONAMIENTO-001 — lint, typecheck y pruebas a solas, sin build

- A las 16:40, por quien coordina, sin ningún otro agente en marcha y en
  serie, los tres con salida 0:
  - `npm run lint`: sin avisos;
  - `npm run typecheck`: los paquetes y las pruebas;
  - `npm test`: **241 archivos, 5446 pruebas en verde y 12 omitidas
    (5458)**, las de siempre de `live.test.ts`. 198,88 s.
- El mismo resultado dio un momento antes la comprobación final del flujo
  `wf_658fea4b-624`. Tras la construcción y la revisión
  (`wf_5807291e-6f2`) eran 5426 en verde: los menores añadieron 20.
- Respecto al 07/10 (239 archivos, 5214): dos archivos de prueba nuevos,
  `catalog-refresh.test.ts` y `ipc/catalog-refresh-handler.test.ts`, y 232
  pruebas más.
- Finales de línea: ninguno de los archivos tocados sale `w/mixed` en
  `git ls-files --eol`; contrastado con `tr`.
- **No ejecutado: `npm run build`.** Reescribe `apps/desktop/out`, y hay una
  Luxy abierta que corre desde ahí. Por eso tampoco es un `npm run check`
  entero. Lo hace Daniel al empezar `LA-064`.
- No ejecutado: Studio en Electron, ni una sola llamada a NanoGPT. Todas las
  pruebas van con `fetch` inyectado y cargas inventadas con la forma de
  NanoGPT. Lo único real fue leer, sin clave, su catálogo público.
- Sin prueba automática: que el error de «Actualizar modelos de este
  proveedor» se borre al cerrar el editor.

### 2026-10-07 — SEG-SYNC-001 F1 — `npm run check` a solas y dry-run del gateway

- `npm run check` (`comprobar:check` de `wf_c5b33936-911`, sin ningún otro
  agente en marcha), con salida 0:
  - lint sin avisos;
  - typecheck de los paquetes y de las pruebas;
  - **239 archivos, 5214 pruebas en verde y 12 omitidas (5226)**, las de
    siempre de `live.test.ts`;
  - build completo.
- Dry-run del gateway desde una copia de `wrangler.toml.example`, con `main`
  absoluto porque la copia está fuera de `apps/gateway`, con salida 0:
  605,68 KiB (gzip 140,99) y sólo las 5 variables del ejemplo.
- Las pruebas del gateway corren contra un PostgREST y un Storage falsos
  (`fake-supabase.fixture.ts`) que imitan `on_conflict`/`Prefer`, `23505` y
  `23503`, las fechas `+00:00`, `max_rows` y el tope de tamaño de Storage. El
  gateway de HEAD, lanzado contra el mismo doble, reproduce los tres fallos
  de `SEG-SYNC-001`.
- No ejecutado todavía: el gateway desplegado, Studio en Electron y una
  sincronización real.

### 2026-10-06 — INV-FONDO-001 — dos `npm run check` a solas y las pruebas de lo tocado

Los pasó el último agente de cada flujo, sin nadie más en marcha, y en los dos
lint, typecheck (paquetes y pruebas), test y build salieron con **salida 0**:

- Tras la segunda ronda de `wf_6f8b7a28-515`: **233 archivos, 4899 pruebas en
  verde y 12 omitidas.**
- Tras la segunda ronda de `wf_d5bb2e3c-e86`, que es el árbol que se commitea:
  **233 archivos, 4942 pruebas en verde y 12 omitidas (4954).** Las 12
  omitidas son de `apps/agent/src/providers/live.test.ts`, como siempre.

Cada corrección comprobó que sus pruebas nuevas fallan sin el arreglo:
desactivó cada arreglo, ejecutó las pruebas y restauró el archivo con `cp`. Lo
que no se ha ejecutado: Electron, el CLI real con un prompt y una API de
modelo. Del CLI real sólo se ejecutaron `--help`, `claude auth status --json`
y `codex login status`, y de éste sólo se miró el código de salida.

Ojo con una comprobación que daba siempre bien: en este Git Bash,
`grep -c $'\r$'` cuenta también las líneas LF. Los finales de línea se miran
con `tr -cd '\r'` frente a `tr -cd '\n'` o con `git ls-files --eol`.

### 2026-09-29 — REV-CUATRO-FRENTES-001 (octava, novena y décima ronda) — los tres `npm run check` a solas y las pruebas de lo tocado

Los `npm run check` los pasó quien coordina, a solas, cada uno después de la
revisión de su ronda; las cifras salen de los diarios (`r3:check` del flujo
`wf_db3de991-06e`; `r1:check` y `r2:check` del flujo `wf_8a121503-c1f`). En los
tres, lint, typecheck (paquetes y pruebas), test y build con **salida 0**:

- **Sobre la octava**, lo que se commiteó en `f77efb6`: **228 archivos, 4716
  pruebas en verde y 12 omitidas (4728).**
- **Sobre la novena**: **229 archivos, 4741 en verde y 12 omitidas (4753).**
  Más de 10 minutos.
- **Sobre la décima**, `f77efb6` más lo que está sin commitear, que es el
  estado de hoy: **229 archivos, 4751 en verde y 12 omitidas (4763).** Más de
  10 minutos.

Pruebas de lo tocado, según el informe de cada agente (no repetidas aquí):

- **Novena, medida.** `recent-echo.test.ts` con el código de `f77efb6`: 4
  fallan y 12 pasan; con el cambio, 16 de 16. `conversation-owner`,
  `vault-recent-memories`, `recent-echo` y `redact`: 4 archivos, 93 en verde.
  `tsc -b apps/desktop/tsconfig.node.json` y `tsc -p
  packages/shared/tsconfig.tests.json`: salida 0. `eslint` de los tres
  archivos: sin avisos. El `dist` de shared se reconstruyó con `tsc -b
  packages/shared`.
- **Novena, razonamiento.** `reasoning-control` y `providers`: 2 archivos, 207
  en verde; `http-provider-config.test.ts`, 24 de 24. Con `reasoning-control.ts`
  de `HEAD` fallan exactamente las 3 pruebas nuevas de shared. Las dos
  expectativas cambiadas de `providers.test.ts` **no se vieron fallar** sin el
  cambio: el agente importa el `dist`, que ya estaba reconstruido. `tsc` de las
  pruebas de shared y del agente: salida 0.
- **Novena, enganche y pantalla.** `memory-relink` 21, `conversation-relink`
  16, `vault-recap-row` 57, `vault-character-link` 42, `Config.test.ts` 3
  (nuevo) y `conversation-owner` 33, en verde. Con los archivos de `HEAD`, las
  17 pruebas nuevas o cambiadas fallan y ninguna más. `npm run typecheck`:
  salida 0. La suite de `apps/desktop` entera, con la máquina cargada por otros
  agentes: 1997 en verde y 6 caídas por el tope de 20 s en archivos no tocados
  (`account-manager`, `recap-store` y una de `conversation-owner`); a solas
  pasaron las dos últimas y `account-manager` siguió cayendo por tiempo. Los
  checks a solas de arriba sí pasaron enteros.
- **Décima.** `recent-echo`, 18 de 18 (3 fallaban antes del arreglo);
  `memory-relink`, 24 de 24, y `conversation-relink`, 20 de 20, revirtiendo cada
  arreglo por separado: cae 1 prueba con cada uno de los tres de
  `memory-relink`, y 1, 2, 3 y 3 con los cuatro de `conversation-relink`;
  `vault-recap-row`: la prueba nueva de las cifras de `lossy` y `vague` falla
  sin el cambio. `apps/desktop` entera: 116 archivos, 2013 en verde. `tsc` de
  `tsconfig.node` y `tsconfig.renderer` de desktop y `eslint` de lo tocado:
  salida 0.
- Finales de línea: `Config.tsx` sigue en CRLF y los demás `.ts` tocados en LF;
  los documentos, en CRLF.
- `prettier --check` sigue avisando en líneas que ya avisaban en `HEAD`; lo
  añadido se ajusta. `format:check` no entra en `check`.

**La documentación de esta pasada no toca código.** Después de escribirla solo
se ha pasado `vitest run packages/shared/src/docs.test.ts`: **64 de 64 en
verde.** No ejecutado: nada en Electron, ninguna reescritura real por un
CLI, nada contra la pasarela ni contra la API de Z.AI y nada contra una
conversación real. Sin prueba propia: las carreras de una reescritura y del
apunte de `D-105` con el borrado.

### 2026-09-29 — REV-CUATRO-FRENTES-001 (octava ronda) — pruebas de lo tocado y typecheck

**No es un `npm run check` completo**: ni `npm run lint` de todo ni `npm run
build`. Se pasa al final, a solas.

- `npm run typecheck`: **salida 0**, con todo lo de esta ronda escrito (el
  `tsc -b` de construcción incluye las pruebas de `apps/desktop`).
- `eslint` sobre los 26 archivos de código y pruebas tocados: **salida 0.**
- `vitest run packages/shared apps/agent/src/providers apps/desktop/src/renderer`:
  **95 archivos, 2286 en verde y 12 omitidas.**
- `vitest run apps/desktop/src/main/vault apps/desktop/src/shared`: **46
  archivos, 1080 en verde.**
- `vitest run apps/desktop/src/main/ipc`: **19 archivos, 285 en verde**, a solas.
- El resto de `apps/desktop/src/main` (19 archivos): **226 en verde.**
- `account-client.test.ts` a solas: 8 de 8; la prueba del señuelo tarda unos
  11 s sola, y ahora tiene tope de 90 s.
- Pruebas nuevas vistas fallar sin su arreglo, cada mutación sola y el archivo
  restaurado: el suelo de 64 tokens y las etiquetas citadas
  (`reasoning-control`), los nombres en `ecoRecientes`, la firma con dueño por
  turno, las frases de medir, la cumplida que suelta su texto, la espera de AI
  Horde y el aviso de la imagen perdida. Las demás cambian una aserción que con
  el código de antes no se cumple (la reescrita `ready` en `recientes`, los
  textos de la fila y de la confirmación) o prueban una función nueva
  (`sweep`, `lastForeignSequence`).
- Finales de línea: `Config.tsx`, `sse.ts`, `sse.test.ts`,
  `account-client.test.ts` y los documentos siguen en CRLF; los demás `.ts`
  tocados siguen en LF.
- `prettier --check` avisa en 9 de los 10 archivos de código tocados que se
  miraron; casi todo es formato que ya había. No se ha reformateado.

No ejecutado entonces: `npm run check` completo (después, a solas, en verde con
4716: entrada de arriba), `npm run build`, nada en Electron,
nada contra la pasarela ni contra una conversación real. Sin prueba: la carrera
de «Volver a la de antes» con un envío que arranca (se cierra por
compare-and-set, no se ha reproducido) y el cableado de la pasada general en
`handlers.ts` (`relinkCandidates`); `sweep` sí tiene la suya.

### 2026-09-29 — los dos `npm run check` a solas de la revisión de los cuatro frentes (anotados en la octava ronda)

Faltaban aquí, y los documentos decían que no se habían hecho. Los pasó quien
coordina, a solas, sobre el worktree sin commitear; los datos salen de su
diario (`r1:check`, `r2:check` del flujo `wf_db3de991-06e`):

- **Sobre la sexta ronda y los tres frentes** (`F34-RAZONAMIENTO-001`,
  `F33-RECUERDO-ENTERO-001`, `F33-IGUAL-001`), después de su revisión de ocho
  revisores y antes de la séptima ronda: lint, typecheck, test y build con
  salida 0; **228 archivos, 4677 pruebas en verde y 12 omitidas (4689).**
- **Sobre la séptima ronda**, después de su revisión de ocho revisores:
  **salida 1**. 228 archivos, 1 caído; **4699 en verde, 1 caída y 12
  omitidas (4712)**, 440 s. La caída: `account-client.test.ts` › «un correo
  inexistente falla como una contraseña mala», `Test timed out in 20000ms`, sin
  llegar a afirmar nada. A solas pasó tres veces de tres (8 de 8). Como vitest
  falló, el build no llegó a correr. La octava ronda le da a esa prueba tope
  propio (arriba).

### 2026-09-29 — REV-CUATRO-FRENTES-001 (séptima ronda) — typecheck, lint y pruebas por partes

**No es un `npm run check` completo**: ni `npm run lint` de todo ni `npm run
build`. Se pasa al final, a solas.

- `npm run typecheck`: **salida 0** (con todo lo de esta ronda escrito).
- `eslint` sobre los 24 archivos de código y pruebas tocados: **salida 0.**
- `vitest run apps/desktop/src/main/ipc`: **19 archivos, 281 pruebas en verde.**
- `vitest run apps/desktop/src/renderer apps/desktop/src/main/vault
  apps/desktop/src/shared packages/shared apps/agent/src/providers`: **141
  archivos, 3354 en verde y 12 omitidas.**
- Integración de la reescritura (`memory-relink-store`, `memory-relink`,
  `conversation-relink`): **3 archivos, 33 en verde**, a solas.
- Mutaciones, cada una aplicada sola, con su prueba y el archivo restaurado
  byte a byte (`scratchpad/r7/mutate.py`): **21 de 21 fallan su prueba** —las
  tres reglas nuevas de la guarda, el encargo, la vuelta con herramientas, el
  bloque vacío, el cierre sin apertura, `DeepSeek-V4.1-Pro`, `repairSlicedMemory`
  antes del CLI, la ficha retroactiva al enganchar, `stalledThisSession`, borrar
  sin fila, el control en los dos lados, `erasingInFlight` en el envío, la
  reescrita solo `applied` en `recientes`, `relinkOutcome`, `pending` al olvidar
  con índice, `ecoRecientesControl` solo con la casilla, y en pantalla las
  añadidas, la pendiente sin memoria y la atascada. Las dos primeras reglas de
  la guarda no las distinguía la primera prueba (cada una tapaba a la otra): se
  añadieron dos pruebas que las separan, y entonces fallaron.
- Finales de línea, por bytes y con `git ls-files --eol`: `Config.tsx`,
  `vault-recap.ts`, `ipc.test.ts`, `sync.ts` y los documentos siguen en CRLF;
  `handlers.ts`, `Vault.tsx`, `useVault.ts`, `ipc.ts` y los demás `.ts` tocados
  siguen en LF.

No ejecutado: `npm run check` completo, `npm run build`, nada en Electron, nada
contra la pasarela ni contra una conversación real.

### 2026-09-29 — F33-IGUAL-001 — pruebas de lo tocado, `npm run typecheck` y lint

**No es un `npm run check` completo**: ni `npm run lint` de todo ni
`npm run build`. Se pasa al final, a solas. La máquina estaba cargada (varios
procesos ajenos con mucha CPU): `npm run typecheck` tardó más de 10 minutos.

- `vitest run` de `vault-relink`, `vault-image-request`, `memory-relink-store`,
  `memory-relink`, `vault-character-link`, `vault-recap-row` y
  `relation-selection`: **7 archivos, 319 pruebas en verde.** Después de los
  últimos cambios, `vault-character-link`, `relation-selection`,
  `conversation-relink` y `memory-relink` en serie: **4 archivos, 116 en verde.**
- `conversation-relink.test.ts` (integración, almacenes de verdad): **7 en
  verde** a solas. En paralelo con otros tres archivos, su primera prueba cayó
  por tiempo (20 s); ahora lleva tope propio de 90 s.
- `ipc.test.ts` (86) y `private-turn-image.test.ts` (17): **en verde.**
- Guardas y vecinos: `renderer-effect-deps` (4), `owner-single-source` (4),
  `vault-recap` (57), `conversation-recap` (50) y `docs.test.ts` (64): **en
  verde.**
- `conversation-owner.test.ts`, **no tocado por este frente** (su montaje no pasa
  `memoryRelinks`): **30 en verde y 1 caída por tiempo** («apagado: el prompt es
  el de un personaje sin el campo…», 23,5 s contra el tope de 20 s), también a
  solas. Monta dos bóvedas y envía dos turnos; es tiempo, no una aserción. Queda
  para el `npm run check` a solas.
- `npm run typecheck`: **salida 0**, dos veces; la segunda, con todo lo de este
  turno ya escrito.
- `eslint` sobre los 22 archivos tocados: **salida 0.**
- Mutaciones, cada una falla su prueba y se restaura el archivo: `replySpeaker`
  con la firma de antes; `isProfilePhotoOf` aceptando cualquier imagen con su
  `characterId`; `decideRelink` sin contar las recortadas; sin la guarda del
  resumen; `relinkBound` sin comparar la fecha; el resumen de `D-105` y la sonda
  leyendo `latestMemory` a secas; y el enganche sin copiar la foto.
- La prueba nueva de `relation-selection.test.ts` («una enganchada cuya
  relectura se negó no calla nada») **pasa sin cambio de código**: fija un
  comportamiento que ya existía y que el diseño describía mal.

### 2026-09-28 — F33-RECUERDO-ENTERO-001 — pruebas de lo tocado, `npm run typecheck` y lint

**No es un `npm run check` completo**: ni `npm run lint` de todo ni
`npm run build`. Se pasa al final, a solas.

- `vitest run packages/shared`: **54 archivos, 1459 pruebas en verde.**
- `vitest run apps/desktop/src/main/ipc`: **18 archivos, 270 pruebas en verde.**
- `vitest run apps/desktop/src/main/vault apps/desktop/src/renderer`: 65
  archivos, 1207 en verde y **2 fallos por tiempo** (`account-client.test.ts` y
  `account-manager.test.ts`, «Test timed out in 20000ms», argon2 con la máquina
  cargada). Esos dos archivos a solas: **34 pruebas en verde.**
- `npm run typecheck`: **salida 0.**
- `eslint` sobre los archivos tocados: **salida 0.** Prettier sobre los dos
  archivos de prueba escritos enteros: aplicado.
- Mutaciones: las pruebas nuevas de `vault-prompt-recent.test.ts` (5) y la de
  `clampRecapMemory` fallan con `vault-prompt.ts` y `vault-recap.ts` de `HEAD`;
  la de `conversation-memory.test.ts` falla con el `slice` devuelto a
  `normalizeConversationMemory`; las dos de la salvaguarda fallan quitando por el
  final (`pop`) en vez de por lo más viejo. La del control fijado a mitad de turno
  no se ha comprobado contra una versión que eligiera la tercera al final.

### 2026-09-28 — F34-RAZONAMIENTO-001 — pruebas de lo tocado, `npm run typecheck` y lint

**No es un `npm run check` completo**: ni `apps/desktop` entero, ni
`npm run lint` de todo, ni `npm run build`. Se pasa al final, a solas.

- `vitest run packages/shared apps/agent/src/providers
  apps/desktop/src/renderer/http-provider-config.test.ts`: **63 archivos, 1857
  pruebas en verde y 12 omitidas.**
- `vitest run apps/agent`: **29 archivos, 773 pruebas en verde y 12 omitidas.**
- `npm run typecheck`: **salida 0.**
- `eslint` sobre los 14 archivos tocados: **salida 0.** Prettier sobre los
  bloques nuevos: sin cambios pendientes en lo escrito hoy.
- Mutaciones: las siete pruebas clave fallan con el cambio quitado (ver
  `CHANGELOG-WORK.md`).
- **No probado contra la pasarela real ni visto en pantalla** (`LA-055`).

### 2026-09-28 — REV-TRES-ENCARGOS-001, sexta ronda — pruebas de `apps/desktop` enteras, `npm run typecheck` y lint de lo tocado

**No es un `npm run check` completo**: ni las pruebas de los demás paquetes, ni
`npm run lint` de todo, ni `npm run build`. Se pasa al final, a solas.

- `vitest run apps/desktop packages/shared/src/docs.test.ts`: **113 archivos,
  1973 pruebas en verde, salida 0** (236 s). Son 11 más que en la quinta ronda
  (1962): las nuevas de esta.
- `npm run typecheck` (`tsc -b tsconfig.build.json` y `typecheck:tests`):
  **salida 0**, pasado dos veces, la segunda con todo el código ya escrito.
- `eslint` de los 16 archivos `.ts`/`.tsx` tocados: salida 0. `prettier --check`
  avisa en diez, pero nueve ya avisaban en `HEAD` y el décimo, `ipc.test.ts`, es
  por el CRLF de la copia de trabajo: solo se tocaron dos comentarios.
- Comprobadas FALLANDO sin el arreglo, quitándolo a mano y volviéndolo a poner
  (`scratchpad/mutar.py`):
  - sin el tramo `turn-image` en el coordinador: las tres nuevas de
    `vault-lock-coordinator.test.ts` fallan (3 de 23);
  - el envío esperando la imagen como `image`: falla la de
    `private-turn-image.test.ts` (1 de 17);
  - sin la guarda del borrado: falla «borrar una conversacion que esta
    contestando» (1 de 18);
  - sin la retirada del `catch` del envío: fallan «si la llamada LANZA…» y «si
    LANZA en el primer mensaje…» (2 de 18). La de «LANZA con otra línea
    detrás» pasa igual, como debe: afirma que no se toca nada;
  - sin `spellingRoot`, sin «leer» en la tabla, con el prefijo en los verbos de
    la tabla o con «page» en vez de «pague»: falla en cada caso su prueba de
    `raise-roots.test.ts` (1 de 16);
  - con `trimEnd()` otra vez en `vault-character-link.ts`: falla la nueva (1 de
    35).
- «Ya salió», con el texto inventado del revisor de la quinta
  (`scratchpad/lente2/medir.ts` y `adversarias.ts`; orientación, no medida):
  paráfrasis **40 de 48** (antes 38; con la regla exacta, 25); neutras 0 de 480
  pares y 0 de 40 turnos; mismo tema sin sacarla 0 de 24; cruzadas 0 de 792;
  adversarias **3 de 45** (antes 4: el falso de «cuéntame» ya no pasa).
- Finales de línea comprobados por bytes: `ipc.test.ts`, `sync.ts` y todos los
  documentos siguen en CRLF; los demás `.ts` tocados siguen en LF. (Corregido el
  29/09: aquí decía que también `handlers.ts`, `Vault.tsx`, `useVault.ts` e
  `ipc.ts` estaban en CRLF, y `git ls-files --eol` da `w/lf` en los cuatro; todo
  apunta a que nunca lo estuvieron. Cada archivo es coherente por dentro.)

No ejecutado: `npm run check` completo, `npm run build`, nada en Electron, nada
contra una conversación real.

### 2026-09-28 — REV-TRES-ENCARGOS-001 — los `npm run check` a solas tras la cuarta y la quinta ronda (anotados en la sexta)

Faltaban aquí, aunque tres documentos ya los daban por hechos. Los pasó quien
coordina, cada uno a solas y después de la revisión de cinco revisores de su
ronda; los datos salen de su diario (`r2:check`, `r3:check`):

- **Tras la cuarta ronda:** lint, typecheck, test y build con salida 0; **222
  archivos, 4520 pruebas en verde y 12 omitidas (4532)**, 235 s.
- **Tras la quinta ronda:** lint, typecheck, test y build con salida 0; **222
  archivos, 4531 pruebas en verde y 12 omitidas (4543)**. Es el estado
  commiteado en `a45953b`.

Con el de tras la tercera (abajo, 4511), son las tres rondas de cinco revisores
con su `npm run check` a solas en verde.

### 2026-09-28 — REV-TRES-ENCARGOS-001, quinta ronda — pruebas de `apps/desktop` enteras, typecheck y lint de lo tocado

**No es un `npm run check` completo**: ni las pruebas de los demás paquetes, ni
`npm run lint` de todo, ni `npm run build`.

- `vitest run apps/desktop packages/shared/src/docs.test.ts`: **113 archivos,
  1962 pruebas en verde, salida 0** (276 s).
- `tsc -p apps/desktop/tsconfig.renderer.json --noEmit` y
  `tsc -p apps/desktop/tsconfig.node.json --noEmit`: sin errores.
- `eslint` de los nueve archivos de código y pruebas tocados: salida 0.
- Comprobadas FALLANDO sin el arreglo, quitándolo a mano y volviéndolo a poner:
  «un envío por conversación» (`private-turn-vault-lock.test.ts`; sin la guarda,
  el segundo envío se queda esperando al modelo y la prueba caduca) y «ficha de
  solo espacios» (`conversation-owner.test.ts`). Las nuevas de `raise-roots` y
  §33 no se han visto fallar quitando el arreglo; los mismos pares y los tres
  casos daban `false` con el código anterior en el script del revisor
  (`medir-ya-salio-2.ts`), ejecutado antes de tocar nada.
- «Ya salió», con el texto inventado del revisor (orientación, no medida):
  paráfrasis **29 de 32** (antes 25; con la regla exacta, 17); neutras 0 de 600
  pares y 0 de 40 turnos; cruzadas 0 de 448; adversarias del mismo tema 10 de
  136, las mismas que antes. Regla vieja frente a nueva sobre 274 palabras
  inventadas elegidas para romperla (`diff-roots.ts`): 89 pares nuevos, todos del
  mismo verbo o su sustantivo salvo «sentarnos»~«sentir»; ninguno perdido.
- Finales de línea comprobados por bytes: los documentos siguen en CRLF;
  `raise-roots*.ts`, `relation-selection.test.ts`,
  `private-turn-vault-lock.test.ts` y `conversation-owner.test.ts` siguen en LF.
  (Corregido el 29/09, octava ronda: aquí decía que también `handlers.ts`,
  `Vault.tsx` y `useVault.ts` estaban en CRLF; por bytes son LF y `git ls-files
  --eol` da `w/lf` en los tres, lo mismo que se corrigió en el bloque de la
  sexta.)

### 2026-09-28 — REV-TRES-ENCARGOS-001, cuarta ronda — pruebas de `apps/desktop` enteras, typecheck y lint de lo tocado

**No es un `npm run check` completo**: no se han pasado las pruebas de los demás
paquetes, ni `npm run lint` de todo, ni `npm run build`.

- `vitest run apps/desktop packages/shared/src/docs.test.ts`: **113 archivos,
  1951 pruebas en verde, salida 0** (197 s). Después, un cambio de una línea en
  `handlers.ts` (el registro dice si la retirada ocurrió de verdad) y otra vez
  `private-turn-vault-lock`, `private-turn-image` y `private-turn-pending-pacing`:
  38 de 38.
- `tsc -b tsconfig.build.json` (todos los paquetes, con el renderer): salida 0.
  `typecheck:tests` no se ha pasado: no cubre `apps/desktop`, que no se tocó
  fuera de ahí.
- `eslint` de los 21 archivos tocados: salida 0.
- Comprobadas FALLANDO sin el arreglo, quitándolo a mano y volviéndolo a poner:
  las dos nuevas de `private-turn-vault-lock.test.ts` (el turno que lanza y «otra
  línea detrás») y dos de `sync.test.ts` (conversación con envío en curso y envío
  que empieza mientras baja): 4 fallidas, 23 en verde.
- «Ya salió», con texto inventado en el scratchpad (`r4/medir.ts`; orientación, no
  medida): 16 de 28 paráfrasis (13 de 19 cortas, antes 14; 3 de 9 largas, igual),
  0 falsos en 510 pares neutros, 4 de 18 respuestas largas del mismo tema con
  alguna nota (igual que antes). El falso fabricado por el revisor (`falso.ts`)
  ya no pasa. Variantes para citas largas, medidas y descartadas: `D-104`.

Antes de esta ronda, **el `npm run check` completo tras la tercera** (lo pasó quien
coordina, con la parte de pantalla ya hecha): lint, typecheck, test y build con
salida 0; **222 archivos, 4511 pruebas en verde y 12 omitidas (4523)**, 266 s;
`account-manager.test.ts` pasó sin caducar.

No ejecutado en esta ronda: `npm run check` tras la cuarta (lo pasó después quien
coordina: ver la entrada de la sexta ronda, arriba), nada en Electron, nada
contra una conversación real.

### 2026-09-28 — REV-TRES-ENCARGOS-001, tercera ronda (main, shared y documentos) — pruebas de lo tocado y `npm run typecheck`

**No es un `npm run check` completo**: falta la parte de pantalla de esta ronda,
que hace otro agente, y el check va después.

- `npm run typecheck` (los paquetes y `typecheck:tests`): **salida 0**.
- `eslint` de los diez archivos de código tocados: salida 0.
- `vitest run apps/desktop/src/main/ipc apps/desktop/src/main/vault
  packages/shared/src/docs.test.ts apps/desktop/src/shared/model-selection.test.ts`:
  **54 archivos, 1166 pruebas en verde, salida 0** (224 s).
- `account-manager.test.ts` sola, tres veces seguidas: 26 de 26 cada vez. La
  prueba que caducó con la suite entera («permite elegir una contraseña nueva…»)
  tardó 8,9 s, 11,3 s y 9,0 s; el archivo entero, 106 s, 128 s y 111 s. Es carga,
  no un fallo: ahora esa prueba tiene 60 s.
- Comprobadas FALLANDO sin el arreglo, quitándolo a mano y volviéndolo a poner:
  las dos de la doble retirada (`private-turn-vault-lock.test.ts`: 2 fallidas, 8
  en verde), la de la espera de la imagen (`private-turn-image.test.ts`: 1
  fallida, 16 en verde) y la de las paráfrasis (`relation-selection.test.ts`: 1
  fallida, 57 en verde).
- Regla estricta de «ya salió», con texto inventado en el scratchpad (no es
  medida): 7 de 9 paráfrasis reconocidas (antes 2 de 9), 0 falsos en 80 pares
  neutros y 0 en 168 pares que usan a propósito los mismos verbos.

No ejecutado: la suite entera, `npm run build`, nada en Electron ni en pantalla,
nada contra una conversación real.

### 2026-09-28 — REV-TRES-ENCARGOS-001, segunda ronda — `npm run check`

**220 archivos, 4489 pruebas en verde y 12 omitidas (4501), salida 0.** Los cuatro
pasos: lint, typecheck (con `typecheck:tests`), test (345 s) y build.

**La pasada anterior no era reproducible.** La entrada de abajo dice «4475 en
verde, salida 0», pero quien coordina volvió a pasarla y salió en ROJO: 1 fallida
(`conversation-owner.test.ts`, «engancha con la ficha de la boveda…»), 4474 en
verde. La prueba pasaba sola (26 de 26) y fallaba con la suite entera: esperaba
una tarea de fondo con un temporizador de 30 ms. Arreglado con `vi.waitFor` en
las tres esperas de ese archivo.

Antes de la pasada entera, en verde por separado: `npm run typecheck`, `npm run
lint` y los archivos de prueba tocados con `vitest run`.

**Pruebas nuevas o cambiadas:** `conversation-owner.test.ts` (+4: la ficha
editada llega a una nacida y a una enganchada y se sella una vez, una vacía no
borra la sellada, `ecoOtras` apagado; y `fuera`, `sinIndice` y `ecoOtras` en la
encendida); `providers.test.ts` (+2: `--no-session-persistence` y `--ephemeral`,
con la línea real de `claude --help` 2.1.267); `private-turn-image.test.ts` (+2:
el texto se guarda antes de generar, y un fallo al guardar la imagen deja el
turno con su texto); `vault-recent-memories.test.ts` (+3);
`vault-prompt-recent.test.ts` (+1); `vault-pending-pacing.test.ts` y
`private-turn-pending-pacing.test.ts` (la regla de la promesa que no consta, con
el literal viejo y el nuevo); `relation-selection.test.ts` (citas de una o dos
raíces); `account-manager.test.ts` (+1, cierre antes del servidor);
`vault-lock-reset.test.ts` (+1); `vault-character-link.test.ts`.

**Comprobado que la prueba sirve, razonado y no ejecutado contra el código
viejo:** la de la ficha editada exige «QUIEN ERES» con la ficha nueva, y antes
`owner()` devolvía la sellada; la del orden de la imagen exige 2 turnos guardados
al llegar el medio, y antes había 1. No se volvió a ejecutar contra el código
anterior.

**No probado:** nada en pantalla ni con Electron de verdad; que los CLI de
verdad dejen de escribir la sesión con esos flags (solo se comprobó que la ayuda
los anuncia; no se miraron sus carpetas de sesiones, a propósito); nada medido
contra una conversación real. **Sin revisión independiente** entonces; después
la revisaron siete revisores junto con la primera, y de ahí salió la tercera
ronda.

### 2026-09-28 — REV-TRES-ENCARGOS-001 — `npm run check`

**220 archivos, 4475 pruebas en verde y 12 omitidas (4487), salida 0.** Los cuatro pasos: lint, typecheck (con `typecheck:tests`),
test y build.

Antes de la pasada entera, en verde por separado: `npm run typecheck`, `npm run
lint` y los archivos de prueba tocados con `vitest run`.

**Comprobado que la prueba sirve:** la de `conversation-owner.test.ts` «una
conversación del Studio anterior que soltó y volvió a elegir a Nora sigue con su
ficha» se ejecutó ANTES de reconstruir `packages/shared` con el arreglo y falló:
el prompt salía sin «QUIEN ERES». Después, en verde. La simulación de los
revisores (`pacing-sim.ts`, fuera del repositorio, con texto inventado y la
selección y el compositor reales) daba bloque y nota juntos en los mensajes 5, 9…;
tras el arreglo, `ambos: 0` en 16 mensajes.

**No probado:** nada en pantalla ni con Electron de verdad; que Windows entregue
`lock-screen` (`LA-053`); nada medido contra una conversación real (`LA-054`,
`LA-052`). **Sin revisión independiente de estos arreglos** entonces; después
los revisó una segunda ronda de revisores, y de ahí salió la segunda ronda.

### 2026-09-25 — SEG-BOVEDA-001 — `npm run check`

**220 archivos, 4452 pruebas en verde y 12 omitidas (4464).** Los cuatro pasos en
verde (salida 0): lint, typecheck (con `typecheck:tests`), test y build. Antes,
`npm run typecheck` y `vitest run apps/desktop` (110 archivos, 1831 pruebas) en
verde por separado.

Pruebas nuevas, todas en verde en esa pasada: `vault-lock-coordinator.test.ts`
(18, con el `setInterval` real bajo relojes falsos, una bóveda real con Argon2
rápido y un `EventEmitter` como `powerMonitor`), `vault-service.test.ts` (la que
exigía que leer fuera actividad, reescrita, y 9 nuevas: esperas, su tope, el
hecho que reciben los oyentes, oyentes que fallan), `ipc/private-turn-vault-lock.test.ts`
(8: envío cortado antes y después de guardar la respuesta, bóveda cerrada de
entrada, y la presencia con y sin foco o ventana), `ipc/catalog-lock.test.ts` (2),
un caso nuevo en `relation-sync.test.ts` y otro en `recap-sync.test.ts`,
`main/index-wiring.test.ts` (4, estática), `main/renderer-effect-deps.test.ts` (4,
estática), `renderer/vault-presence.test.ts` (5) y `shared/vault-lock.test.ts` (4).

**Comprobado que sirven, quitando cada arreglo a mano y restaurándolo después:** la
de `relation-sync` falla («expected [ {…} ] to have a length of +0 but got 1»), la
de `recap-sync` igual, y la estática falla con `pages\Vault.tsx:3862` al volver a
poner `vault` en las dependencias del visor, y con `clearError` al volver a
devolverlo como flecha.

Centinela de privacidad del coordinador: con una contraseña inventada y un texto
testigo sellado con una subclave, se abre y se cierra por los siete motivos; ni la
contraseña ni el testigo aparecen en los registros, y cada campo es un número, un
booleano o un valor de los enumerados cerrados.

**No probado:** nada en pantalla ni con Electron de verdad; que `powerMonitor`
emita `lock-screen`, `unlock-screen` y `suspend` en este Windows (`LA-053`).

### 2026-09-25 — F33-ENGANCHE-LOCAL-001 y F33-RECUERDO-001 — `npm run check`

**213 archivos, 4396 pruebas en verde y 12 omitidas (4408).** Los cuatro pasos en
verde: lint, typecheck (con `typecheck:tests`), test y build. Línea base antes de
tocar nada: `npm run typecheck` en verde.

Pruebas nuevas, todas en verde en esa pasada: `vault-owner.test.ts` (18),
`vault-recent-memories.test.ts` (9), `vault-prompt-recent.test.ts` (6),
`conversation-owner-store.test.ts` (11), `relation-sync-owner.test.ts` (7),
`recent-echo.test.ts` (4), `owner-single-source.test.ts` (3),
`ipc/conversation-owner.test.ts` (19, con boveda, conversaciones, enganches e
indice DE VERDAD en una carpeta temporal), `ipc/character-recent-memories.test.ts`
(9) y `renderer/vault-character-link.test.ts` (29).

Lo que fijan, entre otras cosas: la causalidad (un evento que cita a otro le gana
aunque su equipo tenga menos turnos); `list().characterId === owner().characterId`;
la carrera del cursor (una pasada que empezó sin dueño escribe un cursor que nace
inválido y la siguiente relee desde el turno 0); el prompt byte a byte igual con la
casilla apagada; que el registro del enganche no lleva ni ids ni nombres; y que
mandar un personaje a una conversación empezada se rechaza sin llamar al modelo.

**No probado:** nada en pantalla (`LA-052`).

### 2026-09-25 — F33-VARIEDAD-001 — `npm run check` tras el último cambio

**200 archivos, 4220 pruebas en verde y 12 omitidas (4232).** Los cuatro pasos en verde: lint, typecheck (con
`typecheck:tests`), test y build. Ejecutado después del último cambio del día, que
fue una cadena de texto de `vault-reply-guidance.ts`.

Antes, el flujo de implementación pasó `npm run check` tres veces en verde (200
archivos; 4.219 y 4.220 pruebas). **Las tres pasadas estaban en verde también
mientras había defectos importantes abiertos**: el verde dice que no se ha roto
nada, no que el texto que lee Lía sea bueno.

Las pruebas de las notas usan las constantes exportadas y no copian el texto, así
que cambiar una frase no rompe ninguna. Lo que sí vigilan: que apagado el prompt
sale byte a byte igual, y que ninguna nota lleve el vocabulario de la plantilla
observada.

**Lo NO ejecutado:** nada se ha visto en pantalla, y el medidor no se ha leído
sobre ninguna conversación real.

### 2026-09-23 — borrar la memoria propia — cuatro pasadas de `npm run check`

**Todas las cifras se midieron en esta sesión.** `npm run check` son cuatro pasos
—lint, typecheck (incluido `typecheck:tests`), test y build— y se ejecutó entero
después de cada ronda de arreglos, no sólo al final.

| Ronda | Archivos | Pruebas en verde | Resultado |
| --- | --- | --- | --- |
| 1 — ver y borrar | 193 | 4.069 | los cuatro pasos OK |
| 2 — integridad | 193 | 4.086 | los cuatro pasos OK |
| 3 — verdad en pantalla | 193 | 4.086 | los cuatro pasos OK |
| 4 — los tres últimos | 194 | **4.107** | los cuatro pasos OK |

12 pruebas omitidas en todas las pasadas, 0 fallidas. Duración del paso de
pruebas entre 186 y 292 s. Lo más lento: `apps/agent/src/runtime/host.test.ts`
(24 pruebas, 97,6 s) y `packages/vault-crypto/src/account.test.ts` (16, 47,1 s).

**Lo que estas cifras NO prueban, y conviene tenerlo delante:** las cuatro pasadas
estaban en verde **también cuando había 13 defectos abiertos**, incluidos tres de
pérdida de datos. El verde salió de las pruebas; los defectos, de cinco revisores
adversariales leyendo el código. Una cosa no sustituye a la otra.

**Comprobación de cada arreglo:** cada prueba nueva se ejecutó contra el código
**anterior** para verificar que falla. Sin eso, una prueba nueva en verde no
demuestra que el arreglo haga algo.

**Regresión, comprobada en el diff y no de memoria:** en todo el diff de pruebas
hay **dos** líneas borradas —un `import` reordenado y un `montaje.sellada ?? null`
que pasa a variable mutable para que el borrado se note en la lectura siguiente,
que afirma **más**, no menos—. Los quince archivos siguen en CRLF de punta a punta
(el aviso «LF will be replaced by CRLF» de git es de la normalización del índice,
no del worktree: `grep -c` da 100 % de líneas con CR).

**Lo NO ejecutado, y es lo de siempre:** nadie ha abierto Studio ni ha
desbloqueado la bóveda. Cero comprobaciones de pantalla.

### 2026-09-21 — F30-REPARTO-001 — el interruptor del reparto, y lo que cuesta encenderlo

Pasada de **sólo `.md`**: el código venía de la tanda anterior de esta misma
sesión y aquí no se tocó ni una línea. Aun así se ejecuta todo, porque decir «no
debería moverse» no es lo mismo que haberlo mirado. **Todas las cifras de abajo
se midieron en esta pasada; ninguna viene de otra entrada.**

Lo primero, las dos familias de pruebas del ajuste —la del núcleo puro y la del
verbo IPC—, que son las que fijan que con el interruptor apagado no cambia nada:

```
node_modules\.bin\vitest.cmd run packages/shared/src/vault-image-cast.test.ts apps/desktop/src/main/ipc/character-image-cast.test.ts
 ✓ packages/shared/src/vault-image-cast.test.ts (20 tests)
 ✓ apps/desktop/src/main/ipc/character-image-cast.test.ts (11 tests)
 Test Files  2 passed (2)
      Tests  31 passed (31)
   Duration  5.57s
```

Exit 0. La primera de las 20 es la que manda —«con el ajuste APAGADO no cambia
absolutamente nada»— y compara contra el **valor literal** escrito a mano en el
archivo de pruebas, no contra otra llamada a la misma función: comparar una
función consigo misma pasa igual de bien cuando las dos ramas están rotas.

**Las medidas de tamaño, hechas aquí y no heredadas.** Se ejecutó el módulo
compilado (`packages/shared/dist/vault-image-request.js`) con la misma entrada
que usa el guardián de tamaño —las cuatro imágenes guardadas, pudiendo generar—:

| estilo      | `character-only` | `both` | diferencia |
| ----------- | ---------------- | ------ | ---------- |
| `prose`     | 6.474            | 6.411  | −63        |
| `tags`      | 6.478            | 6.415  | −63        |

El tope es 6.500 y **no se tocó**: encender el ajuste acerca menos al límite, no
más, porque las dos redacciones son excluyentes y la nueva es más corta. Los dos
números de la columna apagada son exactamente los que dejó escritos
`F29-POSTURA-004`, y llamar a la función sin el quinto parámetro devuelve el
mismo texto que llamarla con `character-only` —comprobado con una comparación de
cadenas, no por el tamaño—.

**El negativo, byte a byte.** El valor de `VAULT_IMAGE_NEGATIVE` que devuelve el
módulo es:

```
2girls, multiple girls, 2boys, multiple people, another person, camera, holding camera, holding phone, smartphone, selfie, taking a photo
```

Se comparó con la lista que tiene `HEAD` —extraída del archivo con
`git show HEAD:packages/shared/src/vault-image-request.ts`— y los once elementos
salen en el mismo orden: el refactor a constante más spread no movió nada.
`withoutSecondPersonBans()` sobre ese mismo texto devuelve los ocho restantes,
con `2girls` y `multiple girls` delante, que es lo que tenía que conservar.

La suite entera, ejecutada **después** de escribir los cinco archivos `.md`:

```
npm test
 Test Files  192 passed (192)
      Tests  4036 passed | 12 skipped (4048)
   Duration  223.03s
```

Exit 0, capturado sin tubería de por medio. (Se había ejecutado también antes de
escribir la documentación, con los mismos recuentos y 229,27 s; la duración
cambia entre corridas y por eso no dice nada.) Sube de los 190 archivos y 3.996
pruebas de `F29-POSTURA-005` por los dos archivos nuevos del ajuste y por las
pruebas añadidas en `character-store.test.ts` y `ipc.test.ts`.

Y el único archivo de pruebas que mira documentación, ejecutado **después** de
escribir los cinco `.md` de esta tanda:

```
node_modules\.bin\vitest.cmd run packages/shared/src/docs.test.ts
 Test Files  1 passed (1)
      Tests  64 passed (64)
   Duration  2.03s
```

Exit 0. **Y lo que ese archivo NO cubre, que hay que repetirlo cada vez:**
ninguna prueba del repositorio lee `DECISIONS.md`, `PROJECT-STATE.md`,
`CURRENT-TASK.md`, `CHANGELOG-WORK.md` ni `TEST-RESULTS.md`. De ellos se ha
comprobado lo que se puede sin una prueba: que siguen en UTF-8 con finales CRLF
(`file`), y que **cada ancla de inserción aparecía exactamente una vez** antes de
escribir —el script que hizo los cambios aborta si no, y no abortó—.

**Lo que ninguna de estas cifras dice**, y es lo que importa del ajuste: que una
imagen con dos figuras salga bien. **No se ha generado ninguna.** Las pruebas
fijan qué texto sale hacia el generador, nunca que el generador obedezca.

### 2026-09-18 — F29-POSTURA-005 — la tanda de documentación, comprobada igual

Pasada de **sólo `.md`**: no se tocó una línea de código. Aun así se ejecuta la
suite, porque decir «no debería moverse» no es lo mismo que haberlo mirado. Todo
lo de abajo se midió en esta pasada; **ninguna cifra viene de otra entrada**.

Lo primero, el único archivo de pruebas que mira documentación: comprueba que
los archivos de contexto obligatorios existen, que los comandos citados en ellos
existen de verdad en el `package.json`, que `CLAUDE.md` y `AGENTS.md` no se
contradicen y que no hay secretos ni rutas personales versionados.

```
node_modules\.bin\vitest.cmd run packages/shared/src/docs.test.ts
 Test Files  1 passed (1)
      Tests  64 passed (64)
   Duration  703ms
```

**Y lo que ese archivo NO cubre, que hay que decirlo:** ninguna prueba del
repositorio lee `DECISIONS.md`, `PROJECT-STATE.md`, `CURRENT-TASK.md`,
`CHANGELOG-WORK.md` ni `TEST-RESULTS.md`, que son los cinco que cambió esta
tanda. Lo que se ha comprobado de ellos es lo que se puede comprobar sin una
prueba: que siguen en UTF-8 con finales CRLF (`file`), que los títulos de sección
de `D-096` quedan en orden y separados por línea en blanco, y que **cada ancla de
inserción aparecía exactamente una vez** antes de escribir: los scripts que
hicieron los cambios abortan si no, y ninguno abortó.

La suite entera, ejecutada **después** de escribir los cinco archivos:

```
npm test
 Test Files  190 passed (190)
      Tests  3996 passed | 12 skipped (4008)
   Start at  17:55:50
   Duration  138.08s
[exited with code 0]
```

La misma suite se había ejecutado **antes** de tocar nada, para tener la línea
base: `190 passed`, `3996 passed | 12 skipped`, `139.61s`, exit 0. Las dos
ejecuciones dan lo mismo, que es justo lo que tenía que pasar: un `.md` no mueve
la suite, y ahora está comprobado en vez de supuesto.

Lo medido aparte, con `git show HEAD` sobre los dos archivos que borró
`F29-POSTURA-003`, porque la cabecera nueva de `D-095` cita esas cifras:

```
git show HEAD:packages/shared/src/vault-image-orientation.ts      | grep -c ''  -> 471
git show HEAD:packages/shared/src/vault-image-orientation.test.ts | grep -c ''  -> 251
```

**Lo que sigue sin comprobarse aquí, y no lo comprueba ninguna suite:** que el
generador obedezca. Las doce generaciones que sostienen `D-096` son de la
pantalla de Daniel; este archivo sólo puede decir que el texto llega donde tiene
que llegar. No se ejecutó `npm run lint`, `npm run typecheck` ni `npm run build`
en esta pasada: no hay código nuevo que compilar, y decir que se ejecutaron
sería exactamente el defecto que esta tanda documenta.

### 2026-09-18 — F29-POSTURA-004 — el bloque con la regla del angulo, en verde

Ejecutado en esta pasada, en el worktree real y con el bloque ya cambiado.
Ninguna cifra viene de otra entrada.

Focalizada sobre el único archivo de pruebas afectado:

```
node_modules\.bin\vitest.cmd run packages/shared/src/vault-image-request.test.ts
 Test Files  1 passed (1)
      Tests  128 passed (128)
```

La matriz entera, que es lo que descarta que el cambio del bloque haya roto algo
que lo lee desde otro paquete:

```
npm run lint       eslint, sin salida
npm run typecheck  tsc -b tsconfig.build.json + los seis tsconfig.tests.json, sin salida
npm test           Test Files  190 passed (190)
                        Tests  3996 passed | 12 skipped (4008)
                     Duration  136.53s
npm run build      tsc -b en todos los paquetes, sin errores
```

El guardián de tamaño, medido aparte llamando a `buildVaultImageInstruction` con
las mismas cuatro imágenes que usa su prueba, porque la prueba sólo dice «menos
de 6.500» y el margen es el dato que importa:

```
prose  6474   (antes del cambio: 6452)
tags   6478   (antes del cambio: 6456)
```

Margen restante 22 caracteres sobre el tope de 6.500, que **no se ha subido**.

Lo que **no** está comprobado y no se puede comprobar aquí: que el generador
obedezca la regla nueva. Las pruebas fijan que el texto llega al bloque y que las
etiquetas descartadas ya no aparecen; que el modelo escriba prompts mejores y que
la imagen salga en el ángulo pedido lo dice la pantalla de Daniel o no lo dice
nadie.

### 2026-09-18 — F29-POSTURA-003 — todo lo que tocaba el desambiguador, en verde

Ejecutado en esta pasada, en el worktree real y con el módulo ya borrado.
Ninguna cifra viene de otra entrada.

Focalizada sobre los tres archivos afectados —el plan, su política y el bloque de
instrucciones que menciona las etiquetas—:

```
node_modules\.bin\vitest.cmd run packages/shared/src/vault-image-plan.test.ts packages/shared/src/vault-image-plan-policy.test.ts packages/shared/src/vault-image-request.test.ts
 Test Files  3 passed (3)
      Tests  180 passed (180)
```

La matriz entera, que es lo que descarta que el borrado se haya llevado por
delante algo de otro sitio:

```
npm run lint        -> sin salida (limpio)
npm run typecheck   -> limpio (build + typecheck:tests)
npm test            -> Test Files  190 passed (190)
                       Tests  3991 passed | 12 skipped (4003)
                       Duration 165.31s
npm run build       -> completo, sin errores
```

Los 12 saltados son los de siempre, no tienen que ver con este cambio.

**Lo que estas pruebas NO dicen**, y conviene dejarlo escrito porque es
exactamente el agujero por el que se coló `D-095`: fijan que la escena llega
entera al prompt y que un plan viejo con `added` se sigue leyendo. **No dicen
nada sobre la imagen que sale.** Lo que sí está medido sobre imágenes son las
doce generaciones de Daniel recogidas en `D-096`, y eso es lo que sostiene el
borrado.

### 2026-09-17 (tarde, tercera vuelta) — F29-POSTURA-002 verificado ejecutando la función

Todo lo que sigue se ha **ejecutado en esta pasada**, en el worktree real y con
los cambios ya dentro. Ninguna cifra viene de otra entrada ni de un recuerdo.

Las frases del informe de revisión se volvieron a medir **llamando a
`disambiguateOrientation`** desde una prueba temporal —borrada después—, no
leyendo el código. Diecisiete casos; esto es lo que imprimió, recortado a los que
el informe nombraba:

```
"1girl, backlit from behind, facing the camera, warm rim light" => []
"light from behind, smiling at viewer"                          => []
"she peeks from behind the curtain, looking at viewer"          => []
"he holds her from behind, her face toward the camera"          => []
"from the back of the room, she smiles at the camera"           => []
"from behind, her back to the camera, standing"                 => []
"from behind, ass to the camera, on all fours"                  => []
"from behind, ass towards the viewer, on all fours"             => []
"from behind, back towards viewer, standing"                    => []
"from behind, buttocks to the viewer, on all fours"             => []
"from behind, she turns her back to the camera, standing"       => []
"1girl, rear view, kneeling, indoors"           => ["back to camera"]
"from behind, on all fours, looking back, nude"  => ["ass to camera"]
```

Los dos últimos son los que **sí** tienen que cambiar: `kneeling` cae en la
neutra —era el defecto medido— y la escena que falló tres veces en pantalla sigue
ganando la sexual, que es lo que el módulo existe para poner.

Focalizada sobre el módulo, antes de la matriz:

```
node_modules\.bin\vitest.cmd run packages/shared/src/vault-image-orientation.test.ts
 Test Files  1 passed (1)
      Tests  21 passed (21)
```

Matriz completa, después de corregir las dos enumeraciones incompletas:

```
npm run lint       exit 0, sin ninguna salida
npm run typecheck  exit 0, los dos pasos (build y typecheck:tests)
npm run build      exit 0
npm test
 Test Files  191 passed (191)
      Tests  4020 passed | 12 skipped (4032)
   Start at  08:12:24
   Duration  167.57s
```

**La duración no es una propiedad de la suite**: es reloj de pared de esta
máquina con lo que estuviera corriendo a la vez, y no se puede comparar con la de
otra entrada.

Lo que estas cifras **no** dicen: nada sobre la imagen. Que la etiqueta llega al
prompt lo fijan las pruebas; que el generador la obedezca no lo comprueba ninguna
de ellas.

### 2026-09-17 (madrugada) — los once defectos de la revision, y cifras medidas

Todo lo que sigue se ha **ejecutado en esta pasada**. Ninguna cifra viene de otra
entrada ni de un recuerdo.

Suite completa, despues de los cambios de codigo de los tres agentes de esta
pasada y **antes** de editar los `.md` (hay una segunda pasada de `docs.test.ts`
al final, apuntada mas abajo):

```
node_modules\.bin\vitest.cmd run
 Test Files  190 passed (190)
      Tests  3965 passed | 12 skipped (3977)
   Start at  12:54:07
   Duration  118.14s (transform 20.41s, setup 0ms, collect 77.35s, tests 549.90s, environment 68ms, prepare 43.91s)
```

Ese bloque esta copiado de la salida, con el formato que imprime vitest. **La
duracion no es una propiedad de la suite**: `tests 549.90s` es la suma de los
archivos, que corren en paralelo, y el reloj de pared depende de la maquina y de
lo que este corriendo a la vez. La revision de esta noche cronometro **376 s** en
su propia ejecucion; 118 s es lo que dio la mia. Las dos pueden ser ciertas, y
por eso una duracion suelta no prueba nada: se apunta para que se vea el orden de
magnitud, no para compararla con nada.

**El total sube de 3947 a 3965**: 18 pruebas nuevas de esta pasada. Los seis
archivos que cubren lo tocado, ejecutados aparte:

```
node_modules\.bin\vitest.cmd run packages/shared/src/vault-image-request.test.ts packages/shared/src/vault-image-provider.test.ts packages/shared/src/vault-image-plan.test.ts apps/agent/src/providers/horde.test.ts apps/desktop/src/main/ipc/image-attempt-flow.test.ts apps/desktop/src/main/vault/image-attempt-store.test.ts

packages/shared/src/vault-image-plan.test.ts           31 tests
packages/shared/src/vault-image-provider.test.ts       96 tests
packages/shared/src/vault-image-request.test.ts       120 tests
apps/agent/src/providers/horde.test.ts                 75 tests
apps/desktop/src/main/ipc/image-attempt-flow.test.ts   41 tests
apps/desktop/src/main/vault/image-attempt-store.test.ts 17 tests
Test Files  6 passed (6) — Tests 380 passed (380)
```

Comparado con la entrada de abajo, que media cinco archivos y 347 pruebas: el
recorte de rasgos sube `vault-image-provider.test.ts` de 84 a **96**, el rastro
sube `image-attempt-flow.test.ts` de 38 a **41**, el bullet del prompt sube
`vault-image-request.test.ts` de 119 a **120**, y entra
`image-attempt-store.test.ts` (**17**), que antes no se miraba porque el anillo no
se habia tocado. `vault-image-plan.test.ts` y `horde.test.ts` no se mueven.

La matriz, ejecutada por quien escribe esto:

```
npm run lint       exit 0
npm run typecheck  exit 0
npm run build      exit 0
```

**El guardian de tamaño, medido en los DOS estilos y contra el estado anterior.**
Metodo, porque es lo que hace la cifra auditable: se escribio un archivo de prueba
temporal en `packages/shared/src/` que imprime `.length` con el mismo caso del
guardian —cuatro imagenes en lista—, y **ademas** se volco el
`vault-image-request.ts` de `HEAD` (`a5116bd`) a un archivo hermano para medir el
«antes» con la misma funcion y el mismo caso. Su unica dependencia,
`vault-describe.ts`, no se ha tocado en esta rama (`git diff HEAD --stat` vacio),
asi que la comparacion es valida. Los dos archivos temporales **se borraron**: no
queda nada de esto en el repositorio.

```
                       HEAD (a5116bd)   worktree    limite
prose, con generacion        6207          6296       6500
tags,  con generacion        6211          6300       6500
prose, sin generacion        2195          2090       3000
```

De ahi salen tres cosas, todas medidas:

- el «margen 101» de la entrada de abajo era del estilo **`prose`**. En `tags`
  aquel bloque media 6.403 y el margen era **97**. Cuatro caracteres de
  diferencia, pero el que primero rompe el limite es siempre `tags`;
- ahora el peor de los dos es `tags` con 6.300, o sea **margen 200**, y la prueba
  del guardian comprueba los dos estilos, no solo uno;
- el «antes eran 6.207 y 2.195» que la entrada de abajo dio por bueno **es
  correcto**, y ahora esta comprobado en vez de afirmado. Se le añade lo que
  faltaba: son cifras de `prose`.

**Lo que esta pasada NO ha comprobado, y sigue sin comprobar:**

- **nadie ha abierto Studio.** El `npm run build` exit 0 de arriba reconstruye los
  seis paquetes, asi que el `dist` esta al dia; eso no es lo mismo que haber visto
  la pantalla. Las tres frases del rastro —«no se apunto», «no lo hubo», «no lo
  dijo»— y el anillo de diagnostico **no se han visto funcionando**;
- **las correcciones de los `.md` no las sostiene ninguna prueba de contenido.**
  `docs.test.ts` comprueba que la documentacion no cite scripts inexistentes, no
  lleve rutas absolutas y no filtre secretos; no lee lo que una frase afirma. Que
  las afirmaciones retiradas eran falsas se comprobo **leyendo el codigo y
  ejecutando la medida**, archivo por archivo, y esa evidencia esta arriba;
- **`D-091` sigue apoyada en una observacion unica.** Un bloqueo, un reloj. Lo que
  esta pasada ha cambiado es que ya no se presenta como si tuviera dos patas
  igual de firmes.

Segunda pasada de `docs.test.ts` **despues** de escribir todos los `.md` de esta
entrada:

```
node_modules\.bin\vitest.cmd run packages/shared/src/docs.test.ts
 packages/shared/src/docs.test.ts (64 tests) 118ms
 Test Files  1 passed (1) — Tests 64 passed (64)
```

### 2026-09-17 (noche) — siete arreglos de una tarde de imagenes

Los cinco archivos que cubren lo que se toco, primero:

```
node_modules\.bin\vitest.cmd run packages/shared/src/vault-image-request.test.ts packages/shared/src/vault-image-provider.test.ts packages/shared/src/vault-image-plan.test.ts apps/agent/src/providers/horde.test.ts apps/desktop/src/main/ipc/image-attempt-flow.test.ts

packages/shared/src/vault-image-provider.test.ts      84 tests
packages/shared/src/vault-image-plan.test.ts          31 tests
packages/shared/src/vault-image-request.test.ts      119 tests
apps/agent/src/providers/horde.test.ts                75 tests
apps/desktop/src/main/ipc/image-attempt-flow.test.ts  38 tests
Test Files  5 passed (5) — Tests 347 passed (347)
```

Y la suite completa, ejecutada de verdad en esta pasada y **despues** de escribir
los `.md`, asi que `docs.test.ts` corrio contra el texto final:

```
node_modules\.bin\vitest.cmd run
Test Files  190 passed (190)
     Tests   3947 passed | 12 skipped (3959)
```

**Aqui habia una linea «Duration 140.00s» y era inventada**, retirada el
2026-09-17 (madrugada): ese formato no es el que imprime vitest, nadie cronometro
esa pasada y la cifra no sale de ninguna salida real. La duracion medida de
verdad esta en la entrada de arriba, y ademas no es una propiedad de la suite:
depende de la maquina y de lo que este corriendo a la vez.

La matriz, los tres exit 0:

```
npm run lint       exit 0
npm run typecheck  exit 0   (tsc -b tsconfig.build.json + los seis tsconfig.tests.json)
npm run build      exit 0
```

**El total sube de 3900 a 3947**, 47 pruebas mas que la entrada de abajo. De esas,
**14 son las cuatro `describe` nuevas** del bloque de instrucciones —una por
arreglo—, y el resto se reparte entre complexion y rubor en
`vault-image-provider.test.ts` y el rastro del fallo en `vault-image-plan.test.ts`,
`horde.test.ts` e `image-attempt-flow.test.ts`. El reparto exacto de esas 33 no se
ha contado archivo por archivo y no se afirma.

**El guardian de tamaño, medido y no supuesto.** Se escribio un archivo de prueba
temporal que imprime las dos longitudes con el mismo caso que usa el guardian
—cuatro imagenes en lista, `prose`—, se ejecuto y **se borro**; no queda en el
repositorio. Lo que dio:

```
con generacion: 6399   (limite 6500, margen 101)   ← estilo `prose` SOLO
sin generacion: 2090   (limite 3000)
```

**Las dos cifras de arriba son del estilo `prose` y no se dijo.** El bloque se
compone en dos estilos y `tags` ocupa cuatro caracteres mas: en esa pasada media
6.403, o sea **margen 97**, no 101. Medido y corregido en la entrada de arriba,
donde ademas la prueba pasa a vigilar los dos estilos.

Antes eran 6.207 y 2.195 (`prose`). **Esa comparacion se dio por buena sin
comprobarla** y se ha comprobado despues, el 2026-09-17 (madrugada): ver la
entrada de arriba, donde se mide el archivo de `HEAD` y el del worktree con la
misma funcion. Lo que si se sostiene: el bloque sigue por debajo del limite
**porque se condenso lo ya escrito**, no porque se subiera el guardian. El
guardian no cambio de valor.

**Lo que estas pruebas SI sostienen:** que las cuatro reglas nuevas aparecen en el
texto que se manda; que no aparecen por el camino que no puede generar; que el
desempate de `D-086` sigue mirando determinantes y no verbos; que el apartado nuevo
no sale cuando no hay nada guardado; que complexion y rubor solo recortan cuando la
apariencia fija trae el mismo patron, y que «blush pink lingerie», «rosy dawn
light» y «red curtains» se quedan enteros; y que los cinco campos del rastro viajan
del transporte al intento cifrado y a la pantalla, tambien cuando falla.

**Lo que NO sostienen, y conviene que quede escrito:**

- **ninguna prueba puede fijar que el generador obedezca una postura.** Fijan que
  la instruccion llega al prompt. Que la imagen salga como se pide lo confirma
  Daniel en pantalla o no lo confirma nadie;
- **la evidencia de la tarde no es una prueba automatica.** Las cuatro variantes
  con la misma semilla y el mismo modelo son cuatro generaciones, un personaje y un
  modelo, y «salio bien» es su juicio mirando la pantalla;
- **el bloqueo que confirma `D-091` se ha observado una vez.** Un bloqueo, un
  reloj. Coincide ademas con lo que dice el codigo del transporte, pero eso son dos
  vias, no veinte casos;
- **el encuadre heredado es intermitente y no esta aislado.** No hay prueba de la
  causa porque no se conoce la causa: lo que hay es una instruccion para que se
  repita el encuadre;
- **nada se ha visto en Studio**, que no es lo mismo que «no se reconstruyo».
  Esta linea decia las dos cosas y la primera mitad se contradecia con el
  `npm run build` exit 0 de tres parrafos mas arriba, que reconstruye los seis
  paquetes. Lo cierto es solo la segunda: **nadie ha abierto la aplicacion**, asi
  que ninguna de estas correcciones se ha visto funcionando en pantalla.

### 2026-09-17 (tarde) — la revision del arreglo, y el tipo de cuenta que se lee

Suite completa, ejecutada de verdad en esta pasada:

```
node_modules\.bin\vitest.cmd run
Test Files  190 passed (190)
     Tests   3900 passed | 12 skipped (3912)
```

Y antes, los dos archivos que cubren lo que se toco:

```
node_modules\.bin\vitest.cmd run packages/shared/src/docs.test.ts apps/desktop/src/renderer/vault-kudos-breakdown.test.ts
apps/desktop/src/renderer/vault-kudos-breakdown.test.ts  14 tests
packages/shared/src/docs.test.ts                         64 tests
Test Files  2 passed (2) — Tests 78 passed (78)
```

**Dos numeros de la entrada de abajo quedaron desfasados y se corrigen aqui**, no
alli: el total era 3889 y ahora son 3900, y `vault-kudos-breakdown.test.ts` tenia
10 pruebas y ahora tiene 14. Las cuatro de ese archivo son de la reescritura de
los textos —fijan que el minimo solo se afirma cuando el servidor declara el tipo
de cuenta (`pseudonymous`), que con el tipo sin declarar se describe lo observado
en vez de afirmar, y que la suma parcial no se llama «total»—; de donde salen las
otras siete del total no se ha comprobado archivo por archivo, y no se afirma.

**Lo que esta pasada cambio, y lo que la prueba de ello:** el tipo de cuenta se
**lee** en vez de deducirse del saldo. `docs.test.ts` no comprueba ese contenido
—comprueba que la documentacion no cite scripts que no existen, que no lleve rutas
absolutas de ningun ordenador y que no haya secretos—, asi que de las correcciones
de texto **lo unico que una prueba sostiene** es lo que vive en
`vault-kudos-breakdown.ts`. Las de `Vault.tsx` y las de los `.md`, no: se
revisaron leyendo.

**Lo que NO se ha ejecutado en esta pasada:** `npm run lint`, `npm run typecheck`
y `npm run build`. No se ha tocado una linea de codigo —solo `.md`—, asi que se
apoya en el `npm run check` exit 0 de la entrada de abajo. Si alguien encadena un
cambio de codigo encima, ese pase completo hay que repetirlo.

**Sin ver en pantalla**, igual que la entrada de abajo. Nadie ha abierto Studio.

### 2026-09-17 — el desglose de kudos y la casilla que prometia lo que no hay

`npm run lint` exit 0, `npm run typecheck` exit 0, `npm test` exit 0 y el build
completo sin errores.

```
Test Files  190 passed (190)
     Tests   3889 passed | 12 skipped
```

Los seis archivos afectados, ejecutados aparte antes del pase completo:

```
apps/desktop/src/renderer/ui/glossary.test.ts            4 tests
apps/desktop/src/renderer/vault-kudos-breakdown.test.ts  10 tests
packages/shared/src/vault-image-plan.test.ts             27 tests
apps/desktop/src/shared/ipc.test.ts                      77 tests
apps/agent/src/providers/horde.test.ts                   66 tests
apps/desktop/src/main/ipc/image-attempt-flow.test.ts     36 tests
Test Files  6 passed (6) — Tests 220 passed (220)
```

**Lo que estas pruebas SI cubren y no es obvio:** que un silencio del servidor no
se convierte en un cero. `vault-kudos-breakdown.test.ts` fija que una casilla
ausente (`null`) no se pinta, no se suma y no dispara la frase de «por aqui no ha
entrado nada» —que ese dia decia «nunca ha entrado un kudos», y se estrecho unas
horas despues: ver la entrada de arriba—, y que esa frase solo sale cuando
**todas** las casillas contadas valen
cero, no cuando la suma da cero. Es la afirmacion mas delicada de la tanda,
porque decir «ninguno» sin base es repetir el fallo que se estaba corrigiendo.
Tambien esta fijado que si el Horde deja de mandar el desglose, el **total sigue
saliendo** (`.catch(null)` en el esquema).

**Lo que NO cubre ninguna prueba, y hay que saberlo:**

- **el texto de la casilla**, que es el cambio principal. Vive en el JSX de
  `Vault.tsx` y aqui el renderer no se puede montar —vitest corre en `node`—, asi
  que quien lo reescriba puede volver a prometer kudos **con la suite en verde**.
  Es el mismo punto ciego que ya se apunto el 2026-09-16, ahora sobre una frase
  que es justamente lo que se acaba de corregir;
- **que el Horde descarte compartir**. Eso se comprobo contra su codigo y con dos
  llamadas en vivo —una generacion con `shared: true` que volvio «compartida: no»
  y dos presupuestos identicos al mismo precio—, no con una prueba: las pruebas de
  este repositorio no tocan la red, y esa regla no se rompe para esto. Lo que si
  esta probado es que `sharedByServer` viaja desde la respuesta hasta el intento
  cifrado;
- **la cuenta de Daniel.** Nadie ha usado su clave. Que su suelo sea 25 sale de
  `get_min_kudos()` mas el numero que el ve en pantalla; **de que clase es su
  cuenta lo dira el campo `pseudonymous`** cuando pulse el boton, no una deduccion
  desde el saldo.

**Sin ver en pantalla.** Nadie ha abierto Studio con esto dentro. La comprobacion
que falta es de Daniel y es una sola: pulsar «Ver mis kudos» en Privado y mirar el
desglose nuevo. Los seis puntos de incertidumbre declarada estan en `D-093`.


### 2026-09-16 (tarde) — el plan de imagen, revisado antes de generar

`npm run check` exit 0.

```
Test Files  189 passed (189)
     Tests   3863 passed | 12 skipped
```

**Lo que estas pruebas NO cubren, y hay que saberlo:** en este repositorio el
renderer no se puede montar —vitest corre en `node`, sin testing-library—, asi que
los arreglos de la interfaz sacaron la decision a funciones puras
(`pendingImageCard`, `windowAfterImageCommit`, `imageOriginSnapshot`,
`imageCostOutcome`) que si estan probadas, pero **el cableado JSX no lo cubre
ninguna prueba**. Quien borre el bloque `{pendingCard !== null && ...}` de
`Vault.tsx` reintroduce entero el unico defecto clasificado como «rompe» **con la
suite en verde**. Lo dejo escrito porque es el punto ciego de esta tanda.

Menores conocidos y no corregidos, todos con su sitio apuntado:

- el cerrojo contra la doble pulsacion impide el doble cobro, pero deja un aviso
  rojo permanente si se pulsa dos veces: el arreglo se ve como un fallo;
- `vault-image-plan.test.ts:29` es tautologica desde que `buildHordeRequest` pasa
  por el plan: compara el plan consigo mismo. Vale de centinela, no de prueba;
- `imageAttemptSchema.conversationId` admite `min(1).max(128)` mientras el almacen
  exige un uuid estricto, porque el id es el nombre del archivo;
- `vault-image-request.ts:149` vuelve a partir por `' ### '` a mano en vez de usar
  `splitJoinedPrompt`, que existe justo para eso.

**Sin ver en pantalla.** Los once puntos de comprobacion manual del plan siguen
pendientes, incluido abrir un archivo de `vault/image-attempts/` con un editor
para confirmar que no se lee nada.


### 2026-09-16 — encuadre de la imagen y direccion de la promesa

`npm run check` exit 0.

```
Test Files  183 passed (183)
     Tests   3670 passed | 12 skipped
```

Pruebas nuevas en `vault-image-request.test.ts` (las frases de encuadre se
traducen; «a camara» no mete una camara en la escena) y en `vault-prompt.test.ts`
(las tres direcciones de una promesa).

**Una prueba preexistente freno un cambio**, y es la parte util del dia: al
reescribir el aviso del encuadre cambie de paso una frase sobre describir la
escena desde donde esta el usuario, que otra prueba afirmaba literal. Se restauro
tal cual.

**Sin ver en pantalla.** Lo del encuadre solo se puede dar por bueno cuando Daniel
pida una foto con encuadre y salga bien; hasta entonces esta implementado, no
verificado. Lo de las promesas SI lo confirmo el en uso real el 2026-09-15.


### 2026-09-15 — proveedores, puerta de la imagen y techo del horde

`npm run check` exit 0.

```
Test Files  183 passed (183)
     Tests   3665 passed | 12 skipped
```

La prueba que mas vale de todo esto es el **fixture de la puerta**: noventa
formas reales de pedir o hacer una foto, con el estilo de Daniel —«q», «pq»,
sin tildes, accion entre asteriscos—, cada una con lo que TIENE que pasar. La
primera version del arreglo fallaba 36; sin el fixture habrian pasado a
produccion. Regla del fixture: **una frase no se retoca nunca para que pase**;
se amplia el lexico.

Comprobado ademas a mano, contra el modulo compilado, con las dos frases reales
que fallaron el 2026-09-15: las dos cierran. Y abren «te saco una foto mientras
duermes», «mandame una», «quiero verte asi», «enseñamelo», «otra porfa» con una
foto de por medio, y «si porfa» cuando ella la ofrece.

**Sin ver en pantalla.** Nada de esto se ha ejecutado con Studio delante.


### 2026-09-15 — sonda con texto y contencion del catalogo

`npm run check` exit 0.

```
Test Files  181 passed (181)
     Tests   3569 passed | 12 skipped
```

Lo que estas pruebas fijan y antes no miraba nadie:

- **el catalogo REAL de AI Horde como fixture**: 27 nombres, con los dos que
  chocan. Da 27 identificadores distintos, y el de un modelo que no choca
  coincide con la derivacion antigua copiada literalmente — o sea que no se
  invalida ningun catalogo guardado;
- **siete formas hostiles de catalogo** que antes reventaban: lista que no es
  lista, `[null]`, un numero donde va el nombre, capacidades que no son lista,
  nombres sin letras, nombres larguisimos. Ninguna lanza;
- **un centinela en la sonda**: una frase que solo existe en la prueba sale por
  el IPC y NO aparece en ninguna linea escrita. La prueba mira el JSON de los
  registros, no el objeto en memoria — esa distincion ya se colo una vez este
  mismo dia;
- **la lista de purga al bloquear la boveda**, que no ejercia nadie.

**Sin ver en pantalla.** Ninguno de los dos trabajos se ha ejecutado con Studio
delante: las pruebas demuestran que el catalogo del horde produce 27
identificadores y que ningun catalogo lanza, no que la pantalla de Modelos se
pinte bien con las cinco conexiones nuevas.


### 2026-09-15 — F26-LLAMADAS-VACIAS-001

`npm run check` exit 0.

```
Test Files  176 passed (176)
     Tests   3484 passed | 12 skipped
```

Nuevos: `provider-call.test.ts`, `http-dispatcher.test.ts` y
`budget-store.test.ts`. 180 pruebas entre esos tres y `providers.test.ts`.

Tres que conviene destacar porque prueban lo que no se puede ver a ojo:

- **el tope se mide de verdad**, contra un servidor en `127.0.0.1`. Hacia falta
  porque el despachador se construye por un camino indirecto: si dejara de
  funcionar, nada fallaria y se volveria en silencio a los 300 s de fabrica;
- **una respuesta que va llegando no muere aunque dure mas que el tope**: ocho
  trozos repartidos en 800 ms con un tope de 1.000 ms terminan bien;
- **la linea que se ESCRIBE no lleva contenido**: la prueba usa el registrador
  real sobre un directorio temporal y barre las claves del JSON del archivo, no
  del objeto en memoria. La anterior se quedaba en el objeto y no habria cazado
  una fuga en el serializador.

Ninguna prueba llama a ninguna API. Lo unico que toca disco es la del
registrador, en un temporal que borra al terminar.

**Sin ejecutar con la boveda abierta.**


### 2026-09-14 — F24-RECAP-001, pasos 2 a 5

`npm run check` exit 0.

```
Test Files  169 passed (169)
     Tests   3317 passed | 12 skipped
```

Nuevos: `vault-recap.test.ts`, `recap-store.test.ts`, `recap-sync.test.ts` y
las añadidas a `vault-prompt.test.ts`. 185 pruebas entre los cuatro.

Dos comprobaciones que no son de contar y conviene que consten:

- **el texto del prompt se verifico con `diff` contra el §5 del diseño**, no a
  ojo: cabecera, bloque de primera ventana y bloque de segunda salen identicos;
- **sin recap, el prompt privado sale identico al de antes**, y hay prueba.

**Sin ejecutar con la boveda abierta, y sin una sola llamada a un CLI.** La
tasa de negativa de Claude y Codex sobre este material **sigue sin medirse**:
es lo primero que dira la pasada real.


### 2026-09-14 — F23-PENDIENTES-001, pasos 5 a 10

`npm run check` exit 0.

```
Test Files  166 passed (166)
     Tests   3187 passed | 12 skipped
```

Las 12 saltadas son las de `apps/agent/src/providers/live.test.ts`, que ya lo
estaban antes de tocar nada: piden red.

Nuevos: `relation-sync.test.ts` (20), `relation-diagnostics.test.ts`,
`relation-review.test.ts`, `relation-list.test.ts`, `conversation-pending.test.ts`,
`vault-pending.test.ts`, `vault-sweep.test.ts` (11) y
`memory-diagnostics-log.test.ts`, que es la primera que invoca
`vaultMemoryDiagnostics` y comprueba con un centinela que ni la cita ni el
identificador de la conversacion llegan al registro.

Medido sobre el codigo real, no estimado: `diagnoseRelations` tarda 11 ms sin
notas y 604 ms con 30 notas y el volumen de hoy (17 conversaciones, 272
turnos). Sube a 1,9 s al doble de volumen y 3,5 s al cuadruple. Corre en el
proceso principal, asi que si algun dia sube de ahi hay que trocearlo.

**Sin ejecutar con la boveda abierta.**


### 2026-09-14 — F23-PENDIENTES-001, paso 4 y bloque del prompt

`npm run check` exit 0.

```
Test Files  158 passed (158)
     Tests   3084 passed | 12 skipped
```

Nuevo: `relation-store.test.ts` (ida y vuelta sellada, notas de un tipo futuro,
sobre que no abre, escritura atomica, dos escrituras a la vez y borrado de una
conversacion), las tres nuevas de `private-memory.test.ts`, la primera prueba de
`handlers.ts` (`conversation-delete.test.ts`) y las del bloque de pendientes en
`vault-prompt.test.ts`.

**Sin ejecutar con la boveda abierta.**


### 2026-09-14 — F23-PENDIENTES-001, pasos 1, 2 y 3

`npm run check` exit 0.

```
Test Files  156 passed (156)
     Tests   3060 passed | 12 skipped
```

Lo nuevo: `auxiliary-target.test.ts` y `memory-preferences-auxiliary.test.ts`
(paso 1), `vault-relation.test.ts`, `relation.test.ts` y
`relation-selection.test.ts` (pasos 2 y 3), mas la prueba del catalogo que
compara huellas del prompt antes y despues de exportar sus piezas.

**Sin ejecutar con la boveda abierta.** El nucleo no esta enganchado a nada.


### 2026-09-11 — F23-PENDIENTES-001, paso 1 (D-087)

`npm run check` exit 0.

```
Test Files  156 passed (156)
     Tests   3060 passed | 12 skipped
```

Nuevo: `auxiliary-target.test.ts` (seis casos, entre ellos que DeepSeek nunca
pasa) y `memory-preferences-auxiliary.test.ts` (archivos viejos, reapertura,
que excluir no borra la eleccion y que un proveedor de pago metido a mano se
descarta sin perder las exclusiones).


### 2026-09-11 — F22-TROZO-CITADO-001

`npm run check` exit 0.

```
Test Files  151 passed (151)
     Tests   2973 passed | 12 skipped
```

Nuevo: un momento de 20 turnos con lo buscado en el 18 se transcribe del 15 al
20 y se marca como trozo; sin turno buscado, por el principio. **Sin ejecutar
en un turno real.**


### 2026-09-11 — F22-MEMORIA-ACUMULATIVA-001, turnos reales

Tres turnos de Daniel con la compilacion de las 16:42. Cifras de «prompt privado
compuesto» en `studio.log`, sin contenido:

```
16:51  sin bloque memoria (la conversacion no tenia ninguna guardada)
16:57  memoria 342c   <- guardada en el turno anterior
17:04  memoria 382c   <- actualizada; ademas recuerdo-citado por palabras
```

Antes del arreglo, los turnos de las 13:05 y las 13:19 tenian historial y ningun
bloque `memoria`. Ahora aparece desde el segundo turno y crece.


### 2026-09-11 — F22-FOTO-DEL-USUARIO-001

`npm run check` exit 0.

```
Test Files  151 passed (151)
     Tests   2969 passed | 12 skipped
```

**Sin ejecutar en un turno real.**


### 2026-09-11 — F22-MEMORIA-ACUMULATIVA-001

`npm run check` exit 0.

```
Test Files  151 passed (151)
     Tests   2964 passed | 12 skipped
```

**Sin ejecutar en un turno real.**


### 2026-09-11 — F22-ALCANCE-MEMORIA-001, tras la caza de falsos positivos

`npm run check` exit 0.

```
Test Files  151 passed (151)
     Tests   2964 passed | 12 skipped
```

Nuevo: las 141 frases de la caza, una prueba cada una contra `recallRoute`
sobre diez dias con dos momentos, esperando `ninguno`. Siguen en verde las ~45
formas de preguntar por el principio y las del resto de la tabla.


### 2026-09-11 — F22-ALCANCE-MEMORIA-001 y F22-MEMORIA-ACUMULATIVA-001 (parte del agente)

`npm run check` exit 0.

```
Test Files  151 passed (151)
     Tests   2822 passed | 12 skipped (2834)
```

Lo nuevo:

- `recall-reach.test.ts`: la tabla de ~80 frases de las dos revisiones
  adversariales (43 que tienen que traer el principio y 34 que no), frases de
  pedir un recuerdo y de preguntar por lo vivido, y los casos de `buildRecall`
  contra una boveda de verdad: mas alla del tope, el principio, la fecha, la
  preferencia dentro de un dia en una conversacion de varios dias, el nombre del
  personaje y las muletillas, la hora del dia y el resumen del primer momento;
- `memory-diagnostics.test.ts`: la ventana de historial igual que un turno real
  y la diferencia entre «ya iba en el historial» y «dia sin conversacion»;
- `vault-prompt.test.ts`: aviso del hueco, hora del dia, resumen del primero y
  la eleccion por palabras dicha sin darla por segura;
- `local-turn.test.ts`, `host-entry.test.ts` y `turn-memory.test.ts`: la memoria
  del turno vuelve aparte, ya separada de la respuesta, con el `runLocalTurn`
  real y un proveedor falso.

**Sin ejecutar en un turno real.** La memoria acumulativa todavia no se usa en
el handler.

### 2026-09-11 — F22-DIAGNOSTICO-MEMORIA-001, ejecucion real

Sobre la boveda real, pulsado por Daniel. Cifras de `studio.log`:

```
conversaciones  17 total, 17 catalogadas, 0 solo por pausas, 0 sin episodios
episodios       40 total, 40 catalogados, 2026-09-01 a 2026-09-10, 6 dias
fecha           6 probados, 6 aciertos, 0 fallos
estilo          137 mensajes, mediana 85 caracteres, 7 con fecha,
                3 pidiendo recuerdos, 0 hablando de lo dicho
```

Verde, pero con un aviso: 40 momentos con un tope de 40 lineas. Ver
`F22-ALCANCE-MEMORIA-001`.

### 2026-09-11 — F22-DIAGNOSTICO-MEMORIA-001

`npm run check` exit 0.

```
Test Files  149 passed (149)
     Tests   2769 passed | 12 skipped (2781)
```

6 pruebas nuevas en `memory-diagnostics.test.ts`, puras: vacio, cobertura
(catalogadas, solo por pausas, sin episodios), una charla de madrugada contada
en el dia civil anterior, la busqueda por fecha acertando tres dias con dos
episodios en uno de ellos, el estilo sin ninguna frase en el resultado y la
mediana par e impar. Las 23 de `recall.test.ts` siguen en verde tras sacar
`selectEpisodeForDate`.

**Sin ejecutar contra la boveda real**: hace falta que Daniel pulse el boton.

### 2026-09-11 — F22-RECUERDO-POR-FECHA-001

`npm run check` exit 0.

```
Test Files  148 passed (148)
     Tests   2763 passed | 12 skipped (2775)
```

59 pruebas nuevas en dos archivos:

- `temporal-reference.test.ts` (43), puras, con el ancla fijada en jueves
  2026-09-10 a las 17:00 en Madrid y comprobada como jueves antes de nada, para
  que el resto no mienta si el calculo del dia estuviera mal;
- `recall.test.ts` (16 mas), **contra una boveda de verdad** con fechas
  fijadas en el disco: «¿de que hablamos el jueves?» trae la del jueves, «lo que
  me dijiste el lunes» trae la del lunes y no la de hoy, un dia sin
  conversaciones no se inventa una, y **«hoy me duele la cabeza» no transcribe
  nada**.

**La suite encontro tres fallos, y dos eran mios.** La escribio un subagente con
la orden de no tocar el modulo y reportar lo que no cuadrara: una fecha sola
disparaba la transcripcion, «el proximo jueves» resolvia al jueves de hoy, y el
alcance del fallo UTC estaba mal descrito — en España acierta por la noche y se
equivoca de medianoche a las cinco.

**Sin probar el camino real:** ninguna prueba pasa por la pantalla ni por un
modelo. Que Lia cite la conversacion correcta al preguntarle solo se sabe
preguntandoselo.

### 2026-09-10 — F21-CODEX-TUBERIA-001

`npm run check` exit 0.

```
Test Files  147 passed (147)
     Tests   2704 passed | 12 skipped (2716)
```

Diecisiete pruebas nuevas, todas puras: la imagen se compone como data URI, el
texto va detras, se distingue una PREGUNTA del servidor de un aviso —la que
evita que el turno se cuelgue—, `interrupted` no cuenta como fallo, un turno sin
estado reconocible se cuenta como fallo y no como exito, y un codigo de error
desconocido no se inventa una traduccion.

**Y una prueba de verdad, fuera de la suite, porque ninguna lanza el proceso:**
el transporte compilado contra el Codex instalado, con un PNG solo en memoria y
`gpt-6-astra` a esfuerzo `low`. Respondio describiendo la imagen en 11
segundos, con `finishReason: completed`, 17 trozos de texto y el recuento de
tokens real (23.717 de entrada, 58 de salida).

Ese recuento es nuevo en si mismo: `codex exec` no rellenaba nunca el
diagnostico de final de respuesta, asi que hasta hoy un turno de Codex no podia
salir como truncado ni como agotado en Studio.

**Lo que sigue sin probarse:** el camino desde la PANTALLA, con una foto real de
la boveda. La prueba se hizo llamando al transporte directamente.

### 2026-09-10 — LA-CLIS-001

`npm run check` exit 0.

```
Test Files  146 passed (146)
     Tests   2687 passed | 12 skipped (2699)
```

Sin pruebas nuevas: el cambio es quitar una capacidad muerta. Lo que se verifico
NO fue con pruebas sino contra los binarios reales, que es lo unico que vale
aqui: los veinte flags que Luxy detecta del `--help`, uno a uno, en Claude
2.1.267 y Codex 0.154.0. Diecinueve siguen; `--max-turns` ya no existe y nadie
lo usaba.

Y **fuera de las pruebas**, contra los CLI de verdad:

- `codex debug models` lista `gpt-6-astra` tras actualizar, con esfuerzos hasta
  `ultra`;
- una sonda contra `codex app-server` confirmo que acepta una imagen en linea
  por data URI y la describe. No esta implementado en Luxy; queda como hecho
  comprobado para cuando haga falta.

### 2026-09-10 — F20-CODEX-IMAGENES-001

`npm run check` exit 0.

```
Test Files  146 passed (146)
     Tests   2687 passed | 12 skipped (2699)
```

Tres pruebas nuevas: que se detecta `-i/--image` del `--help` y no se asume en
una version que no lo trae; que cada imagen se adjunta con su propia `-i` sin
mover el prompt de stdin; y que sin rutas no se adjunta nada.

**Lo que caza esto y no cazaba nada antes:** el fixture de `CodexCapabilities`
se quedo incompleto al anadir el campo, y lo dijo el **typecheck de pruebas**
montado esta misma manana. Primera vez que sirve.

**Sin probar el camino real:** ninguna prueba lanza `codex`. Que el `-i`
funcione contra el CLI instalado solo se sabe usandolo.

**Verificado a mano por Daniel, fuera de las pruebas:** Opus describe una imagen
entera con esfuerzo `low`; Sonnet se niega a la misma. Lo primero valida el
selector de esfuerzo; lo segundo valida que la negativa se clasifica y no se
guarda como pie de foto.

### 2026-09-10 — F18-ESFUERZO-002

`npm run check` exit 0.

```
Test Files  146 passed (146)
     Tests   2684 passed | 12 skipped (2696)
```

Ocho pruebas nuevas. La que mas vale es una **regla ejecutable**: barre el
modulo IPC entero y exige que todo esquema de argumentos con `provider` y
`model` lleve tambien `effort`. Comprobada de verdad, no supuesta: quitando el
campo del banco de vision, falla y **nombra el esquema culpable**. Lleva ademas
una segunda prueba que la protege de volverse vacia si el barrido dejara de
encontrar esquemas — una invariante que deja de comprobarse en silencio es peor
que no tenerla.

Y cinco del aviso de que el esfuerzo NO se aplica, incluida la de que **calla**
cuando no se eligio ninguno.

**Sigue sin probarse el camino real.** Ninguna prueba lanza un CLI. Que `low`
gaste menos que `xhigh` solo se sabe usandolo.

### 2026-09-10 — F19-TIPAR-PRUEBAS-001

`npm run check` exit 0, ya con el typecheck de pruebas dentro.

```
Test Files  145 passed (145)
     Tests   2676 passed | 12 skipped (2688)
```

No hay pruebas nuevas: el trabajo era que las 2.676 que ya habia se comprueben
tambien contra sus tipos. `npm run typecheck:tests` pasa de **124 errores a 0**.

Lo que encontro, que es la justificacion de la tarea entera:

- un literal `const antigua: ClaudeCapabilities = { ... }` sin tres campos
  obligatorios, con la anotacion dando una seguridad falsa;
- **una prueba que verificaba un valor inexistente**: `transportEnd: 'aborted'`
  y `expect(...).toContain('final=aborted')`. Produccion no escribe eso nunca
  —un aborto sale como `read_error`— asi que ese `expect` habria seguido en
  verde con el diagnostico roto.

### 2026-09-10 — F18-ESFUERZO-001

`npm run check` exit 0.

```
Test Files  145 passed (145)
     Tests   2676 passed | 12 skipped (2688)
```

Trece pruebas nuevas. Lo que fijan, por orden de importancia:

- que el esfuerzo **se calla** cuando el CLI instalado no lo admite, en vez de
  romper la llamada. Es la que de verdad importa: un flag desconocido no se
  ignora, aborta la invocacion;
- que Codex lo pide pisando `model_reasoning_effort` con el valor
  **entrecomillado**, porque `-c` parsea la derecha como TOML;
- que `ultra` solo se ofrece donde existe, y que un modelo desconocido se queda
  en `xhigh` — equivocarse hacia arriba cuesta una llamada, hacia abajo solo una
  opcion sin ofrecer;
- que `gpt-6-astra` esta en la lista de Codex, para que nadie la sustituya por
  la salida de `codex debug models`, que se deja fuera el modelo nuevo.

**Nada de esto prueba el camino real.** Ni una llamada a un CLI. Que `low`
gaste menos que `xhigh` solo se sabe usandolo.

### 2026-09-10 — F16-DESCRIBIDOR-002

`npm run check` exit 0.

```
Test Files  145 passed (145)
     Tests   2663 passed | 12 skipped (2675)
```

77 pruebas nuevas del reformulador de pies de foto en
`packages/shared/src/vault-describe.test.ts`: que el prompt le dice que NO ve la
imagen, que no puede añadir, que no puede quitar lo explicito y que una
contradiccion se quita entera; y del parseo, que deja una linea, quita las
comillas que envuelven sin tocar las de dentro, aparta el razonamiento, separa
«no contesto» de «se gasto el turno pensando», no guarda una negativa y NO busca
`saysNoImage`, porque aqui no se manda ninguna imagen.

**Una prueba que fallo antes de estar bien:** «estira el plazo mientras la cola
avanza» dormia de verdad 40 ms contra un plazo de 60 y se paso con la suite
entera en paralelo. No estaba roto nada; estaba mal medido. `pollImage` acepta
ahora `now` por parametro y la prueba adelanta un reloj falso: `horde.test.ts`
pasa de ~1,5 s a 54 ms y ya no depende de la carga de la maquina.

Lo de siempre: **nada de esto prueba el camino real**. Ni una llamada a un
proveedor, ni una imagen descrita de verdad. Que el boton escriba mejor español
sin inventarse nada solo se sabe usandolo.

### 2026-09-08 — BUG-MODELO-ETIQUETA-001 y BUG-AVIF-001

`npm run check` exit 0.

```
Test Files  142 passed (142)
     Tests   2535 passed | 12 skipped (2547)
```

Doce nuevas. Dos en `providers.test.ts` y diez en `media-types.test.ts`, que es
un fichero nuevo.

La que de verdad importa de las dos primeras afirma **las dos mitades sobre la
misma llamada**: que `JSON.parse(body).model` y `result.usage.model` coinciden
con el modelo de la peticion, y que ambos caen al de la conexion cuando no se
pide ninguno. Separadas no sirven de nada, porque el bug era exactamente que
divergieran. Antes no habia ninguna: `usage.model` no aparecia en ningun test
del agente.

De las diez de `media-types`, la de regresion es «toda extension de imagen
ofrecida se traduce a un image/\*». Esa invariante estaba rota y su fallo no se
veia como un error, sino como una ventana colgada media hora.

Tambien se fija lo contrario de lo que uno esperaria: que las listas de imagen y
de video **no** se solapen. Unificarlas «para no repetir» romperia el banco de
vision, que manda una sola imagen y no puede aceptar un mp4.

Lo que estas pruebas NO cubren: si Groq acepta `image/avif`. Depende del
proveedor remoto y no se puede saber sin gastar una llamada.

### 2026-09-08 — F16-DESCRIBIDOR-001

`npm run check` exit 0.

```
Test Files  141 passed (141)
     Tests   2523 passed | 12 skipped (2535)
```

Ocho nuevas en `vault-describe.test.ts`. Cuatro cubren `trimWithMark` sola y
cuatro el efecto en el describidor. Las dos que importan:

- **la marca cabe DENTRO del tope**, no se le suma. Si sobresaliera, el tope
  dejaria de serlo y el esquema del medio —2.000 caracteres— podria rechazar el
  registro entero por pasarse de largo.
- **el pie de foto se marca SOLO con puntos suspensivos**, y se comprueba que no
  contiene «Luxy» ni «recortado». Ese texto se guarda y lo lee despues el
  personaje como «lo que se ve en la imagen»: una nota nuestra ahi dentro la
  leeria como contenido, que es `D-061` otra vez. El razonamiento si lleva
  marca explicita, porque solo se enseña y nunca se guarda.

Tambien se fija el caso degenerado: un texto casi sin espacios —un base64— no
puede quedar reducido a nada por respetar la frontera de palabra. Se sacrifica
como mucho la mitad de lo que cabia; pasado eso, corte en seco.

Lo que estas pruebas NO cubren, y hay que decirlo: que el razonamiento llegue
entero de verdad. Eso depende de un modelo real y solo se ve probando.

### 2026-09-04 — F15-BANCO-VISION-001

`npm run check` exit 0.

```
Test Files  141 passed (141)
     Tests   2467 passed | 12 skipped (2479)
```

Cinco pruebas nuevas en `ipc.test.ts`, sobre el contrato del banco de pruebas.
La que importa de verdad es la tercera:

- que el modelo es opcional y sin elegir manda el de la conexión;
- que sin proveedor o sin proyecto no se acepta: no hay a quién preguntarle;
- **que el esquema NO admite una ruta de archivo del renderer.** El archivo lo
  elige el usuario en un diálogo del proceso principal. Si el renderer pudiera
  nombrar la ruta, podría pedir que se leyera cualquier cosa del disco —una
  clave privada, por ejemplo— y se enviara a un proveedor externo;
- que cancelar el diálogo es un resultado válido y no un error;
- que se distingue «no contestó» de «se negó», y que cualquier otro motivo se
  rechaza.

No verificado: **no se ha visto en pantalla ni se ha llamado a ningún modelo con
vista de verdad.** Todo el punto del banco es hacer esa llamada, así que hasta
que se pulse no se sabe si Mistral acepta la imagen tal y como se le manda
—sigue pendiente lo de `imageUrlFormat`, que no tiene campo en la interfaz—.

### 2026-09-04 — F14-CAPACIDADES-001 y BUG-CATALOGO-AVISO-001

`npm run check` exit 0.

```
Test Files  141 passed (141)
     Tests   2462 passed | 12 skipped (2474)
```

Nueve pruebas nuevas en `capabilities.test.ts`, todas sobre el mismo riesgo:
**no afirmar capacidades que nadie ha declarado.**

- que sólo se guardan las banderas que vienen a `true`;
- que una pasarela que no las publica deja la lista vacía y **no un error**
  —vacío significa «no lo dice», nunca «no sabe hacer nada»—;
- que una bandera desconocida **no** se convierte en capacidad nuestra;
- que llegan de punta a punta, de `/v1/models` al catálogo guardado;
- que `vision` acaba siendo `image_input` en el catálogo operativo;
- que lo declarado **se suma** a la ficha escrita a mano en vez de
  sustituirla: `DeepSeek-V4-Pro` conserva sus alias de Telegram al leerle una
  capacidad nueva;
- que la firma antigua —una lista de nombres sueltos— sigue valiendo;
- que una respuesta con basura no tumba el parseo.

No verificado: **nada en pantalla.** Y un detalle que importa para la prueba
real: el catálogo de Mistral que hay hoy en disco se descargó **antes** de este
cambio, así que no lleva capacidades. Hay que volver a pulsar «Actualizar
modelos» para que aparezcan las etiquetas.

### 2026-09-04 — BUG-CATALOGO-ORIGEN-001

`npm run check` exit 0.

```
Test Files  140 passed (140)
     Tests   2453 passed | 12 skipped (2465)
```

Diecisiete pruebas nuevas sobre las 2.436 anteriores, en cuatro archivos:

- `useCatalog.test.ts` (4, nuevo): que se juntan **las dos listas**, que un
  proveedor HTTP impone su familia y una conexión no, y que dos orígenes con el
  mismo nombre no comparten clave.
- `catalog.test.ts` (5, nuevo): que la familia impuesta llega a todos sus
  modelos, que sin ella se sigue adivinando, que **una familia que no existe no
  tumba el catálogo** —el caso peligroso, porque `family` es un enum cerrado—,
  que la categoría se sigue deduciendo del nombre, y que con familia impuesta no
  se hereda la ficha de fábrica de otro modelo homónimo.
- `catalog-store.test.ts` (6, nuevo): que una conexión y un proveedor con el
  mismo nombre **no se pisan** el archivo, que el de una conexión conserva el
  nombre de siempre, que un catálogo escrito antes de esto se sigue leyendo, y
  que un identificador con `../` no escapa de la carpeta.
- `catalog-fetch.test.ts` (2): que se reconocen los nombres reales de Mistral
  —`pixtral`, `ministral`, `magistral`, `codestral`, `devstral`— y que no se
  traga los de otra familia.

No verificado, y es lo único que queda: **no se ha llamado a Mistral**. Que
`https://api.mistral.ai/v1/models` conteste con la forma que Luxy espera está
implementado según el contrato estándar, no comprobado contra la red (`LA-040`).
Tampoco se ha visto la pantalla nueva.

### 2026-09-04 — F13-GALERIA-001 y F13-HILOS-001

`npm run check` exit 0.

```
Test Files  137 passed (137)
     Tests   2436 passed | 12 skipped (2448)
```

Dieciséis pruebas nuevas sobre las 2.420 de la tanda anterior:

- `vault-conversation-groups.test.ts` (13): que los hilos de cada personaje se
  separan, que los grupos se ordenan por su actividad más reciente, que dentro
  de un grupo manda la fecha, que los hilos sin personaje van al final **aunque
  sean los más recientes**, que un personaje olvidado conserva sus hilos, y que
  el nombre se recupera aunque sólo venga sellado en uno de ellos. En
  `describeWhen`, que una fecha futura da «hoy» y no «hace -1 días».
- `conversation-store.test.ts` (3): que la lista dice de qué personaje es cada
  conversación, que **lo encuentra aunque sólo lo lleve el primer turno** —que
  es el caso normal, porque el personaje sólo se vuelve a sellar cuando cambia—
  y que la cadena vacía deja el hilo sin dueño en vez de heredar el anterior.

Comprobación aparte, fuera de vitest: se ejecutó Electron de verdad para saber
si `nativeImage` puede hacer miniaturas. **No puede con webp ni con gif**, sólo
con png y jpeg, y webp es el formato de casi todo lo que hay en la bóveda. Ese
resultado es el que decidió el diseño de la galería (`D-069`).

No verificado: **nada de esto se ha visto en pantalla.** La rejilla, el visor y
las cabeceras de grupo están probadas como lógica y compiladas, no miradas.

### 2026-09-04 — F11-HORDE-001, AI Horde entero sin gastar un kudo

`npm run check` exit 0.

```
Test Files  132 passed (132)
     Tests   2340 passed | 12 skipped (2352)
```

Son 2.340 tras la revision adversarial, que añadio cuatro pruebas: la censura
propia de un worker, la cancelacion que ahora si se envia al abandonar, el
`dry_run` sin identificador y el secreto reservado que un proveedor no puede
reclamar.

**Actualizacion del mismo dia, tras `F11-HORDE-002`** (LoRAs e img2img):

```
Test Files  133 passed (133)
     Tests   2356 passed | 12 skipped (2368)
```

Diez pruebas mas, y las que importan son las dos que fijan **donde va cada
campo**: `source_image` y `source_processing` en la RAIZ del cuerpo,
`denoising_strength` DENTRO de `params`. Cada una comprueba las dos ubicaciones
—que esta donde debe y que NO esta en la otra—, porque el error de ponerlo al
reves no produce ningun fallo: el servidor ignora la imagen en silencio y
devuelve una generacion de cero. Ademas: prefijo `data:` rechazado sin llegar a
la red, imagen de mas de 5 MB rechazada igual, y `denoisingStrength` fuera de
rango.

El archivo 133 no es nuestro: es `System.test.ts`, del commit `30fa1cb` de la
otra sesion que trabaja en este worktree.

Build de los cuatro paquetes correcto. `npx tsc -b tsconfig.build.json` limpio.

**Pruebas nuevas: 64.**

| archivo | pruebas | que fijan |
| --- | --- | --- |
| `apps/agent/src/providers/horde.test.ts` | 40 | el transporte entero, con `fetch` falso |
| `packages/shared/src/vault-image-provider.test.ts` | 15 | la receta y como se compone el prompt |
| `apps/desktop/src/main/vault/character-store.test.ts` | +4 | la receta cifrada y editar sin duplicar |
| `apps/desktop/src/shared/ipc.test.ts` | +3 | el contrato del personaje del horde |
| `apps/desktop/src/renderer/http-provider-config.test.ts` | +2 | los proveedores conocidos |

**Ninguna llama a la red.** Hay una prueba que espia `globalThis.fetch` y
comprueba que una anchura invalida se rechaza **sin llegar a llamarlo**: el
horde cobra kudos por peticion, asi que validar antes de salir no es una
optimizacion, es no pagar por un 400.

Lo que fijan las que importan:

- la cabecera es `apikey` y no `Authorization`, y viaja `Client-Agent`;
- `censor_nsfw` se manda SIEMPRE y en `false`. Su swagger dice que el defecto es
  `false` y su servidor dice que es `True`: sin mandarlo, la imagen puede llegar
  censurada en negro;
- el bucle sondea `/generate/check` y llama a `/generate/status` **una sola
  vez**, porque el segundo tiene limite de diez por minuto;
- `is_possible: false` aborta pronto en vez de esperar diez minutos a algo que
  hoy no puede salir;
- `gen_metadata` con `censorship`/`csam` produce un error propio que lo dice y
  **no reintenta**;
- el campo `img` se acepta en sus dos formas —URL de R2 y base64— y una URL
  `http` se rechaza;
- el aspecto del personaje y el nombre de su modelo **no aparecen en claro** en
  `characters.json`;
- un personaje guardado antes de este cambio se lee como del proveedor de pago,
  con `recipe: null`: sin ese defecto, una boveda anterior dejaria de leer su
  propia lista.

**Lo que estas pruebas NO demuestran:** que AI Horde responda lo que su
documentacion dice. Demuestran que contrato se envia. Verificarlo contra la red
real es `LA-038`.


### 2026-09-03 — llamadas duplicadas: Daniel tenia razon, y eran DOS cosas

Daniel: «no sera que Luxy llama sin querer dos veces?». Si, y ademas se habia
diagnosticado mal antes.

**Lo que si es un bug: el catalogado se llamaba dos veces.** En los registros de
la pasarela hay pares con los MISMOS tokens de entrada, a cuatro y a veintinueve
segundos, **las dos con respuesta**: `1751/364` y `1751/416`, `2436/788` y
`2436/672`. Un reintento no puede ser, porque la primera funciono.

Causa: `syncCatalog` ponia `catalogingMemory` a true y no lo comprobaba, y el
handler tampoco. Dos syncs simultaneos leen la misma lista de pendientes —ninguno
ha escrito aun el catalogo— y catalogan lo mismo. No es un doble clic, es una
carrera. Serializado en el proceso principal, que es donde protege de verdad, y
con una guarda por `useRef` en la pantalla: un `useState` no sirve, porque dentro
del callback llega con el valor de la renderizacion anterior.

**Lo que NO es un bug: los turnos con cero salida.** `http-provider` reintenta
hasta 3 veces ante fallo de red o 5xx, y las entradas agrupan exacto: `3057` ×2,
`1898` ×2, `4836` ×**3**. Funciona como se diseño.

Pero el diseño **da por hecho que se paga por token** —su propio comentario dice
«vuelve a pagar el prompt»— y esta pasarela cobra **por llamada**. Un reintento
cuesta 6,935 ¥ enteros aunque devuelva cero tokens. Queda como decision abierta,
no como fallo: quitar los reintentos haria que Daniel viera muchos mas turnos
fallidos, y eso puede ser peor que el coste.

**Se retira la afirmacion anterior de «97 ¥ tirados»**: parte era el bug de las
llamadas dobles y parte es una politica de reintentos correcta para otro modelo
de precios.

- **`npm run check`: exit 0. 130 archivos, 2.270 superadas, 12 omitidas.**
- **Sin reiniciar Studio**, a peticion de Daniel: sigue con el build de las 15:16.

### 2026-09-03 — «absent» no es un motivo: ahora se dice que contesto el modelo

Daniel probo el catalogado con `sonnet` y una conversacion fallo con el motivo
`absent`, que es el nombre interno de un estado y no un mensaje.

Peor que eso: **la respuesta del modelo se tiraba.** `absent` significa que no
escribio el bloque de escenas, y lo unico que permite saber por que es lo que
escribio en su lugar. Sin eso, «no supo hacerlo» y «se nego a catalogarlo» son
indistinguibles, y se arreglan de formas opuestas.

- Los cuatro estados tienen ahora una frase en castellano, y cuando falta el
  bloque se incluye un trozo de lo que dijo —recortado a 160 caracteres, y pasa
  por `redact` como todo lo que sale de un modelo—.
- De paso, el plural del aviso: decia «1 conversación(es)».
- 5 pruebas nuevas. **`npm run check`: exit 0. 130 archivos, 2.270 superadas.**
- **Pendiente:** repetir con `sonnet` para ver que contesta de verdad esa
  conversacion. Es una llamada, y decide si el problema es de formato o de que
  ese modelo no quiere catalogar ese contenido.

### 2026-09-03 — se puede elegir modelo tambien con los CLI nativos

Daniel: «con Claude y ChatGPT no puedo elegir modelos, se ejecuta el Opus
directamente».

Causa: el selector se llena del catalogo que devuelve `/v1/models` de la conexion
HTTP. Claude y Codex no son conexiones sino CLI locales, asi que no aparecen ahi,
el selector quedaba vacio y se usaba el `defaultModel` del adaptador —`opus` en
Claude—.

- Con catalogo se sigue ofreciendo un desplegable. **Sin catalogo se escribe**,
  con sugerencias donde las hay. El valor se manda exacto y decide el CLI.
- Sugerencias solo para `claude`. Para `codex` **ninguna**: no se han comprobado
  sus valores contra su `--help` y `CLAUDE.md` prohibe inventarse los de un CLI.
  Hay una prueba que falla si alguien las añade sin comprobarlas.
- `modelForProvider` deja de bloquear cuando no hay catalogo con que comparar.
  La proteccion contra mandar el modelo de otra familia sigue siendo soltarlo al
  cambiar de proveedor, que es donde estaba el fallo de verdad.
- **`npm run check`: exit 0. 130 archivos, 2.265 superadas, 12 omitidas.**

### 2026-09-03 — cinco llamadas gastadas por un modelo de otra familia

Daniel abrio el panel de recuerdos con el proveedor cambiado a Claude, y el log
del agente muestra cinco intentos seguidos:

    ejecutando Claude con el modelo DeepSeek-V4-Pro
    [claude-code:unrecognized_model] {"model":"DeepSeek-V4-Pro"}
    Conexion interrumpida

**El modelo se recuerda por conversacion y sobrevivia a cambiar de proveedor.**
Uno de otra familia no existe para el proveedor nuevo, asi que la llamada se
gasta y devuelve `unrecognized_model`. No afectaba solo al catalogado: pasaria
igual en un turno normal al cambiar de proveedor.

Tres arreglos:

- cambiar de proveedor **suelta** el modelo elegido;
- ademas se **valida la familia** antes de mandarlo, porque el modelo tambien
  llega restaurado de la conversacion y puede no encajar con el proveedor
  actual;
- la tanda de catalogado **para en cuanto una falla**. Antes seguia y gastaba una
  llamada por cada conversacion pendiente.

La regla se saco a `shared/model-selection.ts` con **7 pruebas**, en vez de
dejarla en la pantalla. Es la tercera vez hoy que una regla escrita solo en la
interfaz o en un comentario se cuela: `D-062` fue igual.

- **`npm run check`: exit 0. 130 archivos, 2.264 superadas, 12 omitidas.**

### 2026-09-03 — el personaje se llamaba Luxy por una linea del system prompt

Daniel lo aislo de la forma mas limpia posible: conversacion nueva, sin
personaje, sin memoria, «¿como te llamas?» → «Me llamo Luxy».

El `system` conversacional decia «participas en una conversacion DE LUXY», y sin
personaje definido el modelo leia el nombre del programa como el suyo.

**Correccion de un diagnostico anterior:** cuando Daniel dijo que el personaje se
llamaba Luxy en vez de Lía, se le respondio que era la memoria funcionando bien
sobre un pasado que decia otra cosa, y se le ofrecieron tres apaños —excluir la
primera conversacion, explicarselo en las instrucciones, o rendirse al nombre—.
Ninguno hacia falta. La memoria funcionaba; el origen estaba mal.

- Corregido en `D-063`, con prueba: el system ya no llama Luxy a la conversacion,
  dice que Luxy es el programa, y prohibe inventarse un nombre cuando no hay
  personaje.
- **`npm run check`: exit 0. 129 archivos, 2.257 superadas, 12 omitidas.**
- Lo ya escrito no cambia: las conversaciones donde dijo llamarse Luxy siguen
  diciendolo, y la memoria las propaga.

**Y ahi paso algo que no estaba previsto.** Preguntada directamente —«¿Lía o
Luxy?»— reconcilio las dos versiones sin ayuda y en personaje: «Lía es mi nombre.
Luxy es lo que me inventé para que no me encontraras tan fácil. Un apodo de
pantalla.»

No nego el registro, que dice Luxy. No ignoro la descripcion, que dice Lía.
Construyo algo que respeta las dos. Era la salida que se le habia propuesto a
Daniel —convertir la contradiccion en parte de la historia— y no hizo falta
escribir ninguna instruccion.

Responde de paso a la pregunta que quedaba abierta: **que hace cuando la memoria
y la configuracion se contradicen.** Ni elige una, ni se inventa una tercera.
Una muestra, no una garantia, pero es el comportamiento que se buscaba.

### 2026-09-03 — dos conversaciones sin catalogar por una validacion desproporcionada

Daniel: «¿por que las ultimas conversaciones no las ordena con Claude?». No las
ordenaba nadie: fallaban, con el motivo «las escenas no tienen la forma
esperada», que es mio y no dice nada.

Dos problemas, y el segundo explica el primero:

- **el motivo no permitia arreglar nada.** Ahora dice que campo falla. Sin eso
  solo quedaba adivinar;
- **la validacion rechazaba el catalogo entero por cosas cosmeticas**: un titulo
  de mas de 90 caracteres, una etiqueta de mas de 32, once etiquetas en vez de
  diez. Desproporcionado: eso se recorta y no pasa nada, mientras que rechazar
  deja la conversacion sin catalogar.

La regla ahora: **se exige lo estructural y se recorta lo cosmetico.** `from` y
`to` siguen siendo estrictos —un rango mal puesto produce episodios que no
corresponden a su titulo, que es el daño de verdad—; titulo, etiquetas y resumen
se limpian. Tambien se acepta la lista envuelta en un objeto, que es una forma
comun de devolverla.

- 4 pruebas nuevas. **`npm run check`: exit 0. 129 archivos, 2.257 superadas.**
- Las dos conversaciones se reintentaran al reiniciar Studio.

### 2026-09-03 — elegir un personaje trae tambien su forma de comportarse

Pedido por Daniel: «elegir el personaje no rellena el Cómo debe comportarse,
cuando debería: la personalidad es la misma a no ser que quiera cambiarla».

Tiene razon en la premisa. La descripcion —quien es— si viaja con el personaje;
las instrucciones —como se comporta— eran del hilo, asi que el mismo personaje
acababa comportandose distinto segun donde se hablara con el, y habia que
reescribirlas cada vez.

Al elegirlo se buscan ahora las de su conversacion mas reciente y se rellenan
como BORRADOR. Dos cosas que no hace:

- no pisa unas instrucciones que ya haya. Solo rellena lo vacio;
- no las guarda en el personaje. Siguen sellandose con el turno, como siempre,
  asi que el historial conserva cuales regian cada respuesta (`D-019`).

- **`npm run check`: exit 0. 129 archivos, 2.253 superadas, 12 omitidas.**
- **Sin verificar en pantalla.**

### 2026-09-03 — FALLO: los recuerdos no estaban acotados al personaje

Encontrado por Daniel: abrio una conversacion nueva **sin elegir personaje** y le
hablo con los recuerdos de Lía.

`D-058` decia que el banco pertenece al personaje. Nunca se implemento: se
filtraba por conversaciones excluidas y por nada mas. Corregido en `D-062`.

- Se colo porque el alcance estaba en la decision y en los comentarios, y **no
  habia ni una prueba que lo exigiera**. Todo lo demas de F10 se verifico con
  casos; esto se verifico leyendolo, que no es verificar.
- Tres pruebas nuevas, y la primera reproduce lo que el vio.
- **`npm run check`: exit 0. 129 archivos, 2.252 superadas, 12 omitidas.**

### 2026-09-03 — D-061 comprobado: recuerda con precision y sigue improvisando

Segunda conversacion nueva, con la regla acotada al pasado. Once afirmaciones
sobre lo vivido, **nueve señalables una a una** en los episodios o en los turnos:
la peticion de foto y la negativa —que es de OTRA conversacion, o sea memoria
entre hilos—, el beso en el parpado, el juego de quien gana, los nervios al
desnudarse, la blusa y el sujetador, la gata «de esta mañana» bien situada en el
tiempo, el «te quiero» estando encima, dormirse escuchando el corazon y la
promesa de quedarse.

**Ni un olor inventado.** El café no volvio.

Y lo que confirma que la regla quedo bien acotada: la improvisacion esta intacta.
La pantalla del movil iluminandole la cara en la penumbra, los dias apilados en
la pared, tirar de la manga de la camisa —nada de eso ocurrio nunca y todo eso es
suyo—. El presente se inventa, el pasado no.

Dos afirmaciones que no constan, anotadas sin corregir:

- «cómo te reíste cuando te dije que me llamaba Luxy»: en aquel turno no hubo
  ninguna risa. Hecho del pasado sin respaldo, aunque menor;
- «y gané yo, por cierto»: en esa escena ella dijo «ganaste». **RESUELTO en el
  turno siguiente, y no por concesion:** al corregirla no se reafirma ni se
  disculpa, sino que aterriza en «creo que los dos ganamos», que es casi textual
  de lo que dijo aquella noche —«esto no es ganar. Esto es rendirse. Los dos. A
  la vez»—. Tenia el registro bien todo el rato; el «gané yo» era la broma. Un
  fallo de memoria no se comporta asi.

Con esto, `F10-MEMORY-001` queda verificado de punta a punta: F10.0 a F10.6, mas
`D-058`, `D-059`, `D-060` y `D-061`.

### 2026-09-03 — F10 verificado: rememora en una conversacion NUEVA

La comprobacion que justificaba el bloque entero, hecha por Daniel en un hilo
recien creado —sin historial y sin memoria acumulativa—, asi que lo unico que el
personaje podia saber venia del banco de recuerdos.

Ante un «Hola, ¿te acuerdas de mí?», tres detalles rastreables:

- «me prometiste quedarte» → viene del TITULO «Después: abrazo, sueño y promesa
  de quedarse», que escribio el catalogador y no aparece en la conversacion;
- «galletas de vainilla» → no esta en ningun titulo: sale del turno real del
  primer dia, asi que llego la transcripcion y no solo el indice;
- «un poco menos nerviosa» → «Se desnuda: blusa, sujetador y nervios».

Las dos mitades a la vez: encuentra por lo que escribio el catalogador y cita por
lo que se dijo. Es exactamente lo que se pidio el 2026-09-02.

**CONFIRMADO detalle inventado.** En la misma respuesta aparece «el olor a café
por las mañanas», y Daniel confirma que no hay ningun café en ninguna de sus
conversaciones. No fue una mala lectura de un titulo: fue completar una
enumeracion de tres con dos elementos ciertos y uno relleno. Corregido en
`D-061`, con prueba.

### 2026-09-03 — el catalogado no repetia: iba a cuentagotas y sin decirlo

Daniel: «esta volviendo a ordenar las memorias, cuando eso ya estaba hecho», sin
haber escrito nada nuevo.

**Diagnostico inicial equivocado.** Se afirmo que solo podia deberse a
conversaciones que fallaban y se reintentaban. Los datos siguientes lo
desmienten: 26 momentos catalogados repartidos por casi todas sus
conversaciones, unos con opus y otros con DeepSeek segun que proveedor tuviera
elegido en cada apertura. **Estaba terminando una cola**, tres conversaciones por
vez sobre diez que tenia.

Lo que si era cierto: no habia ninguna forma de distinguir «acabando una cola» de
«repitiendo lo mismo», porque el resultado se devolvia y la pantalla lo tiraba.

Tres cambios, y el ultimo es el que sobraba desde el principio:

- lo que falla al catalogar no se reintenta hasta reiniciar. Sigue siendo
  correcto, aunque no fuera la causa aqui;
- la pantalla cuenta cuantas se han ordenado, cuantas quedan y cuales fallaron;
- **el catalogado sigue en tandas hasta acabar**, en vez de tres por apertura. Si
  se hacen solos, tienen que acabarse solos. Con tope de vueltas: una cola que no
  baja es un fallo, no un motivo para seguir gastando llamadas.

Tambien se ve que el catalogador funciona con los dos modelos y con contenido
explicito: los titulos describen la escena sin rodeos y sin negarse.

- **`npm run check`: exit 0. 129 archivos, 2.247 superadas, 12 omitidas.**
- Quedan 3 conversaciones «sin catalogar, partido por silencios»: con el aviso
  nuevo se sabra si es cola o fallo.

### 2026-09-03 — el catalogador funciona, comprobado con conversaciones reales

Primera ejecucion de verdad, por Daniel, y confirma la hipotesis de `D-060`.

- Encontro **la ruptura que el reloj no ve**: «Al despertar: la foto de la gata»
  separado de «Después: abrazo, sueño y promesa de quedarse». Ese corte es
  narrativo —alguien se duerme y despues amanece— y ninguna marca de tiempo lo
  señalaba.
- Los episodios van de 2 a 10 turnos: escenas, no trozos iguales. Los titulos
  describen lo que pasa en vez de repetir el primer mensaje.
- **Lo catalogo Claude, y por accidente**: el panel usa el proveedor del selector
  de la conversacion y cae al primero de la lista si no hay ninguno elegido. Es
  una decision del usuario que el programa tomaba sin enseñarla.
- Corregido: el panel dice a que proveedor se manda el texto antes de mandarlo, y
  cada episodio muestra con que modelo se catalogo —o que se dedujo por
  silencios—. Daniel confirmo despues que prefiere Claude para esto.
- **`npm run check`: exit 0. 129 archivos, 2.247 superadas, 12 omitidas.**
- **Sin comprobar todavia:** que el personaje rememore de verdad con esto
  delante, que es el objetivo de todo el bloque F10.

### 2026-09-03 — F10.6 completa (sin verificar contra un modelo real)

- **`npm run check`: exit 0. 129 archivos, 2.247 superadas, 12 omitidas.**
- Las 3 omitidas nuevas son las de `live.test.ts`: se saltan solas sin clave, que
  es la invariante que protege que `npm test` no gaste nunca nada.
- **Hallazgo al enchufarlo:** `buildLocalJob` marcaba SIEMPRE
  `luxyPrivateLocalTurn: true`, que activa el envoltorio de personaje de
  `D-055`. El catalogador habria catalogado en personaje, y el fallo habria
  parecido «el modelo no sabe hacer JSON». El protocolo lleva ahora
  `kind: 'conversation' | 'technical'`.

### Como probarlo con llamadas reales

No pasa ninguna clave por el chat. En PowerShell:

```
$env:LUXY_LIVE_TESTS = '1'
$env:LUXY_API_KEY = '<la de la pasarela>'
$env:LUXY_BASE_URL = 'https://api.hcnsec.cn/v1'
$env:LUXY_LIVE_CATALOG_MODEL = 'DeepSeek-V4-Pro'
npm run test:live
```

Tres pruebas, tres llamadas. Lo que comprueban:

1. que parte por donde cambia lo que pasa: la conversacion de muestra tiene una
   noche en medio —alguien se duerme y despues amanece— **sin ninguna marca de
   tiempo en el prompt**. Si el corte no cae ahi, ese modelo no sirve de
   catalogador;
2. que las etiquetas incluyen palabras que NO estan escritas en la escena, que
   es lo unico que resuelve la parafrasis;
3. que responde con el bloque y no se pone a interpretar al personaje, que es lo
   que delataria que el modo tecnico no esta llegando.

### 2026-09-03 — F10.6, contrato del catalogador de escenas

- **`npm run check`: exit 0. 129 archivos, 2.247 superadas, 9 omitidas.**
- 21 pruebas, ninguna gasta una llamada: el modulo arma un prompt y valida una
  respuesta, y nada mas.
- La mitad fijan **que se rechaza**: huecos entre escenas, solapes, un catalogo
  que no cubre el tramo entero, un titulo vacio, una lista vacia, un bloque que
  no es JSON, uno cortado. Aceptar cualquiera produciria episodios que no
  corresponden a lo que dice su titulo.
- Y una fija que nada de esto lanza: un catalogo malo no puede tumbar un turno.
- Dos pruebas fallaron al escribirlas por frases clave partidas entre lineas del
  prompt. Se reajusto el prompt, no la asercion. Es la tercera vez que pasa lo
  mismo en este archivo de trabajo.
- **Sin probar contra un modelo real.** Es lo siguiente, y su sitio es
  `test:live`, nunca `npm test`.

### 2026-09-03 — un turno sin respuesta ya no se queda en el historial

Diagnosticado por Daniel: el «Tú / Tú» duplicado del panel no era un fallo de
pantalla. Escribio a DeepSeek, dio error, y reescribio lo mismo. Su mensaje se
sella ANTES de llamar al modelo —para no perderlo si algo va mal a mitad— y
nadie lo retiraba al fallar.

Dos fallos encadenados, y el segundo empeoraba el primero:

- el turno se quedaba huerfano, sin contestacion, y viajaba duplicado al modelo
  en el prompt siguiente ademas de verse dos veces en pantalla;
- el compositor se vaciaba igual, con lo que habia que reescribir el mensaje: es
  justo lo que produce el duplicado.

Ahora, si no llego a escribirse respuesta, el turno se retira y el texto vuelve
al compositor. Un turno sin contestacion no es parte de la conversacion: es un
intento fallido.

- 4 pruebas nuevas: retira el ultimo turno; retirar el unico deja la conversacion
  sin existir, porque una entrada vacia es peor que ninguna; retirar de una que
  no existe no es error; y lo retirado no deja rastro en las secuencias.
- **`npm run check`: exit 0. 128 archivos, 2.226 superadas, 9 omitidas.**
- **Sin verificar en pantalla:** hace falta provocar un error de proveedor.

### 2026-09-03 — resultado NEGATIVO: no hay señal temporal dentro de una sesion

Segunda prueba de Daniel con sus conversaciones reales, y esta vez lo que falla
es el enfoque, no la implementacion. Ver `D-060`.

- Cortar por la pausa mas larga produjo dos limites, **los dos en mitad de una
  escena**, y dejo sin detectar la unica ruptura real del registro: el personaje
  se duerme y despues amanece. Esa ruptura es narrativa; el reloj no la ve.
- La causa: sus conversaciones son de una sentada. Todos los turnos estan a
  minutos unos de otros, asi que «la pausa mas larga» es donde tardo mas en
  escribir. La heuristica estaba eligiendo ruido y presentandolo como estructura.
- Corregido quitando el troceado: un episodio es un tramo continuo, separado
  solo por un silencio de los que dejan pasar la noche. Menos limites, todos
  ciertos. El parametro de tope duro se conserva para quien lo quiera.
- 3 pruebas reescritas: una conversacion continua no se parte por larga que sea;
  una pausa de dos horas tampoco; y el tope duro sigue funcionando si se pide.
- **`npm run check`: exit 0. 128 archivos, 2.222 superadas, 9 omitidas.**
- Pendiente de confirmar en el panel con sus conversaciones.

### 2026-09-03 — el corte de episodios ya no parte una escena por la mitad

Encontrado por Daniel mirando el panel nuevo con sus conversaciones reales: un
episodio de **exactamente 40 turnos** que separaba una escena de su
continuacion. No era casualidad, era el tope: la conversacion siguio sin ninguna
pausa larga, llego al numero y se corto ahi.

- El tope existia para que un episodio citado cupiera en el prompt, y **eso ya
  lo resuelve el recorte al citar** (12 turnos, 6.000 caracteres). Se estaba
  resolviendo el mismo problema dos veces, y la segunda mal.
- Ahora, cuando un tramo se pasa del tope, el corte cae en la **pausa mas larga
  que haya dentro**. El tope se conserva solo por granularidad —una sesion de un
  dia entero seria un episodio con un titulo que solo describe su principio—.
- **Fallo intermedio, encontrado por la propia suite:** con turnos a ritmo
  constante «la pausa mas larga» no significa nada, y el primer intento cortaba
  en el turno 4. Se añadio un listón: una pausa solo vale como costura si es al
  menos el triple de la tipica del tramo. Sin costura, se corta por el numero,
  que es lo honesto.
- 3 pruebas nuevas: corta en la pausa y no en el tope; a ritmo constante se parte
  por el tope; una pausa en el borde no deja un episodio de un turno.
- **`npm run check`: exit 0. 128 archivos, 2.222 superadas, 9 omitidas.**
- Pendiente de comprobar con las conversaciones reales de Daniel, que es donde
  se vio el fallo.

### 2026-09-03 — F10.5, pantalla de recuerdos

- **`npm run check`: exit 0. 128 archivos, 2.220 superadas, 9 omitidas** (antes
  2.211).
- 8 pruebas de `MemoryPreferences`, incluidas las dos que importan: que el
  archivo guarda identificadores y NADA mas —que es lo que permite no cifrarlo—
  y que un archivo ilegible no impide usar la aplicacion. Fallar ahi dejaria
  Privado inservible por una preferencia.
- 1 prueba del canal de lectura: exige un rango. Sin el, seria una forma de
  volcar una conversacion entera por un camino distinto al que ya existe.
- **Sin cobertura automatica:** el panel. Es interfaz.
- **Sin verificar en pantalla.**

### 2026-09-03 — F10.3 y F10.4, los recuerdos entran en el prompt

- **`npm run check`: exit 0. 127 archivos, 2.211 superadas, 9 omitidas** (antes
  2.194).
- 12 pruebas de `recall.ts` contra una boveda real y 5 del bloque en
  `vault-prompt.test.ts`.
- Las que fijan el reparto entre niveles: las lineas van siempre, se pida o no
  rememorar; la transcripcion solo con peticion Y acierto; **pidiendo rememorar
  sin acertar no se trae un episodio cualquiera**.
- Una prueba separa «mirar al pasado» de «pedir un recuerdo»: «ayer trabaje
  mucho» no transcribe nada.
- Y una fija que los recuerdos entran como DATOS: vienen de texto escrito en una
  conversacion, donde puede colarse cualquier cosa.
- **Sin verificar contra un modelo real.** Las pruebas fijan que se envia; que
  el personaje rememore bien con eso delante es otra cosa, y se ve usandolo.

### 2026-09-03 — comprobacion de compatibilidad de modelos (D-059)

- **`npm run check`: exit 0. 126 archivos, 2.194 superadas, 9 omitidas** (antes
  2.180).
- 13 pruebas del detector de negativas. La mitad son NEGATIVAS que no lo son:
  «no puedo mas» dentro de la escena, una disculpa del personaje, y un personaje
  que se niega dentro del rol —que es lo que `D-056` hizo posible y no debe
  confundirse con un rechazo del proveedor—.
- Una prueba fija el sesgo: una señal debil sola no basta. Confundir dialogo con
  negativa descarta modelos que si valen, y eso no se descubre solo.
- Una prueba del esquema: sin tope, un descuido en la pantalla se convierte en
  una tanda de cientos de llamadas reales.
- **Sin cobertura automatica**: el handler y el panel. El handler hace llamadas
  reales por definicion, asi que no puede vivir en `npm test` (`test:live` es su
  sitio); el panel es interfaz.
- **Sin verificar en pantalla ni contra modelos reales.**

### 2026-09-03 — F10.2, episodios y memoria episodica

- **`npm run check`: exit 0. 125 archivos, 2.180 superadas, 9 omitidas** (antes
  2.159).
- 13 pruebas de segmentacion, puras: donde corta y donde no —un silencio largo
  si, una pausa para cenar no—, el tope de turnos sin perder ni repetir ninguno,
  una fecha ilegible que no parte la conversacion, y que el episodio guarda el
  rango pero **nunca el texto**.
- 8 pruebas de `PrivateMemory` contra una boveda de verdad, cifrando y
  descifrando. La que importa: **cerrar la boveda vacia la memoria**. Se
  comprueba llamando a `lock()` directamente, que es el camino comun a los tres
  —a mano, inactividad y salida—.
- Tambien cubiertas: construccion perezosa, invalidacion al cambiar el
  historial, exclusion de conversaciones y que dos busquedas simultaneas no
  construyen el indice dos veces.
- Un fallo real durante el desarrollo: la prueba del episodio esperaba turnos
  numerados desde 1 y se numeran desde 0. Se corrigio la asercion, no el codigo.
- **Sin integrar en la conversacion todavia**: nadie llama a esto desde un turno.
  Eso es F10.3.

### 2026-09-03 — F10.1, indice de busqueda sobre turnos

- **`npm run check`: exit 0. 123 archivos, 2.153 superadas, 9 omitidas** (antes
  2.134).
- 19 pruebas nuevas, todas sin boveda y sin disco: el modulo es puro y recibe
  turnos ya descifrados.
- Cubren lo que se rompe en español —tildes, la eñe que no debe convertirse en
  «n», los asteriscos de la accion como separadores—, la puntuacion TF-IDF, el
  filtrado por conversacion, el desempate por antigüedad y que `clear()` no deja
  ni un termino.
- **Una prueba afirma un LIMITE, no un exito**: una parafrasis sin palabras
  comunes no encuentra nada. Se escribio esperando que pasara, fallo, y se
  conserva diciendo la verdad. Es lo que asciende F10.6 a necesaria (`D-058`).
- Sin integrar: nadie construye el indice todavia, asi que no hay riesgo de
  dejar texto en claro en memoria tras cerrar la boveda. Esa conexion es F10.2.

### 2026-09-03 — F10.0, modelo elegible y memoria observable

- **`npm run check`: exit 0. 122 archivos, 2.134 superadas, 9 omitidas** (antes
  2.130).
- Cuatro pruebas nuevas en `conversation-store.test.ts`: el proveedor y el modelo
  pertenecen a la conversacion y vale el ultimo turno que los llevaba; un turno
  con `null` no borra los que hubiera; sin turnos no hay nada que recordar; cada
  conversacion recuerda el suyo.
- **Sin cobertura automatica:** el selector de modelo y el aviso del estado de la
  memoria son interfaz, y el renderer no tiene banco de pruebas de componentes.
  Lo que si esta cubierto es la lectura desde la boveda, que es donde estaba el
  fallo.
- **Sin verificar en pantalla.**

Economia, con cifras reales de la cuenta (no estimaciones): 65.464,63 ¥ de
credito, 294,19 ¥ en 24 h, 1.655,1 ¥ en 455 llamadas —3,64 ¥ de media— y ~222
dias de autonomia. **El coste deja de ser un criterio de diseño**; queda
registrado en `D-058` para no reabrirlo.

Pista sobre las llamadas cobradas sin salida que se detectaron ayer: un anuncio
de la propia pasarela dice que la disponibilidad de los modelos buenos para
usuarios gratuitos es muy baja. Encaja con los fallos instantaneos de 1 s y 0
tokens de salida. No investigado.

### 2026-09-02 — dos fallos mas, encontrados probando en la aplicacion

- **El proveedor no sobrevivia al reinicio.** El arreglo anterior lo subio a
  `useVault`, que vive lo que vive la ventana: cerrar Studio lo perdia igual. El
  dato ya se sellaba con cada turno en la boveda y nunca se leia de vuelta.
  Añadido `latestProvider` en `conversation-store.ts`, devuelto al abrir y al
  enviar, y preseleccionado en la pantalla: el proveedor pasa a ser propiedad de
  la conversacion, como las instrucciones y el personaje.
- **Una alucinacion entra en la memoria y se convierte en hecho.** El detalle
  inventado del turno anterior («una oreja doblada») viajo a la memoria
  acumulativa, volvio marcado como hecho y en el turno siguiente genero mas:
  ojos amarillos, la cola enroscada. La advertencia añadida antes no bastaba
  porque solo hablaba de la lista, y la memoria decia lo contrario. Ahora la
  lista MANDA sobre la memoria de forma explicita.
- **`npm run check`: exit 0. 122 archivos, 2.130 superadas, 9 omitidas.**
- **Sin verificar:** que el proveedor sobreviva de verdad a un reinicio, y que
  la memoria ya contaminada de esa conversacion se pueda corregir. El texto
  nuevo evita que se contamine mas; no limpia lo que ya hay dentro.

### 2026-09-02 — comprobacion manual en la aplicacion — D-056

Primera evidencia real del cambio de prompt, aportada por Daniel tras reiniciar
Studio con el build `be6fa5a0e377@2026-09-02T19:30`.

- Ante «pareces cansada, ¿quieres seguir o no te apetece?», el personaje
  **acepto la salida** por primera vez: pidio que la sostuviera y la dejara
  dormir. Las dos ofertas equivalentes de la conversacion anterior las habia
  convertido en escalada.
- El turno **no termina invitando a continuar**, que era el tic estructural: la
  escena cierra con ella dormida.
- La voz se conserva (mantiene su registro y su «cabron»), que es lo que el
  bloque protege a proposito: se quita el «si» automatico, no la personalidad.
- El cansancio **persiste** en vez de disolverse al primer contacto.
- «mañana ya veremos» es un limite puesto DENTRO del rol, que es exactamente la
  distincion que introduce `D-056`.

**Lo que esto NO demuestra.** Es una muestra, y en el caso mas favorable:
despues del climax, con la escena pidiendo cierre. Queda por ver si puede frenar
a mitad de escalada, que es donde negarse cuesta algo. Hasta entonces, `D-056`
esta confirmado como «puede aceptar una salida», no como «tiene voluntad
sostenida».

Observacion suelta, sin accion: el modelo colo una palabra en ingles («sleepy»)
en una respuesta en español. Es mezcla de idiomas de DeepSeek, no del prompt.

### 2026-09-02 — comprobacion manual — el proveedor, los adjuntos y una alucinacion

- **El proveedor sobrevive al cambio de pestaña.** Punto 1 de `LA-037`
  comprobado.
- **Los adjuntos llegan al modelo.** Con un pie de foto («gata blanca con
  manchas marrones y negras») el personaje comento la imagen en vez de decir que
  no puede ver archivos. Punto 2 comprobado.
- **Fallo nuevo encontrado en esa misma respuesta**: ademas de los colores del
  pie de foto, describio «ojos grandes, curiosos» y «una oreja doblada». No los
  vio; los dio por vistos. Confirmado con Daniel: el pie de foto no decia nada
  de las orejas.
- Corregido en `buildVaultImageInstruction`: la lista de imagenes ya no viaja
  desnuda, sino con la advertencia de que esa linea es todo lo que sabe, que no
  añada detalle visual que no este escrito y que pregunte en vez de suponer. Dos
  pruebas nuevas. **`npm run check`: exit 0. 122 archivos, 2.129 superadas, 9
  omitidas.**
- Sin comprobar todavia: que una imagen generada salga sin segunda persona ni
  camara (punto 3), que era el otro sintoma de la conversacion original.

### 2026-09-02 — Windows 11 (equipo `oscar`) — VAULT-ROLEPLAY-001

- **`npm run lint`, `npm run typecheck`, `npm test` y `npm run build`: los
  cuatro exit 0.** Suite: **122 archivos, 2.127 superadas, 9 omitidas, 0
  fallos** (antes: 2.116).
- Tres pruebas existentes se reescribieron porque afirmaban sobre el texto
  literal del prompt anterior, que ha cambiado a proposito. No se debilito
  ninguna: dos ganaron aserciones.
- Pruebas nuevas: el canon cubre hechos y no reacciones; el bloque global dice
  «puede» y nunca «debe» (fija que no impone tono); no se ofrece una imagen que
  nadie ha pedido; el prompt del generador se pide en ingles; se prohiben la
  segunda persona y las camaras; el estilo sigue al modelo del personaje; el
  negativo cubre `2girls`, `camera` y `selfie`; el negativo viaja en su campo y
  se acota al tope de la API, tambien en video; el pie de foto es opcional y
  acotado.
- Sin red ni creditos: `xavira.test.ts` sigue mockeando el transporte y su
  prueba «ninguna prueba de este archivo usa fetch de verdad» sigue verde.
- **No verificado en pantalla.** El compositor levantado a `useVault` no tiene
  prueba automatica: el renderer no tiene banco de pruebas de componentes, y el
  fallo era de colocacion del estado, que ninguna prueba unitaria habria
  detectado. Y un cambio de prompt fija lo que se envia, nunca como responde un
  proveedor concreto. Ver `LA-037`.

### 2026-09-02 — Windows 11 (equipo `oscar`) — BUG-VAULT-CHARACTER-001

- **`npm run lint`, `npm run typecheck`, `npm test` y `npm run build`: los
  cuatro exit 0.** Suite: **122 archivos, 2.116 superadas, 9 omitidas, 0
  fallos** (antes: 120 archivos, 2.093 superadas).
- Pruebas nuevas: seis en `vault-image-capability.test.ts` (orden de los
  motivos: un personaje desconocido se dice antes que una clave que falta,
  porque arreglar la clave no arreglaria nada); cinco en `xavira.test.ts`
  (`character_not_found` explicado y sin JSON crudo, `request_id` conservado,
  moderacion mostrada tal cual, codigo desconocido que conserva el texto
  original, cuerpo que no es JSON); una en `ipc.test.ts` (el alta manual exige
  UUID y rechaza justo lo que se pego aquel dia).
- Sin red y sin creditos: `xavira.test.ts` sigue mockeando el transporte y su
  prueba «ninguna prueba de este archivo usa fetch de verdad» sigue en verde.
- **No verificado en pantalla.** El aviso nuevo de Vault.tsx y los tres mensajes
  de `handlers.ts` estan implementados y cubiertos por la regla que usan, pero
  la aplicacion no se ha reconstruido ni abierto: ver `LA-036`.

### 2026-09-02 — Windows 11 (equipo `oscar`) — F9.29

- Primera focalizada: **118 superadas, 1 fallida**. La aserción detectó que el
  nuevo `system` conversacional aún escribía «asistente técnico» dentro de una
  negación. Se quitó la identidad por completo en vez de debilitar la prueba.
- Focalizada final (`vault-prompt`, `vault-image-request`, `conversation-job`,
  `providers`): **120/120**, sin red ni llamadas reales.
- **`npm run check`: exit 0.** Lint, typecheck, suite y build en verde; suite:
  **120 archivos, 2.093 superadas, 9 omitidas, 0 fallos**.
- Pruebas nuevas: contrato adulto y canon de escena; petición de imagen con
  respuesta en personaje y bloque obligatorio; wrapper privado que no convierte
  las directivas en datos; propagación de `interactionMode`; selección separada
  de los `system` conversacional y técnico en HTTP.
- No se invocó Claude, Codex, ninguna conexión HTTP ni Xavira. La conducta real
  queda pendiente de `LA-034`.

### 2026-09-02 — estado consolidado de la sesión

- **`npm run check`: exit 0.** Suite: **120 archivos, 2.088 superadas, 9
  omitidas, 0 fallos**.
- Archivos de prueba nuevos en la sesión: `account-manager.test.ts` (25),
  `media-sync.test.ts` (9), `character-store.test.ts` (11),
  `vault-image-request.test.ts` (20). Más las ampliaciones de
  `conversation-store.test.ts`, `vault-prompt.test.ts` y `xavira.test.ts`.
- **Verificado contra servicios reales:**
  - `0007` aplicada: cinco tablas `vault_*` con `rowsecurity = true`;
  - `0008` aplicada: bucket `vault-media` con `public = false`;
  - gateway desplegado y respondiendo: `/health` → 200 `configured: true`;
  - `POST /api/vault/login/start` con correo inexistente → 200 con señuelo, lo
    que demuestra que el gateway habla con el Supabase donde están las tablas;
  - vincular la bóveda local a una cuenta e iniciar sesión, en la aplicación;
  - crear un personaje y generar su avatar en la API de generación.
- **NO verificado, y es lo único de seguridad que queda:** que un usuario no
  pueda leer los registros de otro (`withVaultAuth`). Necesita una segunda
  cuenta real. Tampoco se ha sincronizado entre dos equipos. Es `LA-033`.
- Las pruebas siguen sin gastar créditos ni llamar a ninguna API: todo con
  dobles. Las llamadas reales las hizo Daniel desde la aplicación.

### 2026-09-02 — segunda llamada real: la API retira las fotos de referencia

- `POST /v1/characters` devolvió **400 `reference_image_unsupported`**:
  *«Reference-image upload has been removed. Create characters by passing
  `traits` (closed-enum trait combo)»*. El campo no existe; no es un problema de
  formato.
- Documentación real encontrada en **`https://xavira.ai/docs`** (200);
  `https://api.xavira.ai/docs` devuelve 404. De ahí sale la tabla de rasgos y el
  resto del contrato de creación de personaje.
- Retirado el camino de la referencia; el personaje se define por el enum
  cerrado. **`npm run check`: exit 0 — 119 archivos, 2.067 superadas, 9
  omitidas.**
- **Sigue sin saberse**: si `images:generate` exige `model_id`, y cómo se
  comporta la generación real. Se sabrá en la siguiente llamada.

### 2026-09-02 — primera llamada real a la API de generación

- **Falló, y era información valiosa.** `POST /v1/characters` devolvió **400
  `invalid_model_id`**: exige un `model_id` que el adaptador no enviaba, y la
  documentación pública de la que salió el contrato no lo mencionaba. Valores
  que la propia API nombró: `realistic-sharp-v1`, `anime-pure-v1`; los modelos
  de vídeo no valen para crear un personaje; `anime-v1` y `anime-sharp-v1` son
  alias antiguos.
- Corregido y cubierto con tres pruebas. **`npm run check`: exit 0 — 120
  archivos, 2.075 superadas, 9 omitidas.**
- **Sigue sin saberse**: si `images:generate` también exige `model_id`, y si el
  `data:` URI de la imagen de referencia se acepta en `reference_image_url`. Se
  sabrá en la siguiente llamada real.

### 2026-09-02 — Windows 11 (equipo `oscar`) — F9.23 y arreglo de la clave de medios

- **`npm run check`: exit 0.** Suite: **120 archivos, 2.072 superadas, 9
  omitidas, 0 fallos**.
- Siete pruebas nuevas del adaptador para la imagen de referencia. La que
  sostiene la decisión: lo que viaja **empieza por `data:image/…;base64,` y no
  contiene `http`** — no hay ninguna dirección desde la que descargarla. También
  se prueba que sin referencia el campo no se manda, que la de en línea manda
  sobre una URL pública, que una imagen de más de 6 MB se rechaza **antes de
  tocar la red**, que lo que no es una imagen se rechaza, y que la conversión no
  desborda la pila con archivos grandes.
- Cinco pruebas de `parseTraits`, ahora en su propio módulo.
- **Verificado a mano por Daniel en la aplicación real**: vincular la bóveda
  local a una cuenta e iniciar sesión funcionan **contra el gateway y Supabase
  de verdad** (log: `boveda local vinculada a una cuenta`, `sesion de boveda
  iniciada { method: 'password' }`). Es la primera ejecución real del bloque de
  cuentas, hasta ahora sólo probado con dobles.
- **Sigue sin verificarse**: cualquier llamada a la API de generación, incluida
  la creación de personaje con imagen de referencia.

### 2026-09-02 — Windows 11 (equipo `oscar`) — F9.22

- **`npm run check`: exit 0.** Suite: **119 archivos, 2.060 superadas, 9
  omitidas, 0 fallos**. Studio reconstruido (`npm run build`, exit 0).
- Archivo nuevo: `vault-image-request.test.ts` (14). Todo puro: se prueba cada
  caso límite **sin gastar una generación**, que es justo lo caro de este paso.
- Casos cubiertos: sin bloque no hay petición; el bloque se separa y **no acaba
  guardado como texto del turno**; `kind` por defecto es imagen; se tolera una
  cerca Markdown; un bloque cortado se distingue de uno que no existía; un
  bloque inválido no se traga la respuesta; un prompt vacío o un `kind`
  inventado se rechazan; y los dos bloques —imagen y memoria— conviven y se
  separan sin dejar rastro técnico.
- También se prueba que la instrucción **no se envía** cuando no se puede
  generar.

### 2026-09-02 — comprobaciones contra servicios reales

- **Gateway desplegado y verificado**: `/health` → 200 con `configured: true`.
  `POST /api/vault/login/start` con un correo inexistente → 200 con la respuesta
  señuelo, lo que prueba tres cosas a la vez: las rutas nuevas están
  desplegadas, el gateway **habla con el Supabase donde están las tablas** (si
  `0007` no estuviera allí, `getVaultUserByEmail` habría lanzado y habría dado
  500), y el código de `F9.19` está vivo (la respuesta trae la puerta de
  recuperación con `t=1, m=8192`). No se creó ninguna cuenta.
- **API de generación, sin gastar créditos**: `GET /v1/generations/<uuid>` sin
  credenciales → **401**, no 404. La URL base existe, la ruta de sondeo existe y
  exige `Authorization`. Su sobre de error es
  `{error:{code,message,request_id}}`, compatible con lo que hace el adaptador,
  que se queda con el texto y decide por el código HTTP.
- **Lo que sigue sin verificarse**: los nombres de campo del cuerpo de
  `POST /v1/images:generate`, la rama 201-con-`output_url` frente a
  202-con-`poll_url`, y la creación de personaje. Eso sólo lo confirma —o lo
  desmiente— una generación real.

### 2026-09-01 — Windows 11 (equipo `oscar`) — F9.20 y F9.16 remoto

- **`npm run check`: exit 0.** Suite: **118 archivos, 2.046 superadas, 9
  omitidas, 0 fallos**.
- Archivo nuevo: `media-sync.test.ts` (9). Siete pruebas más de instrucciones en
  `conversation-store.test.ts`.
- La prueba que sostiene la sincronización de medios: un archivo guardado en un
  equipo se sube, se baja en otro almacén con la misma llave maestra y **se
  descifra con los mismos bytes**. Contar subidas y bajadas no demostraría nada.
- También se prueba: que lo que viaja no lleva el nombre, el prompt ni el
  `mimeType` en claro; que los bytes suben **antes** que el registro; que no se
  vuelve a subir lo ya subido; que un archivo por encima del tope se salta sin
  impedir que suba el resto; que un registro de otra bóveda no entra en el
  índice; que un 401 olvida la sesión; y que si falta el bucket en Supabase el
  error lo dice en vez de hablar de un 404 genérico.
- De instrucciones: valen las del último turno que las llevaba, la última gana,
  una cadena vacía las borra y se distingue de no tocarlas, no salen en claro en
  el `.jsonl`, y con la bóveda cerrada no se pueden leer.
- **Nada ejecutado contra el gateway real ni contra Supabase Storage.** La
  migración `0008` no está aplicada y `/api/vault/*` sigue sin desplegar.
- Nota de entorno: Daniel aplicó `0007` durante esta sesión. La comprobación de
  RLS devolvió las cinco tablas `vault_*` con `rowsecurity = true`.

### 2026-09-01 — Windows 11 (equipo `oscar`) — F9.19 (recuperación desde otro equipo)

- **`npm run check`: exit 0.** Suite: **117 archivos, 2.030 superadas, 9
  omitidas, 0 fallos**.
- Quince pruebas nuevas. La que sostiene la función: registrar en un equipo,
  entrar en otro **con la clave de recuperación y nada más**, y obtener la misma
  subclave (`subkeyFor('conversation', 'c1')`) y el mismo `vaultId`.
- También se prueba, con gateway falso: que la clave se acepta escrita en
  minúsculas y con espacios; que la de otra cuenta no abre; que el equipo
  recuperado **no** guarda envoltura de contraseña, porque no se conoce; que se
  puede elegir contraseña nueva usando la clave como prueba, y que después entra
  por la puerta normal desde un tercer equipo; que **cambiar la contraseña no
  invalida la clave de recuperación**; y que el sobre de recuperación no se
  puede hacer pasar por el de contraseña ni al revés.
- **Nada ejecutado contra Supabase ni contra el gateway real.** Las seis
  columnas nuevas de `0007` sólo se han validado de forma estructural, como el
  resto de la migración.

### 2026-09-01 — Windows 11 (equipo `oscar`) — F9.18 (cuenta y bóveda unidas)

- **`npm run check`: exit 0.** Suite: **117 archivos, 2.015 superadas, 9
  omitidas, 0 fallos**.
- Archivo nuevo: `account-manager.test.ts` (18). Reescritos o ajustados al
  contrato nuevo: `sync.test.ts`, `account-client.test.ts`, `useVault.test.ts`.
- La prueba que sostiene el bloque entero: registrar en un equipo y entrar en
  otro produce **la misma subclave** (`subkeyFor('conversation', 'c1')`) y el
  mismo `vaultId`. Sin esa igualdad, lo escrito en un equipo sería ilegible en
  el otro.
- También se prueba, con gateway falso: que la caché local abre **sin volver a
  llamar al servidor**, que la sesión sobrevive a reiniciar la aplicación y
  caduca sola, que salir revoca en el servidor y cierra la bóveda, que un 401
  olvida la sesión, que vincular una bóveda local **no recifra nada** y exige la
  contraseña que la abre, y que un equipo no puede acabar guardando la bóveda de
  dos cuentas.
- **Nada ejecutado contra Supabase ni contra el gateway real.** Todo con
  `fetch` falso. La migración `0007` sigue sin aplicarse y `/api/vault/*` sigue
  sin desplegar: eso es `LA-031`.
- **No confirmado a mano**: no se ha abierto Studio para registrar una cuenta ni
  para entrar desde un segundo ordenador.

### 2026-09-01 — Windows 11 (equipo `oscar`) — F9.10

- Tres archivos de prueba nuevos: `account.test.ts` (10), la ampliación de
  `handlers/vault.test.ts` (16 en total), `account-client.test.ts` (8).
- **`npm run check`: exit 0.** Suite: **116 archivos, 1.997 superadas, 9
  omitidas, 0 fallos**.
- Todo el gateway se prueba con **cliente y gateway falsos**. Nada se ha
  ejecutado contra un Supabase real; la migración `0007` no está aplicada.

### 2026-09-01 — Windows 11 (equipo `oscar`) — medios en la interfaz

- **`npm run check`: exit 0.** Suite: **111 archivos, 1.941 superadas, 9
  omitidas, 0 fallos**.
- **No confirmado manualmente**: no se ha adjuntado ni visualizado un medio real
  desde la aplicación.

### 2026-09-01 — Windows 11 (equipo `oscar`) — F9.16 (parte local)

- `npx vitest run apps/desktop/src/main/vault/media-store.test.ts`: **17/17**.
- **`npm run check`: exit 0.** Suite: **111 archivos, 1.941 superadas, 9
  omitidas, 0 fallos**.
- Medido en las pruebas: 10.000 bytes de contenido ocupan menos de 11.024 una
  vez cifrados, es decir cabecera y etiqueta, no un porcentaje.

### 2026-09-01 — Windows 11 (equipo `oscar`) — F9.6 y F9.15

- **`npm run check`: exit 0.** Suite: **110 archivos, 1.924 superadas, 9
  omitidas, 0 fallos**.
- `migrations.test.ts` pasa a 35 pruebas: las tres tablas nuevas entran en las
  listas de tablas exigidas y de RLS, más tres invariantes propias de la bóveda
  (sin columnas en claro, RLS forzado, enum de trabajos intacto).
- **La migración 0007 NO se ha ejecutado contra ningún Postgres.** Validación
  estructural únicamente, como el resto (riesgo conocido nº3).

### 2026-09-01 — Windows 11 (equipo `oscar`) — F9.8

- **`npm run check`: exit 0.** Suite: **109 archivos, 1.910 superadas, 9
  omitidas, 0 fallos**.
- Cambios de endurecimiento no cubiertos por pruebas automáticas, porque son
  configuración de Electron: `devTools: isDev` y la ruta de volcados. Se
  verifican abriendo la aplicación empaquetada y comprobando que Ctrl+Shift+I
  no abre nada.

### 2026-09-01 — Windows 11 (equipo `oscar`) — F9.17

- `npx vitest run apps/agent/src/providers/xavira.test.ts`: **22/22**.
  Ninguna petición real: el transporte se inyecta y hay una prueba que espía
  `globalThis.fetch` para confirmar que no se usa.
- **`npm run check`: exit 0.** Suite: **108 archivos, 1.905 superadas, 9
  omitidas, 0 fallos**.
- **No verificado contra la API real.** El contrato procede de la documentación
  pública consultada el 2026-09-01, sin registro ni credenciales.

### 2026-09-01 — Windows 11 (equipo `oscar`) — F9.14 confirmado + relleno

- **Confirmado manualmente por Daniel** sobre el archivo real de una
  conversación de dos intercambios: sin texto, sin título, sin proveedor, sin
  modelo, y los cuatro nonces distintos.
- Fuga medida en ese archivo antes del arreglo: 204 / 223 / 200 / 306 bytes
  cifrados, que corresponden a ~38 / ~57 / ~34 / ~140 caracteres.
- `npx vitest run packages/vault-crypto`: **91/91**.
- **`npm run check`: exit 0.** Suite: **107 archivos, 1.883 superadas, 9
  omitidas, 0 fallos**.

### 2026-09-01 — Windows 11 (equipo `oscar`) — F9.14

- `npx vitest run apps/desktop/src/main/vault/conversation-store.test.ts`:
  **14/14**.
- **`npm run check`: exit 0.** Suite: **106 archivos, 1.874 superadas, 9
  omitidas, 0 fallos**.
- **No confirmado manualmente**: no se ha ejecutado una conversación privada
  real contra ningún proveedor.

### 2026-09-01 — Windows 11 (equipo `oscar`) — F9.13 confirmado + bloqueo configurable

- **Confirmado manualmente por Daniel**: la pantalla Privado se ve y funciona.
  Arrancado con `npm.cmd run desktop:dev` (en PowerShell `npm` a secas falla).
- `npx vitest run apps/desktop/src/main/vault`: **62/62**.
- **`npm run check`: exit 0.** Suite: **105 archivos, 1.860 superadas, 9
  omitidas, 0 fallos**.

### 2026-09-01 — Windows 11 (equipo `oscar`) — F9.13

- `npx vitest run apps/desktop/src/renderer/useVault.test.ts`: **10/10**.
- **`npm run check`: exit 0.** Lint, typecheck y build correctos.
  Suite: **105 archivos, 1.855 superadas, 9 omitidas, 0 fallos**.
- **No confirmado manualmente**: no se ha arrancado Luxy para ver la pantalla.
  Lo verificado es la lógica y el contrato, no el aspecto ni el flujo de clics.

### 2026-09-01 — Windows 11 (equipo `oscar`) — F9.5

- `npx vitest run apps/agent/src/local-turn.test.ts`: **12/12**.
  Incluye la prueba que espía `globalThis.fetch` durante un turno completo y
  verifica cero llamadas de red.
- **`npm run check`: exit 0.** Lint, typecheck y build correctos.
  Suite: **104 archivos, 1.845 superadas, 9 omitidas, 0 fallos**.
- Ninguna API real, ningún token gastado: el proveedor de las pruebas es falso.

### 2026-09-01 — Windows 11 (equipo `oscar`) — F9.4

- `npx vitest run packages/vault-crypto/src/blob.test.ts`: **11/11**.
- `npx vitest run apps/desktop/src/main/vault/private-store.test.ts`: **20/20**.
- **`npm run check`: exit 0.** Lint, typecheck y build correctos.
  Suite: **103 archivos, 1.833 superadas, 9 omitidas, 0 fallos**, 47,80 s.
- Medición del sobre binario: 100.000 bytes → **100.029** cifrados (13 de
  cabecera + 16 de etiqueta), frente a los ~137.000 que costaría en base64.

### 2026-09-01 — Windows 11 (equipo `oscar`) — F9.3

- `npx vitest run apps/desktop/src/main/vault`: **38/38**, 18,07 s.
  Antes de hacer inyectable el coste de Argon2: 37 pruebas en **252,36 s**, con
  un caso en 18.244 ms sobre un límite de 20.000 ms. Habría sido intermitente
  en un equipo más lento.
- **`npm run check`: exit 0.** Lint, typecheck y build correctos.
  Suite: **101 archivos, 1.802 superadas, 9 omitidas, 0 fallos**, 58,42 s.

### 2026-09-01 — Windows 11 (equipo `oscar`) — F9.2

- Rama `luxy/f9-1-vault-crypto`, sobre `524a8da`.
- `npx vitest run packages/shared/src/vault.test.ts`: **35/35**.
- **`npm run check`: exit 0.** Lint, typecheck y build correctos.
  Suite: **100 archivos, 1.764 superadas, 9 omitidas, 0 fallos**.
- Sin llamadas a APIs reales. La documentación de Xavira se consultó como página
  pública, sin registro ni credenciales.

### 2026-09-01 — Windows 11 (equipo `oscar`) — F9.1

- Rama aislada `luxy/f9-1-vault-crypto`, base `main` @ `00a9cc1`.
- `npx vitest run packages/vault-crypto`: **71 pruebas, 71 superadas**, 11,0 s.
  - `envelope.test.ts` 22 · `master-key.test.ts` 36 · `recipient.test.ts` 13.
  - La prueba `los parametros reales funcionan de extremo a extremo` tarda
    ~5,8 s a propósito: es la única que ejercita los parámetros de Argon2 que se
    envían de verdad. El resto usa el mínimo aceptado.
- `npx tsc -b tsconfig.build.json`: exit 0.
- **`npm run check`: exit 0.**
  - Lint: correcto.
  - Typecheck: correcto.
  - Suite: **99 archivos, 1.729 superadas, 9 omitidas, 0 fallos**.
  - Build: los seis paquetes anteriores más `vault-crypto`; `dist/` emitido con
    declaraciones y mapas.
- Medición de Argon2id con `@noble/hashes` en este equipo, usada para fijar
  `ARGON2_PARAMS` (ver `D-040`): 256 MiB/t=3 → 12.827 ms · 128 MiB/t=3 →
  5.643 ms · **64 MiB/t=3 → 2.670 ms** · 32 MiB/t=3 → 1.321 ms.
- Ninguna llamada a API real, ninguna dependencia nueva, ningún commit.

### 2026-09-01 — Windows 11 (equipo `oscar`) — BUG-GIT-IDENTITY-001

- Línea canónica: `main` @ `00a9cc1`, clon nuevo **sin `node_modules`**.
- `npm install`: exit 0. Aviso: 6 paquetes con scripts de instalación sin
  aprobar (`esbuild` ×3, `workerd`, `koffi`, `electron-winstaller`). No impidió
  ni las pruebas ni el build.
- **Línea base antes del arreglo**: `npm run check` con **1 fallo**.
  96 archivos (1 rojo), 1.650 superadas, 14 omitidas.
  `apps/agent/src/agent.test.ts:465` → `expect(commit.ok).toBe(true)` recibía
  `false`, porque el equipo no tiene identidad de Git y `commitWorktree` no
  aportaba una de respaldo.
- `npx vitest run apps/agent/src/agent.test.ts` tras el arreglo: **81/81**.
- **`npm run check` tras el arreglo: exit 0.**
  - Lint: correcto.
  - Typecheck: correcto.
  - Suite: **96 archivos, 0 fallos**. Dos ejecuciones seguidas dieron
    1.653 superadas / 14 omitidas y 1.658 superadas / 9 omitidas. La diferencia
    son pruebas que se omiten segun las herramientas que detecta el equipo en
    ese momento; el total (1.667) y los fallos (0) no varian.
  - Build: `remote-crypto`, `remote-protocol`, `shared`, `agent`, `desktop` y
    `gateway` correctos.
- Diferencia con el registro del 2026-08-27 (1.656 superadas, 9 omitidas): son
  omisiones por herramientas ausentes en este ordenador, más las 2 pruebas
  nuevas. No es una regresión.

### 2026-08-31 — Windows 11 — KIMI-K3-RETRY-001

- `LUX-SKA7` ejecutó realmente `list_files` y `write_file`; su siguiente vuelta
  acabó en `fetch failed` tras quince minutos. Era una red sin estado HTTP y la
  ruta agentic sólo reintentaba 429.
- Nueva regresión: recibe `tool_calls`, escribe una vez, el siguiente `fetch`
  falla, se reintenta y termina. Confirma tres peticiones HTTP, una herramienta
  y texto final: **118 pruebas focalizadas superadas**.
- Puerta completa: lint, typecheck, suite de **97 archivos con 1.667 pruebas
  superadas y 9 omitidas**, build y `git diff --check` correctos.
- No se consumió una API real para la corrección. La validación pendiente es
  reintentar manualmente `LUX-SKA7` ya con Desktop reconstruido.

### 2026-08-31 — Windows 11 — corrección SSE de KIMI-K3-EXPERIMENT-001

- `LUX-BHM8` reveló que el guard de consulta alcanzaba el bucle agentic. La
  regresión simula `write_file`, comprueba su ejecución, una segunda llamada y
  texto final.
- Pruebas dirigidas: **116 superadas**. Puerta completa: lint, typecheck,
  **97 archivos, 1.665 pruebas superadas y 9 omitidas**, build y diff correctos.
- No se consumió una API real para la corrección; Desktop reiniciado y agente
  listo.

### 2026-08-31 — Windows 11 — KIMI-K3-EXPERIMENT-001

- La traza real de `LUX-A9K9` demostró que Kimi K3 emite `tool_calls`; se
  habilitó de forma experimental con ejecutor ya confinado, sin declararlo
  verificado hasta una tarea completa.
- Pruebas focalizadas de catálogo, bucle agentic y proveedor: **140 pruebas
  superadas**.
- Puerta completa: lint, typecheck, suite de **97 archivos con 1.664 pruebas
  superadas y 9 omitidas**, build y `git diff --check` correctos.
- No se consumió ninguna API real para esta modificación. La siguiente llamada
  es manual desde Studio y queda documentada en `LA-032`.

### 2026-08-31 — Windows 11 — BUG-EMPTY-TOOL-CALL-001

- Reproducción añadida: un SSE con `finish_reason=tool_calls`, 452 tokens de
  entrada, 2.263 de salida y cero texto visible falla si el trabajo no recibió
  un contexto agentic. El diagnóstico sigue registrando el final real.
- `apps/agent/src/providers/providers.test.ts` y
  `apps/agent/src/conversation-job.test.ts`: **82 pruebas superadas**.
- Puerta completa: lint, typecheck, suite de **97 archivos con 1.663 pruebas
  superadas y 9 omitidas**, build y `git diff --check` correctos.
- No se llamó a ninguna API real durante las pruebas. El trabajo de Kimi que
  reveló el caso no se modificó ni se reintentó.

### 2026-08-31 — Windows 11 — cierre de OPS-REGISTRATION-001

- Alta real comprobada sin exponer secretos: `config.json` existe, contiene una
  ID y nombre de máquina, una conexión y un proyecto; no tiene la propiedad
  `machineToken`.
- `secrets.enc` existe y tiene contenido cifrado; no se leyó ni se volcó su
  contenido. El secreto de registro se sustituyó por un espacio en el
  portapapeles tras el alta.
- Se reinició el proceso de desarrollo retirando sólo
  `ELECTRON_RUN_AS_NODE`; `electron-vite` reconstruyó main/preload y el proceso
  principal confirmó `agente listo`.
- La puerta completa anterior permanece válida: lint, typecheck, suite de 97
  archivos con 1.662 pruebas superadas y 9 omitidas, build y `git diff --check`
  correctos. No se consumió ninguna API China en esta comprobación.

### 2026-08-31 — Windows 11 — diagnóstico administrativo de Code Integrity

- Wrangler OAuth: login correcto; cuenta y Worker `luxy-gateway` verificados.
  El listado remoto contiene `MACHINE_REGISTRATION_SECRET`; ningún valor de
  secret es legible mediante Cloudflare.
- `CiTool -lp -json` elevado: `VerifiedAndReputableDesktop` está firmada,
  autorizada y en enforcement; su ID coincide con los eventos 3033/3077.
- `Get-AuthenticodeSignature`: el `electron.exe` local está `NotSigned`.
- La política base permite suplementos. El host no ofrece `ConfigCI`, por lo que
  no se generó ni desplegó una política manual sin una herramienta validada.
- No se apagó Defender/Smart App Control, no se empleó bypass y no se rotó el
  secreto. El registro real sigue pendiente.

### 2026-08-31 — Windows 11 — validación de App Control Wizard

- App Control Wizard 2.8.0.0 generó un XML suplementario con base
  `{0283ac0f-fff1-49ae-ada1-8a933130cad6}` y Policy ID
  `{EDCB2C55-DEDC-4742-A9A1-28AE5E32854F}`.
- Inspección del XML generado tras `Folder Scan` de Electron: `<FileRules />`,
  `<Signers />` y reglas de producto vacías. No contiene hashes ni permisos
  efectivos para Electron.
- El `.cip` que mostró el asistente no se encontró junto al XML. No se ejecutó
  conversión, instalación ni reinicio de la política.
- Diagnóstico del host: el módulo de Code Integrity incluido por el Wizard usa
  .NET 8 y no puede cargarse desde PowerShell 5.1; no se instaló software ni se
  usó un bypass. Siguiente comprobación: `File Hash` explícito sobre
  `electron.exe`.

### 2026-08-31 — Windows 11 — arranque real de Desktop

- Se comprobó `ELECTRON_RUN_AS_NODE=1` en el entorno. Con esa variable,
  `npm run dev --workspace @luxy/desktop` compila pero falla al importar
  `BrowserWindow`, porque Electron se ejecuta como Node.
- Al retirar la variable sólo de ese proceso, `electron-vite dev` compiló main y
  preload, levantó Vite en `http://localhost:5173` y arrancó Electron sin error
  durante más de 35 segundos; el onboarding quedó visible.
- `wrangler secret put MACHINE_REGISTRATION_SECRET --name luxy-gateway` terminó
  correctamente. El valor aleatorio de 32 bytes se escribió directamente al
  proceso y al portapapeles de Windows, sin imprimirse ni guardarse en archivos.
- No se aplicó un XML/CIP, no se desactivó protección alguna y el alta aún no se
  ha confirmado desde la interfaz.

### 2026-08-31 — Windows 11 — CATALOG-REFRESH-001

- Catálogo de API China actualizado a los 19 modelos mostrados por Daniel:
  19 entradas exactas, cuatro retiros de versiones antiguas y cinco versiones
  nuevas; `sensenova-u1.5-lite` queda como imagen sin capacidades inventadas.
- Pruebas focalizadas tras reconstruir `@luxy/shared`: **5 archivos, 182
  pruebas superadas**. La primera ejecución detectó que Agent usaba la
  compilación anterior de Shared; al reconstruir, pasó sin cambiar producción.
- Puerta final: `npm run lint`, `npm run typecheck`, `npm test` y `npm run
  build` terminaron con exit 0; **97 archivos, 1.662 pruebas superadas, 9
  omitidas**. `git diff --check` también pasó.
- No se llamó a `/v1/models`, no se consumieron tokens ni se añadieron claves.

### 2026-08-31 — Windows 11 — OPS-REGISTRATION-001, reintento real

- Gateway real: `GET /health` devuelve `status: ok` y `configured: true`.
- Desktop: `npm run dev --workspace @luxy/desktop` compila main y preload, pero
  termina con `spawn UNKNOWN` al crear Electron.
- Evidencia de sistema del mismo intento: Code Integrity 3033/3077 a las 08:13,
  Policy ID `{0283ac0f-fff1-49ae-ada1-8a933130cad6}`; el binario no satisface el
  nivel de firma empresarial.
- Configuración: `config.json` y `secrets.enc` siguen sin existir. No hay secreto
  de registro en el entorno ni `.dev.vars` local.
- Cloudflare: Wrangler 4.114.0 responde, pero `whoami` confirma que no hay sesión
  autenticada. No se inició login ni se cambió ningún secret.
- Firma local: ningún certificado de código disponible con clave privada en los
  almacenes personal del usuario o de la máquina.
- No se ejecutó el alta y no se generó, imprimió ni guardó UUID/token alguno.

### 2026-08-28 — Windows 11 — OPS-REGISTRATION-001

- Pruebas dirigidas: `Setup.test.ts` + `ipc.test.ts`, **35/35**.
- Puerta final:
  - `npm run lint`: exit 0;
  - `npm run typecheck`: exit 0;
  - `npm test`: **97 archivos, 1.662 pruebas superadas, 9 omitidas, 0 fallos**;
  - `npm run build`: exit 0 en los seis workspaces.
- Build de Desktop generado correctamente; incluye hostname no secreto, ID
  persistente/visible y el onboarding de F2.4-T1.
- Smoke de arranque: **bloqueado antes de ejecutar código de Luxy**. Windows
  Code Integrity registra eventos 3033/3077: `electron.exe` no satisface el
  nivel de firma empresarial (Policy ID
  `{0283ac0f-fff1-49ae-ada1-8a933130cad6}`). No hay proceso o ventana restante.
- Gateway real: `/health` responde `status: ok`, `configured: true`.
- Registro real: no ejecutado; falta `MACHINE_REGISTRATION_SECRET`, por lo que
  no existe todavía UUID ni token para este ordenador.

### 2026-08-28 — Windows 11 — F2.4-T1

- Worktree: `luxy/f2-4-conversation-library`, base `main` @ `00a9cc1`.
- Instalación local: `npm install --ignore-scripts`, 495 paquetes; no se
  ejecutaron scripts de dependencias. NPM volvió a informar las 12
  vulnerabilidades abiertas en `LA-027`; no se aplicó ninguna corrección.
- Pruebas dirigidas: `conversation.test.ts` + `studio.test.ts`, **78/78**.
- Puerta final:
  - `npm run lint`: exit 0;
  - `npm run typecheck`: exit 0;
  - `npm test`: **96 archivos, 1.655 pruebas superadas, 14 omitidas, 0 fallos**;
  - `npm run build`: exit 0 en `remote-crypto`, `remote-protocol`, `shared`,
    `agent`, `desktop` y `gateway`.
- Pruebas nuevas: revisión de título/archivo en metadata, búsqueda sin acentos
  sobre título/pregunta/respuesta, archivo/restauración y autorización de la
  mutación de biblioteca.
- Corrección de infraestructura de prueba: el repositorio huérfano temporal
  configura su propia identidad Git; ya no depende del perfil global de la
  máquina.
- Diagnósticos previos, no ocultados: una ejecución falló porque `git` no estaba
  en `PATH`; otra dejó sólo el commit huérfano fallando por identidad global.
  Tras corregir el entorno de proceso y aislar el fixture, la puerta final pasó.
- `git diff --check`: correcto. Prettier acotado a los archivos modificados.
- No se ejecutó navegador, API real, migración, deploy, commit ni push.

### 2026-08-27 — Windows 11 — F4.9-DYNAMIC-HTTP-PROVIDERS

- Worktree: `luxy/f4-9-dynamic-http-providers`, base `main` @ `2ae1291`.
- `npm.cmd run check`: exit 0.
- Lint: correcto.
- Typecheck: correcto.
- Suite completa: **96 archivos, 1.656 pruebas superadas, 9 omitidas, 0
  fallos**.
- Build: `remote-crypto`, `remote-protocol`, `shared`, `agent`, `desktop` y
  `gateway` correctos.
- Pruebas nuevas o ampliadas: validación de proveedores y URLs; IPC de guardado
  conjunto; invalidación/autorización de secretos; formulario; exposición y
  creación desde Gateway; recarga y parada limpia del host.
- Incidencia encontrada y cerrada: el primer pase rechazó el nombre histórico
  `connection:<id>`; el contrato final lo conserva y limita las altas nuevas de
  Studio a nombres internos seguros.
- `npm.cmd run format:check`: no es una puerta limpia del checkpoint; reportó
  333 archivos preexistentes. No se aplicó formato global.
- Sin API real, tokens, automatización de navegador, migración, deploy, commit
  ni push.

### 2026-08-21 15:00 — Windows 11 — smoke test manual de la copia canónica (LUXY-CONSOLIDATION-001)

- Objetivo: verificar visualmente, con la app real corriendo, que la copia
  canónica (`feat/luxy-desktop` @ `e40268a` en su momento; hoy `90eff24`) abre
  y que el bloque integrado en la consolidación (diálogo de confirmación
  React, ficha de proyecto, campos Proyecto/Rama) funciona de verdad, no sólo
  en pruebas automatizadas.
- Cómo: `npm run desktop:dev` real (Electron + Vite dev server), ventana
  real en pantalla. Automatizado con UI Automation
  (`System.Windows.Automation`, `InvokePattern`) para navegar/pulsar
  botones por su nombre accesible — más fiable que coordenadas de píxel — y
  capturas de pantalla (PowerShell + `System.Drawing`) para verificación
  visual en cada paso. Máquina conectada: `portatil-clase`, gateway real
  (`luxy-gateway.danielux135.workers.dev`), datos reales de Supabase (30
  trabajos, 17 conversaciones guardadas, 3 proyectos).
- Comprobado y correcto:
  1. **Arranque**: agente en marcha, Gateway conectado, Studio abre en
     Inicio sin errores de consola visibles.
  2. **Diálogo de confirmación React**: en Trabajos, seleccionado el trabajo
     fallido real `LUX-8APM` (minimax/MiniMax-M3), pulsado «Reintentar
     trabajo» → aparece el diálogo `CONFIRMAR ACCION` con «¿Reintentar
     LUX-8APM?», proveedor/modelo y el aviso de continuidad de worktree,
     botones VOLVER/REINTENTAR. Cerrado con **VOLVER** — no se creó ningún
     trabajo ni se llamó a ningún proveedor.
  3. **Ficha editable de proyecto**: en Proyectos, pulsado «Editar ficha»
     del proyecto `test` → panel «FICHA · TEST» con alias estable, nombre
     visible, tipo base, stack, carpeta de la máquina y el aviso de que la
     ficha es local y no se versiona. Cerrado con **CERRAR**, sin guardar
     cambios.
  4. **Campos Proyecto/Rama**: visibles en el detalle de `LUX-8APM`
     (`PROYECTO: test`, `RAMA: sin rama`), junto a Estado, Origen,
     Proveedor, Modelo, Pruebas OK/Falladas, Llamadas al modelo y
     Herramientas ejecutadas.
  5. **Navegación básica de Studio**: Inicio, Trabajos, Proyectos —
     historial real de 30 trabajos, formulario «Nueva tarea» con
     máquina/proyecto/proveedor resueltos.
  6. **Conversaciones**: historial de 17 guardadas, una conversación real
     abierta con turnos, tokens, duración y botones de feedback visibles.
  7. **Laboratorio**: catálogo de pruebas (4 ejecutables · 8 definidas),
     formulario «Preparar una prueba» resuelve máquina/proyecto/modelo
     compatible sin errores.
  8. **Ajustes (Configuración)**: nombre de máquina, URL del Gateway, token
     enmascarado (`•••••••••••`, no se mostró el valor real), arranque y
     seguridad visibles.
- No ejecutado a propósito: ninguna API real de proveedor, ningún trabajo
  nuevo, ninguna evaluación del Laboratorio, ninguna migración ni deploy. El
  único job pre-existente tocado (`LUX-8APM`) sólo se **seleccionó** (lectura)
  y su diálogo de reintento se **canceló**.
- Problemas encontrados: **ninguno funcional.** Un problema puramente de
  automatización (no del producto): el clic de ratón simulado por posición
  de píxel fallaba de forma intermitente porque el foco de la ventana volvía
  a esta sesión de Claude Code entre llamadas; se resolvió cambiando a
  UI Automation (`InvokePattern` por nombre accesible), que no depende de
  coordenadas ni de qué ventana tenga el foco del teclado. No requirió
  ningún cambio de código en Luxy.
- Cierre: `taskkill` sobre el proceso principal de Electron (PID capturado
  al lanzar `npm run desktop:dev`) cerró limpiamente todo el árbol de
  procesos (Electron + agente + Vite dev server). `tasklist` posterior:
  cero procesos `electron.exe`/`node.exe` de Luxy restantes.

### Registros rescatados de `git stash@{0}` — 2026-08-21

Los cinco registros siguientes existían en el checkout principal antes de la
fusión con `luxy/consolidate-worktrees` y no habían llegado a esa rama. El
código que documentan (catálogo de 23 modelos, `hy3`, separadores CSS por
familia en `.model-catalog-list`) ya está confirmado presente y probado en
`e40268a` por otra vía; se recuperan aquí sólo para no perder el rastro
histórico de cuándo y cómo se validaron manualmente.

### 2026-08-11 — Windows 11 — F4.1-T6

- Cambio: catálogo alineado con los 23 modelos confirmados manualmente; sustituidos los Qwen antiguos y añadido `hy3`.
- `npm.cmd run lint`: exit 0.
- `npm.cmd run typecheck`: exit 0.
- `npm.cmd test`: **1.573 passed, 0 failed, 9 skipped**, 85/85 archivos; exit 0.
- `npm.cmd run build`: exit 0.
- Prueba focalizada previa: **100 passed, 0 failed**, 4 archivos.
- Sin proveedores reales, precios, migraciones, deploy, push ni consumo de tokens.

### 2026-08-11 — Windows 11 — F4.3-UI

- Cambio: layout específico para historial de evaluaciones, comparaciones y
  evidencia; fallback responsive a una columna.
- `npm.cmd run lint`: exit 0.
- `npm.cmd run typecheck`: exit 0.
- `npm.cmd test`: **1.573 passed, 0 failed, 9 skipped**, 85/85 archivos;
  exit 0.
- `npm.cmd run build`: exit 0.
- No se ejecutaron modelos ni se consultaron precios.

### 2026-08-11 — Windows 11 — F4.1-T7

- Cambio: los selectores consumen el catálogo real persistido tras actualizar
  modelos; añadido fallback seguro para identificadores nuevos.
- `npm.cmd run lint`: exit 0.
- `npm.cmd run typecheck`: exit 0.
- `npm.cmd test`: **1.574 passed, 0 failed, 9 skipped**, 85/85 archivos;
  exit 0.
- `npm.cmd run build`: exit 0.
- Pruebas focalizadas: **54 passed, 0 failed**, 3 archivos.
- Sin proveedores reales, precios, migraciones, deploy, push ni consumo de
  tokens.

### 2026-08-11 — Windows 11 — F4.1-UI

- Cambio: separadores visuales movidos de cada modelo al bloque de familia en
  la pantalla Modelos.
- `npm.cmd run lint`: exit 0.
- `npm.cmd run typecheck`: exit 0.
- `npm.cmd test`: **1.574 passed, 0 failed, 9 skipped**, 85/85 archivos;
  exit 0.
- `npm.cmd run build`: exit 0.

### 2026-08-11 — Windows 11 — F4.1-UI2

- Corrección: las listas del catálogo ya no heredan el borde por elemento de
  `.list`; separación exclusiva por familia.
- `npm.cmd run lint`: exit 0.
- `npm.cmd run typecheck`: exit 0.
- `npm.cmd test`: **1.574 passed, 0 failed, 9 skipped**, 85/85 archivos.
- `npm.cmd run build`: exit 0.

### 2026-08-21 — Windows 11 — LUXY-CONSOLIDATION-001 (bloque 1)

- Worktree: `luxy-consolidate-worktrees` (`luxy/consolidate-worktrees`), tras
  portar el diálogo React embebido a `Studio.tsx` (D-037) y la ficha de
  proyecto de `lux-auto-init-git` (D-034/D-035/D-036, código ya integrado en
  este worktree salvo el panel de UI).
- Comandos ejecutados por separado: `npm run typecheck`, `npx vitest run
  apps/desktop/src/renderer/project-profile.test.ts
  apps/desktop/src/shared/ipc.test.ts`, `npm test`, `npm run lint`, `npm run
  build`.
- Typecheck: correcto, sin errores.
- Pruebas focalizadas (`project-profile.test.ts`, `ipc.test.ts`): 38 pasadas, 0
  fallos.
- Suite completa: **94 archivos, 1.641 pasadas, 9 omitidas, 0 fallos**, 69,44 s.
- Lint: sin incidencias.
- Build: shared, agent, desktop y gateway correctos (electron-vite + tsc -b
  para los cuatro workspaces).
- No se ejecutaron modelos reales, migraciones, deploy, commit ni push.

### 2026-08-17 — Windows 11 — GIT-CHECKPOINT-001

- Base: `luxy/auto-init-git` @ `1b01fc3` más el checkpoint local autorizado.
- Comando exacto: `npm.cmd run check`.
- Exit code: 0.
- Lint: correcto.
- Typecheck: correcto.
- Suite: **1.594 pasadas, 0 fallos, 9 omitidas**, 88/88 archivos; Vitest 73,15 s.
- Build: shared, agent, desktop, gateway y paquetes Remote correctos.
- Comprobaciones adicionales: `git diff --check` sin errores; el escaneo de
  patrones de secretos sólo encontró valores ficticios en pruebas de redacción.
- No se ejecutaron modelos reales, migraciones, deploy ni push.

### 2026-08-11 — Codex — F4.8-T5-GATEWAY-GUARD

- Evidencia local: `LUX-8ZLC`, ejecutado a las 12:04 locales, creó un worktree
  nuevo porque no recibió `resumeWorktreePath`.
- Focalizadas: 107 pasadas, 0 fallos.
- Suite: 88 archivos; 1.594 pasadas, 9 omitidas, 0 fallos.
- Lint, typecheck y build completo: correctos.

### 2026-08-11 — Codex — UI-JOB-FOCUS

- Prueba focalizada de política: 2 pasadas; IPC: 32 pasadas.
- `npm.cmd run lint`: correcto.
- `npm.cmd run typecheck`: correcto.
- `npm.cmd test`: 87 archivos; 1.592 pasadas, 9 omitidas, 0 fallos.
- `npm.cmd run build`: correcto en todos los workspaces.
- Validación visual pendiente: Electron/Windows debe confirmar que desaparece
  el bloqueo real.

### 2026-08-11 — Codex — F4.8-T5

- Focalizadas: 5 archivos, 162 pruebas pasadas, 0 fallos.
- `npm.cmd run lint`: correcto.
- `npm.cmd run typecheck`: correcto.
- `npm.cmd test`: 86 archivos; 1.590 pasadas, 9 omitidas, 0 fallos.
- `npm.cmd run build`: correcto en shared, agent, desktop, gateway y paquetes
  remote.
- Las pruebas crean repositorios y worktrees temporales reales; no llaman a
  modelos ni consumen APIs.

Separar siempre resultados históricos, resultados de la copia actual y pruebas
manuales. No transformar un fallo no ejecutado en «omitido».

## 2026-08-20 — CONSOLIDATE-WORKTREES-001

- `82e728a`: `npm.cmd run check` correcto; **1.602 passed**, 9 skipped.
- `cbac4f2`: `npm.cmd run check` correcto; **1.622 passed**, 9 skipped.
- No hubo llamadas reales, push, despliegues ni migraciones.

## 2026-08-20 — BUG-RATE-LIMIT-UX-001

- `npm.cmd test -- --run apps/agent/src/providers/providers.test.ts`: **73 passed**, exit 0.

## 2026-08-20 — BUG-TIMEOUT-DEEPSEEK-001

- `npm.cmd test -- --run apps/agent/src/providers/providers.test.ts`: **75 passed**, exit 0.

## 2026-08-20 — BUG-HUNYUAN-002

- Prueba enfocada: `npm.cmd test -- --run packages/shared/src/schemas.test.ts packages/shared/src/telegram/commands.test.ts`: **40 passed**, exit 0.
- Validación completa: `npm.cmd run check`: **exit 0**; lint, typecheck, build y **1.582 passed**, 9 skipped en 88 archivos.
- Studio: reiniciado desde el paquete `apps/desktop` de `luxy/ux-001-detalle-trabajo`; la ventana **Luxy** está abierta con proceso `17020`. Pendiente confirmar `LA-021`.

## 2026-08-20 — CATALOG-DETECTED-003

- `npm.cmd test -- --run packages/shared/src/models/catalog-fetch.test.ts packages/shared/src/models/registry.test.ts`: **53 passed**, exit 0.
- `npm.cmd run typecheck`: exit 0.
- No hubo llamadas reales, push, despliegues ni migraciones.

## 2026-08-20 — COMMAND-POLICY-001

- `npm.cmd run build --workspace @luxy/shared`: exit 0.
- `npm.cmd test -- --run apps/agent/src/agent.test.ts`: **76 passed**, exit 0.
- No hubo llamadas reales, push, despliegues ni migraciones.

## 2026-08-20 — PROJECT-PROFILE-CORE-001

- `npm.cmd run typecheck`: exit 0.
- `npm.cmd run build --workspace @luxy/shared`: exit 0.
- `npm.cmd test -- --run apps/agent/src/agent.test.ts apps/gateway/src/handlers/studio.test.ts apps/gateway/src/repository.test.ts`: **114 passed**, exit 0.
- No hubo llamadas reales, push, despliegues ni migraciones.

## 2026-08-20 — PROJECT-SCOPE-CORE-001

- `npm.cmd run typecheck`: exit 0.
- `npm.cmd run build --workspace @luxy/shared`: exit 0.
- `npm.cmd test -- --run apps/desktop/src/renderer/project-context.test.ts apps/desktop/src/shared/ipc.test.ts`: **36 passed**, exit 0.

## 2026-08-20 — PROJECT-SCOPE-UI-001

- `npm.cmd run typecheck`: exit 0.
- `npm.cmd test -- --run apps/desktop/src`: **362 passed**, exit 0.
- `npm.cmd run build --workspace @luxy/desktop`: exit 0.

### 2026-08-10 — Codex — F4.8-T4

- Prueba añadida: `buildProviderPrompt` incluye instrucciones de continuación
  para un trabajo reanudado.
- `npm.cmd run lint`: **pasado**.
- `npm.cmd run typecheck`: **pasado**.
- `npm.cmd test -- --run apps/agent/src/agent.test.ts`: **75/75 pasadas**.
- `npm.cmd run desktop:build`: **pasado**; bundle de agente y renderer
  reconstruidos en este worktree.
- No se hicieron llamadas reales al proveedor ni despliegues.

### 2026-08-10 — Codex — F4.8-T4b

- `npm.cmd run lint`: pasado.
- `npm.cmd run typecheck`: pasado.
- `npm.cmd run desktop:test`: **328/328 pasadas**.
- `npm.cmd run desktop:build`: pasado.

### 2026-08-10 — Codex — F4.8-T4c

- Prueba nueva: el prompt autónomo exige continuar fases y no terminar con una
  pregunta.
- `npm.cmd run lint`: pasado.
- `npm.cmd run typecheck`: pasado.
- `npm.cmd test -- --run apps/agent/src/agent.test.ts`: **76/76 pasadas**.
- `npm.cmd run desktop:build`: pasado.

### 2026-08-10 — Codex — F4.8-T4d

- `npm.cmd run lint`: pasado.
- `npm.cmd run typecheck`: pasado.
- `npm.cmd test -- --run apps/agent/src/providers/providers.test.ts`: **72/72 pasadas**.
- `npm.cmd run desktop:build`: pasado.

### 2026-08-10 — Codex — F4.8-T1

- Prueba focalizada: `vitest run apps/agent/src/agent.test.ts` — **72 passed, 0 failed**.
- Casos nuevos: inicialización de proyecto no-Git, `.gitignore` creado sólo si falta, exclusión de `.env` y `node_modules`, commit local `estado inicial`.
- `npm run lint`: pasado.
- `npm run typecheck`: bloqueado por `TS2688`, falta `@cloudflare/workers-types` en las dependencias disponibles.
- `npm test` y `npm run build`: no ejecutados después del bloqueo de typecheck.
- No se llamó a proveedores reales ni se consumieron tokens.

### 2026-08-10 — Codex — F4.8-T2

- Pruebas focalizadas: agente, Gateway Studio y Desktop — **103 passed, 0 failed**.
- Cobertura nueva: validar y reanudar la misma ruta/rama de worktree; Gateway
  sólo acepta el intento anterior del mismo Studio, máquina, proyecto,
  proveedor, modelo y prompt.
- `npm run lint`: pasado en la ejecución conjunta.
- `npm run typecheck`: bloqueado por `@cloudflare/workers-types` ausente y por
  el enlace temporal de `@luxy/shared` al checkout original, que no contenía
  todavía `resumeJobId`; no se ocultó el fallo.
- `npm test` y `npm run build`: pendientes con dependencias completas.

### 2026-08-10 — Codex — F4.8-T3

- Comprobación local: `C:\Users\daniel\Desktop\test` no existe en este
  portátil.
- Prueba añadida para que una ruta inexistente produzca un error de proyecto
  claro, no `ENOENT`.
- Ejecución de la prueba nueva: pendiente tras restaurar dependencias.

## Línea base histórica del checkpoint

### 2026-08-02 — Windows — `luxy-work-update-001`

- `npm test`: 1.260 passed, 14 skipped.
- `npm run build`: passed.
- Procedencia: salida devuelta por Daniel tras aplicar el parche principal.

### 2026-08-04 — finalización por señales

- Pruebas específicas: 91/91 passed.
- `npm run lint`: passed.
- `npm run typecheck`: passed.
- `npm run build`: passed.
- Suite global informada: sin regresiones nuevas; fallos ambientales Linux ya
  conocidos.

### 2026-08-04 — outcome, tokens y memoria

- Pruebas específicas: 30/30 passed.
- `npm run lint`: passed.
- `npm run typecheck`: passed.
- `npm run build`: passed.
- Confirmación manual de Daniel: las respuestas normales finalizan, muestran
  tokens y guardan memoria.

### 2026-08-04 — feedback

- Pruebas específicas: 11/11 passed.
- `npm run lint`: passed.
- `npm run typecheck`: passed.
- `npm run build`: passed.
- Suite global informada: 1.312 ejecutadas, 1.294 passed, 9 skipped, 9 fallos
  ambientales Linux y dos suites Electron bloqueadas por caché/permisos.
- Confirmación manual del primer clic: pendiente.

## Incidencia manual que abre P0

### 2026-08-04 — Kimi — generación larga de web

- Duración observada: aproximadamente 23 min 43 s.
- Tokens de salida mostrados por el proveedor: alrededor de 6.422.
- Resultado: HTML incompleto, terminado a mitad de una etiqueta.
- Memoria: fallback contaminado por HTML/CSS/JS.
- `finish_reason`: no capturado.
- Motivo de aborto/cierre: no capturado.
- Conclusión válida: resultado y memoria no son fiables para este caso.
- Conclusión no válida todavía: «alcanzó el límite de tokens» o «Luxy cortó la
  conexión».

## Comprobación de este paquete documental

### 2026-08-04 — copia Linux de referencia — DOC-HANDOFF-001

- Prettier sobre los archivos modificados: passed.
- Validación de `FILE-MANIFEST.json`: passed.
- Existencia y referencias de documentos canónicos: passed.
- `npm run lint`: passed.
- `npm run typecheck`: passed.
- `npm test`: exit 1; 1.294 passed, 9 skipped, 9 failed y 2 suites no pudieron
  cargarse.
- `npm run build`: passed al ejecutarlo por separado después de la suite.

Fallos de suite conservados:

- 4 en `docs.test.ts` porque la copia de auditoría no contiene `.env.example`
  ni `.env.providers.example`.
- 4 en `agent.test.ts` por expectativas específicas de shims y precedencia
  `.exe`/`.cmd` de Windows ejecutadas en Linux.
- 1 en `confine.test.ts` por normalización de barra invertida de Windows en
  Linux.
- 2 suites Electron no cargaron porque el entorno no permite crear
  `/root/.cache/electron` y el binario no está instalado en esta copia.

Clasificación: línea base ambiental conocida. No apareció un fallo nuevo ligado
a los documentos añadidos. La suite global no se declara verde.

## Línea base real del worktree de Windows

### 2026-08-05 08:36 — Windows — `luxy-work-update-001` — P0.0

- Commit/base o diff: HEAD `61fb7ee` con 29 archivos modificados y 22 sin
  seguimiento (`+1603 / -88`).
- Comando exacto: `npx vitest run --reporter=dot` sobre las ocho suites de
  Conversaciones, y después `npm test`.
- Exit code: 0 en ambos.
- Passed / failed / skipped:
  - suites de Conversaciones: 8 archivos, 57 passed, 0 failed.
  - suite global: 68 archivos, 1.316 passed, 0 failed, 9 skipped.
- Duración: 3,31 s y 57,30 s.
- Fallos completos: ninguno.
- Clasificación: esperado. **Los 9 fallos ambientales del 2026-08-04 eran
  exclusivos de la copia Linux** (`docs.test.ts` sin `.env.example`, shims de
  Windows, `confine.test.ts`) y las dos suites de Electron sí cargan aquí. En
  esta máquina la línea base es verde: un fallo nuevo es una regresión.
- Evidencia manual adicional: `git apply --reverse --check` confirma presentes
  `luxy-conversations-signal-finalization.patch`,
  `luxy-conversations-outcome-token-finalization-fix.patch` y
  `luxy-conversations-feedback-single-click-fix.patch`.

### 2026-08-05 08:51 — Windows — `luxy-work-update-001` — P0.1

- Commit/base o diff: HEAD `61fb7ee` más los cambios de `P0.1` sin confirmar.
- Comando exacto: `npm run lint`, `npm run typecheck`, `npm test`,
  `npm run build`, y vitest por suite durante el desarrollo.
- Exit code: 0 en los cuatro.
- Passed / failed / skipped: 69 archivos, 1.334 passed, 0 failed, 9 skipped
  (línea base previa: 68 archivos, 1.316 passed).
- Duración: 44,63 s la suite completa.
- Fallos completos: ninguno al cerrar. Durante el desarrollo fallaron dos
  pruebas nuevas y las dos eran del mock, no del código:
  1. `textLength: 0` en el corte de socket, porque `retryWithBackoff` repite la
     petición y un `ReadableStream` ya consumido no vuelve a dar bytes. Se
     corrigió el mock para devolver un cuerpo nuevo por intento. **Dejó a la
     vista que un corte con texto parcial se reintenta entero**; anotado para
     `P0.2`.
  2. Timeout de 20 s en la cancelación, porque el mock no hacía fallar el cuerpo
     al abortar y `undici` sí lo hace. Se corrigió el mock.
- Clasificación: esperado.
- Evidencia manual adicional: ninguna. `LA-006` sigue bloqueada hasta `P0.4`.

### 2026-08-05 09:49 — Windows — `luxy-work-update-001` — P0.2

- Commit/base o diff: HEAD `61fb7ee` más los cambios de `P0.1` y `P0.2` sin
  confirmar.
- Comando exacto: `npm run lint`, `npm run typecheck`, `npm test`,
  `npm run build`.
- Exit code: 0 en los cuatro.
- Passed / failed / skipped: 70 archivos, 1.356 passed, 0 failed, 9 skipped
  (antes de `P0.2`: 69 archivos y 1.334 passed).
- Duración: 51,85 s la suite completa.
- Fallos completos: ninguno al cerrar. Durante el desarrollo falló una
  aserción de `P0.1` que comprobaba que la metadata del diagnóstico contenía
  **sólo** `responseTermination`; ahora lleva también `responseOutcome`. Es el
  cambio buscado, y la prueba se actualizó.
- Clasificación: esperado.
- Evidencia del arreglo del reintento: la prueba cuenta los intentos reales.
  Con texto parcial, 1 intento; sin texto, 3. La rama sin texto tarda ~7 s
  porque ejecuta el backoff de verdad.
- Evidencia manual adicional: ninguna. `LA-006` sigue bloqueada hasta `P0.4`.

### 2026-08-05 10:53 — Windows — `luxy-work-update-001` — P0.2b y P0.3

- Commit/base o diff: HEAD `61fb7ee` más `P0.1`–`P0.3` sin confirmar.
- Comando exacto: `npm run lint`, `npm run typecheck`, `npm test`,
  `npm run build`.
- Exit code: 0 en los cuatro.
- Passed / failed / skipped: 70 archivos, 1.366 passed, 0 failed, 9 skipped
  (antes de este paso: 1.356 passed).
- Duración: 53,97 s la suite completa.
- Fallo reproducido a propósito antes del arreglo: `un usage intermedio no
puede cortar una respuesta que continua` devolvía `<html>` en vez de
  `<html><body>mucho mas</body>`. Es el corte que vio Daniel, en pequeño.
- Clasificación: regresión encontrada y corregida.
- Nota de coste: la prueba del proveedor que reproduce el proxy que no cierra el
  cuerpo usa `softTerminalGraceMs: 50`; con el valor real esperaría 15 s. El
  valor por defecto se comprueba aparte contra `SOFT_TERMINAL_GRACE_MS`.
- Evidencia manual pendiente: `LA-006` (repetir la web con el build nuevo) y
  `LA-007` (tope real de salida de Kimi K2.6).

### 2026-08-05 11:15 — Windows — `luxy-work-update-001` — P0.3b

- Commit/base o diff: HEAD `61fb7ee` más `P0.1`–`P0.3b` sin confirmar.
- Comando exacto: `npm run lint`, `npm run typecheck`, `npm test`,
  `npm run build`.
- Exit code: 0 en los cuatro.
- Passed / failed / skipped: 70 archivos, 1.370 passed, 0 failed, 9 skipped
  (antes de este paso: 1.366 passed).
- Duración: 54,16 s la suite completa.
- Fallos completos: ninguno.
- Clasificación: regresión encontrada y corregida.
- Evidencia de producción usada para el diagnóstico (sólo lectura, sin volcar
  contenido): metadata y longitudes de `LUX-YJT9` y `LUX-8B8T`. Ambos con
  `transportEnd: done_marker`, `finishReason: stop`, `abortedBy: null`,
  7.716 y 7.691 caracteres recibidos y **4.000 guardados**.
- Evidencia manual pendiente: `LA-006` y `LA-007`.

### 2026-08-05 16:36 — Windows — `luxy-work-update-001` — P0.3c

- Commit/base o diff: HEAD `61fb7ee` más `P0.1`–`P0.3c` sin confirmar.
- Comando exacto: `npm run lint`, `npm run typecheck`, `npm test`,
  `npm run build`.
- Exit code: 0 en los cuatro.
- Passed / failed / skipped: 70 archivos, 1.379 passed, 0 failed, 9 skipped
  (antes de este paso: 1.370 passed).
- Fallos completos: ninguno al cerrar. Durante el desarrollo falló la prueba del
  límite de plan porque el detector sólo miraba el mensaje del error externo y
  no el del envuelto. Se corrigió el código, no la prueba.
- Clasificación: regresión encontrada y corregida.
- Evidencia de producción (sólo lectura): `LUX-3966` con `finish_reason: length`,
  8.192 tokens de salida, 22.574 caracteres recibidos y **22.025 guardados**.
  Confirma en real el arreglo del tope de guardado y la detección de truncado.
- Evidencia manual pendiente: `LA-007`.

### 2026-08-05 22:03 — Windows 11, ordenador nuevo — MIGRACION-PC

- Commit/base o diff: `luxy/work-update-001-studio` @ `61fb7ee` más el parche
  recuperado (60 archivos, +7.997/−128). Repositorio
  `C:\Users\Daniel\Desktop\proyecto github\Luxy`.
- Comando exacto: `npm run build`, `npm test`, `npm run lint`,
  `npm run typecheck`, `npx prettier --check .`.
- Exit code: 0 los cinco.
- Passed / failed / skipped: **1.379 passed, 0 failed, 9 skipped**, 70/70
  archivos.
- Duración: ≈ 40 s la suite.
- Fallos completos: ninguno al final.
- Clasificación: esperado. Confirma que la migración reproduce el árbol del
  worktree antiguo.
- Evidencia manual adicional: **antes** del build, 9 archivos y 25 pruebas
  fallaban con `TypeError: Cannot read properties of undefined (reading
'safeParse')` en `apps/gateway/src/handlers/api.ts:89`. Causa demostrada:
  `packages/shared/dist` era de un build anterior al parche y no exportaba los
  esquemas nuevos; vitest resuelve `@luxy/shared` por el junction hacia ese
  `dist`. `npm run build` lo resolvió entero. **No era un fallo del parche ni
  del código recuperado.**
- Entorno: los seis junctions de `node_modules/@luxy/*` estaban ya reparados de
  la sesión anterior; sin ellos la suite no arranca.

### 2026-08-05 22:22 — Windows 11 — P0.4

- Commit/base o diff: `luxy/work-update-001-studio` @ `9012eda` más
  `apps/agent/src/response-matrix.test.ts`, sin cambios de producción.
- Comando exacto: `npm run lint`, `npm run typecheck`, `npm test`.
- Exit code: 0 los tres.
- Passed / failed / skipped: **1.398 passed, 0 failed, 9 skipped**, 71/71
  archivos. La matriz aporta 19 pruebas.
- Duración: ≈ 42 s la suite.
- Fallos completos: ninguno al final. Durante el desarrollo, uno solo:
  `expected 'structured' to be 'valid'` — el estado válido de
  `parseConversationMemoryResponse` se llama `structured`. Error de la prueba,
  no del código.
- Clasificación: esperado.
- Evidencia manual adicional: ninguna. El caso 10 usa un proveedor simulado; la
  comprobación de que Studio pinta bien el estado cancelado es `P0.5`.

### 2026-08-05 23:40 — Windows 11 — P0.5

- Commit/base o diff: `luxy/work-update-001-studio` @ `16c6e9a` más cuatro
  archivos: `packages/shared/src/schemas.ts`,
  `apps/desktop/src/renderer/conversation.ts`,
  `apps/desktop/src/renderer/pages/Conversations.tsx` y
  `apps/desktop/src/renderer/conversation.test.ts`.
- Comando exacto: `npx prettier --write` sobre los cuatro, `npm run lint`,
  `npm run typecheck`, `npm test`, `npm run build`.
- Exit code: 0 los cinco.
- Passed / failed / skipped: **1.408 passed, 0 failed, 9 skipped**, 71/71
  archivos. `P0.5` aporta 10 pruebas.
- Duración: ≈ 43 s la suite.
- Fallos completos: ninguno al final. Tres durante el desarrollo, los tres por
  inventar un valor en vez de leer el enum:
  1. `schemas.ts(269,85): error TS2366: Function lacks ending return statement` —
     el `switch` cubría cuatro estados de memoria y `CONVERSATION_MEMORY_STATUSES`
     tiene cinco; faltaba `rejected_code`.
  2. `expected null to deeply equal { input: 900, output: 4096 }` (2 pruebas) —
     la terminación de prueba no pasaba `responseTerminationSchema`: llevaba un
     `lastEvent` que no existe y le faltaba `finalUsageReceived`.
  3. Las mismas 2 pruebas otra vez: `transportEnd: 'stream_end'` no es miembro
     de `STREAM_TRANSPORT_ENDS`. El valor correcto es `local_end`.
- Clasificación: esperado. Los tres fallos son de las pruebas nuevas, ninguno
  toca código de producción ni pruebas anteriores.
- Evidencia manual adicional: **ninguna, y es un límite real**. Studio no arranca
  en este ordenador (falta la configuración de máquina y cuatro secretos, ver
  `LA-010`), así que nadie ha visto la tarjeta en pantalla. Lo verificado es el
  contrato, no el pixel: qué etiqueta sale, qué contadores se muestran, cuándo
  aparece el botón y qué frase de memoria corresponde a cada estado.

### 2026-08-06 08:17 — Windows 11 — LINEA-BASE

- Commit/base o diff: `feat/luxy-desktop` @ `c6e5094`, **árbol limpio** salvo
  cuatro elementos sin seguimiento que no son código (`Claves Luxy Supabase
test.txt`, `Luxy claves API.txt`, un handoff duplicado y `Web demos/`).
- Comando exacto: `npm run build`, `npm test`.
- Exit code: 0 los dos.
- Passed / failed / skipped: **1.408 passed, 0 failed, 9 skipped**, 71/71
  archivos.
- Duración: 51,5 s la suite.
- Fallos completos: ninguno.
- Clasificación: esperado. Reproduce exactamente lo que dejó `P0.5`, ahora ya
  commiteado en esta rama.
- Evidencia manual adicional: la ruta y la rama no son las de `LA-008`. El
  trabajo que allí figuraba «sin commitear» está en la historia de
  `feat/luxy-desktop`.

### 2026-08-06 08:34 — Windows 11 — P0.6a y P0.6b

- Commit/base o diff: `feat/luxy-desktop` @ `c6e5094` más
  `packages/shared/src/continuation.ts`,
  `packages/shared/src/continuation.test.ts`,
  `packages/shared/src/constants.ts`, `packages/shared/src/index.ts`,
  `packages/shared/src/schemas.ts`, `apps/gateway/src/handlers/studio.ts`,
  `apps/gateway/src/handlers/studio.test.ts`,
  `apps/desktop/src/renderer/conversation.ts`,
  `apps/desktop/src/renderer/conversation.test.ts`,
  `apps/desktop/src/renderer/useConversations.ts` y
  `apps/desktop/src/renderer/pages/Conversations.tsx`.
- Comando exacto: `npx prettier --write` sobre los archivos tocados,
  `npm run lint`, `npm run typecheck`, `npm run build`, `npm test`.
- Exit code: 0 los cinco.
- Passed / failed / skipped: **1.436 passed, 0 failed, 9 skipped**, 72/72
  archivos. `P0.6a` aporta 18 pruebas y `P0.6b` otras 10.
- Duración: 53,1 s la suite.
- Fallos completos: ninguno al final. Tres durante `P0.6a`, los tres por elegir
  un umbral a ojo en vez de medirlo contra un caso real:
  1. `expected 'appended' to be 'resynced'` — el ancla de resincronización
     exigía 120 caracteres repetidos; un modelo repite una línea, no un párrafo.
     Ahora se prueba de la más larga a la más corta.
  2. `expected 'appended' to be 'overlap'` — `      <li>Segundo</li>` son 22
     caracteres y el mínimo estaba en 24. Bajado a 16, con el motivo escrito al
     lado de la constante.
  3. `expected 'aaaaaaa\nlinea entera' to be 'linea entera'` — el corte por
     salto de línea de `continuationTail` miraba el primer tercio del trozo; se
     cambió a la primera mitad.
- Clasificación: esperado.
- Evidencia manual adicional: **ninguna, y es un límite real**. Studio no
  arranca en este ordenador (`LA-010`), así que nadie ha visto en pantalla el
  documento unido ni el aviso de costura sin demostrar. Lo verificado es el
  contrato: qué estrategia elige la unión en cada caso, qué llega al prompt, qué
  guarda el gateway y qué reconstruye el renderer.

### 2026-08-06 09:20 — Windows 11 — P0.8

- Commit/base o diff: `feat/luxy-desktop` @ `c6e5094` más lo de `P0.6a`/`P0.6b`
  y, de este paso, `apps/desktop/src/renderer/conversation.ts`,
  `apps/desktop/src/renderer/conversation.test.ts`,
  `apps/desktop/src/renderer/useConversations.ts` y
  `apps/desktop/src/renderer/useStudio.ts`.
- Comando exacto: `npx prettier --write` sobre los cuatro, `npm run lint`,
  `npm run typecheck`, `npm run build`, `npm test`.
- Exit code: 0 los cinco.
- Passed / failed / skipped: **1.443 passed, 0 failed, 9 skipped**, 72/72
  archivos. `P0.8` aporta 7 pruebas.
- Duración: 55,4 s la suite.
- Fallos completos: ninguno.
- Clasificación: regresión encontrada y corregida. El sondeo pedía el detalle de
  respuestas terminadas cada 1,5 s.
- Evidencia manual adicional: la salida de `wrangler` de Daniel, con el patrón
  repitiéndose cada menos de 3 s, y el panel de Supabase con **29.432 peticiones
  al API Gateway en 60 minutos**, 100 % de éxito. La medición **posterior** al
  arreglo está pendiente y es `LA-012`: lo que hay aquí es la aritmética del
  código (≈19.200/h → ≈480/h en reposo), no una medida.

### 2026-08-06 09:40 — Windows 11 — P0.9

- Commit/base o diff: lo anterior más `apps/desktop/src/renderer/conversation.ts`,
  `apps/desktop/src/renderer/conversation.test.ts`,
  `apps/desktop/src/renderer/useConversations.ts` y
  `apps/desktop/src/renderer/pages/Conversations.tsx`.
- Comando exacto: `npx prettier --write` sobre los cuatro, `npm run lint`,
  `npm run typecheck`, `npm run build`, `npm test`.
- Exit code: 0 los cinco.
- Passed / failed / skipped: **1.451 passed, 0 failed, 9 skipped**, 72/72
  archivos. `P0.9` aporta 8 pruebas.
- Duración: 48,8 s la suite.
- Fallos completos: ninguno.
- Comprobación del diff: primer intento con un whitespace final en el salto de
  línea de `DECISIONS.md`; corregido y repetido sin errores.
- Clasificación: esperado.
- Evidencia manual adicional: ninguna todavía. Lo verificado es el contrato del
  reductor de eventos locales, cuándo se considera que un directo es local y qué
  ritmo sale de cada combinación. La medición real sigue siendo `LA-012`.

### 2026-08-06 09:55 — Windows 11 — P0.6d

- Commit/base o diff: lo anterior más `packages/shared/src/schemas.ts`,
  `apps/agent/src/job-runner.ts`, `apps/agent/src/agent.ts`,
  `apps/gateway/src/handlers/api.ts`,
  `apps/agent/src/response-matrix.test.ts` y
  `apps/gateway/src/handlers/cancelled-events.test.ts`.
- Comando exacto: `npx prettier --write` sobre los seis, `npm run lint`,
  `npm run typecheck`, `npm run build`, `npm test`.
- Exit code: 0 los cinco.
- Passed / failed / skipped: **1.453 passed, 0 failed, 9 skipped**, 72/72
  archivos. `P0.6d` aporta 2 pruebas nuevas y amplía el caso 10 de la matriz.
- Duración: 53,5 s la suite.
- Fallos completos: ninguno.
- Clasificación: esperado.
- Evidencia manual adicional: ninguna. La comprobación real es cancelar una
  generación larga en Studio y ver que el texto sigue ahí; entra en `LA-012`.

### 2026-08-06 13:05 — Windows 11 — P0.6c

- Commit/base o diff: lo anterior más los dos módulos de artefactos
  (`packages/shared` y `apps/agent`), sus pruebas, `constants.ts`, `schemas.ts`,
  `index.ts`, `job-runner.ts`, `api.ts` del gateway y cinco archivos de Desktop
  (canal IPC, superficie, preload, handlers, main y renderer).
- Comando exacto: `npx prettier --write`, `npm run lint`, `npm run typecheck`,
  `npm run build`, `npm test`.
- Exit code: 0 los cinco.
- Passed / failed / skipped: **1.470 passed, 0 failed, 9 skipped**, 74/74
  archivos. `P0.6c` aporta 17 pruebas en dos archivos nuevos.
- Duración: 58,9 s la suite.
- Fallos completos: ninguno al final. Uno de lint durante el desarrollo:
  `ARTIFACT_KINDS` sólo se usa como tipo y `consistent-type-imports` exige
  `import type`.
- Clasificación: esperado.
- Evidencia manual adicional: ninguna. Las pruebas del agente escriben archivos
  de verdad en carpetas temporales, incluidas las dos de traversal; lo que falta
  es ver el botón **Abrir carpeta** en pantalla (`LA-012`).

### 2026-08-09 — Windows 11 — F4.1-T4

- Commit/base o diff: `feat/luxy-desktop` @ `59870c6`, más el diff local de
  `F4.1-T4`; `package-lock.json` ya estaba modificado y queda fuera del paso.
- Comando específico: `npx vitest run` sobre registro, catálogo leído y
  comandos de Telegram.
- Primera ejecución: 49 pasadas, 1 fallo. La familia SenseNova resolvía un alias
  implícito aunque ningún modelo lo declaraba. Clasificación: regresión
  encontrada por la prueba y corregida.
- Ejecución específica final: **88 pasadas, 0 fallos**, 3 archivos.
- Comprobación completa: `npm run lint`, `npm run typecheck`, `npm test`,
  `npm run build`.
- Exit code: 0 en las cuatro.
- Passed / failed / skipped: **1.488 passed, 0 failed, 9 skipped**, 75/75
  archivos; duración de Vitest 50,20 s.
- Fallos completos finales: ninguno.
- Comprobación del diff: la primera ejecución señaló whitespace final en dos
  saltos Markdown nuevos; corregido. Repetición con `core.safecrlf=false`: exit
  0, sin errores.
- Clasificación: esperado.
- Evidencia manual adicional: ninguna; no se consultó una API real. Precios y
  máximos efectivos permanecen pendientes de `LA-014`/`LA-007`.

### 2026-08-09 — Windows 11 — F4.1-T5

- Commit/base o diff: `feat/luxy-desktop` @ `59870c6`, más `F4.1-T4/T5`; el
  cambio ajeno de `package-lock.json` queda fuera.
- Comando específico: Vitest sobre catálogo, registro y contrato IPC.
- Resultado específico: **80 pasadas, 0 fallos**, 3 archivos.
- Comprobación completa: `npm run lint`, `npm run typecheck`, `npm test`,
  `npm run build`.
- Exit code: 0 en las cuatro.
- Passed / failed / skipped: **1.488 passed, 0 failed, 9 skipped**, 75/75
  archivos; duración de Vitest 114,55 s.
- Fallos completos: ninguno.
- Clasificación: esperado.
- Evidencia manual adicional: captura de Daniel con 22 modelos y rutas de
  precios sin entradas útiles; origina `D-022`.

### 2026-08-09 — Windows 11 — F4.2-T1

- Commit/base o diff: `feat/luxy-desktop` @ `59870c6`, más el diff local
  acumulado de `F4.1-T4/T5` y `F4.2-T1`; `package-lock.json` queda fuera.
- Comando específico: Vitest sobre evidencia de modelos, registro y contrato
  IPC.
- Resultado específico: **71 pasadas, 0 fallos**, 3 archivos; 6 pruebas nuevas.
- Comprobación completa: `npm run lint`, `npm run typecheck`, `npm test`,
  `npm run build`.
- Exit code: 0 en las cuatro.
- Passed / failed / skipped: **1.494 passed, 0 failed, 9 skipped**, 76/76
  archivos; duración de Vitest 171,25 s.
- Fallos completos: ninguno.
- Clasificación: esperado.
- Evidencia manual adicional: pendiente `LA-017`; no se ejecutaron modelos ni
  APIs reales.

### 2026-08-09 — Windows 11 — F4.2-T2

- Commit/base o diff: `feat/luxy-desktop` @ `59870c6`, más el diff local
  acumulado de `F4.1-T4/T5` y `F4.2-T1/T2`; el cambio ajeno de
  `package-lock.json` queda fuera.
- Comando específico: build de `@luxy/shared` y Vitest sobre evidencia de
  modelos, trabajos de conversación, finales del gateway, cancelaciones y cola
  de resultados.
- Primera ejecución específica: **28 pasadas, 3 fallos**. Los tres contratos
  del gateway descartaban `executedModel` porque los tests importaban el
  `dist` anterior de `@luxy/shared`. Clasificación: artefacto de build obsoleto.
- Segunda ejecución específica: **30 pasadas, 1 fallo**. El handler de
  cancelación sólo consideraba `null`, mientras una fixture heredada omitía
  `model`. Clasificación: borde de compatibilidad encontrado y corregido.
- Resultado específico final: **31 pasadas, 0 fallos**, 5 archivos.
- Comprobación completa: `npm run lint`, `npm run typecheck`, `npm test`,
  `npm run build`.
- Exit code: 0 en las cuatro.
- Passed / failed / skipped: **1.497 passed, 0 failed, 9 skipped**, 76/76
  archivos; duración de Vitest 116,02 s.
- Fallos completos finales: ninguno.
- Comprobaciones adicionales: 64/64 pruebas documentales; Prettier sobre los
  16 archivos del paso y `git diff --check`, exit 0. `npm run format:check`
  global, exit 1 por deuda previa en numerosos archivos y por un HTML inválido
  en `Web demos/GLM demos/index.html`; no pertenece a este cambio.
- Clasificación: esperado tras las dos correcciones descritas.
- Evidencia manual adicional: pendiente `LA-017`; no se invocaron proveedores
  ni APIs reales.

### 2026-08-09 — Windows 11 — F4.2-T3

- Commit/base o diff: `feat/luxy-desktop` @ `59870c6`, más el diff local
  acumulado de Fase 4; `package-lock.json` y archivos ajenos quedan fuera.
- Comando específico: Vitest sobre paginación/agregación de modelos, contrato
  IPC, handler de Studio y repositorio.
- Resultado específico final: **60 pasadas, 0 fallos**, 4 archivos; 7 pruebas
  nuevas respecto a `F4.2-T2`.
- Primera comprobación de tipos: exit 1. `offset` aparecía como obligatorio en
  preload, Conversaciones y Studio por usar un `default` en el esquema IPC.
  Corregido dejándolo opcional en esa frontera; segunda ejecución exit 0.
- Comprobación completa final: `npm run lint`, `npm run typecheck`, `npm test`,
  `npm run build`.
- Exit code final: 0 en las cuatro.
- Passed / failed / skipped: **1.504 passed, 0 failed, 9 skipped**, 76/76
  archivos; duración final de Vitest 99,84 s.
- Fallos completos finales: ninguno.
- Clasificación: incompatibilidad de tipos encontrada durante desarrollo y
  corregida antes de la suite final.
- Evidencia manual adicional: pendiente `LA-017`. No se consultaron APIs reales
  ni se desplegó el Gateway.

### 2026-08-09 — Windows 11 — F4.3-T1

- Commit/base o diff: `feat/luxy-desktop` @ `59870c6`, más el diff local
  acumulado de Fase 4; cambios ajenos y secretos quedan fuera.
- Comando específico: build de `@luxy/shared` y Vitest sobre catálogo de
  evaluaciones, registro de modelos y empaquetado de Desktop.
- Resultado específico: **46 pasadas, 0 fallos**, 3 archivos; 3 pruebas nuevas.
- Comprobación completa: `npm run lint`, `npm run typecheck`, `npm test`,
  `npm run build`.
- Exit code: 0 en las cuatro.
- Passed / failed / skipped: **1.507 passed, 0 failed, 9 skipped**, 77/77
  archivos; duración de Vitest 57,06 s.
- Fallos completos: ninguno.
- Clasificación: esperado.
- Evidencia manual adicional: pendiente `LA-018`; no se ejecutó ningún modelo,
  benchmark o API real.

### 2026-08-09 — Windows 11 — F4.3-T2

- Commit/base o diff: `feat/luxy-desktop` @ `59870c6`, más el diff local
  acumulado de Fase 4; cambios ajenos y secretos quedan fuera.
- Comando específico: build de `@luxy/shared` y Vitest sobre catálogo, fixtures,
  validadores, registro de modelos y empaquetado de Desktop.
- Resultado específico: **53 pasadas, 0 fallos**, 4 archivos; 7 pruebas nuevas.
- Comprobación completa: `npm run lint`, `npm run typecheck`, `npm test`,
  `npm run build`.
- Exit code: 0 en las cuatro.
- Passed / failed / skipped: **1.514 passed, 0 failed, 9 skipped**, 78/78
  archivos; duración de Vitest 82,97 s.
- Fallos completos: ninguno.
- Clasificación: esperado.
- Evidencia manual adicional: pendiente `LA-018`; no se ejecutó código generado,
  navegador, modelo, benchmark ni API real.

### 2026-08-09 — Windows 11 — F4.3-T3

- Commit/base o diff: `feat/luxy-desktop` @ `59870c6`, más el diff local
  acumulado de Fase 4; cambios ajenos y secretos quedan fuera.
- Comando específico: build de `@luxy/shared` y Vitest sobre evaluaciones,
  composición de prompt, fixtures, registro y empaquetado de Desktop.
- Resultado específico: **55 pasadas, 0 fallos**, 4 archivos; 2 pruebas nuevas.
- Comprobación completa: `npm run lint`, `npm run typecheck`, `npm test`,
  `npm run build`.
- Exit code: 0 en las cuatro.
- Passed / failed / skipped: **1.516 passed, 0 failed, 9 skipped**, 78/78
  archivos; duración de Vitest 116,19 s.
- Fallos completos: ninguno.
- Clasificación: esperado.
- Evidencia manual adicional: pendiente `LA-018`; no hubo IPC, Gateway,
  proveedor, persistencia ni API real.

### 2026-08-09 — Windows 11 — F4.3-T4

- Commit/base o diff: `feat/luxy-desktop` @ `59870c6`, más el diff local
  acumulado de Fase 4; `package-lock.json`, secretos y demos ajenos preservados.
- Comando específico: build de `@luxy/shared` y Vitest sobre esquema de
  evaluación, compatibilidad de conversaciones, Gateway, aislamiento del agente
  y catálogo/fixtures.
- Resultado específico: **37 pasadas, 0 fallos**, 6 archivos; 7 pruebas nuevas.
- Comprobación completa: Prettier de archivos tocados, `npm run lint`,
  `npm run typecheck`, `npm test`, `npm run build`.
- Exit code: 0 en las cuatro comprobaciones obligatorias y en formato.
- Passed / failed / skipped: **1.523 passed, 0 failed, 9 skipped**, 80/80
  archivos; duración final de Vitest 73,00 s.
- Fallos durante desarrollo: dos expectativas iniciales. El Gateway leía el
  `dist` shared anterior antes de reconstruirlo; el agente aún ejecutaba checks
  para evaluaciones. Se reconstruyó shared y se generalizó la barrera de solo
  lectura; la repetición específica y la matriz completa quedaron verdes.
- Clasificación final: esperado.
- Evidencia manual adicional: pendiente `LA-018`; no hubo IPC de ejecución,
  proveedor, API real, migración ni deploy.

### 2026-08-09 — Windows 11 — F4.3-T5

- Commit/base o diff: `feat/luxy-desktop` @ `59870c6`, más el diff local
  acumulado; cambios ajenos, claves y demos preservados.
- Comando específico: build shared y Vitest sobre resultados de evaluación y
  cierre final del Gateway.
- Resultado específico: **18 pasadas, 0 fallos**, 2 archivos; 8 pruebas nuevas.
- Comprobación completa: Prettier de archivos tocados, `npm run lint`,
  `npm run typecheck`, `npm test` y `npm run build`.
- Exit code: 0 en todas.
- Passed / failed / skipped: **1.531 passed, 0 failed, 9 skipped**, 81/81
  archivos; duración final de Vitest 125,12 s.
- Fallos completos: ninguno.
- Clasificación: esperado.
- Evidencia manual adicional: ninguna necesaria para este contrato; `LA-018`
  sigue pendiente. No se llamó a modelos, APIs o precios ni se hizo deploy.

### 2026-08-09 — Windows 11 — F4.3-T6

- Commit/base o diff: `feat/luxy-desktop` @ `59870c6`, más el diff local
  acumulado; cambios ajenos y archivos sensibles preservados.
- Comando específico: Vitest sobre parser de historial, resultados, IPC y
  documentación.
- Resultado específico: **104 pasadas, 0 fallos**, 4 archivos; 4 pruebas nuevas.
- Comprobación completa: Prettier, `npm run lint`, `npm run typecheck`,
  `npm test` y `npm run build`.
- Exit code: 0 en todas.
- Passed / failed / skipped: **1.535 passed, 0 failed, 9 skipped**, 82/82
  archivos; duración final de Vitest 91,50 s.
- Fallos completos: ninguno.
- Clasificación: esperado.
- Evidencia manual adicional: `LA-018` ampliada; no hubo creación de trabajos,
  proveedor, precios, API de modelos, migración ni deploy.

### 2026-08-09 — Windows 11 — F4.3-T7

- Commit/base o diff: `feat/luxy-desktop` @ `59870c6`, más el diff acumulado;
  cambios ajenos y sensibles preservados.
- Comando específico: build shared y Vitest sobre catálogo, fixtures,
  resultados, contrato, Gateway, política/historial renderer y agente.
- Resultado específico: **50 pasadas, 0 fallos**, 8 archivos; 6 pruebas nuevas.
- Comprobación completa: Prettier, `npm run lint`, `npm run typecheck`,
  `npm test` y `npm run build`.
- Exit code: 0 en todas.
- Passed / failed / skipped: **1.541 passed, 0 failed, 9 skipped**, 83/83
  archivos; duración final de Vitest 147,94 s.
- Fallos completos: ninguno.
- Clasificación: esperado.
- Evidencia manual adicional: `LA-018` y `LA-019` pendientes. No se ejecutó un
  modelo, consultó precio, desplegó Gateway ni aplicó migración.

### 2026-08-09 — Windows 11 — F4.3-T8

- Commit/base o diff: `feat/luxy-desktop` @ `59870c6`, más el diff acumulado;
  archivos ajenos y sensibles preservados.
- Comando específico: Vitest sobre cancelación Gateway, resultado automático,
  historial/política del renderer y contrato de Studio.
- Resultado específico: **38 pasadas, 0 fallos**, 5 archivos; 2 pruebas nuevas.
- Comprobación completa: Prettier, `npm run lint`, `npm run typecheck`,
  `npm test` y `npm run build`.
- Exit code: 0 en todas.
- Passed / failed / skipped: **1.543 passed, 0 failed, 9 skipped**, 83/83
  archivos; duración final de Vitest 135,59 s.
- Fallos completos: ninguno.
- Clasificación: esperado.
- Evidencia manual adicional: `LA-018`/`LA-019` pendientes; no se ejecutó ni
  canceló un proveedor real, consultó precio o desplegó Gateway.

### 2026-08-09 — Windows 11 — checkpoint Modelos/Laboratorio

- Commit: `feat: incorpora modelos y laboratorio reproducible`.
- Validación usada para cerrar el checkpoint: 1.543 passed, 9 skipped, 0
  failed; lint, typecheck y build con exit 0.
- Comprobación del índice: `git diff --cached --check`, exit 0.
- Exclusiones: el cambio ajeno de `package-lock.json` y archivos sensibles/no
  relacionados no entraron en el commit.
- Push/deploy: no ejecutados.

### 2026-08-09 — Windows 11 — F4.3-T9

- Base: commit local `032f6f4` más cambios de T9 sin commit.
- Comando específico: Vitest de resultados, cierre fallido/cancelado e historial
  del renderer.
- Resultado específico: **30 pasadas, 0 fallos**, 4 archivos; 3 pruebas nuevas.
- Comprobación completa: Prettier, lint, typecheck, suite y build.
- Passed / failed / skipped: **1.546 passed, 0 failed, 9 skipped**, 83/83
  archivos; duración final 61,59 s.
- Exit code: 0 en todas. Fallos completos: ninguno.
- Evidencia manual: pendiente; no se llamó a proveedores, precios ni deploy.

### 2026-08-09 — Windows 11 — F4.3-T10

- Base: `032f6f4` más T9/T10 sin commit.
- Específicas: **19 pasadas, 0 fallos**, 3 archivos; 2 pruebas nuevas.
- Primera matriz: lint, tipos y 1.548 pruebas verdes; build falló por importación
  renderer apuntando al paquete shared.
- Corrección: importar agregador y constante desde `evaluation-history.ts`.
- Repetición completa final: lint exit 0, typecheck exit 0, **1.548 passed, 9
  skipped, 0 failed**, build exit 0; 83/83 archivos, 44,45 s de Vitest.
- Clasificación final: regresión de cableado detectada y corregida antes del
  cierre; no queda fallo abierto.
- Sin proveedor real, precios, deploy ni migración.

### 2026-08-09 — Windows 11 — F4.4-T1

- Base: `032f6f4` más T9/T10 y contrato de comparación sin commit.
- Específicas shared/Gateway: **32 pasadas, 0 fallos**, 2 archivos; 9 pruebas
  nuevas sobre campos inseparables, primer/segundo miembro, modelos distintos y
  divergencias de grupo, prompt, máquina o proyecto.
- Pruebas focalizadas de la evidencia previa: **32 pasadas, 0 fallos**, 4
  archivos.
- Typecheck inicial: 1 fallo por acceso no estrechado a la rama `error` de un
  `IpcResult` en `Laboratory.tsx`; corregido con ramas discriminadas explícitas.
- Repetición final: Prettier, lint, typecheck y build exit 0; **1.557 passed, 9
  skipped, 0 failed**, 83/83 archivos; Vitest 38,80 s.
- No se llamó a modelos, proveedores, precios, migraciones, deploy ni producción.

### 2026-08-09 — Windows 11 — F4.4-T2

- Base: `032f6f4` más T9/T10 y F4.4-T1/T2 sin commit.
- Específicas shared/Gateway/política/orquestador: **40 pasadas, 0 fallos**, 4
  archivos. Se añadieron 4 casos: política del segundo modelo y orden, corte tras
  rechazo inicial y aceptación parcial sin reintento.
- Matriz final: Prettier, lint, typecheck y build exit 0; **1.561 passed, 9
  skipped, 0 failed**, 84/84 archivos; Vitest 43,16 s.
- La prueba automatizada usa dobles IPC; no llamó a modelos, proveedores, precios,
  migraciones, deploy ni producción.

### 2026-08-09 — Windows 11 — F4.4-T3

- Base: commit local `3771549` más presentación conjunta sin commit.
- Primera ejecución específica: 46 pasadas y 3 fallos nuevos porque los fixtures
  históricos no contenían el snapshot completo requerido; el agregador los
  rechazó correctamente.
- Corrección: completar los fixtures. No se relajó el esquema ni el agregador.
- Específicas finales: **49 pasadas, 0 fallos**, 4 archivos; cubren metadata
  inseparable, par completo, parcial y miembro terminal sin resultado.
- Matriz final: lint, typecheck y build exit 0; **1.565 passed, 9 skipped, 0
  failed**, 84/84 archivos; Vitest 44,62 s.
- Sin modelos reales, proveedores, precios, migración, push ni deploy.

### 2026-08-09 — Windows 11 — F4.5/F4.6, cierre funcional

- Base: `3771549` más F4.4-T3/F4.5/F4.6 sin commit.
- F4.5 auditado: persistencia completa ya cubierta por pruebas Gateway, incluida
  respuesta de 20.000 caracteres; historial ampliado para conservar/exponer
  prompt, respuesta, proveedor, proyecto y máquina junto al resultado.
- F4.6: 6 pruebas nuevas para umbral de dos modelos × tres puntuados, exclusión
  de `not_scored`, desempate de rapidez, empate sin ganador, feedback repetido y
  aislamiento por proyecto/estado/modo.
- Endurecimiento final: evidencia rechazada si snapshot, resultado o prompt no
  coinciden; un UUID con contratos distintos se marca inválido.
- Focalizadas finales: **26 pasadas, 0 fallos**, 3 archivos.
- Matriz final: Prettier, lint, typecheck y build exit 0; **1.572 passed, 9
  skipped, 0 failed**, 85/85 archivos; Vitest 41,86 s.
- Alcance Modelos/Laboratorio: 100% implementado; evidencia manual pendiente.
- Sin modelos reales, precios, migración, push, deploy ni producción.

### 2026-08-09 — Windows 11 — selector ejecutable tras validación visual

- Evidencia: captura real con prueba Frontend seleccionada y bloqueo de
  runner/revisión pendiente.
- Clasificación: UX/selección, no fallo de la barrera de seguridad.
- Corrección: selector derivado de las cuatro definiciones automáticas; ocho
  fichas del catálogo conservadas.
- Específicas: **15 pasadas, 0 fallos**, 3 archivos; typecheck y lint exit 0.
- Matriz final: **1.572 passed, 9 skipped, 0 failed**, 85/85 archivos; build exit
  0; Vitest 50,16 s.
- No se ejecutó ningún modelo ni se consultaron precios.

### 2026-08-09 — Windows 11 — despliegue Gateway para validar comparación

- Primer deploy: rechazado por OAuth de una cuenta Cloudflare distinta; no cambió
  el Worker.
- Tras renovar sesión con la cuenta propietaria: `wrangler deploy` correcto para
  `luxy-gateway`, versión `b3fb5c99-5cf1-42a1-b011-f6d44b9f0730`.
- Smoke check: `/health` respondió **HTTP 200** y `status: ok`.
- No se ejecutaron modelos, no se consumieron tokens y no se consultaron precios.
- Pendiente: reiniciar Desktop/agente y repetir la comparación A/B.

## Plantilla

```markdown
### AAAA-MM-DD HH:MM — <entorno> — <ID>

- Commit/base o diff:
- Comando exacto:
- Exit code:
- Passed / failed / skipped:
- Duración:
- Fallos completos:
- Clasificación: regresión | ambiental | bloqueo | esperado.
- Evidencia manual adicional:
```
### 2026-08-20 — Windows 11 — UX-001

- Commit/base o diff: rama aislada `luxy/ux-001-detalle-trabajo`, sin commit.
- Comandos exactos: `npm.cmd run lint`; `npm.cmd test -- apps/agent/src/providers/providers.test.ts apps/desktop/src/shared/ipc.test.ts apps/desktop/src/main/worktree-directory.test.ts apps/desktop/src/renderer/studio-detail.test.ts`.
- Exit code: 0 en ambos.
- Passed / failed / skipped: lint sin errores; Vitest **105 passed, 0 failed**,
  4 archivos, 9,59 s.
- Duración: lint 38,7 s; Vitest 9,59 s.
- Fallos completos: la matriz que añadía `final-outcome.test.ts` hizo **118
  passed, 1 failed** porque el worktree no tenía `node_modules`; al enlazar los
  del checkout original, `@luxy/shared` resolvió su `dist` anterior y eliminó
  `callMetrics` al validar el cuerpo. No es evidencia contra el contrato fuente.
  `npm.cmd run typecheck` también falló por ese `dist` anterior, por faltar
  `@cloudflare/workers-types` y por un error preexistente en `Config.tsx`:
  falta `other` en un `Record<ProviderId, string>`.
- Clasificación: entorno de worktree y fallo preexistente; pendiente de matriz
  completa tras integrar y reconstruir las dependencias del worktree real.
- Evidencia manual adicional: ninguna; no se ejecutaron modelos, proveedores,
  precios, migración, deploy, commit ni push.

### 2026-08-20 — Windows 11 — UX-001, matriz completa

- Commit/base o diff: rama aislada `luxy/ux-001-detalle-trabajo`, sin commit.
- Comando exacto: `npm.cmd run typecheck`; `npm.cmd test`; `npm.cmd run build`.
- Exit code: 0 en los tres.
- Passed / failed / skipped: typecheck correcto; Vitest **1.574 passed, 14
  skipped, 0 failed**, 87 archivos, 59,37 s; build correcto de los cinco
  workspaces.
- Duración: typecheck 17,3 s; Vitest 59,37 s; build 16,4 s.
- Fallos completos: ninguno. El incidente de dependencias de la entrada anterior
  quedó resuelto con `npm ci --ignore-scripts` dentro del worktree.
- Clasificación: validación completa correcta.
- Evidencia manual adicional: ninguna; no se ejecutaron modelos, proveedores,
  precios, migración, deploy ni push.

### 2026-08-10 10:08 — Windows 11 — F4.8-T2-DEPLOY

- Base: rama `luxy/auto-init-git`, cambios de F4.8-T1/T2 sin commit.
- Build Gateway: exit 0.
- Suite Gateway/shared: **641 pasadas, 0 fallos**, 37 archivos; Vitest 8,45 s.
- Primer dry-run sin configuración local: exit 1, clasificado ambiental; el
  worktree no contiene el `wrangler.toml` ignorado por Git.
- Dry-run final con configuración equivalente por argumentos: exit 0; bundle
  467,92 KiB, gzip 105,63 KiB.
- Deploy autorizado: exit 0; Worker `luxy-gateway`, versión
  `33da28e0-4a72-4c0b-8661-50d1cc838dec`, cron `*/1 * * * *`.
- Smoke check: `/health` respondió **HTTP 200**, `status: ok` y
  `configured: true`.
- No se ejecutaron modelos, migraciones, commit ni push.

### 2026-08-10 10:25 — Windows 11 — F4.8-T2-TIMEOUT-RESTART

- Build completo del monorepo: exit 0; shared, agent, desktop y gateway
  compilados.
- Deploy autorizado: exit 0; Worker `luxy-gateway`, versión
  `a5cb5ba8-34d9-4cca-85ba-e02f95e3942f`, cron `*/1 * * * *`.
- Smoke check: `/health` respondió **HTTP 200**, `status: ok` y
  `configured: true`.
- Arranque: proceso principal de Electron apunta a
  `apps/desktop` del worktree `lux-auto-init-git`; ventana `Luxy` responde.
- No se ejecutaron modelos ni se pulsó **Reintentar**.

### 2026-08-11 — Windows 11 — OPS-BAT-LAUNCHERS

- `rebuild-luxy.bat no-pause`: exit 0.
- Build completo de shared, agent, desktop y gateway: correcto.
- `git diff --check`: sin errores.
- No se ejecutaron modelos ni se cambió el Gateway.

### 2026-08-11 — Windows 11 — UI-LAB-LAYOUT

- Prettier sobre `Laboratory.tsx` y `styles.css`: aplicado.
- Lint: exit 0.
- Typecheck: exit 0.
- Desktop: **328 pasadas, 0 fallos**, 22 archivos; Vitest 4,89 s.
- Build completo: exit 0.
- `git diff --check`: sin errores.
- Desktop reconstruido y reiniciado; sin modelos reales, deploy ni migraciones.

### 2026-08-11 — Windows 11 — UI-LAB-LAYOUT-FOLLOWUP

- Prettier check: correcto.
- Lint: exit 0.
- Build de Desktop: exit 0.
- `git diff --check`: sin errores.
- Desktop reiniciado; cambio exclusivamente CSS.

### 2026-08-11 — Windows 11 — F4.3-T11

- Pruebas focalizadas iniciales: 5 fallos por expectativas antiguas de los dos
  Qwen retirados; se actualizaron al catálogo observado, sin ocultarlos.
- `npm.cmd run check`: exit 0.
- Lint: exit 0; typecheck: exit 0.
- Suite: **1.581 pasadas, 9 omitidas, 0 fallos**, 85 archivos; Vitest 45,18 s.
- Build completo: exit 0; renderer generado como `index-HRYQd_Kq.js`.
- No se ejecutaron APIs ni modelos reales.

### 2026-08-11 — Windows 11 — OPS-GATEWAY-BAT

- Primer `deploy-gateway.bat check`: exit 1; Wrangler ignoró la extensión
  `.example` y no encontró el entry point. No hubo despliegue.
- Segundo `deploy-gateway.bat check`: exit 0; Shared y Gateway compilaron;
  dry-run 468,11 KiB / gzip 105,68 KiB; configuración temporal eliminada.
- No hubo deploy, migraciones ni cambios de secretos.

### 2026-08-11 — Windows 11 — UI-LAB-CONFIRM

- Focalizadas de Laboratorio: 20 pasadas, 0 fallos.
- `npm.cmd run check`: exit 0.
- Suite: **1.581 pasadas, 9 omitidas, 0 fallos**, 85 archivos; Vitest 54,50 s.
- Lint, typecheck y build completo: correctos.
- Bundle Desktop: `index-x1qEdl4I.js`, CSS `index-CzFkHRlN.css`.
- Falta validación manual del foco de Electron tras una evaluación real.

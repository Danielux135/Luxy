# Luxy Desktop

Aplicación de escritorio para Windows y sede principal de Luxy Studio. Desde la
vista Trabajos se eligen máquina, proyecto, proveedor y modelo, se crea la tarea
y se consultan historial, eventos, resultado, pruebas y resumen del diff.
Telegram permanece como canal secundario.

## Moverse por el escritorio

### La mariposa de Luxy

Al abrir Studio, la mariposa saluda junto a **Mesa de trabajo**. Pulsa **Nueva conversación** para verla volar hasta el lado izquierdo del cuadro de escritura. También tiene sitio junto al mensaje privado y en la cabecera de las demás secciones. En reposo puedes saludarla con un clic o, al enfocarla con Tab, con Intro o Espacio. Prueba seis pulsaciones dejando que se pose entre ellas. Saluda con un ala, hace una reverencia, da un saltito vertical, se inclina con curiosidad, estira primero un ala y luego la otra y termina con una vuelta corta hacia un lado.

Desde **Explorar Luxy**, abre **Proyectos** y pasa a **Ajustes**. Verás cómo la mariposa gira al aterrizar en Proyectos e inclina el cuerpo en Ajustes. Cambia de **Apariencia** a **Seguridad**. Al compartir posadero, la mariposa despega con un batido, describe una vuelta inclinada y regresa por el otro lado. Si eliges otra pestaña durante esa vuelta, termina de posarse junto a la última que abriste. En **Laboratorio** bate las alas a destiempo y en **Trabajos** hace un doble aleteo. [Ver la vuelta a velocidad real](demos/luxy-vuelta.mp4).

En **Inicio → Nueva conversación**, la mariposa despega a la derecha del título de la mesa y entra por el espacio libre del chat. Inclina las alas al entrar en curva, alterna batidos cortos con un planeo más largo y abre las alas para frenar junto al editor. Puedes escribir durante el vuelo. Si vuelves o eliges otra sección, continúa desde la posición y el batido que ves. [Ver el vuelo a velocidad real](demos/luxy-vuelo.mp4).

Mientras se ejecuta una tarea, la mariposa se eleva y aletea. El **?** acompaña una decisión pendiente. Un trabajo terminado provoca un salto con un destello, un fallo recoge las alas con un **!** breve y una cancelación la devuelve suavemente a su sitio. Los detalles y los botones están en el aviso de la tarea. La preferencia de movimiento reducido de Windows y la de **Ajustes → Apariencia** colocan la mariposa directamente y conservan los signos estáticos.

Desde la raíz del repositorio, este comando prueba el recorrido en una ventana aislada de Electron con datos ficticios.

```powershell
.\node_modules\.bin\electron.cmd apps/desktop/diagnostics/butterfly/verify.mjs
.\node_modules\.bin\electron.cmd apps/desktop/diagnostics/butterfly/verify.mjs --routes
```

Con `--flight`, el diagnóstico repite **Inicio → Nueva conversación** en cuatro tamaños de ventana. Comprueba los márgenes, la barra superior y los textos de la cabecera y del chat vacío durante el vuelo. Con `--landing` graba ese vuelo. Con `--demo` también graba dos turnos de ejemplo. Ambas grabaciones usan el FFmpeg disponible en el equipo. [Ver la muestra de éxito y fallo](demos/luxy-mariposa.mp4).

La opción `--private` recorre las pestañas de una bóveda ficticia. Con `--tour` se graba un paseo de Proyectos a Ajustes, Seguridad y Registros. [Ver el paseo por Studio](demos/luxy-recorrido.mp4).

### La obra en directo

En **Trabajos → Probar la obra en directo**, el ejemplo de imprenta se abre justo donde falla la prueba de medidas. El triángulo rojo identifica el archivo. Púlsalo para ver qué devolvía la función en ese instante. **Cambio siguiente** muestra la corrección que añade la unidad «mm». La barra de tiempo permite volver a la primera edición. Puedes girar el plano arrastrando o con las flechas y elegir un archivo por nombre con el selector del inspector.

Al elegir un trabajo público, la maqueta usa sus propios datos. Cada barrio representa una carpeta y cada bloque, un archivo. Una lectura confirmada enciende el bloque. El volumen refleja la magnitud de la edición cuando se conoce. Un barrido indica una comprobación. Un fallo que identifica un archivo deja su marca en ese bloque. El inspector compara con el contenido que había al empezar ese trabajo, incluso si la carpeta se había reutilizado. **Seguir en vivo** vuelve al último evento después de consultar uno anterior.

Las herramientas de Luxy identifican sus lecturas. Un CLI externo puede modificar archivos entre dos muestras sin identificar qué leyó. Los archivos binarios, sensibles o que superan los límites pueden carecer de parche. La maqueta indica si el registro es parcial. Los trabajos antiguos y los consultados desde otro ordenador muestran los eventos y las estadísticas que conservó el gateway. Sus nombres de archivos aparecen al llegar al cierre.

Desde el último instante, **Aplicar cambios** solicita confirmar el commit del trabajo completo en su rama aislada. **Descartar trabajo** abre la confirmación de su traslado a **Privado → Papelera**, recuperable durante siete días. El diario normalmente vive en este equipo, en el directorio administrativo de Git asociado a cada worktree. Cada carpeta conserva hasta 24 diarios. Al descartar la carpeta, su copia cifrada incluye esos diarios. Si se restaura, quedan identificados por trabajo en **Artefactos → Grabaciones de obra**.

### Usar la isla desde otra ventana de Windows

Por defecto, **Solo al abrirla** mantiene la isla oculta hasta que uses su atajo o pulses **Abrir la barra**. Consulta el atajo en la barra superior de Studio, **Ajustes → Isla de Luxy**. También puedes llegar con el engranaje de la isla, buscando «isla» en **Explorar**, o con **Configurar la isla de Luxy** en el menú del icono de la bandeja de Windows.

Arrastra el asa de seis puntos para colocar la isla donde te resulte cómoda, incluso en otra pantalla. Luxy recuerda el monitor y la posición después de reiniciar. En **Posición** puedes elegir una de las cuatro esquinas con el teclado. **Restablecer posición** la devuelve arriba, al centro. Con **Siempre visible** permanece la píldora de actividad. Con **Solo al abrirla**, Esc vuelve a ocultarla.

Selecciona una frase en el programa que tengas delante y pulsa el atajo. Si incluye **Shift**, usa la tecla con la flecha hacia arriba (⇧). En la isla, elige **Texto seleccionado** para ver las palabras que expone ese programa, o **Capturar ventana** para ver una imagen de su ventana. Puedes ampliar la imagen antes de decidir qué compartir. Algunos editores no exponen su selección a Windows. En ese caso puedes usar la captura.

Escoge el proyecto y el proveedor. Para **Preguntar**, puedes adjuntar la imagen o el texto reconocido y leer la respuesta en la propia isla. **Crear trabajo** usa el texto revisado y devuelve un acceso al trabajo en Studio. El envío sólo sale al pulsar la acción final. Al cerrar la barra se pierde la consulta que había en ella.

En **Siempre visible**, la píldora muestra actividad de Trabajos, Conversaciones públicas y Remote. Pasa el puntero sobre ella para desplegar el panel. Si Windows tiene ocupado **Ctrl + Alt + Espacio**, Luxy intenta **Ctrl + Shift + Espacio**. Mientras la bóveda está abierta, Luxy destruye la ventana de la isla, descarta su contenido y libera el atajo. La captura está limitada a la ventana externa vinculada al abrir la barra.

Desde **Inicio → Probar «Antes de enviar»** puedes probar el inspector con un encargo de imprenta. La expresión «azul cobalto» aparece en dos turnos de ejemplo. Elige uno y pulsa **Retirar del envío**. El otro sigue aportando el color. Retira los dos y abre **Texto completo** para leer la pregunta que queda. **Volver a incluir** recupera el turno. Puedes cerrar y repetir el ejemplo sin cuenta y sin gastar una generación.

En **Conversaciones**, escribe tu mensaje y pulsa **Antes de enviar** junto al editor. Cada hoja del sobre corresponde a una fuente del contexto. Pulsa una hoja o su fila para leerla. Puedes retirar turnos y memorias para ese envío. Puedes ir a otro hilo y volver a tu borrador. Si el historial cambia entre la revisión y el envío, Luxy te muestra la nueva composición antes de continuar.

Después, pulsa una frase de la respuesta o selecciona palabras y abre **¿Cómo sabe esto?**. Con teclado, abre ese botón, despliega **Elegir otra frase de esta respuesta**, coloca el cursor y pulsa **Contrastar frase del cursor**. En un documento unido, el selector enseña sólo la respuesta del trabajo consultado. Las hojas distinguen una frase completa (sin distinguir tildes, mayúsculas ni espacios repetidos), una expresión parcial y la ausencia de coincidencias. Ninguna demuestra qué fuente usó el modelo ni que una respuesta sea falsa.

Cada hoja muestra su texto y tamaño frente al límite de Luxy en caracteres, no frente a la ventana en tokens del modelo. Un recibo nuevo distingue el texto cortado al final, un fragmento final conservado, una memoria resumida y una fuente que no se envió. Los recortes insertados desde la mesa tienen su propia hoja mientras se conserve su procedencia; escribir una cabecera a mano no crea un recorte. Las instrucciones adicionales del agente aparecen si la versión que ejecutó el trabajo quedó confirmada. No se deducen las instrucciones internas del proveedor. Este equipo conserva el índice de los últimos 80 envíos públicos: sin índice se puede buscar en la petición guardada, pero no atribuirla a una memoria concreta.

En **Privado**, la vista previa permite leer el borrador y retirar los últimos mensajes. La bóveda incorpora las instrucciones, los recuerdos y los datos del personaje al preparar el envío. **¿Cómo sabe esto?** distingue cada mensaje reciente, memoria ajena y descripción de adjunto incluidos; una descripción no significa que el modelo haya visto la imagen. El recibo indica cuántos mensajes anteriores quedaron fuera de la ventana literal. Una memoria puede mencionar algo que también figuraba en esos mensajes. El desglose sólo está disponible para la última respuesta con recibo mientras sigan abiertos el hilo y la bóveda. Vive en memoria, no se sincroniza y se descarta cuando supera su límite de retención.

**Buscar y citar** abre el corte del hilo que estás leyendo en Conversaciones o en Privado. Escribe una frase para localizarla en tus mensajes y en las respuestas. Arrastra la aguja o usa las flechas para recorrer las coincidencias. Cada columna sitúa un turno en el tiempo; la mitad superior representa tus mensajes y la inferior, las respuestas. El texto se lee debajo del gráfico. **Ir al mensaje** abre la fuente. **Citar en borrador** añade el pasaje con su turno y autor. Puedes seleccionar sólo una frase o usar **Acortar cita** con el teclado. **Deshacer cita** conserva lo que añadiste después si la cita sigue intacta. En los hilos archivados puedes consultar las fuentes. En Privado la búsqueda dura lo que la sesión abierta.

**Explorar** (Ctrl+K) reúne los accesos directos y agrupa los destinos por uso. Puedes limitar una búsqueda a conversaciones o proyectos y trabajos. La vista previa enseña la procedencia y el fragmento encontrado. Una coincidencia en la respuesta abre su pregunta, incluso en un hilo archivado. La búsqueda usa los proyectos configurados y los últimos 100 registros de Studio. Las flechas eligen el resultado. Alt+Izquierda y Alt+Derecha recorren los destinos visitados.

En **Inicio**, las tres bandejas representan los hilos, los cambios por revisar y las tareas en curso. Arrastra para girar la mesa. Pulsa una bandeja o usa «Desplegar bandeja» para ver sus fichas. Puedes seleccionar un título para leer el fragmento o pulsar su flecha para abrirlo. «Vista cenital» cambia el ángulo y «Recentrar vista» recupera el encuadre. Debajo se mantiene la actividad por fecha y la carta de proyectos.

En **Conversaciones**, pulsa el título para abrir el fichero. Arrastra la ficha o usa las flechas para leer el título, la fecha y un fragmento. «Abrir conversación» abre la ficha elegida. «Lista» muestra los resultados en filas. Ambos modos comparten la búsqueda y los filtros de Activas y Archivadas. El editor permanece al pie de la ventana mientras lees y conserva el borrador por hilo durante la sesión. Puedes editar ese mismo borrador dentro de «Buscar y citar». En **Privado**, la búsqueda de mensajes se limita al hilo abierto. «Cambiar de hilo» conserva el texto en memoria mientras la bóveda sigue abierta. Bloquearla retira los borradores privados.

Pulsa el **nombre de la sección** junto al logotipo para ver **Tu recorrido**. Puedes recorrer las visitas con las flechas o el control deslizante. «Ir a esta visita» regresa al destino elegido y permite volver a avanzar desde la cabecera. El mapa guarda los destinos de esta sesión. Para los turnos públicos consulta los títulos disponibles de Studio al abrirse.

En **Proyectos**, la vista de permisos permite comparar las carpetas y abrir sus trabajos o conversaciones. En **Conexiones**, selecciona una fuente para consultar o editar sus ajustes. En **Modelos**, pulsa «Comparar con otro modelo», elige el segundo del mismo origen y activa «Solo diferencias». En **Registros**, abre un evento para leer las líneas anteriores y siguientes aunque el filtro solo muestre errores.

Sobre la tabla, **Probar estos dos modelos** abre los ensayos del Laboratorio con la pareja ya elegida. Escoge una prueba y revisa el proyecto y el prompt. La ejecución requiere marcar el aviso de consumo y confirmar **Ejecutar**. **Resultados guardados** permite consultar las mediciones, comprobaciones y respuestas de la pareja sin consumir tokens. Si una comparación antigua tiene un origen incierto, puedes encontrarla en el Laboratorio general.

Si se interrumpe la comunicación al enviar, revisa **Resultados guardados → Actualizar** antes de repetir el ensayo. La ficha muestra los trabajos que llegaron a guardarse, incluido el primero cuando falta el segundo.

En **Modelos → Abrir atlas de modelos 3D**, elige el origen y usa los filtros y las páginas del directorio. Arrastra la nube o usa el teclado: izquierda/derecha giran y arriba/abajo inclinan. **Centrar** restablece la orientación. Selecciona un punto para leer los tres datos con su procedencia y fecha:

- **X · Velocidad efectiva:** tokens de salida divididos por los segundos de duración total de la última prueba de rapidez validada y fechada en la muestra, para el mismo equipo, proveedor y modelo exacto. Incluye la espera; no mide la generación pura. Si la prueba no informó tokens utilizables, no hay velocidad que dibujar.
- **Y · Contexto declarado** en tokens y **Z · Número de capacidades declaradas** en el catálogo guardado. La ficha conserva las etiquetas originales y cuenta una sola vez los alias conocidos. Una lista vacía no significa cero capacidades; las definiciones de fábrica no sustituyen la declaración del origen.
- Un **punto sólido** tiene las tres coordenadas. Si falta alguna, el punto es **hueco** y gira en una órbita separada sin escala. Su ficha conserva lo que sí se sabe, incluso si el modelo medido ya no está en el catálogo. **Ir a un punto sólido** cambia de página cuando hay uno en los resultados filtrados. Si el proveedor histórico pudiera corresponder a dos orígenes, no se atribuye esa velocidad. Abrir el atlas no consulta precios, no actualiza catálogos ni ejecuta pruebas.

En **Laboratorio → Resultados guardados → Comparaciones → Mediciones**, la cronología alinea ambas ejecuciones por el tiempo transcurrido desde su propio inicio. Puedes reproducirlas, pausar, arrastrar el cursor o saltar al siguiente hito. «Primer texto» y «Final» usan las mediciones guardadas. Un resultado antiguo que sólo incluya la duración conserva «Sin dato» en el primer texto. Con movimiento reducido el cursor avanza por hitos.

**Recortar** añade el texto seleccionado de una respuesta de Studio a la mesa de esta sesión. Si pulsas sin seleccionar, toma hasta 1100 caracteres de la respuesta. Puedes reunir cuatro fragmentos, cambiar su orden y volver a la pregunta de origen. Si dos respuestas comparten una expresión, puedes resaltarla en ambas. **Crear borrador con recortes** reúne las citas con su título y modelo en un mensaje editable. Tú eliges cuándo enviarlo. La mesa comprueba que las fuentes siguen disponibles antes de mostrarlas y reutilizarlas.

En **Ajustes → Apariencia** puedes cambiar el fondo, el tema, el acento, la letra, el tamaño de lectura y el movimiento. La muestra de texto cambia al mover el control. «Probar movimiento» enseña cómo se aplica el ajuste. Luxy indica si la reducción procede de Windows o de la aplicación.

La vista **Conversaciones** permite una respuesta individual o una comparación
de dos proveedores/modelos. Muestra el último fragmento recibido, tiempo hasta
el primer texto, duración total y resultado final. Cada respuesta queda guardada
como trabajo de Studio; los identificadores de conversación y turno viven en su
metadata, por lo que no hace falta una tabla separada.

Cada respuesta guarda además una memoria estructurada que la API no necesita
conservar por sí misma. Studio muestra su resumen, hechos, decisiones, plan,
preguntas y lecciones; al enviar el siguiente mensaje recupera esa memoria y,
solo si se eligen en la lista «Recordar otras conversaciones», la de otras
conversaciones del mismo proyecto. Los botones
**Útil** y **No me sirvió** hacen que la recomendación de proveedor/modelo se
adapte a resultados reales. La recomendación siempre se muestra con su motivo y
solo se aplica al pulsar **Usar recomendación**.

La CLI (`npm start`) sigue existiendo como herramienta avanzada y de recuperación.

## Instalación

Dos artefactos, generados con `npm run desktop:package`:

| Archivo                   | Cuándo usarlo       |
| ------------------------- | ------------------- |
| `Luxy Setup 0.1.0.exe`    | instalación normal  |
| `Luxy-portable-0.1.0.exe` | probar sin instalar |

**Usa el instalador si quieres notificaciones.** Windows solo entrega notificaciones
toast a aplicaciones que tienen un acceso directo en el Menú Inicio con su
AppUserModelID. El portable no lo crea, así que los avisos de «trabajo terminado»
no aparecerán.

El instalador es por usuario: no pide permisos de administrador. Al desinstalar
**no** se borra `%APPDATA%\Luxy`, donde viven tu configuración y tus secretos
cifrados.

## Arquitectura

Tres procesos:

```
┌─────────────────────────────────────────────┐
│ proceso principal (Electron)                │
│  ventana · bandeja · IPC · secrets.enc      │
└───────────┬─────────────────────┬───────────┘
            │ contextBridge       │ utilityProcess
            ▼                     ▼
   ┌─────────────────┐   ┌──────────────────────┐
   │ renderer (React)│   │ agente (Node)        │
   │ sandbox: true   │   │ LuxyAgent + worktrees│
   └─────────────────┘   └──────────────────────┘
```

**El agente corre en su propio proceso**, no dentro del principal. Cuatro razones:

1. `resolve-executable` necesita un `node.exe` real para lanzar los shims `.cmd`
   de Claude Code y Codex. Dentro de Electron, `process.execPath` es `Luxy.exe`.
2. El agente hace `appendFileSync` y `spawnSync` en su ruta caliente; en el
   proceso principal congelarían la interfaz.
3. Una excepción del agente no puede llevarse por delante la ventana ni la bandeja.
4. Reiniciar el agente es matar y volver a lanzar, mucho más simple que resetear
   estado interno.

No es un proceso de PowerShell: es `utilityProcess.fork()`, Node lanzado y
controlado directamente desde el proceso principal, sin consola.

## Ciclo de vida

- **Cerrar la ventana la oculta.** Luxy sigue en la bandeja.
- **Solo «Salir completamente»** termina el agente y Electron.
- **Una sola instancia.** Abrir Luxy dos veces trae al frente la que ya está: dos
  agentes de la misma máquina se pisarían los worktrees.
- Con `--hidden` arranca solo en la bandeja (es lo que usa el inicio con Windows).

Menú de la bandeja: abrir, estado, trabajo activo, iniciar/detener/reiniciar
agente, abrir carpeta de registros y salir.

## Seguridad de la ventana

| Ajuste                 | Valor                                                 |
| ---------------------- | ----------------------------------------------------- |
| `contextIsolation`     | `true`                                                |
| `nodeIntegration`      | `false`                                               |
| `sandbox`              | `true`                                                |
| CSP `script-src`       | `'self'`, sin `unsafe-inline` en producción           |
| `will-navigate`        | bloqueado fuera de la propia interfaz                 |
| `setWindowOpenHandler` | `deny`; los enlaces abren en el navegador del sistema |
| permisos del navegador | denegados en bloque                                   |

**El preload no expone `ipcRenderer` crudo.** Solo verbos concretos: `getStatus`,
`startAgent`, `pickFolder`… Nunca algo como `exec(comando)`.

**El preload no puede cargar módulos.** Con `sandbox: true` se ejecuta como
JavaScript plano. Por eso las constantes de canal viven en `src/shared/channels.ts`,
sin dependencias, separadas de los esquemas zod de `ipc.ts`. Si alguien vuelve a
juntarlos, el preload falla entero, `window.luxy` queda indefinido y la ventana
sale en blanco.

## Qué ve React

**Nunca un secreto.** El renderer recibe `secrets.configured`, que es un mapa de
nombre → booleano. Los campos de clave muestran puntos; para cambiar una clave se
introduce una nueva.

El `machineToken` se elimina de la configuración antes de enviarla, y `ConfigStore.save()`
lo borra otra vez aunque quien llame se olvide.

## Eventos en tiempo real

No hay polling agresivo. El estado inicial se pide una vez y a partir de ahí manda
el flujo de eventos IPC (`agent.started`, `job.claimed`, `job.tool.requested`,
`approval.pending`…).

`onAgentEvent` **devuelve la función de baja**. Sin ella se acumularían listeners
al navegar entre vistas.

El historial remoto de Studio se actualiza cada tres segundos y procede del
gateway, no de memoria temporal del renderer.

## Decidir los cambios

Cuando un trabajo termina con un diff real, su detalle ofrece dos acciones:

- **Aplicar cambios**: tras confirmación, el agente crea un commit en la rama
  aislada del trabajo. No mezcla la rama principal ni hace `push`.
- **Descartar trabajo**: tras confirmación, el agente elimina el worktree y su
  rama. Es destructivo y no se puede deshacer.

La decisión viaja por el gateway y queda persistida en `approvals`; por eso
funciona aunque Studio controle otra máquina. El agente informa del resultado y
la interfaz deja reintentar una acción denegada sin ejecutar dos veces una que ya
terminó.

## Seguridad de Studio

- El renderer no recibe el `machineToken`; los verbos de Studio pasan por IPC y
  el proceso principal construye el cliente autenticado.
- Toda entrada se valida con Zod en IPC y otra vez en el gateway.
- Aplicar y descartar exigen `confirmed: true`; el agente vuelve a comprobar las
  políticas y confina la ruta antes de tocar git.
- El gateway comprueba que la máquina tenga el proyecto y el proveedor pedidos;
  nunca sustituye silenciosamente un modelo o proveedor.
- El utility process del agente recibe un entorno mínimo, no `process.env` completo.

### Conversaciones de solo lectura

- No crean worktree, no ejecutan herramientas ni lanzan comprobaciones.
- Codex solo se ejecuta si la CLI ofrece sandbox `read-only`.
- Claude Code solo se ejecuta si puede bloquear Bash, Edit, Write, NotebookEdit
  y las herramientas de red; además usa el modo de permisos `plan` cuando está
  disponible.
- Los proveedores HTTP reciben una llamada normal sin contexto agentic, así que
  no disponen de herramientas locales. Su `system` es el de Conversaciones
  (`interactionMode: studio-chat`), no el de Privado: nombra el modelo que
  responde, dice que no ve los archivos del proyecto y que la memoria de otras
  conversaciones no es de esta. Privado conserva el suyo (`D-055`).
- Comparar crea dos trabajos con el mismo turno. La concurrencia efectiva queda
  limitada por `maxConcurrentJobs` de la máquina.
- El bloque `LUXY_MEMORY` se valida y se elimina antes de mostrar la respuesta.
  Si falta, no es válido o trae código, el turno no aporta memoria y se conserva
  la última válida; una respuesta que no termina `completed` tampoco la
  escribe. La memoria de un turno es sólo de su conversación y no apunta qué
  modelo respondió.
- Una respuesta A/B marcada como útil se convierte en la fuente canónica del
  siguiente turno. Sin valoración se usa la columna A de forma determinista.
- La memoria de otras conversaciones no entra sola: se elige en la lista
  «Recordar otras conversaciones», debajo del mensaje, entre las del mismo
  proyecto que tienen memoria y no están archivadas (como mucho
  `MAX_CONVERSATION_RECALL`, 6). Studio sugiere las que comparten palabras con
  el mensaje —dos, o una si el mensaje pide recordar; nunca el nombre del
  proyecto, de un proveedor o de un modelo—, y una sugerencia solo cuenta si se
  pulsa «Recordarla». Cada elegida entra como datos, nunca como
  instrucciones, bajo «MEMORIA DE OTRA CONVERSACION DEL PROYECTO, NO DE ESTA»:
  con su título vigente, proveedor, modelo y fecha, y la orden de no copiarla.
- En el prompt van, por este orden de prioridad: la memoria de esta
  conversación, su último intercambio (recortado si no cabe, dejando sitio para
  las elegidas), las elegidas y los intercambios anteriores con lo que quede.
  Las elegidas entran enteras si caben todas; si no, todas resumidas (resumen,
  hechos y decisiones), y la que no llega a su mínimo se queda fuera. La lista
  dice de cada una cómo entra antes de enviar.
- La elección viaja con cada turno (`conversationRecall`) y la del último turno
  es la de la conversación. Lo elegido que no está entre los 100 trabajos
  cargados no entra, pero se conserva. Un gateway anterior descarta el campo
  sin error: la elección vale mientras la página siga abierta y la lista lo
  avisa (`LA-075`).
- «Primer texto» y «total» salen siempre del mismo reloj: los dos que mide el
  agente (`firstOutputMs` y `durationMs`) o, en un turno sin el primero, los
  dos del servidor.

## Desarrollo

```powershell
npm run desktop:dev      # compila el agente y abre Electron con recarga
npm run desktop:build    # solo compila
npm run desktop:package  # genera instalador y portable
npm run desktop:test     # tests del escritorio
```

**Si al lanzar Electron a mano aparece `does not provide an export named 'BrowserWindow'`
o `app` llega `undefined`**, comprueba `ELECTRON_RUN_AS_NODE` en tu entorno. VS Code
y otros hosts la exportan, y con ella `electron.exe` se comporta como Node puro:
`require('electron')` devuelve la ruta del binario en vez de la API. No es un
problema del bundle.

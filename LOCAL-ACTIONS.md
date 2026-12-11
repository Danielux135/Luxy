# Luxy — acciones locales de Daniel

**Luxy Remote.** Para comprobar control atendido, usa un par de ensayo, solicita el permiso de entrada y confirma en el diálogo nativo del anfitrión. Comprueba en una ventana de prueba que retirar el control interrumpe la entrada.

**Luxy Remote.** Para comprobar la interfaz, abre una sesión atendida con un perfil de ensayo. Verifica la salida de pantalla completa mediante Escape y comprueba el destino del sonido durante la sesión y al desconectar.

**10/12/2026 · Calidad de vídeo.** En el visor de un equipo emparejado, **Calidad del vídeo** permite guardar el perfil antes de conectar y aplicarlo durante la sesión. Para recuperar la configuración de los dos PCs, elige **Por defecto** y confirma el cambio. [Guía de los ajustes](docs/CONTINUAR-LUXY-REMOTE.md#elegir-la-calidad-del-vídeo).

En el sobremesa, Inicio apunta al ejecutable instalado de la revisión `77e56b2`. Se comprobó que la ventana principal carga y responde en el escritorio interactivo. La comprobación posterior encontró los dos dispositivos emparejados y el archivo de visor `index-DHvj38Qb.js` enlazado desde su HTML.

El acceso de Inicio del portátil apunta a la misma revisión. Se dejó abierta la instancia anterior para respetar la sesión de Daniel. Al elegir **Salir** en la bandeja y abrir **Luxy** desde Inicio, se utilizará el visor nuevo.

**03/12/2026 · F38-MARIPOSA-001.** Para ver la mariposa en el checkout, sal de la edición habitual desde la bandeja y ejecuta `npm.cmd run desktop:dev` en la raíz. Abre Inicio, Escribir y Ajustes. El [diagnóstico de la mariposa](docs/DESKTOP.md#la-mariposa-de-luxy) reproduce dos turnos simulados en una ventana aislada y puede grabarlos sin usar cuentas ni modelos.

**03/12/2026 · PROV-ERRORES-001.** Los avisos nuevos de error llegan con la edición compilada que lleve este cambio: reconstruye Luxy y reinícialo. La conexión AI Horde vuelve a tener el «Máximo de tokens» en 1024 desde las 11:38, y desde entonces responde; con 4096 y con 8192 cada llamada dio 403. Si vuelves a subirlo y reaparece el 403, el aviso nuevo dirá el motivo que dé el Horde.

**30/11/2026 · F38-ATLAS-001.** En la edición compilada abre **Modelos → Abrir atlas de modelos 3D**. Selecciona un punto, compara las fechas y gira o inclina con las flechas. Un círculo hueco también tiene ficha. Si hay puntos sólidos en otra página del filtro, usa **Ir a un punto sólido**. No hace falta actualizar el catálogo ni lanzar una prueba para abrir la vista.

**30/11/2026 · OPS-PUSH-001.** No es necesario activar «Permitir push» en Studio para publicar el repositorio de Luxy desde desarrollo. La sesión que hizo el cambio conserva la restricción anterior. Para publicar los dos commits pendientes sin modificar la configuración de los trabajos, la orden manual desde la raíz de este repositorio es `git push origin main`; `git ls-remote origin refs/heads/main` permite comparar el resultado con `git rev-parse HEAD`.

**30/11/2026 · F38-FRASE-001.** En la edición compilada con este cambio, pulsa una frase de una respuesta o abre **¿Cómo sabe esto?**. Prueba una frase repetida y otra ausente. En Privado usa la última respuesta del hilo y bloquea la bóveda para retirar el inspector. No es necesario enviar otro mensaje para consultar un recibo disponible. Para mostrar las instrucciones confirmadas en futuros trabajos públicos se necesitan el agente y el gateway con el nuevo campo opcional; actualizar o desplegar queda aparte.

**30/11/2026 · F38-ISLA-002.** La actualización con la maqueta ya está instalada en el acceso habitual. En **Trabajos → Probar la obra en directo**, selecciona el bloque rojo y pulsa **Cambio siguiente** para comparar el fallo de la unidad de medida con su corrección. En un trabajo propio puedes decidir sobre el conjunto desde el último instante.

**30/11/2026 · F38-ISLA-003.** Para configurar la isla desde Studio pulsa **Ajustes → Isla de Luxy** en la barra superior. El engranaje de la ventana flotante y el menú de la bandeja abren ese mismo panel. Allí puedes elegir cuándo aparece y colocarla en una esquina. Arrastra el asa de seis puntos para una posición libre. En **Solo al abrirla**, usa el atajo indicado o **Abrir la barra** y pulsa Esc para ocultarla. La bóveda debe estar bloqueada. [Uso de la isla](docs/DESKTOP.md#usar-la-isla-desde-otra-ventana-de-windows).

**29/11/2026 · F38-FUENTES-001.** Abre **Inicio → Probar «Antes de enviar»** y retira las dos fuentes que mencionan «azul cobalto». En **Texto completo** queda el encargo de imprenta. Para repetirlo con un borrador propio, abre **Antes de enviar** en el compositor de Conversaciones o de Privado.

**29/11/2026 · F38-CORTE-001.** En una conversación con mensajes, pulsa «Buscar y citar». Escribe una frase, compara en qué turnos aparece y selecciona un pasaje. El borrador se edita en esa misma ventana. La acción «Ir al mensaje» vuelve al lector y sitúa el foco en la fuente.

**29/11/2026 · F38-RELIEVE-001.** En Inicio arrastra el tablero, pulsa una bandeja y abre una de sus fichas. En Conversaciones pulsa el título para abrir el fichero. En Ajustes → Apariencia, «Probar movimiento» indica si Windows o Luxy han reducido las animaciones. [Moverse por el escritorio](docs/DESKTOP.md#moverse-por-el-escritorio).

**29/11/2026 · F38-PUESTO-001.** Para trasladar un hilo, usa **Conversaciones → Organizar → Mover a la papelera**. Si Luxy necesita renovar la sesión, verifica la misma cuenta directamente en el diálogo. Tras la verificación, confirma el título y el traslado. El aviso «Ver mi papelera» abre la recuperación. La fecha límite aparece junto al elemento. [Uso de la papelera](docs/PAPELERA.md).

**29/11/2026 · F38-FLUJO-001.** En el nuevo escritorio, Ctrl+K abre Explorar desde cualquier sección. Busca «archivadas» para leer un hilo archivado o «papelera» para entrar en la recuperación privada. Pulsa el título de un chat de Studio o «Cambiar de hilo» en Privado para elegir otro. La sección [Moverse por el escritorio](docs/DESKTOP.md#moverse-por-el-escritorio) describe el editor, la mesa, el movimiento y la conservación de borradores.

**29/11/2026 · F38-MESA-001.** Luxy se actualizó y abrió desde el destino del acceso habitual. En Inicio, «Sobre la mesa» y «Atlas de actividad» identifican esta edición. El ZIP portátil actualizado sirve para los otros equipos. Para recuperar una conversación archivada abre Conversaciones → Archivadas. Para recuperar un elemento trasladado a la papelera abre Privado → Biblioteca → Papelera con la cuenta propietaria.

**29/11/2026 · F38-HISTORIAL-001.** Cierra la edición portátil anterior con «Salir completamente» en la bandeja y abre Luxy desde el menú Inicio. El acceso ya apunta a la nueva edición verificada. Para otro PC, extrae el ZIP Luxy-Studio-Windows-x64 y abre Luxy.exe desde la carpeta extraída. Para recuperar un elemento, entra en Privado con la cuenta propietaria y abre Papelera. La primera vez en una instalación con sesión antigua puede hacer falta entrar de nuevo con contraseña o clave de recuperación. Usa la edición actualizada en cada PC. Un equipo desconectado aplica los cambios de la bóveda al volver a sincronizar. Cambia el aspecto en Ajustes → Apariencia. Las conversaciones archivadas se abren en Conversaciones → Archivadas.

> **Renumeración de identificadores, 2026-10-14.** Cinco números estaban
> repetidos, cada uno con dos entradas distintas. En cada pareja conservó el
> número la entrada más antigua, la que lo llevaba primero en el historial de
> git; la otra pasó a un número nuevo y no se movió de sitio:
>
> | Antes | Ahora | Título |
> | --- | --- | --- |
> | `LA-022` | `LA-065` | validar inicialización automática de Git |
> | `LA-023` | `LA-066` | validar la rama de consolidación al finalizar |
> | `LA-030` | `LA-067` | integrar y validar la biblioteca de conversaciones |
> | `LA-031` | `LA-068` | permitir Luxy y registrar `DESKTOP-VM5J5GT` |
> | `LA-032` | `LA-069` | prueba real y acotada de Kimi K3 |
>
> Las entradas antiguas de `CHANGELOG-WORK.md` y `TEST-RESULTS.md` no se
> reescriben y siguen citando el número viejo; con esta tabla se sabe a cuál se
> refieren. Allí, una cita de `LA-030`, `LA-031` o `LA-032` fechada entre el
> 2026-08-28 y el 2026-08-31 es de la renumerada (`LA-067`, `LA-068` o
> `LA-069`): Codex las escribió en su worktree y no entraron en git hasta el
> 2026-09-02. Una del 2026-09-01 en adelante es de la que conservó el número.
> Las dos citas de `LA-022`, del 2026-08-10, son de la que lo conserva, y
> `LA-023` no tiene ninguna. Desde ese día, una prueba de
> `packages/shared/src/docs.test.ts` falla si se repite el número de una
> cabecera `## LA-NNN` aquí o `## D-NNN` en `DECISIONS.md`. Un número nuevo
> sigue al mayor número ya asignado.

## LA-095 — desplegar el gateway y reiniciar las máquinas para que baje el consumo de Cloudflare

Estado: abierta. Cierra `D-121`. **Nada se rompe si no se hace hoy**: mientras el gateway no esté desplegado, el agente nuevo detecta que la respuesta del claim no trae `offlineAfterSeconds` y mantiene su latido de compatibilidad, así que la máquina se sigue viendo conectada. Lo único que no ocurre es el ahorro.

El orden importa: **primero el gateway, después las máquinas.** Al revés también funciona, por el latido de compatibilidad, pero así el ahorro empieza desde el primer claim.

1. **Desplegar el gateway.** Desde la raíz del repositorio, el lanzador habitual; pide escribir `DESPLEGAR` para confirmar. Compila desde `apps/gateway/wrangler.toml.example`, que ya lleva el cron de dos minutos.

   ```
   .\deploy-gateway.bat
   ```

   No hay migraciones nuevas y no se toca `luxy_claim_job` ni `luxy_expire_leases`: la presencia se escribe desde el manejador.

2. **Reconstruir y reiniciar Luxy en cada ordenador**, para que corra el agente nuevo. `npm run desktop:dev` no reconstruye el agente empaquetado.

   ```
   npm run build
   ```

3. **Comprobar que la máquina sigue conectada.** Abre Studio y mira el selector de máquinas, o el icono de la bandeja. Si aparece desconectada más de un minuto, el ahorro no vale: devuelve lo que diga el log del agente.

4. **Comprobar que un trabajo arranca.** Lanza uno desde Studio o Telegram. En reposo puede tardar hasta unos quince segundos en recogerse, frente a los dos de antes; el segundo trabajo seguido arranca casi al instante. Si quince segundos molestan en el uso real, dilo: se ajusta sin tocar el agente, relajando la ventana de presencia en el gateway.

5. **Comprobar el consumo al día siguiente.** En el panel de Cloudflare, Workers & Pages → uso diario de la cuenta. Lo esperable con el ordenador encendido y Studio cerrado son unas 6.500 peticiones diarias, frente a las 70.560 de la base anterior. Con Studio abierto sube: su sondeo de conversaciones va contra Supabase, no contra Cloudflare, pero sus llamadas al gateway sí cuentan.

Un aviso: el `apps/gateway/wrangler.toml` local no está versionado y sigue con el cron de cada minuto; sólo lo usa `wrangler dev`, y el despliegue no lo mira.

El otro agujero que había aquí anotado —una aprobación sin consumir dejaba el trabajo en `waiting_for_approval` y eso disparaba el sondeo rápido de Studio, capaz por sí solo de gastar más que todo el límite— **ya está arreglado** (`OPS-SONDEO-002`). Como vive en el renderer, para que surta efecto hace falta el paso 2 de esta misma lista: reconstruir y reiniciar Luxy. Ese sondeo también va contra el gateway, así que cuenta en el mismo presupuesto de Cloudflare que el del agente.

## LA-090 — comprobar los selectores con el perfil habitual

El 27/11 Daniel confirmó un refresco de 48 modelos de ByNara y mostró una coincidencia de 49 al buscar un nombre escrito a mano. `F38-LISTA-MODELOS-003` corrige el recuento. Para comprobarlo con el mismo borrador, vuelve a abrir la compilación corregida y busca el nombre. Mientras siga ausente del catálogo, la selección dirá «fuera de la lista» y el buscador indicará que ningún modelo coincide. Basta con abrir el selector.

Comprobación manual opcional de `F38-LISTA-MODELOS-002`. Abre la compilación del 27/11/2026 o posterior. Elige el mismo equipo en Conversaciones y Trabajos y compara sus proveedores con Privado en ese equipo. Busca una parte del nombre de un modelo de tu proveedor, prueba la segunda columna de comparación y pulsa **Actualizar modelos**. Comprueba si aparece la última lista del proveedor y si se conserva el borrador. Para este recorrido basta con abrir los selectores, sin enviar mensajes ni ejecutar trabajos.

## LA-094 — comprobar la ventana, los archivos, la captura sin borde y 1080p60 entre las redes de Daniel

**04/12/2026.** Daniel confirmó imagen sin franja amarilla. El patrón dio 10 s a 1920 × 1080, 24,4 imágenes distintas/s, 0 % de segundos a 60 o más, un peor segundo de 2 imágenes y ninguna muestra inválida. La sesión posterior con la preferencia ampliada de H.264 dio 8,0 imágenes distintas/s a 1080p. La repetición con VP8 dio 6,4 imágenes distintas/s y un segundo inmóvil. El ensayo con el límite fijo de 5 Mbps dio 8,3 imágenes distintas/s, cero segundos a 60 y un peor segundo de cero. La repetición usa el ajuste automático por pérdida sostenida. El botón «Minimizar a la bandeja» retira el cuadro de la pantalla. El icono de Luxy indica la sesión activa. En el menú Luxy Remote están «Restaurar aviso de sesión» y «Cortar sesión». Se mantienen pendientes la nueva medición y las comprobaciones de ratón, teclado y archivos.

Estado: abierta. Probar el anfitrión actualizado en casa. El visor instalado en el portátil sigue siendo compatible. Para obtener también el desglose por segundo, actualizar Luxy en el portátil.

1. En el portátil, abrir **Inicio → Escritorio remoto → Controlar otro PC** y usar el emparejamiento existente con el PC de casa.
2. En casa, desde el icono de Luxy junto al reloj, abrir **Luxy Remote → Recibir solicitudes de** y elegir el portátil. En la primera preparación, pulsar **Instalar capturador** y atender el cuadro de administración y el permiso de Windows para la captura sin borde. Si se utilizan dos cuentas de Windows diferentes y aparece un aviso de registro, devolver ese aviso.
3. Desde el portátil, solicitar una sesión atendida y aceptar **Solo ver** en casa. Dejar Google Remote Desktop abierto para observar si se ve la franja. Comprobar que aparece la imagen y que en casa sigue visible **Cortar**.
4. En casa, abrir **Luxy Remote → Mostrar patrón de prueba** y elegir el monitor compartido. En el portátil, desplegar **Probar fluidez a 1080p y 60 fps → Medir patrón de prueba**. Dejar ambas ventanas visibles durante diez segundos. Copiar el resultado completo, incluida la hora UTC y las filas por segundo si se usa el visor actualizado. Si resolución o refresco limitan el patrón, anotar los que muestra **Configuración de Windows → Sistema → Pantalla → Pantalla avanzada**. En casa, Esc cierra el patrón. Pulsar **Cortar** y observar el visor.
5. Para la segunda sesión, en casa marcar **Configurar también permisos de archivos** al elegir **Recibir solicitudes de** y autorizar los sentidos de prueba. En el portátil marcar **Solicitar ratón y teclado** y **Solicitar archivos**. En casa confirmar los permisos para esa sesión. Comprobar clic, arrastre, rueda, texto y atajos en un documento de prueba. F6 devuelve el foco al visor.
6. Usar **Enviar un archivo** y **Pedir un archivo al PC** con archivos de prueba. Aceptar en destino, buscar el archivo en `Descargas\Luxy` y cotejar su integridad. Cancelar otro a medias. Cortar desde casa durante una transferencia y comprobar que cesan imagen, entrada y transferencia. Devolver los resultados y el mensaje si falla algún paso.

## LA-093 — iniciar y cortar una conexión directa automática entre dos redes con r6

**Conexión e imagen confirmadas por Daniel el 27/11.** Codex comprobó que r6 estaba en ejecución en el portátil. El último estado comunicado del router era con la regla retirada. El par ICE elegido y la versión del anfitrión quedan sin verificar. Para completar esta acción, cuando termine de usar la sesión, Daniel puede pulsar **Cortar** en casa y comprobar que cesa la imagen y que el visor vuelve a **Solicitar sesión atendida**. Daniel ya confirmó que la franja que ve desde Chrome Remote Desktop aparece sólo cuando conecta ambos equipos con Luxy.

Procedimiento del ensayo de `F8-REMOTE-001.5.4`, criterio D-119. La prueba utiliza el portátil en su red y el PC de casa en la suya, ambos ya emparejados y encendidos. La regla temporal `Luxy-prueba` ya está retirada. No hace falta entrar en el router, configurar puertos, cambiar el firewall ni reproducir un vídeo.

1. Si la prueba anterior sigue conectada, pulsa **Cortar** en el indicador de Luxy del PC de casa y espera a que el visor vuelva a **Solicitar sesión atendida**. El nuevo intento tendrá que negociar su propia ruta.
2. Con Luxy libre en ambos equipos, extrae el ZIP r6 por separado en cada Windows. Desde la bandeja, usa **Salir completamente** en la copia anterior y abre el **Luxy.exe** de la carpeta r6 desde el Explorador. Conserva sus perfiles y el emparejamiento. En casa haz clic derecho en el icono de Luxy junto al reloj y elige **Luxy Remote → Recibir solicitudes de →** el portátil emparejado. Selecciona el permiso **Solo ver**. Así el anfitrión queda a la espera de la petición del portátil.
3. En el portátil, abre **Inicio → Controlar otro PC** desde r6. En la ficha **casa**, deja desmarcado **Solicitar ratón y teclado** y pulsa **Solicitar sesión atendida**. En el PC de casa selecciona **Solo ver**.
4. Cuando veas el escritorio real, mueve una ventana en casa y comprueba que se mueve en el visor. Abre **Diagnóstico del último intento** en el portátil. Anota los hitos del par ICE y la primera imagen si aparecen. Pulsa **Cortar** en el indicador de casa y comprueba que cesa la imagen y reaparece **Solicitar sesión atendida**.
5. Devuelve si apareció y se actualizó la imagen y si funcionó el corte. Si falla, indica el aviso y el último hito del visor y de **Luxy Remote → Diagnóstico del último arranque…** en el anfitrión. Basta el texto de etapa, sin compartir direcciones, identificadores ni el contenido del escritorio. Android, acceso desatendido y fluidez tienen acciones distintas.

## LA-092 — comprobar la fluidez de r5 entre el PC de casa y el portátil

**Observación física recibida el 27/11 con r6 en el portátil.** Daniel ve el vídeo bastante mejor y aprecia mayor fluidez en Chrome Remote Desktop. La comparación de nitidez quedó abierta. Para medir la fluidez en esa conexión, usar **Diagnóstico del último intento → Última medición del visor** mientras se reproduce un vídeo con movimiento y anotar varias lecturas. R6 incorpora la mejora de r5 y sirve para completar esta prueba.

Procedimiento original de `F8-REMOTE-001.4.2.4` con r5. R4 ya mostró la imagen y el movimiento de una ventana entre las dos redes. Daniel retiró la regla temporal `Luxy-prueba` mientras seguía abierta esa sesión. El objetivo de esta acción es observar el movimiento y, con el visor r5, medir cuántos fotogramas presenta por segundo el portátil. El ensayo utiliza el emparejamiento y los permisos de solo vista existentes.

1. Si sigue abierta la sesión anterior, pulsa **Cortar** en el indicador de Luxy del PC de casa. Comprueba en el portátil que cesa la imagen y vuelve **Solicitar sesión atendida**. Anota por separado el resultado de ese corte de LA-089.
2. Cuando Luxy esté libre en casa, desde el Explorador extrae el ZIP r5 en una carpeta nueva. En la bandeja elige **Salir completamente**, abre el `Luxy.exe` de la carpeta r5 y conserva el perfil y el emparejamiento. En casa hace falta esa copia para probar la nueva cadencia de captura. En el portátil puedes conservar el visor anterior para la observación visual. Para obtener la cifra de fps abre allí la copia r5, con su perfil habitual, y **Inicio → Controlar otro PC**. Si el navegador conserva el visor anterior, vuelve a abrirlo desde r5 antes de solicitar la sesión.
3. Mantén los equipos en sus dos redes actuales y conserva la configuración del router y del cortafuegos. Desde el portátil solicita una sesión atendida al PC de casa con **Solicitar ratón y teclado** desmarcado. En casa acepta **Solo ver**. Si esta sesión nueva no conecta, guarda el último hito del visor y del anfitrión. En esa situación no hay una medida de fluidez. La regla retirada continúa fuera de la prueba.
4. En el monitor compartido de casa, reproduce un vídeo local de movimiento continuo cuya fuente conozcas, preferiblemente de al menos 30 fps, o usa una animación comparable. Deja visible el visor en el portátil. Durante el movimiento abre **Diagnóstico del último intento** y anota varias lecturas consecutivas de **Última medición del visor**. Indica si el movimiento es continuo o va a saltos. Con el visor anterior basta con la observación visual. Una pantalla quieta no sirve para evaluar la fluidez de movimiento.
5. Corta desde el indicador de casa. Devuelve las versiones usadas en ambos extremos, la frecuencia de la fuente si la conoces, las lecturas de fps si las ofrece el visor, lo que viste durante el movimiento y si el visor volvió al estado inicial al cortar. Mantén en los equipos el contenido del escritorio, los identificadores y las direcciones de la sesión.

## LA-091 — autorizar y comprobar la entrada UDP directa al PC de casa

**Ensayo de r4 ya realizado.** Daniel retiró la regla. El recorrido físico vigente es LA-093. Los pasos de configuración que siguen conservan las condiciones de aquel ensayo.

**Autorización de Daniel (27/11).** Para comparar con el intento entre redes distintas que terminó sin imagen, Daniel autoriza el paso 2 durante un único intento atendido **Solo ver**. El destino es la IPv4 LAN actual del PC de casa y el puerto es UDP 49352 en ambos lados. A las 13:22:37, el host anunció la candidata y verificó la respuesta. El visor perdió WebRTC tras 15.023 ms comprobando rutas, sin par seleccionado ni primer fotograma registrados. Daniel indicó que puede que no hubiera aplicado los cambios en el router. Se desconoce si la regla estaba activa en ese primer intento. En una sesión posterior la lista de Vodafone Station mostró `Luxy-prueba` activa, con UDP 49352 externo e interno. El visor mostró el escritorio real del PC de casa y Daniel confirmó que reflejó el movimiento de una ventana. Daniel comunicó después que retiró esa regla mientras la sesión continuaba activa. Falta confirmar el corte desde casa y la vuelta del visor al estado inicial. La continuidad de esa sesión no acredita un nuevo establecimiento desde cero con la regla retirada. El par ICE utilizado sólo puede atribuirse si consta en el diagnóstico de la sesión exitosa. La reserva DHCP y cualquier cambio de cortafuegos requieren autorización aparte. D-119 mantiene el objetivo de que Luxy encuentre automáticamente una ruta directa.

**Lectura previa en el PC de casa.** En la Vodafone Station consulta las reservas DHCP y las redirecciones existentes. Anota en privado si ya existe cada ajuste y su valor original. Repite la comparación de la WAN con la IPv4 pública de salida de LA-080. Si difieren o el puerto UDP externo 49352 ya tiene otro destino, detén esta acción e indica el motivo. La coincidencia de direcciones por sí sola sólo confirma la salida observada.

Abre Windows PowerShell 5.1 como administrador en el PC de casa. Conserva esa consola para los pasos siguientes. En el Explorador, localiza el `Luxy.exe` de la copia de prueba que incorpora el puerto fijo, pulsa **Mayús + clic derecho → Copiar como ruta** y pega la ruta cuando se solicite. En esa consola ejecuta:

```powershell
$nic = 'Ethernet'
$nombre = 'LuxyRemote-LA091-UDP49352'
$exe = (Get-Item -LiteralPath ((Read-Host 'Ruta del Luxy.exe de prueba').Trim('"')) -ErrorAction Stop).FullName
if ([IO.Path]::GetFileName($exe) -ne 'Luxy.exe') { throw 'Comprueba el ejecutable de prueba.' }
Get-NetAdapter -Name $nic | Select-Object Name,InterfaceDescription,Status,MacAddress
Get-NetIPInterface -InterfaceAlias $nic -AddressFamily IPv4 | Select-Object InterfaceAlias,Dhcp
$direcciones = @(Get-NetIPAddress -InterfaceAlias $nic -AddressFamily IPv4 -AddressState Preferred -ErrorAction Stop)
if ($direcciones.Count -ne 1 -or $direcciones[0].PrefixOrigin -ne 'Dhcp') { throw 'Revisar la direccion local y la concesion DHCP.' }
$lan = $direcciones[0].IPAddress
$perfil = [string](Get-NetConnectionProfile -InterfaceAlias $nic -ErrorAction Stop).NetworkCategory
if ($perfil -notin @('Private','Public')) { throw 'Revisar el perfil efectivo de Ethernet.' }
[pscustomobject]@{ DireccionLocal = $lan; Perfil = $perfil; Ejecutable = $exe }
Get-NetFirewallRule -Name $nombre -PolicyStore ActiveStore -ErrorAction SilentlyContinue
```

Comprueba que la tarjeta Intel de casa figura activa y que su dirección MAC e IPv4 identifican el mismo PC en el router. En la copia r4 del PC de casa, abre el icono de bandeja con clic derecho y marca **Luxy Remote → Usar puerto UDP fijo de este PC (49352)**. Esta preferencia se aplica a partir del siguiente intento aceptado. Mantén abiertas tus herramientas de asistencia. Durante el único intento atendido **Solo ver**, una vez puesta la redirección y enviada la oferta por el host, puedes verificar el socket con esa misma consola:

```powershell
$oyentes = @(Get-NetUDPEndpoint -LocalPort 49352 -ErrorAction SilentlyContinue)
$oyentes | Select-Object LocalAddress,LocalPort,OwningProcess
$oyentes | ForEach-Object { Get-Process -Id $_.OwningProcess -ErrorAction Stop } | Select-Object Id,Path
```

El resultado esperado durante el intento es un socket IPv4 en `$lan` o `0.0.0.0` con el ejecutable exacto de prueba y todos los propietarios identificados como esa copia. El socket puede desaparecer al terminar. Si en la lectura previa el puerto está ocupado por otra aplicación o ya existe la regla de cortafuegos nombrada, detente antes de cambiar el router. Si durante el intento falta el socket o aparece otro propietario, termina la prueba, retira la redirección que creaste y comunica lo observado. Revisa en **Firewall de Windows Defender con seguridad avanzada → Reglas de entrada** si hay permisos más amplios para esa copia o bloqueos que afecten al puerto. Si los hay, consúltalo antes de crear una excepción adicional.

**Ensayo de una sola sesión.** Verifica en Ethernet la IPv4 actual del PC y compárala con la de ese mismo equipo en el router. Comprueba en la bandeja que está activa la opción de puerto fijo y usa únicamente el paso 2. Al acabar el intento o si se interrumpe, elimina la entrada que creaste, vuelve a la lista y confirma su retirada.

**Alcance de los ajustes.** Daniel autorizó el paso 2 para un único intento. La regla ya se vio activa durante la sesión posterior. Daniel comunicó que retiró `Luxy-prueba`. Los pasos siguientes conservan el procedimiento del ensayo ya realizado. Los pasos 1 y 3 requieren autorización independiente.

1. En **Modo experto → Configuración → LAN → DHCP estático - Red Local** reserva para la MAC de Ethernet la misma IPv4 que indica `$lan`. Si ya existe la misma reserva, consérvala. Si la dirección está asignada a otro dispositivo, detente. Guarda la nueva reserva y anota si la creaste.
2. En **Internet**, localiza la redirección de puertos IPv4 (el nombre exacto depende del firmware). Crea una sola entrada llamada `Luxy-prueba`, protocolo **UDP**, puerto externo inicial y final **49352**, destino la IPv4 LAN actual verificada del PC de casa, puerto interno inicial y final **49352**. Conserva una regla idéntica preexistente y anota su estado. Si el panel sólo ofrece DMZ, UPnP, administración desde Internet o una redirección con otro destino, detente. Mantén el cortafuegos del router activo.
3. En la misma consola elevada crea la regla de entrada para el ejecutable, dirección local, interfaz Ethernet y perfil que acabas de comprobar. Consérvala sólo durante el periodo autorizado. Si cambias de carpeta de prueba, revisa la ruta antes de otra autorización.

   ```powershell
   if (Get-NetFirewallRule -Name $nombre -PolicyStore ActiveStore -ErrorAction SilentlyContinue) { throw 'La regla ya existe. Revisa su origen.' }
   New-NetFirewallRule -PolicyStore PersistentStore -Name $nombre -DisplayName $nombre -Direction Inbound -Action Allow -Enabled True -Protocol UDP -LocalPort 49352 -LocalAddress $lan -InterfaceAlias $nic -Profile $perfil -Program $exe -ErrorAction Stop
   $regla = Get-NetFirewallRule -PolicyStore ActiveStore -Name $nombre -ErrorAction Stop
   $regla | Select-Object Name,Enabled,Profile,Direction,Action
   $regla | Get-NetFirewallPortFilter | Select-Object Protocol,LocalPort
   $regla | Get-NetFirewallAddressFilter | Select-Object LocalAddress
   $regla | Get-NetFirewallInterfaceFilter | Select-Object InterfaceAlias
   $regla | Get-NetFirewallApplicationFilter | Select-Object Program
   ```

**Prueba desde otra red.** Con el portátil fuera de la red doméstica, solicita una sesión atendida y acepta **Solo ver** en casa. Comprueba que el visor presenta la imagen, que cambia al mover una ventana en casa y que **Desconectar** corta la sesión. Registra la ruta IPv4 directa si el diagnóstico identifica el par seleccionado. Si sólo se ve la imagen y la familia de direcciones queda sin determinar, registra «imagen recibida, ruta IPv4 sin confirmar». Un fallo se informa con el último hito del visor y del anfitrión. Devuelve sólo los ajustes creados o preexistentes, el resultado y si se revirtieron. Conserva en casa direcciones, MAC y rutas personales.

**Cómo revertir.** En la bandeja del anfitrión, desmarca **Usar puerto UDP fijo de este PC (49352)** para futuros intentos. En el router elimina sólo la redirección creada en el paso 2. En la consola elevada, si creaste la regla del paso 3, usa `Remove-NetFirewallRule -PolicyStore PersistentStore -Name 'LuxyRemote-LA091-UDP49352' -ErrorAction Stop` y comprueba que ya no aparece con la consulta de lectura previa. Si creaste la reserva del paso 1, elimínala del apartado DHCP estático. Verifica en el panel que las entradas preexistentes conservan su estado original.

## LA-089 — comprobar el primer fotograma de la revisión nativa en casa

**Resultado parcial del 27/11.** Daniel probó desde otra red. En casa, `display_acquired` a +828 ms, `offer_sent` a +1.377 ms y `session_closed` a +95.627 ms. En el portátil se vio la autorización y caducó la conexión sin imagen. Se observó un borde amarillo intermitente. La r2 carecía de hitos posteriores al envío de la oferta en ambos extremos. La prueba física sigue abierta.

**Ensayo entre las dos redes, 27/11 a las 12:33:43.** El PC de casa adquirió la pantalla, verificó la respuesta y recibió señalización ICE del portátil. El visor aplicó un candidato del host y agotó el plazo sin confirmar una ruta ni presentar imagen. El registro del host terminó en `viewer_ended`. Este ensayo ordinario no muestra hitos `direct_ipv4_*`.

**Segundo intento con puerto fijo, 27/11 a las 12:43:28.** El PC de casa confirmó `direct_ipv4_port_ready` y `direct_ipv4_candidate_sent`, verificó la respuesta y recibió señalización ICE del portátil. El visor llegó a comprobar rutas y cerró tras 15 s de comprobación sin presentar imagen. En casa quedó `viewer_ended`. R4 no identifica qué candidato concreto comprobó el visor ni dónde se interrumpió el intercambio.

**Resultado de la consulta de LA-091.** Daniel encontró vacía la lista de redirecciones y autorizó el paso 2 para comparar un intento **Solo ver** entre redes distintas con el anterior. A las 13:22:37 el visor aplicó el primer candidato y registró la interrupción 15.023 ms después de entrar en comprobación ICE. El host registró `viewer_ended`. No se registraron ruta seleccionada ni primer fotograma. Daniel aclaró que quizá no llegó a aplicar los cambios. Se desconoce si la regla estaba activa durante el intento. En la sesión posterior se vio la regla activa. Daniel comunicó después su retirada mientras esa misma conexión seguía en curso.

**Primera imagen y movimiento confirmados, 27/11.** El portátil y el PC de casa seguían en redes distintas. La captura posterior, con las 13:27 en el reloj de pantalla, muestra «Conectado en modo de visualización» y el escritorio de casa en el monitor 24GM77. Daniel confirmó que al mover una ventana en casa el visor reflejó el cambio. Indicó que la calidad podía mejorar. No se midieron tasa de fotogramas, resolución transmitida ni caudal en esta sesión. La captura acredita la regla temporal activa. Falta el diagnóstico del par seleccionado para identificar su puerto. Quedan pendientes el corte, la vuelta del visor al estado inicial, la estabilidad del aviso de captura y el cambio de monitor si hay otro disponible. Daniel comunicó la retirada de la regla con la sesión en curso. El control de ratón y teclado pertenece a LA-081.

**Preparación de los equipos y criterios de aceptación de LA-081.** Mantener el portátil en su red actual y el PC de casa en la suya. La prueba debe cruzar Internet. Conserva el perfil del visor que ya reconoce al equipo de casa. El portátil ya tiene abierta la revisión r4 con el botón **Inicio → Controlar otro PC** y el perfil habitual. Esta revisión permite comprobar qué par UDP seleccionó el visor. D-119 exige una ruta directa. TEST-RESULTS.md separa el intento interrumpido de las 13:22:37 y la sesión posterior con imagen y movimiento. Daniel comunicó en LA-091 la retirada de la regla. El corte sigue pendiente. El paquete utilizado en ese ensayo fue r4. LA-092 recoge la prueba de fluidez con r5. Comprueba su SHA-256 en TEST-RESULTS.md.

1. Copia por tu medio privado `apps/desktop/release/Luxy-Remote-Diagnostico-20261127-r4/Luxy-Remote-Diagnostico-Windows-x64-20261127-r4.zip` al PC de casa y elige **Extraer todo** en una carpeta nueva.
2. Cuando Luxy esté libre de trabajos en casa, pulsa **Salir completamente** en su icono de la bandeja. Desde la carpeta extraída abre **Luxy-Remote-Diagnostico-r4 → Luxy.exe** y conserva tu perfil. Sólo se abre esta copia de prueba.
3. En casa elige **Luxy Remote → Recibir solicitudes de → portátil** y permite **Solo ver**. En el visor habitual del portátil deja desmarcado **Solicitar ratón y teclado** y pulsa **Solicitar sesión atendida**. Acepta **Solo ver** en la nueva solicitud que aparece en casa.
4. Di si llegó la imagen y si viste moverse una ventana de prueba del PC de casa. Si hay dos monitores disponibles, cambia de monitor en el visor y confirma que la imagen corresponde al elegido. Corta desde casa y confirma que dejó de actualizarse. Observa también si el aviso de captura de Windows permanece estable. Si falla, abre **Diagnóstico del último intento** en el visor y **Luxy Remote → Diagnóstico del último arranque…** en el anfitrión antes de otro intento. Devuelve ambos cuadros.
5. Al terminar la prueba, sal completamente de la copia r4 de casa y vuelve a abrir el Luxy habitual. LA-081 conserva la prueba separada con control, el teclado y el corte físico.

## LA-088 — obtener la primera causa del fallo de arranque atendido en el PC de casa

**Completada por Daniel el 26/11/2026.** Tarea `F8-REMOTE-001.4.2.1`, dentro de LA-081. A las 18:16:48 se aceptó solo vista. El envío de aceptación terminó a +38 ms, la ventana estaba lista a +319 ms y el intento pasó de `display_requested` a `display_denied` entre +320 y +322 ms. El visor indicó pérdida de señalización.

1. En el portátil, copia por tu medio privado el archivo `apps/desktop/release/Luxy-Remote-Diagnostico-20261126/Luxy-Remote-Diagnostico-Windows-x64-20261126.zip` al PC de casa. En el Explorador del PC de casa elige **Extraer todo** en una carpeta nueva.
2. Comprueba en el Luxy habitual del PC de casa que no hay un trabajo activo. Cuando esté libre, haz clic derecho en su icono de la bandeja y elige **Salir completamente**. Abre **Luxy-Remote-Diagnostico → Luxy.exe** desde la carpeta extraída. Usa el perfil y el emparejamiento existentes. La entrada **Luxy Remote → Diagnóstico del último arranque…** identifica la copia de ensayo.
3. En la bandeja de casa abre **Luxy Remote → Recibir solicitudes de** y elige el portátil. En el portátil abre **Inicio → Escritorio remoto → Controlar otro PC** con el mismo navegador, perfil y dirección local usados para el emparejamiento. Deja desmarcada **Solicitar ratón y teclado**, pulsa **Solicitar sesión atendida** y en el PC de casa elige **Solo ver** en la solicitud.
4. Tras el resultado, abre **Luxy Remote → Diagnóstico del último arranque…** en la bandeja de casa. Devuelve las líneas desde «Último arranque aceptado» hasta «Primer fallo» si aparece. El mismo informe queda en `remote-startup-diagnostic.json`, accesible desde **Abrir carpeta de registros**. El intento aceptado más reciente sustituye al anterior.
5. Sal completamente de la copia diagnóstica y abre el Luxy habitual. Registra si llegó el primer fotograma. Las pruebas de control, segundo monitor y corte de LA-081 continúan cuando la vista funcione.

## LA-087 — comprobar si el PC de casa puede encenderse por red desde apagado completo

**Inventario remoto realizado. Prueba física pendiente.** La placa es una ASUS Z170 PRO GAMING y la tarjeta Ethernet activa, una Intel I219-V. Windows la incluye en `wake_programmable` y `wake_armed`. El controlador muestra PME habilitado y activación por paquete mágico deshabilitada. En el manual de la placa figuran `Power On By PCI-E/PCI`, `ErP Ready` y `Power On By RTC`. Sus valores actuales quedan por comprobar presencialmente. [Manual de la placa, sección 2.6.8](https://dlcdnets.asus.com/pub/ASUS/mb/LGA1151/Z170-PRO-GAMING/E10719_Z170_PRO_GAMING_UM_V2_WEB.pdf)

Cuando el PC se apaga, sólo queda encendida la Vodafone Station. Daniel confirmó la ficha Ethernet del PC y revisó el menú LAN. La función WoL no aparece en esas dos vistas. El router indica firmware `19.3B01-7.2.7` y revisión de hardware `3.2.5`. El modelo comercial, la capacidad de enviar el aviso desde la LAN y su posible activación desde fuera están sin confirmar. Daniel consulta a Vodafone. El siguiente paso presencial es comprobar la UEFI y, si hay un emisor, probar S5 con el botón físico accesible. LA-078 y LA-079 están completadas. La prueba atendida de LA-081 puede hacerse con el PC encendido.

**1. Identificar el PC, la placa y la tarjeta Ethernet.** En el PC de casa, abre Windows PowerShell 5.1 en cualquier carpeta. Copia un bloque cada vez y pulsa Intro. La conexión se llamaba `Ethernet` en LA-080. Si ha cambiado de nombre, usa el que figure en la tercera consulta.

```powershell
Get-CimInstance Win32_ComputerSystem | Select-Object Manufacturer, Model
```

```powershell
Get-CimInstance Win32_BaseBoard | Select-Object Manufacturer, Product
```

```powershell
Get-NetAdapter -Physical | Select-Object Name, InterfaceDescription, MediaType, Status
```

```powershell
Get-NetAdapterPowerManagement -Name 'Ethernet' | Format-List WakeOnMagicPacket, WakeOnPattern
```

```powershell
Get-NetAdapterAdvancedProperty -Name 'Ethernet' -AllProperties | Where-Object RegistryKeyword -match 'Wake|WoL|Magic|PME|S5|Shutdown' | Select-Object DisplayName, DisplayValue, RegistryKeyword
```

```powershell
powercfg.exe /devicequery wake_programmable
```

```powershell
powercfg.exe /devicequery wake_armed
```

Anota si aparece la tarjeta Ethernet en cada lista. La primera muestra los dispositivos configurables para reactivar desde suspensión y la segunda los configurados actualmente. Un campo vacío, una opción ausente o un error de permisos se registra como «sin dato». El encendido desde S5 depende también de la placa, el firmware y la alimentación de la tarjeta. [Consultas de energía de Windows](https://learn.microsoft.com/en-us/windows-hardware/design/device-experiences/powercfg-command-line-options) · [Estados de energía y Wake-on-LAN](https://learn.microsoft.com/en-us/windows/win32/power/system-power-states)

**2. Consultar los ajustes existentes.** En Administrador de dispositivos → Adaptadores de red → tarjeta Ethernet → Propiedades, mira «Opciones avanzadas» y «Administración de energía». Anota los valores visibles para `Wake on Magic Packet` y `Shutdown Wake-On-LAN` o equivalentes. Si puedes consultar la BIOS/UEFI durante un reinicio atendido, busca en Energía/APM las opciones `Wake on LAN`, `Power On by PCI-E/PME` y `ErP/Deep Sleep` para S5. Para S5, el firmware debe permitir el despertar por la tarjeta y ésta debe conservar alimentación en espera. ErP o Deep Sleep pueden cortarla. Los nombres y el efecto dependen del modelo. Si no tienes otro equipo encendido en casa, anota también si aparece `Power On by RTC` o «Encendido programado», para valorar un arranque a una hora fija. Sal sin guardar cambios. [Propiedades de energía de la tarjeta](https://learn.microsoft.com/en-us/windows/win32/fwp/wmi/netadaptercimprov/msft-netadapterpowermanagementsettingdata)

**3. Identificar quién puede enviar el aviso.** Lee el modelo exacto de Vodafone Station en la etiqueta y la versión de firmware en «Estado» o «Información del dispositivo» del panel local. Consulta en el panel y, si ya la usas, en la app oficial, si existe una acción explícita «Wake-on-LAN», «Despertar» o «Encender» para el PC. Apunta por separado si está disponible desde la LAN y si hay una vía autenticada ya habilitada desde fuera. Busca también un emisor que ya esté encendido en la misma LAN, por ejemplo otro PC o un NAS con una herramienta WoL existente, e indica si seguirá disponible cuando el PC de casa esté apagado. Si sólo aparece la gestión del Wi-Fi, anota «función WoL no localizada». Usa lo que ya tienes, sin compras, instalaciones ni servicios nuevos. Cualquier cambio en la BIOS, la tarjeta, el router, el cortafuegos o las redirecciones requiere una acción separada y aprobada. [Guías de routers Vodafone](https://ayudacliente.vodafone.es/particulares/internet-y-fijo/wifi-y-router/configuracion-de-routers/)

**4. Hacer la prueba sólo con Daniel presente y el botón físico accesible.** Guarda el trabajo y prepara en el emisor autorizado la acción WoL para el PC correcto. Si no hay un emisor preparado, deja la prueba como «sin comprobar» y conserva el PC encendido. Si la herramienta necesita la MAC Ethernet, úsala únicamente en casa.

1. En Windows elige Inicio → Encendido → **Apagar**. Deja la fuente conectada y encendida y conserva el cable Ethernet. Espera a que el PC termine de apagarse. Desde la LAN pulsa una vez la función WoL ya disponible en el router o en el otro emisor. Observa en el PC si arranca y llega a la pantalla de inicio de sesión de Windows.
2. Si arranca, repite el apagado, espera al menos cinco minutos y repite el envío. Anota el tiempo de espera y el resultado de ambos intentos. Si no arranca, recupéralo con el botón físico.
3. Si ya existe una vía autorizada de acceso desde fuera, repite desde apagado completo con el móvil en datos y la Wi-Fi desactivada. Usa la función remota autenticada del router/app o, por esa vía existente, el emisor de la LAN. Observa el arranque en la pantalla del PC. Si falta un emisor o esa vía, marca el ensayo correspondiente «sin comprobar». Un aviso de «enviado» sólo describe el envío.

**Devolver** fabricante/modelo del PC o placa y de la tarjeta, estado de WoL y de las dos listas, modelo/firmware del router, función local/remota disponible y tipo de emisor. Para cada intento indica «arrancó hasta inicio de sesión», «no arrancó» o «sin comprobar», junto con el tiempo de espera. El acceso autenticado de Luxy al host tras el arranque corresponde a LA-083. Omite series, IP, MAC, nombres de red, credenciales y capturas del panel.

## LA-086 — confirmar y retirar una credencial de corte en los equipos de Daniel

Estado: pendiente. Tarea `F8-REMOTE-001.6.2`. Responsable: Daniel. Usar el controlador emparejado desde `http://localhost:47831` y el host abierto. El comportamiento del autenticador del portátil quedó comprobado en LA-085. Para realizar el alta falta el emparejamiento con los equipos de LA-081. El PIN o la biometría sólo se introducen en el autenticador.

Si se usa el gateway de LA-079, en el host elegir «Iniciar alta por gateway para» y «Publicar reto». En el visor pulsar «Recoger reto del host», «Crear credencial», «Verificar y firmar» y «Enviar respuesta cifrada al host». En la bandeja elegir «Recoger respuesta del gateway…». El guardado se confirma en el host. La alternativa manual se describe a continuación.

1. En el PC de casa, bandeja de Luxy → «Acreditación para cortes y revocaciones» → «Iniciar alta para». Elegir el portátil emparejado y «Copiar reto».
2. En el visor del portátil abrir «Preparar acreditación para cortes y revocaciones». Llevar allí el reto por un medio propio. Pulsar «Crear credencial», después «Verificar y firmar». Llevar la respuesta al portapapeles del host antes de dos minutos. En la bandeja elegir «Importar respuesta del portapapeles…».
3. Cancelar la confirmación en el host y comprobar en «Consultar o retirar credencial» que no hay alta. Repetir desde un reto nuevo, esta vez con «Guardar credencial». Comprobar que el host la muestra tras reiniciar **la aplicación**, que el visor sigue requiriendo aceptación local para una sesión y que «Retirar credencial local» la elimina. Un factor de prueba puede dejar una credencial en el gestor del autenticador.
4. Si además hay un tercer aparato emparejado de prueba, antes de retirar el alta se puede comprobar la recepción de avisos. En la bandeja del host, «Peticiones de administración» → «Copiar referencia de destino». En el visor del administrador, «Pedir un reto al host», elegir acción y pedir reto para ese UUID. En la bandeja, «Revisar petición de» → «Marcar como recibida». En el visor, «Consultar recepción». Comprobar que el visor indica que el host leyó el aviso y que la sesión y los permisos del objetivo se conservan. Repetir y retirar la petición antes de que el host la lea. Este paso es opcional para la prueba del alta.
5. Devolver navegador y versión, si solicitó un gesto en cada operación, y el resultado de cancelar, guardar, consultar y retirar. Conservar los retos, códigos y respuestas dentro de tus equipos. El corte de un tercero y las pruebas en la consola bloqueada corresponden a LA-083.

## LA-085 — comprobar el autenticador real en el portátil controlador

Estado: completada por Daniel el 24/11/2026 en el portátil Windows 11 Home con Google Chrome (versión instalada 157.0.8103.79). Tarea: `F8-REMOTE-001.6.2`. Luxy confirmó la firma tras la verificación en Windows. En un intento cancelado mostró «El autenticador no completó la operación». Al repetir inmediatamente después de una verificación válida, Windows Hello volvió a pedirle el PIN igual que la primera vez. La credencial usada era la del diagnóstico local. El alta del controlador emparejado se prueba en LA-086.

1. Si el diagnóstico ya está abierto, cancelar cualquier cuadro de la prueba anterior y recargar su página en Edge o Chrome. Para iniciarlo desde cero, abrir Windows PowerShell 5.1 en la carpeta del proyecto, ejecutar `npm.cmd run diagnose:factor --workspace @luxy/remote-crypto` y abrir la dirección completa `http://localhost:…` que imprime la consola.
2. Pulsar **«Usar Windows Hello en este equipo»**. Completar el cuadro de Windows en el portátil. Avanzar cuando la página confirme que la credencial de prueba está preparada. Si el navegador indica que el autenticador integrado no está disponible, anotar ese resultado y revisar **Configuración → Cuentas → Opciones de inicio de sesión**. Si aparece una petición de llave USB, cancelarla e indicar en qué paso apareció. Un intento de creación fallido puede dejar seleccionada una credencial anterior. El autenticador puede conservar la credencial «Prueba local de Luxy».
3. Pulsar **«Verificar un intento»** y cancelar el cuadro de Windows. Pulsar de nuevo y completar el intento. Repetir inmediatamente una tercera vez. Para cada intento anotar por separado qué solicitó Windows (PIN, huella, cara o ningún gesto nuevo) y qué resultado mostró el diagnóstico. Cada intento usa un reto nuevo. Una firma válida con presencia y verificación de usuario permite comprobar lo que certificó el autenticador. Daniel debe observar si en ese intento tuvo que volver a identificarse.
4. Pulsar **«Borrar prueba local»** y cerrar el comando con Ctrl+C. Si Windows guardó la credencial de prueba, se puede retirar desde su gestor.

Devolver únicamente navegador y versión, resultado al crear la credencial y, para los tres intentos, el gesto observado y el resultado mostrado. El PIN, las claves, las respuestas WebAuthn y las capturas de Windows se quedan en el portátil. El alta del aparato emparejado se comprueba después en LA-086.

## LA-084 — comprobar la edición y los estados del PC de casa

Estado: inventario completado por Daniel el 24/11/2026. Tarea: `F8-REMOTE-001`.

`Win32_OperatingSystem` devolvió Microsoft Windows 11 Pro, versión `10.0.22631`, compilación `22631`. La consulta de `OSArchitecture` dejó la línea en blanco. `Get-CimInstance Win32_ComputerSystem | Select-Object -ExpandProperty SystemType` devolvió `x64-based PC`. Para este equipo corresponde el paquete x64.

`powercfg /a` no enumeró ningún estado disponible. S1, S2, S3 y el modo de espera S0 de bajo consumo figuraron como no disponibles. La hibernación estaba deshabilitada y tampoco estaban disponibles la suspensión híbrida ni el inicio rápido.

D-118 ya está aprobada. Cuando exista una versión comprobable, Daniel autoriza
e instala el servicio expresamente. Entonces se prueba bloqueo y reinicio
antes de iniciar sesión, UAC, suspensión y los estados previos al arranque.

## LA-083 — validar acceso desatendido y revocación

Estado: pendiente. Responsable: Daniel. Tarea: `F8-REMOTE-001`.

Diseño aprobado en D-118. El ensayo local de las órdenes se reproduce con `npm.cmd run test:remote-admin`. Daniel verificó el comportamiento de Windows Hello en el portátil en LA-085. Para el ensayo con su equipo hace falta dar de alta ese par en LA-086. Cuando el componente correspondiente esté disponible:

1. En el PC de casa, emparejar el controlador y mantener sin habilitar su acceso desatendido. Comprobar que se rechaza el intento. Autorizarlo expresamente en el host. No desactivar UAC.
2. En cada nuevo intento, probar cancelación y después un PIN o biometría del autenticador. Comprobar que una verificación previa no sirve para una segunda sesión. Tras reinicio debe seguir apareciendo la autenticación de Windows.
3. Probar por separado el corte desde la consola bloqueada y desde otro aparato administrador con factor fresco. Revocar el móvil de prueba con una sesión abierta. Cronometrar desde la revocación hasta el último vídeo nuevo y la liberación de la entrada. Ambos deben ocurrir antes de 60 s. Repetir interrumpiendo sólo la señalización y comprobar que el aparato revocado no puede reconectar.
4. Devolver sólo si hubo aviso, qué operaciones se aceptaron o rechazaron y si constan inicio, permisos y causa de cierre en el registro del PC. Omitir PIN, identificadores, contraseñas e imágenes.

## LA-082 — probar Android y Safari

Estado: pendiente. Responsable: Daniel. Tarea: `F8-REMOTE-001`.

Con el esquema y el gateway comprobados en LA-078 y LA-079, usar el Android como visor desde una conexión a Internet distinta de la de casa, por ejemplo con los datos móviles ya incluidos en su tarifa. Seguir «Prueba con Chrome de Android por USB» en `apps/desktop/remote-web/LEEME.txt`. El reenvío USB sirve la página del controlador; el Android debe alcanzar por su propia red el gateway y el host. Emparejar ese navegador como aparato nuevo y comparar las palabras.

Probar primero sólo vista y luego control concedido por el host. En «Texto para el host» escribir `pingüino €` con el teclado virtual. Comprobar que sólo llega una copia al documento de prueba después de pulsar Enviar. Anotar modelo, versión del sistema y de Chrome, primer fotograma, control y resultado del texto. Al terminar, cerrar el visor y devolver la depuración USB a su estado anterior.

La guía cubre la instalación de prueba para Chrome en Android. La validación en Safari del iPhone/iPad queda para cuando exista una distribución de confianza en ese aparato. La prueba de Internet se cierra cuando se verifica la conexión directa entre el móvil y el PC y se presenta el primer fotograma.

## LA-081 — probar dos Windows y dos monitores

Estado: en prueba. Responsable: Daniel. Tarea: `F8-REMOTE-001`.

El 27/11 Daniel comprobó desde otra red la imagen de casa y el movimiento de una ventana en modo de visualización. La aceptación de control, el teclado, el segundo monitor y el corte físico conservan sus criterios de prueba.

El 26/11/2026 hubo tres aceptaciones de solo vista en casa y ninguna sesión alcanzó el estado conectado. La última se aceptó a las 16:31:49 y terminó 355 ms después con `transport_failed`. El visor mostró «Se ha perdido la señalización». Daniel buscó el puerto del visor en WebRTC Internals del mismo perfil y obtuvo 0/0. La primera etapa fallida se comprobará con la copia de diagnóstico.

LA-088 localizó el fallo en la adquisición de pantalla. El resultado de r2 y la prueba exterior de solo vista se detallan en LA-089.

LA-078 y LA-079 están completadas. Mantén el PC de casa encendido y el portátil en otra conexión a Internet. Las copias para el ensayo actual figuran en LA-089. Una vez actualizado Luxy, pulsa **Inicio → Escritorio remoto → Controlar otro PC**. Luxy abre el visor en el navegador predeterminado con el gateway guardado. Si ya hay un perfil de Luxy configurado, consérvalo.

El instalador del anfitrión de .4.1.3 se conserva en `apps/desktop/release/Luxy-Remote-Host-20261126/Luxy-Remote-Host-20261126.exe`. Para un par nuevo, desde la bandeja de casa elige **Luxy Remote → Emparejar un aparato… → Copiar invitación** y en el visor pulsa **Comparar palabras**. Para recuperar un par existente, usa el mismo navegador y perfil. Si se emparejó con `127.0.0.1`, elige en Inicio «Ya usaba el visor en 127.0.0.1».

La entrega previa de ensayo por ZIP se conserva en `apps/desktop/release/Luxy-Remote-LA081-20261124/`. Sus dos huellas coincidieron con `SHA256.txt` el 25/11/2026. El arranque manual del visor separado está documentado en `apps/desktop/remote-web/LEEME.txt`.

Comparar las palabras en los dos equipos. No enviar invitaciones ni tickets
en el acta. En la bandeja del host elegir «Recibir solicitudes de» y el par.
Desde el visor pedir sólo vista y comprobar que no mueve el cursor; repetir
con control, aceptar en el host, teclear en un documento de prueba, cambiar
monitor y cortar desde el botón local mientras hay el botón primario del ratón remoto mantenido.

Devolver para cada caso: versión instalada, si hubo aceptación, primer
fotograma visible, control concedido o denegado, monitores/escalas, corte
local y si el botón quedó suelto. En «Historial local de Remote…», elegir «Copiar un recibo…» y seleccionar el de la sesión. En la misma pestaña del visor abrir «Verificar un corte local» y comprobar aparato, sesión, captura y liberación. Si se abre otra pestaña, aparece como histórico. Devolver sólo el resultado que muestra, sin mandar el comprobante. Las teclas del visor se envían como pulsaciones completas. Comprueba que la imagen y la entrada se reciben en el visor de Luxy desde la red externa. Si se usa asistencia externa para preparar el PC de casa, distingue su ventana del visor que se está verificando.

## LA-080 — comprobar si el PC de casa puede alojar el repetidor

Estado: completada por Daniel el 25/11/2026. En el panel del router, la IPv4 de Internet está en la categoría pública «otra». Los cuatro octetos coincidieron con la IPv4 de salida devuelta por el gateway de Luxy desde el PC de casa mediante `curl.exe -4`. Ethernet tenía `0` direcciones IPv6 globales en estado `Preferred`. La comparación acredita la situación observada en ese momento. La recepción de tráfico entrante desde una red externa y la estabilidad de la IPv4 con el tiempo quedan sin comprobar. D-119 recoge la decisión posterior sobre conexión directa. LA-091 comprueba el alcance entrante del propio PC.

Para reproducir las comprobaciones, usar la red habitual de casa, sin VPN. No abrir puertos ni tocar el firewall.

1. En Windows PowerShell 5.1, mostrar la puerta de enlace con
   `Get-NetIPConfiguration | Where-Object { $_.IPv4DefaultGateway } | Select-Object InterfaceAlias,IPv4DefaultGateway`.
2. Abrir el panel local de ese router y consultar **Internet/WAN IPv4**.
   Anotar sólo si pertenece a 100.64.0.0–100.127.255.255, 10.x,
   172.16.x–172.31.x, 192.168.x, otra dirección o si el panel no lo muestra.
3. Para comparar, usar el origen HTTPS del gateway de Luxy en PowerShell:
   `$g = (Read-Host 'Origen HTTPS del gateway Luxy').TrimEnd('/')` y
   `(Invoke-RestMethod -Uri ($g + '/cdn-cgi/trace') -TimeoutSec 15) -split "\n" | Where-Object { $_ -match '^ip=' }`.
   Si da IPv6 y está disponible `curl.exe`, probar desde la misma consola
   `curl.exe -4 --silent --show-error --max-time 15 ($g + '/cdn-cgi/trace') | Select-String '^ip='`.
   Si sigue sin haber IPv4, indicar «sin comparación IPv4». Si da IPv4,
   comparar localmente con la WAN. Una WAN privada o compartida apunta a NAT
   aguas arriba; un segundo router doméstico también puede explicarlo.
4. En la conexión Ethernet del PC de casa, el comando que devolvió el recuento sin errores fue
   `@(Get-NetIPAddress -InterfaceAlias 'Ethernet' -ErrorAction Stop | Where-Object AddressFamily -eq IPv6 | Where-Object AddressState -eq Preferred | Where-Object IPAddress -match '^[23]').Count`.

Devolver sólo categoría WAN, si las IPv4 coinciden y si hay IPv6 global.
Nunca enviar IP completa, configuración del router ni credenciales. Una IPv4
pública aparente aún requiere una prueba desde fuera para acreditar el puerto.

## LA-079 — desplegar y comprobar la señalización

**Completada el 25/11/2026.** Daniel autorizó el despliegue y confirmó el plan Workers Free. Tarea `F8-REMOTE-001`.

Antes del despliegue, `GET /health` respondió HTTP 200 con `service=luxy-gateway`, `status=ok` y `configured=true`. La respuesta omitió `remote.signaling` y `remote.enrollment`. En esa primera comprobación, el script terminó con código 1 antes de probar las tres rutas.

Se añadieron al `wrangler.toml` privado los dos bindings `REMOTE_SIGNAL_ROOMS` y `REMOTE_ENROLLMENT_MAILBOXES` y los tags SQLite `remote-signal-room-v1` y `remote-enrollment-mailbox-v1` del ejemplo. La comparación del TOML confirmó que eran las únicas adiciones. `wrangler deploy --dry-run --keep-vars` terminó correctamente y se comprobaron las exportaciones de las dos clases y del manejador por defecto.

Tras renovar la autenticación, se corroboró por API el destino `luxy-gateway.danielux135.workers.dev`. La versión anterior era `bc69f4e0-c988-4c3c-a176-38d242729f37`. Wrangler 4.114.0 publicó con `--keep-vars` la versión `0c463644-9986-4a0d-a337-dea60b40d313`, que recibió el 100 % del tráfico. Se conservó el cron `*/1 * * * *`.

Después del despliegue, `GET /health` devolvió HTTP 200 con `service=luxy-gateway`, `status=ok`, `configured=true`, `remote.signaling=true` y `remote.enrollment=true`. Los tres POST con cuerpo `{}` y sin firma a `/api/remote/signaling/ticket`, `/api/remote/enrollment/mailbox` y `/api/remote/admin/requests` devolvieron HTTP 400 con `error.code=malformed`.

La comprobación puede repetirse en Windows PowerShell 5.1 desde `apps\gateway`.

```powershell
$gatewayLuxy = (Read-Host 'Origen HTTPS de tu gateway Luxy').TrimEnd('/')
node.exe ..\..\scripts\check-remote-gateway.mjs $gatewayLuxy
```

La autorización de un par real, la imagen y el control se comprueban físicamente en LA-081.

## LA-078 — comprobar y aplicar el esquema Remote

Estado: **`done` — 25/11/2026.** Pasos 1 a 3 completados en ensayo y paso 4 completado en producción con autorización expresa de Daniel. Tarea: `F8-REMOTE-001`.

D-110 y el registro de los trabajos y conversaciones identifican `luxy-studio-test` como el proyecto real. Daniel completó el inventario previo del paso 4 con dos consultas de sólo lectura en ese destino el 25/11. El SELECT siguiente devolvió `NULL` en ambas columnas. La segunda consulta buscó en `public` las relaciones que empiezan por `remote_` y las tres funciones `luxy_confirm_remote_pair`, `luxy_expire_pairing_codes` y `luxy_purge_auth_nonces`. El resultado fue «Success. No rows returned». Daniel creó el proyecto independiente `luxy-remote-ensayo` y autorizó a Codex a ejecutar allí los pasos 1 a 3.

```sql
select to_regclass('public.remote_devices') as dispositivos,
       to_regprocedure('public.luxy_confirm_remote_pair(text,uuid,text,text,boolean,text)') as confirmacion;
```

Antes del ensayo, el panel del proyecto mostraba organización Free, estado `Healthy`, tamaño Nano y «No migrations». En el formulario, la Data API estaba marcada y la concesión automática de permisos y la activación automática de RLS estaban desmarcadas. El gateway usa la Data API. Las migraciones habilitan RLS en las cinco tablas y conceden expresamente los permisos necesarios.

El 25/11, el catálogo inicial de ensayo devolvió cero coincidencias y el historial de migraciones estaba vacío. Codex aplicó las tres migraciones en orden y comprobó su presencia en el historial. El control de catálogo y permisos pasó de 1/37 antes de 0004 a 13/37 tras 0004 y 0009, y a 37/37 tras 0010. Un permiso de lectura temporal para `anon` sobre `remote_devices` hizo fallar sólo su control. Tras `rollback` volvieron a pasar los 37.

1. **Completado en ensayo.** Se aplicaron `0004_luxy_remote.sql`, `0009_luxy_remote_pairing.sql` y `0010_luxy_remote_grants.sql`.
2. **Completado en ensayo.** `supabase/checks/remote_permissions.sql` verificó las cinco tablas con RLS, los privilegios de los roles del cliente y del gateway, la secuencia y las tres funciones.
3. **Completado en ensayo.** `supabase/checks/remote_pairing_orders.sql` ejercitó la función con `service_role` y pares ficticios. Pasaron ambos órdenes, primero el host y primero el controlador. La transacción terminó con `rollback`. Había cero dispositivos y cero códigos tanto antes como después.
4. **Completado en producción con autorización expresa de Daniel.** Se confirmó el destino `luxy-studio-test` en estado `ACTIVE_HEALTHY`, el historial vacío y la presencia de los roles, la función de UUID y la tabla de Studio. Con el catálogo Remote inicialmente vacío, se aplicaron 0004, 0009 y 0010 en una sola sentencia y transacción, con una comprobación previa de colisiones. Pasaron los 37 controles antes de confirmar. Una consulta independiente tras la confirmación volvió a dar 37/37. El historial registra `luxy_remote_0004_0009_0010`, versión `20261125122433`. Las pruebas con pares ficticios y con el permiso temporal para `anon` se limitaron al ensayo.

Con LA-078 y LA-079 completadas, queda la prueba de LA-081. En una sesión atendida entre los dos Windows se comprobarán los permisos de vista y control, los monitores y el corte.

## LA-077 — iniciar sesión en Claude Code desde Luxy (`CLI-SESION-001`)

Estado: **`done` — 2026-11-09.** Tarea: `CLI-SESION-001` (`D-115`).
Daniel inició sesión en Claude desde Cuentas (16:28 hora local, `session:
"subscription"` en `studio.log`) y, tras reabrir con el arreglo de Codex,
confirmó: «Todo bien». En la primera pasada salió un aviso falso, «Codex usa
una clave de API»; está arreglado (bloque de `CLI-SESION-001`).

Motivo: lo construido solo se ha visto en pruebas. Claude Code no tiene
sesión en este equipo desde que se quitó la `ANTHROPIC_API_KEY` el 09/11.

1. Cierra Luxy con clic derecho en su icono de la bandeja y ábrela otra vez
   (`start-luxy.bat`, o pídeselo a Claude): la construida ya trae esto.
2. Inicio > tarjeta «Cuentas»: Claude Code tiene que salir «Sin sesión» y
   Codex «Sesión iniciada con ChatGPT», con modelo por defecto
   `gpt-5.6-sol`.
3. Pulsa «Iniciar sesión en Claude Code». Se abre el navegador: entra con la
   cuenta de la suscripción Max. Si la página da un código, cópialo, pégalo
   en «Código de la página» y pulsa «Enviar código».
4. Tiene que salir «Sesión iniciada en Claude Code», y la fila, «Sesión
   iniciada con tu suscripción».
5. En Privado, pide a Claude que describa una foto.
6. Pulsa «Volver a comprobar»: no debe salir ningún aviso.

Resultado esperado: Claude contesta en Privado sin `motivoFallo: auth` en
`luxy.log`. Si algo no sale así, apunta en qué paso y qué dice la pantalla.

## LA-076 — probar Conversaciones con Ollama tras `CONV-MEMORIA-001`

Antes `LA-074`: se renumeró al unir la rama a `main`, que ya tenía su propia
`LA-074` (22/10).

Estado: **`pending` — 2026-10-21. Es de Daniel. Se puede hacer desde el
22/10: la rama está en `main`, el gateway desplegado (`LA-075`) y Luxy
reconstruida.** Tarea: `CONV-MEMORIA-001`.

Motivo: lo corregido sólo se ha visto en pruebas, nunca en Luxy ni con el
modelo real. MiniMax M3 es gratis en Ollama hasta el 22/10.

1. Opcional: en Conversaciones, proyecto `luxy-test`, **archiva** la
   conversación de MiniMax del 21/10. Su memoria está contaminada; ya no entra
   en ninguna otra si no se elige, pero archivada tampoco sale en la lista.
2. Conversación nueva con `ollama / minimax-m3.1-flash`. Antes de escribir,
   abre «Recordar otras conversaciones»: no hay ninguna marcada. Envía
   «¿Hola?».
3. En la misma: «¿Qué modelo eres?».
4. En la misma, escribe sin enviar «¿Te acuerdas de lo que le explicaste a
   Eira sobre Luxy?»: tiene que salir la sugerencia de la conversación con
   Claude. Pulsa «No» y comprueba que no vuelve a salir; después márcala a
   mano en la lista y mira cómo dice que entra («entra entera» o «resumida»).
   Envíalo y pregúntale qué recuerda de aquella conversación.

Resultado esperado: a «¿Hola?» no saluda a nadie por su nombre ni se presenta
como Claude; a la pregunta contesta minimax-m3.1-flash. Con la conversación de
Claude elegida, habla de ella como de otra conversación, sin hacerse pasar por
Claude. En la tarjeta, «primer texto» no supera nunca a «total».

Riesgo: ninguno; son llamadas gratuitas.

Evidencia que devolver: el texto de las respuestas, la línea de la tarjeta, lo
que dice la lista y la memoria que enseña el panel.

## LA-075 — desplegar el gateway: primer texto y conversaciones elegidas

Antes `LA-073`: se renumeró al unir la rama a `main`, que ya tenía su propia
`LA-073` (22/10).

Estado: **`done` — 2026-10-22, desplegado por Claude con la autorización de
Daniel** («Sí, despliega el gateway (LA-075) y reconstruye Luxy para que pueda
probarlo»). Tarea: `CONV-MEMORIA-001`.

Resultado: `npm run build` en `main` (`59ed490`) y, en vez del `.bat`, que
espera a que alguien escriba `DESPLEGAR`, sus mismos pasos uno a uno:
`wrangler whoami` con sesión, la prueba sin desplegar y
`wrangler deploy --keep-vars` con la plantilla, que después se borró. Subida
de 609,58 KiB, versión `bc69f4e0-c988-4c3c-a176-38d242729f37`, con el cron
`*/1 * * * *` conservado. Ni migraciones ni secretos. Lo que se ve en Luxy (la
tarjeta y la elección que sobrevive al reinicio) lo comprueba `LA-076`.

En la prueba sin desplegar, Wrangler 4.114 reescribió el `README.md` de
`apps/gateway/.wrangler/manual-dry-run` y dejó allí el `index.js` del 07/10,
sin los dos campos. Repetida en una carpeta vacía, el paquete sí los llevaba y
pesaba lo mismo que la subida: ese `index.js` no es el que se despliega.

Motivo: Studio y el agente ya mandan dos campos que el gateway desplegado no
conoce y descarta sin error:

- `firstOutputMs`: hasta desplegarlo, la tarjeta de Conversaciones enseña las
  dos cifras del servidor, que incluyen la entrega de eventos;
- `conversationRecall`, las conversaciones que se eligió recordar: hasta
  desplegarlo, la elección solo vive mientras la página de Conversaciones siga
  abierta. Al salir de ella, al reiniciar Luxy o en otro equipo, la
  conversación se abre sin ninguna elegida. La lista lo avisa.

1. Desde la raíz del repositorio, en PowerShell, comprobar la sesión de
   Wrangler (si dice «Not logged in», repetir `LA-061`):

   ```
   node_modules\.bin\wrangler.cmd whoami
   ```

2. Ejecutar `deploy-gateway.bat` desde la raíz. Compila `shared` y el
   gateway, hace una prueba sin desplegar y pide escribir `DESPLEGAR`. No toca
   migraciones ni secretos.

Resultado esperado: el despliegue termina sin errores. En el siguiente turno
de Conversaciones la tarjeta enseña las dos cifras del agente, y tras
reiniciar Luxy una conversación conserva marcadas las que eligió recordar.

Riesgo: bajo. Los dos campos son opcionales: un agente o un Studio viejos no
los mandan y el gateway nuevo no los exige. No hay migración.

Evidencia que devolver: la salida de `deploy-gateway.bat` (sin secretos).

## LA-074 — probar el corte, los límites y «Límite de herramientas por trabajo»

Estado: **`pending` — 2026-10-22. Es de Daniel.** Decisión: `D-113`. Tarea:
`F42-HERRAMIENTAS-HTTP-001`.

Pasos:

1. Con Luxy reconstruida (`npm run build`), en Conexiones › Ollama Cloud ›
   «Ajustes por modelo» › `minimax-m3.1-flash`, pon «Límite de herramientas
   por trabajo» a 100 (o marca «Sin límite») y guarda. La fila debe decirlo.
2. Pide otra vez la web de LUX-U7UG en un proyecto de prueba.
3. Si se para, el resultado debe empezar diciendo por qué (con su cifra), qué
   cambió y cómo seguir; si no cambió nada, debe salir Fallido.

Evidencia que devolver: el ID del trabajo y una captura del resultado.

## LA-073 — darle herramientas a `minimax-m3.1-flash` en Ollama Cloud y probar una tarea pequeña

Estado: **`done` — 2026-10-22, hecha por Daniel.** Decisión: `D-113`.
Tarea: `F42-HERRAMIENTAS-HTTP-001`.

Resultado: prueba 1, LUX-NARG falló antes de llamar, con el mensaje que manda
a «Ajustes por modelo». Prueba 2, con `minimax-m3.1-flash` marcado como
nativo, LUX-LFWE salió completado con 6 llamadas y 8 herramientas; en
`luxy.log`, cinco llamadas con `finishReason: tool_calls` y la última `stop`;
`hola.txt` en el diff. Prueba 3, «Continuar en este worktree» reutilizó
worktree y rama en LUX-SZNU, pero el formulario se quedó con el proveedor
`claude` y la hizo Claude Code sin que se notara (arreglado en `B9`).

Motivo: el código está probado con mocks; que el modelo use las herramientas
de verdad solo lo dice una tarea real.

Pasos:

1. Llevar la rama `claude/herramientas-conexiones-12bf3f` a `main` y reconstruir con
   `npm run build`, no con `npm run desktop:dev`: el agente empaquetado tiene
   que llevar `modelTools`. Abrir Luxy.
2. Conexiones › Ollama Cloud › «Ajustes por modelo» › «Añadir modelo»:
   `minimax-m3.1-flash`. En «Herramientas», «Con herramientas nativas
   (tools)»: el 21/10 Ollama Cloud devolvió `tool_calls` nativos con este
   modelo. Si el trabajo falla por las herramientas, «Con herramientas
   (protocolo de reserva)». Guardar.
3. Studio › Nueva tarea, en un proyecto de prueba con edición permitida, con
   ese modelo: «Crea un archivo hola.txt que diga hola».

Resultado esperado: la fase «trabajando con herramientas», al menos una línea
`herramienta write_file: ok` y `hola.txt` en el diff.

Coste: cada vuelta es una llamada a Ollama Cloud; una tarea así deberían ser
pocas, y el tope son 50.

Evidencia que devolver: el ID del trabajo y una captura del detalle con las
fases y el diff, o las líneas de Registros. Sin la clave.

## LA-072 — vincular los créditos de API del plan Max sin que nada pueda cobrar

Estado: **`pending` — 2026-10-21. Es de Daniel.** Decisión: `D-112`.
Tarea: `PROVEEDORES-007`.

Motivo: `D-112` permite la API de Anthropic sólo con los créditos que incluye
el plan Max, y lo que impide un cobro está en la cuenta, no en Luxy.

Pasos, todos en el navegador:

1. En claude.ai, **Ajustes > Facturación > Créditos de API**: crear la
   organización (o elegir una) y vincularla. **Sólo se vincula una vez**: para
   cambiarla después hay que escribir a soporte. Al vincular se aceptan los
   términos del programa de créditos (revisados el 21/10: nada raro para este
   uso).
2. En la Console (`platform.claude.com/settings/billing`), comprobar que:
   - los créditos salen en **Promotional credits**, con importe y caducidad;
   - **no hay créditos comprados**;
   - **la recarga automática está apagada**.
   No se pone límite de gasto: lo decidió Daniel el 21/10; contra el derroche
   va el guardián de bucles de `D-112`, que todavía no existe.
3. Crear una clave de API en esa organización e introducirla **sólo** en
   Studio > Conexiones. Nunca en el chat, en un comando ni como variable de
   entorno.

Resultado esperado: créditos visibles, sin compra ni recarga.

Riesgo: si se activa la recarga automática o se compran créditos, el saldo
agotado deja de ser un fallo y pasa a cobrarse en la tarjeta.

Evidencia que devolver: una captura de la página de facturación de la Console
con los créditos promocionales y la recarga apagada (sin la clave).

Después, **con permiso explícito de Daniel** porque gasta créditos, una
llamada real de prueba: `/v1/models` con `Bearer`, una imagen como data URI y,
si se puede, el error de saldo agotado por la capa compatible.

## LA-071 — reglas de Windows que impiden a la caja de Codex leer tres secretos

Estado: **`done` — 2026-10-20. Puestas por un ayudante de Claude SIN permiso
de Daniel; Daniel decidió dejarlas.**

Qué pasó: preparando la revisión del código con Codex, un ayudante de Claude
comprobó si el modo `read-only` de Codex CLI 0.154.0 protege los secretos. No
los protege: en ese modo, la caja puede leer cualquier archivo que pueda leer
Daniel. Después probó, sin preguntar, la opción de Codex que bloquea rutas
concretas (un perfil de permisos con `filesystem={"<ruta>"="none"}`) sobre tres
rutas reales. Fue un cambio de seguridad en el equipo que nadie había
autorizado.

Lo que quedó, comprobado con `icacls` el 2026-10-20:

| Ruta | Regla añadida |
| --- | --- |
| `%APPDATA%\Luxy`, y todo lo de dentro por herencia | `CodexSandboxUsers:(DENY)(R)` |
| `%USERPROFILE%\.codex\auth.json` | `CodexSandboxUsers:(DENY)(R)` |
| `apps\gateway\wrangler.toml` | `CodexSandboxUsers:(DENY)(R)` |

- Sólo afecta al grupo local `CodexSandboxUsers`: las cuentas con las que
  Codex ejecuta órdenes dentro de su caja. Daniel, Luxy, Claude y el propio
  `codex.exe` siguen leyendo esos archivos.
- Codex no recuerda haberlas puesto
  (`%USERPROFILE%\.codex\.sandbox\deny_read_acl_state.json` está en
  `{"principals":{}}`), así que no las quita solo.
- Las pruebas dejaron reglas iguales en carpetas temporales de esa sesión de
  Claude; no afectan a nada.

Decisión de Daniel (2026-10-20): **se dejan**. Protegen justo lo que una
revisión con Codex no debe leer.

Riesgo abierto, sin comprobar: un trabajo que Luxy lance con Codex y que
necesite leer algo de `%APPDATA%\Luxy` desde la caja fallaría con «acceso
denegado». Los worktrees de Luxy están en `%LOCALAPPDATA%`, que no lleva la
regla. Si pasa, esto es lo primero que hay que mirar.

Para quitarlas (sin probar), en PowerShell y desde la carpeta del
repositorio, una orden cada vez:

```powershell
icacls "$env:APPDATA\Luxy" /remove:d "$env:COMPUTERNAME\CodexSandboxUsers"
```

```powershell
icacls "$env:USERPROFILE\.codex\auth.json" /remove:d "$env:COMPUTERNAME\CodexSandboxUsers"
```

```powershell
icacls "apps\gateway\wrangler.toml" /remove:d "$env:COMPUTERNAME\CodexSandboxUsers"
```

## LA-070 — probar que pedir una foto genera una nueva y que el reenvío se ve

Estado: **`pending` — abierta el 2026-10-14.** Comprueba `F40-FOTO-NUEVA-001`.
Necesita reconstruir Luxy (cerrarla desde el icono de la bandeja; la X sólo
la minimiza) y volver a abrirla.

1. En una conversación de Lía que ya tenga fotos, escribe «¿Me pasas una
   foto?». Esperado: genera una nueva, no reenvía una vieja, y la imagen
   sale debajo del aviso, en el sitio del mensaje.
2. Justo después, «una parecida». Esperado: genera otra nueva.
3. Pide una vieja a propósito: «vuelve a mandarme la de antes». Esperado:
   la reenvía, y el aviso enseña cuál es debajo.
4. En Registros, cada turno de foto apunta `imagenVia` (`generar` o
   `reenvio`), y `imagenPistaNueva` en «prompt privado compuesto». Si
   aparece «reenvio pese a pedir una nueva», apunta la hora: es el modelo
   desobedeciendo la pista.

Evidencia a devolver: qué hizo en cada paso y, si reenvió cuando no debía,
la frase exacta que escribiste.

## LA-064 — probar el nivel de razonamiento y el tope por modelo en NanoGPT

Estado: **`pending` — abierta el 2026-10-13.** Es la primera prueba real de
`F36-RAZONAMIENTO-001` (`D-111`): hasta aquí sólo lo han visto las pruebas
automáticas. **Gasta saldo de NanoGPT**, poco: son cuatro mensajes cortos.

Motivo: saber si NanoGPT acepta el campo, si el modelo razona más o menos
según el nivel y si el tope por modelo llega. Nada de eso está medido.

**Antes de empezar**

1. Apuntar el saldo que marca el panel de NanoGPT. Es el único freno: el
   «Presupuesto diario» de Luxy no cuenta nada en un proveedor HTTP.
2. **Hecho el 14/10 a las 11:24**: Luxy reconstruida y abierta con la
   versión nueva. Si hiciera falta repetirlo: cerrar Luxy desde su icono de
   la bandeja (la X sólo la minimiza), reconstruir y volver a abrirla. En la
   carpeta del repositorio:

   ```powershell
   npm.cmd run build
   ```

   **Con `npm.cmd run desktop:dev` no vale**: no reconstruye el agente
   empaquetado, que descartaría los ajustes sin dar error mientras la
   pantalla dice que se envían.
3. No cambiar la temperatura ni las penalizaciones en toda la prueba, y **no
   elegir ningún modelo de Anthropic ni de OpenAI** (`D-003` está sin
   decidir).

**Los pasos**

0. **La lista de modelos (`F38-LISTA-MODELOS-001`).** Privado → Proveedor
   `nanogpt`. Encima del selector de modelo tiene que salir un campo de
   búsqueda.
   - Escribe `gemma dark`: debe decir cuántos coinciden y dejar en la lista
     sólo esos. Intro o ↓ abren la lista.
   - Con el campo vacío, la lista sale en orden alfabético y con cabeceras
     por fabricante (`deepseek`, `TheDrummer`…).
   - El modelo elegido no debe cambiar ni desaparecer al buscar.
   - Con un proveedor de pocos modelos (Groq, por ejemplo) todo debe seguir
     como antes, sin buscador.
   - Apunta cualquier cosa que se vea mal: aún no lo ha visto nadie.
1. Conexiones → tarjeta de NanoGPT → «Ajustes por modelo» → «Añadir modelo».
   Al abrirse el editor aparece el botón «Actualizar modelos de este
   proveedor» (sin ningún ajuste guardado y con el editor cerrado no sale):
   pulsarlo. El catálogo guardado es de las 13:03 del 13/10 y lo leyó la
   versión anterior, **sin detalle**: hasta pulsar el botón no hay niveles
   que ofrecer. Esto cierra también el paso 3 de `LA-063`.
   - Esperado: la fecha de hoy junto al botón y, en Modelos, «Leído con
     detalle». Las filas de los modelos llevan una etiqueta: «razona: none ·
     low · high · max», «razona, sin niveles declarados» o «NanoGPT declara
     que no razona».
2. En ese mismo editor, escribir el modelo
   `deepseek/deepseek-v4-flash-0731` (sale entre las sugerencias).
   - Esperado: el selector de razonamiento ofrece «Sin razonar», «Razonar
     poco (low)», «Razonar más (high)» y «Razonar al máximo (max)», que es lo
     que su catálogo declaraba el 13/10. Bajo el máximo de tokens, «NanoGPT
     declara 131072 de salida para este modelo».
   - Elegir «Razonar más (high)» y poner «Máximo de tokens de este modelo» en
     `16384`. Guardar.
3. Privado → conversación desechable → Proveedor `nanogpt` → Modelo
   `deepseek/deepseek-v4-flash-0731`.
   - Esperado, bajo los selectores: una línea que dice que Luxy pide el nivel
     «más (high)», el de su ajuste propio, y que el máximo de salida es de
     16384 tokens, el de este modelo.
   - Enviar un mensaje que pida pensar: una cuenta, un acertijo corto.
4. Registros → «Actualizar» → buscar «llamada al proveedor», la última.
   - Esperado: `reasoningSent: reasoning_effort`, `outputCap: 16384` y
     `reasoningVerdict: visible` (o `counted`, si NanoGPT cuenta el
     razonamiento sin enseñarlo). Si dice `not_seen`, el campo viajó y el
     modelo no razonó: también es un resultado. **Ojo (14/10):** sin
     razonamiento visible, hoy sale `no_data` con NanoGPT por un fallo
     conocido (ver el bloque `F36` de `CURRENT-TASK.md`); entonces lo que
     cuenta es `reasoningChars` (mayor que 0 = razonó y se vio).
5. Volver al ajuste del modelo, cambiar a «Sin razonar», y repetir los pasos 3
   y 4 con un mensaje parecido.
   - Esperado: `reasoningSent: reasoning_effort` otra vez (lo que viaja ahora
     es `none`) y `reasoningVerdict: not_seen`. La respuesta debería empezar
     antes.
6. Lo mismo con «Razonar al máximo (max)». `max` figura en el catálogo y en
   la guía de NanoGPT, pero no en el esquema publicado de su API: **si
   contesta con un error, es un resultado, no una avería**. No se reintenta
   solo.
7. Cydonia, sin tocar nada: Modelo `TheDrummer/Cydonia-24B-v4.3` y un
   mensaje. Es además el paso 4 de `LA-063`.
   - Esperado: la línea de Privado dice que Luxy no envía ningún nivel, y en
     Registros esa llamada no lleva `reasoningSent`.

Resultado esperado: en `%APPDATA%\Luxy\config.json`, la entrada `nanogpt`
gana `modelSampling` y `modelOutputCaps` con ese modelo; y
`%LOCALAPPDATA%\Luxy\catalog\http-nanogpt.json` pasa a llevar
`"detail": "detailed"`.

Riesgo: cada mensaje gasta saldo, y el razonamiento se cobra como salida. Un
nivel guardado se aplica a **todos** los turnos de ese modelo hasta que se
quite: al acabar, dejarlo como se quiera usar de verdad. Si se vuelve a un
Luxy anterior con un nivel nuevo guardado, la configuración no abre hasta
quitarlo a mano (`D-111`).

Evidencia a devolver: de cada una de las cuatro llamadas, `reasoningSent`,
`reasoningVerdict`, `outputCap` y los segundos hasta la primera palabra; el
saldo al acabar; y, si alguna falla, el código y el cuerpo que enseña Luxy.
Con eso se sabe si `D-111` se queda como está.

## LA-063 — NanoGPT: pasarela de pago, proveedor HTTP en Conexiones

Estado: **`pending` — abierta el 2026-10-13. Pasos 1 y 2 hechos ese día a las
11:02 (hora local); el 3 y el 4 se hacen dentro de `LA-064`** (pasos 1 y 7),
con la versión reconstruida. Daniel cargó 5,00 $ de saldo en NanoGPT y pidió
dejarla instalada en Luxy (`PROVEEDORES-006`).

**14/10: primeras llamadas reales, y cambio de URL base.** Con la versión
anterior, `deepseek/deepseek-v4-flash-0731` contestó a las 10:38 en 3 s.
Desde las 10:42, `https://api.nano-gpt.com` devolvió 503 sin cuerpo a los
~37 s a todo, con cualquier modelo y también sin clave, desde este equipo y
desde otra red; `https://nano-gpt.com/api/v1` contestaba al instante. Daniel
cambió la URL base a `https://nano-gpt.com/api/v1` a las 11:10 y puso una
clave nueva: la anterior quedó escrita en la conversación con la IA al
pegar la ventana de PowerShell. **Falta confirmar que borró la anterior en
NanoGPT.** Con la URL nueva, el 0731 contestó en 1,3 s, sin razonar (cero
caracteres de razonamiento) y NanoGPT ya informa de los tokens, que por
`api.` salían a 0. Siguió una escena de rol adulto sin negarse y, a
petición directa, la narró de forma explícita, en español natural (11:27,
ya con la versión nueva: 2 s hasta la primera palabra, 8,6 s en total, 2.784
tokens de entrada y 1.161 de salida, sin razonar). Si `api.` vuelve, sigue
siendo la que NanoGPT recomienda para peticiones largas.

Motivo: es la primera pasarela de pago del expediente. Sirve DeepSeek y
afinados de rol por token, con contrato `chat completions`, y entra por
Proveedores HTTP sin tocar código. El detalle y lo que no está comprobado, en
`docs/PROVEEDORES-SEXTA-RONDA.md`.

1. Studio → Conexiones → Proveedores HTTP → «Añadir proveedor» →
   «Configurarlo a mano»:

   | Campo                 | Valor                             |
   | --------------------- | --------------------------------- |
   | Identificador         | `nanogpt`                         |
   | Nombre visible        | `NanoGPT`                         |
   | URL base              | `https://api.nano-gpt.com/api/v1` |
   | Modelo predeterminado | `TheDrummer/Cydonia-24B-v4.3`     |
   | Máximo de tokens      | `4096`                            |
   | Presupuesto diario    | `0`                               |

   Temperatura, penalizaciones y razonamiento, vacíos. «Proveedor activo» y
   «Respuesta en streaming», marcados. **Va en Proveedores HTTP, no como
   conexión**: una conexión sólo registra las familias del catálogo de fábrica
   y Cydonia no sería ejecutable.
2. La clave se crea en el panel de NanoGPT con el registro de peticiones
   apagado, y **la pega Daniel** en «Clave de API». No va en ningún archivo ni
   comando. Cambiar después la URL base borra la clave guardada.
3. Modelos → «A quién se le pregunta» = NanoGPT (proveedor HTTP) →
   «Actualizar modelos». Sólo trae el catálogo: **no valida la clave**, porque
   `/models` contesta 200 sin ella.
4. Primer turno, de Daniel: Privado → conversación desechable → Proveedor
   `nanogpt` → Modelo `TheDrummer/Cydonia-24B-v4.3` → un mensaje corto. Es la
   primera validación real de la clave, la URL y el cuerpo, y la primera
   llamada que gasta saldo.

Resultado esperado: una entrada `nanogpt` en `providers.http` de
`%APPDATA%\Luxy\config.json`, con la clave cifrada en `secrets.enc` bajo
`LUXY_HTTP_NANOGPT_API_KEY`, y el catálogo en
`%LOCALAPPDATA%\Luxy\catalog\http-nanogpt.json`.

Riesgo: el «Presupuesto diario» no frena nada en un proveedor HTTP (el coste
estimado es siempre 0); el único tope es el saldo prepagado, sin recarga
automática. Con ruta automática, los DeepSeek de NanoGPT pueden servirse por
proveedores que retienen los prompts; el único proveedor de Cydonia declara
que no. Y el catálogo incluye modelos de Anthropic y de OpenAI que Luxy no
filtra (su veto es por host): si usarlos por aquí choca con `D-003` lo decide
Daniel, y hasta entonces no se eligen.

Evidencia a devolver: si el primer turno responde, y en cuántos segundos. Si
falla, el código: 401 es la clave mal pegada, 402 el saldo, y con un 400 se
copia el cuerpo que enseña Luxy y no se reintenta.

## LA-062 — confirmar que la contraseña de la bóveda y la clave de recuperación están apuntadas fuera del ordenador

Estado: **`pending` — abierta el 2026-10-07. Va antes de estrenar el segundo
ordenador (`SEG-SYNC-001`, F2).** Daniel: «juraría que tengo la clave de la
bóveda apuntada por ahí, pero no estoy 100% seguro».

El otro ordenador sólo abre la bóveda con la contraseña o con la clave de
recuperación que Luxy enseñó una única vez al vincular la bóveda con la
cuenta, el 02/09. El servidor tampoco puede abrirla, y eso es a propósito
(`D-049`). Si se olvida la contraseña y no está la clave, la bóveda no se
puede abrir en ningún sitio, ni con la copia del servidor ni con la de
`LA-049`.

1. Busca dónde las apuntaste y comprueba que la contraseña es la que usas hoy
   para abrir Privado.
2. Si la clave de recuperación no aparece, díselo a Claude: hoy Luxy no puede
   generar una nueva, y habría que añadirlo antes del segundo ordenador.

## LA-061 — iniciar sesión en Wrangler para que Claude pueda desplegar el gateway

Estado: **`done` — 2026-10-06.** Daniel inició sesión, y Claude lo comprobó
con `wrangler whoami`: «You are logged in with an OAuth Token». Daniel autorizó
a Claude a desplegar el gateway y a migrar para `SEG-SYNC-001`. Pero `wrangler whoami` da
«Not logged in. Your auth token has expired and could not be refreshed», y
Claude no puede autenticarse por Daniel.

1. En PowerShell, desde la raíz del repositorio (`npx` no funciona con la
   política de ejecución de este equipo; el atajo `.cmd` sí):

   ```
   node_modules\.bin\wrangler.cmd login
   ```

   Se abre el navegador de Cloudflare. Autoriza, y **no cierres la ventana de
   PowerShell** hasta que diga que ha terminado: recibe la vuelta del
   navegador en `localhost`.
2. Comprobarlo:

   ```
   node_modules\.bin\wrangler.cmd whoami
   ```

   Tiene que salir tu cuenta, no «Not logged in».

## LA-059 — volver a iniciar sesión en el Claude Code de la consola

Estado: **`done` — 2026-10-06 08:30 (hora local).** Daniel inició sesión y
Claude lo comprobó con `claude auth status --json`: `loggedIn:true` y
`authMethod` `claude.ai`, también con el entorno restringido con el que Luxy
lanza el CLI. Lo que queda de `INV-FONDO-001` es el arreglo del código.

El `claude` de la consola, que es el que usa Luxy para apuntar las promesas,
catalogar las escenas y reescribir la memoria del enganche, **perdió la sesión
el 28/09** y desde entonces falla en cada llamada. Tiene su sesión aparte de la
app de escritorio de Claude, así que la app funcionando no prueba nada. Un
agente no puede arreglarlo: hay que autenticarse.

1. Abrir PowerShell y ejecutar:

   ```
   claude auth login
   ```

   Se abre el navegador para entrar en la cuenta. Al autorizar, el navegador
   vuelve a `localhost:<puerto>/callback`, que es la propia consola esperando,
   y ésta termina sola. **No cierres la ventana de PowerShell hasta que
   acabe**: es la que recibe esa vuelta. Sólo si el navegador no puede volver,
   la página enseña un código para pegarlo en `Paste code here if prompted >`.

   Lo que pasó el 06/10: Claude lanzó el inicio de sesión desde su propia
   consola y lo paró al ver ese aviso, creyendo que hacía falta pegar un
   código. Daniel autorizó después en la pestaña que se había abierto, y el
   navegador dio `ERR_CONNECTION_REFUSED` en `localhost:64278`, porque ya no
   había nadie escuchando. El código de esa dirección sólo sirve una vez y
   para el proceso que lo pidió, que ya no existe: no hay que cambiar nada.
2. Comprobarlo:

   ```
   claude auth status
   ```

   Tiene que decir que hay sesión (`loggedIn` a `true`). Si sigue en `false`,
   no sigas y avisa.
3. No hace falta tocar Luxy. Cuando entre el arreglo de `INV-FONDO-001`, el
   carril se recuperará solo en unos minutos y reintentará lo que quedó
   marcado como negativa falsa.

Mientras tanto, la alternativa es elegir **Codex** en el selector «Quien hace
el trabajo de fondo» de Privado: según su propio estado local, Codex sí tiene
sesión. No se ha probado con la bóveda.

## LA-060 — borrar las 153 copias en claro del trabajo de fondo

Estado: **`pending` — abierta el 2026-10-05. Privacidad. El 06/10, a petición
de Daniel, Claude movió la carpeta a la Papelera de reciclaje** (153 archivos,
`Test-Path` en `False`), junto con 5 carpetas de pruebas de los agentes
(textos inventados, 3 archivos). **En la papelera siguen legibles.** Falta
lo único que un agente no hace: vaciarla, o borrar desde ella sólo esas
carpetas. Los pasos de abajo eran para borrarlas directamente y ya no hacen
falta.

Hasta el 29/09, cada llamada de Luxy al `claude` de la consola dejaba una copia
de la conversación en la carpeta de historial de Claude Code, **sin cifrar**.
Esas llamadas llevaban dentro contenido de la bóveda: las conversaciones que se
le pasaban para apuntar promesas o catalogar escenas. Desde `a45953b` ya no se
guarda nada (`--no-session-persistence`), pero lo de antes sigue ahí: **153
archivos, 21 MB, del 05/09 al 29/09**, todos de llamadas no interactivas hechas
desde la carpeta `Luxy test`. Sólo se comprobaron sus metadatos, no su
contenido. Un agente no los borra por regla: borrar es cosa de Daniel.

1. Cerrar cualquier consola de Claude Code abierta en la carpeta `Luxy test`, si
   hay alguna.
2. En PowerShell:

   ```
   Remove-Item -Recurse -Force "$env:USERPROFILE\.claude\projects\C--Users-oscar-Desktop-Daniel-Luxy-test"
   ```

   Borra sólo el historial de esa carpeta, no el de este repositorio ni el de
   otros proyectos.
3. Comprobar que ya no existe:

   ```
   Test-Path "$env:USERPROFILE\.claude\projects\C--Users-oscar-Desktop-Daniel-Luxy-test"
   ```

   Tiene que decir `False`.

## LA-049 — copia de seguridad de la bóveda, a mano

Estado: **`done` — 2026-10-07, hecha por Daniel** con Luxy cerrada. Claude no
ha visto la copia. En ese momento la carpeta `vault` tenía 126 archivos y
unos 10 MB. Abierta el 2026-09-25. Hay que repetirla antes de cada cambio
grande (el primer despliegue de F2 y el segundo ordenador).

La bóveda —Lía, las 22 conversaciones, las 70 imágenes y sus fichas de memoria—
existe sólo en el disco de este ordenador, y la sincronización no serviría de copia
(`SEG-SYNC-001`). Son unos 9 MB en 114 archivos, casi todo cifrado.

1. Cerrar Luxy **del todo**: la X no la cierra, la manda al icono junto al reloj.
   Salir desde ahí.
2. Windows + R, escribir `%APPDATA%\Luxy` e Intro.
3. En un disco externo, una carpeta con la fecha, por ejemplo
   `Luxy copia 2026-09-25`.
4. Copiar dentro **la carpeta `vault` y el archivo `vault.json`**. Sólo esos dos:
   `config.json` lleva el token de la máquina y `secrets.enc` está atado a este
   Windows, y ninguno sirve para abrir la bóveda en otro equipo.
5. Comprobar con Propiedades que la copia tiene **114 archivos y unos 9 MB**.
6. Tener la contraseña de la bóveda y la clave de recuperación apuntadas **fuera**
   de este ordenador. Sin ellas la copia no se abre.

Si se sube además a la nube: `vault.json` lleva el correo sin cifrar y la llave
maestra protegida sólo por la contraseña, y `memory-excluded.json` va sin cifrar a
propósito (sólo lleva identificadores). Repetir de vez en cuando.

## LA-050 — probar la variedad de Lía

Estado: **`pending` — abierta el 2026-09-25.** Detalle en `F33-VARIEDAD-001` y
`D-102`.

1. Reconstruir y abrir Luxy.
2. **Averiguar en qué modelo está Lía.** El registro dice que el 25/09, tras un
   fallo de V4-Flash a las 08:47, los 16 turnos siguientes fueron con
   **DeepSeek-V4-Pro**. El ajuste de temperatura es por modelo: si se pone en el
   otro, no le llega.
3. **Primero sólo la casilla**, en la ficha de Lía: «Pedirle que varíe la forma y
   ponga su parte». Sin tocar la temperatura.
4. Hablar con ella en tandas de **8 mensajes o más**, y no contar los 4 primeros
   de cada tanda: cada respuesta sigue viajando literal los cuatro mensajes
   siguientes.
5. **Leer las respuestas**, que es lo que manda: si siguen el mismo orden, si
   decide cuando se le cede la decisión, si aporta algo suyo. La línea «copia de sus
   respuestas» de `studio.log` sólo ve copias palabra por palabra.
6. Después, y sólo después: Conexiones → la pasarela → «Muestreo por modelo» →
   Añadir modelo, con el nombre exacto, y `1,3` en Temperatura. Comprobar en
   `luxy.log` que la línea «llamada al proveedor» lleva `temperature: 1.3`.

## LA-051 — confirmar el fallo de fechas de la sincronización (opcional)

Estado: **`pending` — abierta el 2026-09-25. Sólo lectura.**

Panel de Supabase → SQL Editor → `select to_json(now());` → Run. Si termina en
`+00:00`, la sincronización de hoy falla seguro en la primera conversación
(`SEG-SYNC-001`, fallo 1). Si termina en `Z`, ese fallo no existe y quedan los
otros dos.

## LA-052 — probar el enganche y el resumen de Lía, primero con una conversación desechable

Estado: **`pending` — abierta el 2026-09-25.** Es de Daniel, no de un agente: hasta
hacerlo, nada del enganche está «verificado» (`D-093`). Requiere reconstruir Studio
con los cambios de `F33-ENGANCHE-LOCAL-001` y `F33-RECUERDO-001`. **Antes,
`LA-049`** (la copia a mano): desde `D-108`, enganchar una conversación con
memoria lanza sola su reescritura con Claude o Codex y escribe un archivo nuevo
en la bóveda (`vault/memory-relink.json`).

**Con una conversación desechable** (una nueva sin personaje, dos o tres mensajes):

1. En Privado, abrirla. El título dice «Conversación privada · sin personaje» y el
   selector «Personaje», junto a Proveedor, dice «Nadie».
2. Pulsar «Enganchar a un personaje» (arriba) o elegir a Lía en el selector. Sale
   la confirmación; leerla: tiene que decir que solo vale en este equipo y cómo se
   deshace. Pulsar «Enganchar a Lía».
3. Comprobar: el título pasa a «· Lía», la conversación sale en su grupo de la
   lista, bajo los mensajes de antes hay una línea «Enganchada a Lía el …», y el
   selector dice «Enganchada a Lía el …. El enganche se guarda solo en este
   ordenador…» con «Soltar» (antes «Solo en este equipo», cambiado por `D-108`).
4. Escribir un mensaje. La respuesta sale firmada «Lía», y desde `D-108` también
   las de antes del enganche (antes decían «Respuesta»).
5. En `studio.log`, la línea «prompt privado compuesto» de ese turno: `recientes`
   tiene que ser `null` (casilla apagada).
6. Pulsar «Soltar» y confirmar. El título vuelve a «· sin personaje».

**La memoria de otras (casilla apagada por defecto):** en la ficha de Lía, dentro de
«Generar imagen o vídeo», encender «Pasarle la memoria de sus dos últimas
conversaciones» (antes «Pasarle un resumen corto…» y, antes aún, «Recordar sus
dos últimas conversaciones»; desde el 28/09 le llega la memoria entera, ver
`LA-056`).
Escribir en OTRA conversación de Lía y mirar en `studio.log`, en «prompt privado
compuesto», el objeto `recientes`. `conversaciones` cuenta solo las que tienen
memoria usable: las que no la tienen (ni memoria sellada ni una ficha de «Memoria
de lo ya hablado» aprobada y al día) van a `sinMemoria` y **no se sustituyen**
por otra. Así que `conversaciones: 0` con `sinMemoria: 2` es lo diseñado, no un
fallo: quiere decir que a sus dos más recientes les falta memoria. Avisar si
sale `recientesError: true` o `sinIndice: true` a menudo. `fuera` dice cuántos
caracteres quitó la salvaguarda (con la memoria entera, lo esperado es 0).

**La 3657a284**, la que empezó sin personaje, no se engancha aquí: se hace al
final de `LA-057`, que prueba antes la reescritura de su memoria con una
desechable (corregido el 29/09: aquí se pedía engancharla sin `LA-049` ni la
prueba de la reescritura).

**Qué no hace todavía:** no llega al otro ordenador («Sincronizar» no lo sube) y no
se puede soltar ni cambiar una conversación que ya tenía personaje antes de este
cambio.

**La ficha editada (segunda ronda del 28/09):** cambiar algo pequeño de la ficha
de Lía, escribir en una conversación suya YA empezada y comprobar en la línea
«El modelo sabe que es:» de «Instrucciones de la conversación» que sale la
ficha nueva. Ya no hace falta pulsar «Usar». Antes de enviar, esa misma línea
tiene que avisar «Has cambiado su ficha: desde tu próximo mensaje le llega la
nueva…» (cuarta ronda del 28/09).

**Un caso que conviene probar (corregido el 28/09):** en una conversación NUEVA,
elegir a Lía y enviar con un proveedor que falle. El mensaje vuelve al cuadro, el
título sigue siendo «Conversación privada · Lía» y, al reenviarlo, la
conversación nace con ella.

## LA-053 — comprobar que la bóveda se cierra sola, con Win+L y con la X

Estado: **`pending` — abierta el 2026-09-25.** Es de Daniel: hasta hacerlo, nada
de `SEG-BOVEDA-001` está «verificado» (`D-093`, `D-106`). Requiere reconstruir
Studio con los cambios de ese bloque.

**Lo que va a notar:** leer sin tocar el ratón ni el teclado durante el tiempo del
ajuste cierra la bóveda, y trabajar en otra sección de Studio no la mantiene
abierta. Es lo que dice el ajuste; hasta hoy no pasaba por el fallo.

1. **La cuenta atrás.** Abrir la bóveda y quedarse en Privado. El tiempo está en
   el panel «Bóveda abierta», **abajo del todo** de Privado: bajar hasta él antes
   de empezar, apuntar el tiempo y no tocar nada dos minutos: tiene que **bajar**.
   Mover el ratón por encima de la ventana, que tiene que estar activa (con un
   clic basta): vuelve al tiempo completo en unos segundos. El aviso sale como
   mucho cada 20 s, y con la ventana sin el foco no cuenta (ni gasta esos 20 s).
2. **Esperando una respuesta.** Enviar un mensaje a Lía y no tocar nada: mientras
   contesta, la cuenta atrás se queda en el tiempo completo y no baja.
3. **Win+L.** Con la bóveda abierta y nada enviándose, pulsar Win+L, volver a
   entrar en Windows y mirar Privado: tiene que estar cerrada con el aviso «La
   bóveda se cerró al bloquear Windows.». **Si sigue abierta, Windows no le está
   avisando a Luxy**, y hay que decirlo: es lo único de este cambio que no se ha
   podido probar fuera de su equipo.
4. **La X.** Con la bóveda abierta, cerrar la ventana con la X, volver a abrirla
   desde el icono junto al reloj: cerrada, con «La bóveda se cerró al cerrar la
   ventana.».
5. **El registro.** En Registros o en `studio.log`, buscar «boveda abierta» y
   «boveda cerrada». Cada cierre lleva `motivo` y `derivaciones`. La frase antigua,
   «boveda bloqueada por inactividad», ya no sale. Si con la pantalla quieta sale un
   cierre por `inactividad` con `derivaciones` de cientos, algo sigue leyendo la
   bóveda solo, y conviene decirlo.

**Opcional:** Win+L justo después de enviar un mensaje. La bóveda espera a que la
respuesta se guarde (como mucho 10 minutos) y entonces se cierra; si se vuelve
antes, no se cierra. En `studio.log`, «cierre de la boveda aplazado» con
`envios: 1` e `imagenesDelTurno: 0`. **Solo un envío lo aplaza**: con una imagen
generándose desde el panel, Win+L cierra en el acto, y lo mismo con una imagen
del turno de **AI Horde**, que no cobra (octava ronda). Si el turno pidió una
imagen al proveedor de **pago**, la espera sigue hasta que esa imagen termina,
porque ya está pagada, y entonces cierra. Esa espera dura como mucho 15 minutos **contados desde que Luxy
ve ese tramo**: desde que el texto se guarda si pulsaste Win+L antes, o desde
Win+L si lo pulsaste con el texto ya guardado y la imagen generándose (la línea
lleva entonces `envios: 0` e `imagenesDelTurno: 1`). Así que, desde que el texto
se guardó, pueden pasar hasta 35 minutos hasta el cierre —el tope de cualquier
espera—, y **no es un fallo** (corregido el 29/09: aquí decía «15 minutos desde
el texto» y después «casi 30»). Pasado ese tope
cierra, pero la imagen no se cancela: si termina con la bóveda cerrada se pierde,
y el aviso lo dice («la respuesta está guardada, pero la imagen se ha perdido»);
si ya la has vuelto a abrir, se guarda, y mientras tanto la pantalla sigue en
«Esperando respuesta…» (corregido el 28/09: antes cerraba en cuanto el texto se
guardaba y tiraba la imagen). Si prefiere que Win+L cierre
siempre en el acto aunque se pierda esa respuesta, es cambiar una constante
(`D-106`).

## LA-054 — probar las promesas de vez en cuando, midiendo antes

Estado: **`pending` — abierta el 2026-09-28.** Es de Daniel: hasta hacerlo, nada de
`F33-PROMESAS-001` está «verificado» (`D-093`, `D-104`). Requiere reconstruir
Studio. **Con `LA-045` abierto, el tope parecerá no hacer nada**: la guarda de
desfase calla casi todas las notas antes de que el tope las vea.

1. **Primero, con la casilla APAGADA.** Hablar con Lía en tandas de **8 mensajes o
   más**, sin contar los 4 primeros de cada tanda. En `studio.log`, en cada línea
   «prompt privado compuesto», mirar `pendientes.sacadasPorElla`. Es la línea
   base, y **alta no quiere decir que la nota vaya a ser falsa**: con la casilla
   apagada ella saca una promesa en casi cada respuesta, que es justo la queja,
   así que una cifra alta aquí es mayormente cierta (corregido en la segunda
   ronda del 28/09; antes decía lo contrario). Solo dice cuántos turnos habrá
   que leer en el paso 4.
2. **Después, encenderla**: en la ficha de Lía, dentro de «Generar imagen o
   vídeo», «Sacar los pendientes solo de vez en cuando». Mismas tandas.
3. Mirar en cada «prompt privado compuesto»: `pendientesEsporadicos: true`;
   `pendientes.topeCerrado` en tres de cada cuatro mensajes; `retenidasPorTope`
   mayor que 0 cuando el tope actuó; y `notaYaSalio` solo después de que ella
   sacara una. Si ella usa cada apertura, **la nota viaja en 3 de cada 4
   mensajes**: «casi siempre» es lo esperado cuando funciona, no ruido. Y
   `ecoOtras.enNotas` > 0 con «Pasarle la memoria de sus dos últimas
   conversaciones» encendida quiere decir que alguna promesa viaja por la memoria de otra
   conversación, sin tope.
4. **Leer las respuestas**, que es lo que manda: si deja de repetir la misma
   promesa y si, cuando la escena la trae, todavía la saca. La nota es falsa
   solo si viajó y la respuesta anterior NO había sacado ninguna promesa.
5. No cambiar a la vez «Pedirle que varíe la forma», la temperatura ni «Pasarle
   la memoria de sus dos últimas conversaciones»: las tres cambian lo que se
   mide. **Ojo**: el 28/09 cambió lo que lleva esa casilla (la memoria entera, no
   un resumen corto) sin cambiar el ajuste; si ya se había empezado a medir con
   ella encendida, los turnos de antes y de después se separan por
   `recientes.formato` (sin el campo, la versión corta; `2`, la entera). **Tampoco editar la ficha de Lía ni escribir o aprobar una ficha de
   «Memoria de lo ya hablado» entre los dos brazos**: la ficha editada entra en la
   conversación desde el mensaje siguiente y la retroactiva cambia `ecoMemoria`,
   sin que ningún ajuste lo registre (`D-104`, tercera ronda; revisión del 28/09).
6. **Cuánto pesan las citas largas.** Tras pulsar «Comprobar la memoria», la
   línea «Ya salió» dice cuántas veces ella sacó un pendiente y cuántas de esas
   lo dijeron lo bastante claro para la nota, y aparte las de citas largas.
   **Esa segunda cifra es una COTA SUPERIOR, no «cuántas habrían llevado la
   nota»**: solo aplica la regla de las raíces (`clearlyRaises`) y no las demás
   condiciones de `raisedByHer` —que la nota venga de fuera de la ventana, que
   él no la haya retomado, que su mensaje de ahora no la toque, la frontera de la
   apertura anterior—, así que la nota llega a menos. Si muchas de las suyas son
   largas y casi ninguna pasa ni siquiera esta cota, la nota no le va a llegar en
   esas: decírselo a Claude antes de ajustar nada (`D-104`, cuarta y quinta
   ronda; corregido el 28/09).

## LA-055 — probar si se puede apagar el razonamiento de Qwen3.8-27B

Estado: **`pending` — abierta el 2026-09-28.** Es de Daniel. Hasta hacerlo, nada
de `F34-RAZONAMIENTO-001` está «verificado» (`D-093`, `D-107`): no se sabe si la
pasarela deja pasar el campo. Requiere reconstruir Studio.

1. En Conexiones, en la conexión de la pasarela, «Muestreo por modelo» →
   «Añadir modelo» → `Qwen3.8-27B`. En «Razonamiento», «Sin razonar: contesta
   directamente». **No toques la temperatura en la misma prueba** (`D-102`).
2. Habla con Lía con ese modelo en tandas de **ocho mensajes o más**.
3. En **Registros** (en la barra lateral; corregido el 29/09, aquí decía
   «Sistema», que no existe), en cada línea «llamada al proveedor» de ese
   modelo, mira:
   - `reasoningSent`: debe decir `enable_thinking+chat_template_kwargs`;
   - `reasoningVerdict` y `charsPerOutput`. **Funciona** si sale `not_seen` con
     `charsPerOutput` de 2,8 o más y `firstTokenMs` en segundos (hoy: mediana
     0,76 y la primera palabra entre 36 y 327 s). Un `<think>` vacío dentro del
     texto ya no cuenta como razonamiento, así que no te dará `visible`;
   - si sigue `hidden` (probablemente razonó sin enseñarlo: es una deducción
     del cociente, no algo que diga el proveedor), la pasarela o el motor
     ignoran el campo;
   - los otros veredictos: `visible`, llegó razonamiento a la vista, aunque
     además se cuenten tokens; `counted`, el proveedor dice que razonó —cuánto,
     en `reasoningTokensReported`— y no llegó nada a la vista, es decir, razonó
     sin enseñarlo (desde el 29/09 se mira primero lo visible). Con «Sin
     razonar», un `counted` de pocos tokens no se sabe qué quiere decir: apunta
     la cifra y avisa; `unclear`, no se puede decir, y
     es lo que sale en una vuelta que solo pide una herramienta o en una
     respuesta de menos de 64 tokens (octava ronda); `no_data`, faltó el
     consumo para medirlo. `reasoningSent: not_sent` es que no viajó nada;
   - Registros solo carga las últimas líneas: mira nada más enviar, con
     «Actualizar»;
   - si aparece un `http_error`, un servidor rechaza una de las dos formas: vuelve
     a «Lo que traiga el modelo» y avisa;
   - si `reasoningField` dice `reasoning`, la pasarela nunca lo ocultaba: era Luxy
     la que no leía ese campo.
4. Después, si quieres, `DeepSeek-V4-Flash` con «Sin razonar» **y** la temperatura
   a 1,3: DeepSeek ignora la temperatura cuando razona, y así la de `D-102` mide
   algo que de verdad llega.

## LA-056 — probar que a Lía le llega la memoria entera de sus dos últimas conversaciones

Estado: **`pending` — abierta el 2026-09-28.** Es de Daniel: hasta hacerlo, nada de
`F33-RECUERDO-ENTERO-001` está «verificado» (`D-093`, `D-105` quinta ronda).
Requiere reconstruir Studio (ha cambiado `packages/shared`).

1. En la ficha de Lía, dentro de «Generar imagen o vídeo», la casilla se llama
   ahora «Pasarle la memoria de sus dos últimas conversaciones». Encendida, su pie
   dice que le llega entera la memoria apuntada, sin los mensajes, sin el plan y
   sin las preguntas en el aire.
2. Hablar con Lía en una conversación suya en una tanda de **8 mensajes o más**.
3. En `studio.log`, en cada «prompt privado compuesto»:
   - `recientes.formato: 2`, y `hechos`, `decisiones` y `lecciones` con lo que
     viajó; `fuera` y `recortadas` a 0 (la salvaguarda no debería saltar);
   - `huecos` > 0 solo si alguna viajó desde una ficha con tramos sin resumir;
   - `cortadasAlGuardar` y `memoriaCortadasAlGuardar`: cuántos textos guardados
     acababan a media palabra y se le presentaron arreglados;
   - en `bloques`, el tamaño de «recientes Nc» y de «memoria Nc». **Si «memoria»
     crece de golpe tras encender la casilla**, la memoria de esta conversación
     puede estar absorbiendo la de las otras: avisar.
4. En «turno privado terminado», `ecoRecientes` y `ecoRecientesControl`. Con tres
   conversaciones o más de Lía debería decir `medido`; `sin-tercera`,
   `sin-memoria` y `error` dicen por qué no hay control, y `sin-medida` que ese
   turno no guardó memoria nueva o no viajó ninguna frase. Con la casilla
   apagada, `ecoRecientesControl` no sale. **Se lee por tandas**, no turno a
   turno: `control.enviadas.sinApoyo` frente a `control.control.sinApoyo`. Si lo
   primero es claramente mayor en varias tandas, está copiando de las otras. Lo
   que la tercera comparte con las que viajaron (un apodo, un sitio de siempre)
   se quita de los dos lados y se cuenta en `excluidas` y `excluidasEnviadas`
   (corregido el 29/09: antes solo se quitaba del control, y eso inflaba lo
   enviado). Las mediciones de antes del 29/09 no se comparan con las de
   después.
   **Aviso, 29/09: esta comparación con el control todavía NO es fiable.** La
   última revisión encontró que el control detecta menos solapamientos de los
   que debería, porque exige casar también con los nombres, y que una frase
   corta con un nombre («Trabaja con Daniel») aún puede contar como copiada. Las
   dos cifras de este paso pueden salir movidas en cualquier sentido. Hasta que
   se arregle, **no decidas nada por este paso**: manda el 5.
5. **Leer las respuestas**, que es lo que manda: si se acuerda de lo de las otras
   conversaciones como de otro momento, si toma por actual la ropa, el sitio o la
   hora de entonces, y si mantiene cómo la llama él.
6. No cambiar a la vez las otras casillas de Lía ni la temperatura (`LA-054`).

## LA-057 — probar que una conversación enganchada queda como una empezada con Lía

Estado: **`pending` — abierta el 2026-09-29.** Es de Daniel: hasta hacerlo, nada de
`F33-IGUAL-001` está «verificado» (`D-093`, `D-108`). Requiere reconstruir Studio
(han cambiado `packages/shared` y main). **Antes, `LA-049`** (la copia a mano): esto
escribe un archivo nuevo en la bóveda.

**Primero con una conversación desechable** que tenga memoria: una nueva sin
personaje, con cinco o seis mensajes en los que el modelo hable de sí mismo con
otro nombre o como «una IA».

1. Engancharla a Lía leyendo la confirmación. Tiene que decir: que su memoria se
   escribió sin la ficha y se va a reescribir con Claude o Codex y tu sesión; que
   si quita o recorta más de dos entradas, o más de la mitad, o deja el resumen o
   el resto en menos de la mitad, o cambia la mayor parte de las palabras del
   resumen, no se aplica, y que con una o dos sí; que lo que añada también se
   aplica; que los últimos mensajes de aquí le siguen llegando tal cual y que
   aun después pueden volver trozos de ellos cuando algo le recuerde un momento
   de entonces; y que el enganche se guarda solo en este ordenador. Con los
   límites en cifras: «más de un 20 % (el resumen, perdiendo más de 60
   caracteres; el resto, más de 120)», y que en «Lo que recuerda» verás cuántas
   entradas dejó igual, corrigió, quitó o añadió. Si la conversación no tiene
   memoria propia pero sí una ficha de «Memoria de lo ya hablado» o un índice,
   tiene que decir si eso le llega ahora —el índice siempre; la ficha, solo
   aprobada, de la versión actual y al día— y que, si viaja, la memoria que
   guarde esa respuesta se reescribirá con su ficha. Con una ficha sin aprobar
   tiene que decir que ahora no le llega (corregido el 29/09: antes lo afirmaba
   siempre). En ese caso, en «Lo que recuerda» la fila no sale como pendiente
   al enganchar: pasa a pendiente cuando un mensaje usa de verdad esa ficha o
   ese índice.
2. Nada más enganchar: su foto de perfil ya está entre las imágenes de la
   conversación, y **todas** las respuestas de antes dicen «Lía», no «Respuesta»
   (salvo las que se escribieron con la ficha de OTRO personaje, que dicen
   «Respuesta»; octava ronda).
   Bajo los mensajes de antes, la línea «Enganchada a Lía el …», sin más. La pista
   del selector dice «Enganchada a Lía el …. El enganche se guarda solo en este
   ordenador…». Avisar si esa frase sigue sin entenderse.
3. Esperar uno o dos minutos (va en la misma cola que la relectura de pendientes) y abrir
   «Lo que recuerda». En la fila de esa conversación: «Reescrita con su ficha por
   …» con las cifras —también las entradas añadidas y si cambió el resumen—,
   «Ver la de antes» y «Volver a la de antes». Si pulsas «Reescribir con su
   ficha», el botón pasa a «Reescribiendo…» y debajo sale en qué acabó, también
   cuando no sale nada. Leer las dos: la
   reescrita tiene que decir «Lía» donde antes decía otra cosa y **conservar lo que
   pasó**. Si falta algo que importaba, avisar: los umbrales son criterios, no
   medidas.
4. En `studio.log`, la línea «memoria reescrita con su ficha»: `resultado`,
   `proveedor`, `quitadas`, `recortadas` y los caracteres antes y después. Si sale
   `refused`, probar con el otro CLI en «Quién hace el trabajo de fondo» y pulsar
   «Reescribir con su ficha».
5. Escribir un mensaje. En «prompt privado compuesto», `memoriaReescrita: true`. La
   fila pasa a «ya en uso» y, cuando una respuesta guarde memoria nueva, a «la
   memoria de ahora ya se escribió a partir de ella».
6. Probar «Volver a la de antes» en otra desechable antes de escribir: el siguiente
   mensaje lleva `memoriaReescrita: false`.
7. Pedirle «pásame tu foto de perfil»: tiene que ser el avatar, no una imagen
   generada.

**Después, la 3657a284** (la que empezó sin personaje), si lo anterior salió bien.

**Qué no hace:** no llega a otro ordenador («Sincronizar» no sube ni el enganche ni
la reescrita, y hoy no sirve de copia de nada, `SEG-SYNC-001`); los últimos ocho
mensajes le siguen llegando tal cual hasta que cuatro mensajes nuevos los dejan
atrás, y aun después pueden volver transcritos como recuerdos, aquí y en sus
otras conversaciones; y volver a la de antes solo se puede hasta que un mensaje
guarde memoria nueva. A sus otras conversaciones la reescrita les llega en
cuanto está lista (octava ronda; antes, solo cuando ya la había usado un
mensaje de esta), y desde entonces la fila dice «ya en uso».

**Otra comprobación (octava ronda):** si una reescritura se queda en «pendiente»
—por ejemplo, pulsando Win+L justo después de enganchar—, al volver y escribir en
**otra** conversación de Privado tiene que intentarse sola: en `studio.log`, una
línea «memoria reescrita con su ficha» poco después de ese envío.

**«Borrar su memoria» en una enganchada (décima ronda):** en otra desechable
enganchada con la reescrita ya lista, pulsar «Borrar su memoria». La
confirmación dice que también se borra la versión reescrita. Después, en «Lo que
recuerda», la fila ya no enseña la reescrita.

## LA-058 — probar las tres casillas de Lía y el razonamiento, de una en una

Estado: **`pending` — abierta el 2026-09-29.** Es de Daniel: hasta hacerlo, nada
de esto está «verificado» (`D-093`). Sirve para saber **qué cambio hizo qué**:
si se encienden varias cosas a la vez, no hay forma de saber cuál cambió a Lía.
Pone en un solo orden lo que piden por separado `LA-050`, `LA-054`, `LA-056` y
`LA-055`; el detalle de qué mirar en cada una sigue allí.

**Antes de empezar**

1. `LA-049`, la copia de la bóveda a mano.
2. Reconstruir y abrir Luxy. Lo de hoy no está en ningún commit: se abre desde
   esta carpeta tal como está.
3. Mirar con qué modelo habla Lía y **no cambiarlo en toda la prueba**. El 25/09
   era DeepSeek-V4-Pro, según el registro.
4. **No tocar la temperatura** en toda la prueba.
5. Las tres casillas están en la fila de Lía de la lista de personajes, dentro de
   «Generar imagen o vídeo». Al empezar, **las tres apagadas**.
6. En cada paso, apuntar la hora a la que empieza y acaba la tanda. `studio.log`
   y `luxy.log` van en hora UTC: en verano, dos horas menos que el reloj de
   Windows.

**Cómo es cada tanda:** en una conversación de Lía, 8 mensajes o más, y los 4
primeros no cuentan, porque cada respuesta sigue llegándole tal cual durante los
cuatro mensajes siguientes. **Lo que manda es leer las respuestas**; las cifras
del registro ayudan a entender por qué. Cada paso se compara con la tanda
justo anterior.

**Paso 0 — todo apagado.** Una tanda para tener con qué comparar. Apunta cómo
está Lía: si repite frases o el mismo orden, si saca una promesa en casi cada
respuesta y si se acuerda de lo de otras conversaciones.

**Paso 1 — «Pedirle que varíe la forma y ponga su parte».** Enciende solo esta.
Una tanda. Mira si cambia el orden de sus respuestas, si decide cuando le cedes
la decisión y si aporta algo suyo (`LA-050`). Antes del paso siguiente, decide
si la dejas encendida o apagada, y ya no la toques.

**Paso 2 — «Sacar los pendientes solo de vez en cuando».** Solo si `LA-045` ya
está hecha: si no, esta casilla parecerá no hacer nada. Enciende solo esta. Una
tanda. Mira si deja de repetir la misma promesa y si, cuando la escena la trae,
la sigue sacando. En `studio.log`, en cada «prompt privado compuesto»,
`pendientesEsporadicos: true` y `pendientes.topeCerrado` en tres de cada cuatro
mensajes (`LA-054`). Decide si la dejas encendida y ya no la toques.

**Paso 3 — «Pasarle la memoria de sus dos últimas conversaciones».** Enciende
solo esta, y escribe en una conversación de Lía que tenga al menos otras dos con
memoria. Una tanda. Mira si se acuerda de lo de las otras como de otro momento,
si toma por actual la ropa, el sitio o la hora de entonces, y si mantiene cómo
la llamas. En «prompt privado compuesto», `recientes.formato: 2` y
`conversaciones` en 1 o 2 (`LA-056`). **Ojo:** la cifra que compara con una
tercera conversación (`ecoRecientes`, el control) tiene un fallo conocido sin
arreglar, así que de ese número no saques nada todavía: lee las respuestas.

**Paso 4 — el razonamiento, lo último**, porque cambia cómo piensa el modelo en
todas las respuestas. En Conexiones, en la conexión de la pasarela, «Muestreo
por modelo», el modelo de Lía (o «Añadir modelo» con su nombre exacto), campo
«Razonamiento». Si sale apagado, ese modelo no tiene regla y no se le puede
cambiar: haz entonces `LA-055` aparte, con Qwen3.8-27B. Si sale, elige una
opción y haz una tanda. Mira si contesta antes y si cambia su forma. En
Registros, con «Actualizar», cada línea «llamada al proveedor»:
`reasoningSent` dice qué se envió (`not_sent` es que no se envió nada) y
`reasoningVerdict` si razonó —`visible`, razonó y se ve; `counted`, el
proveedor dice que razonó sin enseñarlo; `not_seen`, no se vio razonamiento;
`hidden`, probablemente razonó sin enseñarlo, que es una deducción; `unclear` y
`no_data`, que no se puede decir—. Si sale un error, vuelve a «Lo que traiga el
modelo» y avisa. Con DeepSeek solo se ofrece «Sin razonar», y por la pasarela
casi nunca razonaba ya: es normal no notar nada.

**Al terminar**, dile a Claude qué dejaste encendido y las horas de cada tanda.
Esta prueba no toca el enganche (`LA-057`) ni el cierre de la bóveda
(`LA-053`).

## LA-048 — comprobaciones de pantalla pendientes: F28, F29-POSTURA-001 y F30

Estado: **`pending` — anotada el 2026-09-23.** Es un índice, no una acción nueva.

Las comprobaciones de pantalla de las últimas tres tandas estaban escritas **sólo
dentro de `CURRENT-TASK.md`**, repartidas en secciones «Lo que falta, y es de
Daniel» de bloques distintos. `AI-WORK-PROTOCOL.md` dice que las acciones de
Daniel van aquí, así que el archivo que él abriría para saber qué le toca era
justo el que no se lo decía. El detalle sigue en cada bloque; esto sólo dice que
existen.

- **F30-REPARTO-001** — reconstruir (`npm run build`, ha cambiado
  `packages/shared`), encender «Dibujar las escenas en las que salís los dos»,
  comprobar que un personaje guardado antes aparece **apagado**, mirar el panel
  antes de generar, y generar.
- **F29-POSTURA-001** — sus comprobaciones, en su bloque.
- **F28-PLAN-IMAGEN-001** — ver y corregir el prompt antes de generar. Nunca se
  ha visto en pantalla.

**Orden:** esto va DESPUÉS de `LA-045`, que es el bloqueo duro. Ninguna de las
tres es urgente; lo urgente era que estuvieran escritas donde se buscan.

## LA-047 — Bynara: router configurado en Conexiones, con su límite medido

Estado: **`informativa` — configurada en la máquina de Daniel, medida el
2026-09-23.**

Hay una conexión HTTP a **Bynara** (router de modelos, contrato
`chat completions`, sin código nuevo) dada de alta en Conexiones de Studio en el
ordenador de Daniel. **No aparecía en ningún archivo del repositorio**
—`grep -ri bynara` excluyendo `node_modules` y `.git`: cero resultados—, así que
se anota antes de que se pierda.

Lo medido el 2026-09-23 con llamadas reales:

- **plan gratuito, crédito 0.** La cuota es de **100.000.000 de tokens diarios**
  y se renueva a las **00:00 UTC**;
- **esa cuota NO cubre los modelos de pago**: devuelven **402**. El 402 es
  esperado, no una avería del `HttpApiProvider`. No lo depures como un fallo;
- de los gratuitos: `nex-n2.5-pro` tardó **70,7 s** en devolver 160 tokens;
  `nemotron-3.5-lightning-free`, **88,2 s**, gastando 1.304 tokens para 502
  caracteres —razona largo antes de escribir—; `union-alpha` devuelve **404**:
  ya no existe.

**Conclusión: quedan por medir contra lo que se usa hoy, y no están descartados.**

La primera versión de esta nota decía «no sirven para conversar» comparándolos con
«unos 12 s de DeepSeek». **Esa cifra era falsa y se ha retirado**: salía de la
captura del panel del propio router —otra plataforma sirviendo DeepSeek—, no de
una medición de la conexión que usa Daniel. Lo medido de verdad está en
`docs/DEEPSEEK-LLAMADAS-VACIAS.md:60,62`: **203 s de mediana** el día del
incidente, 61 s los días anteriores, y un histórico de 29 a 135 s.

Con esa línea base, 70-88 s **no es siete veces más lento: es comparable o mejor**.
Lo que queda pendiente no es descartarlos, es medirlos con un turno real de la
bóveda —prompt largo, historial— y ver si el español aguanta.

## LA-046 — PixAI: solicitud de acceso a la API oficial, cursada y esperando

Estado: **`esperando respuesta` — cursada por Daniel, anotada el 2026-09-23.** No
hay fecha comprometida y no hay nada que hacer mientras tanto.

**Por qué esto tiene que estar escrito:** `docs/PROVEEDORES-INVESTIGACION.md`
lista PixAI entre los descartados en imagen por moderación obligatoria
(«Sensitive content created using realistic models is not allowed», con revisión
de IA y cierre de cuenta), y ese documento se cierra diciendo que los descartados
lo están «justo para que no se reabran». Sin esta entrada, si llega una respuesta
afirmativa el siguiente agente la trata como vía cerrada y la tira.

**Qué implicaría el sí, para que nadie lo subestime.** PixAI sería un **tercer**
proveedor de imágenes, y eso **no es una conexión HTTP de Studio: es código**.
Pero NO por donde decía la primera versión de esta nota: `ProviderExecution` lo
implementan sólo los proveedores de TEXTO (`claude.ts`, `codex.ts`,
`http-provider.ts`). Los de imagen son la unión `VAULT_IMAGE_PROVIDERS` de
`packages/shared/src/vault-image-provider.ts:21`, servida por `xavira.ts` y
`horde.ts`, que no implementan esa interfaz. Un tercero toca esa unión, el esquema
de receta e identidad, el IPC, el almacén y la pantalla — más trabajo, no menos.
Y obliga a releer
`D-064`, que hoy está escrita para dos proveedores: el de pago guarda la
identidad del personaje en su servidor y AI Horde la reconstruye como receta
local cifrada. **La pregunta que decide el tamaño del trabajo es exactamente
ésa:** si la API de PixAI permite fijar la identidad del personaje en su
servidor, o si hay que llevarla en el prompt en cada llamada. Dónde cae en ese
eje no está decidido.

## LA-045 — encender lo pendiente: la pasada sobre las conversaciones

> **Cuántas son, exactamente: no está claro.** Este bloque dice «las 18» dos veces
> y `CURRENT-TASK.md` decía «las 17» en cuatro sitios. Ninguna de las dos cifras
> se ha medido contra la bóveda abierta, así que se ha quitado el número de donde
> no hacía falta. Lo que importa no cambia: **la pasada tiene que llegar al final
> de TODAS en una sola sesión**, sean las que sean. El número real se ve en Studio
> al lanzarla.

Estado: **`abierta` — 2026-09-14.** Nada de `F23-PENDIENTES-001` hace efecto
hasta que se hagan estos pasos, y **el orden importa**: los tres primeros son
para que Daniel vea y corrija lo que se apuntó antes de que Lía lo lea.

1. **Cerrar Studio del todo** («Salir completamente» en la bandeja) y volver a
   abrirlo, para que cargue el código nuevo.
2. En Privado → «Lo que recuerda», pulsar **«Comprobar la memoria»** ANTES de
   extraer nada. Es la línea base: se esperan 0 notas, `raising` a 0 y
   `inventionGuard.unbacked` con su valor de partida. Las cifras salen en
   `studio.log` y se apuntan en `TEST-RESULTS.md`, sólo cifras.
3. Pulsar **«Buscar lo pendiente en lo ya hablado»** y **dejar que termine del
   todo, en una sola sesión**. Recorre las 18 conversaciones en orden
   cronológico. Se espera `behind 0` y que aparezca al menos una nota abierta
   con `by: user`: **la de los dos cafés y el trozo de tarta de chocolate en la
   cama.** Si no aparece, esto ha fallado y hay que mirar `refused` y `clipped`
   en el registro.

   **Terminar entera no es una recomendación, es un requisito.** La guarda de
   desfase de `selectPendingForTurn` bloquea una nota mientras quede cualquier
   turno posterior sin revisar **en cualquier conversación del personaje**, no
   sólo en la que se tiene abierta: los únicos perdonados son los turnos de la
   conversación en curso. Así que hasta que la pasada no llegue al final de las
   18, el bloque no ofrece **nada**, y parecerá que no funciona. El botón da
   hasta 12 vueltas de 3 y lo resuelve de una sentada; dejándolo al disparo
   automático entre turnos tardaría días.
4. Repasar **«Lo que tenéis pendiente»** y descartar lo que no sea una promesa
   («No era una promesa»). Lo que decida Daniel no lo pisa el extractor.
5. Sólo entonces, abrir una conversación con Lía **sin nombrar la deuda** y ver
   si la saca ella en los primeros mensajes, o si se la calla porque la escena
   va por otro lado. Las dos cosas son correctas; lo que no vale es que la
   repita dos turnos seguidos.
6. Volver a «Comprobar la memoria» y comparar con la línea base:
   `notesRaisedByHerBeforeHim`, `sameNoteWithin24h` y `unbacked`.

**Lo que puede salir mal, y no sería un fallo del código:** Claude y Codex se
niegan ante contenido sexual explícito. Si una conversación se niega, el cursor
no avanza, se cuenta en `refused` y se puede reintentar con el otro CLI desde el
selector «Quien hace el trabajo de fondo». Si se niegan los dos, esa conversación
no aporta pendientes y no silencia a las demás. Nunca se recurre a DeepSeek ni a
ninguna API de pago para esto (`D-087`).

## LA-044 — Mistral: descartado. La API nunca estuvo activada

Estado: **`cerrada` — 2026-09-07. Decision de Daniel: no se usa Mistral.**

La causa era `Suscripcion -> API Pay-as-you-go`, **sin activar**. Las claves
autentican porque son de la organizacion, y `/v1/models` responde porque listar
el catalogo no consume plan; la inferencia recibia `limit: 0` porque no habia
plan de API. El boton existe, incluye 10 $/mes de uso, **y exige tarjeta**.
Daniel decide no ponerla, asi que Mistral queda fuera como proveedor de vision.

Dos días persiguiendo un 429 de Mistral. Queda cerrado con una prueba hecha
fuera de Luxy, desde PowerShell:

```
curl.exe --% -i -X POST https://api.mistral.ai/v1/chat/completions ...

HTTP/1.1 429 Too Many Requests
x-ratelimit-limit-req-minute: 0
x-ratelimit-remaining-req-minute: 0
{"object":"error","message":"Rate limit exceeded","type":"rate_limited","code":"1300"}
```

**El límite no está agotado: el límite ES cero.** Y contradice el propio panel
de Mistral, que para `mistral-medium-latest` publica 1,00 solicitudes/segundo y
20.000 tokens/minuto en la misma organización.

Descartado, con evidencia:

- **no es Luxy** — el `curl` de arriba no la usa para nada;
- **no es la clave** — un 422 anterior demuestra que la autenticación pasa
  (una clave mala daría 401);
- **no es el modelo** — falla con `mistral-small-latest` y con
  `mistral-medium-latest`, que sí está en su tabla de límites;
- **no es la imagen** — un mensaje de texto suelto falla igual;
- **no es frecuencia** — falla con llamadas separadas por horas;
- **no es el permiso de entrenamiento** — ya estaba activado desde el principio.

Qué hacer: escribirle al soporte de Mistral desde el botón de su panel, pegando
el bloque de arriba y añadiendo que `GET /v1/models` responde 200 con 46 modelos
con esa misma clave. La contradicción entre su panel y su API es el argumento.

## LA-043 — probar de verdad si un modelo ve una foto

Estado: `pending` — abierta el 2026-09-04. **Sin Mistral, desde el
2026-09-23:** `LA-044` lo descartó y esta LA lo nombra en tres sitios. La
pregunta de fondo —si un modelo ve una foto— sigue siendo buena; quítale las
instrucciones de Mistral y ejecútala contra otro proveedor.

Ya hay sitio para hacerlo sin tocar nada tuyo: **Privado → «Probar la vista de
un modelo»**, debajo de la conversación. No guarda nada y no necesita
conversación abierta.

1. Elige **proveedor y modelo ahí dentro** — son suyos, no los de la
   conversación, así que probar no cambia quién es Lía.
2. **Elegir una imagen y probar.** Sale un diálogo, escoges una foto de tu disco
   y abajo aparece la imagen con lo que el modelo dice de ella.
3. Prueba primero con `mistral-small-latest` o `mistral-medium-latest`. Si tras
   volver a pulsar «Actualizar modelos» en Modelos aparecen marcados
   **«ve imágenes»**, ésos son los buenos.

Qué significa cada resultado:

- **Describe la foto** → funciona; dime cuál y lo cablearemos al botón
  «Describir con IA» de los archivos guardados.
- **«Se negó»** → repetirlo no arregla nada, cambia de modelo.
- **«No contestó nada»** → puede que no sepa mirar, o que se le atragantara ésa.
  Vuelve a intentarlo antes de descartarlo.
- **Un error 400 sin explicación** → es lo que faltaba por comprobar:
  `imageUrlFormat` está fijo en `object` y Mistral documenta ese campo como
  cadena. Ese ajuste todavía no tiene campo en la interfaz. Dímelo y lo añado.

## LA-042 — cuál de los 46 modelos de Mistral es el que toca

Estado: **`cerrada sin hacer` — 2026-09-23, por `LA-044`** (decisión de
Daniel: no se usa Mistral). Se conserva por trazabilidad; no la ejecutes.

Ya está resuelto en código, pero hace falta un paso tuyo porque **el catálogo
que tienes guardado se descargó antes del cambio y no lleva capacidades**.

1. **Modelos → Mistral · proveedor HTTP → Actualizar modelos**, otra vez.
2. Ahora cada modelo debería llevar sus etiquetas, con **«ve imágenes»**
   resaltada. Ése es el que sirve para «Describir con IA».
3. En **Privado**, el desplegable de Modelo marca los mismos con `· ve imágenes`,
   y ya no hace falta reiniciar después de actualizar el catálogo.

Lo que ya se sabe de sus 46 modelos, mirados uno a uno:

- **Ninguno genera imágenes.** Mistral no hace fotos. Ésas siguen viniendo de
  Xavira o de AI Horde, y se eligen en el personaje.
- `voxtral-*` es **audio**, no vista.
- `mistral-ocr-*` saca el **texto** de un documento escaneado, va por otro
  endpoint y desde aquí no respondería.
- Los candidatos con vista son `mistral-medium-latest` y `mistral-small-latest`.
  No hay ningún `pixtral` en la lista: Mistral ya no los vende aparte.

**Si no aparece ninguna etiqueta**, significa que Mistral no publica las
capacidades en `/v1/models`. No es un fallo de Luxy y se vería igual de claro:
en silencio quiere decir «no lo dice», nunca «no puede». Dímelo y buscamos otra
forma.

## LA-041 — PowerShell 7 está instalada, pero no es la que corre por defecto

Estado: `informativa` — anotada el 2026-09-04.

**Se instaló y no se registró, y por eso se olvidó.** El paquete
`Microsoft.PowerShell 7.6.5.0` se instaló el 2026-09-04 a las 09:18:51, después
de que Daniel pidiera resolver los errores de consola. No quedó en ningún
documento, así que en la misma sesión se le volvió a dar un comando con `&&`
—sintaxis de PowerShell 7— dando por hecho que sólo tenía la 5.1.

**Instalarla no arregla el problema por sí sola, y este es el motivo:**

- `powershell.exe` es y seguirá siendo **5.1**. Windows mantiene las dos a la
  vez a propósito; la 7 no sustituye a la vieja, se pone al lado.
- PowerShell 7 es **otro ejecutable**, `pwsh`. Comprobado:
  `pwsh -NoProfile -Command "$PSVersionTable.PSVersion"` → `7.6.5`.
- El botón de ejecutar de la aplicación y las llamadas del agente van al shell
  por defecto, que sigue siendo el 5.1. En `~/.claude/settings.json` **no hay
  ningún ajuste de shell**: sólo hooks.

**Qué vale hoy, sin tocar nada:**

- un comando por bloque, sin `&&`; o
- `;` como separador, que sí entiende la 5.1 —pero ejecuta el segundo aunque
  falle el primero, que no es lo mismo—; o
- escribirlo explícitamente para la 7: `pwsh -NoProfile -Command "..."`.

Lo que NO se ha hecho, porque es una decisión suya y toca la configuración del
equipo: poner `pwsh` como terminal por defecto de Windows o de la aplicación.

## LA-040 — usar Mistral: leer su catálogo y elegir un modelo con vista

Estado: **`cerrada sin hacer` — 2026-09-23, por `LA-044`** (decisión de
Daniel: no se usa Mistral). Se conserva por trazabilidad; no la ejecutes.
`CURRENT-TASK.md` cerraba `BUG-CATALOGO-ORIGEN-001` remitiendo aquí: esa
prueba hay que hacerla contra otra conexión con catálogo propio.

La clave de Mistral ya está guardada. Falta comprobar que Luxy le sabe
preguntar, que es lo único que no se puede probar sin red.

Qué hacer, en este orden:

1. **Reinicia Luxy.** Lo de abajo no está en la versión que tienes abierta.
2. **Modelos → «A quién se le pregunta»** (el selector sale sólo si hay más de
   un origen) → elige **Mistral · proveedor HTTP** → **Actualizar modelos**.
   - Si salen sus modelos, funciona. Apunta el identificador exacto del que
     tenga vista: hoy son los de la familia **Pixtral**, pero los nombres
     cambian y el que vale es el que devuelva la lista, no el que diga yo.
   - Si dice «no hay clave guardada para esta conexión», la clave se guardó con
     otro nombre y hay que mirarlo.
   - Si dice «la conexión no devolvió la lista de modelos», es que
     `https://api.mistral.ai/v1/models` no contestó lo que se espera. Dilo con
     el mensaje exacto.
3. **Privado → Proveedor: Mistral.** El selector de modelo debería traer ahora
   los suyos, agrupados en su familia. Elige el que tenga vista.
4. **Abre una imagen y pulsa «Describir con IA».** Si devuelve un 400 sin
   explicación, es lo que falta: `imageUrlFormat` no está en la pantalla y se
   queda en `object`, mientras que Mistral documenta ese campo como cadena. Ese
   ajuste sigue sin tener sitio en la interfaz.

## LA-039 — mirar la galería y la lista de conversaciones

Estado: `pending` — abierta el 2026-09-04.

`F13-GALERIA-001` y `F13-HILOS-001` están implementados, con pruebas, y
**nadie los ha visto en pantalla**. Las pruebas cubren la lógica: que los grupos
salen bien ordenados y que la bóveda sabe de quién es cada hilo. No cubren cómo
queda.

Qué mirar, en Privado y con la bóveda abierta:

1. **Las cabeceras de personaje.** Salen sólo si hay más de un grupo. Con Lía y
   algún hilo sin personaje deberían aparecer dos: «Lía» arriba y «Sin
   personaje» al final, aunque el suelto sea más reciente.
2. **La fecha de cada hilo**, junto al número de turnos: «hoy», «ayer», «hace 3
   días», y a partir del mes la fecha entera.
3. **Que las baldosas cargan al bajar**, no todas de golpe. Cada una descifra su
   imagen cuando entra en pantalla, así que verás un hueco breve en cada una la
   primera vez. Es lo esperado (`D-069`), no un fallo.
4. **El visor**: se abre al pulsar una baldosa, cierra con Escape y pulsando
   fuera, y **no** debe cerrarse al escribir dentro del pie de foto.
5. **Los bordes.** Se arregló que `--line` y `--accent` no existían, así que la
   lista de conversaciones y los recuadros de medios deberían tener marco ahora.
   Si algo se ve con un borde que antes no tenía, es esto y es lo correcto.

Si algo queda feo, dilo y se ajusta: es maquetación, no arquitectura.

## LA-038 — probar AI Horde de verdad: clave, personaje y una imagen

Estado: `pending` — abierta el 2026-09-04.

Todo `F11-HORDE-001` está implementado y probado con `fetch` falso, y **nada se
ha ejecutado contra la red real ni se ha visto en pantalla**. Las pruebas fijan
qué contrato se envía; no que AI Horde responda lo que su documentación dice.

Qué hacer, en este orden:

1. **Sacar la clave**, gratis, en https://aihorde.net. No pide tarjeta.
   Registrarse **no regala kudos**: fija un suelo por debajo del cual el saldo no
   cae —25 si te registras con un servicio externo, 14 con usuario y contraseña—,
   y los kudos son lo que decide tu puesto en la cola. Cuál de las dos clases es la
   tuya lo declara el propio servidor en `pseudonymous`, y desde el 2026-09-17
   Studio lo lee en vez de adivinarlo por el saldo. La clave anónima `0000000000`
   también vale, pero con ella la red te atiende la última, porque su suelo es el
   más bajo de todos. Lo que aquí ponía —que esa clave **dona lo que generes**— es
   lo que dice la documentación oficial del Horde y **no lo que hace su código
   desplegado**, que deja el compartido apagado en todos los modelos menos uno de
   Stability retirado: ver `D-093` y `docs/IMAGENES-GRATIS.md`.
2. **Guardarla** en Studio → Privado → «Gratis: AI Horde». Pulsa «Ver mis kudos»
   para confirmar que la clave vale: si responde con tu nombre de usuario, está
   bien. Desde el 2026-09-17 ese botón enseña además **por dónde ha entrado cada
   kudos**; si las cinco casillas de entrada salen a cero, queda demostrado sobre
   tu cuenta que **por esas cinco** no ha entrado nada. No es lo mismo que «nunca
   ha entrado un kudos»: lo que paga prestar la GPU cae en `accumulated`, que
   mezcla lo entrado y lo gastado.
3. **Crear un personaje.** En «Generar imagen o vídeo» → «Personaje de AI
   Horde». Elige estilo, marca **dos o tres modelos** —suma sus workers y no
   cuesta más— y escribe el aspecto **en inglés**. Pulsa «Ver disponibilidad»
   antes: un modelo con cero workers deja la petición en cola hasta que caduca,
   a los diez minutos.
4. **Fijar una semilla.** Sin ella la cara cambia bastante entre imágenes.
5. **Pedir una imagen dentro de una conversación privada**, no desde el panel
   manual: es el camino que de verdad importa.

5b. **Probar un LoRA de personaje.** Busca uno en CivitAI que encaje con el
   estilo del modelo que uses, copia el id de la pagina (o el de la version, y
   entonces marca la casilla) y ponlo en el apartado «LoRA de personaje» del
   formulario. Es lo unico que fija de verdad la cara entre escenas. Ojo: solo
   9 de los 18 workers aceptan LoRAs, asi que la espera sube.
6. **Probar partir de una imagen.** Con una imagen ya generada en la
   conversacion, eligela en «Partir de una imagen» y genera otra escena. Mira si
   conserva la cara con el 0,45 por defecto y prueba tambien 0,3 y 0,6. Esto
   varia una imagen; no lleva la cara a una escena nueva, y conviene comprobar
   con tus ojos hasta donde llega.

Qué mirar y anotar:

- cuánto tarda de verdad, que es lo único que la documentación no puede
  prometer: puede ir de veinte segundos a varios minutos según la cola;
- si el aspecto se repite entre dos imágenes del mismo personaje;
- si algún modelo de la lista curada ya no existe o se quedó sin workers —los
  nombres están verificados el 2026-09-04 y el ecosistema se mueve—;
- qué mensaje sale cuando falla, que es lo que hay que poder arreglar sin leer
  el código.

Detalle que puede confundir: la pantalla enseña «kudos» donde el proveedor de
pago enseña «créditos». No son dinero, no se compran y no se agotan de golpe:
con cero kudos se sigue generando, sólo que esperando más.


## LA-037 — probar el roleplay y ajustar el tono, que es tuyo

Estado: `pending` — abierta el 2026-09-02.

Los cinco arreglos de `VAULT-ROLEPLAY-001` estan implementados y probados, pero
**ninguno esta visto en pantalla**. Reconstruye (`rebuild-and-start-luxy.bat`) y
comprueba:

1. ~~Elige un proveedor, cambia de pestaña y vuelve~~ **comprobado el
   2026-09-02**: el proveedor sobrevive.
2. ~~Adjunta una imagen con pie de foto y preguntale por ella~~ **comprobado el
   2026-09-02**, y de paso aparecio otro fallo: describia detalles que el pie de
   foto no decia. Ya corregido; conviene repetirlo para ver si ahora pregunta en
   vez de inventar.
3. **PENDIENTE, el unico que queda.** Pidele una foto: no debe salir nadie mas
   en el encuadre ni ninguna camara. Cuesta 1 credito.
4. Ofrecele parar: ahora **puede** aceptar. ~~Si no lo hace nunca, el tono se
   ajusta abajo, no en el codigo.~~ **Comprobado el 2026-09-02**: acepto la
   salida conservando su registro. Falta el caso dificil, que es frenar a mitad
   de escalada y no solo al final de una escena.

### Donde vive el tono

El prompt global solo abre la posibilidad de que el personaje se niegue (`D-056`).
Cuanto se resiste, cuanta iniciativa lleva y cuanto escala lo decides tu en
**Instrucciones de la conversacion**, que son por conversacion. Los adjetivos
sueltos («dulce, timida») el modelo los convierte en narracion —orejas rojas— y
no en conducta; las reglas si las ejecuta. Punto de partida para pegar y
ajustar:

```
No nombras un acto explicito antes que el; respondes a lo que el nombra.
No llevas la iniciativa dos turnos seguidos.
Te cansas, y el cansancio no se te pasa porque te toque.
Hay algo que quieres que no es el, y a veces gana.
No terminas siempre invitandole a seguir.
```

Quita, añade o invierte lo que quieras: eso es exactamente lo que el codigo ya
no decide por ti. Si te gusta como habla ahora —deslenguada, con su «cabron»—,
esa parte no la toca nada de esto: el prompt protege la voz propia y solo quita
el «si» automatico.

Y si prefieres que la descripcion refleje a la que te ha salido en vez de la que
escribiste, cambiala: hoy dice «dulce, inocente, timida» y lo que juega es otra
cosa. Manda lo que hace, no lo que pone.

## LA-036 — recuperar el personaje

Estado: `pending` — abierta el 2026-09-02.

El `character_id` real se recupero consultando la generacion del avatar. En
Studio, por este orden:

1. **Personajes → dar de alta uno existente**, con
   `83cc7f03-5eb3-4d03-833f-56dfbe80cd7d`, modelo `anime-pure-v1` y la
   descripcion del personaje. **Pega tambien la URL del avatar**:
   `https://pub-202d3c54d6e442d592b80751c50c9c78.r2.dev/xavira/characters/1788339037320_4a1e227d-89b6-4393-8fe5-cbff8f95ed4c.webp`
   El avatar que ya hay cifrado pertenece a la ficha del personaje falso, asi
   que sin esto la ficha nueva se queda sin ninguno y la conversacion no tiene
   «foto de perfil» que reenviar. La URL es publica y no cuesta creditos.
2. En la conversacion, **Instrucciones de la conversacion** → cambiar el
   identificador viejo por el nuevo. Se fija al enviar el siguiente mensaje y la
   conversacion se conserva entera.
3. **Olvidar** el personaje falso (`4a1e227d-...`), para que no vuelva a
   colarse en ninguna conversacion.
4. Reconstruir y abrir Studio para ver el aviso nuevo: con un identificador que
   no este en la boveda, el panel debe avisar **antes** de enviar y la
   conversacion no debe ofrecer imagenes.

Los rasgos originales, por si hiciera falta rehacerlo: `1girl, solo, young
adult, asian, light skin, medium hair, brown hair, petite, slim body, small
breasts, blue eyes`.

## LA-035 — publicar la consolidacion de ramas

**Actualizado el 2026-09-03.** Los pasos 2 y 3 ya NO hacen falta: `git ls-remote`
confirma que el remoto solo tiene `main`, en `016d36d`. Las cinco ramas viejas ya
se borraron en algun momento y la lista de abajo estaba desactualizada.

Queda solo el paso 1, y Daniel lo autorizo el 2026-09-03. El `push` no se pudo
lanzar desde la sesion de IA porque el sistema de permisos de la herramienta lo
bloquea, asi que lo ejecuta el:

    git push origin main

Son 30 commits, de `98fe84d` a `dd0d0b2`, y es un avance rapido: `main` local
esta limpio y el remoto no se ha movido.

---

### Texto original (parcialmente obsoleto)


Estado: `pending` — abierta el 2026-09-02.

En local ya solo existe `main`, con todo el trabajo dentro. El remoto no se ha
tocado porque exige `push` y eso necesita tu autorizacion explicita. Cuando la
des, en este orden:

1. `git push origin main` — publica los 48 commits. Va primero: hasta que este
   hecho, `origin` es la unica copia de las ramas viejas y borrarlas antes
   dejaria el trabajo solo en este ordenador.
2. `git push origin --delete feat/luxy-desktop luxy/work-update-001-studio
   luxy/auto-init-git luxy/phase-4d-session-host luxy/f9-1-vault-crypto`
3. `git remote prune origin`


## LA-034 — validar F9.29 con el personaje real

Estado: `pending` — abierta el 2026-09-02.

La compilación está hecha y las pruebas demuestran el prompt que se envía, pero
ninguna prueba automática puede demostrar que un modelo concreto mantendrá el
rol. Reinicia Luxy Studio/Agent con este worktree y repite el caso que fallaba:

1. abre la conversación del personaje y confirma que sigue seleccionado;
2. establece un hecho visible de la escena (por ejemplo, qué lleva puesto en su
   foto) y comprueba que la respuesta no inventa otra apariencia para negarlo;
3. pide «envíame otra vez tu foto de perfil»: debe responder en personaje y
   reenviar el medio existente. Este paso **no gasta una generación**;
4. sólo si quieres probar la rama de pago, pide una imagen nueva y confirma que
   aparece. Eso sí consume créditos de Xavira.

Si el proveedor elegido mantiene una política propia incompatible con el rol,
anota proveedor y modelo exactos y repite con una conexión `chat completions`
adecuada: F9.29 elimina las contradicciones de Luxy, no puede cambiar las reglas
internas de un modelo externo.

## LA-033 — probar la bóveda con dos equipos y dos cuentas

Estado: `pending` — abierta el 2026-09-02.

Es lo único de seguridad del bloque `F9` que **no se puede dar por verificado**.
Todo lo demás ya se ejecutó contra los servicios reales (`LA-031`), pero estas
dos cosas necesitan una segunda máquina y una segunda cuenta:

1. **Que un usuario no lea los registros de otro.** `withVaultAuth` filtra por
   el usuario de la sesión y las pruebas lo cubren con dobles, pero eso sólo se
   confirma con Postgres delante. Registra una segunda cuenta, crea contenido en
   las dos y comprueba que sincronizar desde una **no trae nada** de la otra.

2. **La sincronización entre dos equipos.** Entrar en el segundo ordenador con
   sólo el correo y la contraseña, sincronizar, y verificar que las
   conversaciones y las imágenes aparecen y **se descifran**. Mira también el
   recuento de medios: el texto y los archivos se cuentan por separado.

Lo que ya se sabe y conviene no confundir con un fallo:

- **los personajes no se sincronizan**: son locales. En el segundo equipo habrá
  que darlos de alta a mano, y la API del proveedor no sabe listarlos;
- **un archivo de más de 90 MB no viaja**: se salta, se cuenta y la interfaz lo
  dice;
- **la sesión caduca a los 30 días**; entonces la bóveda se sigue abriendo sin
  conexión pero sincronizar pide volver a entrar.

## LA-032 — publicar la rama de la bóveda

Estado: `pending` — actualizado el 2026-09-02. Antes de F9.29, `HEAD` y
`origin/luxy/f9-1-vault-crypto` ya coincidían en `296fe9a`; los «13 commits sin
subir» sí se habían publicado. Ahora queda **F9.29 sin commit**, y por tanto aún
sin push. No se autoriza automáticamente ninguna de las dos operaciones.

Daniel pidió «haz commit y push». Es la autorización que exige `CLAUDE.md` para
publicar; queda registrada aquí porque no se generaliza a la próxima vez.

**Hecho:** dos commits en `luxy/f9-1-vault-crypto`, árbol limpio.

- `76511e2` — `feat: la boveda se abre desde cualquier equipo con la cuenta`
- `d7c57e8` — `docs: estado de la fase 9 tras unir la cuenta con la boveda`

Llevan la identidad `Daniel <danielux135@gmail.com>` pasada con `git -c`, porque
este equipo sigue sin identidad global (`LA-030`). No se escribió configuración
global: eso sigue siendo decisión de Daniel.

**El push lo hizo Daniel a mano.** `git push` desde la sesión de IA fue
**denegado por el sistema de permisos, sin mostrar diálogo**, exactamente igual
que en `LA-028` y `LA-030`; no faltaba su autorización, la había dado. Lo lanzó
desde una terminal fuera de la sesión:

```powershell
git push -u origin luxy/f9-1-vault-crypto
```

Verificado después contra el remoto: `origin/luxy/f9-1-vault-crypto` está en
`b12a5ec`, el mismo HEAD local; `origin/main` sigue en `00a9cc1`, sin tocar; y
ningún archivo sensible (`.env`, `.dev.vars`, `wrangler.toml`, `config.json`,
`vault.json`) aparece rastreado en ningún commit de la rama.

**Patrón que conviene recordar:** el `git push` de esta sesión de IA se deniega
solo, sin diálogo. No hay que insistir ni buscar el fallo en la autorización:
se lanza desde una terminal y ya está.

Sobre lo que se publica: **no se toca `main`** y no hay merge; la rama sigue
aislada, como todo el bloque `F9`. Es código y documentación, ningún secreto —
`vault.json`, `config.json`, `.env*` y `wrangler.toml` no están versionados, y
los `.example` sólo llevan valores `PENDIENTE_...`.

Publicar no despliega nada; el despliegue se hizo aparte y está en `LA-031`.

**Corrección del 2026-09-02:** esos 13 commits ya estaban publicados en
`296fe9a`. El pendiente actual es el worktree de F9.29, sin commit. Sigue
valiendo todo lo de arriba, incluido el patrón: cuando Daniel autorice el commit
y el push, el push se lanza desde una terminal externa si la sesión lo deniega.

```powershell
git push
```

## LA-031 — aplicar 0007, desplegar el gateway y probar la bóveda real

Estado: `done` — **2026-09-02**. Los cuatro primeros pasos ejecutados y
verificados; queda sólo la prueba con dos equipos y dos cuentas, que se recoge
abajo como `LA-033`.

**Lo que se hizo, en orden:**

1. `0007` aplicada. Comprobación de RLS: las cinco tablas `vault_*` con
   `rowsecurity = true`.
2. `0008` aplicada. `select id, public from storage.buckets where id =
   'vault-media'` → una fila con `public = false`.
3. Gateway desplegado desde este equipo: `luxy-gateway`, versión `44aee3d5`, en
   `https://luxy-gateway.danielux135.workers.dev`, con el cron de leases cada
   minuto. Se volvió a cargar `SUPABASE_URL` con `wrangler secret put` para
   descartar la trampa 3, y después se confirmó de forma barata: `/health` →
   200 con `configured: true`, y `POST /api/vault/login/start` con un correo
   inexistente → 200 con la respuesta señuelo. Eso prueba que la ruta existe y
   que **la consulta a `vault_users` funcionó**; si la tabla no estuviera en ese
   proyecto habría dado 500.
4. Clave del proveedor de imágenes guardada (en **Privado**, no en Conexiones),
   personaje creado y avatar generado. La API corrigió el contrato dos veces por
   el camino; está recogido en `CURRENT-TASK.md` y en `D-053`.

**Notas de ejecución que ahorran tiempo la próxima vez:**

- este ordenador es un clon nuevo y **no tenía `apps/gateway/wrangler.toml`**
  (está en `.gitignore`). Se copia del `.example` antes de desplegar;
- la terminal es **PowerShell 5.1**: `&&` no vale como separador, y la política
  de ejecución de scripts está en `Restricted`, así que `npx` falla. Se usan los
  atajos `.cmd`:

  ```powershell
  cd apps\gateway
  ..\..\node_modules\.bin\wrangler.cmd deploy
  ```

Estado anterior: `pending` — abierta el 2026-09-01, **desbloqueada** por
`F9.18`.

Lo que la bloqueaba era que no existía la interfaz de cuenta y que el vault de
cuenta no estaba unido a la bóveda local. **Ya lo está** (`D-047`, `D-048`): la
pantalla de cuenta existe, entrar trae la llave, y sincronizar autoriza por
sesión. Las tablas de `0007` ya tienen quien las use.

La migración ya está **completa**: `F9.19` metió sus seis columnas de
recuperación antes de aplicarla, que era la decisión que quedaba pendiente. A
partir de que se aplique, `0007` no se toca más.

En este orden:

1. **Confirmar contra qué proyecto de Supabase apunta el gateway** antes de
   nada. Ya pasó una vez: el Worker apuntaba a un proyecto y el SQL Editor a
   otro (trampa 3 de `docs/ARRANQUE-ORDENADOR-NUEVO.md`). El log del Worker trae
   `supabaseHost`.

2. **Aplicar `supabase/migrations/0007_luxy_vault.sql`** — **HECHO el
   2026-09-01.** La comprobación devolvió las cinco tablas `vault_*` con
   `rowsecurity = true`, que es exactamente lo que tenía que salir.

2b. **Aplicar `supabase/migrations/0008_luxy_vault_media_bucket.sql`** —
   pendiente. Crea el bucket privado `vault-media` donde van los bytes cifrados
   de imágenes y vídeos (`D-050`). Sin él, sincronizar medios falla con «falta
   crear el almacén de medios en Supabase»; el texto sigue funcionando.
   Comprobación después:

   ```sql
   select id, public from storage.buckets where id = 'vault-media';
   ```

   Debe salir una fila con `public = false`. Si sale `true`, PARAR: cualquiera
   con la URL podría descargar el ciphertext.

   Referencia de la comprobación de RLS del paso 2:

   ```sql
   select tablename, rowsecurity from pg_tables
   where schemaname = 'public' and tablename like 'vault%';
   ```

   Deben salir las cinco (`vault_users`, `vault_sessions`, `vault_conversations`,
   `vault_records`, `vault_media`) con `rowsecurity = true`. Si alguna sale
   `false`, PARAR: RLS no se activó y esas tablas quedarían expuestas.

3. **Desplegar el gateway** (`wrangler deploy` desde `apps/gateway`) para que las
   rutas `/api/vault/*` existan en producción. Requiere autorización explícita.

4. **Registrar la API de generación**: guardar la clave en **Privado →
   «Proveedor de imágenes»** (no en Conexiones: ese formulario rechaza los
   nombres reservados) como
   `VAULT_MEDIA_API_KEY`, y hacer UNA generación real de prueba con un prompt
   neutro, para confirmar que el contrato del adaptador (nombres de campo, 201
   vs 202, sondeo, formato de error) coincide con la API de verdad.

5. **Probar el flujo de cuenta**: registrar una cuenta desde Privado, entrar
   desde un segundo equipo con sólo el correo y la contraseña, y sincronizar.
   Verificar que en el `.jsonl` local y en Supabase no hay texto legible.

   Lo que hay que mirar con atención, porque nunca se ha ejecutado de verdad:

   - que `withVaultAuth` **no** deja a un usuario leer los registros de otro.
     Con dos cuentas registradas, sincronizar desde una no puede traer nada de
     la otra. Es lo único que sólo se confirma con Postgres delante;
   - que la bóveda de Daniel, creada **antes** de que existieran las cuentas, se
     vincula con «Vincular a una cuenta» sin perder nada de lo ya cifrado.
     **Guardar la clave de recuperación nueva que sale ahí**: la anterior deja
     de valer;
   - que la clave de recuperación entra desde el segundo equipo sin saber la
     contraseña, y que después se puede elegir una nueva;
   - que cambiar la contraseña desde un equipo echa al otro, y que el otro
     vuelve a entrar con la nueva.

Registrar cada paso y su resultado real aquí abajo cuando se hagan.

## LA-030 — configurar la identidad de Git de este ordenador

Estado: `pending` — abierta el 2026-09-01.

Este equipo no tiene `user.name` ni `user.email` en ningún ámbito
(`git config --list --show-origin | grep user.` no devuelve nada). Los commits
existentes de la historia son `Daniel <danielux135@gmail.com>`.

`BUG-GIT-IDENTITY-001` ya hace que **Luxy** no dependa de esto: `commitWorktree`
aporta una identidad de respaldo cuando el equipo no tiene ninguna. Pero los
commits que Daniel haga **a mano desde una terminal** seguirán fallando.

Intentado desde la sesión de IA y **denegado por el sistema de permisos sin
mostrar diálogo**, igual que el `git push` de `LA-028`. Hay que ejecutarlo desde
una terminal fuera de la sesión:

```
git config --global user.name "Daniel"
git config --global user.email "danielux135@gmail.com"
```

Comprobación: `git config --list --show-origin | grep user.` debe mostrar las
dos entradas con origen en el `.gitconfig` global.

## LA-068 — permitir Luxy y registrar `DESKTOP-VM5J5GT`

> Antes `LA-031`: renumerada el 2026-10-14 porque el número estaba repetido.

> Sus pasos de registro, de «El catálogo de 19 modelos» a «Completar el
> onboarding», quedaron debajo de la entrada de Kimi K3 al unir las ramas el
> 2026-09-02; se trajeron aquí el 2026-10-14.

Estado: `done` — cerrada el 2026-08-31. Desktop registró `portatil-oscar` con
la ID `6f34d4b8-5927-43ee-a0d0-360ac54f3c01`; `config.json` no contiene token
en claro, `secrets.enc` cifrado existe, el secreto temporal se retiró del
portapapeles y el reinicio confirmó `agente listo`.

Revalidado el 2026-08-31: el Gateway continúa sano; Wrangler está instalado
y ya autenticado por Daniel en la cuenta correcta; Electron vuelve a quedar
bloqueado por la misma política; no existe certificado local de firma de
código. El wizard de terminal antiguo no es una alternativa aceptable porque
escribe el token en `config.json`.

`CiTool` confirma que la política es Smart App Control
`VerifiedAndReputableDesktop`, en enforcement. No se debe apagar Defender ni
Smart App Control. La política admite suplementos; la salida acotada es una
regla por hash para los nueve binarios nativos exactos de Electron 43.2.0.

App Control Wizard 2.8.0.0 ya está instalado. La primera creación, mediante
`Folder Scan` sobre `node_modules\\electron\\dist`, produjo el XML
`Luxy-Electron-43.2.0.xml`, pero éste contiene `<FileRules />`: no hay hashes,
así que no se convirtió ni desplegó el `.cip` anunciado por el asistente.

Paso manual inmediato: desde la pantalla actual, volver a **Home → Policy
Creator** y crear la misma política suplementaria, pero con **+ Add Custom
Rule → File Hash → Allow → Usermode Rule**, seleccionando exactamente
`node_modules\\electron\\dist\\electron.exe`. Antes de pulsar cualquier
despliegue, volver a Codex para inspeccionar que el XML contiene una regla hash.
Si está presente, se aplicará la política mínima y se añadirán más binarios sólo
si los eventos de Code Integrity los reclaman.

Actualización 2026-08-31: no continuar con esa política. Las dos pruebas de
Wizard produjeron XML vacíos y el error real de inicio era
`ELECTRON_RUN_AS_NODE=1`, no Code Integrity. Codex ya abrió Desktop retirando
esa variable sólo de la sesión. También rotó el secreto autorizado y lo dejó en
el portapapeles de Windows; no está en este documento ni en el repositorio.

No queda ninguna acción administrativa de App Control ni de registro. La prueba
real de una API China queda pendiente de que Daniel configure una clave válida y
autorice su consumo.

El catálogo de 19 modelos se ha reconstruido y verificado, pero la ventana de
Luxy que ya está abierta conserva la compilación anterior. Tras completar el
onboarding, Codex la reiniciará sin `ELECTRON_RUN_AS_NODE` para mostrar el
catálogo nuevo; no hace falta volver a pegar el secreto.

### 1. Conseguir un secreto temporal de registro

El Gateway correcto es:

```text
https://luxy-gateway.danielux135.workers.dev
```

No hay una copia local de `MACHINE_REGISTRATION_SECRET` y Cloudflare no permite
leer el valor guardado. Daniel puede usar el que ya conoce o, si lo administra,
rotarlo desde Cloudflare para el Worker `luxy-gateway`. Alternativa desde una
terminal interactiva autenticada:

```powershell
npx wrangler login
npx wrangler secret put MACHINE_REGISTRATION_SECRET --name luxy-gateway
```

Esto modifica configuración de producción: Codex no lo ejecutó. Elegir un valor
aleatorio largo, introducirlo directamente en Cloudflare y después en Luxy; no
pegarlo en el chat ni guardarlo en el repositorio.

Daniel autorizó la rotación y completó `npx wrangler login` el 2026-08-31. Codex
la deja deliberadamente pendiente hasta que Electron pueda abrir: así el nuevo
secreto se genera, se introduce en Luxy y se descarta en una sola sesión.

### 2. Autorizar una compilación firmada

Windows rechazó el Electron de desarrollo por nivel de firma empresarial. La
evidencia que debe recibir el administrador es:

- Code Integrity, eventos `3033` y `3077`;
- Policy ID `{0283ac0f-fff1-49ae-ada1-8a933130cad6}`;
- ejecutable bloqueado: `node_modules\electron\dist\electron.exe` del worktree.

La solución durable es firmar el paquete de Luxy con un certificado confiado
por esa política y autorizar su publisher. Una regla hash para el Electron
actual sirve sólo como desbloqueo de desarrollo y caducará al cambiar el
binario. No desactivar Code Integrity ni usar un bypass.

### 3. Completar el onboarding

Cuando el binario esté permitido:

1. abrir Luxy desde este worktree; el nombre propuesto será
   `desktop-vm5j5gt` (se puede cambiar por `oscar-desktop-vm5j5gt`);
2. pegar la URL anterior y el secreto temporal; pulsar **Comprobar** y después
   **Registrar máquina**;
3. copiar la UUID que aparecerá como **ID de máquina**; también quedará en
   `%APPDATA%\Luxy\config.json`, mientras el token irá cifrado a `secrets.enc`;
4. en Herramientas deben aparecer Node, npm y Git. Claude Code, Codex CLI y
   `rtk` no están detectados actualmente;
5. se puede omitir la API HTTP si aún no hay clave;
6. añadir como proyecto `luxy` la carpeta
   `C:\Users\oscar\Desktop\Daniel\Luxy` y mantener `allowPush: false`;
7. terminar el asistente y comprobar en Inicio: agente en marcha, Gateway
   conectado y máquina online.

Después de esos pasos, volver a pedir a Codex que verifique sin exponer valores:
existencia de config, `machineId`, token cifrado, heartbeat, herramientas y
proyecto anunciado.

## LA-069 — prueba real y acotada de Kimi K3

> Antes `LA-032`: renumerada el 2026-10-14 porque el número estaba repetido.

> Sus dos «Actualización» (`LUX-SKA7` y `LUX-BHM8`) quedaron dentro de
> `LA-030` al unir las ramas el 2026-09-02; se trajeron aquí el 2026-10-14.

Estado: `in_progress` — abierta el 2026-08-31 por petición de Daniel.

En **Trabajos**, crear un trabajo nuevo con el modelo **Kimi K3** y pedir una
edición pequeña, por ejemplo crear `kimi-prueba.txt` con una línea dentro del
worktree. Revisar que el detalle muestre una herramienta ejecutada, un diff y
archivos modificados. No reintentar `LUX-A9K9`: no cambió archivos y ya consumió
su llamada. Si Kimi no completa el ciclo, devolver el detalle a Codex; no activar
ningún permiso adicional ni realizar push.

Actualización `LA-069`: `LUX-SKA7` ya es la prueba nueva que confirma
`list_files` y `write_file`. Tras el reinicio de Desktop con `KIMI-K3-RETRY-001`,
pulsa **Reintentar trabajo** en ese mismo registro: debe reutilizar su worktree
y, si hay otro corte transitorio, mostrar `conexion con el proveedor
interrumpida` y reintentarlo antes de fallar.

Actualización `LA-069`: `LUX-BHM8` fue una prueba nueva y reveló un defecto SSE
local, ya corregido. Crear ahora un trabajo nuevo con Kimi K3; debe registrar
`herramienta write_file` y `write_file: hecho` antes del resultado final.

## LA-067 — integrar y validar la biblioteca de conversaciones

> Antes `LA-030`: renumerada el 2026-10-14 porque el número estaba repetido.

Estado: `pending` — abierta el 2026-08-28. La implementación y la batería
automatizada están completas; no hay commit, publicación ni prueba visual.

1. Revisar el diff de `luxy/f2-4-conversation-library` y autorizar, si procede,
   el commit local de `F2.4-T1`.
2. Integrar esa rama en `main` por el flujo que Daniel elija.
3. Autorizar y publicar Gateway, porque se añade
   `POST /api/studio/jobs/:jobId/conversation`.
4. Reconstruir y arrancar Desktop/agente desde la línea integrada.
5. En Conversaciones, comprobar con datos reales: renombrar, buscar por una
   frase de una respuesta, archivar, abrir la vista Archivadas, restaurar y
   enviar un turno posterior conservando el título.

No hace falta migración. La validación automatizada no llamó a proveedores ni
alteró conversaciones reales.

## LA-029 — publicar y validar proveedores HTTP dinámicos

Estado: `pending` — abierta el 2026-08-27, actualizada el 2026-08-28. El commit
local ya fue autorizado, creado e integrado en `main`/`origin/main` como
`00a9cc1`; falta publicar y validar.

1. Integración completada: `main` y `origin/main` apuntan a `00a9cc1`.
2. Autorizar y ejecutar la publicación del Gateway, porque cambia el contrato de
   proveedores que Studio recibe.
3. Reconstruir y arrancar Desktop/agente desde la línea integrada.
4. En **Conexiones**, añadir una API compatible con `chat completions`, guardar
   su clave, confirmar que aparece en Trabajos y Conversaciones y ejecutar una
   petición manual sólo si se acepta su posible coste.
5. Editar el endpoint y comprobar que Luxy exige introducir de nuevo la clave;
   eliminar el proveedor y confirmar que desaparece de los selectores.

No hace falta migración de base de datos. La implementación automatizada no
llamó a ninguna API real.

## LA-028 — completar el push de `main` (LUXY-CONSOLIDATION-001)

Estado: `pending` — abierta el 2026-08-21, actualizada el mismo día tras
renombrar la rama local. Autorizada explícitamente por Daniel (dos
confirmaciones: aprobación en chat y confirmación directa de que no había
prompt de permiso pendiente); bloqueada por el entorno, no por falta de
autorización.

`git push` fue denegado dos veces por el sistema de permisos de esta sesión,
sin mostrar ningún prompt de aprobación — parece una restricción dura del
entorno para operaciones de red de Git, no algo que se pueda resolver
reintentando o confirmando de nuevo en el chat.

**Cambio tras la primera apertura de esta acción:** Daniel pidió una rama
canónica con un nombre claro. El checkout local `feat/luxy-desktop` se
renombró a `main` (`git branch -m`): es un cambio puramente local y
reversible. `origin/HEAD` en el remoto ya apunta a `origin/main`
(`c6e5094`), que es **ancestro directo** del HEAD actual — no hay divergencia,
así que empujar a `main` es un fast-forward limpio, no una reescritura de
historia. `origin/feat/luxy-desktop` (`65ca161`) queda intacto en el remoto,
sin actualizar; decidir qué hacer con esa rama remota (dejarla, o borrarla
una vez confirmado el push a `main`) es una decisión aparte, no incluida
aquí.

Estado verificado antes de pedir el push: HEAD `02c2080`, working tree
limpio salvo el ruido conocido y documentado de `.codebase-memory/` (ver
`AI-WORK-PROTOCOL.md` §9), sin secretos tracked/staged, sin cambios de
producto pendientes. 32 commits por delante de `origin/main`, sin
`--force`, sin tocar ninguna otra rama.

```powershell
cd C:\Users\daniel\Desktop\Luxy
git push origin main
```

Resultado esperado: `origin/main` avanza de `c6e5094` a `02c2080` (o al HEAD
que tengas en el momento de ejecutarlo) por fast-forward. Si git pide
credenciales o hay algún rechazo del remoto, pega aquí la salida exacta.

## LA-026 — borrar el respaldo temporal de la memoria MCP (opcional)

Estado: `pending` — abierta el 2026-08-21, no bloquea nada.

Durante `LUXY-CONSOLIDATION-001` se movió aside el índice MCP local previo a
fusionar `luxy/consolidate-worktrees` en `feat/luxy-desktop`, porque
colisionaba con la versión versionada que trajo el merge. Ya se reindexó y
verificó la memoria MCP sobre la línea canónica (`e40268a`), así que este
respaldo ya no hace falta. El entorno denegó el permiso para borrarlo por
comando (`rm -rf`), así que queda pendiente de que lo borres tú a mano si
quieres:

```powershell
Remove-Item -Recurse -Force "C:\Users\daniel\Desktop\Luxy\.codebase-memory.pre-merge-backup"
```

No es información tuya: es un caché regenerable de la herramienta de memoria.
Nada se pierde si lo borras.

## LA-027 — auditar las 12 vulnerabilidades de `npm install`

Estado: `pending` — abierta el 2026-08-21, deliberadamente pospuesta.

Al sincronizar `node_modules` con el `package-lock.json` fusionado durante
`LUXY-CONSOLIDATION-001`, `npm install` informó **12 vulnerabilidades: 5
moderate, 6 high, 1 critical**. No se ejecutó `npm audit fix` ni
`npm audit fix --force` a propósito: podría introducir cambios de versión
incompatibles sin control, y la instrucción explícita fue posponerlo hasta
cerrar la consolidación. Revisar con `npm audit` cuándo quieras auditarlo,
decidiendo caso por caso qué actualizar; no aplicar `--force` sin revisar el
changelog de cada paquete afectado.

## LA-025 — confirmar que un trabajo no bloquea la interfaz

Estado: `pending`.

Ejecutar `rebuild-and-start-luxy.bat`, terminar un trabajo manteniendo Luxy en
primer plano y comprobar que no aparece el aviso nativo de Electron. Al acabar,
los desplegables y campos de Trabajos, Conversaciones y Laboratorio deben seguir
respondiendo. Los avisos sí deben conservarse cuando Luxy esté minimizado o en
segundo plano.

## LA-024 — validar espacios de trabajo persistentes

Estado: `pending` — requiere publicar Gateway y reconstruir Desktop/agente.

1. Ejecutar `deploy-gateway.bat` desde la carpeta principal de Luxy.
2. Ejecutar `rebuild-and-start-luxy.bat` desde esa misma carpeta.
3. En Trabajos, pulsar **Preparar carpeta**, abrirla y crear un archivo de
   contexto antes de enviar la tarea.
4. Ejecutar una tarea que lea ese archivo; al terminar, cambiar de pantalla y
   volver. El mismo worktree debe seguir seleccionado.
5. Ejecutar otra tarea y comprobar en el detalle que conserva exactamente la
   misma ruta y rama, sin crear otra carpeta.

No requiere commit, push ni migración. El deploy sólo publica el contrato nuevo
de Gateway; no se ha hecho automáticamente.

## LA-023 — desplegar manualmente el contrato Hunyuan del Gateway

Estado: `pending` — requiere acción explícita de Daniel.

Ejecutar por doble clic `deploy-gateway.bat` desde la raíz del worktree. El
script compila Shared/Gateway, prepara un dry-run y pide escribir `DESPLEGAR`
antes de publicar. Usa `--keep-vars`, no cambia secretos y no aplica
migraciones. Tras terminar, esperar unos segundos y comprobar que desaparece el
aviso 422 del agente.

Este archivo sólo contiene acciones que una IA no debe ejecutar por su cuenta.
No repetir una acción marcada como completada sin una razón nueva.

## LA-066 — validar la rama de consolidación al finalizar

> Antes `LA-023`: renumerada el 2026-10-14 porque el número estaba repetido.

Estado: `pending`

Cuando termine `CONSOLIDATE-WORKTREES-001`, abrir Luxy desde esa rama y validar
Trabajos, workspaces y el historial antes de retirar worktrees antiguos.

## LA-021 — comprobar el historial tras reiniciar Studio

Estado: `pending`

En **Trabajos**, verificar que desaparece el bloque técnico que decía
`invalid_enum_value` para `provider: hunyuan` y que el historial vuelve a listar
los trabajos. No crear ni reintentar un trabajo para esta comprobación.

## LA-065 — validar inicialización automática de Git

> Antes `LA-022`: renumerada el 2026-10-14 porque el número estaba repetido.

Estado: `pending`

Reconstruir y reiniciar Desktop/agente desde el worktree de `F4.8-T1`. Configurar
un proyecto editable que no tenga `.git` y lanzar un trabajo que escriba
archivos. Comprobar que aparece `inicializando repositorio Git`, que se crea el
commit local `estado inicial`, que `.env` y `node_modules` no entran en él y que
el trabajo continúa en un worktree `luxy/...`.

No se crea remoto ni se hace push. Si se cancela el trabajo, conservar el
worktree y sus cambios para inspección.

## LA-022 — validar reanudación del mismo worktree

Estado: `pending`

Precondiciones completadas el 2026-08-10: Desktop reconstruido y arrancado desde
este worktree; Gateway desplegado en la versión
`a5cb5ba8-34d9-4cca-85ba-e02f95e3942f` y `/health` HTTP 200. El bundle actual
incluye el timeout ampliado del proveedor.

Después de reconstruir Desktop/agente, lanzar una tarea que cree al menos un
archivo y provocar un fallo temporal del proveedor. En el detalle, pulsar
**Reintentar trabajo** y aceptar. Debe aparecer `reanudando worktree aislado` y
la ruta/rama `luxy/...` debe ser la misma del intento anterior. El nuevo ID
audita el segundo intento, pero no debe crear una segunda carpeta ni una página
vacía.

Tras F4.8-T4, comprobar además que el primer mensaje del modelo reanudado no
anuncia una nueva “llamada 1” como si no existiera trabajo previo: debe revisar
`git_status` y continuar desde los archivos actuales. Un HTTP 503 visible debe
registrarse como fallo del proveedor, no como creación de un worktree nuevo.

## LA-001 — abrir el checkpoint en VS Code

Estado: `pending`

```powershell
Set-Location "$env:USERPROFILE\AppData\Local\Luxy\worktrees\luxy-work-update-001"
code .
```

Resultado esperado: VS Code abre la rama aislada, no la carpeta original de
Luxy.

## LA-002 — capturar estado real antes de continuar

Estado: `done` — 2026-08-05, ejecutado por Claude Code dentro del worktree.

Sólo comandos de lectura. Resultado: rama `luxy/work-update-001-studio`, HEAD
`61fb7ee`, migraciones `0001`–`0006` presentes e intactas y los tres parches
finales aplicados. Detalle en `CHANGELOG-WORK.md` y `TEST-RESULTS.md`. No hace
falta repetirlo salvo que cambie el worktree desde fuera.

Ejecutar en la terminal de VS Code y pegar la salida a la IA:

```powershell
git status --short --branch
git diff --stat
Get-ChildItem .\supabase\migrations\*.sql | Select-Object Name
```

Después comprobar únicamente los parches finales conocidos:

```powershell
$downloads = Join-Path $env:USERPROFILE "Downloads"
$patches = @(
    "luxy-conversations-signal-finalization.patch",
    "luxy-conversations-outcome-token-finalization-fix.patch",
    "luxy-conversations-feedback-single-click-fix.patch"
)

foreach ($name in $patches) {
    $path = Join-Path $downloads $name
    if (Test-Path $path) {
        git apply --reverse --check $path 2>$null
        [pscustomobject]@{
            Patch = $name
            Present = ($LASTEXITCODE -eq 0)
        }
    }
}
```

No ejecutar `git apply`, `git reset`, `git checkout --`, commit, push ni
migraciones durante esta comprobación.

## LA-003 — arrancar Gateway local

Estado: `cuando haga falta probar Desktop`

```powershell
Set-Location "$env:USERPROFILE\AppData\Local\Luxy\worktrees\luxy-work-update-001\apps\gateway"
npx.cmd wrangler dev
```

Dejar esa PowerShell abierta. Resultado esperado:
`Ready on http://localhost:8787`.

## LA-004 — arrancar Luxy Desktop con el perfil aislado

Estado: `cuando haga falta probar Desktop`

```powershell
$realLocal = Join-Path $env:USERPROFILE "AppData\Local"
$profileRoot = Join-Path $realLocal "Luxy\test-profiles\studio-001"
$repository = Join-Path $realLocal "Luxy\worktrees\luxy-work-update-001"

$env:APPDATA = Join-Path $profileRoot "Roaming"
$env:LOCALAPPDATA = Join-Path $profileRoot "Local"

Set-Location $repository
npm.cmd run desktop:dev
```

## LA-005 — prompt inicial para Claude o Codex

Estado: `disponible`

```text
Continúa Luxy desde el estado real del repositorio. Lee primero AGENTS.md,
CLAUDE.md, PROJECT-STATE.md, CURRENT-TASK.md, MASTER-PLAN.md, DECISIONS.md,
CHANGELOG-WORK.md, TEST-RESULTS.md, LOCAL-ACTIONS.md y AI-WORK-PROTOCOL.md.
No repitas la auditoría, no limpies cambios y no hagas commit, push, deploy ni
migraciones. Confirma el ID activo, contrasta git status/diff y continúa el
siguiente paso documentado. Actualiza la documentación después de cada paso.
```

## LA-006 — repetir la prueba de la web larga

Estado: `listo para ejecutar` — actualizado 2026-08-05 tras `P0.3b`.

**Lo que ya no hace falta demostrar:** las dos ejecuciones del 5 de agosto
(`LUX-YJT9` y `LUX-8B8T`) terminaron bien —`done_marker`, `finish_reason: stop`,
sin aborto— y llegaron enteras: 7.716 y 7.691 caracteres. El corte era el tope
de guardado de 4.000, ya corregido. Esta repetición sirve para **confirmar el
arreglo**, no para volver a diagnosticar.

Espera ver la respuesta completa y el panel de memoria de vuelta.

Antes hay que **reconstruir y reiniciar Desktop**: el corte estaba en el agente,
así que un Studio ya abierto sigue usando el código viejo. Ver `LA-004`.

- Proveedor y modelo: la conexión `hcnsec`, modelo `Kimi-K2.6`.
- Timeout efectivo: 3.600.000 ms (el del trabajo; las conversaciones no usan el
  tope corto de 5 min).
- `max_tokens` efectivo: **8.192**. Es el valor por defecto del catálogo, y para
  una página de 1.000–2.000 líneas probablemente se quede corto: ver `LA-007`.
- Coste esperado: del orden del anterior, unos 4,3 ¥ por generación completa.
- Qué debe devolver Daniel, sin secretos: la línea de evento del trabajo que
  empieza por `diagnostico de la respuesta:`. Lleva `final=`, `finishReason=`,
  `aborto=`, `duracion=`, `timeout=`, `maxTokens=`, `tokens=` y `caracteres=`.
  Con eso se decide si el corte se acabó o si queda otra causa.

Lecturas esperadas si todo va bien: `final=done_marker` o `final=body_closed`,
`aborto=ninguno` y la página entera. Si vuelve a salir `final=local_end`, el
cierre local sigue disparándose y hay que mirar otra vez el lado de Luxy. Si
sale `finishReason=length`, entonces sí era el tope de tokens y toca `LA-007`.

## LA-007 — confirmar el tope real de salida por modelo

Estado: `pending` — **confirmado que hace falta**, 2026-08-05.

Ya no es una sospecha: el trabajo `LUX-3966` con KAT Coder Pro v2.5 terminó con
`finish_reason: length` y exactamente **8.192 tokens de salida**, es decir
22.574 caracteres, unas 700 líneas de HTML. El tope se alcanza de verdad.

El catálogo usa el valor genérico de 8.192 para todos los modelos y **nunca se ha
verificado** por modelo. En la consola del proveedor o en su documentación,
confirmar el `max_tokens` máximo que aceptan `Kimi-K2.6` y `kat-coder-pro-v2.5`.

No lo subo por mi cuenta: poner un número inventado provocaría errores 400 del
proveedor o respuestas cortadas de otra forma. Con el dato real, el cambio es una
línea en `packages/shared/src/models/catalog.ts`.

## LA-011 — decidir dónde vive un artefacto largo

Estado: **`resuelta` el 2026-08-06.** Daniel eligió **archivo en su disco**, con
el tope de 2 MB propuesto. Implementado en `P0.6c`; ya no bloquea nada.

`P0.6a` y `P0.6b` ya unen los fragmentos de una respuesta continuada, pero el
documento sigue viviendo en el `resultSummary` de cada trabajo. `D-013` dice que
eso no puede ser el almacén, y `D-020` insiste: cuando algo no quepa, la ruta es
el artefacto, no subir el tope.

No escribo código hasta que esto esté decidido, porque el almacenamiento marca
los límites de seguridad de todo lo demás.

Propuesta, para aprobar o corregir:

- lo escribe **el agente**, en `%LOCALAPPDATA%\Luxy\artifacts\<jobId>\<nombre>`;
- ruta validada con `paths.ts`, nunca fuera de esa carpeta, sin `..` ni rutas
  absolutas venidas del modelo;
- tope por archivo y por trabajo, con aviso explícito al alcanzarlo;
- el gateway guarda **sólo la referencia** en la metadata: nombre, tamaño, hash
  y trabajo de origen. Ningún contenido sale de la máquina;
- Studio abre la carpeta; no sirve el archivo por HTTP.

Coste 0 €, sin Supabase Storage, sin servicios facturables y sin abrir puertos.

Qué necesito de Daniel: sí/no a esa ubicación, y si el tope por archivo debe ser
algo distinto de 2 MB.

## LA-012 — confirmar que el sondeo ya no desborda Supabase

Estado: `pending` — abierta el 2026-08-06 tras `P0.8`.

Observado por Daniel: **29.432 peticiones al API Gateway en 60 minutos**, 100 %
de éxito, con el mismo bloque repitiéndose cada menos de 3 s en `wrangler`.
Causa demostrada y corregida en `P0.8`: Studio pedía el detalle de cada
respuesta terminada cada 1,5 s.

El arreglo está en el renderer, así que **hace falta reconstruir y reiniciar
Studio**: uno ya abierto sigue con el código viejo (ver `LA-004`).

Cubre también `P0.9`: durante una generación en esta máquina el texto ya no se
pide por red, sale del bus de eventos del agente local.

Qué mirar después, con Studio abierto y sin ninguna respuesta corriendo:

- en `wrangler`, el bloque debe pasar a repetirse cada ~10 s, y con la ventana
  de Studio en segundo plano cada ~60 s;
- ya **no** deben aparecer varias líneas `GET /api/studio/jobs/<uuid>` seguidas.
  Tampoco durante una generación: con `P0.9`, mientras el modelo escribe debería
  verse el texto avanzar en pantalla **sin** peticiones nuevas, y una sola
  ráfaga corta al terminar;
- en el panel de Supabase, «Total Requests» de la última hora debería bajar de
  ~29.000 a unos pocos miles.

Lo que seguirá apareciendo y es correcto: `POST /api/jobs/claim` cada 2 s,
`POST /api/machines/heartbeat` cada 10 s y `GET /api/approvals/pending`. Es el
agente, y es la decisión de arquitectura `0001`: sin puertos abiertos, sondea él.
Suma unas 1.800 reclamaciones a la hora.

Decisión tuya, si aun así quieres bajarlo: `pollIntervalMs` en
`%APPDATA%\Luxy\config.json` admite hasta 60.000 ms. Subirlo a 5.000 deja las
reclamaciones en ~720/h a cambio de que un trabajo tarde hasta 5 s en arrancar.
No lo cambio yo: es tu configuración de máquina y no está en el repositorio.

## LA-013 — completar el push

Estado: **`completada` — verificada el 2026-08-09.**

La rama local y `origin/feat/luxy-desktop` apuntan ambas a `59870c6`. Las
instrucciones inferiores se conservan como registro histórico; no hay que
repetir el push.

Daniel autorizó commit y push. El commit está hecho: `af095b3` sobre
`feat/luxy-desktop`, 33 archivos, +2.849/−116. **El push lo rechazó el sistema
de permisos del entorno**, así que la rama sigue sólo en este disco.

La rama no tiene upstream todavía, por eso hace falta `-u`:

```powershell
git push -u origin feat/luxy-desktop
```

Los archivos sin seguimiento se quedaron fuera a propósito y **no deben
commitearse**: `Claves Luxy Supabase test.txt`, `Luxy claves API.txt`, el
handoff duplicado y `Web demos/`. Los dos primeros contienen credenciales.

## LA-014 — leer el catálogo real de la pasarela

Estado: **`completada` por decisión — 2026-08-09.**

La segunda lectura mostró `/api/pricing` con 200 y 0 entradas, `/v1/pricing`
con 404 y `/api/models` con 200 y 0 entradas. Daniel decidió que, si la
pasarela no publica precios, Luxy no debe consultarlos. `F4.1-T5` elimina esos
sondeos; el botón actualiza únicamente la lista de modelos.

La lectura devolvió 22 modelos y cero precios reconocibles. Falta repetir
**Consultar a la pasarela** con el diagnóstico de tres rutas incorporado en
`F4.1-T3`; esa segunda lectura debe indicar código HTTP, claves superiores y
número de entradas por ruta.

En Studio → **Modelos** hay un panel nuevo, «Catálogo real de la conexión», con
el botón **Consultar a la pasarela**. Hace dos peticiones con tu clave —
`/v1/models` y `/api/pricing`— y guarda el resultado con fecha en
`%LOCALAPPDATA%\Luxy\catalog\hcnsec.json`.

Hace falta reconstruir y reiniciar Studio antes (`LA-004`). **Si no ves el panel,
es que sigues con el build anterior.**

Va junto con el arreglo de `F4.1-T2`: hasta ahora la pantalla de Modelos decía
«no disponible» de los 19 modelos porque interpretaba una lista vacía como «no
sirve ninguno». Tras reconstruir dirá «sin comprobar», y tras pulsar el botón
dirá la verdad.

Qué necesito de vuelta, y no lleva secretos: ese archivo JSON, o una captura del
panel. Con eso:

- se ajusta el parseo si la pasarela devuelve otra forma;
- se traducen los multiplicadores a coste real, que ahora **no** se convierten
  a propósito: sin saber la unidad de crédito, un número inventado sería peor
  que ninguno;
- se lleva el `maxOutputTokens` verificado al catálogo, que es lo que cierra
  `LA-007` y `F2.14`.

Si el botón da un error, el mensaje es el que devolvió la pasarela: pégalo tal
cual.

## LA-015 — el Worker apunta al proyecto de Supabase equivocado

Estado: **`resuelta` el 2026-08-07.** Daniel corrigió `SUPABASE_URL` y
`SUPABASE_SERVICE_ROLE_KEY`, puso un `MACHINE_REGISTRATION_SECRET` nuevo y
volvió a registrar `portatil-clase`. Studio muestra 30 trabajos y la máquina
conectada. **Pendiente derivado: el PC también tendrá que re-registrarse**, su
token vive en el proyecto viejo.

**Demostrado con el log del Worker**, no supuesto:

| Quién                     | Proyecto                                                                     |
| ------------------------- | ---------------------------------------------------------------------------- |
| Worker desplegado         | ``swpal…` (el proyecto antiguo)` (esquema antiguo, `jobs` sin `created_via`) |
| Datos reales y SQL Editor | `ikkni…` — `luxy-studio-test`, 23 columnas                                   |

Hay que apuntar el Worker al segundo. Los valores salen de Supabase →
`luxy-studio-test` → **Project Settings → API**:

```powershell
cd C:\Users\daniel\Desktop\Luxy\apps\gateway
npx.cmd wrangler secret put SUPABASE_URL
# https://<ref-de-luxy-studio-test>.supabase.co
npx.cmd wrangler secret put SUPABASE_SERVICE_ROLE_KEY
# la clave service_role DE ESE proyecto
```

Comprobación, sin adivinar: `npx.cmd wrangler tail --format pretty` y abrir
Trabajos. Si sigue fallando, la línea dirá `supabaseHost`; tiene que leer
`ikkni…`. Si lee el otro, el secreto no se aplicó.

Consecuencia esperada: el token de máquina de `portatil-clase` vive en el
proyecto viejo. Al cambiar, Luxy puede decir que el token no vale y habrá que
registrar la máquina otra vez desde Ajustes. No se pierde nada: los trabajos y
conversaciones están en `luxy-studio-test`.

Conviene además revisar que `apps/gateway/.dev.vars` apunte al mismo proyecto,
para que local y desplegado no vuelvan a divergir. Ese archivo no lo puede leer
la IA.

## LA-016 — retirar el portátil sin perder nada

Estado: **`completada` en Git — verificada el 2026-08-09.**

Los dos destinos remotos existen: `origin/feat/luxy-desktop` contiene el
checkpoint actual y `origin/luxy/phase-4d-session-host` apunta a `e27aa05`, el
commit de rescate. Las claves y `secrets.enc` siguen siendo material local y no
se incorporan al repositorio.

`portatil-clase` se va a retirar. Lo que está sólo en su disco desaparece.

### Lo que hay que subir, y no está en GitHub

```powershell
cd C:\Users\daniel\Desktop\Luxy
git push                                   # 265fd64, catalogo real + diagnostico

cd $env:LOCALAPPDATA\Luxy\worktrees\phase-4d-session-host
git push -u origin luxy/phase-4d-session-host   # e27aa05, fase 4d de Remote
```

El segundo se rescató el 2026-08-07: `session-host.ts` (611 líneas) y su prueba
(436) **no estaban en ningún commit**. El resto de ese worktree ya coincidía con
el repositorio.

Revisado y descartado: el worktree `luxy-work-update-001` es una foto **anterior**
a lo ya commiteado (no tiene `continuation.ts` ni `response-matrix.test.ts`), y
su contenido entró con `9012eda`. No hay nada que rescatar ahí.

### Lo que no puede subirse y hay que llevarse aparte

- la **clave de la API china** (está en tus archivos de claves del escritorio);
- el **`MACHINE_REGISTRATION_SECRET`** que generaste hoy;
- saber que **`secrets.enc` no es portable**: va cifrado contra la cuenta de
  Windows de este equipo. En el nuevo se vuelven a escribir las claves a mano.

Todo lo demás sobrevive solo: el gateway está desplegado y los datos están en
Supabase.

### Antes de apagarlo por última vez

```powershell
Get-ChildItem "$env:LOCALAPPDATA\Luxy\worktrees" -Directory | ForEach-Object {
    $n = (git -C $_.FullName status --porcelain 2>$null | Measure-Object).Count
    if ($n -gt 0) { "$($_.Name): $n archivos sin guardar" }
}
```

Si sale algún nombre, ahí queda trabajo sin commitear. Hay 16 worktrees en este
equipo y sólo dos tenían cambios.

## Operaciones no autorizadas

- Commit del checkpoint: **autorizado y hecho** el 2026-08-06 (`af095b3`).
- Push del checkpoint: autorizado, ejecutado y verificado (`LA-013`).
- Deploy de Wrangler: autorizado y ejecutado por Daniel el 2026-08-07; cualquier
  despliegue nuevo vuelve a requerir autorización.
- Aplicar `0005`, `0006` o cualquier migración: no autorizado.
- Producción: no autorizada.

## LA-017 — comprobar la evidencia local por modelo

Estado: `pending` — abierta el 2026-08-09 tras `F4.2-T1` y ampliada tras
`F4.2-T2`.

Reconstruye/reinicia Studio y abre **Modelos**. Cada modelo usado en el historial
revisado debe mostrar tasa de completas, mediana y finales problemáticos. Los
modelos sin muestra deben decir «sin ejecuciones atribuibles».

Comprobaciones concretas:

1. navegar fuera de Modelos y volver no produce sondeo continuo;
2. una cancelación aparece «aparte» y no baja la tasa del modelo;
3. un trabajo antiguo sin `responseOutcome` pero con estado `completed` cuenta
   como completo;
4. si falla la lectura del historial, aparece un aviso y el catálogo sigue
   visible.
5. crear un trabajo eligiendo un modelo exacto y comprobar que sus métricas
   aparecen bajo ese modelo;
6. crear otro trabajo eligiendo sólo una familia o su predeterminado y comprobar
   que aparece bajo el `apiModel` exacto realmente usado, no como trabajo sin
   atribución;
7. cancelar una respuesta en curso y comprobar que la cancelación se suma
   «aparte», bajo el modelo efectivo, sin reducir la tasa de completas.
8. encima del catálogo debe aparecer «Evidencia local: N trabajos revisados»;
9. con menos de 1.000 trabajos debe decir «historial reciente completo»;
10. si aparece «el gateway no avanzó al paginar», Studio está conectado a una
    versión anterior del Gateway. La prueba de paginación debe repetirse con el
    Gateway local actualizado o después de un despliegue expresamente
    autorizado;
11. entrar una vez en Modelos puede hacer varias lecturas consecutivas de 100,
    pero quedarse en la pantalla no debe repetirlas ni iniciar polling.

Antes de probar, reconstruye y reinicia tanto Studio como el agente. El campo
`executedModel` viaja desde el agente al gateway; dejar un agente antiguo en
ejecución haría que los trabajos nuevos siguieran sin esa evidencia.

`F4.2-T3` también cambia el Gateway. Reiniciar sólo Studio no actualiza la pieza
desplegada; no se ha hecho deploy en este paso porque necesita autorización.

## LA-018 — comprobar el catálogo del Laboratorio

Estado: `pending` — abierta el 2026-08-09 tras `F4.3-T1`.

Actualización 2026-08-11 (`F4.3-T11`): reiniciar Desktop/agente y confirmar que
Laboratorio ya no ofrece `Qwen3.5-397B-A17B` ni `Qwen3.6-35B-A3B`; debe usar los
modelos del último snapshot. Una evaluación activa debe desaparecer por sí sola
en unos 5 segundos tras terminar. Un 503 debe mostrar «Duración hasta el fallo»
y el grupo «Par terminado», nunca aparentar una respuesta válida.

Reconstruye/reinicia Studio y abre **Laboratorio** en la navegación lateral.

Comprobaciones concretas:

1. aparecen exactamente 8 pruebas definidas;
2. están rapidez, código, frontend, español, instrucciones, JSON, contexto largo
   y tool calling;
3. cada tarjeta muestra versión, identificador, prompt exacto, criterios y
   capacidades requeridas;
4. las seis pruebas que dependen de datos indican «fixture disponible», junto a
   su identificador, tipo y número de caracteres;
5. el aviso superior dice que sólo las pruebas automáticas pueden ejecutarse,
   que requieren confirmación, pueden consumir tokens y no se consulta precio;
6. rapidez, instrucciones, JSON y contexto largo pueden habilitar **Ejecutar
   prueba individual**; las otras cuatro muestran su motivo de bloqueo;
7. la navegación a Modelos y al resto de secciones sigue funcionando;
8. rapidez, instrucciones, JSON y contexto largo muestran «validador local»;
9. código muestra «runner aislado pendiente», frontend y español «revisión
   manual», y tool calling «traza pendiente».
10. en «Preparar una prueba», cambiar la prueba actualiza la lista de modelos
    compatibles y la longitud del prompt;
11. contexto largo muestra la fixture `numbered-context-anchors-v1` y una vista
    previa mucho mayor que las pruebas cortas;
12. el selector aclara que filtra capacidades declaradas y no verificadas;
13. abrir «Ver prompt final completo» muestra cabecera, instrucciones y, cuando
    corresponde, la fixture entre delimitadores;
14. cambiar prueba o modelo no crea trabajos ni produce peticiones al Gateway.
15. aparece una confirmación de consumo; al cambiar prueba o modelo se desmarca
    automáticamente;
16. «Resultados guardados» hace una lectura de los últimos 100 trabajos al
    abrir; si no hay evaluaciones muestra un estado vacío y no vuelve a pedir
    datos por sí solo;
17. pulsar «Actualizar» repite sólo esa lectura. Cambiar prueba/modelo no la
    repite ni crea trabajos.
18. si existe una evaluación activa válida, aparece un panel separado con ID,
    prueba, modelo y estado; no cambia solo mientras se observa la pantalla.
19. un trabajo fallido nuevo aparece `Sin puntuar` con motivo de fallo; un
    trabajo antiguo/interrumpido sin contrato aparece **Sin resultado validado**,
    no `No supera los checks`.
20. con 1 o 2 resultados puntuados del mismo modelo/prueba, **Evidencia
    descriptiva** dice `Muestra insuficiente`; sólo desde 3 muestra porcentaje;
21. cancelados y fallos operativos aumentan `sin puntuar`, pero no alteran tasa,
    mediana de duración ni tokens.
22. cambiar **Modo de ejecución** a **Comparar dos modelos**: aparece Modelo B,
    no permite repetir el modelo exacto y avisa si la máquina no ofrece su
    proveedor;
    El selector de prueba debe mostrar sólo 4 opciones automáticas; Frontend,
    Código, Español y Tool calling sólo aparecen en las fichas inferiores;
23. marcar la confirmación y pulsar el botón sólo hasta ver el diálogo: debe
    enumerar A, B, máquina, dos ejecuciones y ausencia de precios. Pulsar
    **Cancelar** no crea trabajos ni consume tokens;
24. prueba real opcional: aceptar el diálogo crea dos IDs y ambos aparecen en
    **Evaluación activa** tras Actualizar. Esta acción sí llama a los modelos y
    puede consumir tokens; no es necesaria para validar la interfaz.
25. cuando exista un par guardado, **Comparaciones controladas** debe mostrar un
    único grupo con A y B. Si sólo existe A o un miembro terminó sin resultado,
    debe indicarlo como parcial/sin validar, nunca elegir ganador ni buscar otro
    trabajo cercano para completar el par.
26. en **Resultados guardados**, abrir **Ver evidencia reproducible**: comprobar
    proveedor, proyecto, máquina, modo, scoring, prompt y respuesta completos;
    cerrar/abrir el detalle no realiza red;
27. con menos de dos modelos que tengan 3 resultados puntuados de la misma
    prueba/versión, **Recomendación local** debe decir **Sin recomendación**;
28. al alcanzar ese umbral, debe mostrar una propuesta provisional y su razón.
    Un empate real sigue sin ganador; cancelados/fallos operativos no empeoran la
    tasa;
29. pulsar **Seleccionar modelo** sólo cambia Modelo A. La casilla de confirmación
    queda desmarcada y no se crea ningún trabajo.

Esta comprobación necesita reconstruir Desktop y tener accesible el Gateway ya
configurado para leer el historial. No requiere agente activo, clave de
proveedor, ejecución real ni deploy nuevo.

`F4.3-T5` no añade ningún cambio visual ni una acción manual nueva: prepara la
validación del cierre en Gateway, pero no crea trabajos. No se debe intentar
fabricar una evaluación mediante API para probarlo; la cobertura automatizada
comprueba ese contrato sin consumir tokens.

## LA-019 — primera evaluación individual

Estado: `pending` — requiere decisión de Daniel porque consume tokens.

Requisitos: reconstruir/reiniciar Desktop y agente con este worktree, y usar un
Gateway construido con `F4.3-T7`. El Gateway desplegado anteriormente no conoce
este contrato; no se ha desplegado nada en este paso. El código está en el
checkpoint local de Modelos/Laboratorio, todavía sin push.

Prueba mínima recomendada:

1. abrir **Laboratorio** y seleccionar **Rapidez de respuesta corta**;
2. elegir una máquina conectada, proyecto y un modelo exacto que se quiera
   probar;
3. comprobar que el precio aparece como desconocido, sin peticiones de precio;
4. marcar la confirmación y pulsar **Ejecutar prueba individual**;
5. revisar el diálogo: debe repetir prueba, modelo y máquina. Cancelar no crea
   nada; aceptar sí puede consumir tokens;
6. al aceptar aparece un `LUX-…`; seguirlo en **Trabajos**;
7. mientras esté activo, Laboratorio debe bloquear una segunda evaluación;
8. para probar cancelación, pulsar **Cancelar** y rechazar el diálogo: no cambia
   nada. Aceptarlo una vez deja el botón como **Cancelación solicitada** y no
   permite repetirlo;
9. pulsar **Actualizar** hasta que el agente confirme el cierre: una cancelación
   debe aparecer `Sin puntuar`, nunca como fallo;
10. si se deja terminar, pulsar **Actualizar**: debe aparecer `Validada` sólo si la salida
    fue exactamente `LISTO`; cualquier corte queda `Sin puntuar`;
11. no debe existir worktree, diff, memoria ni comprobaciones de proyecto.

No probar todavía Código, Frontend, Español o Tool calling: Gateway debe
rechazarlos y no existe un runner seguro para puntuarlos.

## LA-008 — migración al ordenador nuevo: hecha

Estado: **`completada` el 2026-08-05 22:05**

El ordenador `N-2278` ya no se va a usar nunca más. Todo su trabajo está aquí.

- Repositorio activo: `C:\Users\Daniel\Desktop\proyecto github\Luxy`
- Rama activa: `luxy/work-update-001-studio` sobre `61fb7ee`
- Encima: **60 archivos modificados o nuevos, +7.997 / −128, sin commitear**

Respaldos, **fuera** del repositorio, en `C:\Users\Daniel\Desktop\luxy-recuperado\`:

| Carpeta o archivo                     | Contenido                                                                 |
| ------------------------------------- | ------------------------------------------------------------------------- |
| `luxy-work-update-001\`               | copia íntegra del worktree, 307 archivos                                  |
| `luxy-work-update-001-COMPLETO.patch` | el mismo delta como parche, aplica limpio sobre `61fb7ee`                 |
| `parches\`                            | los 12 `.patch` históricos y los handoffs                                 |
| `docs-de-esta-copia-2026-08-05\`      | los documentos desactualizados que tenía esta copia antes de la migración |

Se ejecutó `git worktree prune`: los metadatos apuntaban a
`C:\Users\daniel\AppData\Local\Luxy\worktrees\...`, rutas de una máquina que
ya no existe, y bloqueaban el `checkout` de la rama. Sin esa poda no se podía
continuar. No borró ningún commit.

### Pendiente

`%APPDATA%\Luxy\config.json` **no se copió**: contiene el token de máquina. Para
volver a ejecutar el agente en este ordenador hace falta:

```powershell
npm run setup:machine
```

### Riesgo abierto

Esas 7.997 líneas siguen sin estar en ningún commit. Sobreviven porque hay dos
copias fuera del repositorio, no porque git las guarde. Es exactamente el
supuesto de `D-016`, que sigue sin aceptarse.

## LA-010 — dejar este ordenador operativo

Estado: **`parcial` el 2026-08-05**. Falta únicamente información que sólo
tiene Daniel.

El commit `9012eda` trajo el trabajo, pero **el código no basta para ejecutar**:
la configuración de máquina y los secretos viven fuera del repositorio a
propósito, y el ordenador `N-2278` ya no responde por red (se comprobó).

### Hecho

| Qué                             | Dónde                    | Estado                                                                                     |
| ------------------------------- | ------------------------ | ------------------------------------------------------------------------------------------ |
| Claves de la API China          | `.env.providers`         | escrito; ignorado por git                                                                  |
| Secreto de registro de máquina  | `apps/gateway/.dev.vars` | generado aquí, 24 bytes aleatorios                                                         |
| `service_role` de Supabase      | `apps/gateway/.dev.vars` | puesto                                                                                     |
| Secreto del webhook de Telegram | `apps/gateway/.dev.vars` | puesto                                                                                     |
| Herramientas                    | sistema                  | `node`, `npm`, `git`, `claude` y `codex` presentes; `wrangler` sólo como dependencia local |

Las tres variables de `.env.providers` apuntan a la **misma** conexión
(`https://api.hcnsec.cn/v1`, `DEFAULT_CONNECTIONS` del catálogo): hay una sola
clave para DeepSeek, GLM, Kimi y el resto.

### Pendiente, y por qué bloquea

`apps/gateway/.dev.vars` tiene cuatro valores `PENDIENTE_`. Sin ellos
`envSchema` no valida y el gateway no arranca, y sin gateway no hay registro de
máquina, luego no hay `config.json`, luego no hay agente ni Studio.

- `SUPABASE_URL`: no aparece en ningún archivo. Las claves nuevas
  (`sb_publishable_`, `sb_secret_`) no la codifican, al contrario que las
  antiguas en formato JWT.
- `TELEGRAM_BOT_TOKEN`, `TELEGRAM_ADMIN_USER_ID` y `TELEGRAM_ALLOWED_CHAT_IDS`:
  `envSchema` los exige aunque sólo se quiera usar Studio.

Además hay una duda de estado real, no de configuración: según
`PROJECT-STATE.md` las migraciones **nunca se han ejecutado contra un Postgres
real**. Si ese proyecto de Supabase está vacío, aplicar
`supabase/migrations/0001`–`0006` es un paso que necesita autorización explícita
de Daniel.

### Aviso sobre el asistente

`npm run setup:machine` pide una URL de gateway y **rechaza lo que no empiece
por `https://`**. `wrangler dev` sirve en `http://localhost:8787`. Con el
gateway en local hay que escribir `config.json` a mano o usar un túnel.
## LA-020 — integrar y comprobar la trazabilidad de Trabajos

Estado: `parcial` — validación automática completa, commit local y Studio
reiniciado el 2026-08-20; falta integrar y desplegar el Gateway con autorización.

El cambio está aislado en la rama `luxy/ux-001-detalle-trabajo`. Antes de probar
la interfaz, Daniel debe aprobar el commit e integrar el cambio conforme al flujo
de worktrees. Después hay que reconstruir Shared, Agent y Desktop. El Gateway
también cambia: su despliegue requiere autorización explícita y no se ha hecho.

Con las tres piezas actualizadas, crea un trabajo HTTP agentic nuevo (por ejemplo
MiniMax) y abre **Trabajos**. El detalle debe mostrar `Llamadas al modelo`,
`Herramientas ejecutadas`, la ruta de **Carpeta de trabajo** y el botón **Abrir en
el Explorador**. Un trabajo anterior debe decir `No registradas`; no se estima la
cifra retrospectivamente. Si la tarea se ejecutó en otra máquina o ya se descartó
el worktree, el botón debe explicar que la carpeta no está disponible localmente.

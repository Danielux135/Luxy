# Continuar Luxy Remote — estado y siguientes pasos

Remote está en desarrollo desde el 24/11/2026 (D-116, D-117 y D-118).
El bloque de trabajo es `F8-REMOTE-001` en CURRENT-TASK.md.

## Ver, controlar y escuchar otro PC

Abre **Luxy-portable** para entrar en el visor. Si el PC ya tiene configuración de Luxy, el visor usa su gateway. En un PC nuevo, un portable preparado para tu gateway también abre el visor directamente. En ese primer inicio, usa la invitación para emparejar el equipo. El portable genérico en un PC nuevo abre Studio para configurar el gateway. En Luxy de Inicio también puedes elegir **Luxy Remote → Conectar con otro PC…** en la bandeja.

Elige el equipo emparejado, marca **Solicitar ratón y teclado** si lo necesitas y pulsa **Solicitar asistencia puntual**. Quien comparte el equipo acepta o rechaza esa solicitud, incluso si ya autorizó a ese visor en otra ocasión. Con un solo aparato emparejado el anfitrión abre su buzón automáticamente. Si hay varios, puedes elegir de cuál recibir solicitudes en su bandeja.

Si Luxy ya se ejecuta como administrador en el anfitrión, la solicitud de pantalla y control muestra tres botones en ese PC. **Ver y controlar** concede teclado y ratón para las aplicaciones del escritorio abierto durante esa sesión. **Solo ver** concede la pantalla. **Rechazar** y Escape cancelan la solicitud. Para usar sólo el teclado local, ve al botón con Tab y pulsa Espacio. Desde la bandeja puedes cortar la sesión. El permiso de control elevado caduca al terminar. El modo recordado conserva su política de permisos y requiere una solicitud atendida para este control.

Para seguir compartiendo vídeo y quitar el control al visitante, pulsa **Retirar ratón y teclado** en la bandeja del anfitrión. Si después quieres volver a conceder el control, solicita una nueva sesión.

La aplicación portátil incluye la captura con el borde de Windows. Los equipos con la captura sin borde autorizada pueden seguir usándola. La primera conexión entre equipos nuevos requiere el emparejamiento de Luxy.

Para cambiar el límite de un equipo, elige el par en **Recibir solicitudes de** y ajusta **Permitir solicitudes**. En el visor puedes marcar **Ratón y teclado** y elegir el **Sonido del equipo remoto** antes de solicitar la sesión. En el equipo compartido, **Ver y escuchar** permite compartir sonido. **Ver, escuchar y controlar** concede también el control. **Solo ver** permite seguir compartiendo vídeo sin esos permisos.

Para escuchar el sonido del anfitrión con auriculares, selecciónalos como salida de Windows en el visor. En Luxy, elige **Sólo en este equipo (silenciar el remoto)**. Luxy envía el sonido al visor y silencia la salida del anfitrión durante la captura. Al terminar, Windows recupera su estado anterior. **En ambos equipos** reproduce el sonido también en el anfitrión. **Sin sonido** es la opción inicial. El botón **Silenciar audio** de la barra afecta a la reproducción del visor.

Con imagen, pulsa **Pantalla completa**. Acerca el puntero al borde superior para desplegar la barra. **F6** devuelve el foco a los controles locales. **Escape** y **Salir de pantalla completa** vuelven a la ventana. Con el control concedido, pulsa **Tomar control remoto** para dirigir el ratón y el teclado al equipo compartido. **Volver al control local** permite trabajar en el visor.

Windows limita la entrada al nivel de privilegios del anfitrión. Si el anfitrión ya se ejecuta como administrador, la aprobación local de la sesión atendida habilita las aplicaciones de su cuenta en el escritorio ordinario. La pantalla de bloqueo y el escritorio seguro de Windows quedan fuera de ese permiso. Mientras la entrada está en pausa se conserva el vídeo y el sonido autorizado.

### Recordar el permiso de un equipo

1. En el equipo compartido, elige el aparato en **Luxy Remote → Recibir solicitudes de** y selecciona el permiso máximo. Esta selección usa el emparejamiento existente.
2. Desde el visor integrado, marca **Solicitar ratón y teclado** si lo necesitas. Selecciona el sonido si lo quieres y deja desmarcados los archivos. Pulsa **Solicitar acceso recordado**.
3. En el equipo compartido, marca **Recordar este permiso** y elige qué conceder. En el visor, completa el alta con Windows Hello. Para volver al mismo equipo, pulsa **Conectar con acceso recordado** y completa la verificación de esa conexión. El anfitrión debe tener la sesión de Windows desbloqueada. Si Luxy se ejecuta allí como administrador, el alta permite guardar pantalla y, si se solicita, sonido. Para conceder teclado y ratón en ese caso, usa **Solicitar asistencia puntual**.
4. **Luxy Remote → Acceso recordado** muestra los permisos por aparato y permite retirarlos conservando el emparejamiento. **Cortar sesión** interrumpe la conexión en curso. **Revocar un aparato o reintentar** retira el emparejamiento. Las transferencias de archivos siguen el flujo atendido.

Si hay un único aparato con acceso recordado, el anfitrión reanuda su escucha al abrir Luxy. Cuando hay varios, elige cuál escuchar en **Recibir solicitudes de**. La opción de sesión atendida sigue disponible para autorizar sólo esa conexión.

## Elegir la calidad del vídeo

En el visor, abre el equipo emparejado y despliega **Calidad del vídeo**. Elige un perfil y pulsa **Guardar ajustes** antes de conectarte, o **Aplicar cambios** durante la sesión. El visor guarda una selección por equipo. Puedes recuperar tu último **Personalizado** después de probar otro perfil.

| Perfil | FPS máximos | Máximo de vídeo | Uso |
| --- | ---: | ---: | --- |
| Por defecto | 96 | 5 Mbps | Configuración validada entre el sobremesa y el portátil. Luxy puede reducir el límite según las condiciones de la conexión. |
| Ahorro | 12 | 1,5 Mbps | Leer documentos y reducir tráfico. |
| Equilibrado | 24 | 4 Mbps | Trabajo de escritorio con un consumo moderado. |
| Alta calidad | 90 | 24 Mbps | Dar al codificador más margen para conservar detalle con movimiento. |

Al modificar una opción se selecciona **Personalizado**. Puedes elegir entre 1 y 144 FPS, de 0,1 a 50 Mbps, resolución nativa o una altura máxima, y priorizar movimiento, detalle o texto. La prioridad con congestión indica si conservar resolución, fluidez o equilibrar ambas. La casilla de adaptación permite que Luxy reduzca su propio techo de envío cuando detecta congestión. Los FPS y el caudal reales dependen de la captura, los dos equipos y la conexión.

El códec también se puede elegir en **Personalizado**. El menú ofrece los formatos que anuncia el visor. Al conectar, ambos equipos negocian el formato utilizado. Un cambio de preferencia de códec durante la sesión entra en vigor en la siguiente conexión. La lectura de FPS del visor indica el formato que está decodificando. **Por defecto** recupera la negociación automática y los límites originales.

Para empaquetar el escritorio desde la raíz usa `npm run desktop:package`. El proceso principal importa módulos de `@luxy/agent/dist` y el subproceso del agente carga `resources/agent/host-entry.js`. Al comprobar un instalador, valida ambos en el paquete y abre la ventana principal desde Inicio.

Para preparar un portable para un gateway, compila el escritorio. Desde `apps/desktop`, ejecuta el siguiente comando de PowerShell con `$origenPublico` igual al origen HTTPS canónico del gateway. Electron Builder añade ese valor a `app.asar/package.json`. En el nuevo PC, el usuario realiza su propio emparejamiento.

```powershell
& '..\..\node_modules\.bin\electron-builder.cmd' --config electron-builder.yml --win portable --x64 --publish never "-c.extraMetadata.luxyViewerGatewayOrigin=$origenPublico"
```

En Windows 11, el anfitrión de ensayo requiere una identidad de paquete y el consentimiento de captura sin borde. «Recibir solicitudes de» comprueba la versión, el editor y el ejecutable. El MSIX de ensayo se instala localmente mediante el cuadro de Windows. Luxy usa el alias privado del paquete. La sesión comienza con el aviso y «Cortar». Al minimizar el cuadro, la bandeja indica la sesión activa y permite mostrar el aviso o cortar. La prueba visual con Google Remote Desktop abierto corresponde a LA-094. Windows puede seguir mostrando un borde si otra aplicación lo requiere para el mismo monitor. [Permiso de captura sin borde](https://learn.microsoft.com/en-us/uwp/api/windows.graphics.capture.graphicscapturesession.isborderrequired)

## 0. Objetivo y alcance

Controlar un PC Windows emparejado desde otro PC, teléfono o tableta.
El visor de ensayo en Windows funciona en Chrome. El 26/11/2026 Daniel pidió que el controlador final de PC abra la sesión en una ventana propia de Luxy y funcione también en equipos sin navegador instalado. D-120 recoge la elección de Electron para la ventana propia de Windows. El tramo .8 desarrolla el visor, la entrada, los archivos, el vídeo y la captura sin borde. Android y Safari en iPhone/iPad podrán compartir código donde las pruebas lo permitan. El portátil controlador usa Windows 11 Home. Daniel completó el inventario del PC de casa (LA-084). El host usa Microsoft Windows 11 Pro 10.0.22631, compilación 22631. `Win32_ComputerSystem.SystemType` devolvió `x64-based PC`. La salida de `powercfg /a` indicó que ninguno de los estados enumerados estaba disponible y que la hibernación estaba deshabilitada.
Ver la pantalla, cambiar de monitor y manejar teclado, ratón y Luxy debe funcionar
también por Internet y sin nadie delante, incluso tras bloqueo o reinicio.
Tras el tramo común (.1–.4), Daniel aprobó en D-118 el diseño del acceso
desatendido. El servicio, la aceptación en pantalla bloqueada y el arranque
antes de iniciar sesión siguen pendientes. Daniel completó LA-080 y LA-084. D-119 fija la conexión directa por Internet entre el controlador y el anfitrión. La prueba de aceptación mantiene a cada uno en su propia red.
Controlar un Android queda para después.

Coste cero, sin tarjeta, VPS ni tiendas de pago. Migraciones, instalaciones,
pruebas en equipos de Daniel y despliegues constan en LOCAL-ACTIONS.md.
Las pruebas automáticas usan dobles. Una protección se comprueba retirándola,
observando al menos una prueba fallida, restaurándola y repitiendo la prueba.

**Ensayo r7 del 27/11/2026.** El ZIP de Windows x64 ya reúne la ventana propia de Electron, el control atendido, los archivos con aceptación y la captura con el permiso de Windows para prescindir de la franja. LA-094 indica cómo probarlos en dos equipos por sus redes habituales y medir las imágenes distintas que llegan al visor. En el portátil, el mejor resultado con H.264 fue 51,5 imágenes distintas/s a 1920 × 1080. Sigue pendiente alcanzar el mínimo de 60 y comprobar el borde en el Windows del PC de casa.

## 1. Base y evidencia

Base de la reanudación: `main` en `6e1426b`. La fase 4c está en `2d1bd4d`;
4d en `e27aa05`, integrada en `cbac4f2`. En ese merge constan 1.622 pruebas
en verde y nueve omitidas. El check registrado el 09/11/2026 dio 5.857 verdes
y 14 omitidas. Los recuentos de cada nuevo subpaso van en TEST-RESULTS.md.

### Commits de Luxy Remote, en orden

```
359975b  fases 0 y 1: investigacion, ADRs, threat model, remote-protocol
fe0084f  fase 1b: criptografia de identidad, emparejamiento persistente, migraciones
70886f8  fase 2 (nucleo): autenticacion por firma y flujo de emparejamiento
31fdfa9  fase 2: endpoints de emparejamiento y dispositivos en el gateway
30c2af2  cliente de gateway del escritorio
c51867c  seguridad: arreglados los siete hallazgos de la revision
b49e486  anclaje local de las claves de los pares
472a925  fase 3a: firma del SDP y maquina de estados de la sesion
745bfb3  fase 3b: transporte de senalizacion y negociacion completa
3bb28de  fase 4a: geometria de monitores
8b2fd6d  fase 4b: despacho de entrada
```

---

## 2. Arquitectura y decisiones que condicionan el tramo

Las cinco están documentadas en `docs/adr/`. Resumen de por qué, para no tener
que releerlas:

| Decisión                                                    | Motivo en una línea                                                                                                                                                                                    |
| ----------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| **P-256**, no Ed25519                                       | Única curva con respaldo hardware en Android StrongBox. Ed25519 dejaría la clave en software.                                                                                                          |
| **Gateway de Luxy** para señalización propia por WebSocket | Las salas del Worker intercambian la autorización, las descripciones y los candidatos ICE de la sesión. El vídeo y el control viajan cifrados entre los dos aparatos.                                                                                                            |
| **Conexión por Internet (D-119)** | Los dos extremos necesitan una ruta UDP directa. Luxy informa del fallo cuando ninguna ruta está disponible. El encendido previo se investiga en LA-087. |
| **React Native + Expo**, no Flutter                         | Permite compartir `packages/remote-protocol` (Zod) literalmente. Flutter obligaría a duplicar el protocolo en Dart, y ahí es donde se desincroniza en silencio. Y EAS Build compila iOS desde Windows. |
| **Captura Windows y vídeo WebRTC** | Windows Graphics Capture fija el monitor en casa. El renderer oculto codifica la pista que reciben los visores. |
| **Proceso auxiliar** para la entrada, no addon              | El DPI awareness **no se puede cambiar** una vez creadas las ventanas. Un addon hereda el de Electron y no puede corregirlo.                                                                           |

### Encendido y conexión directa por Internet

D-119 sustituye la propuesta de repetidor de noviembre y la elección de TURN gestionado de ADR 0003. El gateway coordina el encuentro. El anfitrión y el controlador son los dos extremos del tráfico WebRTC. D-118 sigue rigiendo la autorización y el corte. LA-087 recoge el inventario y la prueba de encendido.

#### Antes de conectar, ¿responde el PC?

Si el host tiene presencia autenticada reciente, Luxy empieza la conexión. Si está ausente, un controlador con permiso de encendido podrá pedir a un equipo Luxy que ya esté despierto en la misma red de casa que le envíe un paquete Wake-on-LAN. El emisor recibe esa petición por una conexión saliente autenticada. La orden identifica un único PC emparejado, caduca y sólo admite un uso. Sirven un segundo PC, un NAS u otro aparato existente si puede prestar esa función. El posible emisor WoL sólo interviene en el encendido. Una vez disponible, el PC de casa se conecta directamente al controlador. Para un PC que está encendido se pasa de inmediato a la negociación de la sesión.

La alternativa manual es la función WoL autenticada del propio router o de su app desde datos móviles, si el modelo y el firmware la ofrecen. La documentación española de Mi Vodafone describe encender la señal Wi-Fi y gestionar dispositivos. El encendido de un PC desde Internet queda **sin comprobar**. Para esta propuesta se excluyen la administración del router expuesta a Internet y la redirección pública de paquetes mágicos. Tras el aviso, Luxy espera un tiempo limitado la presencia firmada del host. Si no llega, termina en «el PC no reapareció». [Funciones de Mi Vodafone](https://ayudacliente.vodafone.es/particulares/internet-y-fijo/super-wifi-6/que-opciones-de-uso-tiene-la-app-super-wifi-6/)

En LA-084 el PC carecía de suspensión, hibernación e inicio rápido disponibles. Para probar desde apagado completo (S5) debe conservar corriente de espera y enlace Ethernet. El manual de la ASUS Z170 PRO GAMING documenta encendido por PCI-E/PCI y alarma RTC. En LA-087 la Intel I219-V figura en las dos listas de reactivación de Windows y el controlador tiene PME habilitado y paquete mágico deshabilitado. Quedan sin comprobar los ajustes reales de UEFI y el encendido desde S5. El router es el único aparato que queda encendido en casa. Si no hay una vía de despertar y el equipo sigue apagado, sólo puede esperarse al arranque programado o presencial. La autorización para controlar Windows se comprueba después del arranque. Un PIN de prearranque, si lo hubiera, sigue requiriendo su procedimiento habitual. [Microsoft](https://learn.microsoft.com/en-us/windows/win32/power/system-power-states#wake-on-lan-behavior) · [Intel](https://www.intel.com/content/www/us/en/support/articles/000005793/ethernet-products.html) · [Manual ASUS Z170 PRO GAMING, sección 2.6.8](https://dlcdnets.asus.com/pub/ASUS/mb/LGA1151/Z170-PRO-GAMING/E10719_Z170_PRO_GAMING_UM_V2_WEB.pdf)

#### Conexión directa con el host disponible

El PC de casa sigue en su conexión de casa y el portátil utiliza otra conexión a Internet. Ambos se emparejan, autentican la negociación y comprueban sus candidatos con ICE. El 27/11/2026 Daniel confirmó el primer fotograma y el movimiento de una ventana en una sesión atendida entre esos dos equipos. Siguen pendientes el control autorizado y el corte.

- **IPv6.** Probar la ruta si ambos extremos tienen IPv6 global utilizable y el tráfico UDP puede llegar al anfitrión. En LA-080 Ethernet tenía cero direcciones IPv6 globales en estado `Preferred`. La IPv6 del móvil por sí sola no habilita esta ruta. [ICE, RFC 8445](https://www.rfc-editor.org/rfc/rfc8445.html)
- **IPv4.** El anfitrión y el visor prueban automáticamente las candidatas que reúne WebRTC. La dirección de salida que vio el gateway vuelve a consultarse para cada intento. En LA-080 la IPv4 WAN y la de salida coincidían. En el ensayo histórico r4 se fijó UDP 49352 y se vio la regla temporal activa durante la sesión con imagen. El puerto del par elegido en ese intento sigue sin atribuirse. Daniel retiró la regla y LA-093 se hace con el router y el firewall en su configuración habitual.
- **Descubrimiento automático en IPv4.** En seis conexiones nuevas de AnyDesk 9.8.2, el conector intentó una dirección privada y dos puertos de la misma IPv4 pública. Los tres intentos comenzaron en 0–2 ms. En los seis casos seleccionó la primera opción pública entre 103 y 132 ms después del inicio de los intentos. La traza deja abiertos el origen de los puertos y el protocolo seleccionado. Para Luxy, conservar ambos puertos como candidatos distintos y permitir a ICE comprobarlos sin esperar al agotamiento de la vía privada. Confirmar por separado el par seleccionado, la llegada de datos y la presentación de la primera imagen.
- **Ensayo local reproducible (.5.2).** Ejecutar desde la raíz `node apps/desktop/diagnostics/direct-udp/verify.mjs --stun-local`. En el portátil, Chromium descubrió un puerto traducido por un router simulado y el otro equipo simulado lo seleccionó. Se comprobó el primer fotograma y un mensaje de datos. Con la misma dirección y un puerto incorrecto no llegaron datos ni imagen. Esta opción pertenece al banco de pruebas. Se mantiene pendiente demostrar el descubrimiento entre dos redes de Internet.
- **Intento bilateral de r6 (.5.4).** Después de autorizar la sesión, cada extremo puede combinar la IPv4 observada por HTTPS con el puerto real de su candidata UDP local. Los candidatos nativos continúan su negociación si el gateway tarda o la observación falla. ICE comprueba los destinos propuestos y selecciona el que responde. R6 comienza con puertos dinámicos incluso al usar un perfil de r4 que activó el puerto fijo. En el ensayo `node apps/desktop/diagnostics/direct-udp/verify.mjs --bilateral-local`, la clase usada por ambos extremos produjo candidatas válidas para la señalización de Luxy. Si ambos routers simulados conservaron los puertos, hubo selección de ruta, datos e imagen. Si cambiaron los dos, fallaron las propuestas. Daniel confirmó conexión e imagen en LA-093 después de retirar la regla temporal. El par ICE seleccionado en la sesión real queda sin identificar. [Asignación de puertos en NAT](https://www.rfc-editor.org/rfc/rfc4787.html#section-4.2.1)
- **Dónde observar el puerto.** Desde el socket de WebRTC, una consulta STUN a un punto UDP propio y accesible puede devolver la dirección y el puerto observados. El gateway HTTPS puede comunicar esa información a los pares. La API de entrada del Worker actual no ofrece un socket UDP para recibir esa consulta. Queda por identificar un punto propio alcanzable desde ambas redes a coste cero. Incluso con él, un router puede asignar puertos diferentes según el destino. [STUN](https://www.rfc-editor.org/rfc/rfc8489.html#section-3) · [ICE](https://www.rfc-editor.org/rfc/rfc8445.html#section-5.1.1.2) · [Protocolos de Workers](https://developers.cloudflare.com/workers/reference/protocols/)
- **Resultado.** En LA-089/091 el visor mostró «Conectado en modo de visualización», el monitor 24GM77 y el escritorio de casa. Daniel confirmó que la imagen se actualizaba al mover una ventana. Señaló que la calidad podía mejorar. No se midió el rendimiento. Daniel comunicó la retirada de la regla temporal con la sesión en curso. Siguen pendientes el puerto del par ICE, el corte desde casa y un nuevo establecimiento automático entre las dos redes. El ensayo con ratón, teclado y cambio de monitor sigue en LA-081. Al agotarse la negociación, se conservan la última etapa del visor y la del anfitrión. Un acuse de señalización por sí solo no demuestra que haya ruta de vídeo. Si la red impide el acceso directo, la sesión termina y Luxy indica la etapa observada. [Estadísticas WebRTC](https://www.w3.org/TR/webrtc-stats/#dom-rtctransportstats-selectedcandidatepairid)

**Fluidez de vídeo (.4.2.4).** En r5 el host limita la captura a 30 solicitudes por segundo, con una sola en vuelo. El intervalo incluye el tiempo de leer y dibujar el fotograma. Se conservan el monitor autorizado y el máximo de 1280 × 720. El visor r5 muestra en **Diagnóstico del último intento** la última tasa presentada, cada dos segundos durante el vídeo. Al probarlo en casa, LA-092 utiliza una fuente en movimiento y una sesión atendida. TEST-RESULTS.md separa las medidas del laboratorio de las que devuelva Daniel desde las dos redes.

El presupuesto sigue siendo 0 €. La sesión no usa TURN, un repetidor en un tercer equipo ni retransmisión por Cloudflare.

**Referencia de AnyDesk, consultada el 27/11/2026.** El análisis pasivo del cliente Linux 8.1.1 con REA y Rizin siguió dos candidatas TCP hasta su construcción. Una toma la pareja IP-puerto que entrega el componente que acaba de conectar al servidor de encuentro. La otra combina esa IP con un puerto de una tabla que puede registrar la escucha del programa o un puerto publicado por UPnP. En seis conexiones nuevas del historial de Windows 9.8.2 coincidieron la dirección externa de la conexión auxiliar y una candidata, y la otra usó el puerto de escucha. Esa evidencia no establece que el futuro socket entre pares fuese el mismo socket observado por el servidor. Tampoco identifica el comportamiento de UDP. Luxy utiliza ICE e intercambia las propuestas de los equipos ya emparejados. R6 prueba los puertos que usa cada equipo en su propia red. Un observador STUN propio alcanzable por Internet permitiría medir desde el socket WebRTC el puerto que ve ese observador si el router lo traduce. Hoy sólo se ha probado ese camino en laboratorio. El intercambio entre los dos pares y la imagen presentada son las comprobaciones de alcance.  En registros anteriores de este portátil, AnyDesk identificó sesiones como directas. Su documentación indica cómo reconocer ese estado en la barra de la sesión y da TCP 7070 como puerto local predeterminado. Las observaciones no identificaron cómo se abrió la ruta de esos intentos ni si atravesaron el router de casa o una red móvil. Para Luxy el indicio válido de ruta es el par que selecciona WebRTC, junto con imagen recibida. La prueba entre redes empieza con la configuración existente. La regla de LA-091 quedó como prueba histórica. El producto busca la ruta con la configuración habitual de ambas redes y comunica si la conexión directa resulta imposible. [AnyDesk, configuración de conexiones](https://support.anydesk.com/docs/settings) · [AnyDesk, indicador de sesión directa](https://support.anydesk.com/docs/contact-us).

### Datos técnicos de la implementación original (julio de 2026)

La adquisición de pantalla descrita en esta sección se sustituyó en .4.2.2. El anfitrión actual y las condiciones de la prueba figuran en ADR 0005 y LA-089.

- **Electron 43 = Chromium 150 + Node 24.17**, ABI de módulo nativo **148**.
- El diseño de julio usaba `desktopCapturer.getSources()` y `setDisplayMediaRequestHandler` de Chromium y preveía que éste gestionara el borde y el escritorio inmóvil. Desde .4.2.2 el auxiliar de Luxy abre la captura de Windows. R6 conserva habilitado el indicador del sistema durante la captura, según ADR 0005. [Indicador de captura en Windows](https://learn.microsoft.com/en-us/windows/apps/develop/media-authoring-processing/screen-capture).
- `getDisplayMedia` **no acepta `deviceId`**: el monitor se elige en el main
  correlacionando `display_id` con `screen.getAllDisplays()`.
- Audio del sistema: `audio: 'loopback'`, **sólo Windows**, documentado.
- `SendInput`: `MOUSEEVENTF_ABSOLUTE | MOUSEEVENTF_VIRTUALDESK`, 0..65535 sobre
  el escritorio virtual. **Divisor `(ancho-1)`, no `ancho`.** Nunca modo
  relativo (la aceleración lo multiplica hasta ×4).
- Teclado: `KEYEVENTF_SCANCODE` para teclas y atajos, `KEYEVENTF_UNICODE` **sólo**
  para texto (exige `wVk=0` y no combina con modificadores; emoji fuera del BMP
  van como par de surrogates).
- **Entrada ante UAC y ventanas elevadas.** El host comprueba el escritorio de
  su hilo, su token y el proceso en primer plano antes de cada lote de entrada.
  Si Windows impide verificar el contexto, se pausa la entrada. El visor recibe
  el estado por su canal de control sin nombre de ventana ni datos escritos.
- **Bloqueo y reinicio del PC de casa:** el diseño está aprobado en D-118. El
  host atendido sólo funciona en el escritorio ordinario. Falta la prueba del
  servicio antes del inicio de sesión y la del aviso y el corte en la consola.
- **Internet:** el 27/11 se verificaron vídeo y movimiento en solo vista entre el portátil y el PC de casa en redes distintas. Daniel completó LA-080. La IPv4 del campo Internet/WAN del router era pública (categoría «otra») y sus cuatro octetos coincidieron con la salida que mostró el gateway propio al consultarlo con `curl -4` desde el PC de casa. Ethernet tenía cero direcciones IPv6 globales en estado `Preferred`. Después de retirar la regla, Daniel confirmó que la conexión y el vídeo funcionan y se comprobó que r6 estaba en ejecución en el portátil. Quedan por confirmar el corte de LA-093 y el par seleccionado.
- Librerías: `react-native-webrtc` oficial está anclado a libwebrtc M124
  (jun-2024). Usar **`@stream-io/react-native-webrtc`** (M145, MIT) y aislar
  WebRTC tras interfaz propia.
- **No copiar código de RustDesk (AGPL), Sunshine ni Moonlight (GPL-3).**
  Permisivas: libwebrtc (BSD), flutter_webrtc, Pion, werift, coturn.

---

## 3. Lo que YA está construido

Todo lo de abajo tiene pruebas y está verificado revirtiendo protecciones, **salvo
el apartado marcado explícitamente como "sin prueba automática"**. Esa distinción
es la que hay que mantener al entregar cualquier fase: lo probado y lo sólo
escrito no valen lo mismo.

### `packages/remote-protocol`

- `version.ts` — versión del protocolo, comprobación de compatibilidad que dice
  **quién** está desactualizado.
- `capabilities.ts` — matriz de capacidades por plataforma, con el motivo de
  cada ausencia.
- `envelope.ts` — sobre con `v/sid/seq/ts`, anti-replay por secuencia
  estrictamente creciente, ventana de reloj de 2 min, tamaño medido en **bytes
  UTF-8** (no `length`).
- `control.ts` — ratón, teclado, texto, `input.release_all`, monitor, calidad.
  **Coordenadas normalizadas 0..1**, nunca píxeles.
- `guard.ts` — **la puerta única**. Seis comprobaciones en orden deliberado; nada
  muta estado hasta que todo lo demás pasa.
- `session-state.ts` — máquina de estados del host. Intersección de permisos,
  revocación en caliente, timeouts.
- `signaling.ts` — interfaz de transporte + `InMemorySignaling` (que simula
  pérdida y duplicación).
- `negotiation.test.ts` — **la prueba de integración**: de la petición al primer
  clic con toda la pila.

### `packages/remote-crypto`

- `identity.ts` — P-256, firma con **separación de dominios** (el contexto va
  dentro de lo firmado), huella, **palabras de confirmación conmutativas**
  (256 palabras exactas), `canonicalPublicKey`.
- `pairing.ts` / `pairing-flow.ts` — QR con caducidad, código de un solo uso,
  máquina de emparejamiento.
- `request-auth.ts` — autenticación de peticiones por firma (no token portador).
- `sdp-auth.ts` — **firma del SDP**, que es lo que impide que un gateway
  comprometido escuche. Exige huella DTLS. Verifica firma **antes** de mirar el
  contenido.

### `apps/gateway`

- `handlers/remote.ts` — `pair/start`, `pair/claim`, `pair/confirm`,
  `pair/:code/state`, `devices`, `devices/:id/access`, `devices/:id/revoke`.
  `withDeviceAuth` es la puerta única.
- `remote-repository.ts` — tablas de control remoto.
- `handlers/remote-memoria.ts` — base en memoria para pruebas que respeta la
  atomicidad del nonce y el filtro por estado.

### `apps/desktop/src/main`

- `remote-identity.ts` — clave privada bajo DPAPI/safeStorage. **Falla si no hay
  cifrado del sistema**, no guarda en claro.
- `remote-client.ts` — cliente del gateway. Firma peticiones. Las palabras se
  calculan **en local**.
- `remote-pairing.ts` — **ancla la clave del par en disco** + `compareWithLocal`,
  que detecta las cuatro mentiras posibles de un gateway comprometido.
- `remote-host/monitors.ts` — geometría y conversión de coordenadas.
- `remote-host/input-dispatcher.ts` — estado de teclas pulsadas, `releaseAll`.
- `remote-host/keycodes.ts` — scancodes del set 1 y troceo UTF-16 sin partir
  surrogates.
- `remote-host/input-plan.ts` — **todas las banderas de `SendInput`**, en código
  puro y con las pruebas que comprueban los números exactos.
- `remote-host/display-sources.ts` — correlación `display_id` ↔ `getAllDisplays`.
- `remote-host/session-indicator.ts` — texto del aviso visible (la ventana no
  tiene prueba; el texto sí).
- `remote-host/session-host.ts` — orquestador inyectable: sesión, SDP firmado,
  dos ventanas anti-replay, captura/entrada sincronizadas y cierre seguro.
- `main/index.ts` — ciclo de vida de captura, eventos de monitores y cierre de
  la sesión al salir de Luxy.
- `src/shared/codec-preferences.ts` — orden AV1→VP9→H.264, `contentHint`,
  `degradationPreference`, perfiles de calidad.
- `src/shared/capture-ipc.ts` — contrato con el renderer oculto y los **dos
  canales de datos**.

### Escrito y verificado a mano, SIN prueba automática
- `remote-host/input-backend-koffi.ts` — `user32!SendInput` con koffi.
- `remote-host/capture-window.ts` y `native-frame-reader.ts` — validación de la sesión y recepción del monitor concedido desde el auxiliar de `native/windows-capture/`.
- `src/renderer/capture/main.ts` + `src/preload/capture.ts` — motor WebRTC.

### `supabase/migrations/0004_luxy_remote.sql`

**Aplicada y verificada en ensayo y en producción (LA-078 completada).** El 25/11, la consulta de LA-078 en `luxy-studio-test` devolvió cero relaciones y funciones de Remote en `public` con los nombres buscados. En la base independiente de ensayo, con autorización de Daniel, Codex aplicó 0004, 0009 y 0010 y comprobó las tres entradas del historial. La migración define las tablas `remote_devices`, `remote_pairing_codes`,
`remote_sessions`, `remote_auth_nonces` (PK compuesta `(device_id, nonce)`),
`remote_audit`. RLS habilitada en las cinco. La comprobación de permisos incluye tablas, secuencia y funciones. PostgreSQL concede EXECUTE a PUBLIC por defecto al crear funciones. 0010 lo retira en las dos funciones de mantenimiento y explicita los permisos del gateway. [Privilegios de PostgreSQL](https://www.postgresql.org/docs/current/ddl-priv.html) · [Permisos de la API de Supabase](https://supabase.com/docs/guides/api/securing-your-api)

---

Desde F8-REMOTE-001.2, `web` identifica al controlador de navegador y se
conservan los pares `desktop` y `android`. El host ancla la clave cotejada
en ambos órdenes de confirmación. El adaptador WebCrypto firma sin extraer la
clave. La migración aditiva 0009 serializa las dos confirmaciones en la base
de datos. La 0010 declara los permisos de los objetos Remote. En el ensayo pasaron los 37 controles y la confirmación SQL con ambos órdenes como `service_role`. Con autorización expresa de Daniel, el paso 4 aplicó 0004, 0009 y 0010 en una transacción en producción. Se verificaron los 37 controles antes de confirmar y en una segunda llamada posterior. El historial registra las tres migraciones bajo `luxy_remote_0004_0009_0010`, versión `20261125122433`. LA-079 también está completada. La vista atendida entre los dos Windows en redes distintas se comprobó con r4. El control y el corte siguen pendientes en LA-081.

## 4. Fallos ya encontrados y corregidos — NO reintroducir

Esta lista existe porque cada uno costó una prueba roja o una revisión de
seguridad. Son las trampas reales de este dominio.

1. **El emparejamiento se podía completar sin ningún humano.** `pair/start` y
   `pair/confirm` no estaban autenticados y el bando lo elegía el cliente.
   → Ahora cada paso exige firma; la de confirmación incluye **las dos** claves.

2. **Cuatro cadenas base64url distintas son la misma clave P-256.** 65 bytes no
   es múltiplo de 3: el último carácter lleva 2 bits que `atob` ignora. El índice
   único es sobre texto, así que un revocado volvía a emparejarse con una
   variante. → Se **exige** forma canónica.

3. **El gateway dictaba las palabras de confirmación.** El ancla anti-sustitución
   la proporcionaba la parte no confiable. → Cada lado las calcula en local.

4. **El escritorio no anclaba las claves de sus pares**, así que la única fuente
   sobre "con quién estoy emparejado" era el gateway. → `PairingCoordinator`
   ancla al confirmar.

5. **El nonce se registraba antes de verificar la firma**, permitiendo escribir
   en la tabla sin firma válida. → Ahora después.

6. **Los códigos de error eran un oráculo** (distinguían "no existe" de "firma
   mala" de "revocado"). → Colapsados a `unauthorized`.

7. **La geometría física de los monitores no se puede deducir de los DIP.**
   Multiplicar cada origen por su escala hace que **se solapen**: con un portátil
   4K al 150% y un externo 1080p, el escritorio mide 4480 en vez de 5760 y todo
   clic en el secundario cae >1000 px desviado. En el primario parece funcionar.
   → `DisplayInfo.physical` lo aporta el auxiliar; sin él se avisa de que el
   cursor **caerá** mal.

8. **`dispatch` propagaba excepciones del backend**, así que un clic fallido
   podía tumbar la sesión. → Informa como resultado.

9. **`SendInput` no reinicia el teclado.** Un corte con Ctrl pulsado lo deja
   hundido. → Estado de pulsados + `releaseAll`, que no se corta si algo falla.

10. **`releaseAll` teletransportaba el cursor.** Soltaba los botones pasando
    `{dx:0, dy:0}` porque a ciegas no se sabe dónde está el cursor. Con el
    backend real eso emite `MOUSEEVENTF_MOVE` a la esquina: cortar la sesión con
    un botón pulsado movía el ratón del usuario a la esquina superior izquierda.
    → `InputBackend.mouseButton` acepta `point: AbsolutePoint | null`, y con
    `null` **no se emite ningún movimiento**.

11. **El canal no fiable choca con el anti-replay.** El plan pedía un DataChannel
    no ordenado para el control, pero `acceptEnvelope` exige secuencia
    **estrictamente creciente**: si llegan 5, 7 y 6, el 6 se rechaza como
    `replayed`. Para un movimiento de ratón da igual; para una tecla significa
    que al usuario **le faltan letras**, de forma intermitente y sólo con mala
    red. Bajar la exigencia del anti-replay habría debilitado justo la protección
    contra reinyectar un "clic en Aceptar". → **Dos canales**: `luxy-input`
    (no ordenado, sin retransmisión) sólo para `mouse.move` y `mouse.scroll`, y
    `luxy-control` (fiable y ordenado) para todo lo demás. Cada uno lleva su
    propia `ReplayWindow`, que `guardControlMessage` ya soporta sin cambios.
    **El cliente móvil de la Fase 5 tiene que abrir los dos y numerarlos por
    separado.**

12. **`display.label` viene vacía en Windows.** Comprobado en Electron 43: cadena
    vacía en un portátil. Sin respaldo, el selector de monitor del móvil saldría
    con botones sin texto. → Cascada label → nombre de la fuente → "Pantalla del
    portátil" → "Monitor N".

13. **`setCodecPreferences` reemplaza la lista entera.** Filtrar dejando sólo los
    códecs de vídeo elimina `rtx`, es decir la retransmisión, y cada paquete
    perdido pasa a ser un bloque congelado hasta el siguiente fotograma clave.
    Esto importa cuando la red móvil pierde paquetes. → Se **ordena**, no
    se filtra: nada se elimina nunca.

---

## 5. Tramo común y evidencia anterior

El adaptador de señalización privada de Luxy vive en `gateway-signaling.ts`.
El host abre el buzón desde «Luxy Remote» en la bandeja. Elige un par, su
permiso máximo y, por separado, aprueba o rechaza cada sesión entrante.
El SDP sigue firmado contra la clave anclada del otro equipo. La migración
0009 y los permisos de 0010 se verificaron en producción en LA-078. LA-079 se completó el 25/11/2026 en Workers Free. La versión `0c463644-9986-4a0d-a337-dea60b40d313` recibió el 100 % del tráfico. `/health` devolvió 200, confirmó la configuración y los dos bindings. Las rutas de ticket, buzón y solicitudes devolvieron 400 (`malformed`) a los POST sin firma. LA-079 conserva los datos del despliegue. El detalle
de 4c/4d que sigue describe la base anterior al tramo común.

### Fase 4 — Base del host de Windows en el momento de la integración de 4d

- [x] El auxiliar Windows captura el monitor que main autoriza. El renderer de WebRTC recibe fotogramas por IPC y tiene denegada la captura directa.
- [x] Correlacionar `display_id` con `screen.getAllDisplays()`.
- [x] `RTCPeerConnection` con `contentHint='text'` y
      `degradationPreference='maintain-resolution'`. AV1 → VP9 → H.264 → VP8.
- [x] DataChannel no fiable y no ordenado — **partido en dos canales**, ver el
      fallo 11.
- [x] `InputBackend` con **koffi** llamando a `user32!SendInput`.
- [x] Indicador visible y persistente + botón de cortar.
- [x] IPC entre main y renderer oculto, con el control cruzando **como texto
      opaco** para que un renderer comprometido no se salte `guardControlMessage`.

- [x] **Orquestador implementado y probado sin Electron.** Ver el estado de la
      Fase 4d más abajo.
- [x] En .3 se conecta el adaptador WebSocket de Luxy a la ranura `SessionHost`. El gateway está desplegado y comprobado en LA-079. LA-081 observó tres sesiones aceptadas en casa el 26/11. El 27/11, el visor mostró el primer fotograma y el movimiento de una ventana en LA-089/091.

#### Verificado empíricamente en este equipo (Electron 43, Windows 11)
Sonda ejecutada dentro de Electron, no deducido:
- koffi 3.1.4 carga en Electron 43. **No hace falta recompilar para el ABI 148**:
  koffi usa N-API 8, que es ABI estable.
- `koffi.sizeof(INPUT)` = 40 en x64, que es lo correcto.
- `SendInput` mueve el cursor de verdad: **0 px de error** contra el objetivo.
- `desktopCapturer` devuelve `display_id: "116357464"` y
  `screen.getAllDisplays()[0].id` es `116357464`. La correlación es exacta.
- `display.label` vino **vacía**.
- `new BrowserWindow({show:false})` se crea y no es visible.

#### Lo que sigue SIN probar y sólo puede probar Daniel
- Que el vídeo llegue de verdad y que AV1/VP9 se negocien en su GPU.
- Multi-monitor: este equipo tiene una sola pantalla, así que la correlación con
  varios monitores y la geometría con escalas mixtas están sin ejercitar.
- El bloqueo UIPI contra ventanas elevadas.
- El indicador flotando sobre una aplicación a pantalla completa.
- Probar el instalador final y la entrada en el PC de casa. En .4.1 se generó `win-unpacked` x64 desde el repo y se cargó su módulo Koffi en Electron.
- El ensayo en workerd y Chromium usa claves de prueba y vídeo sintético. La captura del PC de casa se comprueba en LA-081.

---

### FASE 4d — El orquestador (IMPLEMENTADO Y PROBADO SIN ELECTRON)

Registro del cierre de 4d: `session-host.ts` une todas las piezas mediante interfaces
inyectables y `main/index.ts` conecta captura, cambios de pantalla y apagado. Las
20 pruebas nuevas cubren sólo visualización, canal equivocado, ventanas de replay
separadas, SDP alterado y renegociado, revocación en caliente, límite UTF-8, las
10 causas de cierre y `releaseAll()` antes de `dispose()`.

El ritual de mutaciones revirtió 10 protecciones: las 10 rompieron pruebas. Nueve
provocaron 1 fallo, compartir una lista distinta de monitores provocó 2 y disponer
captura antes de liberar entrada provocó 14. El script temporal se borró después.

**Al cerrar 4d:** `SignalingTransport` tiene interfaz y transporte
en memoria, sin adaptador de producción en la base de partida. Por eso el orquestador
está probado de extremo a extremo en memoria, pero un móvil real aún no puede
originar `session.request` en Desktop.

### Tramo de reanudación

| Subpaso | Qué comprobar |
| --- | --- |
| .1 Continuidad | Decisiones aprobadas, registros y reglas de worktrees coherentes. |
| .2 Emparejamiento e identidad | Ambos órdenes de confirmación, claves ancladas, compatibilidad de firmas y tipos de controlador. |
| .3 Señalización privada | Solicitud real, oferta, respuesta e ICE entre pares autorizados, aislamiento de terceros y cierre al revocar. |
| .4 Control atendido | Cliente web en otro Windows conectado a Internet desde otra red. Verificar aviso local, vídeo, ratón, teclado, cambio de monitor, corte y rechazo de entrada en modo de sólo vista. |

El cliente Windows y el anfitrión pueden intercambiar un archivo a la vez, hasta 256 MiB inclusive, en un canal WebRTC fiable de la sesión autorizada (`file_send` / `file_receive`). Cada selección y aceptación es local. El receptor publica el archivo en `Descargas\Luxy` tras comprobar tamaño y SHA-256. El banco con dos extremos y NTFS probó ambas direcciones, el límite exacto, el rechazo, la cancelación y la conservación de un archivo existente. La sesión entre los equipos de Daniel se prueba en LA-094. Android/iOS quedan pendientes.

En Windows, la versión de .4.1.2 abre el visor desde **Inicio → Escritorio remoto → Controlar otro PC**. Luxy usa el gateway configurado y el navegador predeterminado. La opción para el origen anterior preserva el emparejamiento de ese perfil.

En .4.1.3, **Luxy Remote** aparece dentro del menú contextual del icono del anfitrión y muestra los pares vigentes al abrirlo. El instalador de .4.1.3 era `Luxy-Remote-Host-20261126.exe`. El ensayo del 27/11 en casa usó el ZIP r2 de LA-089. En los tres intentos de LA-081 el anfitrión aceptó solo vista y la conexión terminó antes del primer fotograma. LA-088 confirmó la denegación en el host antes de crear la oferta. En LA-089 la revisión r2 usa Windows Graphics Capture para el monitor seleccionado y conserva el visor y el transporte existentes. En la bandeja, **Luxy Remote → Diagnóstico del último arranque…** muestra las etapas de aceptación, captura y oferta con tiempos relativos y el primer fallo. El acuse del gateway indica que terminó su parte del envío. La recepción por el visor se comprueba en el otro extremo.

El 27/11, con los equipos en redes distintas, r2 registró `display_acquired`, `offer_sent` y, unos 94 s después del acuse, `session_closed`. El visor recibió la autorización y agotó su plazo antes de conectar. En .4.2.3, **Diagnóstico del último intento**, bajo el estado del visor, distingue oferta recibida, respuesta, candidatos ICE, conexión y primer fotograma presentado. En el anfitrión, `answer_verified` acredita la firma y `answer_dispatch_requested` la solicitud de entrega al renderer. Esta versión intenta ICE directo. El portátil y el PC de casa permanecieron en sus redes distintas durante LA-089. R4 comprobó UDP fijo en un ensayo aislado. En el intento físico de las 13:22:37 se interrumpió WebRTC y el estado de la regla es desconocido. En un intento posterior, con la regla visible y activa, hubo imagen y movimiento. Daniel comunicó que retiró la regla mientras la sesión seguía activa. Quedan pendientes la identificación del par seleccionado y el corte.

Visor local: `npm.cmd run desktop:build` genera la distribución en
`apps/desktop/out/remote-web`. Las instrucciones de puesta en marcha están
en `apps/desktop/remote-web/LEEME.txt` y los pasos físicos en LA-081. El 25/11 se cotejaron las huellas SHA-256 de los ZIP locales del host y del visor con `SHA256.txt`. Las copias que deben usarse en el ensayo por Internet figuran en LA-089.
Dos ensayos con el renderer de captura real y el visor mostraron cuatro y tres
fotogramas de dos pantallas sintéticas, cambiaron de monitor y despacharon clic y liberación
al backend de prueba. El WebRTC eligió loopback. El puente de captura y el
consentimiento estaban simulados; falta medir el host de casa.

Los dos canales de datos los crea el host. El controlador los recibe y usa
secuencias independientes. Una sesión de prueba atendida no cierra el objetivo
de acceso desatendido. El registro local se consulta en la bandeja de Luxy.
El diagnóstico WebAuthn de LA-085 funciona por separado y no concede permisos.
D-118 fija el diseño de acceso desatendido y D-119 fija la ruta directa. Quedan las pruebas entre redes y la comprobación en los dispositivos reales.

### Corte y revocación desde otro aparato según D-118

En el host abierto la bandeja ya corta sesiones y revoca pares. «Comprobar
aparatos con el gateway…» contrasta la respuesta a una consulta firmada con
los anclajes locales y permite detectar una revocación pendiente en un lado.
El visor puede terminar su propia sesión. En el host atendido el presupuesto es
de 45 s desde la última comprobación autorizada. Un permiso sin acuse no lo
amplía. El host, el proceso de captura y la sala verifican el plazo localmente.
El máximo aprobado por Daniel en D-118 es de 60 s. Si Windows impide soltar
una tecla o botón, el host veta nuevas órdenes y reintenta sólo la liberación.
La confirmación física requiere que Windows acepte ese envío.

El botón «Cortar» queda ligado a la sesión que lo mostró, incluso si el evento
llega después de comenzar otra. En el historial, el veto de sesión, la limpieza
de la captura, las liberaciones y la confirmación del gateway quedan por separado.
Si Windows rechaza una liberación de A y B entra con permiso de vista, la
confirmación del reintento posterior sigue atribuida a A.

Al cortar desde el indicador, el host firma el resultado observado antes de esperar al gateway. En «Historial local de Remote…» se puede seleccionar y copiar ese comprobante. El visor emparejado lo comprueba en «Verificar un corte local». En la misma pestaña coteja además la última sesión solicitada. Una pestaña recién abierta sólo puede acreditar el registro histórico. La ausencia de confirmación de captura o entrada se muestra explícitamente. Los perfiles de host se aíslan por origen del gateway. Para un perfil anterior que no registraba ese origen es necesario volver a emparejar.

Para reproducir la comprobación de órdenes administrativas, ejecutar
`npm.cmd run diagnose:admin-intent --workspace @luxy/remote-crypto`. El ensayo
usa dos claves de prueba distintas para la identidad y el factor y conserva
sólo retos efímeros en memoria. Comprueba el destino y la sesión de un corte,
la revocación de un aparato, la retirada del rol en vuelo y la repetición.
En LA-085 Daniel probó por separado Windows Hello en su portátil con Windows 11 Home y Google Chrome 157.0.8103.79. Obtuvo una firma válida. Al cancelar el cuadro vio el mensaje de operación incompleta y, en el intento inmediatamente posterior al válido, Windows volvió a pedir el mismo PIN. La credencial usada pertenece al diagnóstico.

Para administrar otra sesión en Luxy queda este recorrido:

1. La bandeja del host ya emite un reto firmado para un par confirmado y el visor requiere una credencial de WebAuthn y una firma de su propia identidad. Daniel confirma de nuevo en la bandeja para guardar la credencial pública cifrada. Puede consultarla y retirarla allí. La ceremonia caduca a los dos minutos y sólo admite un canje. Con LA-078 y LA-079 completadas, el par usado en LA-081 ya recibió solicitudes. Sigue pendiente comprobar el alta y la retirada de la credencial operativa en LA-086.
   El alta también dispone de un buzón por par en el gateway. En la bandeja se puede publicar el reto y en el visor recogerlo con un clic. La clave efímera de la oferta está firmada por el host. El visor cifra su respuesta y conserva el mismo sobre si necesita reintentar. El host la recoge, la descifra y pide confirmación. Un 200 al publicar sólo acredita recepción por el buzón. Una oferta caducada deja de estar disponible aunque se retrase la alarma de limpieza.
2. `npm.cmd run test:remote-admin` reproduce el canje, el efecto y el recibo sobre el host atendido con equipos de prueba en proceso. El canje operativo desde otro equipo sigue pendiente. Para probarlo con el controlador de Daniel falta registrar su credencial en LA-086. El host emite un reto temporal de un solo uso ligado al PC, al administrador,
   al aparato afectado, a la operación y, para un corte, a la sesión concreta.
   Exige tanto la firma del par como el factor con verificación del usuario.
   El gateway sólo transporta la petición.
3. Antes de ejecutar, el host vuelve a comprobar rol, claves y estado de ambos
   aparatos. Una petición caducada, duplicada o destinada a una sesión anterior
   no cambia el estado de la sesión actual. Revocar se puede reintentar.
4. En el visor y la bandeja ya se puede tramitar una petición previa de reto y verificar su acuse de lectura. El método es `POST /api/remote/admin/requests`. Una única petición se dirige a host, administrador, aparato objetivo y operación, y caduca en dos minutos. El host verifica que el par tiene su credencial activa. La ruta admite publicación, consulta, cancelación y acuse. Para el canje operativo con el controlador real faltan el alta de LA-086 y la integración que exija una verificación del usuario para cada orden.
5. Mostrar el resultado después del acuse del host. Sin conexión, el estado es
   pendiente. Para revocar, registrar por separado el veto local, el cierre y
   la confirmación del gateway. Probar dos pares y revocar A mientras B sigue
   conectado. Probar también una revocación del administrador entre el reto y
   la respuesta. Las pruebas finales de aviso y corte en el escritorio bloqueado
   requieren la consola de Windows en el PC de casa. LA-083 incluye las pruebas físicas de bloqueo, reinicio y UAC.

### Entrada de texto en el visor atendido

«Texto para el host» aparece con control concedido y canal disponible. La composición, el dictado o el pegado en ese campo permanecen en el controlador hasta pulsar Enviar. La pausa o el corte vacían el borrador. F6 lleva al botón Desconectar. El visor indica si entregó el texto al canal. La llegada a una aplicación de Windows se comprueba físicamente en LA-081 o LA-082. Para Chrome en Android la guía de distribución explica el reenvío USB al servidor local del portátil. El vídeo requiere además una ruta propia desde el Android hasta el host. [Documentación de Chrome](https://developer.chrome.com/docs/devtools/remote-debugging/local-server)

## 6. Acciones de Daniel

Consultar LA-078 a LA-086 en LOCAL-ACTIONS.md antes de probar con infraestructura
o equipos reales. No aplicar SQL basándose en este documento.

## 7. Comandos del proyecto

Desde la raíz del repositorio, en Windows PowerShell 5.1:

```powershell
npm.cmd run typecheck
npm.cmd run lint
npm.cmd test
npm.cmd run build
npm.cmd run check

npx.cmd --no-install vitest run ruta/del/archivo.test.ts
npm.cmd run desktop:package                # instalador Windows
```

### Avisos prácticos del entorno (ya costaron tiempo una vez)

- Los **heredocs de bash** se rompen a menudo con contenido que lleva comillas.
  Para parchear archivos, escribir un script Python y ejecutarlo es más fiable.
  PowerShell `Set-Content -Encoding utf8` mete BOM y rompe JSON.
- **`ELECTRON_RUN_AS_NODE`**: VS Code y otros hosts la exportan. Con esa variable
  puesta, `electron.exe` se comporta como Node puro y aborta con
  `Assertion failed: (isolate_data->snapshot_data()) != nullptr`. Para ejecutar
  Electron de verdad hay que **desactivarla**, no ponerla vacía:
  En PowerShell 5.1, `Remove-Item Env:ELECTRON_RUN_AS_NODE -ErrorAction SilentlyContinue` en la consola de prueba antes de lanzar Electron.
- **koffi y los install scripts**: npm los bloquea en este repo
  (`npm warn allow-scripts`). No importa: koffi trae los binarios precompilados
  en la dependencia opcional `@koromix/koffi-win32-x64`, y carga igualmente.
- Al capturar salida de procesos desde Python en Windows hay que forzar
  `encoding='utf-8', errors='replace'`: si no, el color de vitest revienta el
  decodificador cp1252.

### Cómo se verifica algo que "no se puede probar automáticamente"

No se da por bueno: **se sondea**. En la Fase 4 se escribió un script de Electron
de treinta líneas que cargaba koffi, llamaba a `SendInput`, leía
`desktopCapturer` y comparaba `display_id` con `screen.getAllDisplays()`, y se
ejecutó de verdad. Así se pasó de "debería funcionar" a los datos de la sección
anterior. **Los ficheros de sonda se borran después**, o el lint los caza.

### El ritual de verificación: revertir protecciones

La costumbre del proyecto es revertir cada protección y comprobar cuántas
pruebas fallan. En la Fase 4 se automatizó: un script Python con una lista de
`(nombre, archivo, texto_antes, texto_después, archivo_de_prueba)` que aplica
cada mutación, ejecuta `npx vitest run <prueba> --reporter=basic`, cuenta los
fallos con una expresión regular sobre `Tests N failed` y **restaura el archivo
en un `finally`**. Resultado de la Fase 4: 17 protecciones revertidas, las 17
rompen pruebas, entre 1 y 6 cada una. Ninguna quedó sin defender.

Merece la pena rehacer ese script en cada fase. Es la diferencia entre tener
pruebas y tener pruebas que sirven.

---

## 8. Relevo

Leer el bloque F8-REMOTE-001 de CURRENT-TASK.md, el último resultado real de
TEST-RESULTS.md y la entrada del subpaso en CHANGELOG-WORK.md. Contrastar con
la rama activa. D-118 está aprobada. LA-080 y LA-084 están entregadas. D-119 fija la conexión directa. Daniel ya confirmó conexión e imagen en LA-093 con la regla retirada previamente. Cuando termine de usar la sesión, queda comprobar **Cortar** en casa y la vuelta del visor a **Solicitar sesión atendida**. LA-092 recoge su comparación de fluidez con Chrome Remote Desktop. Las lecturas de fps siguen pendientes.

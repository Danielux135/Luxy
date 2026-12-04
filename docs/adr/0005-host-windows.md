# ADR 0005 — Anfitrión Windows, captura del monitor y entrada remota

- **Estado:** aceptada
- **Fecha:** 2026-07-31
- **Fase:** 0 → 3 (host de Windows)

## Corrección de un supuesto

**Electron 43 es Chromium 150 + Node 24.17**, ABI de módulo nativo **148**. No
Node 20, como asumía la propuesta inicial. Importa porque un `.node` compilado
contra Node 24 oficial **no carga en Electron**: Chromium usa BoringSSL en vez de
OpenSSL y el ABI difiere.

## Captura del monitor en Windows y entrega al visor

**Revisión del 26/11/2026, F8-REMOTE-001.4.2.2.** Daniel prioriza la compatibilidad entre controladores y las funciones futuras. Luxy adquiere los píxeles con Windows Graphics Capture en el PC anfitrión. Electron convierte esos píxeles en una pista de vídeo de la sesión WebRTC existente. El visor recibe la pista del mismo modo en cualquier plataforma que implemente los códecs y el protocolo de Luxy. [WebRTC del W3C](https://www.w3.org/TR/webrtc/)

La primera implementación elegía el monitor con `setDisplayMediaRequestHandler`. LA-088 localizó una denegación en Electron 43.2.0 antes de que se ejecutase ese selector. Admitir su petición genérica `media` también habría concedido acceso a una segunda API cuya selección de fuente queda fuera del manejador. La partición del renderer de WebRTC deniega los permisos de captura directa, cámara y micrófono. [Permisos en Electron 43.2.0](https://github.com/electron/electron/blob/v43.2.0/shell/browser/web_contents_permission_helper.cc)

El proceso principal escoge el monitor desde la sesión atendida y convierte sus límites a píxeles físicos. Un auxiliar x64 sin elevación verifica la identidad del monitor y abre un `GraphicsCaptureItem` para su `HMONITOR`. Main revalida la ventana solicitante, el permiso y el monitor antes y después de cada lectura. La revocación, el cambio de monitor y el cierre invalidan las lecturas pendientes. Desde r5 (.4.2.4), el intercambio local admite un fotograma RGBA en vuelo de hasta 1280 × 720 y un máximo de 30 solicitudes por segundo. R4 usaba un límite de 15. El tiempo de lectura y dibujo forma parte del intervalo entre comienzos de lectura. Se conserva la revalidación del permiso y del monitor a cada lado de la lectura. La tasa efectiva se mide en el visor durante el movimiento. [API de captura por monitor de Windows](https://learn.microsoft.com/en-us/windows/win32/api/windows.graphics.capture.interop/nf-windows-graphics-capture-interop-igraphicscaptureiteminterop-createformonitor)

Una sesión de captura de Windows permanece abierta mientras se lee el mismo monitor autorizado. Al cambiar de fuente o perder el permiso se descarta la imagen anterior. Cuando Windows indica que la pantalla sigue igual, el auxiliar devuelve sólo esa indicación. El renderer puede volver a pintar la imagen vigente una vez por segundo tras revalidar la fuente y el permiso. Así un receptor que termina de negociar después del primer dibujo también recibe imagen. El auxiliar libera la captura si deja de recibir peticiones durante cinco segundos. En r6 el indicador de Windows permanecía habilitado. Desde D-120 la captura atendida requiere el consentimiento de Windows para presentar la pantalla sin ese borde. La sesión se anuncia con el aviso local de Luxy y el botón Cortar. Si la persona minimiza el cuadro, el icono de bandeja indica la sesión activa y el menú conserva Mostrar aviso y Cortar.

Desde r7 el anfitrión admite 1920 × 1080. En el camino de GPU, WGC usa dos búferes de captura a esa resolución y el auxiliar conserva hasta tres texturas D3D para transferir imágenes inmutables a Electron. La adquisición admite hasta 120 Hz y los perfiles automático y alto tienen un techo de 90 FPS. La pista viaja por la misma conexión WebRTC. Si la transferencia de texturas no está disponible, Luxy usa píxeles RGBA. Sólo hay una lectura en vuelo. Se vuelve a validar el permiso y el monitor antes de entregar la textura. Cortar o cambiar de monitor invalida también los fotogramas pendientes y la caché. Para repetir la imagen inmóvil se requiere una confirmación vigente de «sin cambio» de un solo uso. El patrón de LA-094 permite medir las imágenes distintas que presenta el visor.

D-119 fija la conexión directa entre el anfitrión Windows y el visor en otra red. El visor recibe el vídeo y puede enviar por el canal de datos las entradas autorizadas. El gateway coordina la señalización. La aceptación por Internet exige comprobar que el visor presenta y actualiza la imagen en una sesión física. El establecimiento debe ser automático con las reglas habituales de ambas redes. El puerto fijo y el mapeo de LA-091 documentan una prueba histórica. R6 inicia la búsqueda con puertos dinámicos. LA-093 comprueba una sesión nueva entre dos redes sin cambios de router ni firewall.

Esta revisión entrega vídeo de pantalla. El audio de sistema queda pendiente de un camino autorizado explícitamente. La ventana Windows y el host usan un canal de datos de archivos con permiso por dirección, aceptación local, fragmentos de 32 KiB y hasta 256 KiB sin confirmar. Sólo un archivo se escribe a la vez y requiere comprobación de tamaño y SHA-256. El chat y las pruebas de archivos con Android y Safari quedan pendientes. D-120 elige el Electron distribuido con Luxy para la ventana del visor en Windows.

## Entrada: proceso auxiliar, no addon nativo

**Decisión: prototipo con `koffi` (MIT), producción con un auxiliar nativo en Rust
comunicándose por named pipe.**

El motivo no es preferencia, es un impedimento técnico duro:

> **Una vez que un proceso ha creado una ventana, ya no se puede cambiar su
> DPI awareness.** (`SetProcessDpiAwarenessContext`, documentación de Microsoft.)

Electron ya ha creado ventanas cuando cualquier addon se carga. Un addon
in-process **hereda el DPI awareness de Electron y no puede corregirlo**. Y con
monitores a escalas distintas (100% y 150%), un proceso que no sea
`PerMonitorV2` recibe métricas del escritorio virtual **virtualizadas**, así que
el cursor aterriza desplazado en el monitor secundario.

Un proceso auxiliar declara `PerMonitorV2` en su propio manifiesto y obtiene
píxeles físicos reales. Además:

| | Addon in-process | Auxiliar separado |
|---|---|---|
| DPI awareness | **imposible corregir** | correcto |
| Un fallo en `SendInput` | tumba toda la app | muere el auxiliar, se relanza |
| Subir de Electron 43→44 | recompilar | no le afecta |
| Firma para UIAccess | inviable en `electron.exe` | un `.exe` pequeño y firmado |
| Latencia | µs | decenas de µs, irrelevante frente a 30-100 ms de RTT |

Se empieza con **koffi** llamando a `user32!SendInput` para validar el flujo de
punta a punta en días. El protocolo de eventos es el mismo, así que migrar al
auxiliar no tira trabajo.

Descartados: **`ffi-napi`** (última publicación en 2021, muerto), **`nut.js`**
(retirado de npm público, ahora con licencia comercial propia), **`robotjs`**
(Node-API v3 antiguo; habría que verificar prebuilds para ABI 148).

## Coordenadas: normalizadas 0..1 en el protocolo

Confirmado por la documentación: `SendInput` con `MOUSEEVENTF_ABSOLUTE |
MOUSEEVENTF_VIRTUALDESK` espera **0..65535 sobre el escritorio virtual**. El
protocolo manda 0..1 relativo al monitor elegido, y **la única conversión ocurre
en el host**, que es el único que conoce la geometría.

Detalle que importa: el divisor es `(ancho - 1)`, no `ancho`, porque 65535 mapea
al **último píxel**. Usar `ancho` produce un error de ~1 px que se nota en los
bordes.

**Nunca modo relativo**: la documentación advierte que el movimiento relativo
está sujeto a la aceleración del ratón, que puede **multiplicarlo hasta por
cuatro**.

## Teclado: dos caminos separados, y un "suelta todo"

Confirmado que la separación del protocolo entre `key.text` y `key.press` es la
correcta:

- `KEYEVENTF_UNICODE` exige `wVk = 0` y **sólo se puede combinar con `KEYEVENTF_KEYUP`**.
  No sirve para modificadores ni atajos: no se puede hacer Ctrl+C con Unicode.
  Además `wScan` es de 16 bits, así que los emoji fuera del BMP hay que mandarlos
  como **par de surrogates en dos eventos**.
- Los atajos van con `KEYEVENTF_SCANCODE`, porque el scancode **no cambia con la
  distribución de teclado**, y el móvil no puede conocer la del host.

Hallazgo que hay que implementar sí o sí: `SendInput` **no reinicia el estado del
teclado**. Si el canal se cae con Ctrl pulsado, **la tecla se queda pegada en el
ordenador**. Hace falta un *suelta todo* al desconectar. Se añade al protocolo.

## Límites del host atendido en la sesión de usuario

| Situación | Ver | Controlar |
|---|---|---|
| Apps normales | sí | sí |
| **Apps elevadas (administrador)** | sí | **no** |
| Diálogo de UAC / escritorio seguro | **no** | no |
| Pantalla de bloqueo | **no** | no |

Lo más peligroso es el segundo caso, y merece una advertencia aparte:

> `SendInput` **falla en silencio** contra procesos elevados. La documentación lo
> dice: *"neither GetLastError nor the return value will indicate the failure was
> caused by UIPI blocking"*.

Es decir: el usuario hace clic, la llamada devuelve éxito y **no pasa nada**. Sin
un aviso explícito parece que Luxy está roto. La interfaz debe detectar la
situación por otra vía (ventana en primer plano elevada) y decirlo.

**Luxy no va a eludir estas restricciones.** UIAccess se contempla más adelante
sólo para el auxiliar —`.exe` firmado en Program Files—, y aun así **no da acceso
al escritorio seguro**: la documentación es explícita.

## Acceso desatendido y D-118

Un servicio de Windows **no puede interactuar con el escritorio**: vive en la
sesión 0. D-118 separa el servicio del componente mínimo de la consola.
Su contrato debe acotar operaciones, identidad del llamante y ciclo de sesión.
El proceso Electron y el gateway conservan sus privilegios de usuario.

D-118, aprobada el 24/11/2026, sustituye el aplazamiento y define el servicio
propio para bloqueo e inicio de Windows. Su instalación y activación requieren
al administrador. La sesión de usuario conserva las restricciones anteriores.
UAC pausa el control. Los criterios de aceptación, aviso y corte locales se
recogen en [D-118](../../DECISIONS.md#d-118--acceso-con-el-pc-bloqueado-o-recién-reiniciado).

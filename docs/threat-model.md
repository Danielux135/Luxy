# Threat model del control remoto de Luxy

- **Fecha:** 2026-07-31. Revisado el 2026-11-24 con D-118 y el 2026-11-27 con D-119.
- **Alcance:** emparejamiento, señalización, sesión remota, entrada, archivos
- **Estado:** vivo. Se revisa al cerrar el protocolo y tras implementar.

## Principio que ordena todo lo demás

> Luxy **nunca** debe convertirse en una herramienta de acceso oculto.

De ahí salen dos invariantes que no se negocian por comodidad ni por una demo:

1. **Un dispositivo no emparejado no puede hacer nada.** No hay puerta de
   servicio, ni código maestro, ni secreto compartido que valga por sí solo.
2. **Una sesión activa es siempre visible en el equipo controlado.** No existe
   modo silencioso, ni siquiera para el dueño del equipo.

## Los activos

| Activo | Por qué importa |
|---|---|
| Clave privada del dispositivo | Quien la tenga **es** ese dispositivo |
| Pantalla en vivo | Contraseñas escritas, correo, banca |
| Canal de entrada | Control total del ordenador dentro de la sesión |
| Portapapeles | Suele contener credenciales |
| Archivos | Exfiltración e introducción de malware |
| Registro de auditoría | Si se puede borrar, un ataque se vuelve invisible |

## Escenarios

### 1. Atacante en la red local

**Puede:** ver metadatos de tráfico, intentar suplantar mDNS/DNS.
**No puede:** leer la sesión. WebRTC obliga a DTLS-SRTP; no hay modo sin cifrar.

La señalización utiliza conexiones salientes al gateway configurado. Una sesión atendida aceptada abre también los sockets temporales de WebRTC en los extremos para comprobar y usar una ruta directa. El par puede conocer la dirección y el puerto que se le proponen. El gateway conoce los mensajes ICE que entrega. Una propuesta IPv4 puede contener un puerto que el router traduzca a otro valor. ICE comprueba el alcance y el intercambio DTLS utiliza la huella de la oferta y la respuesta firmadas. Encontrar una ruta conserva los permisos concedidos para esa sesión. Luxy deja la configuración de ambos routers y cortafuegos a sus propietarios. Al cortar se cierra el transporte de la sesión.

### 2. Atacante con acceso al gateway ← **el escenario que define el diseño**

> **Actualización tras la revisión de seguridad del 2026-07-31.** Este escenario
> tenía dos agujeros reales, ya cerrados, que conviene dejar por escrito porque
> ilustran cómo una propiedad puede estar *declarada* y no *implementada*:
>
> 1. **El emparejamiento se podía completar sin ningún humano.** `pair/start` y
>    `pair/confirm` no estaban autenticados y el bando lo elegía el cliente, así
>    que quien fotografiara el QR podía emparejar su propio dispositivo enviando
>    las dos confirmaciones. Las palabras no llegaban a intervenir.
> 2. **El gateway dictaba las palabras de confirmación.** Es decir: el ancla
>    contra la sustitución de claves la proporcionaba justo la parte que este
>    modelo considera no confiable. Ahora cada lado las calcula en local.
>
> Y una tercera, de diseño más que de código: mientras el escritorio no anclara
> localmente las claves de sus pares, la única fuente sobre *con quién estoy
> emparejado* era el gateway. Se ancla al confirmar, y su lista se contrasta
> contra la local en cada consulta.

Es el más importante porque el gateway es infraestructura de terceros
(Cloudflare + Supabase) y hay que asumir que puede caer.

**Puede:** ver quién se conecta con quién y cuándo, cortar el servicio, e
**intentar sustituir las huellas DTLS en la señalización para colocarse en medio**.

**Mitigación:** la oferta y la respuesta SDP **van firmadas** con la clave privada
del dispositivo (ECDSA P-256), y el otro extremo verifica la firma contra la
clave pública emparejada. La huella DTLS viaja dentro del SDP firmado.

**Resultado: un gateway comprometido no puede escuchar ni inyectar.** Queda
reducido a un buzón que puede negar el servicio, nunca a un intermediario.

Sin esta firma, todo lo demás daría igual: quien controla la señalización
controlaría la sesión por muy cifrado que fuera el transporte.

### 3. Token del móvil robado

**Puede:** si el token bastara, suplantar al móvil.

**Mitigación:** el token **no basta**. La autenticación exige firmar un reto con
la clave privada, que en Android vive en Keystore/StrongBox y en iOS en el Secure
Enclave, **no exportables**. Un token copiado de una copia de seguridad no sirve
sin la clave. Ver [ADR 0001](adr/0001-identidad-de-dispositivo-p256.md).
D-118 exige además habilitación local de ese par y un factor nuevo ligado al
host y a la sesión. La custodia física de la clave depende del cliente. La
firma de un reto nuevo y el bit de verificación de usuario (UV) acreditan la
respuesta del autenticador. Por sí solos no acreditan que el sistema haya
vuelto a mostrar el PIN o la biometría en esa ocasión. LA-085 registra la
interacción real. Hasta verificar esa propiedad, el diagnóstico no habilita
el acceso desatendido ni la administración de otros aparatos.

La ceremonia de alta para cortes requiere las claves emparejadas del host y del par y una clave distinta para el factor. El host comprueba la aserción para el RP `localhost`, el origen exacto `http://localhost:47831`, el reto de un uso, la firma y los bits de presencia y verificación. No se exige atestación del fabricante. La aceptación local posterior guarda el registro con la protección del sistema y revalida la identidad. Un cambio de clave o de origen obliga a revisar el alta. El registro sólo identifica un factor para corte y revocación. El gateway del alta ve identificadores de ambos aparatos, tiempos, nonces públicos, claves públicas emparejadas y efímeras y el tamaño del sobre. Guarda una oferta y una respuesta durante el plazo del reto. La respuesta del autenticador viaja cifrada mediante ECDH P-256, HKDF y AES-GCM. El gateway puede retrasarla, perderla u ocultarla, pero la aceptación depende de las dos firmas y la confirmación en la bandeja.

### 4. Teléfono perdido

El móvil perdido puede conservar sus claves y una sesión ya abierta. El host
atendido pide confirmación local. D-118 exige un factor verificado de nuevo
para el desatendido. Revocar el aparato debe cortar cualquier sesión abierta,
liberar la entrada e impedir la siguiente conexión. D-118 exige cortar antes de
60 s desde la última autorización si el gateway no confirma otra. En el host
atendido, el permiso de 45 s cubre también la captura y cada envío de entrada.
Desde .4.2.2 el renderer no puede solicitar fuentes de vídeo o audio al navegador. El proceso principal valida el remitente, la autorización y el monitor al recibir cada petición y antes de entregar el fotograma. El auxiliar Windows funciona en la sesión de usuario y consulta el escritorio interactivo. LA-089 comprobará la ruta del PC de casa.
El administrador podrá
hacerlo localmente o desde otro aparato administrador con verificación nueva.
El botón de corte del host conserva la sesión que lo originó. El diagnóstico
de órdenes verifica la vinculación al host, al administrador, al objetivo y a
la sesión del corte con dos claves independientes. La prueba real de pérdida
y corte consta en LA-083.

La petición de reto y el acuse de lectura usan dos dominios de firma exclusivos. Un acuse sólo afirma que el host leyó esa petición. El gateway conoce el host, el administrador, el UUID de destino, el tipo de solicitud y sus tiempos. La bandeja revalida el registro local del administrador y el destino antes de marcarla recibida. La ruta pública no acepta órdenes ni pruebas del factor. El aviso y las marcas de cancelación vencen en dos minutos. Se limitan a una petición activa y hasta 16 identificadores de cancelación por pareja. Una cancelación fuera de cuota devuelve 429 y el cliente debe tratarla como pendiente de confirmación.

Una orden administrativa usa dominios de firma propios y requiere identidad del administrador, factor y autorización vigentes en el host. El reto liga acción, objetivo y, para el corte, la sesión exacta. Se consume inmediatamente antes del efecto. El recibo de la orden registra por separado el veto, el cierre y las confirmaciones de revocación local y del gateway. En .6.2.5 se prueba en proceso con aparatos sintéticos.

El host firma el cierre observado al pulsar el indicador. El comprobante incluye el host, el aparato, la sesión y los estados de la captura y de la entrada. Una copia sólo acredita lo que el host firmó en ese momento. El visor comprueba la clave emparejada y coteja la sesión cuando esa pestaña conserva su identificador. El historial local puede perderse o borrarse. El host separa las identidades según el origen del gateway y vuelve a comprobar el perfil y las claves después de cada confirmación diferida.

### 5. Sesión WebRTC interceptada

**No puede** leerla: DTLS-SRTP es extremo a extremo, incluso pasando por TURN —
el relay sólo reenvía paquetes que no puede descifrar.

### 6. Señalización manipulada

Cubierto por el escenario 2. Además, cada mensaje lleva secuencia estrictamente
creciente y marca de tiempo con ventana de dos minutos.

### 7. TURN malicioso

**Puede:** ver volumen y temporización del tráfico, y cortarlo.
**No puede:** descifrar. TURN es un relay ciego.

**Mitigación:** credenciales TURN **efímeras**, generadas por el Worker con TTL
corto. Nunca credenciales permanentes en el cliente.

### 8. Paquete alterado en tránsito

Cubierto por SRTP, que autentica cada paquete.

### 9. Dispositivo previamente autorizado, ahora comprometido

Es el escenario **peor** y hay que ser honesto: un dispositivo emparejado y
comprometido puede hacer todo lo que se le concedió.

**Mitigación:** permisos por sesión, no permanentes; el modo atendido pide
confirmación cada vez; vencimiento de permisos; timeout de inactividad; duración
máxima configurable; indicador persistente y registro local de aparato, hora,
permisos, resultado y cierre. No se registran imágenes, pulsaciones ni secretos.
D-118 exige un factor nuevo incluso si el aparato ya estaba autorizado.

**Lo que NO se pretende:** Luxy no puede distinguir a un usuario legítimo de un
atacante que controla su móvil desbloqueado. Ningún producto de esta categoría
puede.

### 10. Aplicación maliciosa enviando eventos

**Mitigación:** la puerta única en `guardControlMessage`. Un mensaje sólo se
ejecuta si supera **seis** comprobaciones: tamaño, sesión viva, esquema, versión,
secuencia/reloj y **permiso concedido en esa sesión**. Está en un solo sitio a
propósito: repartido, tarde o temprano aparece un camino que se salta una.

Probado además revirtiendo las protecciones: sin la comprobación de permisos
fallan 5 pruebas, sin anti-replay fallan 2.

### 11. Intento de control con el PC bloqueado

El host atendido de usuario corta al bloquearse Windows. D-118 reabre este
escenario para un servicio instalado y habilitado por un administrador. Un
fallo del componente privilegiado podría exponer credenciales desde el inicio
del equipo. El diseño limita sus operaciones y sus llamantes locales, dispone
actualizaciones verificadas y conserva la autenticación de Windows. Aviso
y corte visibles en la consola bloqueada son requisitos de aceptación.
La suspensión y la protección previa al arranque se prueban en LA-084.

**Peligro real y distinto:** `SendInput` **falla en silencio** contra aplicaciones
elevadas — ni el valor de retorno ni `GetLastError` lo indican. El usuario hace
clic y no pasa nada. La interfaz debe detectarlo y decirlo, o parecerá un fallo
de Luxy. Ver [ADR 0005](adr/0005-host-windows.md).

### 12. Archivo malicioso transferido

**Mitigación:** nunca se ejecuta nada automáticamente; los archivos van a una
carpeta de descargas propia de Luxy; el nombre se sanea y se rechaza cualquier
recorrido de rutas; hay tope de tamaño y verificación de hash; y la recepción
requiere la capacidad `file_receive` concedida en esa sesión.

## Lo que queda fuera del modelo

Con honestidad, porque no reconocerlo sería peor:

- **Malware con privilegios en el equipo controlado.** Si ya está dentro, no
  necesita Luxy.
- **Control completo del autenticador y del cliente autorizado durante una sesión.** El riesgo persiste hasta el corte o la revocación.
- **Compromiso del Secure Enclave o de StrongBox.**
- **Análisis de tráfico**: quién habla con quién y cuándo es visible para el
  gateway y para el TURN. Se acepta.

## Verificación

Cada escenario del 1 al 12 tiene su prueba automática o su decisión documentada.
Se ejecutará `/security-review` dos veces: al cerrar el protocolo y tras
implementar el host.

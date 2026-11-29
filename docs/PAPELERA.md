# Archivar, borrar y recuperar en Luxy

**Si acabas de archivar una conversación**, pulsa **Explorar → Abrir conversaciones archivadas** y selecciona su título. Puedes leerla allí o pulsar **Restaurar** para devolverla a **Activas**. Se conserva hasta que decidas moverla a la papelera.

**Para borrar una conversación de Studio**, abre el hilo, pulsa **Organizar → Mover a la papelera** y comprueba el título. Si entraste con el acceso rápido de Windows o la sesión de tu cuenta necesita renovarse, el diálogo permite verificar tu identidad con la contraseña de Privado o la clave de recuperación. Tras verificarla, pulsa **Mover a la papelera** para confirmar. Si falla la conexión, el diálogo conserva el hilo y permite volver a comprobar el servicio.

**Para recuperarla**, pulsa **Ver mi papelera** en el aviso del traslado, elige **Explorar → Abrir la papelera privada** o entra por **Privado → Biblioteca → Papelera**. Cada fila muestra el nombre, el destino de recuperación y la fecha y hora límite. Selecciona **Recuperar** y confirma el destino. El plazo es de siete días desde el traslado.

| Al mover este contenido | Al recuperarlo |
| --- | --- |
| Conversación de Studio | Vuelve a Activas o Archivadas con sus turnos. Los documentos guardados por Luxy se recuperan junto con el hilo. |
| Conversación de Privado | Vuelven su historial y sus adjuntos. |
| Foto, vídeo o archivo adjunto, como un PDF o ZIP | Vuelve el archivo a su conversación. Si también moviste la conversación a la papelera, recupérala primero. Si el hilo sigue activo y falta en este equipo, Luxy te permite elegir dónde guardar una copia sin cifrar. Cancelar conserva el archivo en la papelera. |
| Personaje, memoria o ficha | Vuelve al apartado correspondiente de Privado. |
| Ficha de proyecto, conexión, proveedor o ajustes de modelo | Se recupera en la configuración de la instalación donde pulses Recuperar. Las credenciales revocadas requieren introducir una clave de nuevo. |
| Archivos de un trabajo descartado | Se guardan en **Archivos recuperados**, dentro de la carpeta de artefactos del trabajo. Puedes abrirla desde el aviso de recuperación. Si habías preparado cambios en Git, también encontrarás **Cambios preparados.patch** en la carpeta de artefactos. |

## Usar la papelera desde otro equipo

Abre la versión actualizada de Luxy y entra en **la misma cuenta de Privado** con tu contraseña o clave de recuperación. El servicio comprueba el identificador de la cuenta y Luxy usa la llave de esa bóveda para descifrar el contenido. La apertura rápida de Windows por sí sola no permite recuperar elementos. Si Luxy conserva una sesión anterior a esta actualización, vuelve a entrar en la cuenta.

Al configurar la papelera el 29 de noviembre de 2026, el servicio tenía una cuenta registrada. Luxy ya admite varias cuentas. Crear otra conserva la vinculación de la papelera con la primera. Sustituir la cuenta o perder su llave sin una migración previa impide recuperar lo que cifró. Una cuenta nueva con el mismo correo tiene otro identificador.

Un PC desconectado puede seguir mostrando su última copia local hasta que vuelva a sincronizar. Para mover un trabajo o un documento de Studio guardado en un solo PC, abre Luxy en el equipo que conserva el original. La papelera guarda el contenido cifrado antes de retirarlo de su ubicación. Los archivos que hayas exportado tú al Explorador de Windows se gestionan desde Windows.

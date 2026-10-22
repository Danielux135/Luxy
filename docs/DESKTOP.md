# Luxy Desktop

Aplicación de escritorio para Windows y sede principal de Luxy Studio. Desde la
vista Trabajos se eligen máquina, proyecto, proveedor y modelo, se crea la tarea
y se consultan historial, eventos, resultado, pruebas y resumen del diff.
Telegram permanece como canal secundario.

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

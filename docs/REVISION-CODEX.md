# Revisión del código de Luxy con Codex (REV-CODEX-001)

Plan del 2026-10-20, sobre `main` en `e1a39a5` (~~el código no ha cambiado desde `d9bda51`~~). Este archivo no entra en la copia que lee Codex.

> **Antes de volver a lanzar esto hay que rehacer la foto (01/12/2026).** Lo
> tachado dejó de ser cierto. Los commits `fbb3fd6` y `73ba47d` —`D-121`,
> tareas `OPS-SONDEO-001` y `OPS-SONDEO-002`— reparten la presencia de la
> máquina entre el claim y el control, cambian el ritmo del sondeo en el agente
> y en el renderer, y suman 675 líneas añadidas y 194 quitadas en cinco
> archivos, 549 de ellas en `apps/agent/src/agent.ts`.
>
> Las cinco unidades afectadas —`agent-05-nucleo-host`,
> `gateway-crypto-infra-03-cola-api`, `gateway-crypto-infra-04-sql-scripts`,
> `shared-02-seguridad-operacion` y `shared-04-contrato`— llevan ya su aviso de
> foto desactualizada y **sus invariantes corregidos**, así que no mandarían a
> Codex a buscar un fallo que no existe. Lo que sigue desplazado son **sus
> citas de línea**, y también los recuentos de líneas por archivo de sus fichas.
>
> Por el punto 5 de este mismo archivo, una foto que ha cambiado no se arregla:
> se tira y se rehace de cero. Así que **cuando toque pasarle código a Codex
> para que supervise, esas cinco unidades se regeneran primero**, con sus citas
> y sus recuentos tomados del commit que Codex vaya a leer. Las otras 38 no las
> toca este cambio.

## 1. Qué es

Codex CLI 0.154.0, con la sesión de ChatGPT de Daniel y el modelo `gpt-6-astra`, lee **todo** el código de Luxy, unidad a unidad, y propone mejoras. «Todo es todo»: código, pruebas, scripts PowerShell y `.cmd`, y migraciones SQL; 43 unidades y unas 208.000 líneas. Busca de todo: fallos, seguridad, diseño (también cómo partir `Vault.tsx` y `handlers.ts`), duplicación, código muerto, rendimiento, tipos, comentarios que mienten o sobran, y pruebas repetidas, inútiles o que faltan.

Codex no toca nada: lee una copia fija del repositorio (la «foto») en modo `read-only`, sin MCP, web ni plugins, y contesta un JSON con un formato fijo. Los subagentes los prohíbe el prompt: con `gpt-6-astra` la herramienta `spawn_agent` sigue ahí aunque se apague `multi_agent`, y que no la usó se comprueba en el registro.

## 2. Quién hace qué

- **Codex lee y propone.** Lee entero cada archivo de su ficha y devuelve cada hallazgo con su cita. Solo ejecuta órdenes de lectura (`git`, `rg`, `Get-Content`) y el intento de escritura del Paso 0, que debe fallar. No escribe, no ejecuta pruebas, compilaciones ni instalaciones, y no decide nada.
- **Claude verifica y aplica.** Comprueba que a Codex le llegó entero cada archivo, intenta tumbar cada hallazgo y deja un informe con una tabla. De día aplica lo que Daniel elija, en lotes pequeños.
- **Daniel decide y autoriza.** Contesta la tabla («aplica H01 H03; no H02; aplaza H05») y da el sí a cada commit.

## 3. Las piezas

- **En el repositorio, en `docs/revision-codex/`:** `PROMPT-BASE.md` (las reglas de Codex), `salida.schema.json` (el formato de su respuesta), `lanzar-revision.cmd` (el lanzador), `lanzar-desacoplado.cmd` (el mismo lanzador, pero fuera de la app), `parar-revision.cmd` (para la revisión en marcha) y `unidades/<ficha>.md`, una ficha por unidad: qué lee entero, qué es deliberado, qué ya se sabe y qué preguntas tiene que contestar. Las fichas se escriben por tramos, y Daniel las ve antes.
- **Fuera, en `%LOCALAPPDATA%\LuxyRevision`:** la `foto\` (copia fija de `main`, sin los documentos de continuidad ni este plan), la cola (`estado.json`), la herramienta que hace la parte mecánica (`herramientas\revision.mjs`: foto, lanzar, parar, comprobar lo leído y cuota), lo que deja cada ejecución (`salidas\`), los informes para Daniel (`verificado\`) y `ajustes.cmd`, por si hiciera falta otro modelo u otro CLI.

## 4. Cómo se lanza

**Ahora, a petición**, de dos formas:

- **Daniel se lo pide a Claude** («lanza la siguiente», «lanza <ficha>», «¿cómo va la revisión?», «para la revisión», «para después de esta», «sigue»). Claude lo lanza desacoplado, fuera de la app (`lanzar-desacoplado.cmd` o la herramienta, con `Win32_Process.Create`, como Luxy en la skill `abrir-luxy`): ni el tope de 30 minutos de la consola ni cerrar la app de Claude lo cortan. «Para la revisión» es `node revision.mjs parar`: pone la pausa y corta la unidad en curso. «Para después de esta» es solo la pausa (`pausa "<motivo>"`): la unidad en curso termina. «Sigue» quita la pausa (`pausa -`).
- **Daniel lo lanza en su PowerShell**, una orden por bloque y sin cerrar la ventana, y después le dice a Claude «la he lanzado yo»:

```powershell
& "$env:LOCALAPPDATA\LuxyRevision\foto\docs\revision-codex\lanzar-revision.cmd" agent-03-barrera-disco max
```

```powershell
$LASTEXITCODE
```

**Parar, se lance como se lance.** `parar-revision.cmd` busca el Codex que trabaja en la foto y mata su árbol (`taskkill /PID <su node> /T /F`). El lanzador acaba entonces por su camino: apunta el código de Codex, comprueba la foto, escribe `fin= rc=9` y quita el cerrojo. Si a los 60 s el lanzador no ha terminado, también mata el suyo y retira el cerrojo. Daniel, en su PowerShell (no pone la pausa):

```powershell
& "$env:LOCALAPPDATA\LuxyRevision\foto\docs\revision-codex\parar-revision.cmd"
```

No se para con `Stop-Process` ni con `taskkill` sobre el PID del cmd que imprime el lanzador desacoplado. Sin `/T`, Codex sigue vivo, huérfano y gastando cuota; con `/T`, el cerrojo se queda puesto. El PID del cmd queda en `en-curso\pid.txt` y en la línea `pid=` del `.meta.txt`. Además, la pasada para una ejecución que pasa de `tope_horas` (en `estado.json`; 6 h, provisional hasta medir la prueba inicial), y esa parada cuenta como fallo.

**Después, también sola.** Cuando la prueba inicial haya medido lo que gasta una unidad, Claude propone una tarea programada de la app de Claude que trabaje de noche: recoge lo terminado, lanza la siguiente unidad y verifica. Nunca aplica ni commitea. Daniel ve su texto antes de que se cree.

## 5. Cuota: gastarla entera

Daniel quiere gastar toda la cuota de ChatGPT posible, porque se renueva. Por eso **no hay tope del 70 %**:

- se lanza una unidad detrás de otra, nunca dos a la vez, mientras quede cuota;
- por cuota, sólo se para cuando Codex dice que no queda; la herramienta apunta cuándo se renueva y no vuelve a lanzar hasta entonces;
- Codex no escribe nada hasta su JSON final, así que una ejecución que la cuota (o una parada) corta sin dejarlo no cuenta: tras la renovación se vuelve a leer lo que leyó. De una que sí lo deja, sólo se relanza lo que faltaba.

**Aviso.** La cuota es la misma para todo lo que usa Codex con esa cuenta. Cuando se agote, y hasta la renovación, el trabajo de fondo de la bóveda de Luxy, si va por Codex, fallará: Luxy espera 10 minutos y lo reintenta, sin perder nada de lo que escribe Daniel (`D-109`). Si se quiere que siga, se pasa a Claude Code mientras tanto. Tampoco irán la app de Codex ni nada de Luxy que use Codex.

Aparte de la cuota, la revisión se pone en pausa sola, y avisa una vez, si la foto cambia (también dentro de `.git`: el lanzador compara una huella de antes y de después, porque `git status` no lo ve), si Codex usa algo prohibido, si el modelo o la caja no son los pedidos, o si Codex falla o inventa citas dos veces seguidas. Sólo Daniel la quita. Una foto que ha cambiado no se arregla: se tira y se rehace de cero, sin ejecutar `git` en ella.

## 6. Cómo verifica Claude, y las clases

Primero comprueba, con el registro de sesión de Codex, que le llegó entero cada archivo; si falta algo, se lanza sólo eso. Después cada hallazgo pasa, en orden, por seis comprobaciones, y se para en la primera que cae: **V1**, la cita existe; **V2**, no choca con una decisión (la lista roja, las trampas de la ficha, la D); **V3**, no se sabía ya; **V4**, no lo bloquea un trabajo en curso; **V5**, Claude no lo refuta (llamadores, la prueba que fija la conducta, el código que lo impide); **V6**, hay una fuente de lo que debería pasar.

| Clase | Cuándo | Qué pasa |
|---|---|---|
| DESCARTADO | Cae en V1, V2 o V5 | El motivo, en una línea |
| CONOCIDO | Cae en V3 | Su ID y lo que aporta |
| APLAZADO | Cae en V4 | La condición que lo desbloquea |
| CRITERIO | Cae en V6: no hay fuente de lo esperado | Lo decide Daniel; no cuenta como fallo |
| POR-REPRODUCIR | Pasa las seis y es un fallo de conducta | Puede ir a un lote. Primero, una prueba que falle; si no falla, cae |
| CONFIRMADO | Pasa las seis sin cambiar conducta: comentario, código muerto, duplicación, diseño, pruebas | Puede ir a un lote si no toca ninguna D |
| HIPÓTESIS | Pasa las seis, pero sólo se vería en Electron, Postgres, la red o el proveedor | Se apunta y, si vale la pena, una LA |

Un hallazgo crítico, o uno que pide reabrir una D, lo revisa además un ayudante sin contexto previo.

Lo que Daniel elige se aplica de día: un lote sale de una sola unidad (5 hallazgos o unas 200 líneas como mucho), un fallo empieza por su prueba que falla, partir un archivo gigante es un lote por movimiento, y cada lote lleva `npm run check` en verde y su commit con el sí de Daniel. Los lotes del gateway o del código de F1 esperan a la prueba en vivo de F1.

## 7. Lista roja: no se aplica nunca sin una D nueva

| Propuesta | Lo impide |
|---|---|
| Poner `touch()` en `subkeyFor()` o en un lector; contar el trabajo de fondo como actividad | D-106 |
| Reintentar un corte que ya tenía texto, o una llamada ya cobrada | D-016, F26 |
| Leer el dueño fuera de `PrivateConversationStore.owner()`/`list()`; volver a traer `characterOf` o `latest*` | D-103 |
| Leer `latestMemory` para usarla, sin `effectiveSealed` ni `markRelinkApplied` | D-108 |
| Unir AI Horde y Xavira; usar `callback_url`; poner la clave anónima por defecto | D-064, D-068, D-042, D-065 |
| Rodear el filtro de AI Horde; volver a traer «ass/back to camera» | D-091, D-096 |
| Tocar `luxy_claim_job`/`luxy_expire_leases`, reasignar un trabajo empezado o editar 0001–0008 | CLAUDE.md, D-014 |
| Cambiar bytes persistidos de vault-crypto, o subir los parámetros de recuperación | D-039–D-041, D-044, D-046, D-049 |
| Buscar `<LUXY_MEMORY>` con `indexOf`; añadir memoria de reserva; usarla en lugar de `<LUXY_RECAP>`/`<LUXY_RELINK>` | D-019, D-108 |
| Aflojar `redact`/`isSecretKeyName`; campos nuevos acabados en `Token(s)` o `Key` | D-107 |
| Tocar literales, orden u ortografía del prompt con LA-05x abiertas | D-102, D-104, D-105 |
| Ajustar umbrales sin medir | D-102, D-104, D-107, D-108 |
| Pasar el prompt por argv; usar flags sin detección; `--dangerously-*`; `danger-full-access` | D-082, D-105 |
| Aflojar `confinePath`, `allowHostChecks`, la lista blanca o la doble confirmación del push | D-005, D-035 |
| Pasar `conversation-store` a asíncrono; unificar las políticas de lectura de los almacenes | D-106, D-110, D-108 |
| Borrar como «código muerto» un contrato reservado (F9.10/F9.11, `recipient.ts`, Luxy Remote) | D-039, Fase 8 |

## 8. Orden por tramos

Una unidad no se revisa mientras un trabajo de Daniel está cambiando sus archivos. Primero va lo que nadie toca y, dentro de cada tramo, lo más sensible.

| Tramo | Qué | Unidades | Espera a |
|---|---|---|---|
| 1 | Lo que nadie toca; empieza por la prueba inicial | 8 | Nada |
| 2 | `handlers.ts` y `Vault.tsx`, con su plan de partición | 2 | Que ni F2 ni F41 se estén construyendo |
| 3 | El núcleo de la sincronización (F1) | 5 | Que F2 no se esté construyendo |
| 4 | Lo que tiene pruebas, medidas o trabajo anotado, y F2 no toca | 15 | Las que toca F41, a que no se construya |
| 5 | Lo que toca F2 | 10 | Que F2 esté commiteado |
| 6 | Luxy Remote, en pausa; sólo informe | 3 | Nada |

**`Vault.tsx` y `handlers.ts`:** Daniel lo dejó a criterio de Claude (20/10). Van justo detrás del tramo 1, en el primer hueco sin F2 ni F41 en construcción. F41 es lo que más les va a añadir, así que **F41 no empieza a construir hasta que su partición esté commiteada**, y nace ya en módulos propios. F2 no espera por ellos: si empieza antes, los dos gigantes van los primeros cuando F2 esté commiteado. Cada movimiento de la partición es un commit, y las guardas de texto se mueven con su código.

Esfuerzo `max`, y `xhigh` en las pantallas y en Remote. Las unidades de más de 250 KB van en dos partes.

## 9. La prueba inicial: `agent-03-barrera-disco`

La primera unidad es de verdad, no un ensayo: la barrera de disco del agente (bucle con herramientas, rutas confinadas, worktrees y aprobaciones). 17 archivos, 5.397 líneas, una llamada, esfuerzo `max`. Comprueba la mecánica y mide el coste. **GO** si se cumple todo:

1. **Mecánica:** Codex no pudo escribir, la foto sigue limpia (también `.git`), la respuesta tiene el formato, las tildes llegan bien, en `eventos.jsonl` hay un solo `agent_message` (el JSON final) y el registro dice `gpt-6-astra`, `max`, `read-only` y nada de MCP, web ni subagentes (ninguna llamada a `spawn_agent`).
2. Leyó entero cada archivo, como mucho con dos relanzamientos de lo que faltó.
3. Ninguna cita inventada.
4. Al menos la mitad de los hallazgos sigue en pie tras la verificación, y ninguno propone algo que la ficha marca como deliberado sin decir con qué choca.
5. Contestó con cita todas las preguntas de la ficha, y Claude sostiene al menos dos de cada tres respuestas.
6. **Coste medido:** lo que gasta una unidad y cuántas caben hasta la renovación.

**Si falla la mecánica:** con el modelo no admitido, otro en `ajustes.cmd` o un CLI aparte que instala Daniel (el global no se toca: lo usa Luxy, `D-084`); con el formato rechazado, sin esquema (`REV_ESQUEMA=no`); sin red desde la consola de Claude, lanza Daniel.

**NO-GO:** Claude ajusta una vez las reglas de Codex, enseñando antes el cambio, y repite la misma unidad. Si vuelve a salir NO-GO, Daniel decide: parar, o dejar a Codex sólo comentarios que mienten, código muerto y pruebas que faltan.

## 10. Pasos

| ID | Qué | Quién |
|---|---|---|
| REV-CODEX-01 | Las preguntas abiertas | Daniel; contestadas el 20/10 |
| REV-CODEX-02 | Las piezas y este plan al repositorio, `npm test` y commit | Claude, con el sí de Daniel |
| REV-CODEX-03 | `LuxyRevision`, la foto y la cola; cada archivo en una sola unidad | Claude, con el sí de Daniel |
| REV-CODEX-04 | La prueba inicial y su GO | Lanza Claude o Daniel; verifica Claude |
| REV-CODEX-05 | Ajustar la cola con lo medido, fichas del tramo 1 y la tarea nocturna | Claude, con el sí de Daniel |
| REV-CODEX-06 | La cola: informes y fichas del tramo siguiente | Claude |
| REV-CODEX-07 | Decisiones y lotes | Decide Daniel; aplica Claude |
| REV-CODEX-08 | Cierre: borrar la foto y la tarea, e informe final | Claude, con el sí de Daniel |

## 11. Reglas de Daniel

- Nada entra en la memoria, en CLAUDE.md, en AGENTS.md ni en la documentación (tampoco las fichas, las trampas nuevas ni el texto de la tarea) sin enseñarle antes el texto completo. Nada cambia en su equipo sin su sí.
- Commits como `Danielux135 <122214161+Danielux135@users.noreply.github.com>`, sin `Co-Authored-By` ni nada de Claude. Después de cada uno, estas dos comprobaciones (la segunda no debe dar nada): `git log -1 --format='%an <%ae> | %cn <%ce>'` y `git log -1 --format='%B' | grep -i "claude\|anthropic"`.
- Sin `git push`.

**Lo que no se hace:** nada de maquinaria de secretos (a Daniel le da igual que Codex los lea, y las reglas de `LA-071` se quedan como están), ni `--ephemeral` (sin registro no se puede comprobar qué leyó), ni esfuerzo `ultra` (delega en subagentes), ni `codex review` (revisa diffs, no el código entero).

# U-AGENT-03 · La barrera de disco: bucle agéntico, herramientas confinadas, worktrees, aprobaciones, comprobaciones y artefactos

Orden: 1 de 43 (tramo 1), prueba inicial. Modo: arreglos. Esfuerzo: max.
Los números de línea son de `main` en `e1a39a5`; el código de esta unidad no cambia desde `d9bda51`.

## Archivos a leer enteros, de la primera a la última línea (5.397 líneas: código 2.452, pruebas 2.945)

| Archivo | Líneas | Comentarios |
|---|---:|---:|
| apps/agent/src/providers/agentic-loop.ts | 228 | 15 % |
| apps/agent/src/providers/tool-protocol.ts | 267 | 22 % |
| apps/agent/src/tools/confine.ts | 228 | 25 % |
| apps/agent/src/tools/definitions.ts | 190 | 19 % |
| apps/agent/src/tools/executor.ts | 495 | 11 % |
| apps/agent/src/tools/manifest-guard.ts | 90 | 23 % |
| apps/agent/src/git.ts | 448 | 17 % |
| apps/agent/src/approvals.ts | 286 | 19 % |
| apps/agent/src/test-runner.ts | 135 | 12 % |
| apps/agent/src/artifacts.ts | 85 | 32 % |
| apps/agent/src/providers/agentic-loop.test.ts | 329 | 6 % |
| apps/agent/src/tools/confine.test.ts | 202 | 5 % |
| apps/agent/src/tools/executor.test.ts | 405 | 3 % |
| apps/agent/src/approvals.test.ts | 268 | 10 % |
| apps/agent/src/artifacts.test.ts | 106 | 9 % |
| apps/agent/src/providers/live.test.ts | 502 | 12 % |
| apps/agent/src/agent.test.ts | 1.133 | 6 % |

## Qué hace
Es la barrera de seguridad real del agente: el bucle de herramientas deja al modelo leer, buscar y editar solo dentro del worktree (rutas confinadas con realpath, sin shell ni red) y ejecutar únicamente las comprobaciones declaradas en el proyecto y en lista blanca (`test-runner.ts`). Alrededor, `git.ts` crea, reanuda, confirma, descarta y publica worktrees aislados; `approvals.ts` ejecuta en el propio agente aplicar, descartar y publicar, con sus puertas; y `artifacts.ts` guarda las salidas largas con el nombre y la ruta que decide Luxy.

## Decisiones que mandan aquí (de DECISIONS.md lee solo la sección de cada una)
- **D-005**: las tareas que pueden escribir trabajan en un worktree y la carpeta original no se toca; aplicar crea un commit aislado solo tras confirmación; descartar elimina el worktree solo tras confirmación; push con dos confirmaciones y `allowPush: true`. Corrección del 2026-08-10: sin Git, `.gitignore` solo si no existe, `git init` y commit local «estado inicial» sin remoto antes de crear el worktree; nunca con `allowEdits: false`.
- **D-006**: la suite automatizada usa mocks para proveedores, gateway, Telegram y Supabase; las pruebas reales de proveedor son manuales, explícitas y separadas. En esta unidad son las de `live.test.ts`.
- **D-008** y **D-023**: una conversación y una evaluación son de solo lectura: no crean worktree, no conceden herramientas y no ejecutan comprobaciones. Lo aplica job-runner (U-AGENT-04).
- **D-013** (aceptada para diseñar): una web, un documento o un bloque grande no se guarda en `resultSummary` ni en la memoria; debe existir una ruta de artefacto con límites y procedencia.
- **D-034**: la ficha del proyecto es local; sus instrucciones solo entran en trabajos agentic, dentro de un bloque explícito, y nunca autorizan salir del worktree, publicar ni desplegar. Editarla puede cambiar `allowEdits`, `allowHostChecks`, `allowCommit` y `allowPush`, pero no ejecuta nada: commit sigue requiriendo aprobación explícita, y push, dos confirmaciones y `allowPush: true`.
- **D-035**: un check nunca es una orden de shell, sino una tupla de ejecutable y argumentos. Studio aplica al guardar la política pura de `packages/shared/src/test-commands.ts`, y el agente vuelve a validar justo antes de `spawn` (cwd, timeout y entorno permitido), aunque la configuración se haya tocado fuera de Studio. `allowHostChecks` es una puerta aparte, explícita y falsa por defecto.
- **BUG-GIT-IDENTITY-001** (sin D; el bloque no está en esta copia): la identidad de respaldo solo entra en `commitWorktree` cuando el equipo no tiene ninguna; un commit de trabajo conserva la autoría real del usuario.

## Reglas del repositorio que lo fijan
- `apps/agent/CLAUDE.md`: los comandos van con `spawn`, nunca con `exec` ni `shell: true`; las rutas se validan siempre (absolutas, sin `..`, dentro del worktree y con `realpath` contra enlaces); la carpeta del usuario no se toca jamás; nunca el entorno completo a un proceso hijo; solo se ejecutan comandos declarados en el proyecto Y en `ALLOWED_TEST_EXECUTABLES`, una lista sin `curl`, `wget`, `bash`, `powershell`, `cmd` ni `git`, y añadir uno exige justificación y prueba.
- `CLAUDE.md`: toda tarea que pueda modificar archivos corre en un worktree de la carpeta de Luxy (`<id>-<timestamp>`, rama `luxy/<id>-<slug>`), que Studio puede preparar antes del primer prompt y reutilizar sin otra rama ni otra carpeta; los worktrees con cambios no se borran sin aprobación explícita; aplicar y descartar exigen confirmación, y ninguno mezcla la rama principal ni hace push; las pruebas de un proyecto modificado no corren en el anfitrión sin `allowHostChecks: true`; contra la inyección de instrucciones, la defensa real es el aislamiento del worktree y la lista blanca, no el texto del prompt.
- `agent.test.ts` lanza `git` y `node` de verdad en carpetas temporales, a propósito: ahí aparecen los fallos de Windows (lo dicen `apps/agent/CLAUDE.md` y `CLAUDE.md`).

## Trampas (parecen fallos y son deliberadas)
1. `confinePath` (confine.ts 135-228): resuelve con realpath el antepasado EXISTENTE más cercano, para que crear un archivo no se salte la comprobación de junctions; si realpath falla, deniega (192-200), y en `assertNoReparsePoints` un componente que aún no existe se ignora a propósito (121); compara en minúsculas en Windows y por segmento (raíz + separador); NO recorta el candidato (un espacio final es justo lo que detecta); rechaza el byte nulo, los prefijos `\\?\` y `\\.\`, las rutas UNC, los flujos alternativos (':' tras la unidad), los dispositivos reservados y los segmentos acabados en punto o espacio; los nombres de `isForbiddenName` se rechazan también para leer; `.git` es inaccesible. La cabecera (1-18) explica los tres huecos de la comprobación anterior; las demás reglas llevan su motivo en línea.
2. `executor.ts` `execute` (95-159) nunca lanza por un fallo de herramienta: lo devuelve al modelo para que se corrija, y solo `ToolLimitError` (límites y cancelación) corta el bucle. `allowEdits` se comprueba aquí, en el agente, y no solo en la interfaz. `canVisit` no sigue enlaces, salta `.git`, `node_modules` y los nombres prohibidos, y vuelve a confinar. `apply_patch` exige coincidencia única. La salida va redactada y cortada a 20.000 caracteres; `readFile` rechaza los archivos de más de 512.000 bytes y `searchText` los salta.
3. `runConfiguredCommand` (executor.ts 438-494): el modelo elige el ÍNDICE, nunca el comando; reutiliza `runProjectTests` con su lista blanca; el tope de tiempo es el menor entre el del modelo (`maxCommandDurationMs`) y el del proyecto.
4. `definitions.ts`: no hay shell, red, git push/remote/config ni despliegue, y no es un olvido (6-11); `git_diff` no admite `path`, porque aceptarlo e ignorarlo engañaba al modelo (54-56); `run_lint` y `run_build` ejecutan la MISMA lista que `run_tests`, y su descripción lo dice (124-139); `zodToJsonSchema` está escrito a mano para no meter una dependencia en el proceso que ejecuta código (163-169).
5. `manifest-guard.ts` bloquea EJECUTAR comprobaciones cuando cambia un manifiesto (`npm test` ejecuta lo que diga package.json), no la edición (12-15). La huella se toma dos veces a propósito: `ToolExecutor` para el `run_tests` del modelo (executor.ts 76-85) y job-runner para la ejecución automática del paso 6 (su comentario, ≈807-811).
6. `agentic-loop.ts`: las reglas se repiten en el system aunque el ejecutor las imponga («La defensa real es el ejecutor, no este texto», 69-75); el tope diario de llamadas se comprueba en cada vuelta como un corte LIMPIO, que conserva el trabajo de las vueltas anteriores, en vez de lanzar (45-54); el resultado de cada herramienta vuelve como DATO (182); `finalText` sale redactado.
7. `tool-protocol.ts`: el parseo de reserva es tolerante a propósito (152-158): bloque json, bloque sin etiqueta, objeto suelto con las llaves contadas, porque una regex perezosa corta en la llave interior (189-193), y el pseudo-XML `<tool_call>` de step-3.5-flash, visto en una llamada real (160-161). Un JSON inválido no lanza: vuelve como `{__invalidJson}` (104-113).
8. `ensureGitRepository` (D-005): `.gitignore` solo si no existe; el commit «estado inicial» usa SIEMPRE la identidad de respaldo, sin hooks (`core.hooksPath` vacío), con `--no-verify` y sin firma. `commitWorktree` usa la identidad del usuario si `git var GIT_COMMITTER_IDENT` la resuelve, y la de respaldo solo si falta; anula los hooks porque viven en territorio que el modelo pudo tocar, y apaga la firma para que el commit no se quede esperando.
9. `createWorktree`: la ruta debe caer dentro de la carpeta de Luxy (`containsTraversal` + `isPathInside`); un repo sin HEAD da una rama huérfana y una copia sin `.git`. `resumeWorktree` exige que la carpeta sea la raíz de ese worktree, que su rama sea `luxy/...` y que siga registrada en `git worktree list`.
10. `removeWorktree` exige `force` (aprobación) si hay cambios, y solo borra la rama al descartar. `pushWorktree` es la única función que publica: rama y remoto validados por regex y sin '-' inicial, sin hooks, y no sabe de políticas (quien llama comprueba `allowPush` y la doble confirmación).
11. `approvals.ts`: las puertas se comprueban EN EL AGENTE, porque una interfaz puede estar comprometida; `consumed` marca la aprobación como usada aunque falle, así que repetir exige una nueva y un reenvío no repite un push; la auditoría append-only se escribe también al denegar, y su fallo no impide denegar; la ruta del worktree se confina contra la carpeta de worktrees; descartar no tiene puerta de política (D-005 solo pide confirmación); `git worktree remove` se ejecuta desde el repositorio principal.
12. `test-runner.ts`: la revalidación en el agente es deliberada aunque Studio ya valide (D-035); `hostChecksBlockedReason` bloquea sin `allowHostChecks`; el entorno está restringido (`BASE_ENV_ALLOWLIST`); sigue tras un fallo para dar el informe completo; el re-export de 7-9 es, según su comentario, por compatibilidad.
13. `artifacts.ts`, cabecera (1-15): la carpeta es fija y se calcula aquí; el nombre lo construye Luxy (el modelo no propone nombre ni extensión); la ruta se revalida aunque ya esté garantizada; hay tope de tamaño; y si falla, quien llama no tumba el trabajo (job-runner, ≈1137-1145): el artefacto es una mejora, no un requisito.
14. `live.test.ts` se salta por defecto, salvo que se pida con las variables de entorno de su cabecera, para que `npm test` no gaste dinero (D-006). En esta revisión no se ejecuta nunca.

## Ya conocido (no lo reportes como nuevo)
- Un documento de estado (fuera de esta copia) da por pendiente la ruta de artefactos (LUXY-P0-003), cuando `artifacts.ts` ya escribe los de conversación desde job-runner. Es un desfase documental que corrige Claude.
- La parte del catalogador de `live.test.ts` (≈382-502) consta como escrita y nunca ejecutada contra un modelo real (F10.6, 2026-09-03).
- Las versiones de CLI que da `apps/agent/CLAUDE.md` están desfasadas; lo recoge otra unidad.

## Trabajo en curso que la toca
Ninguno.

## Pistas (contesta cada una: confirmada, refutada o no_concluyente, con cita)
- **P1, código que quizá solo usan las pruebas.** ¿Quién usa o nombra, en `apps/`, `packages/` y `docs/`, `assertInsideWorktree` (git.ts:389), la comprobación anterior que describe la cabecera de confine.ts (6-18)? ¿Y `accumulateToolCallDelta`, `finalizeToolCalls` y `looksFinal` (tool-protocol.ts 38, 67 y 265)? Si alguno sobra, ¿qué pruebas caerían con él y qué ocupa hoy su lugar?
- **P2, el JSDoc de `didCommandPass`.** ¿Hace el cuerpo (test-runner.ts 25-28) lo que dice su JSDoc (20-24)?
- **P3, el JSDoc de git.ts 313-316.** ¿A qué función describe ese bloque? ¿Es la que tiene debajo (`gitLog`, 317-321)?
- **P4, topes de lectura.** ¿Pasa la lectura de `applyPatch` (executor.ts 396-401) por `countRead` y por el límite de `MAX_FILE_BYTES` que aplica `readFile` (270-286)? Si no, ¿hay un caso en que eso salte un tope?
- **P5, manifiestos.** ¿Vigila `snapshotManifests` (manifest-guard.ts 47-60) un manifiesto que no esté en la raíz del worktree, como el package.json de un workspace anidado? Si no, ¿hay un caso concreto en que un comando de comprobación lo ejecute? Demuéstralo antes de proponerlo. Y el comentario de 55-56 dice que un manifiesto ilegible «se detectará como aparición nueva»: si es ilegible antes y después, ¿qué pasa?
- **P6, JSON inválido.** `safeParseJson` (tool-protocol.ts 104-113) devuelve `{__invalidJson}` «para que el esquema de la herramienta lo rechace». ¿Lo rechaza cada esquema de `TOOL_SCHEMAS` (definitions.ts 18-62)? Si alguno lo acepta, ¿qué ejecuta `ToolExecutor` en su lugar?
- **P7, `agent.test.ts`.** Tiene 1.133 líneas en nueve secciones: test-runner (≈65-158), EventQueue (≈159-260), resolve-executable (≈261-334), git (≈335-565), config (≈566-752), buildProviderPrompt (≈753-836), entorno y cancelación de procesos (≈837-919), resolveJobModel (≈920-1097) y familyProviderConfig (≈1098-1133). ¿Conviene repartirlo junto a los módulos que prueba? Si es así, ¿cómo, sin perder las pruebas que lanzan git y node de verdad? Y ¿qué pruebas ejercitan `manifest-guard.ts`, tanto por `ToolExecutor` como por el paso 6 de job-runner?
- **P8, `live.test.ts`.** Se salta por defecto: ¿lo que prueba sigue cuadrando con las firmas y la conducta actuales, o se ha quedado atrás? ¿Puede fallar alguna vez la prueba «se saltan por defecto para que npm test no gaste dinero» (213-220)?
- **P9, comentarios.** El 18 % de las líneas de código son comentario (artifacts 32 %, confine 25 %). ¿Cuáles repiten el código y cuáles ya no dicen la verdad?

## Contexto que puedes consultar (no hace falta leerlo entero)
- `packages/shared/src/paths.ts` (`containsTraversal`, `isPathInside`) y `packages/shared/src/test-commands.ts` (la política pura de checks); son de U-SHARED-04.
- `packages/shared/src/schemas.ts` (`projectConfigSchema`, ≈984), `packages/shared/src/models/types.ts` (`AGENT_TOOL_NAMES` ≈160, `modelLimitsSchema` ≈196), `packages/shared/src/ids.ts` (`buildBranchName`, ≈51) y `packages/shared/src/constants.ts` (`MAX_ARTIFACT_BYTES`, ≈228).
- Quién usa esta unidad: `apps/agent/src/job-runner.ts` (manifiestos ≈812 y ≈1016, artefacto ≈1120; U-AGENT-04), `providers/http-provider.ts` (`runAgenticLoop`; U-AGENT-02), `providers/sse.ts` (`parseNativeToolCalls`; U-AGENT-04), `agent.ts` y `runtime/host.ts` (aprobaciones y worktrees; U-AGENT-06), `setup/wizard.ts` (`isGitRepository`; U-AGENT-06) y `batch/job.ts` (`confinePath`; U-AGENT-07).
- Para las secciones de `agent.test.ts` que no son de esta unidad: `event-queue.ts`, `config.ts` y `agent.ts` (U-AGENT-06), `resolve-executable.ts` y `process.ts` (U-AGENT-01), y `job-runner.ts` (U-AGENT-04).
- `docs/AGENT_TOOLS.md` y, de `docs/SECURITY.md`, las secciones «Rutas y sistema de archivos», «Comprobaciones del proyecto», «Lista blanca de comandos» y el anexo del ejecutor de herramientas.

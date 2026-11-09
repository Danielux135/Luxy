# U-AGENT-02 · El proveedor HTTP (`chat completions`): consulta, bucle de herramientas, reintentos de una llamada cobrada, tope de silencio y presupuesto diario

Orden: 21 de 43 (tramo 4). Modo: arreglos. Esfuerzo: max.
Los números de línea son de `main` en `80d450e` (06/11). `http-provider.ts` y `providers.test.ts` cambiaron por última vez en `a9d79e0` (22/10, `CONV-MEMORIA-001`); `http-dispatcher.ts`, `budget-store.ts` y sus dos pruebas, en `7829616` (15/09, `F26-LLAMADAS-VACIAS-001`). No es código de F1 (`SEG-SYNC-001`). Ningún paso en construcción lo toca hoy: F36 y F42 están construidos y `blocked` a la espera de las pruebas de Daniel, y `PROVEEDORES-007.4` está sin diseñar (ver «Trabajo en curso»).

Va en partes (la cola la marca con `partes: 2`; son 282.598 caracteres en `80d450e`). Qué archivos y qué tramos van en esta ejecución lo dice la orden de lanzamiento. Lo que no es de tu tramo se puede consultar en parte, como contexto, y no va en `cobertura`. Los dos mapas sirven para todos los tramos.

## Archivos a leer enteros, de la primera a la última línea (7.071 líneas: código 2.703, pruebas 4.368)

| Archivo | Líneas | Comentarios |
|---|---:|---:|
| apps/agent/src/providers/http-provider.ts | 2.452 | 30 % |
| apps/agent/src/providers/http-dispatcher.ts | 156 | 49 % |
| apps/agent/src/budget-store.ts | 95 | 34 % |
| apps/agent/src/providers/providers.test.ts | 4.171 | 10 % |
| apps/agent/src/providers/http-dispatcher.test.ts | 117 | 19 % |
| apps/agent/src/budget-store.test.ts | 80 | 11 % |

## Qué hace
`HttpApiProvider` habla el contrato `chat completions` con cualquier proveedor HTTP de Conexiones (D-038): una entrada de `providers.http` o la familia de una conexión. Tiene dos caminos. La consulta (`run`) manda una petición con el `system` que toca según `interactionMode`, con o sin imágenes. El bucle de herramientas (`runAgentic`) se usa cuando el trabajo trae contexto agentic: el proveedor pone el transporte y `agentic-loop.ts` decide. Lee la respuesta en flujo SSE (con `sse.ts`) o entera, conserva lo escrito si se corta y decide qué fallos se repiten según si la llamada ya está cobrada, porque hay pasarelas que cobran por llamada (D-058). Apunta cada llamada cobrada en el presupuesto del día y deja una línea de registro por llamada, con cifras y sin contenido. Compone el cuerpo con el muestreo, el razonamiento y el tope de salida de ese modelo (D-098, D-107, D-111) y declara qué herramientas tiene cada modelo (D-113).

`http-dispatcher.ts` pone el tope de silencio (hasta las cabeceras y entre trozos del cuerpo) configurando el despachador de la pila HTTP que Node trae dentro, sin importar `undici`, y reconoce un silencio dentro de las envolturas del error. `budget-store.ts` guarda el presupuesto del día en `budget.json`, para que sobreviva a cerrar Studio.

Quién la usa: `agent.ts` registra un `HttpApiProvider` por cada entrada habilitada y con clave de `providers.http` (`initializeProviders`, 335-349) y uno por familia de cada conexión (`buildFamilyProviders`, 414-445), todos con el mismo `FileBudgetStore` (335-337) y con `pricing` sin rellenar (345 y 441); la línea de cada llamada la escribe `logCallRecord` (401-405). `job-runner.ts` llama a `run()` en trabajos, Conversaciones y Privado (1103-1160; `local-turn.ts` pasa por `runJob`), y pregunta a `toolProtocolFor` y `toolStepsFor` (309-316) y a `modelSettingsOwner` (915-918 y 1240). `batch/model.ts` llama con su propio `requestTimeoutMs` (135-145). `setup/wizard.ts` (20) importa `EXAMPLE_HTTP_PROVIDERS`.

## Mapa por zonas (líneas medidas en `80d450e`)

**`http-provider.ts`**

| Líneas | Zona y anclas |
|---|---|
| 1-71 | cabecera (1-5) e imports |
| 72-254 | estado de una petición y de un turno: `RequestDiagnostics` 78, `newDiagnostics` 117, `resetDiagnostics` 146, `CallTracker` 158, `RetryState` 185, `emptyTransportReport` 215, `PayloadSize` 231, `ReasoningChoice` 242 |
| 256-427 | medir y entender un fallo: `measurePayload` 264, `errorCodeOf` 299, `MAX_RETRY_AFTER_MS` 323, `httpError` 332, `collectRateLimitHeaders` 358, `parseRetryAfter` 372, `esTimeout` 389, `BudgetExceededError` 395, `budgetErrorOf` 412, `resolveHttpRequestTimeout` 423 |
| 429-444 | `BudgetStore` 430 y `MemoryBudgetStore` 436 |
| 446-551 | el mensaje: `ChatContentPart` 453, `buildUserContent` 473, `TECHNICAL_SYSTEM_PROMPT` 495, `CONVERSATION_SYSTEM_PROMPT` 503, `studioChatSystemPrompt` 537 |
| 553-603 | `HttpApiProvider`: campos (`acceptsImages` 563, `toolsFromLuxy` 565, `modelSettingsOwner` 570), constructor 572, `detect` 594 |
| 605-946 | la consulta: `run` 605, `shouldRetryCall` 818, `silenceMessage` 884, `requestTimeoutMessage` 908, `diagnosed` 926, `recovered` 937 |
| 947-1132 | el bucle: `runAgentic` 954, `callMetrics` 1124 |
| 1134-1374 | contabilidad y registro por llamada: `trackCall` 1147, `closeCall` 1195, `callBudgetReason` 1325, `recordBilledCall` 1335, `endpointHost` 1358, `emitCallRecord` 1367 |
| 1376-1518 | una vuelta del bucle: `callTurn` 1384, `dispatchTurn` 1408 |
| 1520-1755 | lo que decide cada petición: `label` 1527, `requestTimeout` 1533, `silenceTimeout` 1544, `billedCallWarning` 1559, `maxTokensFor` 1601, `modelFor` 1616, `toolProtocolFor` 1634, `toolStepsFor` 1644, `samplingFor` 1664, `reasoningChoice` 1696, `reasoningFieldsFor` 1713, `reasoningLogFor` 1727, `observeWholeMessage` 1742 |
| 1757-2213 | la petición de una consulta y la lectura del flujo: `callApi` 1757, `readStreamingTurn` 1890, `outputCapReached` 1933, `readStream` 1945, `buildTermination` 1977, `consumeStream` 2008, `unexpectedToolCalls` 2192, `failure` 2202 |
| 2215-2411 | clasificar y explicar un fallo: `rateLimitOf` 2223, `statusOf` 2231, `BilledFailureEvidence` 2240, `classifyBilledFailure` 2264, `messagesOf` 2290, `esLimiteDePlan` 2298, `providerSaid` 2318, `describeHttpError` 2354 |
| 2413-2452 | `EXAMPLE_HTTP_PROVIDERS` |

**`providers.test.ts`** (no tiene módulo hermano: prueba piezas de esta unidad y de otras)

| Líneas | Qué prueba |
|---|---|
| 1-136 | imports y ayudas de muestra de los CLI |
| 137-540 | detección (`helpHasFlag`, `extractVersion`), Claude Code y Codex: tema de U-AGENT-01 (`agent-02-cli`) |
| 542-697 | `describeHttpError`, `providerSaid`, `Retry-After` y `classifyBilledFailure` (634-673) |
| 698-1021 | `HttpApiProvider`: los tres `system`, la primera palabra, `detect`, sin clave, presupuesto en dinero, cierre por `usage` |
| 1023-1148 | imágenes |
| 1150-1213 | qué modelo dice que usó (D-073) |
| 1215-2262 | diagnóstico del final: reintentos, cortes, el bucle cortado por el tope (1422-1630), silencios, cancelación |
| 2264-2353 | `resolveHttpRequestTimeout`, márgenes por defecto (esquema de shared) e `isSilenceTimeout` |
| 2355-2402 | forma de `image_url` (esquema de shared) y la configuración de ejemplo |
| 2404-2448 | Claude: el prompt no va en argv (U-AGENT-01) |
| 2450-2467 | mensajes de un 524/504 |
| 2469-2564 | imágenes para Claude Code (U-AGENT-01) |
| 2566-2607 | cabeceras de límite en un 429 |
| 2609-3071 | registro por llamada y presupuesto: `measurePayload`, `errorCodeOf`, una línea por llamada |
| 3073-3305 | muestreo (D-098) |
| 3307-3711 | control del razonamiento (D-107) |
| 3713-4121 | razonamiento y tope por modelo en un host con catálogo propio (D-111) |
| 4123-4171 | rangos del muestreo (esquema de shared) |

## Decisiones que mandan aquí (de DECISIONS.md lee solo la sección de cada una)
- **D-003 y D-112**: Claude Code y Codex van con la sesión local; la API de OpenAI sigue prohibida. D-112 (21/10) permite la de Anthropic solo con los créditos que incluye el plan Max, como conexión HTTP de Conexiones contra su capa compatible con `chat completions` (punto 4), es decir, por este proveedor. Pide un guardián de bucles siempre activo que corte las llamadas por los créditos (punto 3), dos cuotas que Daniel elige tarea por tarea (punto 5) y que quedarse sin saldo sea un fallo con motivo propio y vuelva a la suscripción avisando (punto 6); `dailyCallLimit` y `dailyBudget` siguen opcionales y no lo sustituyen. Anota que esa capa ignora `reasoning_effort`, `response_format` y las penalizaciones, y que una `temperature` menor que 1 da 400 en Claude 4.7 y posteriores (documentación de Anthropic, 2026-10-21). Solo está la regla: nada de los puntos 3, 5 y 6 está construido.
- **D-004**: Luxy ejecuta el proveedor y el modelo pedidos o explica por qué no puede, y la interfaz enseña lo que se ejecutó de verdad. Aquí, `label` (1520-1530) nombra el modelo usado, no el predeterminado.
- **D-006**: la suite usa mocks; las pruebas reales de proveedor son manuales y van aparte (`live.test.ts`, de U-AGENT-03). Aquí cada `fetch` es un `vi.spyOn`, y `http-dispatcher.test.ts` levanta un servidor en 127.0.0.1 que no habla con nadie (1-9).
- **D-011 y D-018**: el final normal sale de señales (`[DONE]`, `finish_reason`, `usage` final, memoria completa, cierre HTTP), y el watchdog es el timeout general del trabajo. D-018 separa la señal fuerte (`finish_reason`, o el bloque de memoria cerrado en una conversación), con un margen corto de 1 s, de la débil (un `usage` sin `choices`), que exige 15 s de silencio; cualquier evento nuevo reinicia la espera. Lo que autoriza a cerrar es el silencio tras la señal, nunca el reloj mientras llegan datos.
- **D-012 y D-017**: Luxy distingue completado, truncado, interrumpido, timeout, cancelado y fallo. Una salida parcial no se marca completada ni se pierde. El detalle viaja en `responseOutcome`, y `status: completed` no quiere decir «respuesta entera».
- **D-016**: un corte que ya había producido texto no se repite, porque reintentar tira lo generado y vuelve a pagar el prompt. Su segundo párrafo, «un corte sin contenido sí se reintenta», no es lo que hace hoy el código (ver «Ya conocido»).
- **D-022**: el catálogo de una conexión solo consulta `/v1/models` y no sondea rutas de precios. D-111 la acota en NanoGPT (`?detailed=true`) y dice que los precios que trae esa lista no se leen; leerlos es lo que haría que el «Presupuesto diario» dejase de ser ciego en un proveedor HTTP, y queda sin hacer.
- **D-038**: un endpoint que habla `chat completions` es configuración (Conexiones, `providers.http`), no código; un protocolo distinto exige su propio `ProviderExecution`.
- **D-043**: en un turno privado solo se reenvían eventos `phase` y `warning`; el texto vuelve aparte, en la respuesta del turno. El texto de Privado no viaja por los eventos `text` de este proveedor.
- **D-055, D-063 y D-114**: `interactionMode` elige el `system`. `conversation` lleva el conversacional, donde las directivas de personaje son órdenes y la memoria, el historial y el mensaje son datos (D-055); dice que Luxy es el nombre del programa y que, sin personaje, no se inventa un nombre (D-063). `studio-chat` es Conversaciones y lleva el suyo, que nombra el modelo y no la conexión y dice que no ve los archivos del proyecto (D-114). Privado y sus turnos técnicos siguen con el de D-055, byte a byte.
- **D-058**, apartado del cobro por llamada: el número de llamadas es todo el coste y una llamada fallida cuesta igual; eso refuerza no reintentar un corte que ya produjo texto. (El informe del 14/09 sobre las llamadas vacías, `docs/DEEPSEEK-LLAMADAS-VACIAS.md`, es posterior y no es de esta D.)
- **D-073**: `usage.model` es el modelo de la petición, el mismo que viaja en el cuerpo; la prueba afirma las dos mitades sobre la misma llamada.
- **D-093**: la interfaz no promete lo que no está verificado. Aquí, el «probablemente» del aviso de límite de salida (2163-2171).
- **D-098**: los cuatro parámetros de muestreo son opcionales y sin valor por defecto. Una conexión que no los configura manda el mismo cuerpo de siempre, campo por campo, y una prueba lo fija.
- **D-107**: el razonamiento se elige por modelo (`reasoningMode`). Vacío no manda nada; una tabla de nombres enteros lo traduce, y a un modelo sin regla no se le manda nada. Luxy lee el razonamiento venga por donde venga (campos, etiquetas `<think>` y `reasoning_tokens`), lo cuenta sin guardarlo, y la línea de cada llamada lleva sus cifras y el veredicto, con nombres elegidos para que `redact()` no los tape. Sin probar contra la pasarela.
- **D-111**: en un host con dialecto de catálogo (hoy, NanoGPT) la tabla no se consulta. El campo viaja solo si ese modelo tiene su ajuste propio en `modelSampling`, el `reasoningMode` de nivel de proveedor no viaja nunca, y en una llamada cuyo cuerpo lleva `tools` solo viaja `off` (la compuerta es por llamada). El tope de salida efectivo es el de la petición, el del modelo (`modelOutputCaps`) y el del proveedor, por ese orden. La línea apunta `reasoningSent`, `outputCap` y `reasoningVerdict` con el mismo contexto que tuvo el cuerpo. Sin ninguna llamada real.
- **D-113**: un modelo de `providers.http` recibe herramientas solo si su entrada lo marca en `modelTools` (`native` o `json`). Lo declara el transporte (`toolProtocolFor`, con el modelo elegido como en `modelFor`), y sin marca una entrada no tiene herramientas aunque el nombre esté en el catálogo de fábrica: esa ficha solo vale para la familia de una conexión (`catalogTools`, punto 5). El tope de herramientas es por modelo (`modelToolSteps`, punto 8). Una vuelta cortada por longitud se para ahí y lo pedido a medias no se ejecuta, y un límite de Luxy viaja aparte en vez de pegarse al texto (punto 9). La entrada de Conexiones la declara el proveedor (`modelSettingsOwner`, punto 10).

## Reglas del repositorio que lo fijan
- `CLAUDE.md`, «Finales de una respuesta»: un corte que ya había producido texto no se reintenta, y una respuesta cuyo final no es `completed` no escribe memoria.
- `CLAUDE.md`, «Reglas obligatorias» (proveedores): los HTTP hablan `chat completions`; el catálogo solo consulta `/v1/models` (D-022); el razonamiento es por modelo (D-107) y, en un host con dialecto de catálogo, solo con ajuste propio, solo `off` con `tools` y con tope de salida por modelo (D-111); las herramientas, solo con `modelTools` (D-113). `npm run desktop:dev` no reconstruye el agente empaquetado.
- `CLAUDE.md`, «Pruebas sin consumir tokens»: de las APIs HTTP se prueban el lector del flujo, los presupuestos y los errores, sin red. (Si existe la función que nombra ese documento lo pregunta la pista P14 de U-AGENT-04.)
- `apps/agent/CLAUDE.md`, «Resiliencia» (todo lo que sale a red va con backoff exponencial y jitter) y «Proveedores» (`run()` no lanza por un fallo del proveedor y devuelve `ok: false` con `errorMessage`; el progreso va por `onEvent`; se respetan `timeoutMs` y el `AbortSignal`).

## Trampas (parecen fallos y son deliberadas)

**El mensaje y el `system`**

1. Sin imágenes, `content` es la cadena de siempre, no una lista de una parte (461-467 y 478). Con imágenes, el texto va primero y las imágenes después, y el data URL se compone aquí porque el base64 viaja puro (468-472 y 479-487). `imageUrlFormat` existe porque Mistral documenta `image_url` como cadena y el resto como objeto (446-454). Lo fijan providers.test.ts 1059-1147 y 2355-2381.
2. Tres `system` según `interactionMode` (633-647): el de conversación (503-516; D-055 y D-063), el de Conversaciones (518-551; D-114), que nombra `modelFor(request)` y no `displayName` porque en una familia ese es el modelo predeterminado (529-531), y el técnico para todo lo demás (495-501). Lo fijan providers.test.ts 701-825.
3. `acceptsImages = true` es del transporte, no del modelo: si el modelo sabe mirar lo dice el catálogo (556-563).

**Contabilidad, reintentos y avisos**

4. `usage.model` es `modelFor(request)` (699-711; D-073). Lo fija providers.test.ts 1150-1213.
5. El presupuesto se apunta en cada llamada cobrada, dentro de `closeCall` (1230-1242), y no al final del turno: sumarlo también en `run()` o en `runAgentic` lo contaría dos veces (722-724 y 1028-1029). El tope de llamadas se mira en `trackCall`, antes de contar el intento (1155-1163); el de `run()` es solo de cortesía (618-625). Un 4xx no se cobra (1230-1232; `isBilledCallEnding`). Lo fijan providers.test.ts 2771-2791, 2823-2888 y 3025-3050.
6. Un 0 en `dailyBudget` o en `dailyCallLimit` quiere decir «sin límite», y es el defecto (JSDoc de `dailyCallLimit` en `packages/shared/src/schemas.ts` 1138-1151; `docs/REGLAS-CODIGO.md`, excepciones de R-13).
7. `shouldRetryCall` (807-870) es el mismo filtro para la consulta y el bucle. No repite si el error se declara `retryable: false`, si es un tope de tiempo o una cancelación, si ya había texto (830-837; D-016) ni con un 524 o un 504, que son el proxy (841-843). Sí repite un 5xx y un 429. Sin código de estado decide `classifyBilledFailure` (2249-2287), y un silencio hasta el tope no se repite nunca (2269-2273). Sin cabeceras, el reloj separa el socket rechazado (gratis) de la llamada que la pasarela retuvo (cobrada; `CALL_ATTENDED_AFTER_MS`). Con cabeceras, solo un corte a mitad del envío se repite, una vez por tanda (2281-2286). Lo fijan providers.test.ts 634-673, 1703-1746 y 1849-2060.
8. El aviso de una llamada cobrada sale una vez por tanda (177-184 y 864-868) y `run()` lo repite en `errorMessage`, porque Privado solo pinta el mensaje de fallo (192-200 y 788-799). Lleva cifras y motivos, ni una palabra del prompt (1557). Lo fija providers.test.ts 1885-1923.
9. Si el proveedor manda `Retry-After`, se le obedece (`Math.max(pedido, calculado)`, 679-683 y 991-994), hasta `MAX_RETRY_AFTER_MS` (322-323 y 371-386). Lo fijan providers.test.ts 675-695 y 1236-1274.
10. El tope de Luxy lo pone Luxy y no el proveedor: `budgetErrorOf` lo desenvuelve y se dice tal cual, sin la prosa de los reintentos (405-416 y 777-786; providers.test.ts 3046-3049).

**Silencio, tope de petición, cancelación y lo que se conserva**

11. Hay dos topes distintos. El de silencio cuenta tiempo sin recibir nada, se reinicia con cada byte y lo aplica la pila HTTP (`silenceTransport`, 1437 y 1793; http-dispatcher.ts 1-13 y 33-38). El de petición es un `AbortController` con `resolveHttpRequestTimeout`, el tope del trabajo salvo que la llamada traiga el suyo, como los lotes (418-427). Lo fijan http-dispatcher.test.ts 93-108 y providers.test.ts 2264-2274.
12. Un silencio da dos mensajes distintos, «no llegó a empezar» y «habló y se calló», y el segundo usa el silencio medido (`tailSilenceMs`), no el configurado (872-905). El tope de petición, igual (907-923). Lo fijan providers.test.ts 2061-2134.
13. `abortedBy` lo pone el primero que aborta (`??=`): `user`, `request_timeout` o `local_finalization` (1416-1427, 1468-1471, 1776-1786 y 1869-1872). Lo fijan providers.test.ts 1784-1809 y 2171-2224.
14. Lo que el modelo alcanzó a escribir viaja en `finalText` aunque `ok` sea false (`recovered`, 930-945), y decide el ejecutor (D-012, D-016). `parcial` se rellena en el `finally` de `consumeStream` (2074-2077) y se vacía en cada intento (1772). Lo fijan providers.test.ts 1849-1877 y 2171-2199.
15. El diagnóstico no lleva ni un carácter de la respuesta: solo señales, contadores y tiempos (72-115, 230-236 y 1971-1976). Un tiempo sin dato es `null`, no 0 (207-214). Se rehace en cada intento conservando el objeto (139-149). Lo fijan providers.test.ts 2786-2787, 2793-2821 y 2896-2942.
16. `closeCall` nunca cuesta la respuesta: todo va dentro de un `try` (1188-1194 y 1313-1315), y `emitCallRecord` tiene el suyo (1366-1374). La línea se cierra en las dos salidas de `trackCall` y no en un `finally`, para llevar el motivo del fallo (1134-1146). Lo fija providers.test.ts 3052-3070.
17. El campo se llama `outputCap` y no `maxOutputTokens` para que el registro no tape su valor (1281-1285; D-107 elige los nombres contra `redact()`). Lo fija providers.test.ts 2890-2942, que compara la línea escrita campo a campo.

**El cuerpo por modelo (D-098, D-107, D-111, D-113)**

18. `withTools` se calcula una vez por llamada y lo reciben el cuerpo y su línea de registro (1142-1146, 1396-1404, 667-670 y 1807-1810): con el protocolo de reserva, `tools` no viaja. Lo fija providers.test.ts 3893-3946.
19. `reasoningChoice` es el único sitio que decide el razonamiento (1676-1704), y `ownEntry` se pregunta con la misma comprobación que `samplingFor` (1692-1694). Lo fijan providers.test.ts 3311-3711 y 3855-3891.
20. `maxTokensFor` es la única cuenta del tope: de ella salen el `max_tokens` de los dos cuerpos, el `outputCap`, el diagnóstico y la detección del tope agotado (1583-1607). Lo fijan providers.test.ts 4000-4100.
21. Sin muestreo configurado, el cuerpo no gana ni una clave, y un cero sí se manda (1651-1674). La entrada de un modelo sustituye entera al nivel superior (1684-1686). Lo fijan providers.test.ts 3107-3147, 3187 y 3247.
22. `modelFor` manda el modelo exacto, sin normalizar (1609-1620). Sin marca, `toolProtocolFor` contesta `null` en una entrada de `providers.http` y `undefined` en una familia, para que decida el catálogo de fábrica (1622-1641; D-113, punto 5). `modelSettingsOwner` solo existe en una entrada de `providers.http` (566-570 y 589). Lo fija providers.test.ts 1611-1616.

**El bucle y el flujo**

23. Una vuelta cortada por el tope sale `ok: true`, con `finalText` vacío y `outputCapped`, porque decide el ejecutor, que ve el diff (1045-1065). Un límite viaja en `stoppedByLimit` y solo se pega al texto si no trae su tipo (1067-1097). Lo fijan providers.test.ts 1422-1630.
24. Unos `tool_calls` en una consulta son un fallo que no se repite, y no se ejecuta nada (1857, 1958-1962 y 2191-2200). Lo fijan providers.test.ts 1332-1417.
25. `isTerminal` mira el cierre de la memoria, `CONVERSATION_MEMORY_CLOSE`, solo con `readOnly` (2030-2038): es la señal fuerte de D-018, porque el prompt prohíbe escribir nada después, y no el lector de la memoria. La débil es `finalUsageReceived` con `softTerminalGraceMs` (2040-2045). Lo fijan providers.test.ts 974-1020 y 2276-2289.
26. La primera palabra visible se publica en cuanto llega y luego cada 400 caracteres; un `\n\n` tras el razonamiento o un `<` suelto no cuentan como primera palabra (2053-2072), y el último trozo se publica siempre (2117-2121). Lo fija providers.test.ts 827-918.
27. Un error dentro del flujo con HTTP 200 sale como `status = 502`, para que se repita como un 5xx (2123-2129; `sse.ts` 265-273).
28. Una consulta que acaba sin nada visible y gastó el tope da un aviso que no se repite. Solo sugiere «Sin razonar», con «probablemente», cuando no llegó razonamiento visible y sí tokens (2142-2180; D-093, D-107), y nunca enseña el razonamiento. En el bucle, ese corte vuelve al bucle (2131-2141). Lo fijan providers.test.ts 1276-1330, 1495-1525 y 3650-3662.

**Mensajes de fallo**

29. `describeHttpError` (2353-2411): un límite de plan no es un fallo de Luxy (2357-2367). Un 429 pone delante lo que dijo el proveedor y las cabeceras de límite, porque un límite de cero no se arregla esperando (2377-2396 y 346-369). `providerSaid` desenvuelve el `RetryError` y solo se fía de lo que vino como `"<status>: <cuerpo>"` (2307-2351). Un 524 o un 504 no es un «error interno» (2397-2405). `errorCodeOf` da el código, nunca el mensaje (290-320). Lo fijan providers.test.ts 546-631, 2453-2467, 2566-2607 y 2640-2664.
30. `EXAMPLE_HTTP_PROVIDERS` lleva valores `PENDIENTE` y llega deshabilitado a propósito (2413-2452). Lo fija providers.test.ts 2383-2395.

**`http-dispatcher.ts`**

31. No importa `undici`, que llega a `node_modules` de rebote: entra por el símbolo global del despachador (16-28) y construye una instancia de la misma clase, para heredar un proxy (52-59). `new Headers()` fuerza que exista el despachador perezoso (64-73). Si la pila no se deja configurar, devuelve `{}` y la petición sale con el tope de fábrica, a propósito (81-89 y 106-110). Un despachador por valor del tope (46-47; http-dispatcher.test.ts 110-116).
32. `isSilenceTimeout` mira dentro de `cause` y de `lastError`, sin ciclos y hasta ocho capas (118-156). Lo fija providers.test.ts 2320-2353.
33. `http-dispatcher.test.ts` mide con un servidor local de verdad, porque el tope lo aplica la pila de Node y solo una prueba que mide lo nota (1-9 y 27-61).

**`budget-store.ts`**

34. El estado vive en memoria y el archivo es el respaldo: no se lee de disco en cada llamada (19-25). Ningún fallo de disco cuesta un turno; `onError` solo avisa (26-28 y 34-46). Se escribe a un temporal y se renombra (55-60). Una entrada rota no borra las demás (77-88), y solo se guardan cifras (10-11). Lo fija budget-store.test.ts 28-79. Un solo almacén para todos los proveedores HTTP (`agent.ts` 335-356), y la interfaz `BudgetStore` vive en http-provider.ts (429-433).

## Ya conocido (no lo reportes como nuevo)
Lo que no cita una D está en los documentos de estado y en la revisión de otras unidades, fuera de esta copia.
- **El «Presupuesto diario» en dinero no frena nada en un proveedor HTTP:** Luxy no lee precios, así que `pricing` no se rellena (`agent.ts` 345 y 441), el coste estimado sale 0 y `checkBudget` nunca corta. Lo dicen D-111 (apartado de D-022) y D-113, punto 7 (el aviso en pantalla), el riesgo de `LA-063` y el paso 1 de `LA-064`; la ficha `shared-02-seguridad-operacion` lo lista en su «Ya conocido», y su pista P3, confirmada, añade que el JSDoc de `estimateCost` (de shared) atribuye a `dailyBudget` el control por número de llamadas, que en realidad hace `dailyCallLimit`. Abierto, sin arreglo decidido.
- **D-111, apartado de D-082:** `dailyCallLimit` existe en `providers.http[]` y no tiene campo en pantalla. Abierto.
- **D-016 frente al código:** D-016 dice que un corte sin contenido sí se reintenta. Desde `F26-LLAMADAS-VACIAS-001` (aprobado por Daniel el 14/09, hecho el 15/09), una llamada con cabeceras que cierra vacía no se repite, y solo un corte a mitad del envío se repite una vez (trampa 7). La prueba lo dice en 1879-1884 («POR QUE CAMBIO DE SENTIDO»). No hay una D nueva. DECISIONS.md es un registro: no lo reportes como comentario falso del código.
- **F26, «Dos cabos sueltos»:** de las 13 llamadas de más del histórico, 10 no encajan con el tope de cinco minutos, y hay una segunda causa sin explicar. La línea por llamada es lo que tenía que destaparla. Abierto.
- **`DEFECTO-GLM-1113` (23/09):** un fallo de saldo de GLM (código de negocio 1113) cae en la rama genérica de `describeHttpError` (2409-2410) con el cuerpo en chino; `grep 1113` da cero. El arreglo anotado es reconocer el código en el cuerpo y colgarlo de esa rama. Observado, no reproducido, sin arreglar.
- **`F36-RAZONAMIENTO-001`, «Encontrado en uso real (14/10), sin arreglar»:** con NanoGPT, `reasoningVerdict` sale siempre `no_data`, porque `sse.ts` solo da por recibido el consumo final en un fragmento con `choices` vacío. Afecta a `isSoftTerminal` (2044) y a la línea de la llamada (1305). Vive en `sse.ts` (U-AGENT-04).
- **D-111, «Lo que queda abierto»:** nada medido con NanoGPT (`LA-064`); un nivel guardado que deja de estar declarado sigue viajando; y los describidores de imagen mandan su propio tope de 2000, que gana en `maxTokensFor` (1602-1603). Abierto.
- **D-107 y `LA-055`, `LA-058`:** el control del razonamiento no se ha probado contra la pasarela ni visto en pantalla. Pendiente de Daniel.
- **D-113, «Lo que queda abierto», y `F42` B15 y B16 (`pending`):** un trabajo fallido no manda al gateway sus tokens ni sus llamadas (un fallo lleva `callMetrics`, pero no `usage`), y Studio no va contando llamadas ni herramientas mientras el trabajo corre. También queda abierto que cambiar la URL base arrastra los modelos marcados `native` y que, si el servidor nuevo no los acepta, el error sale en la primera llamada.
- **`LA-047` (Bynara):** con su plan gratuito, un 402 en un modelo de pago es lo esperado, no una avería de `HttpApiProvider`.
- **`shared-02.J2` J-17 (Daniel, 23/10: fallo menor):** ninguna prueba vigila que cancelar corte enseguida la espera entre reintentos de `retryWithBackoff`, que se usa aquí (665-697 y 982-1009). Las pruebas van en shared y están sin hacer en `80d450e`.
- **`gateway-04.J1` J-05 (Daniel, 28/10):** dos agentes del mismo equipo a la vez es un fallo menor que se apunta y se avisa en las guías, sin cerrojo por código. Lo que eso hace con `budget.json`, en el que cada proceso guarda su copia en memoria (30-64), entra en ese caso.
- **R-17 (Daniel, 28/10):** `http-provider.ts` va en la lista de excepciones de tamaño como «una cosa»; esa lista y su prueba aún no están en esta copia. No propongas partirlo por tamaño; si mezcla cosas que esta unidad ve separadas, dilo con el plan de `diseno`.
- **Revisión de `agent-02-cli` (U-AGENT-01), verificada, sobre los bloques de los CLI de `providers.test.ts`:** H19 (mejora, R-25): las pruebas puras de `detect`, Claude y Codex (desde 140, 211 y 409) viven aquí y no junto a su pieza; el arreglo propuesto las lleva a `detect.test.ts`, `claude.test.ts` y `codex.test.ts`. H16 (mejora, R-06): las de 259-273 no recorren entera la lista de herramientas prohibidas de Claude (faltan, entre otras, `NotebookEdit` y `WebSearch`). Su pista P15 (confirmada): la de que el prompt de Claude no va en argv está dos veces (desde 293 y en 2410). Sin decidir. Si propones mover pruebas de `providers.test.ts`, di adónde va cada bloque y no repitas estos.
- **`agent-06-lotes-medios.H19` (verificado, menor; sin hacer):** el JSDoc de `requestTimeoutMs` (`packages/shared/src/types.ts` 520-529) da por supuesto un tope general de 300 s por llamada que ya no existe: `resolveHttpRequestTimeout` (423-427) da el tope del trabajo salvo que la llamada traiga el suyo, y providers.test.ts lo fija. El arreglo toca ese JSDoc y `batch/model.ts`; lo que pregunta P11 (los reintentos) es otra cosa.
- **Revisión de `agent-07-horde-xavira`, pista P11 (confirmada):** `xavira.ts` lee `Retry-After` con su propio `retryAfterMs`, que solo entiende segundos y no gobierna ninguna espera, mientras `parseRetryAfter` (372) entiende también una fecha HTTP. Es una copia que dice otra cosa (R-15), sin arreglo decidido; la de aquí es la buena.

## Trabajo en curso que la toca (rellena `aplazar_por`)
Todo esto está en los documentos de estado y en el plan de esta revisión, fuera de esta copia. Lo que toque una de estas zonas se propone igual, con su ID en `aplazar_por`.
- **`PROVEEDORES-007`** (`pending`; D-112): la conexión de los créditos de Anthropic irá por este proveedor. Faltan `LA-072` y una llamada real con permiso de Daniel (`007.2` y `007.3`), y está sin diseñar `007.4`: las dos cuotas, el selector por tarea, el guardián de bucles y la vuelta avisada sin saldo. Lo que cambie cómo se frenan o se cuentan las llamadas (`callBudgetReason`, `trackCall`, el presupuesto) o el mensaje de un fallo de saldo lleva `aplazar_por: PROVEEDORES-007`.
- **`F42-HERRAMIENTAS-HTTP-001`** (`blocked`; falta `LA-074`; B15 y B16 `pending`): `runAgentic`, `callMetrics`, `outputCapped`, `stoppedByLimit`, `toolProtocolFor`, `toolStepsFor` y `modelSettingsOwner`.
- **`F36-RAZONAMIENTO-001`** (`blocked`; falta `LA-064`): `reasoningChoice`, `reasoningFieldsFor`, `reasoningLogFor`, `maxTokensFor` y `modelOutputCaps`.
- **`F39-ESFUERZO-SELECTORES-001`** (anotado, sin empezar): elegir el razonamiento junto a cada selector de modelo. Al diseñarlo hay que decidir cómo convive D-082 (el esfuerzo de los CLI no se persiste) con D-107 y D-111 (el de un modelo HTTP sí). Lo que cambie cómo llega `reasoningMode` a `samplingFor` lleva su ID.
- **`F37-FICHAS-001`** (anotado, sin empezar): la ficha de NanoGPT (`CATALOG_DIALECTS`, en shared) pasaría a Conexiones. `reasoningChoice` decide el dialecto por el host (1685-1688).
- **`CONV-MEMORIA-001`** (`blocked`; falta `LA-076`): el `system` de Conversaciones (`studioChatSystemPrompt`). Lo que lo cambie lleva su ID, y el de Privado no se toca (D-114).
- **`REV-CODEX-001`:** la revisión de `agent-02-cli` (U-AGENT-01) ya está verificada, y lo suyo que toca `providers.test.ts` está en «Ya conocido». Su P8 sobre los textos de cancelación es su H18, que va en `claude.ts` y `codex.ts`: el de http-provider.ts 772 («la ejecucion se cancelo») es el texto neutro que propone su arreglo.
- F1 (sin probar en vivo) y F2 de `SEG-SYNC-001`, F35, F41, la partición de `handlers.ts` y `Vault.tsx` y el reparto decidido de `agent.test.ts` no tocan estos archivos.

## Pistas (contesta cada una: confirmada, refutada o no_concluyente, con cita)
- **P1, el texto en directo pasados los 4.000 caracteres.** `consumeStream` publica `acumulado.slice(0, 4000)` cada 400 caracteres nuevos (2060-2072) y al final (2119-2121). En una respuesta de 20.000 caracteres, ¿cuántos eventos `text` salen y qué lleva cada uno a partir del carácter 4.000? ¿Qué hace con ellos `job-runner.ts` (1132-1158) y adónde llegan? Sin flujo sale uno solo, de 500 (1858): ¿por qué dos cifras?
- **P2, el bucle cuando se agota un plazo.** En `runAgentic` (1098-1114), ¿qué devuelve una vuelta que muere por el tope de silencio, y una que muere por el tope de petición: con qué `timedOut`, qué mensaje y qué `toolCalls` (1103, 1108 y 1112)? Compáralo con `run()` (739-762) y con lo que su comentario dice que se quería evitar (740-747).
- **P3, el aviso de llamada cobrada en un trabajo.** `run()` repite `estado.nota` en `errorMessage` (788-799). En el bucle, `shouldRetryCall` también arma ese aviso (864-868): ¿llega al `errorMessage` de `runAgentic` (1110-1113)? ¿Dónde lo vería Daniel en un trabajo de Studio?
- **P4, un error HTTP cuyo cuerpo no se puede leer.** `dispatchTurn` lee el cuerpo de una respuesta que no es `ok` sin `catch` (1459-1461), y `callApi`, con él (1824-1826). Si esa lectura falla en una vuelta del bucle tras un 503, ¿qué error llega a `shouldRetryCall` (818-870) y qué decide? ¿Qué apunta `closeCall` (1205-1242)?
- **P5, el error dentro del flujo y el cobro.** Un error con HTTP 200 sale con `status = 502` (2123-2129). ¿Cuántas veces se repite por `shouldRetryCall` (839-845), y cómo apunta `closeCall` cada intento (`ending` y `billed`, 1214-1242; `packages/shared/src/provider-call.ts` 224-277)? ¿Cuadra con la regla de no repetir sola una llamada que ya se atendió (2249-2261)?
- **P6, el 408.** ¿Por qué `shouldRetryCall` repite un 408 solo en el bucle (844)? ¿Lo explica un comentario, una D o una prueba?
- **P7, mirar dentro de las envolturas.** `errorCodeOf` (299-320) y `causeChain` (http-dispatcher.ts 144-156) recorren `cause` y `lastError` hasta ocho capas; `statusOf` (2231-2237), `rateLimitOf` (2223-2229), `budgetErrorOf` (412-416), `esTimeout` (389-393) y `messagesOf` (2290-2295) miran el error y su `lastError`, nada más. ¿Pueden dar respuestas distintas para el mismo error, por ejemplo un `RetryError` cuyo `lastError` lleva el `status` o el `AbortError` en su `cause`? ¿Qué impediría juntarlas?
- **P8, dos sitios que componen la petición.** `dispatchTurn` (1408-1518) y `callApi` (1757-1881) arman el mismo `fetch` con el mismo temporizador y la misma cancelación, y leen la respuesta sin flujo cada uno a su manera (1476-1513 y 1829-1865). ¿En qué difieren sus cuerpos (`stream`, 1452 y 1811-1813) y sus lecturas, por ejemplo con un `message.content` que llega `null` o como lista de partes (1484 y 1838)? La respuesta se lee con un `as`, sin esquema: ¿qué le llega a `finalText` en cada caso? ¿Qué se podría compartir sin cambiar los bytes que viajan (D-098)?
- **P9, cortada o entera.** Una consulta decide «cortada» con `wasTruncated` (1967; `sse.ts` 276-279) o con `finishReason === 'length'` (1863), y una vuelta del bucle, con `outputCapReached` (1924-1942). ¿Dan lo mismo para una respuesta con texto que gasta el tope sin `finish_reason`? ¿Cuadra con el JSDoc de `maxTokensFor` (1596-1600)? ¿Qué decide después `classifyResponseOutcome` (`packages/shared/src/response-outcome.ts`) con `truncated` y con `termination`?
- **P10, el tope de silencio que no se aplica.** Si `silenceTransport` devuelve `{}` (94, o 106-110), ¿se entera alguien? La línea de cada llamada apunta `silenceTimeoutMs: this.silenceTimeout()` (1279): ¿qué dice entonces? Las pruebas que lo vigilan (http-dispatcher.test.ts 64-66; providers.test.ts 2140-2169) corren en el Node de vitest, y el agente de Studio corre en un `utilityProcess` de Electron (`apps/desktop/src/main/agent-controller.ts` 161): ¿qué comprueba que allí se aplica? Lo que haga la pila HTTP dentro de Electron es `deducido`.
- **P11, el plazo total de una consulta.** Cada intento de `run()` arma su temporizador con `resolveHttpRequestTimeout` (423-427 y 1774-1781), que en un trabajo es su tope entero, y `retryWithBackoff` puede hacer tres intentos (673). ¿Qué acota la duración total de una consulta con reintentos? D-011 dice que el watchdog es el timeout general del trabajo: ¿lo es aquí? ¿Hay otro plazo por fuera, en `job-runner.ts` (1103-1160)?
- **P12, una marca citada.** `isTerminal` da la respuesta por terminada cuando el texto acumulado contiene `CONVERSATION_MEMORY_CLOSE` (2036-2038), y el cierre llega tras `TERMINAL_GRACE_MS` de silencio (`sse.ts` 95-115). ¿Qué pasa en Conversaciones o en una evaluación si el modelo cita esa marca a mitad de una respuesta (por ejemplo, al explicar el propio código de Luxy) y después hace una pausa? ¿Quién más busca la marca en ese texto (`job-runner.ts` 1138-1151)?
- **P13, las conversiones de tipo del bucle.** ¿Qué esconden `agentic.runner as never` (970) y `agentic.allowedTools as AgentToolName[]` (972), si `AgenticContext` declara `runner: ToolRunner` y `allowedTools: readonly string[]` (`packages/shared/src/types.ts` 448-454)? ¿Qué comprobaría el compilador sin ellas?
- **P14, el comentario de la prueba de disco.** ¿Lo que dice budget-store.test.ts 58 es lo que hacen 59-60?

## Contexto que puedes consultar (no hace falta leerlo entero)
- `apps/agent/src/providers/sse.ts` (U-AGENT-04): `sseData` y sus márgenes (≈95-135), `wasTruncated` (276-279) y `TurnAssembler`.
- `apps/agent/src/providers/agentic-loop.ts` (U-AGENT-03): cómo llama a `callModel` (158) y qué `stopReason` devuelve (76).
- `apps/agent/src/job-runner.ts` (U-AGENT-04): `buildAgenticContext` (309-316), la petición y los eventos (1096-1160); `job-runner-agentic.test.ts` y `response-matrix.test.ts`, de la misma unidad.
- `apps/agent/src/agent.ts` (U-AGENT-06): `initializeProviders` (301-386), `logCallRecord` (401-405) y `buildFamilyProviders` (414-445).
- `apps/agent/src/batch/model.ts` 135-145 (U-AGENT-07): el tope por llamada de los lotes.
- `packages/shared/src/provider-call.ts` (`classifyProviderCallEnding` 224-245, `isBilledCallEnding` 247-277), `sampling.ts` (`samplingForModel` 244, `outputCapForModel` 284, `toolProtocolForModel` 301) y `reasoning-control.ts` (`reasoningRequestFields` 551, `reasoningLogFields` 588, `classifyReasoningEvidence` 756), de U-SHARED-02.
- `packages/shared/src/backoff.ts` (`retryWithBackoff` 67-120) y `budget.ts` (`checkBudget` 50, `checkCallBudget` 88, `recordUsage` 124, `estimateCost` 153), de U-SHARED-04.
- `packages/shared/src/schemas.ts` 1119-1233 (U-SHARED-01): `httpProviderConfigSchema`, con los topes y defectos de cada campo; y `constants.ts` (`TERMINAL_GRACE_MS` 245, `SOFT_TERMINAL_GRACE_MS` 252, `PROVIDER_SILENCE_TIMEOUT_MS` 267, `CALL_ATTENDED_AFTER_MS` 282).
- `apps/desktop/src/main/agent-controller.ts` 161 (DM-09): el agente corre en un `utilityProcess`.
- `docs/DEEPSEEK-LLAMADAS-VACIAS.md`: el informe del 14/09 sobre las llamadas vacías y cobradas.

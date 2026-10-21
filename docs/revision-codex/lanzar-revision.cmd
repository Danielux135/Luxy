@echo off
setlocal EnableExtensions DisableDelayedExpansion
rem REV-CODEX: Codex revisa Luxy en solo lectura sobre la foto fija.
rem Uso: lanzar-revision.cmd FICHA [max, xhigh o ultra] [RESTO]
rem   FICHA: docs\revision-codex\unidades\FICHA.md de la foto, sin .md
rem   RESTO: %LOCALAPPDATA%\LuxyRevision\resto\RESTO.md, sin .md
rem Desde PowerShell, en primer plano (no cierres la ventana):
rem   & "$env:LOCALAPPDATA\LuxyRevision\foto\docs\revision-codex\lanzar-revision.cmd" FICHA
rem Fuera de la app (Win32_Process.Create: sin el tope de 30 minutos de la
rem   consola y sin caer si la app se cierra), con el de al lado:
rem   lanzar-desacoplado.cmd FICHA [max, xhigh o ultra] [RESTO]
rem   o con: node revision.mjs lanzar FICHA
rem Desde Git Bash en primer plano, solo para probar algo corto:
rem   cmd.exe //c 'call %LOCALAPPDATA%\LuxyRevision\foto\docs\revision-codex\lanzar-revision.cmd FICHA' < /dev/null
rem   (nunca en segundo plano: la consola mata a sus hijos a los 30 minutos).
rem PARARLA, se lance como se lance: parar-revision.cmd, el de al lado, o
rem   node revision.mjs parar, que ademas pone la pausa. Mata el arbol del
rem   Codex (taskkill /PID <su node> /T /F) y este lanzador acaba por su camino:
rem   codex_rc, fin= rc=9 y sin cerrojo. No mates el cmd de este lanzador: sin
rem   /T, Codex sigue vivo y gastando cuota; con /T, el cerrojo se queda puesto.
rem   El PID de este cmd queda en en-curso\pid.txt y en la linea pid= del .meta.txt.
rem REV_BASE cambia la BASE (para pruebas). Solo vale como variable de entorno:
rem   se lee antes que ajustes.cmd, que vive dentro de la BASE. La ruta no admite
rem   porcentaje, circunflejo, ampersand ni exclamacion (call los vuelve a
rem   interpretar y rompe los argumentos): se rechaza con el codigo 2.
rem Ajustes sin tocar este archivo: %LOCALAPPDATA%\LuxyRevision\ajustes.cmd,
rem   con lineas como: set "REV_MODELO=gpt-6-astra", set "REV_CODEX=ruta\codex.cmd"
rem   o set "REV_ESQUEMA=no".
rem Codigos: 0 bien, 2 uso o BASE no valida, 3 foto, git o PowerShell,
rem   4 falta ficha o resto, 6 la foto ha cambiado o ya no se puede comprobar
rem   (tambien dentro de .git), 7 ya hay una revision en marcha,
rem   9 Codex ha fallado o se ha parado (codex_rc y parada= en el .meta.txt).
set "BASE=%LOCALAPPDATA%\LuxyRevision"
if defined REV_BASE set "BASE=%REV_BASE%"
set "PSH=%SystemRoot%\System32\WindowsPowerShell\v1.0\powershell.exe"
rem La ruta se mira antes de cualquier call, y la mira PowerShell en el entorno:
rem   cmd no la vuelve a interpretar.
"%PSH%" -NoProfile -NonInteractive -Command "if ($env:BASE -match '[%%^&!]') { exit 11 }; exit 0"
set "PRC=%ERRORLEVEL%"
if "%PRC%"=="11" (echo La BASE "%BASE%" no vale: la ruta no admite porcentaje, circunflejo, ampersand ni exclamacion.& exit /b 2)
if not "%PRC%"=="0" (echo No se ha podido ejecutar PowerShell: "%PSH%" ha devuelto %PRC%.& exit /b 3)
set "FOTO=%BASE%\foto"
set "SALIDAS=%BASE%\salidas"
set "CERROJO=%BASE%\en-curso"
if exist "%BASE%\ajustes.cmd" call "%BASE%\ajustes.cmd"
set "CODEX=codex.cmd"
if defined REV_CODEX set "CODEX=%REV_CODEX%"
set "MODELO=gpt-6-astra"
if defined REV_MODELO set "MODELO=%REV_MODELO%"
set "ESQUEMA=si"
if defined REV_ESQUEMA set "ESQUEMA=%REV_ESQUEMA%"
set "FICHA=%~1"
set "ESF=%~2"
set "RESTO=%~3"
if "%ESF%"=="" set "ESF=max"
if "%FICHA%"=="" (echo Falta la ficha. Ejemplo: lanzar-revision.cmd agent-03-barrera-disco& exit /b 2)
if /i not "%ESF%"=="max" if /i not "%ESF%"=="xhigh" if /i not "%ESF%"=="ultra" (echo Esfuerzo no valido: %ESF%. Usa max, xhigh o ultra.& exit /b 2)
rem Las rutas que se imprimen dentro de un bloque ( ) van entre comillas: un
rem   parentesis en la ruta, como en "Program Files (x86)", cerraria el bloque.
if not exist "%FOTO%\.git" (echo No existe la foto en "%FOTO%". Hazla con: node revision.mjs foto& exit /b 3)
if not exist "%FOTO%\docs\revision-codex\unidades\%FICHA%.md" (echo La foto no tiene la ficha %FICHA%. Rehazla con: node revision.mjs foto& exit /b 4)
set "RESTOF="
if not "%RESTO%"=="" set "RESTOF=%BASE%\resto\%RESTO%.md"
if not "%RESTO%"=="" if not exist "%RESTOF%" (echo No existe el resto "%RESTOF%"& exit /b 4)
if not exist "%SALIDAS%" mkdir "%SALIDAS%"
2>nul mkdir "%CERROJO%" || (echo Ya hay una revision en marcha: existe "%CERROJO%". Mira: node revision.mjs estado& exit /b 7)
set "RC=0"
set "GIT_OPTIONAL_LOCKS=0"
set "SHA="
for /f %%s in ('git -C "%FOTO%" rev-parse --short HEAD') do set "SHA=%%s"
if "%SHA%"=="" (set "RC=3"& echo No se pudo leer el commit de la foto.& goto suelta)
set "NOMBRE=%FICHA%"
if not "%RESTO%"=="" set "NOMBRE=%RESTO%"
set /a N=1
:busca
if exist "%SALIDAS%\%SHA%-%NOMBRE%-%N%.meta.txt" (set /a N+=1& goto busca)
set "RUN=%SHA%-%NOMBRE%-%N%"
> "%CERROJO%\run.txt" echo %RUN%
> "%SALIDAS%\%RUN%.meta.txt" echo inicio=%DATE% %TIME%
>> "%SALIDAS%\%RUN%.meta.txt" echo ficha=%FICHA% resto=%RESTO% sha=%SHA% modelo=%MODELO% esfuerzo=%ESF% esquema=%ESQUEMA% cli=%CODEX%
git -C "%FOTO%" status --porcelain --untracked-files=all --ignored > "%SALIDAS%\%RUN%.estado.txt" 2>> "%SALIDAS%\%RUN%.meta.txt"
if errorlevel 1 (set "RC=3"& echo git status ha fallado en la foto.& goto fin)
for %%f in ("%SALIDAS%\%RUN%.estado.txt") do if %%~zf GTR 0 (set "RC=6"& echo La foto tiene cambios antes de empezar. No lances nada mas.& goto fin)
rem Huella de .git: git status no ve lo que se escribe dentro (hooks, config,
rem   HEAD, info\sparse-checkout). Todo archivo con su tamano y su fecha, y con
rem   su SHA-256 salvo los objetos (grandes, e inmutables por nombre).
set "HUELLA=$ErrorActionPreference='Stop'; $g = Join-Path $env:FOTO '.git'; Get-ChildItem -LiteralPath $g -Recurse -Force -File | Sort-Object FullName | ForEach-Object { $r = $_.FullName.Substring($g.Length + 1); $h = '-'; if (-not ($r -like 'objects*')) { $h = (Get-FileHash -Algorithm SHA256 -LiteralPath $_.FullName).Hash }; $r + ' ' + $_.Length + ' ' + $_.LastWriteTimeUtc.Ticks + ' ' + $h }"
rem La misma PowerShell apunta el PID de este cmd, que es su padre.
"%PSH%" -NoProfile -NonInteractive -Command "$yo = (Get-CimInstance Win32_Process -Filter ('ProcessId=' + $PID)).ParentProcessId; Set-Content -LiteralPath (Join-Path $env:CERROJO 'pid.txt') -Value $yo; %HUELLA%" > "%SALIDAS%\%RUN%.git-antes.txt" 2>> "%SALIDAS%\%RUN%.meta.txt"
if errorlevel 1 (set "RC=3"& echo No se ha podido tomar la huella de .git de la foto.& goto fin)
set "YO="
if exist "%CERROJO%\pid.txt" set /p YO=< "%CERROJO%\pid.txt"
>> "%SALIDAS%\%RUN%.meta.txt" echo pid=%YO%
set "TEXTO=Revision en solo lectura de Luxy. Lee entero docs/revision-codex/PROMPT-BASE.md y despues entera la ficha docs/revision-codex/unidades/%FICHA%.md, y siguelos al pie de la letra."
if not "%RESTO%"=="" set "TEXTO=%TEXTO% Esta ejecucion es parcial: lee tambien entero %RESTOF% y cubre solo los tramos que lista."
set "OPCESQ="
if /i "%ESQUEMA%"=="si" set "OPCESQ=--output-schema "%FOTO%\docs\revision-codex\salida.schema.json""
echo Revisando %RUN% con %MODELO% y esfuerzo %ESF%. Lanzador: cmd con PID %YO%.
call "%CODEX%" exec --json -s read-only -C "%FOTO%" -m %MODELO% -c model_reasoning_effort=%ESF% -c approval_policy=never -c web_search=disabled -c notify=[] --disable plugins --disable apps --disable hooks --disable multi_agent --disable computer_use --disable browser_use --disable browser_use_external --disable in_app_browser --disable image_generation --disable skill_mcp_dependency_install -c mcp_servers.node_repl.enabled=false -c mcp_servers.codebase-memory-mcp.enabled=false %OPCESQ% -o "%SALIDAS%\%RUN%.json" "%TEXTO%" < NUL > "%SALIDAS%\%RUN%.eventos.jsonl" 2> "%SALIDAS%\%RUN%.stderr.txt"
set "CRC=%ERRORLEVEL%"
>> "%SALIDAS%\%RUN%.meta.txt" echo codex_rc=%CRC%
if not "%CRC%"=="0" set "RC=9"
if not exist "%SALIDAS%\%RUN%.json" echo Codex no ha dejado respuesta.
rem Despues de Codex, primero .git y sin git: si alguien ha escrito ahi (un
rem   core.fsmonitor en config, por ejemplo), git status lo ejecutaria. Que
rem   falle cualquiera de las dos comprobaciones cuenta como foto cambiada (6),
rem   que es lo que pone la pausa; un 3 la dejaria pasar.
"%PSH%" -NoProfile -NonInteractive -Command "%HUELLA%" > "%SALIDAS%\%RUN%.git-despues.txt" 2>> "%SALIDAS%\%RUN%.meta.txt"
if errorlevel 1 (set "RC=6"& echo ATENCION: no se ha podido comprobar .git de la foto. No lances nada mas.& goto fin)
fc /b "%SALIDAS%\%RUN%.git-antes.txt" "%SALIDAS%\%RUN%.git-despues.txt" > nul 2>&1
if errorlevel 1 (set "RC=6"& echo ATENCION: ha cambiado algo dentro de .git de la foto. No lances nada mas.& goto fin)
git -C "%FOTO%" status --porcelain --untracked-files=all --ignored > "%SALIDAS%\%RUN%.estado.txt" 2>> "%SALIDAS%\%RUN%.meta.txt"
if errorlevel 1 (set "RC=6"& echo ATENCION: git status ha fallado en la foto tras Codex. No lances nada mas.& goto fin)
for %%f in ("%SALIDAS%\%RUN%.estado.txt") do if %%~zf GTR 0 (set "RC=6"& echo ATENCION: la foto ha cambiado. No lances nada mas.)
:fin
>> "%SALIDAS%\%RUN%.meta.txt" echo fin=%DATE% %TIME% rc=%RC%
:suelta
rmdir /s /q "%CERROJO%"
echo Terminado: %RUN%, codigo %RC%.
exit /b %RC%

@echo off
setlocal EnableExtensions DisableDelayedExpansion
rem REV-CODEX: arranca lanzar-revision.cmd (el de esta misma carpeta) FUERA del
rem   arbol de procesos de quien lo llama, con Win32_Process.Create, como Luxy en
rem   la skill abrir-luxy. El proceso nuevo cuelga de WmiPrvSE: ni cerrar la app
rem   de Claude ni el tope de 30 minutos de su consola lo cortan.
rem Uso: lanzar-desacoplado.cmd FICHA [max, xhigh o ultra] [RESTO]
rem   Desde PowerShell: & "$env:LOCALAPPDATA\LuxyRevision\foto\docs\revision-codex\lanzar-desacoplado.cmd" FICHA
rem   Desde Git Bash:   cmd.exe //c 'call ...\lanzar-desacoplado.cmd FICHA' < /dev/null
rem Vuelve en unos segundos. La ventana del proceso nuevo va oculta: que nadie
rem   la cierre sin querer. Lo que imprime el lanzador va a BASE\desacoplado.txt,
rem   que acaba con rc=N; el resultado, al .meta.txt de salidas (linea fin=).
rem PARARLA: parar-revision.cmd, el de al lado (o node revision.mjs parar). NO
rem   uses Stop-Process con el PID que imprime esta orden: ese PID es el del
rem   cmd, y matarlo deja a Codex vivo, huerfano y gastando cuota, y el cerrojo
rem   puesto. El PID queda tambien en BASE\en-curso\pid.txt mientras corre.
rem El proceso nuevo NO hereda el entorno: la BASE (REV_BASE o la de siempre) va
rem   en la orden, y lo demas (REV_CODEX, REV_MODELO...) en BASE\ajustes.cmd.
rem   La ruta de la BASE no admite porcentaje, circunflejo, ampersand ni
rem   exclamacion: se rechaza con el codigo 2, como en el lanzador.
rem Es un .cmd y no un .ps1 porque la politica de ejecucion es Restricted.
rem Codigos: 0 lanzado (sigue en marcha, o ha acabado bien en esos segundos),
rem   2 uso, 3 PowerShell, 7 ya hay una revision en marcha, 8 no se pudo crear
rem   el proceso; si el lanzador acaba en esos segundos, devuelve su codigo.
if "%~1"=="--hijo" goto hijo
set "BASE=%LOCALAPPDATA%\LuxyRevision"
if defined REV_BASE set "BASE=%REV_BASE%"
set "PSH=%SystemRoot%\System32\WindowsPowerShell\v1.0\powershell.exe"
"%PSH%" -NoProfile -NonInteractive -Command "if ($env:BASE -match '[%%^&!]') { exit 11 }; exit 0"
set "PRC=%ERRORLEVEL%"
if "%PRC%"=="11" (echo La BASE "%BASE%" no vale: la ruta no admite porcentaje, circunflejo, ampersand ni exclamacion.& exit /b 2)
if not "%PRC%"=="0" (echo No se ha podido ejecutar PowerShell: "%PSH%" ha devuelto %PRC%.& exit /b 3)
set "LANZ=%~dp0lanzar-revision.cmd"
if "%~1"=="" (echo Falta la ficha. Ejemplo: lanzar-desacoplado.cmd agent-03-barrera-disco& exit /b 2)
if not exist "%LANZ%" (echo No encuentro el lanzador: "%LANZ%"& exit /b 2)
if exist "%BASE%\en-curso" (echo Ya hay una revision en marcha: existe "%BASE%\en-curso".& exit /b 7)
if not exist "%BASE%" mkdir "%BASE%"
set "LD_LOG=%BASE%\desacoplado.txt"
> "%LD_LOG%" echo lanzado=%DATE% %TIME% ficha=%~1 esfuerzo=%~2 resto=%~3
set "LD_LINEA=cmd.exe /d /c ""%~f0" --hijo "%BASE%" %1 %2 %3""
set "LD_DIR=%BASE%"
"%PSH%" -NoProfile -NonInteractive -Command "$ErrorActionPreference='Stop'; try { $si = New-CimInstance -ClassName Win32_ProcessStartup -ClientOnly -Property @{ ShowWindow = [uint16]0 }; $r = Invoke-CimMethod -ClassName Win32_Process -MethodName Create -Arguments @{ CommandLine = $env:LD_LINEA; CurrentDirectory = $env:LD_DIR; ProcessStartupInformation = $si } } catch { 'No se pudo crear el proceso: ' + $_.Exception.Message; exit 8 }; if ($r.ReturnValue -ne 0) { 'Win32_Process.Create ha devuelto ' + $r.ReturnValue + '; no se ha lanzado nada.'; exit 8 }; 'Lanzado fuera de la app: cmd con PID ' + $r.ProcessId + '. Lo que imprime va a ' + $env:LD_LOG; $hasta = (Get-Date).AddSeconds(3); while ((Get-Date) -lt $hasta -and (Get-Process -Id $r.ProcessId -ErrorAction SilentlyContinue)) { Start-Sleep -Milliseconds 200 }; if (Get-Process -Id $r.ProcessId -ErrorAction SilentlyContinue) { 'Sigue en marcha. El final queda en salidas, en el .meta.txt con la linea fin=. Para pararla: parar-revision.cmd, no Stop-Process.'; exit 0 }; Get-Content -LiteralPath $env:LD_LOG | Select-Object -Skip 1; $m = Select-String -LiteralPath $env:LD_LOG -Pattern '^rc=([0-9]+)' | Select-Object -Last 1; if ($m) { exit [int]$m.Matches[0].Groups[1].Value }; 'Ha terminado sin dejar codigo.'; exit 8"
exit /b %ERRORLEVEL%
:hijo
set "REV_BASE=%~2"
call "%~dp0lanzar-revision.cmd" %3 %4 %5 >> "%REV_BASE%\desacoplado.txt" 2>&1
set "RCH=%ERRORLEVEL%"
>> "%REV_BASE%\desacoplado.txt" echo rc=%RCH%
exit /b %RCH%

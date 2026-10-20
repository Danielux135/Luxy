@echo off
setlocal EnableExtensions DisableDelayedExpansion
rem REV-CODEX: para la revision en marcha sin dejar nada a medias.
rem Uso: parar-revision.cmd [POR]
rem   POR: quien la para, en minusculas (daniel, tope...); mano si no se pone.
rem   Va a la linea parada= del .meta.txt, y revision.mjs la lee.
rem Desde PowerShell, una orden:
rem   & "$env:LOCALAPPDATA\LuxyRevision\foto\docs\revision-codex\parar-revision.cmd"
rem No pone la pausa. Para la revision Y la pausa: node revision.mjs parar, que
rem   pone la pausa y llama a este.
rem Que hace, se lanzara como se lanzara la revision:
rem   1. Mata el arbol de cada Codex que trabaja en la foto: el node.exe o el
rem      codex.exe con la ruta de la foto en su linea de ordenes, con
rem      taskkill /PID n /T /F. Antes apunta parada= en el .meta.txt de la
rem      ejecucion (en-curso\run.txt). El lanzador sigue entonces por su camino:
rem      codex_rc, comprueba la foto, fin= rc=9 y quita el cerrojo. Mira cada
rem      segundo, 60 como mucho, por si Codex arrancaba justo entonces.
rem   2. Si a los 60 s el cerrojo sigue, o su lanzador ya no existe (alguien
rem      mato su cmd), mata el arbol del lanzador (el cmd de en-curso\pid.txt,
rem      solo si su linea de ordenes es la de un lanzador) y retira el cerrojo.
rem      Esa ejecucion se queda sin fin=, y la pasada la recoge como parada.
rem   3. Sin cerrojo pero con un Codex en la foto (un huerfano), lo mata igual.
rem Codigos: 0 parada (o no habia nada en marcha), 1 parada a la fuerza (sin
rem   fin= en el .meta.txt), 2 BASE no valida, 3 PowerShell ha fallado,
rem   5 algo sigue vivo (lo dice la salida).
set "BASE=%LOCALAPPDATA%\LuxyRevision"
if defined REV_BASE set "BASE=%REV_BASE%"
set "FOTO=%BASE%\foto"
set "PR_POR=%~1"
set "PSH=%SystemRoot%\System32\WindowsPowerShell\v1.0\powershell.exe"
rem El script va en cuatro trozos solo para que se pueda leer; sin comillas
rem   dobles dentro, y los porcentajes doblados.
set "PR1=$base = $env:BASE; if ($base -match '[%%^&!]') { 'La BASE no vale: la ruta no admite porcentaje, circunflejo, ampersand ni exclamacion.'; exit 22 }; $foto = $env:FOTO; $cer = Join-Path $base 'en-curso'; $por = [string]$env:PR_POR; if ($por -notmatch '^[a-z]{1,20}$') { $por = 'mano' }; $uno = { param($n) $f = Join-Path $cer $n; if (Test-Path -LiteralPath $f) { ([string](Get-Content -LiteralPath $f -TotalCount 1)).Trim() } else { '' } }; $run = & $uno 'run.txt'; $yo = & $uno 'pid.txt'; $habia = Test-Path -LiteralPath $cer;"
set "PR2=$deCodex = { @(Get-CimInstance Win32_Process | Where-Object { ($_.Name -eq 'node.exe' -or $_.Name -eq 'codex.exe') -and $_.CommandLine -and $_.CommandLine.IndexOf($foto, [StringComparison]::OrdinalIgnoreCase) -ge 0 }) }; $lanzador = { if ($yo -notmatch '^[0-9]+$') { return $null }; $p = Get-CimInstance Win32_Process -Filter ('ProcessId=' + $yo); if ($p -and $p.Name -eq 'cmd.exe' -and $p.CommandLine -like '*lanzar-*') { $p } else { $null } }; $apunta = { param($que) if (-not $run) { return }; $m = Join-Path (Join-Path $base 'salidas') ($run + '.meta.txt'); try { Add-Content -LiteralPath $m -Value ('parada=' + (Get-Date -Format s) + ' por=' + $por + $que) -Encoding ASCII -ErrorAction Stop } catch { 'No se ha podido apuntar parada= en ' + $m + ': ' + $_.Exception.Message } };"
set "PR3=$c = @(& $deCodex); if (-not $habia -and $c.Count -eq 0) { 'No hay ninguna revision en marcha.'; exit 0 }; $apuntada = $false; $hasta = (Get-Date).AddSeconds(60); while ($true) { $c = @(& $deCodex); if ($c.Count) { if (-not $apuntada) { & $apunta ''; $apuntada = $true }; $ids = @($c | ForEach-Object { $_.ProcessId }); foreach ($p in @($c | Where-Object { $ids -notcontains $_.ParentProcessId })) { $null = & taskkill.exe /PID $p.ProcessId /T /F 2>&1; 'Codex parado: ' + $p.Name + ' con PID ' + $p.ProcessId + ', con su arbol.' } }; if (-not $habia) { break }; if (-not (Test-Path -LiteralPath $cer)) { break }; if ($c.Count -eq 0 -and $yo -and -not (& $lanzador)) { break }; if ((Get-Date) -ge $hasta) { break }; Start-Sleep -Seconds 1 };"
set "PR4=if (-not $habia) { 'No habia cerrojo: era un Codex sin lanzador (huerfano), y esta parado.'; exit 0 }; if (-not (Test-Path -LiteralPath $cer)) { 'Parada. El lanzador ha terminado por su camino' + $(if ($run) { ': mira fin= en salidas, en ' + $run + '.meta.txt.' } else { '.' }); exit 0 }; $l = & $lanzador; if ($l) { $null = & taskkill.exe /PID $l.ProcessId /T /F 2>&1; 'El lanzador (cmd con PID ' + $l.ProcessId + ') no ha terminado solo: parado con su arbol.'; Start-Sleep -Seconds 1 }; $vivos = @(& $deCodex); $l = & $lanzador; if ($l) { $vivos += $l }; if ($vivos.Count) { 'Sigue vivo: ' + (($vivos | ForEach-Object { $_.Name + ' ' + $_.ProcessId }) -join ', ') + '. Paralo con taskkill /PID <pid> /T /F y vuelve a llamar a este.'; exit 25 }; & $apunta ' forzada'; try { Remove-Item -LiteralPath $cer -Recurse -Force -ErrorAction Stop; 'Cerrojo retirado. ' + $run + ' se queda sin fin=: la pasada la recoge como parada.'; exit 21 } catch { 'No se ha podido retirar el cerrojo ' + $cer + ': ' + $_.Exception.Message; exit 25 }"
"%PSH%" -NoProfile -NonInteractive -Command "%PR1% %PR2% %PR3% %PR4%"
set "PRC=%ERRORLEVEL%"
if "%PRC%"=="0" exit /b 0
if "%PRC%"=="21" exit /b 1
if "%PRC%"=="22" exit /b 2
if "%PRC%"=="25" exit /b 5
echo PowerShell ha fallado (codigo %PRC%): no se sabe si la revision sigue. Mira: node revision.mjs estado
exit /b 3

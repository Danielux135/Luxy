# Prueba prueba-decisiva.ps1 en una COPIA que mira otra carpeta y otra marca, con Luxy,
# git y el servicio de hora fingidos. La ventana es la real, construida oculta y sin
# ganchos. No toca la carpeta de la prueba, no mira qué Luxy hay abierta en este PC ni
# envía entrada.
#   -Probada <ruta>   prueba otra copia del lanzador
param([string]$Probada = '')
$ErrorActionPreference = 'Stop'
$raiz = if ($PSScriptRoot) { $PSScriptRoot } else { (Get-Location).ProviderPath }
Set-Location -LiteralPath $raiz
$base = Join-Path $raiz 'salidas\prueba-herramienta'
if ($Probada -eq '') { $Probada = Join-Path $raiz 'prueba-decisiva.ps1' }
$marca = 'MarcaPruebaHerramienta'
$utf8 = New-Object System.Text.UTF8Encoding $false
$res = @{ ok = 0; fallos = (New-Object System.Collections.Generic.List[string]) }
function Comprobar([string]$nombre, [bool]$condicion, $detalle) {
    if ($condicion) { $res.ok++ } else { $res.fallos.Add("$nombre :: $detalle") }
}
if (Test-Path -LiteralPath $base) { Remove-Item -LiteralPath $base -Recurse -Force }
New-Item -ItemType Directory -Path $base | Out-Null
Copy-Item -LiteralPath (Join-Path $raiz 'ventana-prueba-entrada.cs') -Destination $base
$antitrampas = Join-Path $base 'antitrampas.txt'
[IO.File]::WriteAllText($antitrampas, "no-hay-ninguno`n", $utf8)

# --- la copia de la herramienta ---
$copia = @{ t = [IO.File]::ReadAllText($Probada) }
function Cambiar([string]$de, [string]$a) {
    if ($copia.t.IndexOf($de) -lt 0) { throw "No encuentro en la herramienta: $de" }
    $copia.t = $copia.t.Replace($de, $a)
}
Cambiar '''antitrampas.txt''' '''salidas\prueba-herramienta\antitrampas.txt'''
Cambiar 'Contains(''LuxyPruebaEntrada'')' ('Contains(''' + $marca + ''')')
Cambiar 'ProviderName = ''chromoting''' 'ProviderName = $(if ($env:FINGIR_CRD) { ''luxy-no-existe'' } else { ''chromoting'' })'
# Las funciones van por delante de los cmdlets y de los ejecutables: así se finge lo que
# la herramienta pregunta al sistema. Lo demás pasa al Get-CimInstance de verdad.
Cambiar 'switch ($Accion) {' @'
$electronFingido = Join-Path $repo 'node_modules\electron\dist\electron.exe'
$instalada = New-Object psobject -Property @{ Name = 'Luxy.exe'; ProcessId = 101; CommandLine = '"C:\x\Luxy.exe" '; ExecutablePath = 'C:\x\Luxy.exe'; CreationDate = (Get-Date).AddHours(-1) }
$hijaInstalada = New-Object psobject -Property @{ Name = 'Luxy.exe'; ProcessId = 102; CommandLine = '"C:\x\Luxy.exe" --type=renderer'; ExecutablePath = 'C:\x\Luxy.exe'; CreationDate = (Get-Date).AddHours(-1) }
$delRepo = New-Object psobject -Property @{ Name = 'electron.exe'; ProcessId = 201; CommandLine = '"' + $electronFingido + '" apps/desktop'; ExecutablePath = $electronFingido; CreationDate = (Get-Date).AddMinutes(-5) }
$reabierta = New-Object psobject -Property @{ Name = 'electron.exe'; ProcessId = 203; CommandLine = '"' + $electronFingido + '" apps/desktop'; ExecutablePath = $electronFingido; CreationDate = (Get-Date) }
$vieja = New-Object psobject -Property @{ Name = 'electron.exe'; ProcessId = 202; CommandLine = '"' + $electronFingido + '" apps/desktop'; ExecutablePath = $electronFingido; CreationDate = (Get-Date).AddHours(-9) }
$ajena = New-Object psobject -Property @{ Name = 'electron.exe'; ProcessId = 301; CommandLine = '"C:\y\electron.exe" otra-app'; ExecutablePath = 'C:\y\electron.exe'; CreationDate = (Get-Date) }
function Get-CimInstance([string]$ClassName, [string]$Filter) {
    if ($Filter -like '*Luxy.exe*') {
        switch ($env:FINGIR_LUXY) {
            'instalada' { $instalada, $hijaInstalada }
            'repo' { $delRepo, $ajena }
            'reabierta' { $reabierta }
            'vieja' { $vieja }
            'las-dos' { $delRepo, $instalada }
            default { $ajena }
        }
        return
    }
    if ($Filter -like '*w32time*') { return New-Object psobject -Property @{ ProcessId = $(if ($env:FINGIR_SALTO) { 4242 } else { 0 }) } }
    if ($Filter -eq 'ProcessId = 4242') { return New-Object psobject -Property @{ CreationDate = (Get-Date).AddMinutes([int]$env:FINGIR_SALTO).AddSeconds(-32768) } }
    CimCmdlets\Get-CimInstance -ClassName $ClassName -Filter $Filter
}
function Get-ItemProperty([string]$LiteralPath) {
    if ($LiteralPath -like '*W32Time*') { return New-Object psobject -Property @{ SpecialPollInterval = 32768 } }
    Microsoft.PowerShell.Management\Get-ItemProperty -LiteralPath $LiteralPath -ErrorAction SilentlyContinue
}
# Que esta copia del repositorio esté compilada o no da igual.
function Test-Path([string]$LiteralPath) {
    if ($LiteralPath -like '*out\main\index.js') { return $env:FINGIR_RAMA -ne 'sin-repositorio' }
    Microsoft.PowerShell.Management\Test-Path -LiteralPath $LiteralPath
}
function Get-Item([string]$LiteralPath) {
    if ($LiteralPath -like '*out\main\index.js') { return New-Object psobject -Property @{ LastWriteTime = (Get-Date).AddHours(-2) } }
    Microsoft.PowerShell.Management\Get-Item -LiteralPath $LiteralPath
}
function git {
    $orden = $args -join ' '
    if ("$($args[1])".EndsWith('\')) { throw "git no entendería la ruta: $($args[1])" }
    if ($env:FINGIR_RAMA -eq 'sin-repositorio') { return }
    if ($orden -like '*--abbrev-ref*') { 'rama-de-prueba' }
    elseif ($orden -like '*--short=12*') { 'abcdef123456' }
    elseif ($orden -like '*log -g*') { 'HEAD@{' + [DateTimeOffset]::Now.AddHours($(if ($env:FINGIR_RAMA -eq 'recien-cambiada') { -1 } else { -3 })).ToUnixTimeSeconds() + '}' }
    elseif ($orden -like '*status*') { if ($env:FINGIR_RAMA -eq 'con-cambios') { ' M uno.ts'; ' M dos.ts' } }
    else { throw "git no fingido: $orden" }
}
switch ($Accion) {
'@
$rutaCopia = Join-Path $base 'herramienta-copia.ps1'
[IO.File]::WriteAllText($rutaCopia, $copia.t, (New-Object System.Text.UTF8Encoding $true))
function Herramienta([string]$argumentos, [string]$luxy = '', [string]$salto = '', [string]$rama = '', [string]$crd = '') {
    $env:FINGIR_LUXY = $luxy; $env:FINGIR_SALTO = $salto; $env:FINGIR_RAMA = $rama; $env:FINGIR_CRD = $crd
    $o = @(powershell.exe -NoProfile -Command "& ([scriptblock]::Create([IO.File]::ReadAllText('$rutaCopia'))) $argumentos -Carpeta '$base'; exit `$LASTEXITCODE")
    return New-Object psobject -Property @{ Codigo = $LASTEXITCODE; Texto = ($o -join "`n") }
}

# --- una ventana oculta y sin ganchos que hace de ventana de la prueba ---
$hijo = Join-Path $base 'hijo.ps1'
[IO.File]::WriteAllText($hijo, @'
param([string]$Marca, [string]$Dir, [int]$Espera = 0)
$ErrorActionPreference = 'Stop'
if ($Espera -gt 0) {
    Start-Sleep -Milliseconds $Espera
    if (Test-Path -LiteralPath (Join-Path $Dir 'fase.txt')) { exit 9 }
}
Add-Type -AssemblyName System.Windows.Forms
Add-Type -Path (Join-Path $Dir 'ventana-prueba-entrada.cs') -ReferencedAssemblies System.Windows.Forms, System.Drawing
$T = [LuxyPruebaEntrada]
$F = [Reflection.BindingFlags]'NonPublic,Public,Static'
$proceso = "PID $PID · integridad Alta (0x3000) · elevado sí · en job no"
[void]$T.GetMethod('AbrirRegistro', $F).Invoke($null, [object[]]@($Dir, $proceso))
$ventana = $T.GetMethod('Construir', $F).Invoke($null, [object[]]@($proceso))
[void]$ventana.Handle
$ventana.add_FormClosed({ [System.Windows.Forms.Application]::ExitThread() })
[System.Windows.Forms.Application]::Run()
exit 0
'@, (New-Object System.Text.UTF8Encoding $true))
function Start-Hijo([int]$espera = 0) {
    $info = New-Object System.Diagnostics.ProcessStartInfo
    $info.FileName = Join-Path $PSHOME 'powershell.exe'
    $info.Arguments = '-NoProfile -STA -Command "& ([scriptblock]::Create([IO.File]::ReadAllText(''' + $hijo + '''))) -Marca ' + $marca + ' -Dir ''' + $base + ''' -Espera ' + $espera + '; exit $LASTEXITCODE"'
    $info.UseShellExecute = $false
    $info.CreateNoWindow = $true
    return [System.Diagnostics.Process]::Start($info)
}
function Get-Registros { return @(Get-ChildItem -LiteralPath $base -Filter 'registro-*.tsv' | Sort-Object LastWriteTime) }
function Wait-Registro($p) {
    $reloj = [Diagnostics.Stopwatch]::StartNew()
    while ($reloj.ElapsedMilliseconds -lt 20000 -and -not $p.HasExited -and (Get-Registros).Count -eq 0) { Start-Sleep -Milliseconds 50 }
    Start-Sleep -Milliseconds 400
}
$fase = Join-Path $base 'fase.txt'

# 1. Qué Luxy está abierta, y el salto de la hora.
$v = Herramienta '-Accion comprobar' 'instalada'
Comprobar 'instalada: la enseña' ($v.Texto -like '*Luxy: C:\x\Luxy.exe, PID 101, abierta el *') $v.Texto
Comprobar 'instalada: bloquea' ($v.Codigo -eq 7 -and $v.Texto -like '*la Luxy abierta (PID 101) no es la del repositorio*') $v.Texto
Comprobar 'instalada: no cuenta sus procesos hijos' ($v.Texto -notlike '*PID 102*') $v.Texto
$v = Herramienta '-Accion comprobar' 'repo'
Comprobar 'la del repositorio: no bloquea' ($v.Texto -like '*PID 201, abierta el *' -and $v.Texto -notlike '*la Luxy abierta (PID*' -and $v.Texto -notlike '*npm run build*') $v.Texto
Comprobar 'otra aplicación de Electron no es Luxy' ($v.Texto -notlike '*PID 301*') $v.Texto
Comprobar 'enseña rama, commit y compilación' ($v.Texto -match 'Repositorio: rama rama-de-prueba, commit abcdef123456 · compilado el [0-9]{2}/[0-9]{2} a las [0-9]{2}:[0-9]{2}:[0-9]{2}') $v.Texto
$v = Herramienta '-Accion comprobar' 'repo' '' 'con-cambios'
Comprobar 'dice si hay cambios sin confirmar' ($v.Texto -like '*commit abcdef123456, 2 archivos con cambios sin confirmar*') $v.Texto
$v = Herramienta '-Accion comprobar' 'vieja'
Comprobar 'abierta antes de compilar: bloquea' ($v.Texto -like '* - la Luxy abierta (PID 202) es anterior a lo compilado*') $v.Texto
$v = Herramienta '-Accion comprobar' 'repo' '' 'recien-cambiada'
Comprobar 'compilado antes de cambiar de rama: bloquea' ($v.Texto -like '* - lo compilado es anterior al último cambio de rama*') $v.Texto
$v = Herramienta '-Accion comprobar' 'las-dos'
Comprobar 'las dos a la vez: bloquea por la instalada' ($v.Texto -like '* - la Luxy abierta (PID 101) no es la del repositorio*') $v.Texto
# Una carpeta que no es la de Luxy: culpar a la abierta haría cerrar la buena.
foreach ($abierta in 'repo', '') {
    $v = Herramienta '-Accion comprobar' $abierta '' 'sin-repositorio'
    Comprobar "carpeta sin Luxy, abierta «$abierta»: bloquea y lo dice" ($v.Codigo -eq 7 -and $v.Texto -like '* - en * no hay una Luxy compilada: pasa -Repositorio*' -and $v.Texto -notlike '*la Luxy abierta (PID*') $v.Texto
}
$v = Herramienta "-Accion comprobar -Repositorio 'C:\una carpeta\'" 'repo'
Comprobar 'carpeta acabada en barra: git la recibe sin ella' ($v.Texto -like '*Repositorio: rama rama-de-prueba*Comprobaciones: *') $v.Texto
$v = Herramienta '-Accion comprobar' '' '' '' 'sin-instalar'
Comprobar 'sin Escritorio remoto de Chrome: no se para' ($v.Texto -like '*Escritorio remoto de Chrome: * · sin eventos*Comprobaciones: *') $v.Texto
$v = Herramienta '-Accion comprobar'
Comprobar 'ninguna: lo dice y no bloquea' ($v.Texto -like '*Luxy: no está abierta*' -and $v.Texto -notlike '* - *Luxy abierta*') $v.Texto
Comprobar 'servicio de hora parado: sin corrección' ($v.Texto -like '*Reloj de Windows: sin corrección prevista*') $v.Texto
$v = Herramienta '-Accion comprobar' '' '60'
Comprobar 'salto en 60 min: bloquea' ($v.Texto -match 'se corregirá de golpe el [0-9]{2}/[0-9]{2} a las [0-9:]{8}' -and $v.Texto -like '* - Windows corregirá la hora de golpe a las *') $v.Texto
$v = Herramienta '-Accion comprobar' '' '300'
Comprobar 'salto en 5 h: lo enseña y no bloquea' ($v.Texto -like '*se corregirá de golpe el*' -and $v.Texto -notlike '* - Windows corregirá*') $v.Texto
$v = Herramienta '-Accion comprobar' '' '-10'
Comprobar 'salto ya pasado: sin corrección' ($v.Texto -like '*Reloj de Windows: sin corrección prevista*') $v.Texto

# Un antitrampas: la lista de la copia es la de esta prueba, y aquí siempre hay un PowerShell.
$v = Herramienta '-Accion comprobar'
Comprobar 'sin antitrampas: lo dice y no bloquea' ($v.Texto -like '*Antitrampas en marcha: ninguno*' -and $v.Texto -notlike '* - hay un antitrampas*') $v.Texto
[IO.File]::WriteAllText($antitrampas, "no-hay-ninguno`npowershell`n", $utf8)
$v = Herramienta '-Accion comprobar'
Comprobar 'con un antitrampas: bloquea' ($v.Codigo -eq 7 -and $v.Texto -like '* - hay un antitrampas en marcha (powershell)*') $v.Texto
[IO.File]::WriteAllText($antitrampas, "no-hay-ninguno`n", $utf8)
Comprobar 'la lista de verdad no está vacía' (@(Get-Content -LiteralPath (Join-Path $raiz 'antitrampas.txt')) -contains 'vgc') ''

# 2. «fase» con la ventana viva.
$p = Start-Hijo
try {
    Wait-Registro $p
    $v = Herramienta '-Accion fase -Fase 0-calibracion' 'instalada'
    Comprobar 'fase con la instalada: no la marca' ($v.Codigo -eq 1 -and $v.Texto -like '*No se marca la fase: la Luxy abierta (PID 101)*' -and -not (Test-Path -LiteralPath $fase)) $v.Texto
    $v = Herramienta '-Accion fase -Fase 0-calibracion' 'repo'
    Comprobar 'fase con la del repositorio: la marca' ($v.Codigo -eq 0 -and $v.Texto -like '*FASE anotada: *0-calibracion*' -and $v.Texto -like '*commit abcdef123456*') $v.Texto
    $v = Herramienta '-Accion fase -Fase 3-reapertura'
    Comprobar 'fase con Luxy cerrada: la marca' ($v.Codigo -eq 0 -and $v.Texto -like '*Luxy: no está abierta*FASE anotada: *3-reapertura*') $v.Texto
    # La 4 sólo se marca con una Luxy abierta después de la 3.
    $v = Herramienta '-Accion fase -Fase 4-reconexion-con-grant' 'repo'
    Comprobar 'la 4 con la Luxy de antes de la 3: no la marca' ($v.Codigo -eq 1 -and $v.Texto -like '*No se marca la fase: la Luxy abierta es la de antes de la 3*' -and $v.Texto -notlike '*FASE anotada*') $v.Texto
    $v = Herramienta '-Accion fase -Fase 4-reconexion-con-grant'
    Comprobar 'la 4 sin Luxy abierta: no la marca' ($v.Codigo -eq 1 -and $v.Texto -like '*No se marca la fase: no hay ninguna Luxy abierta*') $v.Texto
    $v = Herramienta '-Accion fase -Fase 4-reconexion-con-grant' 'reabierta'
    Comprobar 'la 4 con Luxy reabierta: la marca' ($v.Codigo -eq 0 -and $v.Texto -like '*FASE anotada: *4-reconexion-con-grant*') $v.Texto
    $v = Herramienta '-Accion fase -Fase 4b-reconexion-con-grant' 'reabierta'
    Comprobar 'la 4b tras la 4: la marca' ($v.Codigo -eq 0 -and $v.Texto -like '*FASE anotada: *4b-reconexion-con-grant*') $v.Texto
    $v = Herramienta '-Accion fase -Fase 2b-autorizacion' 'reabierta'
    Comprobar 'la 2b: la marca' ($v.Codigo -eq 0 -and $v.Texto -like '*FASE anotada: *2b-autorizacion*') $v.Texto
    $v = Herramienta '-Accion fase -Fase 4c-reconexion-con-grant' 'reabierta'
    Comprobar 'la 4c tras otra alta, sin la 3b: no la marca' ($v.Codigo -eq 1 -and $v.Texto -like '*No se marca la fase: después del alta va la 3*') $v.Texto
    $v = Herramienta '-Accion fase -Fase 4' 'repo'
    Comprobar 'la 4 sin apellido: tampoco' ($v.Codigo -eq 1 -and $v.Texto -like '*No se marca la fase: después del alta va la 3*') $v.Texto
    # El análisis de después de la 2 y de la 5 lee el registro que la ventana tiene abierto.
    $abierto = (Get-Registros)[-1].FullName
    [IO.File]::WriteAllText((Join-Path $base 'crd.txt'), '', $utf8)
    $o = @(powershell.exe -NoProfile -Command "& ([scriptblock]::Create([IO.File]::ReadAllText('$raiz\analizar-registro.ps1'))) -Provisional -Tsv '$abierto' -Auditoria '$base\no-hay.json' -EventosCrd '$base\crd.txt'; exit `$LASTEXITCODE") -join "`n"
    Comprobar 'análisis con la ventana abierta' ($o -like '*Entero hasta ahora: *aún sin FIN*' -and $o -like '*(1) con permiso, entra sin aceptar nada (4-reconexion-con-grant): * (provisional)*') $o
    $v = Herramienta '-Accion fase -Fase 0-calibracion' 'repo'
    Comprobar 'fase repetida: no la marca' ($v.Codigo -eq 1 -and $v.Texto -like '*ya se usó*') $v.Texto
    # 3. «cerrar» con la ventana viva.
    $v = Herramienta '-Accion cerrar'
    Comprobar 'cerrar: la cierra y sale con 0' ($v.Codigo -eq 0 -and $v.Texto -like '*CIERRE: fase fin*FIN: errores anotados: 0*Cerrada. Registro: *') $v.Texto
    Comprobar 'cerrar: el proceso ya no está' ($p.WaitForExit(3000)) ''
}
finally { if (-not $p.HasExited) { $p.Kill() } }

# 4. «cerrar» con una ventana que murió sin escribir FIN.
$ultimo = (Get-Registros)[-1].FullName
$lineas = @(Get-Content -LiteralPath $ultimo -Encoding UTF8)
Remove-Item -LiteralPath $ultimo
$roto = Join-Path $base 'registro-20261212-000000.tsv'
[IO.File]::WriteAllText($roto, (($lineas[0..9] -join "`r`n") + "`r`n"), (New-Object System.Text.UTF8Encoding $true))
$v = Herramienta '-Accion cerrar'
Comprobar 'sin FIN: lo dice y no sale con 0' ($v.Codigo -eq 1 -and $v.Texto -like '*no escribió FIN*' -and $v.Texto -notlike '*Cerrada.*') $v.Texto

# 5. «cerrar» mientras la ventana aún está arrancando: espera a que se vaya.
Remove-Item -LiteralPath $roto, $fase -ErrorAction SilentlyContinue
$p = Start-Hijo 3000
try {
    $v = Herramienta '-Accion cerrar'
    Comprobar 'arrancando: espera a que salga' ($p.HasExited) "sigue viva · $($v.Texto)"
    Comprobar 'arrancando: no llega a abrir registro' ($v.Codigo -eq 1 -and $v.Texto -eq 'No hay registro.' -and (Get-Registros).Count -eq 0) $v.Texto
}
finally { if (-not $p.HasExited) { $p.Kill() } }

Remove-Item Env:\FINGIR_LUXY, Env:\FINGIR_SALTO, Env:\FINGIR_RAMA, Env:\FINGIR_CRD -ErrorAction SilentlyContinue
"Correctas: $($res.ok) · Fallos: $($res.fallos.Count)"
$res.fallos
exit $(if ($res.fallos.Count -eq 0) { 0 } else { 1 })

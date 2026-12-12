# Prueba la orden de arranque de prueba-decisiva.ps1 SIN abrir la ventana:
#  A. por Win32_Process.Create, con la misma consola oculta que «lanzar», con un
#     SHA-256 que no casa y con la llamada a la ventana cambiada por una salida:
#     el hijo debe salir con su aviso antes de compilar;
#  B. con el SHA-256 bueno y la llamada cambiada por una salida: compila desde los
#     bytes comprobados y sale sin crear nada;
#  C. como B, pero con un fase.txt ya escrito: sale con su aviso sin llegar a la ventana.
# También mira dónde escribiría la ventana, con -File y desde otra carpeta.
# Antes de lanzar cada una se comprueba que su orden ya no llama a la ventana: así
# no la abre aunque la herramienta lleve el hash aprobado.
$ErrorActionPreference = 'Stop'
$raiz = if ($PSScriptRoot) { $PSScriptRoot } else { (Get-Location).ProviderPath }
Set-Location -LiteralPath $raiz
$herramienta = Join-Path $raiz 'prueba-decisiva.ps1'
$carpeta = Join-Path $raiz 'salidas\prueba-arranque'
[void](New-Item -ItemType Directory -Force -Path $carpeta)
$errorArranque = Join-Path $carpeta 'arranque-error.txt'
$res = @{ ok = 0; fallos = (New-Object System.Collections.Generic.List[string]) }
function Comprobar([string]$nombre, [bool]$condicion, $detalle) {
    if ($condicion) { $res.ok++ } else { $res.fallos.Add("$nombre :: $detalle") }
}

$salida = @(powershell.exe -NoProfile -Command "& ([scriptblock]::Create([IO.File]::ReadAllText('$herramienta'))) -Accion orden -Carpeta '$carpeta'")
Comprobar 'orden válida' ($LASTEXITCODE -eq 0) ($salida -join ' | ')
$linea = $salida[0]
$inicio = $linea.IndexOf('-Command ' + [char]34)
$carga = $linea.Substring($inicio + 10, $linea.Length - $inicio - 11)
Comprobar 'carga sin comillas dobles' ($carga.IndexOf([char]34) -lt 0) ''
$bytes = [IO.File]::ReadAllBytes((Join-Path $raiz 'ventana-prueba-entrada.cs'))
$sha = [Security.Cryptography.SHA256]::Create()
$hash = [BitConverter]::ToString($sha.ComputeHash($bytes)).Replace('-', '')

# Con -File y desde otra carpeta: «datos», al lado del guion; o la relativa que se pase.
# «Orden válida» sólo sale bien escrito si el guion conserva su BOM.
Push-Location -LiteralPath $carpeta
$conFile = @(powershell.exe -NoProfile -ExecutionPolicy Bypass -File $herramienta -Accion orden) -join "`n"
$relativa = @(powershell.exe -NoProfile -ExecutionPolicy Bypass -File $herramienta -Accion orden -Carpeta otra) -join "`n"
Pop-Location
Comprobar 'con -File: escribe en datos, al lado del guion' ($conFile.Contains("('" + (Join-Path $raiz 'datos') + "')") -and $conFile -like '*Orden válida*') $conFile
Comprobar 'una -Carpeta relativa sale de donde se ejecuta' ($relativa.Contains("('" + (Join-Path $carpeta 'otra') + "')")) $relativa

# La llamada a la ventana y el hash que lleva la orden, sean los que sean.
$llamada = [regex]::Match($carga, 'exit \[LuxyPruebaEntrada\]::Ejecutar(SinGancho)?\(''[^'']*''\)').Value
$hashOrden = [regex]::Match($carga, "-ne '([^']*)'").Groups[1].Value
if ($llamada.Length -eq 0 -or $hashOrden.Length -eq 0) { throw 'No encuentro en la orden la llamada a la ventana o su hash: no se lanza nada.' }
Comprobar 'la orden llama a la ventana con el método elegido' ($llamada.Contains('::Ejecutar')) $llamada

# A. Por WMI, como «lanzar», con un hash que no casa y sin la llamada a la ventana.
$cargaA = $carga.Replace($llamada, 'exit 40').Replace("-ne '$hashOrden'", "-ne 'NO-CASA'")
$lineaA = $linea.Replace($carga, $cargaA)
if ($lineaA -match '::Ejecutar' -or $lineaA.Contains($hash) -or -not $lineaA.Contains("-ne 'NO-CASA'")) { throw 'A podría abrir la ventana: no se lanza.' }
$registrosAntes = @(Get-ChildItem -LiteralPath $carpeta -Filter 'registro-*.tsv' -ErrorAction SilentlyContinue).Count
Remove-Item -LiteralPath $errorArranque -ErrorAction SilentlyContinue
$arranque = New-CimInstance -ClassName Win32_ProcessStartup -ClientOnly -Property @{ ShowWindow = [uint16]0 }
$r = Invoke-CimMethod -ClassName Win32_Process -MethodName Create -Arguments @{
    CommandLine = $lineaA; CurrentDirectory = $carpeta; ProcessStartupInformation = $arranque }
Comprobar 'Win32_Process.Create' ($r.ReturnValue -eq 0) $r.ReturnValue
$reloj = [Diagnostics.Stopwatch]::StartNew()
while ($reloj.ElapsedMilliseconds -lt 30000 -and (Get-Process -Id $r.ProcessId -ErrorAction SilentlyContinue)) { Start-Sleep -Milliseconds 100 }
Comprobar 'el hijo ya ha salido' ($null -eq (Get-Process -Id $r.ProcessId -ErrorAction SilentlyContinue)) $r.ProcessId
$aviso = if (Test-Path -LiteralPath $errorArranque) { (Get-Content -LiteralPath $errorArranque -Encoding UTF8) -join ' ' } else { '(sin archivo)' }
Comprobar 'hash distinto: avisa y no compila' ($aviso -eq 'SHA-256 distinto del aprobado: no se compila') $aviso
$registrosDespues = @(Get-ChildItem -LiteralPath $carpeta -Filter 'registro-*.tsv' -ErrorAction SilentlyContinue).Count
Comprobar 'hash distinto: ningún registro nuevo' ($registrosDespues -eq $registrosAntes) "$registrosAntes antes, $registrosDespues después"
Remove-Item -LiteralPath $errorArranque -ErrorAction SilentlyContinue

# B. Hash bueno; en lugar de abrir la ventana, sale con 41 si el tipo compiló. El
# fase.txt que mira es uno de esta prueba, no el de la ventana.
$faseOrden = Join-Path $carpeta 'fase.txt'
$fasePrueba = Join-Path $carpeta 'fase-prueba.txt'
Comprobar 'la orden mira fase.txt antes de llamar a la ventana' ($carga.Contains("'$faseOrden'") -and $carga.IndexOf("'$faseOrden'") -lt $carga.IndexOf($llamada)) ''
Remove-Item -LiteralPath $fasePrueba -ErrorAction SilentlyContinue
$cargaB = $carga.Replace("-ne '$hashOrden'", "-ne '$hash'").Replace($llamada, 'exit $(if ([LuxyPruebaEntrada].GetMethod(''EjecutarSinGancho'')) { 41 } else { 40 })').Replace($faseOrden, $fasePrueba)
if ($cargaB -match '::Ejecutar' -or -not $cargaB.Contains("-ne '$hash'")) { throw 'B podría abrir la ventana: no se ejecuta.' }
powershell.exe -NoProfile -STA -Command $cargaB
Comprobar 'compila desde los bytes comprobados' ($LASTEXITCODE -eq 41) $LASTEXITCODE
Comprobar 'compilar no deja aviso' (-not (Test-Path -LiteralPath $errorArranque)) ''

# C. Ya se pidió cerrar: no se llega a la llamada.
[IO.File]::WriteAllText($fasePrueba, 'fin')
powershell.exe -NoProfile -STA -Command $cargaB
Comprobar 'con fase.txt ya escrito, sale con 9' ($LASTEXITCODE -eq 9) $LASTEXITCODE
$aviso = if (Test-Path -LiteralPath $errorArranque) { (Get-Content -LiteralPath $errorArranque -Encoding UTF8) -join ' ' } else { '(sin archivo)' }
Comprobar 'con fase.txt ya escrito, lo dice' ($aviso -eq 'Se pidió cerrar antes de abrirse: no se abre') $aviso
Remove-Item -LiteralPath $fasePrueba, $errorArranque -ErrorAction SilentlyContinue

"Correctas: $($res.ok) · Fallos: $($res.fallos.Count)"
$res.fallos
exit $(if ($res.fallos.Count -eq 0) { 0 } else { 1 })

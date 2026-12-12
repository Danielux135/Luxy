# Prueba definitiva de (b) con los ganchos REALES de la ventana de evidencia
# (WH_KEYBOARD_LL, WH_MOUSE_LL y el de primer plano): un hijo los instala,
# bombea mensajes para que nunca hagan esperar la entrada de nadie, y se le
# mata con TerminateProcess. El total de objetos USER de la sesión debe volver
# al de antes. Unos 5 s. No abre ventanas ni envía entrada.
#
# Tres cerrojos, como en prueba-decisiva.ps1:
#  - $ganchoAutorizadoPorDaniel: el sí de Daniel al gancho global;
#  - $hashAprobado: el hijo sólo compila los bytes cuyo SHA-256 aprobó Daniel, y
#    compila esos mismos bytes, sin volver a leer el archivo;
#  - $autorizadoPorDaniel: el sí de Daniel, delante del PC, a poner los ganchos AHORA.
# Dicho por Daniel en la sesión del sobremesa el 2026-12-11: «Sí, con gancho» y, tras
# preguntar qué era y leer la explicación, «Sí, lo mantengo». Vale para el sobremesa.
$ganchoAutorizadoPorDaniel = $true
$hashAprobado = 'PENDIENTE'     # el mismo que en prueba-decisiva.ps1
$autorizadoPorDaniel = $false
if (-not $ganchoAutorizadoPorDaniel) {
    'No se ejecuta: falta el sí de Daniel al gancho global.'
    exit 5
}
if ($hashAprobado -notmatch '^[0-9A-F]{64}$') {
    'No se ejecuta: falta el SHA-256 del .cs que apruebe Daniel.'
    exit 6
}
if (-not $autorizadoPorDaniel) {
    'No se ejecuta: falta el sí de Daniel, delante del PC, a poner los ganchos ahora.'
    exit 5
}
$ErrorActionPreference = 'Stop'
$raiz = if ($PSScriptRoot) { $PSScriptRoot } else { (Get-Location).ProviderPath }
Set-Location -LiteralPath $raiz
# Con un antitrampas en marcha no se ponen ganchos globales: la misma lista que el lanzador.
$nombres = @(Get-Content -LiteralPath (Join-Path $raiz 'antitrampas.txt') -Encoding UTF8 | Where-Object { $_ -ne '' })
$vigilan = @(Get-Process -ErrorAction SilentlyContinue | Where-Object { $nombres -contains $_.ProcessName } | ForEach-Object { $_.ProcessName } | Sort-Object -Unique)
if ($vigilan.Count -gt 0) {
    'No se ejecuta: hay un antitrampas en marcha (' + ($vigilan -join ', ') + '). Que Daniel cierre el juego y su cliente.'
    exit 7
}
$fuente = Join-Path $raiz 'ventana-prueba-entrada.cs'
$dir = Join-Path $raiz 'salidas\prueba-muerte-gancho-ll'
$hijo = Join-Path $dir 'hijo.ps1'
if (Test-Path -LiteralPath $dir) { Remove-Item -LiteralPath $dir -Recurse -Force }
New-Item -ItemType Directory -Path $dir | Out-Null

# El hijo: comprueba el SHA-256, compila esos bytes, instala los ganchos por
# reflexión (sin crear la ventana) y bombea mensajes hasta que lo matan; a los
# 20 s se va solo.
$textoHijo = @'
$ErrorActionPreference = 'Stop'
$salida = '<DIR>\hijo.txt'
try {
    $b = [IO.File]::ReadAllBytes('<FUENTE>')
    $sha = [Security.Cryptography.SHA256]::Create()
    if ([BitConverter]::ToString($sha.ComputeHash($b)).Replace('-', '') -ne '<HASH>') {
        [IO.File]::WriteAllText($salida, 'SHA-256 distinto del aprobado: no se compila')
        exit 6
    }
    Add-Type -AssemblyName System.Windows.Forms
    Add-Type -TypeDefinition ([Text.Encoding]::UTF8.GetString($b, 3, $b.Length - 3)) -ReferencedAssemblies System.Windows.Forms, System.Drawing
    Add-Type -TypeDefinition 'using System; using System.Runtime.InteropServices; public static class Propios { [DllImport("user32.dll")] static extern uint GetGuiResources(IntPtr p, uint t); [DllImport("kernel32.dll")] static extern IntPtr GetCurrentProcess(); public static uint Objetos() { return GetGuiResources(GetCurrentProcess(), 1); } }'
    $T = [LuxyPruebaEntrada]
    $F = [Reflection.BindingFlags]'NonPublic,Public,Static'
    $antes = [Propios]::Objetos()
    [void]$T.GetMethod('InstalarGanchos', $F).Invoke($null, @())
    $despues = [Propios]::Objetos()
    $estado = $T.GetField('estadoGanchos', $F).GetValue($null)
    [IO.File]::WriteAllText($salida, ('{0} {1} {2}|{3}' -f $antes, $despues, $PID, $estado))
}
catch {
    [IO.File]::WriteAllText($salida, ('ERROR ' + ($_ | Out-String)))
    exit 3
}
$reloj = [Diagnostics.Stopwatch]::StartNew()
while ($reloj.ElapsedMilliseconds -lt 20000) {
    [System.Windows.Forms.Application]::DoEvents()
    [System.Threading.Thread]::Sleep(5)
}
'@
$textoHijo = $textoHijo.Replace('<DIR>', $dir).Replace('<FUENTE>', $fuente).Replace('<HASH>', $hashAprobado)
[IO.File]::WriteAllText($hijo, $textoHijo, (New-Object System.Text.UTF8Encoding $true))

Add-Type -TypeDefinition @'
using System;
using System.Runtime.InteropServices;

public static class ObjetosGuiLL
{
    [DllImport("user32.dll")] static extern uint GetGuiResources(IntPtr proceso, uint tipo);
    public static uint Sesion() { return GetGuiResources(new IntPtr(-2), 1); }  // GR_GLOBAL, GR_USEROBJECTS
}
'@
function Mediana([int]$cuantas) {
    $v = New-Object System.Collections.Generic.List[uint32]
    for ($i = 0; $i -lt $cuantas; $i++) { $v.Add([ObjetosGuiLL]::Sesion()); Start-Sleep -Milliseconds 20 }
    $o = @($v | Sort-Object)
    return [int64]$o[[int][Math]::Floor($o.Count / 2)]
}

$salida = Join-Path $dir 'hijo.txt'
$antesSesion = Mediana 25
$p = Start-Process powershell.exe -PassThru -WindowStyle Hidden -ArgumentList '-NoProfile', '-STA', '-Command', "& ([scriptblock]::Create([IO.File]::ReadAllText('$hijo')))"
$reloj = [Diagnostics.Stopwatch]::StartNew()
while (-not (Test-Path -LiteralPath $salida) -and $reloj.ElapsedMilliseconds -lt 30000) { Start-Sleep -Milliseconds 100 }
Start-Sleep -Milliseconds 300
$texto = if (Test-Path -LiteralPath $salida) { [IO.File]::ReadAllText($salida) } else { 'SIN RESPUESTA' }
$conHijo = Mediana 25
try { $p.Kill() } catch { }
[void]$p.WaitForExit(10000)
Start-Sleep -Milliseconds 300
$despuesSesion = Mediana 25
"Hijo: $texto"
if ($texto.StartsWith('SHA-256 distinto')) { 'El .cs no es el aprobado: no se ha instalado ningún gancho.'; exit 6 }
if ($texto -notlike '*|teclado activo · ratón activo · primer plano activo*') { 'NO vale: el hijo no llegó a poner los tres ganchos, así que no se ha medido nada.'; exit 1 }
$resto = $despuesSesion - $antesSesion
"Sesión: $antesSesion antes, $conHijo con el hijo, $despuesSesion tras matarlo · resto frente a antes $resto"
if ($texto -match '^([0-9]+) ([0-9]+) ') {
    "Objetos USER del hijo: $($Matches[1]) antes de los ganchos, $($Matches[2]) con ellos (+$([int64]$Matches[2] - [int64]$Matches[1]))"
}
if ([Math]::Abs($resto) -le 1) { 'Los ganchos LL murieron con el proceso: el resto es 0, con ±1 de ruido.'; exit 0 }
'NO demostrado. +2 o +3 sería que los ganchos sobreviven, pero otro programa que abra o cierre una'
'ventana en esos 5 s también mueve el total: se repite antes de concluir nada.'
exit 1

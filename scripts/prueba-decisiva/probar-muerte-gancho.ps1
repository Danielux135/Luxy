# ¿Quita Windows los ganchos de un proceso que muere de golpe (TerminateProcess)?
#
# La documentación de SetWindowsHookEx no lo dice. Esta prueba lo mide sin
# instalar ningún gancho global: el hijo pone ganchos LOCALES de su propio hilo,
# que son el mismo tipo de objeto USER que un gancho de bajo nivel. Se cuenta
# el total de objetos USER de la sesión (GetGuiResources con GR_GLOBAL) antes
# del hijo, con el hijo vivo y tras matarlo. Si los ganchos sobrevivieran al
# proceso, el total quedaría N por encima del de antes.
# No abre ventanas, no envía entrada y no toca el foco.
$ErrorActionPreference = 'Stop'
$raiz = if ($PSScriptRoot) { $PSScriptRoot } else { (Get-Location).ProviderPath }
Set-Location -LiteralPath $raiz
$dir = Join-Path $raiz 'salidas\prueba-muerte-gancho'
$hijo = Join-Path $raiz 'hijo-ganchos-locales.ps1'
if (Test-Path -LiteralPath $dir) { Remove-Item -LiteralPath $dir -Recurse -Force }
New-Item -ItemType Directory -Path $dir | Out-Null

Add-Type -TypeDefinition @'
using System;
using System.Runtime.InteropServices;

public static class ObjetosGui
{
    [DllImport("user32.dll", SetLastError = true)] static extern uint GetGuiResources(IntPtr proceso, uint tipo);
    // GR_GLOBAL ((HANDLE)-2): todos los procesos de la sesión. 1 = GR_USEROBJECTS.
    public static uint Sesion() { return GetGuiResources(new IntPtr(-2), 1); }
}
'@

function Muestras([int]$cuantas) {
    $v = New-Object System.Collections.Generic.List[uint32]
    for ($i = 0; $i -lt $cuantas; $i++) { $v.Add([ObjetosGui]::Sesion()); Start-Sleep -Milliseconds 20 }
    return , $v
}
function Mediana($v) {
    $o = @($v | Sort-Object)
    return [int64]$o[[int][Math]::Floor($o.Count / 2)]
}

$res = @{ ok = 0; fallos = (New-Object System.Collections.Generic.List[string]) }
function Comprobar([string]$nombre, [bool]$condicion, $detalle) {
    if ($condicion) { $res.ok++ } else { $res.fallos.Add("$nombre :: $detalle") }
}

$ruido = Muestras 100
$minimo = ($ruido | Measure-Object -Minimum).Minimum
$maximo = ($ruido | Measure-Object -Maximum).Maximum
"Ruido del total de la sesión en 2 s: mínimo $minimo, máximo $maximo, valores distintos $(@($ruido | Sort-Object -Unique).Count)"
Comprobar 'GR_GLOBAL responde' ($minimo -gt 0) $minimo

foreach ($n in 0, 200, 200) {
    $salida = Join-Path $dir ('hijo-' + $n + '.txt')
    Remove-Item -LiteralPath $salida -ErrorAction SilentlyContinue
    $antesSesion = Mediana (Muestras 25)
    $comando = "& ([scriptblock]::Create([IO.File]::ReadAllText('$hijo'))) $n '$dir'"
    $p = Start-Process powershell.exe -PassThru -WindowStyle Hidden -ArgumentList '-NoProfile', '-Command', $comando
    $reloj = [Diagnostics.Stopwatch]::StartNew()
    while (-not (Test-Path -LiteralPath $salida) -and $reloj.ElapsedMilliseconds -lt 30000) { Start-Sleep -Milliseconds 100 }
    Start-Sleep -Milliseconds 300
    $texto = if (Test-Path -LiteralPath $salida) { [IO.File]::ReadAllText($salida) } else { 'SIN RESPUESTA' }
    if ($texto -notmatch '^[0-9]+ [0-9]+ [0-9]+ [0-9]+$') {
        Comprobar "hijo con n=$n respondió" $false $texto
        try { $p.Kill() } catch { }
        continue
    }
    $partes = $texto.Split(' ')
    $hijoAntes = [int64]$partes[0]; $instalados = [int64]$partes[1]; $hijoDespues = [int64]$partes[2]
    $conHijo = Mediana (Muestras 25)
    $p.Kill()
    [void]$p.WaitForExit(10000)
    Start-Sleep -Milliseconds 300
    $despuesSesion = Mediana (Muestras 25)
    $caida = $conHijo - $despuesSesion
    $resto = $despuesSesion - $antesSesion
    "n=$n · instalados $instalados · objetos USER del hijo: $hijoAntes antes, $hijoDespues con los ganchos · sesión: $antesSesion antes, $conHijo con el hijo, $despuesSesion tras matarlo · caída al matarlo $caida · resto frente a antes $resto"
    Comprobar "n=$n todos los ganchos instalados" ($instalados -eq $n) $instalados
    Comprobar "n=$n cada gancho cuenta como objeto USER del hijo" (($hijoDespues - $hijoAntes) -eq $n) ($hijoDespues - $hijoAntes)
    # El ruido de la sesión (otros programas) cabe de sobra en 20 objetos.
    Comprobar "n=$n al matarlo desaparecen sus objetos, ganchos incluidos" ([Math]::Abs($caida - $hijoDespues) -le 20) "caída $caida frente a $hijoDespues"
    Comprobar "n=$n no queda nada suyo en la sesión" ([Math]::Abs($resto) -le 20) "resto $resto"
    Comprobar "n=$n el proceso murió" ($p.HasExited) ''
}
''
"Correctas: $($res.ok) · Fallos: $($res.fallos.Count)"
$res.fallos
exit $(if ($res.fallos.Count -eq 0) { 0 } else { 1 })

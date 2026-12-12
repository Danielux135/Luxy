# Ganchos globales en vivo (pasivos, 1,5 s, sólo cuentan) y tope de la cola.
# No abre ninguna ventana ni envía entrada.
#
# La sección 1 pone los ganchos globales REALES sin comparar el SHA-256, sin pedir el sí de ese
# día y sin mirar el antitrampas: está apagada y no se enciende. Para ponerlos de verdad está
# probar-muerte-gancho-ll.ps1, que sí lleva los cerrojos. Las demás secciones no instalan nada.
$conGanchoReal = $false
$ErrorActionPreference = 'Stop'
$raiz = if ($PSScriptRoot) { $PSScriptRoot } else { (Get-Location).ProviderPath }
Set-Location -LiteralPath $raiz
$fuente = Join-Path $raiz 'ventana-prueba-entrada.cs'
$dir = Join-Path $raiz 'salidas\prueba-ganchos'
if (Test-Path -LiteralPath $dir) { Remove-Item -LiteralPath $dir -Recurse -Force }
New-Item -ItemType Directory -Path $dir | Out-Null

$res = @{ ok = 0; fallos = (New-Object System.Collections.Generic.List[string]) }
function Comprobar([string]$nombre, [bool]$condicion, $detalle) {
    if ($condicion) { $res.ok++ } else { $res.fallos.Add("$nombre :: $detalle") }
}
Add-Type -AssemblyName System.Windows.Forms
Add-Type -Path $fuente -ReferencedAssemblies System.Windows.Forms, System.Drawing
$T = [LuxyPruebaEntrada]
$F = [Reflection.BindingFlags]'NonPublic,Public,Static'
$FN = [Reflection.BindingFlags]'NonPublic'
$tContadores = $T.GetNestedType('Contadores', $FN)
function Preparar([string]$nombre, [object[]]$argumentos) {
    $metodo = $T.GetMethod($nombre, $F)
    if ($null -eq $argumentos) { $argumentos = @() }
    $parametros = $metodo.GetParameters()
    $valores = New-Object 'object[]' $parametros.Length
    for ($i = 0; $i -lt $parametros.Length; $i++) {
        $valor = $argumentos[$i]
        if ($null -ne $valor) { $valor = [System.Management.Automation.LanguagePrimitives]::ConvertTo($valor, $parametros[$i].ParameterType) }
        $valores[$i] = $valor
    }
    return @{ metodo = $metodo; valores = $valores }
}
function Llamar([string]$nombre, [object[]]$argumentos) {
    $p = Preparar $nombre $argumentos
    return $p.metodo.Invoke($null, $p.valores)
}
function Leer([string]$nombre) { return $T.GetField($nombre, $F).GetValue($null) }
function Cuenta([string]$contadores, [string]$categoria) {
    return (($tContadores.GetField($categoria).GetValue((Leer $contadores))) -join ',')
}

[void](Llamar 'AbrirRegistro' @($dir, 'PID prueba de ganchos'))
$ruta = Leer 'rutaRegistro'

# --- 1. ganchos en vivo, pasivos (sólo con $conGanchoReal) ---
if ($conGanchoReal) {
    [void](Llamar 'InstalarGanchos')
    $estado = Leer 'estadoGanchos'
    Comprobar 'gancho de teclado instalado' ((Leer 'ganchoTeclado') -ne [IntPtr]::Zero) $estado
    Comprobar 'gancho de ratón instalado' ((Leer 'ganchoRaton') -ne [IntPtr]::Zero) $estado
    Comprobar 'gancho de primer plano instalado' ((Leer 'ganchoPrimerPlano') -ne [IntPtr]::Zero) $estado
    $reloj = [Diagnostics.Stopwatch]::StartNew()
    while ($reloj.ElapsedMilliseconds -lt 1500) {
        [System.Windows.Forms.Application]::DoEvents()
        [System.Threading.Thread]::Sleep(5)
    }
    [void](Llamar 'VaciarGancho')
    [void](Llamar 'QuitarGanchos')
    Comprobar 'ganchos quitados' (((Leer 'ganchoTeclado') -eq [IntPtr]::Zero) -and ((Leer 'ganchoRaton') -eq [IntPtr]::Zero)) ''
    Comprobar 'sin errores dentro del gancho' ((Leer 'erroresGancho') -eq 0) (Leer 'ultimoErrorGancho')
    "Estado al instalar: $estado"
    "En 1,5 s el gancho contó (iny, física, otra, iny con extrainfo): cualquiera " + (Cuenta 'ganchoFase' 'Cualquiera') +
        " · movimientos " + (Cuenta 'ganchoFase' 'Movimientos') + " · teclas " + (Cuenta 'ganchoFase' 'Teclas')
}
else {
    'Sección 1 omitida: pone los ganchos globales reales sin los cerrojos. Para eso está probar-muerte-gancho-ll.ps1.'
    Comprobar 'ningún gancho instalado' (((Leer 'ganchoTeclado') -eq [IntPtr]::Zero) -and ((Leer 'ganchoRaton') -eq [IntPtr]::Zero) -and
        ((Leer 'ganchoPrimerPlano') -eq [IntPtr]::Zero)) ''
    # Lo que sigue llama a AnotarGancho a mano: se marca como si hubiera gancho
    # para que la pantalla y los resúmenes lo traten como medido.
    $T.GetField('ganchoInstalado', $F).SetValue($null, $true)
    $T.GetField('ganchosPuestos', $F).SetValue($null, $true)
}

# --- 2. tope de la cola ---
$inyectadasAntes = [int]((Cuenta 'ganchoFase' 'Movimientos').Split(',')[0])
$tick = [BitConverter]::ToUInt32([BitConverter]::GetBytes([Environment]::TickCount), 0)
$p = Preparar 'AnotarGancho' @($false, 0x200, $true, $false, $false, $tick, 0, 1, 2, 0)
$reloj = [Diagnostics.Stopwatch]::StartNew()
for ($i = 0; $i -lt 50001; $i++) { [void]$p.metodo.Invoke($null, $p.valores) }
"50001 llamadas a AnotarGancho en $($reloj.ElapsedMilliseconds) ms (con reflexión)"
Comprobar 'cola en el tope' ((Leer 'colaGancho').Count -eq 50000) (Leer 'colaGancho').Count
Comprobar 'una descartada' ((Leer 'descartadosGancho') -eq 1) (Leer 'descartadosGancho')
$movimientos = [int]((Cuenta 'ganchoFase' 'Movimientos').Split(',')[0])
Comprobar 'el contador cuenta también la descartada' (($movimientos - $inyectadasAntes) -eq 50001) $movimientos
$pasadas = New-Object System.Collections.Generic.List[long]
while ((Leer 'colaGancho').Count -gt 0) {
    $reloj = [Diagnostics.Stopwatch]::StartNew()
    [void](Llamar 'VaciarGancho')
    $pasadas.Add($reloj.ElapsedMilliseconds)
}
"Escribir 50000 filas: $($pasadas.Count) pasadas; la más lenta $(($pasadas | Measure-Object -Maximum).Maximum) ms; total $(($pasadas | Measure-Object -Sum).Sum) ms"
Comprobar 'lotes de 2000' ($pasadas.Count -eq 25) $pasadas.Count
Comprobar 'cada pasada muy por debajo de LowLevelHooksTimeout' ((($pasadas | Measure-Object -Maximum).Maximum) -lt 300) ($pasadas -join ',')
Comprobar 'cola vacía' ((Leer 'colaGancho').Count -eq 0) ''

# --- 3. disposición de las estructuras del gancho (lo que no ejercitó la entrada real) ---
$tTeclado = $T.GetNestedType('DatosTecladoLL', $FN)
$tRaton = $T.GetNestedType('DatosRatonLL', $FN)
$x64 = [IntPtr]::Size -eq 8
Comprobar 'KBDLLHOOKSTRUCT tamaño' ([Runtime.InteropServices.Marshal]::SizeOf([Type]$tTeclado) -eq $(if ($x64) { 24 } else { 20 })) ([Runtime.InteropServices.Marshal]::SizeOf([Type]$tTeclado))
Comprobar 'KBDLLHOOKSTRUCT flags en 8' ([int][Runtime.InteropServices.Marshal]::OffsetOf($tTeclado, 'Flags') -eq 8) ''
Comprobar 'KBDLLHOOKSTRUCT time en 12' ([int][Runtime.InteropServices.Marshal]::OffsetOf($tTeclado, 'Time') -eq 12) ''
Comprobar 'KBDLLHOOKSTRUCT extra en 16' ([int][Runtime.InteropServices.Marshal]::OffsetOf($tTeclado, 'Extra') -eq 16) ''
Comprobar 'MSLLHOOKSTRUCT tamaño' ([Runtime.InteropServices.Marshal]::SizeOf([Type]$tRaton) -eq $(if ($x64) { 32 } else { 24 })) ([Runtime.InteropServices.Marshal]::SizeOf([Type]$tRaton))
Comprobar 'MSLLHOOKSTRUCT mouseData en 8' ([int][Runtime.InteropServices.Marshal]::OffsetOf($tRaton, 'Datos') -eq 8) ''
Comprobar 'MSLLHOOKSTRUCT flags en 12' ([int][Runtime.InteropServices.Marshal]::OffsetOf($tRaton, 'Flags') -eq 12) ''
Comprobar 'MSLLHOOKSTRUCT time en 16' ([int][Runtime.InteropServices.Marshal]::OffsetOf($tRaton, 'Time') -eq 16) ''
Comprobar 'MSLLHOOKSTRUCT extra' ([int][Runtime.InteropServices.Marshal]::OffsetOf($tRaton, 'Extra') -eq $(if ($x64) { 24 } else { 20 })) ''
# Lectura de una estructura de ratón escrita a mano en memoria, como la que da Windows.
$m = [Runtime.InteropServices.Marshal]::AllocHGlobal(32)
try {
    [Runtime.InteropServices.Marshal]::WriteInt32($m, 0, -5)
    [Runtime.InteropServices.Marshal]::WriteInt32($m, 4, 700)
    [Runtime.InteropServices.Marshal]::WriteInt32($m, 8, [BitConverter]::ToInt32([BitConverter]::GetBytes([Convert]::ToUInt32('FF880000', 16)), 0))
    [Runtime.InteropServices.Marshal]::WriteInt32($m, 12, 3)
    [Runtime.InteropServices.Marshal]::WriteInt32($m, 16, 123456)
    [Runtime.InteropServices.Marshal]::WriteIntPtr($m, $(if ($x64) { 24 } else { 20 }), [IntPtr]42)
    $d = [Runtime.InteropServices.Marshal]::PtrToStructure($m, [Type]$tRaton)
    Comprobar 'PtrToStructure ratón' (($tRaton.GetField('X').GetValue($d) -eq -5) -and ($tRaton.GetField('Y').GetValue($d) -eq 700) -and
        ($tRaton.GetField('Flags').GetValue($d) -eq 3) -and ($tRaton.GetField('Time').GetValue($d) -eq 123456) -and
        ($tRaton.GetField('Extra').GetValue($d) -eq [IntPtr]42)) ''
}
finally { [Runtime.InteropServices.Marshal]::FreeHGlobal($m) }
$estadoTexto = Llamar 'EstadoGancho'
Comprobar 'la pantalla avisa del descarte' ($estadoTexto -like '*1 inyectadas sin fila por el tope*') $estadoTexto
[void](Llamar 'Cerrar')

$filasGancho = @(Select-String -LiteralPath $ruta -SimpleMatch -Pattern "`tgancho`t").Count
Comprobar 'filas del gancho escritas' ($filasGancho -ge 50000) $filasGancho
$aviso = Select-String -LiteralPath $ruta -SimpleMatch -Pattern '1 entradas inyectadas sin fila por el tope de 50000'
Comprobar 'fila ERROR del descarte' ($null -ne $aviso) ''
"Tamaño del registro: {0:N0} bytes" -f (Get-Item -LiteralPath $ruta).Length
Select-String -LiteralPath $ruta -SimpleMatch -Pattern "`tGANCHOS`t", "`tPRIMER-PLANO`t" | ForEach-Object { $_.Line }
''
"Correctas: $($res.ok) · Fallos: $($res.fallos.Count)"
$res.fallos
exit $(if ($res.fallos.Count -eq 0) { 0 } else { 1 })

# Pruebas de la ventana de evidencia SIN abrir ninguna ventana ni enviar entrada:
# se llama por reflexión a sus funciones con eventos sintéticos y se lee el TSV.
$ErrorActionPreference = 'Stop'
$raiz = if ($PSScriptRoot) { $PSScriptRoot } else { (Get-Location).ProviderPath }
Set-Location -LiteralPath $raiz
$fuente = Join-Path $raiz 'ventana-prueba-entrada.cs'
$dir = Join-Path $raiz 'salidas\prueba-ventana'
if (Test-Path -LiteralPath $dir) { Remove-Item -LiteralPath $dir -Recurse -Force }
New-Item -ItemType Directory -Path $dir | Out-Null

$res = @{ ok = 0; fallos = (New-Object System.Collections.Generic.List[string]) }
function Comprobar([string]$nombre, [bool]$condicion, $detalle) {
    if ($condicion) { $res.ok++ } else { $res.fallos.Add("$nombre :: $detalle") }
}

Add-Type -Path $fuente -ReferencedAssemblies System.Windows.Forms, System.Drawing
$T = [LuxyPruebaEntrada]
$F = [Reflection.BindingFlags]'NonPublic,Public,Static'
$FN = [Reflection.BindingFlags]'NonPublic'
function Llamar([string]$nombre, [object[]]$argumentos) {
    $metodo = $T.GetMethod($nombre, $F)
    if ($null -eq $metodo) { throw "No existe el método $nombre" }
    if ($null -eq $argumentos) { $argumentos = @() }
    $parametros = $metodo.GetParameters()
    if ($argumentos.Count -ne $parametros.Length) { throw "$nombre espera $($parametros.Length) argumentos y recibe $($argumentos.Count)" }
    # Invoke no desenvuelve los PSObject de dentro del array: se convierte cada uno al tipo del parámetro.
    $valores = New-Object 'object[]' $parametros.Length
    for ($i = 0; $i -lt $parametros.Length; $i++) {
        $valor = $argumentos[$i]
        if ($null -ne $valor) { $valor = [System.Management.Automation.LanguagePrimitives]::ConvertTo($valor, $parametros[$i].ParameterType) }
        $valores[$i] = $valor
    }
    try { return $metodo.Invoke($null, $valores) }
    catch { throw "Falló $nombre : $($_.Exception.InnerException)" }
}
function Leer([string]$nombre) { return $T.GetField($nombre, $F).GetValue($null) }
$tEvento = $T.GetNestedType('Evento', $FN)
$tLectura = $T.GetNestedType('Lectura', $FN)
$tContadores = $T.GetNestedType('Contadores', $FN)
function Tick { return [BitConverter]::ToUInt32([BitConverter]::GetBytes([Environment]::TickCount), 0) }
function NuevaLectura([bool]$ok, [uint32]$dispositivo, [uint32]$origen) {
    $l = [Activator]::CreateInstance($tLectura, $true)
    $tLectura.GetField('Ok').SetValue($l, $ok)
    $tLectura.GetField('Dispositivo').SetValue($l, $dispositivo)
    $tLectura.GetField('Origen').SetValue($l, $origen)
    return $l
}
function NuevoEvento([int]$msg, [long]$hwnd, [long]$w, [long]$l, $bucle, $despacho, [uint32]$enviado, [long]$extra, [string]$control, [bool]$propagado) {
    $e = [Activator]::CreateInstance($tEvento, $true)
    $tEvento.GetField('Msg').SetValue($e, $msg)
    $tEvento.GetField('Hwnd').SetValue($e, [IntPtr]$hwnd)
    $tEvento.GetField('W').SetValue($e, [IntPtr]$w)
    $tEvento.GetField('L').SetValue($e, [IntPtr]$l)
    $tEvento.GetField('Utc').SetValue($e, [DateTime]::UtcNow)
    $tEvento.GetField('Ms').SetValue($e, [long]0)
    $tEvento.GetField('Tick').SetValue($e, (Tick))
    $tEvento.GetField('Extra').SetValue($e, $extra)
    $tEvento.GetField('Bucle').SetValue($e, $bucle)
    $tEvento.GetField('Despacho').SetValue($e, $despacho)
    $tEvento.GetField('Enviado').SetValue($e, $enviado)
    $tEvento.GetField('Control').SetValue($e, $control)
    $tEvento.GetField('Propagado').SetValue($e, $propagado)
    return $e
}
function Cuenta([string]$contadores, [string]$categoria) {
    $c = Leer $contadores
    return (($tContadores.GetField($categoria).GetValue($c)) -join ',')
}
function Registrar($evento) { [void](Llamar 'Registrar' @($evento)) }
function Gancho([bool]$teclado, [int]$msg, [bool]$inyectada, [bool]$baja, [bool]$texto, [long]$extra, [int]$x, [int]$y, [uint32]$datos) {
    [void](Llamar 'AnotarGancho' @($teclado, $msg, $inyectada, $baja, $texto, (Tick), $extra, $x, $y, $datos))
}

# --- funciones puras ---
Comprobar 'Indice sin lectura' ((Llamar 'Indice' @($null, [uint32]0, [long]0)) -eq 2) ''
Comprobar 'Indice inyectada' ((Llamar 'Indice' @((NuevaLectura $true 1 2), [uint32]0, [long]0)) -eq 0) ''
Comprobar 'Indice inyectada extra' ((Llamar 'Indice' @((NuevaLectura $true 1 2), [uint32]0, [long]5)) -eq 3) ''
Comprobar 'Indice hardware' ((Llamar 'Indice' @((NuevaLectura $true 1 1), [uint32]0, [long]0)) -eq 1) ''
Comprobar 'Indice enviada' ((Llamar 'Indice' @((NuevaLectura $true 1 2), [uint32]1, [long]0)) -eq 2) ''
Comprobar 'Indice sistema' ((Llamar 'Indice' @((NuevaLectura $true 1 4), [uint32]0, [long]0)) -eq 2) ''
Comprobar 'Indice error' ((Llamar 'Indice' @((NuevaLectura $false 0 0), [uint32]0, [long]0)) -eq 2) ''
$largo = ('x' * 199) + [char]0xD83D + [char]0xDE00 + 'y'
$recorte = Llamar 'Recortar' @($largo, 200)
Comprobar 'Recortar no parte el par suplente' (($recorte.Length -eq 200) -and ($recorte[198] -eq 'x') -and ($recorte[199] -eq [char]0x2026)) $recorte.Length
Comprobar 'Recortar corto intacto' ((Llamar 'Recortar' @('abc', 200)) -eq 'abc') ''
$escapado = Llamar 'Escapar' @("a`tb`r`nc\d" + [char]1)
Comprobar 'Escapar' ($escapado -eq 'a\tb\r\nc\\d\x01') $escapado
$escapadoComilla = Llamar 'Escapar' @('"k3' + [char]34 + 'x')
Comprobar 'Escapar comilla doble' ($escapadoComilla -eq '\x22k3\x22x') $escapadoComilla
$celda = Llamar 'Celda' @(' "a' + "`t" + 'b"')
Comprobar 'Celda sin comillas ni tabuladores' ($celda -eq ' \x22a b\x22') $celda
Comprobar 'Celda sin comilla intacta' ((Llamar 'Celda' @('abc')) -eq 'abc') ''
# Ahora(): hora precisa, cerca de UtcNow y con más de un valor por milisegundo.
$horas = New-Object System.Collections.Generic.List[DateTime]
for ($i = 0; $i -lt 2000; $i++) { $horas.Add((Llamar 'Ahora')) }
$distintas = @($horas | Sort-Object -Unique).Count
$lapso = ($horas[$horas.Count - 1] - $horas[0]).TotalMilliseconds
Comprobar 'Ahora es precisa' ($distintas -gt [Math]::Max(10, $lapso * 2)) "$distintas valores distintos en $lapso ms"
Comprobar 'Ahora cerca de UtcNow' ([Math]::Abs(((Llamar 'Ahora') - [DateTime]::UtcNow).TotalMilliseconds) -lt 50) ''
$plano = Llamar 'Plano' @("a`tb`r`nc" + [char]0x7F + 'z')
Comprobar 'Plano' ($plano -eq 'a b  c z') $plano
Comprobar 'Caracter a' ((Llamar 'Caracter' @([long]0x61)) -eq ('U+0061 ' + [char]0xAB + 'a' + [char]0xBB)) ''
Comprobar 'Caracter control' ((Llamar 'Caracter' @([long]0x0D)) -eq 'U+000D') ''
Comprobar 'NombreMensaje movimiento' ((Llamar 'NombreMensaje' @(0x200)) -eq 'WM_MOUSEMOVE') ''
Comprobar 'NombreMensaje NC movimiento' ((Llamar 'NombreMensaje' @(0xA0)) -eq 'WM_NCMOUSEMOVE') ''
Comprobar 'EsTexto VK_PACKET' ((Llamar 'EsTexto' @(0x100, [IntPtr]0xE7))) ''
Comprobar 'EsTexto otra tecla' (-not (Llamar 'EsTexto' @(0x100, [IntPtr]0x41))) ''
Comprobar 'EsEntrada movimiento' ((Llamar 'EsEntrada' @(0x200))) ''
Comprobar 'EsClic no cuenta soltar' (-not (Llamar 'EsClic' @(0x202))) ''

# --- registro: cabecera, eventos de ventana y del gancho ---
[void](Llamar 'AbrirRegistro' @($dir, ('PID prueba ' + [char]0xB7 + ' integridad de prueba')))
$ruta = Leer 'rutaRegistro'
$tickRef = Leer 'tickReferencia'
$utcRef = Leer 'utcReferencia'
$conv = Llamar 'UtcDeTick' @([uint32]($tickRef + 1000))
Comprobar 'UtcDeTick +1000 ms' ([Math]::Abs(($conv - $utcRef).TotalMilliseconds - 1000) -lt 0.5) ($conv - $utcRef)
$antes = Llamar 'UtcDeTick' @([uint32]($tickRef - 500))
Comprobar 'UtcDeTick antes de la referencia' ([Math]::Abs(($antes - $utcRef).TotalMilliseconds + 500) -lt 0.5) ($antes - $utcRef)

$h = [long]0x1234
$z = [long]0x5678
Registrar (NuevoEvento 0x100 $h 0xE7 0x00610001 (NuevaLectura $true 1 2) (NuevaLectura $true 1 2) 0 0 'texto' $false)  # 1 KD VK_PACKET iny
Registrar (NuevoEvento 0x102 $h 0x61 0x00610001 (NuevaLectura $true 0 0) (NuevaLectura $true 0 0) 0 0 'texto' $false)  # 2 CHAR origen 0: hereda
Registrar (NuevoEvento 0x101 $h 0xE7 0x40610001 (NuevaLectura $true 1 2) (NuevaLectura $true 1 2) 0 0 'texto' $false)  # 3 KU iny
Registrar (NuevoEvento 0x102 $h 0x62 0x00620001 (NuevaLectura $true 0 0) (NuevaLectura $true 0 0) 0 0 'texto' $false)  # 4 CHAR suelto: otra
Registrar (NuevoEvento 0x201 $z 1 0x00140010 (NuevaLectura $true 2 2) (NuevaLectura $true 2 2) 0 5 'zona' $false)       # 5 clic iny extra 5
Registrar (NuevoEvento 0x204 $z 2 0x00140010 (NuevaLectura $true 2 2) (NuevaLectura $true 2 1) 0 0 'zona' $false)       # 6 discrepancia
Registrar (NuevoEvento 0x20A ([long]0x9999) (-7864320) 0x01000100 $null (NuevaLectura $true 2 2) 0 0 'ventana' $true)       # 7 rueda propagada
Registrar (NuevoEvento 0x20A $z (-7864320) 0x01000100 (NuevaLectura $true 2 2) (NuevaLectura $true 2 2) 0 0 'zona' $false) # 8 rueda iny
Registrar (NuevoEvento 0x200 $z 0 0x00140010 (NuevaLectura $true 2 1) (NuevaLectura $true 2 1) 0 0 'zona' $false)       # 9 movimiento físico
Registrar (NuevoEvento 0x200 $z 0 0x00150011 (NuevaLectura $true 2 2) (NuevaLectura $true 2 2) 0 0 'zona' $false)       # 10 movimiento iny
Registrar (NuevoEvento 0x100 $h 0x41 0x001E0001 $null (NuevaLectura $true 0 0) 1 0 'texto' $false)                    # 11 tecla por SendMessage
Registrar (NuevoEvento 0x100 $h 0x41 0x001E0001 (NuevaLectura $true 1 1) (NuevaLectura $true 1 1) 0 0 'texto' $false)  # 12 tecla física
Registrar (NuevoEvento 0x102 $h 0x61 0x001E0001 (NuevaLectura $true 1 1) (NuevaLectura $true 1 1) 0 0 'texto' $false)  # 13 carácter físico

Comprobar 'ventana cualquiera' ((Cuenta 'ventanaFase' 'Cualquiera') -eq '6,3,2,1') (Cuenta 'ventanaFase' 'Cualquiera')
Comprobar 'ventana clics' ((Cuenta 'ventanaFase' 'Clics') -eq '1,0,0,1') (Cuenta 'ventanaFase' 'Clics')
Comprobar 'ventana teclas' ((Cuenta 'ventanaFase' 'Teclas') -eq '1,1,1,0') (Cuenta 'ventanaFase' 'Teclas')
Comprobar 'ventana texto' ((Cuenta 'ventanaFase' 'Texto') -eq '1,0,0,0') (Cuenta 'ventanaFase' 'Texto')
Comprobar 'ventana caracteres' ((Cuenta 'ventanaFase' 'Caracteres') -eq '1,1,1,0') (Cuenta 'ventanaFase' 'Caracteres')
Comprobar 'ventana rueda sin la copia' ((Cuenta 'ventanaFase' 'Rueda') -eq '1,0,0,0') (Cuenta 'ventanaFase' 'Rueda')
Comprobar 'ventana movimientos' ((Cuenta 'ventanaFase' 'Movimientos') -eq '1,1,0,0') (Cuenta 'ventanaFase' 'Movimientos')
Comprobar 'ventana discrepancias' (($tContadores.GetField('Discrepancias').GetValue((Leer 'ventanaFase'))) -eq 1) ''

# Sin gancho instalado, sus ceros no son ceros: se dice «no medido».
$noMedido = Llamar 'ResumenGancho' @((Leer 'ganchoFase'), $true)
Comprobar 'sin gancho: NO MEDIDO' ($noMedido -eq 'gancho global: NO MEDIDO (sin instalar)') $noMedido
Comprobar 'sin gancho: tabla sin ceros del gancho' ((Llamar 'Tabla') -like '*gancho no medido*') ''
Comprobar 'sin gancho: estado en pantalla' ((Llamar 'EstadoGancho') -eq 'Gancho global: sin instalar') (Llamar 'EstadoGancho')
$T.GetField('ganchoInstalado', $F).SetValue($null, $true)  # como si InstalarGanchos los hubiera puesto
$T.GetField('ganchosPuestos', $F).SetValue($null, $true)

Gancho $true 0x100 $true $false $true 0 0 0 0      # tecla VK_PACKET inyectada
Gancho $true 0x101 $true $false $true 0 0 0 0      # soltarla
Gancho $false 0x201 $true $false $false 7 100 200 0   # clic inyectado con extrainfo 7
Gancho $false 0x200 $false $false $false 0 1 2 0    # movimiento físico
Gancho $true 0x100 $false $false $false 0 0 0 0     # tecla física
Gancho $false 0x20A $true $true $false 0 5 6 ([Convert]::ToUInt32('FF880000', 16))  # rueda inyectada desde integridad baja
Comprobar 'gancho cola' ((Leer 'colaGancho').Count -eq 4) (Leer 'colaGancho').Count
Comprobar 'gancho cualquiera' ((Cuenta 'ganchoFase' 'Cualquiera') -eq '3,2,0,1') (Cuenta 'ganchoFase' 'Cualquiera')
Comprobar 'gancho teclas' ((Cuenta 'ganchoFase' 'Teclas') -eq '1,1,0,0') (Cuenta 'ganchoFase' 'Teclas')
Comprobar 'gancho texto' ((Cuenta 'ganchoFase' 'Texto') -eq '1,0,0,0') (Cuenta 'ganchoFase' 'Texto')
Comprobar 'gancho clics' ((Cuenta 'ganchoFase' 'Clics') -eq '0,0,0,1') (Cuenta 'ganchoFase' 'Clics')
Comprobar 'gancho movimientos' ((Cuenta 'ganchoFase' 'Movimientos') -eq '0,1,0,0') (Cuenta 'ganchoFase' 'Movimientos')
Comprobar 'gancho rueda' ((Cuenta 'ganchoFase' 'Rueda') -eq '1,0,0,0') (Cuenta 'ganchoFase' 'Rueda')
[void](Llamar 'VaciarGancho')
Comprobar 'gancho cola vacía' ((Leer 'colaGancho').Count -eq 0) ''
$enPantalla = Llamar 'EstadoGancho'
Comprobar 'pantalla: de lo físico, sólo sí o no' ($enPantalla -like ('*' + [Environment]::NewLine + 'Física vista en esta fase: teclado sí · ratón sí · última inyectada ??:??:??.???')) $enPantalla
$tabla = Llamar 'Tabla'
$lineasTabla = @($tabla -split [Environment]::NewLine)
Comprobar 'tabla: cabecera sin columna física' ($lineasTabla[0] -eq 'esta fase           ventana iny    hw  otra    gancho iny') $lineasTabla[0]
Comprobar 'tabla: la palabra física no sale' ($tabla -notlike '*física*') $tabla
Comprobar 'tabla: cuenta las inyectadas del gancho' ($lineasTabla[1] -eq 'cualquiera                    7     3     2             4') $lineasTabla[1]
$vidaTeclado = Llamar 'Vida' @('teclado', 0)
Comprobar 'vida de teclado en UTC' ($vidaTeclado -like ' · teclado: inyectada primera 20*Z, última 20*Z; física primera 20*Z, última 20*Z') $vidaTeclado

# --- primer plano ---
$fg = Llamar 'GetForegroundWindow'
[void](Llamar 'RevisarPrimerPlano' @($fg, (Tick), 'prueba'))
[void](Llamar 'RevisarPrimerPlano' @($fg, (Tick), 'prueba repetida'))
Comprobar 'primer plano sin repetir' ((Leer 'cambiosPrimerPlano') -eq 1) (Leer 'cambiosPrimerPlano')
$descripcion = Leer 'textoPrimerPlano'
Comprobar 'primer plano describe otra ventana' ($descripcion -like 'otra ventana · proceso *') $descripcion
Comprobar 'primer plano ninguna' ((Llamar 'DescribirVentana' @([IntPtr]::Zero)) -eq 'ninguna') ''

# --- fases ---
$rutaFase = Join-Path $dir 'fase.txt'
[IO.File]::WriteAllText($rutaFase, '1-prueba-a')
[void](Llamar 'LeerFase' @($false))
Comprobar 'fase leída' ((Leer 'fase') -eq '1-prueba-a') (Leer 'fase')
Comprobar 'contadores de fase a cero' ((Cuenta 'ventanaFase' 'Cualquiera') -eq '0,0,0,0') (Cuenta 'ventanaFase' 'Cualquiera')
Comprobar 'gancho de fase a cero' ((Cuenta 'ganchoFase' 'Cualquiera') -eq '0,0,0,0') (Cuenta 'ganchoFase' 'Cualquiera')
Comprobar 'total conservado' ((Cuenta 'ventanaTotal' 'Cualquiera') -eq '6,3,2,1') (Cuenta 'ventanaTotal' 'Cualquiera')
$vidaFase = Leer 'ultimaFisicaFase'
Comprobar 'vida de fase a cero' (($vidaFase[0] -eq [DateTime]::MinValue) -and ($vidaFase[1] -eq [DateTime]::MinValue)) ''
Registrar (NuevoEvento 0x100 $h 0xE7 0x00610001 (NuevaLectura $true 1 2) (NuevaLectura $true 1 2) 0 0 'texto' $false)  # 14 en la fase 1
Gancho $false 0x200 $false $false $false 0 1 2 0    # en la fase 1 sólo hay ratón físico
# El cuadro empieza por comilla: su fila TEXTO no debe tragarse la fase siguiente al leerla con Import-Csv.
Add-Type -AssemblyName System.Windows.Forms
$cuadroPrueba = New-Object System.Windows.Forms.TextBox
$cuadroPrueba.Text = [string][char]34 + 'k3x9'
$T.GetField('cuadro', $F).SetValue($null, $cuadroPrueba)
[void](Llamar 'LeerFase' @($false))
[IO.File]::WriteAllText($rutaFase, '2-revocación')
[void](Llamar 'LeerFase' @($false))
Comprobar 'fase con tilde sin BOM' ((Leer 'fase') -eq '2-revocación') (Leer 'fase')
Gancho $true 0x100 $true $false $true 0 0 0 0      # inyectada en la fase 2, detrás de la fila TEXTO con comilla
Set-Content -LiteralPath $rutaFase -Value '3-con-bom' -Encoding UTF8
[void](Llamar 'LeerFase' @($false))
Comprobar 'fase con BOM' ((Leer 'fase') -eq '3-con-bom') (Leer 'fase')
[IO.File]::WriteAllText($rutaFase, '   ')
[void](Llamar 'LeerFase' @($false))
Comprobar 'fase vacía se ignora' ((Leer 'fase') -eq '3-con-bom') (Leer 'fase')
# Con Alt o F10 el gancho recibe WM_SYSKEY*: la fila no puede delatarlo. De un movimiento, no se dice dónde.
Gancho $true 0x104 $true $false $false 0 0 0 0
Gancho $true 0x105 $true $false $false 0 0 0 0
Gancho $false 0x200 $true $false $false 0 1234 567 0
# «fin» sin ventana (como aquí) no cierra nada ni falla.
[IO.File]::WriteAllText($rutaFase, 'fin')
[void](Llamar 'LeerFase' @($false))
Comprobar 'fase fin sin ventana' ((Leer 'fase') -eq 'fin') (Leer 'fase')

# Caducidad: se simula que la ventana lleva abierta más de CADUCIDAD_MS. Cerrarse sola,
# que necesita la ventana, lo prueba probar-ventana-oculta.ps1.
$caducidad = [long]$T.GetField('CADUCIDAD_MS', $F).GetValue($null)
Comprobar 'el plazo son 120 min' ($caducidad -eq 7200000) $caducidad
$reloj = Leer 'reloj'
[void](Llamar 'RevisarCaducidad')
Comprobar 'recién abierta no caduca' ((-not (Leer 'caducada')) -and (Leer 'ganchosPuestos')) (Leer 'estadoGanchos')
$T.GetField('abiertaDesdeMs', $F).SetValue($null, [long]($reloj.ElapsedMilliseconds - $caducidad + 60000))
[void](Llamar 'RevisarCaducidad')
Comprobar 'antes del plazo no caduca' ((-not (Leer 'caducada')) -and (Leer 'ganchosPuestos')) (Leer 'estadoGanchos')
$T.GetField('abiertaDesdeMs', $F).SetValue($null, [long]($reloj.ElapsedMilliseconds - $caducidad - 10))
[void](Llamar 'RevisarCaducidad')
Comprobar 'caducidad retira el gancho' ((Leer 'estadoGanchos') -like 'retirado por caducidad a los 120 min de abrirse, a las *') (Leer 'estadoGanchos')
Comprobar 'caducidad: ya no hay ganchos puestos' ((Leer 'caducada') -and -not (Leer 'ganchosPuestos')) ''
[void](Llamar 'RevisarCaducidad')   # la segunda vez no repite la fila
$estadoCaducado = Leer 'estadoGanchos'
[void](Llamar 'QuitarGanchos')
Comprobar 'quitar sin ganchos puestos no cambia el estado' ((Leer 'estadoGanchos') -eq $estadoCaducado) (Leer 'estadoGanchos')
$tablaCaducada = @((Llamar 'Tabla') -split [Environment]::NewLine)
Comprobar 'tabla sin gancho puesto: guion, no cero' (($tablaCaducada[1] -match ' -$') -and (($tablaCaducada -join ' ') -like '* · gancho ya quitado *')) ($tablaCaducada -join ' | ')

# Más de un lote en la cola al cerrar: todas dejan fila.
for ($i = 0; $i -lt 4500; $i++) { Gancho $false 0x200 $true $false $false 0 $i 0 0 }
Comprobar 'cola de más de dos lotes antes de cerrar' ((Leer 'colaGancho').Count -eq 4500) (Leer 'colaGancho').Count
$estado = Llamar 'EstadoGancho'
[void](Llamar 'Cerrar')
Comprobar 'cerrado' ((Leer 'cerrado') -eq $true) ''
[void](Llamar 'Cerrar')  # la segunda vez no hace nada

# --- lectura del TSV como lo leería quien analice ---
$bytes = [IO.File]::ReadAllBytes($ruta)
Comprobar 'TSV con BOM' (($bytes[0] -eq 0xEF) -and ($bytes[1] -eq 0xBB) -and ($bytes[2] -eq 0xBF)) ''
$lineas = [IO.File]::ReadAllLines($ruta, [Text.Encoding]::UTF8)
$esperada = @('secuencia', 'utc', 'local', 'ms', 'tick', 'utc_evento', 'fase', 'fuente', 'control', 'mensaje', 'detalle',
    'dispositivo', 'origen', 'origen_bucle', 'origen_despacho', 'sendmessage', 'extrainfo', 'nota') -join "`t"
Comprobar 'cabecera primero' ($lineas[0] -eq $esperada) $lineas[0]
$anchos = $lineas | ForEach-Object { ($_ -split "`t").Count } | Sort-Object -Unique
Comprobar '18 columnas en todas las filas' (($anchos -join ',') -eq '18') ($anchos -join ',')
Comprobar 'ninguna celda con comilla doble' (@($lineas | Where-Object { $_.IndexOf([char]34) -ge 0 }).Count -eq 0) ''
$filas = @(Import-Csv -LiteralPath $ruta -Delimiter "`t")
Comprobar 'Import-Csv sin -Encoding: columnas' ($filas[0].PSObject.Properties.Name[0] -eq 'secuencia') $filas[0].PSObject.Properties.Name[0]
Comprobar 'Import-Csv: filas' ($filas.Count -eq ($lineas.Count - 1)) "$($filas.Count) / $($lineas.Count - 1)"
$filasPorLinea = @(Get-Content -LiteralPath $ruta -Encoding UTF8 | ConvertFrom-Csv -Delimiter "`t")
Comprobar 'línea a línea: mismas filas' ($filasPorLinea.Count -eq $filas.Count) "$($filasPorLinea.Count) / $($filas.Count)"
$inyFase2 = @($filas | Where-Object { $_.fase -eq '2-revocación' -and $_.origen -eq 'INYECTADA' })
Comprobar 'la fila TEXTO con comilla no se traga la fase siguiente' ($inyFase2.Count -eq 1) $inyFase2.Count
$textoComilla = $filas | Where-Object { $_.mensaje -eq 'TEXTO' -and $_.fase -eq '1-prueba-a' }
Comprobar 'TEXTO con la comilla escapada' ($textoComilla.detalle -eq '\x22k3x9') $textoComilla.detalle
$secuencias = $filas | ForEach-Object { [int]$_.secuencia }
Comprobar 'secuencia continua' (($secuencias[0] -eq 1) -and ($secuencias[-1] -eq $filas.Count)) "$($secuencias[0])..$($secuencias[-1])"
$proceso = $filas | Where-Object { $_.mensaje -eq 'PROCESO' }
Comprobar 'Import-Csv sin -Encoding lee el punto medio' ($proceso.detalle -like ('*' + [char]0xB7 + '*')) $proceso.detalle
$gc = Get-Content -LiteralPath $ruta | Select-String -SimpleMatch -Pattern '2-revocación'
Comprobar 'Get-Content sin -Encoding lee la tilde' ($null -ne $gc) ''
$ventana = @($filas | Where-Object { $_.fuente -eq 'ventana' })
Comprobar 'filas de ventana (13 menos el movimiento físico, más 1)' ($ventana.Count -eq 13) $ventana.Count
Comprobar 'sin fila de movimiento físico' (@($ventana | Where-Object { $_.mensaje -eq 'WM_MOUSEMOVE' -and $_.origen -eq 'HARDWARE' }).Count -eq 0) ''
$kd = $ventana | Where-Object { $_.mensaje -eq 'WM_KEYDOWN' -and $_.detalle -like 'vk=0xE7*' } | Select-Object -First 1
$heredada = $ventana | Where-Object { $_.mensaje -eq 'WM_CHAR' -and $_.detalle -like 'U+0061*' } | Select-Object -First 1
Comprobar 'WM_CHAR hereda INYECTADA' ($heredada.origen -eq 'INYECTADA') $heredada.origen
Comprobar 'WM_CHAR dice de qué fila hereda' ($heredada.nota -like ('origen heredado de la fila ' + $kd.secuencia + ' (WM_KEYDOWN)*')) $heredada.nota
$suelta = $ventana | Where-Object { $_.mensaje -eq 'WM_CHAR' -and $_.detalle -like 'U+0062*' }
Comprobar 'WM_CHAR suelto no hereda' ($suelta.origen -eq 'NO-DISPONIBLE') $suelta.origen
$extra = $ventana | Where-Object { $_.mensaje -eq 'WM_LBUTTONDOWN' }
Comprobar 'clic con extrainfo' (($extra.extrainfo -eq '0x5') -and ($extra.nota -like '*Luxy Remote manda 0*')) $extra.nota
$disc = $ventana | Where-Object { $_.mensaje -eq 'WM_RBUTTONDOWN' }
Comprobar 'discrepancia cuenta como inyectada' (($disc.origen -eq 'INYECTADA') -and ($disc.nota -like 'DISCREPANCIA*')) "$($disc.origen) / $($disc.nota)"
$copia = $ventana | Where-Object { $_.mensaje -eq 'WM_MOUSEWHEEL' -and $_.nota -like 'copia*' }
Comprobar 'rueda propagada con fila' ($null -ne $copia) ''
$rueda = $ventana | Where-Object { $_.mensaje -eq 'WM_MOUSEWHEEL' -and $_.control -eq 'zona' }
Comprobar 'delta de rueda' ($rueda.detalle -like 'delta=-120 *') $rueda.detalle
$enviada = $ventana | Where-Object { $_.origen -eq 'SENDMESSAGE' }
Comprobar 'tecla enviada' (($enviada.origen_bucle -eq 'no-cola') -and ($enviada.sendmessage -eq '0x1')) ''
$fase1 = @($ventana | Where-Object { $_.fase -eq '1-prueba-a' })
Comprobar 'evento en la fase 1' ($fase1.Count -eq 1) $fase1.Count
$utcEv = [DateTime]::Parse($kd.utc_evento, [Globalization.CultureInfo]::InvariantCulture, [Globalization.DateTimeStyles]::AdjustToUniversal)
$utcFila = [DateTime]::Parse($kd.utc, [Globalization.CultureInfo]::InvariantCulture, [Globalization.DateTimeStyles]::AdjustToUniversal)
Comprobar 'utc_evento cerca de utc' ([Math]::Abs(($utcEv - $utcFila).TotalSeconds) -lt 2) ($utcEv - $utcFila)
$gancho = @($filas | Where-Object { $_.fuente -eq 'gancho' })
Comprobar 'filas del gancho: sólo inyectadas, y todas' ($gancho.Count -eq 4508) $gancho.Count
Comprobar 'al cerrar no se pierde nada de la cola' (@($gancho | Where-Object { $_.fase -eq 'fin' }).Count -eq 4500) ''
$enTres = @($gancho | Where-Object { $_.fase -eq '3-con-bom' })
Comprobar 'gancho: WM_SYSKEY* sale como tecla normal' ((($enTres | ForEach-Object { $_.mensaje }) -join ',') -eq 'WM_KEYDOWN,WM_KEYUP,WM_MOUSEMOVE') (($enTres | ForEach-Object { $_.mensaje }) -join ',')
Comprobar 'gancho: ninguna fila delata Alt ni F10' (@($gancho | Where-Object { $_.mensaje -like '*SYSKEY*' }).Count -eq 0) ''
Comprobar 'gancho: un movimiento no dice dónde' (@($gancho | Where-Object { $_.mensaje -eq 'WM_MOUSEMOVE' -and $_.detalle -ne 'movimiento (no se anota dónde)' }).Count -eq 0) ''
Comprobar 'gancho: un clic sí dice dónde' (@($gancho | Where-Object { $_.mensaje -eq 'WM_LBUTTONDOWN' -and $_.detalle -like 'x=100 y=200*' }).Count -eq 1) ''
Comprobar 'gancho no dice qué tecla' (@($gancho | Where-Object { $_.dispositivo -eq 'teclado' -and $_.detalle -ne 'VK_PACKET: texto Unicode (no se anota el carácter)' -and $_.detalle -ne 'tecla (no se anota cuál)' }).Count -eq 0) ''
$gRueda = $gancho | Where-Object { $_.mensaje -eq 'WM_MOUSEWHEEL' }
Comprobar 'gancho rueda' (($gRueda.detalle -like 'delta=-120 x=5 y=6*') -and ($gRueda.nota -like '*integridad más baja*')) "$($gRueda.detalle) / $($gRueda.nota)"
$gClic = $gancho | Where-Object { $_.mensaje -eq 'WM_LBUTTONDOWN' }
Comprobar 'gancho clic con extrainfo' (($gClic.extrainfo -eq '0x7') -and ($gClic.nota -like '*Luxy Remote manda 0*')) $gClic.nota
$resumen0 = $filas | Where-Object { $_.mensaje -eq 'RESUMEN-FASE' -and $_.detalle -like '0-inicio *' }
Comprobar 'RESUMEN-FASE 0' ($resumen0.detalle -like '0-inicio · ventana: cualquiera iny=7 `[extra≠0: 1`] hw=3 otra=2 *') $resumen0.detalle
$resumenG = $filas | Where-Object { $_.mensaje -eq 'RESUMEN-FASE-GANCHO' -and $_.detalle -like '0-inicio *' }
Comprobar 'RESUMEN-FASE-GANCHO 0' ($resumenG.detalle -like '0-inicio · gancho global (sin instalar): cualquiera iny=4 `[extra≠0: 1`] fisica=2 *') $resumenG.detalle
Comprobar 'RESUMEN-FASE-GANCHO 0 con vida de los dos' (($resumenG.detalle -like '* · teclado: inyectada primera 20*Z,*física primera 20*Z, última 20*Z · ratón: inyectada primera 20*') -and
    ($resumenG.detalle -notlike '*sin entrada física*')) $resumenG.detalle
$resumenG1 = $filas | Where-Object { $_.mensaje -eq 'RESUMEN-FASE-GANCHO' -and $_.detalle -like '1-prueba-a *' }
Comprobar 'vida: avisa del teclado sin física' (($resumenG1.detalle -like '*(sin entrada física de teclado en la fase: nada prueba que su gancho siguiera vivo)*') -and
    ($resumenG1.detalle -notlike '*sin entrada física de ratón*')) $resumenG1.detalle
$resumenTotal = $filas | Where-Object { $_.mensaje -eq 'RESUMEN-TOTAL-GANCHO' }
Comprobar 'RESUMEN-TOTAL-GANCHO con el estado de caducidad' ($resumenTotal.detalle -like 'gancho global (retirado por caducidad a los 120 min*): cualquiera iny=4508 *') $resumenTotal.detalle
$fases = @($filas | Where-Object { $_.mensaje -eq 'FASE' } | ForEach-Object { ($_.detalle -split ' · ')[0] })
Comprobar 'filas FASE' (($fases -join '|') -eq '1-prueba-a|2-revocación|3-con-bom|fin') ($fases -join '|')
$conEscrito = @($filas | Where-Object { $_.mensaje -eq 'FASE' -and $_.detalle -like '* · fase.txt escrito 20*' })
Comprobar 'FASE lleva la hora de escritura' ($conEscrito.Count -eq 4) $conEscrito.Count
Comprobar 'RELOJ al abrir y en cada fase' (@($filas | Where-Object { $_.mensaje -eq 'RELOJ' }).Count -eq 5) @($filas | Where-Object { $_.mensaje -eq 'RELOJ' }).Count
$relojFase = $filas | Where-Object { $_.mensaje -eq 'RELOJ' } | Select-Object -Last 1
Comprobar 'RELOJ de fase con diferencia' ($relojFase.detalle -like 'tick=* utc=20*Z · utc_evento de ese tick 20*Z · diferencia * ms') $relojFase.detalle
$inyectores = @($filas | Where-Object { $_.mensaje -eq 'INYECTORES' })
# Cuatro cambios de fase, dos filas en cada uno, y la del cierre: la de cerrar lleva la fase que acaba.
$parejas = ($inyectores | ForEach-Object { $_.fase + '=' + (($_.detalle -split ' · ')[0] -replace ' la fase$', '') }) -join '|'
Comprobar 'INYECTORES al empezar y al cerrar cada fase' ($parejas -eq '0-inicio=al cerrar|1-prueba-a=al empezar|1-prueba-a=al cerrar|2-revocación=al empezar|2-revocación=al cerrar|3-con-bom=al empezar|3-con-bom=al cerrar|fin=al empezar|fin=al cerrar') $parejas
Comprobar 'INYECTORES dice qué busca' ($inyectores[0].detalle -like 'al cerrar la fase · otros programas que pueden inyectar entrada, abiertos: * · se buscan: remoting_desktop, AnyDesk, *') $inyectores[0].detalle
$enPantallaIny = Leer 'inyectoresPantalla'
Comprobar 'INYECTORES en pantalla, sin pid' (($enPantallaIny -eq 'ninguno') -or ($enPantallaIny -notmatch 'pid|[(]')) $enPantallaIny
Comprobar 'sin CIERRE sin ventana' (@($filas | Where-Object { $_.mensaje -eq 'CIERRE' }).Count -eq 0) ''
$caducada = @($filas | Where-Object { $_.mensaje -eq 'GANCHOS' -and $_.detalle -like 'retirado por caducidad*' })
Comprobar 'fila GANCHOS de la caducidad' ($caducada.Count -eq 1) $caducada.Count
$leyendas = ($filas | Where-Object { $_.mensaje -eq 'LEYENDA' } | ForEach-Object { $_.detalle }) -join ' '
Comprobar 'LEYENDA dice a quién se atribuye una inyectada' ($leyendas -like '*Una inyectada sólo se atribuye a Luxy Remote si la fase dice «ninguno» al empezar y al cerrar*') ''
Comprobar 'TEXTO por fase' (@($filas | Where-Object { $_.mensaje -eq 'TEXTO' }).Count -eq 5) @($filas | Where-Object { $_.mensaje -eq 'TEXTO' }).Count
$final = $filas | Where-Object { $_.mensaje -eq 'TEXTO-FINAL' }
Comprobar 'TEXTO-FINAL con la comilla escapada' (($final.detalle -eq '\x22k3x9') -and ($final.nota -like '5 caracteres*')) "$($final.detalle) / $($final.nota)"
Comprobar 'FIN' (@($filas | Where-Object { $_.mensaje -eq 'FIN' }).Count -eq 1) ''
Comprobar 'PRIMER-PLANO' (@($filas | Where-Object { $_.mensaje -eq 'PRIMER-PLANO' }).Count -eq 1) ''
Comprobar 'sin errores' (@($filas | Where-Object { $_.mensaje -eq 'ERROR' }).Count -eq 0) (($filas | Where-Object { $_.mensaje -eq 'ERROR' } | ForEach-Object { $_.detalle }) -join ' | ')

# --- arranque: la orden vive en prueba-decisiva.ps1 y la prueba probar-arranque.ps1 ---
foreach ($metodo in 'Ejecutar', 'EjecutarSinGancho') {
    $publico = $T.GetMethod($metodo, [Reflection.BindingFlags]'Public,Static')
    Comprobar "existe $metodo público" (($null -ne $publico) -and ($publico.ReturnType -eq [int]) -and ($publico.GetParameters().Count -eq 1)) ''
}

'--- Tabla (tal como sale en pantalla) ---'
$tabla
'--- Estado del gancho ---'
$estado
'--- Inyectores vistos ahora en este equipo ---'
$inyectores[0].detalle
'--- Primeras filas del TSV ---'
$lineas | Select-Object -First 12
'...'
$lineas | Select-Object -Last 14
''
"Correctas: $($res.ok) · Fallos: $($res.fallos.Count)"
$res.fallos
exit $(if ($res.fallos.Count -eq 0) { 0 } else { 1 })

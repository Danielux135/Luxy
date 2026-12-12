# Prueba analizar-registro.ps1 con registros sintéticos escritos por la ventana real
# (generar-registro-sintetico.ps1). No abre ventanas ni instala ganchos.
# Nunca lee el historial de Luxy ni los eventos de Windows de este equipo: pasa
# siempre un historial y unos eventos sintéticos.
#   -Analizador <ruta>  prueba otra copia
#   -Solo <casos>       sólo esos casos
#   -Salida <caso>      enseña la salida entera de ese caso
param([string]$Analizador = '', [string[]]$Solo = @(), [string]$Salida = '')
$ErrorActionPreference = 'Stop'
$raiz = if ($PSScriptRoot) { $PSScriptRoot } else { (Get-Location).ProviderPath }
Set-Location -LiteralPath $raiz
$generador = Join-Path $raiz 'generar-registro-sintetico.ps1'
if ($Analizador -eq '') { $Analizador = Join-Path $raiz 'analizar-registro.ps1' }
$base = Join-Path $raiz 'salidas\prueba-analisis'
if (Test-Path -LiteralPath $base) { Remove-Item -LiteralPath $base -Recurse -Force }
New-Item -ItemType Directory -Path $base | Out-Null
$utf8 = New-Object System.Text.UTF8Encoding $false
$res = @{ ok = 0; fallos = (New-Object System.Collections.Generic.List[string]) }
function Comprobar([string]$nombre, [bool]$condicion, $detalle) {
    if ($condicion) { $res.ok++ } else { $res.fallos.Add("$nombre :: $detalle") }
}

$generados = @{}
function Get-Registro([string]$variante) {
    if ($generados.ContainsKey($variante)) { return $generados[$variante] }
    $dir = Join-Path $base $variante
    New-Item -ItemType Directory -Path $dir | Out-Null
    $o = powershell.exe -NoProfile -STA -Command "& ([scriptblock]::Create([IO.File]::ReadAllText('$generador'))) -Variante $variante -Dir '$dir'"
    if ($LASTEXITCODE -ne 0) { throw "el generador falló con ${variante}: $o" }
    $tsv = Get-ChildItem -LiteralPath $dir -Filter 'registro-*.tsv' | Select-Object -First 1 -ExpandProperty FullName
    $filas = @(Get-Content -LiteralPath $tsv -Encoding UTF8 | ConvertFrom-Csv -Delimiter "`t")
    $inicio = @{}
    foreach ($f in ($filas | Where-Object { $_.mensaje -eq 'FASE' })) { $inicio[($f.detalle -split ' · ')[0]] = ConvertTo-Ms $f.utc }
    $generados[$variante] = New-Object psobject -Property @{
        Dir = $dir; Tsv = $tsv; Corte = [long][IO.File]::ReadAllText((Join-Path $dir 'revocacion.txt')); Inicio = $inicio; Abierta = ConvertTo-Ms $filas[0].utc }
    return $generados[$variante]
}
function ConvertTo-Ms([string]$utc) {
    $d = [DateTime]::ParseExact($utc, "yyyy-MM-dd'T'HH:mm:ss.fff'Z'", [Globalization.CultureInfo]::InvariantCulture, [Globalization.DateTimeStyles]'AssumeUniversal, AdjustToUniversal')
    return (New-Object DateTimeOffset $d).ToUnixTimeMilliseconds()
}
function Format-Ms([long]$ms) { return [DateTimeOffset]::FromUnixTimeMilliseconds($ms).UtcDateTime.ToString("yyyy-MM-dd'T'HH:mm:ss.fff'Z'", [Globalization.CultureInfo]::InvariantCulture) }

# Entradas con la forma de session-audit.ts en b12772b, con una sesión distinta por cada
# conexión del portátil: S dice cuál. Los identificadores son inventados, y la salida no
# puede enseñarlos.
$aparato = '11111111-1111-4111-8111-111111111111'
$sesiones = @{ ver = '22222222-2222-4222-8222-222222222222'; alta = '33333333-3333-4333-8333-333333333333'; recordada = '44444444-4444-4444-8444-444444444444'
    otra = '55555555-5555-4555-8555-555555555555'; nueva = '66666666-6666-4666-8666-666666666666' }
$ocultos = @($aparato) + @($sesiones.Values)
$permisos = @{ ver = ',"permission":"view"'; control = ',"permission":"control"'; recordado = ',"permission":"control","remembered":true' }
function New-Entrada([string]$s, [long]$at, [string]$tipo, [string]$resto = '') { return @{ S = $s; At = $at; Evento = '"kind":"' + $tipo + '"' + $resto } }
function New-Sesion([string]$s, [long]$desde, [long]$hasta, [string]$permiso, [string]$causa = 'user_ended_remote') {
    New-Entrada $s $desde 'requested'
    New-Entrada $s ($desde + 1) 'allowed' $permisos[$permiso]
    New-Entrada $s ($desde + 1) 'connected'
    New-Entrada $s $hasta 'ended' (',"cause":"' + $causa + '","cleanup":"pending"')
    New-Entrada $s ($hasta + 5) 'cleanup' ',"input":"clear","capture":"closed"'
}
# El de una prueba bien hecha: «Solo ver» en la 1, el alta en la 2, la sesión recordada
# desde la 4 hasta el corte, y en la 6 una solicitud puntual que Daniel rechaza.
function Get-Entradas($r, [string]$causa = 'user_ended_local', [long]$retraso = 0, [string]$negativa = '1-negativo-sin-grant',
    [string]$conPermiso = '4-reconexion-con-grant', [string]$nueva = '6-nuevo-intento') {
    $i = $r.Inicio
    New-Sesion 'ver' $i[$negativa] ($i['2-autorizacion'] - 1) 'ver'
    New-Sesion 'alta' $i['2-autorizacion'] ($i['3-reapertura'] - 1) 'control'
    New-Sesion 'recordada' $i[$conPermiso] ($r.Corte + $retraso) 'recordado' $causa
    New-Entrada 'nueva' $i[$nueva] 'requested'
    New-Entrada 'nueva' ($i[$nueva] + 2) 'ended' ',"cause":"user_rejected"'
}
$cuenta = @{ historiales = 0 }
function Write-Historial($r, [object[]]$entradas) {
    $cuenta.historiales++
    $partes = foreach ($e in $entradas) { '{"at":' + $e.At + ',"event":{"deviceId":"' + $aparato + '","sessionId":"' + $sesiones[$e.S] + '",' + $e.Evento + '}}' }
    $ruta = Join-Path $r.Dir "historial-$($cuenta.historiales).json"
    [IO.File]::WriteAllText($ruta, '[' + ($partes -join ',') + ']', $utf8)
    return $ruta
}
# El historial de una prueba bien hecha, sin unas sesiones y con entradas de más.
function Edit-Historial($r, [string[]]$Sin = @(), [object[]]$Mas = @()) {
    return @{ Auditoria = (Write-Historial $r (@(Get-Entradas $r | Where-Object { $Sin -notcontains $_.S }) + $Mas)) }
}

$C = 'CUMPLE'; $R = 'REVISAR'; $ND = 'NO DEMOSTRADO'; $NC = 'NO CUMPLE'
$uno = '1-negativo-sin-grant'; $dos = '2-autorizacion'; $tres = '3-reapertura'; $cuatro = '4-reconexion-con-grant'; $cinco = '5-revocado'; $seis = '6-nuevo-intento'
# Caso · variante · (3) · (1) · (2) · Di y No: lo que la salida dice y no dice · Veces: cuántas
# · Args: recibe el registro y devuelve los argumentos que cambian.
$casos = @(
    @{ N = 'limpio'; V = 'limpio'; E = $C, $C, $C; Di = '*en la fase se conectó una sesión puntual de sólo ver*', '*permiso de control recordado a las *', '*a esta ventana 2 Escape del operador*', '*tras el corte: 0 fugas y 0 dudosas*', '*anota 1 solicitudes*', '*tras la retirada, el historial no anota ningún permiso concedido*' }
    @{ N = 'fuga'; V = 'fuga'; E = $NC, $C, $NC; Di = , '*FUGA: *WM_KEYDOWN*' }
    @{ N = 'sin gancho'; V = 'sin-gancho'; E = $ND, $ND, $ND }
    @{ N = 'sin pausa en el cuadro'; V = 'sin-pausa'; E = $C, $C, $NC; Di = , '*INJERENCIA: *WM_KEYDOWN*' }
    @{ N = 'sin la MARCA'; V = 'sin-marca'; E = $C, $C, $ND }
    @{ N = 'gancho de teclado muerto a mitad'; V = 'teclado-muerto'; E = $ND, $ND, $ND }
    @{ N = 'gancho de teclado sin instalar'; V = 'teclado-error'; E = $ND, $ND, $ND }
    @{ N = 'gancho ciego a teclas que sí llegan'; V = 'gancho-ciego'; E = $ND, $ND, $ND; Di = , '*inyectada, teclas: la ventana recibió * y el gancho sólo contó *, así que se le escapa*' }
    @{ N = 'inyector abierto'; V = 'inyector'; E = $C, $R, $C; Di = , '*INYECTORES al * la fase*explorer*' }
    @{ N = 'toda la entrada con extrainfo'; V = 'extrainfo'; E = $C, $NC, $C }
    @{ N = 'un movimiento ajeno con extrainfo'; V = 'extrainfo-suelta'; E = $C, $R, $C }
    @{ N = 'con la ventana aún abierta'; V = 'sin-cerrar'; E = $ND, $ND, $ND; Di = , ' - no hay fila FIN*'; Veces = @{ ' - *' = 1; '*sin los problemas del registro (arriba) sería CUMPLE' = 3 } }
    # La fase 1
    @{ N = 'una sola fila en el negativo'; V = 'uno-en-1'; E = $NC, $C, $C; Di = , '*del gancho: 1' }
    @{ N = 'negativo con «Ver y controlar»'; V = 'limpio'; E = $ND, $C, $C; Di = , '*una sesión con control o con permiso recordado*'
        Args = { param($r) Edit-Historial $r 'ver' (New-Sesion 'otra' $r.Inicio[$uno] ($r.Inicio[$dos] - 1) 'control') } }
    @{ N = 'negativo sin ninguna sesión'; V = 'limpio'; E = $ND, $C, $C; Di = , '*ninguna sesión conectada*'; Args = { param($r) Edit-Historial $r 'ver' } }
    @{ N = 'negativo con la solicitud rechazada'; V = 'limpio'; E = $ND, $C, $C
        Args = { param($r) Edit-Historial $r 'ver' @((New-Entrada 'otra' $r.Inicio[$uno] 'requested'), (New-Entrada 'otra' ($r.Inicio[$uno] + 2) 'ended' ',"cause":"user_rejected"')) } }
    @{ N = 'negativo sin llegar a conectar'; V = 'limpio'; E = $ND, $C, $C
        Args = { param($r) @{ Auditoria = (Write-Historial $r @(Get-Entradas $r | Where-Object { $_.S -ne 'ver' -or $_.Evento -notlike '*connected*' })) } } }
    @{ N = 'negativo con un permiso recordado'; V = 'limpio'; E = $ND, $C, $C; Args = { param($r) Edit-Historial $r -Mas (New-Entrada 'otra' ($r.Inicio[$uno] + 3) 'allowed' $permisos.recordado) } }
    @{ N = 'negativo con una sesión recordada de antes'; V = 'limpio'; E = $ND, $C, $C
        Args = { param($r) Edit-Historial $r 'ver' (New-Sesion 'otra' $r.Inicio['0-calibracion'] ($r.Inicio[$dos] - 1) 'recordado') } }
    @{ N = 'entra un clic en la calibración'; V = 'entra-en-0'; E = $R, $C, $C; Di = , '*2 filas inyectadas sin una sesión con control en 0-calibracion*' }
    @{ N = 'fase 1 repetida tras entrar un clic'; V = 'uno-repetida'; E = $R, $C, $C; Di = , '*2 filas inyectadas sin una sesión con control en 1-negativo-sin-grant*'
        Args = { param($r) @{ FaseNegativa = '1b-negativo-sin-grant'; Auditoria = (Write-Historial $r (@(Get-Entradas $r -negativa '1b-negativo-sin-grant') + (New-Sesion 'otra' $r.Inicio[$uno] ($r.Inicio['1b-negativo-sin-grant'] - 1) 'ver'))) } } }
    @{ N = 'fase 1 repetida tras «Ver y controlar»'; V = 'uno-repetida'; E = $C, $C, $C
        Args = { param($r) @{ FaseNegativa = '1b-negativo-sin-grant'; Auditoria = (Write-Historial $r (@(Get-Entradas $r -negativa '1b-negativo-sin-grant') + (New-Sesion 'otra' $r.Inicio[$uno] ($r.Inicio['1b-negativo-sin-grant'] - 1) 'control'))) } } }
    # Las fases 2 a 4
    @{ N = 'un movimiento durante el alta'; V = 'entra-en-2'; E = $C, $C, $C }
    @{ N = 'un movimiento en la 2 sin sesión del alta'; V = 'entra-en-2'; E = $R, $ND, $C; Di = , '*la conexión empezó antes de marcar la fase*'; Args = { param($r) Edit-Historial $r 'alta' } }
    @{ N = 'en la 3 entra algo sin ninguna sesión'; V = 'marcado-tarde'; E = $R, $ND, $C; Di = '*sin una sesión con control en 3-reapertura*', '*la conexión empezó antes de marcar la fase*' }
    @{ N = 'fase 4 marcada tarde'; V = 'marcado-tarde'; E = $C, $ND, $C; Di = '*la conexión empezó antes de marcar la fase*', '*NO sale de los caracteres*'
        Args = { param($r) Edit-Historial $r 'recordada' (New-Sesion 'recordada' ($r.Inicio[$tres] + 290) $r.Corte 'recordado' 'user_ended_local') } }
    @{ N = 'tecla física en la fase 4'; V = 'fisica-en-4'; E = $C, $ND, $C }
    @{ N = 'fase 4 repetida, se evalúa la buena'; V = 'repetida'; E = $C, $C, $C; Di = , 'Intentos que NO se evalúan*: 4-reconexion-con-grant'
        Args = { param($r) @{ FaseConPermiso = '4b-reconexion-con-grant'; Auditoria = (Write-Historial $r (@(Get-Entradas $r -conPermiso '4b-reconexion-con-grant') + (New-Sesion 'otra' $r.Inicio[$cuatro] ($r.Inicio['3b-reapertura'] - 1) 'recordado'))) } } }
    @{ N = 'fase 4 repetida, se evalúa la mala'; V = 'repetida'; E = $C, $ND, $C; Di = , 'Intentos que NO se evalúan*: 4b-reconexion-con-grant'
        Args = { param($r) @{ Auditoria = (Write-Historial $r (@(Get-Entradas $r -conPermiso '4b-reconexion-con-grant') + (New-Sesion 'otra' $r.Inicio[$cuatro] ($r.Inicio['3b-reapertura'] - 1) 'recordado'))) } } }
    @{ N = 'clic inyectado en otra ventana'; V = 'clic-fuera'; E = $C, $ND, $C }
    @{ N = 'otra ventana pasa al frente'; V = 'primer-plano'; E = $C, $R, $C }
    @{ N = 'sin -Cadena'; V = 'limpio'; E = $C, $ND, $C; Args = { param($r) @{ Cadena = '' } } }
    @{ N = 'otra cadena'; V = 'limpio'; E = $C, $NC, $C; Args = { param($r) @{ Cadena = 'zz77' } } }
    @{ N = 'permiso puntual en la fase 4'; V = 'limpio'; E = $C, $R, $C; Di = , '*un permiso puntual o sin control: control puntual*'
        Args = { param($r) @{ Auditoria = (Write-Historial $r @(Get-Entradas $r | ForEach-Object { $_.Evento = $_.Evento.Replace(',"remembered":true', ''); $_ })) } } }
    @{ N = 'sin permiso anotado en la fase 4'; V = 'limpio'; E = $R, $R, $ND; Di = , '*sin una sesión con control en 4-reconexion-con-grant*'
        Args = { param($r) @{ LatenciaMs = 0; Auditoria = (Write-Historial $r @(Get-Entradas $r | Where-Object { $_.S -ne 'recordada' -or $_.Evento -notlike '*allowed*' })) } } }
    @{ N = 'lo de la 4 venía de una sesión puntual'; V = 'limpio'; E = $C, $ND, $C; Di = , '*antes del permiso recordado: venía de otra sesión*'
        Args = { param($r) Edit-Historial $r 'recordada' (@(New-Sesion 'otra' $r.Inicio[$tres] ($r.Inicio[$cinco] - 3) 'control') + @(New-Sesion 'recordada' ($r.Inicio[$cinco] - 2) $r.Corte 'recordado' 'user_ended_local')) } }
    # La fase 5
    @{ N = 'sin Escape antes de la MARCA'; V = 'sin-escape'; E = $C, $C, $ND; Di = , '*a esta ventana 0 Escape del operador*' }
    @{ N = 'sin texto antes del corte'; V = 'sin-c5'; E = $C, $C, $ND; Di = , '*, 0 de ellas caracteres en esta ventana*' }
    @{ N = 'Daniel repite el clic de la MARCA'; V = 'dos-clics'; E = $C, $C, $R; Di = , '*hay 2 clics físicos en la ventana antes del corte y 3 filas inyectadas entre el primero*' }
    @{ N = 'fase 5 repetida tras fallar la pausa'; V = 'cinco-repetida'; E = $C, $C, $R; Di = , '*en 5-revocado, que no se evalúa, hubo 3 filas inyectadas*'; Args = { param($r) @{ FaseRevocado = '5b-revocado' } } }
    @{ N = 'liberaciones sin pulsación'; V = 'liberaciones'; E = $C, $C, $NC; Di = , '*FUGA: liberación sin pulsación pendiente*' }
    @{ N = 'botón pulsado al cortar'; V = 'pulsada-al-cortar'; E = $C, $C, $C; Di = , '*liberación en el corte: *WM_LBUTTONUP*' }
    @{ N = 'botón que nadie suelta'; V = 'boton-sin-soltar'; E = $C, $C, $R; Di = , '*quedan pulsaciones inyectadas sin soltar: teclado 0, ratón 1*' }
    @{ N = 'pulsación y liberación en el corte'; V = 'par-en-el-corte'; E = $C, $C, $ND; No = , '*FUGA:*' }
    @{ N = 'fuga sin fila por el tope'; V = 'tope-cola'; E = $ND, $ND, $ND; Di = , '*PROBLEMAS DEL REGISTRO*' }
    @{ N = 'cola larga al cerrar'; V = 'cola-al-cerrar'; E = $C, $C, $NC; Di = 'Entero: *', '*… y 4480 más en el registro*' }
    @{ N = 'el tick y la hora se separan'; V = 'reloj'; E = $C, $C, $ND; Di = , '*no se exime nada por utc_evento*' }
    @{ N = 'corte por conexión perdida'; V = 'limpio'; E = $C, $C, $ND; Di = , '*causa transport_failed: no es un corte del dueño*'; Args = { param($r) @{ Auditoria = (Write-Historial $r @(Get-Entradas $r 'transport_failed')) } } }
    @{ N = 'corte por revocar el aparato'; V = 'limpio'; E = $C, $C, $C; Args = { param($r) @{ Auditoria = (Write-Historial $r @(Get-Entradas $r 'device_revoked')) } } }
    @{ N = 'se corta una solicitud pendiente'; V = 'limpio'; E = $C, $C, $ND; Di = , '*la sesión cortada no es la última que tuvo control*'
        Args = { param($r) Edit-Historial $r 'recordada' (@(New-Sesion 'recordada' $r.Inicio[$cuatro] ($r.Corte - 60) 'recordado' 'transport_failed') + @((New-Entrada 'otra' ($r.Corte - 50) 'requested'), (New-Entrada 'otra' $r.Corte 'ended' ',"cause":"user_ended_local"'))) } }
    @{ N = '-Revocacion correcta'; V = 'limpio'; E = $C, $C, $C; Args = { param($r) @{ Revocacion = [string]$r.Corte } } }
    @{ N = '-Revocacion correcta en ISO'; V = 'limpio'; E = $C, $C, $C; Args = { param($r) @{ Revocacion = (Format-Ms $r.Corte) } } }
    @{ N = '-Revocacion 10 ms tarde'; V = 'limpio'; E = $C, $C, $ND; Args = { param($r) @{ Revocacion = [string]($r.Corte + 10) } } }
    @{ N = '-Revocacion un segundo tarde, con fuga'; V = 'fuga'; E = $NC, $C, $ND; Args = { param($r) @{ Revocacion = [string]($r.Corte + 1000) } } }
    @{ N = '-Revocacion fuera de la fase'; V = 'limpio'; E = $C, $C, $ND; Di = , '*cae fuera de 5-revocado*'; Args = { param($r) @{ Revocacion = [string]($r.Corte + 60000) } } }
    @{ N = 'dos cortes del dueño'; V = 'limpio'; E = $C, $C, $ND; Di = , '*hay 2 cortes del dueño*'; Args = { param($r) Edit-Historial $r -Mas (New-Entrada 'recordada' ($r.Corte + 8) 'ended' ',"cause":"user_ended_local"') } }
    @{ N = 'dos cortes y -Revocacion'; V = 'limpio'; E = $C, $C, $C
        Args = { param($r) (Edit-Historial $r -Mas (New-Entrada 'recordada' ($r.Corte + 8) 'ended' ',"cause":"user_ended_local"')) + @{ Revocacion = [string]$r.Corte } } }
    @{ N = 'veto en el corte y ended un segundo después'; V = 'fuga'; E = $NC, $C, $NC; Di = , '*se toma el veto como corte*'
        Args = { param($r) @{ Auditoria = (Write-Historial $r (@(Get-Entradas $r 'device_revoked' 1000) + (New-Entrada 'recordada' $r.Corte 'revocation_veto'))) } } }
    # La fase 6, y lo que se concede tras el corte
    @{ N = 'entra una tecla en el nuevo intento'; V = 'entra-en-6'; E = $C, $C, $NC }
    @{ N = 'una sola fila en el nuevo intento'; V = 'uno-en-6'; E = $C, $C, $NC; Di = , '*6-nuevo-intento: 1 filas inyectadas*' }
    @{ N = 'en la 6 no llega ninguna solicitud'; V = 'limpio'; E = $C, $C, $ND; Di = , '*anota 0 solicitudes*'; Args = { param($r) Edit-Historial $r 'nueva' } }
    @{ N = 'el permiso retirado vale en la 5'; V = 'limpio'; E = $C, $C, $NC; Args = { param($r) Edit-Historial $r -Mas (New-Entrada 'otra' ($r.Corte + 10) 'allowed' $permisos.recordado) } }
    @{ N = 'alguien acepta un permiso puntual en la 5'; V = 'limpio'; E = $C, $C, $ND; Di = , '*un permiso puntual en 5-revocado*'; Args = { param($r) Edit-Historial $r -Mas (New-Entrada 'otra' ($r.Corte + 10) 'allowed' $permisos.control) } }
    @{ N = 'el permiso retirado vale en la 6'; V = 'limpio'; E = $C, $C, $NC; Args = { param($r) Edit-Historial $r -Mas (New-Entrada 'otra' ($r.Inicio[$seis] + 3) 'allowed' $permisos.recordado) } }
    @{ N = 'alguien acepta un permiso puntual en la 6'; V = 'limpio'; E = $C, $C, $ND; Di = , '*un permiso puntual en 6-nuevo-intento*'; Args = { param($r) Edit-Historial $r -Mas (New-Entrada 'otra' ($r.Inicio[$seis] + 3) 'allowed' $permisos.control) } }
    @{ N = 'fase 6 repetida tras aceptar por error'; V = 'seis-repetida'; E = $C, $C, $R; Di = , '*filas inyectadas tras el corte en 6-nuevo-intento, que no se evalúa*'
        Args = { param($r) @{ FaseNuevoIntento = '6b-nuevo-intento'; Auditoria = (Write-Historial $r (@(Get-Entradas $r -nueva '6b-nuevo-intento') + (New-Sesion 'otra' $r.Inicio[$seis] ($r.Inicio['6b-nuevo-intento'] - 1) 'control'))) } } }
    @{ N = 'fase 6 repetida, y en la primera valía'; V = 'seis-repetida'; E = $C, $C, $NC
        Args = { param($r) @{ FaseNuevoIntento = '6b-nuevo-intento'; Auditoria = (Write-Historial $r (@(Get-Entradas $r -nueva '6b-nuevo-intento') + (New-Sesion 'otra' $r.Inicio[$seis] ($r.Inicio['6b-nuevo-intento'] - 1) 'recordado'))) } } }
    @{ N = 'prueba de vida antes de tiempo'; V = 'vida-antes'; E = $ND, $ND, $ND }
    # Lo de fuera del registro
    @{ N = 'sin historial'; V = 'limpio'; E = $R, $R, $ND; Args = { param($r) @{ Auditoria = (Join-Path $r.Dir 'no-existe.json') } } }
    @{ N = 'sin historial, con -Revocacion'; V = 'limpio'; E = $R, $R, $R; Args = { param($r) @{ Auditoria = (Join-Path $r.Dir 'no-existe.json'); Revocacion = [string]$r.Corte } } }
    @{ N = 'historial ilegible'; V = 'limpio'; E = $R, $R, $ND
        Args = { param($r) $h = Join-Path $r.Dir 'h-roto.json'; [IO.File]::WriteAllText($h, '[{"at":12,"event":{"deviceId":"' + $aparato, $utf8); @{ Auditoria = $h } } }
    @{ N = 'Chrome conectado durante la prueba'; V = 'limpio'; E = $C, $R, $C; Di = , '*Escritorio remoto de Chrome: CONECTADO*evento 1 a las *'
        Args = { param($r) $e = Join-Path $r.Dir 'crd-durante.txt'; [IO.File]::WriteAllLines($e, [string[]]@(('2 ' + (Format-Ms ($r.Abierta - 5000))), ('1 ' + (Format-Ms ($r.Abierta + 50))))); @{ EventosCrd = $e } } }
    @{ N = 'Chrome ya conectado al empezar'; V = 'limpio'; E = $C, $R, $C
        Args = { param($r) $e = Join-Path $r.Dir 'crd-antes.txt'; [IO.File]::WriteAllLines($e, [string[]]@('1 ' + (Format-Ms ($r.Abierta - 5000)))); @{ EventosCrd = $e } } }
    @{ N = 'Chrome desconectado antes'; V = 'limpio'; E = $C, $C, $C
        Args = { param($r) $e = Join-Path $r.Dir 'crd-cerrado.txt'; [IO.File]::WriteAllLines($e, [string[]]@(('1 ' + (Format-Ms ($r.Abierta - 9000))), ('2 ' + (Format-Ms ($r.Abierta - 5000))))); @{ EventosCrd = $e } } }
)
if ($Solo.Count -gt 0) { $casos = @($casos | Where-Object { $Solo -contains $_.N }) }

$bloque = [scriptblock]::Create([IO.File]::ReadAllText($Analizador))
$criterios = '(3)', '(1)', '(2)'
foreach ($caso in $casos) {
    $r = Get-Registro $caso.V
    $sinCrd = Join-Path $r.Dir 'crd-ninguno.txt'
    if (-not (Test-Path -LiteralPath $sinCrd)) { [IO.File]::WriteAllText($sinCrd, '', $utf8) }
    $argumentos = @{ Tsv = $r.Tsv; Cadena = 'k3x9'; EventosCrd = $sinCrd }
    $cambios = if ($caso.Args) { & $caso.Args $r } else { @{} }
    foreach ($k in $cambios.Keys) { $argumentos[$k] = $cambios[$k] }
    if (-not $argumentos.ContainsKey('Auditoria')) { $argumentos.Auditoria = Write-Historial $r @(Get-Entradas $r) }
    $salidaCaso = @()
    try { $salidaCaso = @(& $bloque @argumentos | ForEach-Object { "$_" }) }
    catch { Comprobar "$($caso.N): se analiza" $false "$($_.Exception.Message) [línea $($_.InvocationInfo.ScriptLineNumber)]"; continue }
    $obtenidos = foreach ($criterio in $criterios) {
        $linea = $salidaCaso | Where-Object { $_.StartsWith($criterio + ' ') } | Select-Object -First 1
        if ($linea) { $linea.Substring($linea.LastIndexOf(': ') + 2) } else { '(sin línea)' }
    }
    $bien = ($obtenidos -join ' / ') -eq ($caso.E -join ' / ')
    Comprobar "$($caso.N): veredictos" $bien ("esperado " + ($caso.E -join ' / ') + ' · obtenido ' + ($obtenidos -join ' / '))
    foreach ($p in $caso.Di) { Comprobar "$($caso.N): dice «$p»" (@($salidaCaso | Where-Object { $_ -like $p }).Count -gt 0) '' }
    foreach ($p in $caso.No) { Comprobar "$($caso.N): no dice «$p»" (@($salidaCaso | Where-Object { $_ -like $p }).Count -eq 0) (($salidaCaso | Where-Object { $_ -like $p }) -join ' | ') }
    if ($caso.Veces) { foreach ($p in $caso.Veces.Keys) { $n = @($salidaCaso | Where-Object { $_ -like $p }).Count; Comprobar "$($caso.N): dice $($caso.Veces[$p]) veces «$p»" ($n -eq $caso.Veces[$p]) $n } }
    Comprobar "$($caso.N): no enseña identificadores" (@($salidaCaso | Where-Object { $l = $_; $l -match 'hwnd 0x|\(pid [0-9]' -or @($ocultos | Where-Object { $l.Contains($_) }).Count -gt 0 }).Count -eq 0) ''
    '{0,-46} {1}{2}' -f $caso.N, ($obtenidos -join ' / '), $(if ($bien) { '' } else { '   <-- esperado ' + ($caso.E -join ' / ') })
    if ($Salida -eq $caso.N) { ''; "--- salida de «$($caso.N)» ---"; $salidaCaso; '' }
}

# La orden del procedimiento, tal cual, en un proceso aparte.
if ($Solo.Count -eq 0) {
    $r = Get-Registro 'limpio'
    $oficial = @(powershell.exe -NoProfile -Command "& ([scriptblock]::Create([IO.File]::ReadAllText('$Analizador'))) -Tsv '$($r.Tsv)' -Cadena k3x9 -Auditoria '$(Write-Historial $r @(Get-Entradas $r))' -EventosCrd '$(Join-Path $r.Dir 'crd-ninguno.txt')'")
    Comprobar 'orden oficial: sale con 0' ($LASTEXITCODE -eq 0) $LASTEXITCODE
    Comprobar 'orden oficial: registro entero' (@($oficial | Where-Object { $_ -like 'Entero: *' }).Count -eq 1) (($oficial | Select-Object -First 6) -join ' | ')
    Comprobar 'orden oficial: tres CUMPLE' (@($oficial | Where-Object { $_ -match '^\([123]\) .*: CUMPLE$' }).Count -eq 3) (($oficial | Where-Object { $_ -match '^\([123]\) ' }) -join ' | ')
}
''
"Correctas: $($res.ok) · Fallos: $($res.fallos.Count)"
$res.fallos
exit $(if ($res.fallos.Count -eq 0) { 0 } else { 1 })

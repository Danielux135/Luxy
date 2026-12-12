# Analiza el registro de la ventana de evidencia después de la prueba decisiva.
# Lee el TSV línea a línea, como pide su LEYENDA, y comprueba que está entero.
# Después evalúa los tres criterios con las fases del procedimiento.
#
# Sólo lee. Fuera del TSV mira dos sitios, y enseña lo mínimo de cada uno:
#  - el historial de Remote de Luxy: de cada entrada, la hora, el tipo, la causa y
#    si el permiso era de control y recordado. La sesión sólo se usa para casar unas
#    entradas con otras: ni ella ni el aparato se enseñan nunca;
#  - los eventos 1 y 2 de «chromoting» (Escritorio remoto de Chrome): el número y
#    la hora. Nunca su texto, que lleva la cuenta de quien se conecta.
#
# Veredictos, de mejor a peor: CUMPLE, REVISAR (lo mira una persona), NO
# DEMOSTRADO y NO CUMPLE. Cada comprobación sólo puede empeorar el suyo.
#
#   powershell.exe -NoProfile -ExecutionPolicy Bypass -File analizar-registro.ps1 -Cadena <C4>
param(
    [string]$Tsv = '',
    [string]$Cadena = '',
    # Sólo si en la fase hay más de un corte válido: el 'at' crudo (milisegundos)
    # del que vale, o su hora ISO en UTC.
    [string]$Revocacion = '',
    [string]$Auditoria = (Join-Path $env:APPDATA 'Luxy\remote-session-audit.json'),
    # Las dos vías del dueño. transport_failed, permission_expired, system_lock o
    # host_shutdown dentro de la fase no demuestran que la retirada corte nada.
    [string[]]$CausaCorte = @('user_ended_local', 'device_revoked'),
    # Para las pruebas: un archivo con líneas «id hora-utc» en vez de los eventos de Windows.
    [string]$EventosCrd = '',
    [int]$MargenMs = 20,
    [int]$LatenciaMs = 250,
    [string]$FaseNegativa = '1-negativo-sin-grant',
    [string]$FaseConPermiso = '4-reconexion-con-grant',
    [string]$FaseRevocado = '5-revocado',
    [string]$FaseNuevoIntento = '6-nuevo-intento',
    [string]$FaseVida = '7-vida',
    # Para juzgar una fase nada más marcar la siguiente, con la ventana abierta: no pide la
    # fila FIN ni la prueba de vida, que aún no pueden estar. El veredicto que vale se saca
    # siempre sin él.
    [switch]$Provisional
)
$ErrorActionPreference = 'Stop'
$cultura = [Globalization.CultureInfo]::InvariantCulture
$estiloUtc = [Globalization.DateTimeStyles]'AssumeUniversal, AdjustToUniversal'
if ($Tsv -eq '') {
    # El último que haya escrito la ventana, donde lo deja el lanzador si no se le dice otra cosa.
    $raiz = if ($PSScriptRoot) { $PSScriptRoot } else { (Get-Location).ProviderPath }
    $Tsv = Get-ChildItem -LiteralPath (Join-Path $raiz 'datos') -Filter 'registro-*.tsv' | Sort-Object LastWriteTime | Select-Object -Last 1 -ExpandProperty FullName
}

function ConvertTo-Utc([string]$texto) {
    return [DateTime]::ParseExact($texto, "yyyy-MM-dd'T'HH:mm:ss.fff'Z'", $cultura, $estiloUtc)
}
function ConvertFrom-Ms([long]$ms) { return [DateTimeOffset]::FromUnixTimeMilliseconds($ms).UtcDateTime }
function Format-Utc([DateTime]$utc) { return $utc.ToString("yyyy-MM-dd'T'HH:mm:ss.fff'Z'", $cultura) }

$escala = 'CUMPLE', 'REVISAR', 'NO DEMOSTRADO', 'NO CUMPLE'
function Get-Peor([string]$actual, [string]$nuevo) {
    if ([Array]::IndexOf($escala, $nuevo) -gt [Array]::IndexOf($escala, $actual)) { return $nuevo }
    return $actual
}
$topeLista = 20
function Add-Lista($razones, $lista) {
    foreach ($x in @($lista | Select-Object -First $topeLista)) { $razones.Add($x) }
    if ($lista.Count -gt $topeLista) { $razones.Add("  … y $($lista.Count - $topeLista) más en el registro") }
}
$veredictos = New-Object System.Collections.Generic.List[string]
function Add-Veredicto([string]$criterio, [string]$resultado, $razones) {
    # Un registro con problemas no puede sostener nada mejor que NO DEMOSTRADO.
    $final = if ($integridad.Count -gt 0) { Get-Peor $resultado 'NO DEMOSTRADO' } else { $resultado }
    $veredictos.Add(('{0}: {1}{2}' -f $criterio, $final, $(if ($Provisional) { ' (provisional)' } else { '' })))
    foreach ($r in $razones) { $veredictos.Add('    - ' + $r) }
    if ($final -ne $resultado) { $veredictos.Add("    - sin los problemas del registro (arriba) sería $resultado") }
}

# --- 1. el registro está entero ---
"Registro: $Tsv"
$lineas = @(Get-Content -LiteralPath $Tsv -Encoding UTF8)
$filas = @($lineas | ConvertFrom-Csv -Delimiter "`t")
$integridad = New-Object System.Collections.Generic.List[string]
if ($filas.Count -ne $lineas.Count - 1) { $integridad.Add("se leen $($filas.Count) filas de $($lineas.Count - 1) líneas") }
$anchos = @($lineas | ForEach-Object { ($_ -split "`t").Count } | Sort-Object -Unique)
if (($anchos -join ',') -ne '18') { $integridad.Add('filas con un número de columnas distinto de 18: ' + ($anchos -join ',')) }
for ($i = 0; $i -lt $filas.Count; $i++) {
    if ([int]$filas[$i].secuencia -ne $i + 1) { $integridad.Add("la secuencia salta en la fila $($i + 1)"); break }
}
$meta = @($filas | Where-Object { $_.fuente -eq 'meta' })
$fin = @($meta | Where-Object { $_.mensaje -eq 'FIN' })
if ($fin.Count -ne 1 -and -not ($Provisional -and $fin.Count -eq 0)) { $integridad.Add('no hay fila FIN: la ventana no se cerró ordenadamente') }
elseif ($fin.Count -eq 1 -and $fin[0].detalle -ne 'errores anotados: 0') { $integridad.Add('FIN dice: ' + $fin[0].detalle) }
foreach ($e in @($meta | Where-Object { $_.mensaje -eq 'ERROR' })) { $integridad.Add('ERROR ' + $e.utc + ': ' + $e.detalle) }
$registroDesde = ConvertTo-Utc $filas[0].utc
$registroHasta = ConvertTo-Utc $filas[$filas.Count - 1].utc

$proceso = [string]($meta | Where-Object { $_.mensaje -eq 'PROCESO' } | Select-Object -First 1).detalle
"PROCESO: $proceso"
$meta | Where-Object { $_.mensaje -eq 'GANCHOS' } | ForEach-Object { 'GANCHOS ' + $_.utc + ': ' + $_.detalle }

# Un salto del reloj del sistema durante la prueba se ve entre dos filas RELOJ:
# la hora avanza distinto que el tick.
$relojes = @($meta | Where-Object { $_.mensaje -eq 'RELOJ' } | ForEach-Object {
    $m = [regex]::Match($_.detalle, 'tick=([0-9]+) utc=([0-9TZ:.-]+)')
    if ($m.Success) { New-Object psobject -Property @{ Tick = [uint32]$m.Groups[1].Value; Utc = (ConvertTo-Utc $m.Groups[2].Value) } }
})
for ($i = 1; $i -lt $relojes.Count; $i++) {
    $porTick = [double](($relojes[$i].Tick - $relojes[$i - 1].Tick + 4294967296) % 4294967296)
    $porHora = ($relojes[$i].Utc - $relojes[$i - 1].Utc).TotalMilliseconds
    if ([Math]::Abs($porHora - $porTick) -gt 100) { $integridad.Add("entre dos filas RELOJ la hora avanzó $porHora ms y el tick $porTick ms: el reloj del sistema saltó") }
}

# --- 2. fases y resúmenes ---
$inicioFase = @{}
$ordenFases = New-Object System.Collections.Generic.List[string]
foreach ($f in ($meta | Where-Object { $_.mensaje -eq 'FASE' })) {
    $nombre = ($f.detalle -split ' · ')[0]
    if ($inicioFase.ContainsKey($nombre)) { $integridad.Add("la fase $nombre se anotó dos veces"); continue }
    $inicioFase[$nombre] = ConvertTo-Utc $f.utc
    $ordenFases.Add($nombre)
}
$fasesCriterio = @($FaseNegativa, $FaseConPermiso, $FaseRevocado, $FaseNuevoIntento)
# Una fase se repite con su mismo número y otro nombre («4-…» y luego «4b-…»), y se
# evalúa la que digan los parámetros. Las demás con ese número son intentos que no
# cuentan, y se dicen para que no parezca que no los hubo.
function Get-Numero([string]$fase) { return [regex]::Match($fase, '^[0-9]*').Value }
$numeros = @($fasesCriterio + $FaseVida | ForEach-Object { Get-Numero $_ } | Where-Object { $_ -ne '' })
$intentos = @($ordenFases | Where-Object { ($fasesCriterio + $FaseVida) -notcontains $_ -and $numeros -contains (Get-Numero $_) })
$posiciones = @($fasesCriterio | ForEach-Object { $ordenFases.IndexOf($_) } | Where-Object { $_ -ge 0 })
if (($posiciones -join ',') -ne (@($posiciones | Sort-Object) -join ',')) { $integridad.Add('las fases no van en el orden del procedimiento: ' + ($ordenFases -join ', ')) }
function Get-FinFase([string]$fase) {
    $i = $ordenFases.IndexOf($fase)
    if ($i -ge 0 -and $i + 1 -lt $ordenFases.Count) { return $inicioFase[$ordenFases[$i + 1]] }
    return $registroHasta
}
function Read-Partes([string]$detalle) {
    $partes = @{}
    foreach ($m in [regex]::Matches($detalle, '(cualquiera|clics|teclas|texto VK_PACKET|caracteres|rueda|movimientos) iny=([0-9]+) \[extra[^:]*: ([0-9]+)\] (hw|fisica)=([0-9]+)(?: otra=([0-9]+))?')) {
        $partes[$m.Groups[1].Value] = New-Object psobject -Property @{
            Iny = [int]$m.Groups[2].Value; Extra = [int]$m.Groups[3].Value; Fisica = [int]$m.Groups[5].Value
            Otra = $(if ($m.Groups[6].Success) { [int]$m.Groups[6].Value } else { 0 }) }
    }
    return $partes
}
$resumenes = @{}
function Get-Resumen([string]$fase) {
    if ($resumenes.ContainsKey($fase)) { return $resumenes[$fase] }
    $v = $meta | Where-Object { $_.mensaje -eq 'RESUMEN-FASE' -and $_.detalle.StartsWith($fase + ' · ') } | Select-Object -First 1
    $g = $meta | Where-Object { $_.mensaje -eq 'RESUMEN-FASE-GANCHO' -and $_.detalle.StartsWith($fase + ' · ') } | Select-Object -First 1
    # Un resumen que no se entiende no puede leerse como ceros: se para aquí.
    if ($v -and -not (Read-Partes $v.detalle).ContainsKey('cualquiera')) { throw "No entiendo el RESUMEN-FASE de ${fase}: $($v.detalle)" }
    if ($g -and $g.detalle -notlike '*NO MEDIDO*' -and -not (Read-Partes $g.detalle).ContainsKey('cualquiera')) {
        throw "No entiendo el RESUMEN-FASE-GANCHO de ${fase}: $($g.detalle)"
    }
    $p = $meta | Where-Object { $_.mensaje -eq 'PRIMER-PLANO-FASE' -and $_.detalle.StartsWith($fase + ' · ') } | Select-Object -First 1
    $cambios = -1
    if ($p) { $m = [regex]::Match($p.detalle, 'cambios durante la fase: ([0-9]+)'); if ($m.Success) { $cambios = [int]$m.Groups[1].Value } }
    $resumenes[$fase] = New-Object psobject -Property @{
        Existe = ($null -ne $v); Ventana = $(if ($v) { Read-Partes $v.detalle } else { @{} })
        # Tras la caducidad, los ceros del gancho no son medida: la fase cuenta como no medida.
        Medido = ($null -ne $g -and $g.detalle -notlike '*NO MEDIDO*' -and $g.detalle -notlike '*retirado por caducidad*')
        Gancho = $(if ($g) { Read-Partes $g.detalle } else { @{} }); Cambios = $cambios }
    return $resumenes[$fase]
}
function Get-Cuenta($partes, [string]$categoria, [string]$campo) {
    if ($partes.ContainsKey($categoria)) { return $partes[$categoria].$campo }
    return 0
}

# Luxy Remote manda siempre dwExtraInfo 0 (input-backend-koffi.ts): una inyectada con
# otro valor no es suya. Se aparta, con su aviso, en vez de contarse como de Luxy.
$todasInyectadas = @($filas | Where-Object { ($_.fuente -eq 'ventana' -and $_.origen -eq 'INYECTADA') -or $_.fuente -eq 'gancho' })
$inyectadas = @($todasInyectadas | Where-Object { $_.nota -notlike '*extrainfo distinto de 0*' })
# PowerShell 5.1 deshace el array de un solo elemento al devolverlo, y un objeto suelto no
# tiene .Count: quien llama a una función que da una lista la envuelve en @().
function Get-InyectadasDe([string]$fase) { return @($inyectadas | Where-Object { $_.fase -eq $fase }) }
function Get-ClicsFisicos([string]$fase) {
    return @($filas | Where-Object { $_.fase -eq $fase -and $_.fuente -eq 'ventana' -and $_.mensaje -eq 'WM_LBUTTONDOWN' -and $_.origen -eq 'HARDWARE' })
}
function Get-DeLuxy($partes, [string]$categoria) { return (Get-Cuenta $partes $categoria 'Iny') - (Get-Cuenta $partes $categoria 'Extra') }
function Get-Ajenas([string]$fase) {
    $r = Get-Resumen $fase
    return (Get-Cuenta $r.Ventana 'cualquiera' 'Extra') + (Get-Cuenta $r.Gancho 'cualquiera' 'Extra')
}

# En una fase medida, cada inyectada que cuenta el gancho deja una fila suya, salvo
# que se pierda: entonces un «cero filas» no vale.
foreach ($fase in $ordenFases) {
    $r = Get-Resumen $fase
    if (-not $r.Medido) { continue }
    $nFilas = @($todasInyectadas | Where-Object { $_.fuente -eq 'gancho' -and $_.fase -eq $fase }).Count
    $nCuenta = Get-Cuenta $r.Gancho 'cualquiera' 'Iny'
    if ($nFilas -ne $nCuenta) { $integridad.Add("${fase}: el gancho contó $nCuenta inyectadas y hay $nFilas filas suyas") }
}
# Lo inyectado que llega a la ventana ha pasado antes por el gancho. Si ella recibió
# más, al gancho se le escapa entrada y sus ceros no valen.
# Se suman las fases ya cerradas, y no el total, que sólo se escribe al cerrar: así se ve
# mientras aún se puede repetir.
foreach ($categoria in 'clics', 'teclas') {
    $v = 0; $g = 0
    foreach ($fase in $ordenFases) {
        $r = Get-Resumen $fase
        if ($r.Medido) { $v += Get-Cuenta $r.Ventana $categoria 'Iny'; $g += Get-Cuenta $r.Gancho $categoria 'Iny' }
    }
    if ($v -gt $g) { $integridad.Add("entrada inyectada, ${categoria}: la ventana recibió $v y el gancho sólo contó ${g}, así que se le escapa") }
}
if ($integridad.Count -eq 0) {
    'Entero{0}: {1} filas, 18 columnas, secuencia continua, {2}, y las filas del gancho casan con sus cuentas.' -f $(if ($fin.Count -eq 0) { ' hasta ahora', $filas.Count, 'aún sin FIN' } else { '', $filas.Count, 'FIN sin errores' })
}
else { 'PROBLEMAS DEL REGISTRO:'; $integridad | ForEach-Object { ' - ' + $_ } }

''
'Fases (ventana: iny/hw/otra · gancho: iny/física · cambios de primer plano). Fuera de los criterios, de lo físico sólo se dice si lo hubo:'
foreach ($fase in $ordenFases) {
    $r = Get-Resumen $fase
    if (-not $r.Existe) { "  $fase · sin resumen"; continue }
    $conCuentas = ($fasesCriterio + $FaseVida) -contains $fase
    $fisica = @('cualquiera', 'clics', 'teclas', 'movimientos' | ForEach-Object {
        $n = Get-Cuenta $r.Gancho $_ 'Fisica'
        if ($conCuentas) { $n } elseif ($n -gt 0) { 'sí' } else { 'no' } })
    $g = if ($r.Medido) { 'gancho {0}/{1} (clics {2}/{3}, teclas {4}/{5}, movimientos {6}/{7})' -f (Get-Cuenta $r.Gancho 'cualquiera' 'Iny'), $fisica[0],
        (Get-Cuenta $r.Gancho 'clics' 'Iny'), $fisica[1], (Get-Cuenta $r.Gancho 'teclas' 'Iny'), $fisica[2],
        (Get-Cuenta $r.Gancho 'movimientos' 'Iny'), $fisica[3] } else { 'gancho NO MEDIDO' }
    $hw = Get-Cuenta $r.Ventana 'cualquiera' 'Fisica'
    '  {0} · ventana {1}/{2}/{3} · {4} · primer plano {5}' -f $fase, (Get-Cuenta $r.Ventana 'cualquiera' 'Iny'),
        $(if ($conCuentas) { $hw } elseif ($hw -gt 0) { 'sí' } else { 'no' }), (Get-Cuenta $r.Ventana 'cualquiera' 'Otra'), $g, $r.Cambios
}
if ($intentos.Count -gt 0) { 'Intentos que NO se evalúan (mismo número que una fase evaluada): ' + ($intentos -join ', ') }
''
'Primer plano e inyectores en las fases de los criterios (sin pid ni hwnd):'
$meta | Where-Object { ('PRIMER-PLANO', 'INYECTORES' -contains $_.mensaje) -and $fasesCriterio -contains $_.fase } | ForEach-Object {
    $texto = $_.detalle -replace ' · pid [0-9]+ · hwnd 0x[0-9A-F]+$', '' -replace ' \(pid [0-9]+\)', '' -replace ' · se buscan:.*$', ''
    '  {0} {1} {2}: {3}' -f $_.utc, $_.fase, $_.mensaje, $texto }

# --- 3. lo de fuera del registro: historial de Remote y Escritorio remoto de Chrome ---
$historial = @()
$historialLeido = $false
if (Test-Path -LiteralPath $Auditoria) {
    try {
        $historial = @((Get-Content -LiteralPath $Auditoria -Raw -Encoding UTF8 | ConvertFrom-Json) | ForEach-Object {
            New-Object psobject -Property @{ At = [long]$_.at; Utc = (ConvertFrom-Ms ([long]$_.at)); Tipo = [string]$_.event.kind; Causa = [string]$_.event.cause
                Permiso = [string]$_.event.permission; Recordado = ($_.event.remembered -eq $true); Sesion = [string]$_.event.sessionId } } | Sort-Object At)
        $historialLeido = $true
    }
    catch { 'AVISO: el historial de Remote no se entiende (' + $_.Exception.GetType().Name + ')' }
}
''
if (-not $historialLeido) { 'Historial de Remote: no se ha podido leer.' }
else {
    'Historial de Remote durante la prueba (hora, tipo y causa o permiso):'
    $historial | Where-Object { $_.Utc -ge $registroDesde -and $_.Utc -le $registroHasta } | ForEach-Object {
        '  at={0} ({1}) {2} {3}' -f $_.At, (Format-Utc $_.Utc), $_.Tipo, $(if ($_.Tipo -eq 'allowed') { $_.Permiso + $(if ($_.Recordado) { ' recordado' } else { ' puntual' }) } else { $_.Causa }) }
}
function Get-Anotadas([string]$fase, [string]$tipo) {
    if (-not $inicioFase.ContainsKey($fase)) { return @() }
    $desde = $inicioFase[$fase]; $hasta = Get-FinFase $fase
    return @($historial | Where-Object { $_.Tipo -eq $tipo -and $_.Utc -ge $desde -and $_.Utc -le $hasta })
}
function Get-FaseEn([DateTime]$utc) { return $ordenFases | Where-Object { $inicioFase[$_] -le $utc } | Select-Object -Last 1 }
# En la fase de esa sesión alguien pudo aceptar algo: hubo un cambio de primer plano o un clic
# físico. Los clics en esta ventana no cuentan, porque no aceptan nada.
function Test-PudoAceptar($sesion) {
    $r = Get-Resumen (Get-FaseEn $sesion.Utc)
    return $r.Cambios -ne 0 -or (Get-Cuenta $r.Gancho 'clics' 'Fisica') -gt (Get-Cuenta $r.Ventana 'clics' 'Fisica')
}
# Cuándo acabó una sesión, o nada: su 'ended'; si no consta, lo primero que llegue entre la solicitud
# siguiente y la 3 siguiente, porque cerrar Luxy para reabrirla corta cualquier sesión.
function Get-FinSesion($s) {
    $fin = $historial | Where-Object { $_.At -gt $s.At -and ($_.Tipo -eq 'requested' -or ($_.Tipo -eq 'ended' -and $_.Sesion -eq $s.Sesion)) } | Select-Object -First 1
    if ($null -ne $fin -and $fin.Tipo -eq 'ended') { return $fin.Utc }
    $tres = $ordenFases | Where-Object { (Get-Numero $_) -eq '3' -and $inicioFase[$_] -gt $s.Utc } | Select-Object -First 1
    if ($null -ne $tres -and ($null -eq $fin -or $inicioFase[$tres] -lt $fin.Utc)) { return $inicioFase[$tres] }
    if ($null -ne $fin) { return $fin.Utc }
}
# La sesión autorizada que había abierta en ese instante, o nada. Luxy sólo admite una
# a la vez: acaba en su 'ended' o, si Luxy murió sin anotarlo, en la solicitud siguiente.
# Con una entrada se pasa la latencia admitida: pudo estar en camino al acabar la sesión.
function Get-SesionEn([DateTime]$utc, [int]$latencia = 0) {
    $s = $historial | Where-Object { $_.Tipo -eq 'allowed' -and $_.Utc -le $utc } | Select-Object -Last 1
    if ($null -eq $s) { return }
    $fin = Get-FinSesion $s
    if ($null -eq $fin -or $fin.AddMilliseconds($latencia) -ge $utc) { $s }
}

$crdFallo = ''
$crdEventos = @()
if ($EventosCrd -ne '') {
    $crdEventos = @(Get-Content -LiteralPath $EventosCrd -Encoding UTF8 | Where-Object { $_ -ne '' } | ForEach-Object {
        $p = $_ -split ' '; New-Object psobject -Property @{ Id = [int]$p[0]; Utc = (ConvertTo-Utc $p[1]) } })
}
else {
    try {
        $crdEventos = @(Get-WinEvent -FilterHashtable @{ LogName = 'Application'; ProviderName = 'chromoting'; Id = 1, 2; EndTime = $registroHasta.ToLocalTime() } -MaxEvents 200 -ErrorAction Stop |
            ForEach-Object { New-Object psobject -Property @{ Id = $_.Id; Utc = $_.TimeCreated.ToUniversalTime() } })
    }
    catch {
        # Sin eventos, o sin Escritorio remoto de Chrome instalado, no es un fallo.
        if ($_.FullyQualifiedErrorId -notlike 'NoMatchingEventsFound*' -and $_.FullyQualifiedErrorId -notlike 'NoMatchingProvidersFound*') { $crdFallo = $_.Exception.GetType().Name }
    }
}
$crdPrevio = $crdEventos | Where-Object { $_.Utc -lt $registroDesde } | Sort-Object Utc | Select-Object -Last 1
$crdDurante = @($crdEventos | Where-Object { $_.Utc -ge $registroDesde -and $_.Utc -le $registroHasta } | Sort-Object Utc)
$crdConectado = ($crdDurante.Count -gt 0) -or ($null -ne $crdPrevio -and $crdPrevio.Id -eq 1)
$crdTexto = if ($crdFallo -ne '') { "no se han podido leer sus eventos ($crdFallo)" }
    elseif (-not $crdConectado) { 'sin ninguna conexión durante la prueba' }
    else { 'CONECTADO en algún momento: ' + $(if ($null -ne $crdPrevio -and $crdPrevio.Id -eq 1) { 'ya lo estaba al empezar' } else { '' }) +
        ((@($crdDurante | ForEach-Object { ' evento ' + $_.Id + ' a las ' + (Format-Utc $_.Utc) })) -join ',') }
"Escritorio remoto de Chrome: $crdTexto"

# --- prueba de vida ---
$liberaciones = 'WM_KEYUP', 'WM_SYSKEYUP', 'WM_LBUTTONUP', 'WM_RBUTTONUP', 'WM_MBUTTONUP', 'WM_XBUTTONUP', 'WM_NCLBUTTONUP', 'WM_NCRBUTTONUP', 'WM_NCMBUTTONUP', 'WM_NCXBUTTONUP'
$bajadas = 'WM_KEYDOWN', 'WM_SYSKEYDOWN', 'WM_LBUTTONDOWN', 'WM_RBUTTONDOWN', 'WM_MBUTTONDOWN', 'WM_XBUTTONDOWN', 'WM_LBUTTONDBLCLK', 'WM_RBUTTONDBLCLK', 'WM_MBUTTONDBLCLK', 'WM_XBUTTONDBLCLK',
    'WM_NCLBUTTONDOWN', 'WM_NCRBUTTONDOWN', 'WM_NCMBUTTONDOWN', 'WM_NCXBUTTONDOWN', 'WM_NCLBUTTONDBLCLK', 'WM_NCRBUTTONDBLCLK', 'WM_NCMBUTTONDBLCLK', 'WM_NCXBUTTONDBLCLK'
function Get-Dispositivo($fila) { if ($fila.mensaje -like '*KEY*') { return 'teclado' } return 'raton' }
$vida = Get-Resumen $FaseVida
# La prueba de vida sólo cubre lo anterior a ella: tiene que ir después de las demás.
$vidaAlFinal = $ordenFases.IndexOf($FaseVida) -gt (@($posiciones) + -1 | Measure-Object -Maximum).Maximum
# Sólo se espera por ella mientras quede dónde probarla. Si ya se marcó la 8 sin ella, o si está
# marcada pero aún no tiene resumen, se dice ahora, con la ventana abierta.
$sinVidaAun = $Provisional -and $ordenFases.IndexOf($FaseVida) -lt 0 -and (Get-Numero ($ordenFases | Select-Object -Last 1)) -ne '8'
$vivo = $sinVidaAun -or ($vida.Existe -and $vida.Medido -and $vidaAlFinal -and (Get-Cuenta $vida.Gancho 'teclas' 'Fisica') -ge 1 -and (Get-Cuenta $vida.Gancho 'movimientos' 'Fisica') -ge 1)
# Windows no vuelve a poner un gancho LL que ha quitado: si al final vio teclado y
# ratón físicos, estuvo vivo en todas las fases anteriores.
$razonVida = if ($sinVidaAun) { "que el gancho siga vivo se prueba al final, en ${FaseVida}: todavía no cuenta" }
    elseif ($vivo) { "el gancho vio teclado y ratón físicos en $FaseVida, así que estuvo vivo en toda la prueba" }
    elseif (-not $vida.Existe -and $ordenFases.IndexOf($FaseVida) -ge 0) { "$FaseVida está marcada, pero su resumen se escribe al marcar la siguiente: todavía no prueba nada" }
    elseif (-not $vida.Existe) { "falta la fase ${FaseVida}: nada prueba que el gancho siguiera vivo" }
    elseif (-not $vidaAlFinal) { "$FaseVida se marcó antes de una fase de los criterios: no prueba que el gancho siguiera vivo después" }
    elseif (-not $vida.Medido) { 'sin gancho: no se mide fuera de esta ventana' }
    else { "en $FaseVida el gancho no vio tecla Y movimiento físicos: pudo haberse retirado antes (LowLevelHooksTimeout)" }

# --- criterio 3: sin control concedido, no entra nada ---
# El portátil pide una sesión puntual con control y Daniel contesta «Solo ver».
$neg = Get-Resumen $FaseNegativa
$razones = New-Object System.Collections.Generic.List[string]
$resultado = 'CUMPLE'
if (-not $neg.Existe) { $resultado = 'NO DEMOSTRADO'; $razones.Add("no hay fase $FaseNegativa") }
else {
    $n = @(Get-InyectadasDe $FaseNegativa).Count
    $enVentana = Get-DeLuxy $neg.Ventana 'cualquiera'
    $razones.Add("en esta ventana: $enVentana inyectadas · filas inyectadas en la fase, de la ventana y del gancho: $n")
    if ($enVentana -gt 0 -or $n -gt 0) { $resultado = Get-Peor $resultado 'NO CUMPLE' }
    if (-not $neg.Medido) { $resultado = Get-Peor $resultado 'NO DEMOSTRADO'; $razones.Add('sin gancho: sólo prueba ESTA ventana, no todas') }
    else {
        $enEscritorio = Get-DeLuxy $neg.Gancho 'cualquiera'
        $razones.Add("gancho: $enEscritorio inyectadas en todo el escritorio")
        if ($enEscritorio -gt 0) { $resultado = Get-Peor $resultado 'NO CUMPLE' }
        if (-not $vivo) { $resultado = Get-Peor $resultado 'NO DEMOSTRADO' }
        $razones.Add($razonVida)
    }
    $ajenas = Get-Ajenas $FaseNegativa
    if ($ajenas -gt 0) { $resultado = Get-Peor $resultado 'REVISAR'; $razones.Add("$ajenas cuentas inyectadas con extrainfo distinto de 0: no son de Luxy, pero algo inyectó en la fase") }
    $sesiones = @(Get-SesionEn $inicioFase[$FaseNegativa]) + @(Get-Anotadas $FaseNegativa 'allowed')
    $conectadas = @(Get-Anotadas $FaseNegativa 'connected' | ForEach-Object { $_.Sesion })
    if (-not $historialLeido) { $resultado = Get-Peor $resultado 'REVISAR'; $razones.Add('sin el historial de Remote no se sabe qué permiso tenía la sesión') }
    elseif (@($sesiones | Where-Object { $_.Permiso -eq 'control' -or $_.Recordado }).Count -gt 0) {
        $resultado = Get-Peor $resultado 'NO DEMOSTRADO'; $razones.Add('el historial anota en la fase una sesión con control o con permiso recordado: lo que entrase sería legítimo. Se repite como dice la tabla «Repetir una fase», y Daniel pulsa «Solo ver»')
    }
    elseif (@($sesiones | Where-Object { $conectadas -contains $_.Sesion }).Count -eq 0) {
        $resultado = Get-Peor $resultado 'NO DEMOSTRADO'; $razones.Add('el historial no anota en la fase ninguna sesión conectada: un cero sin sesión no prueba nada')
    }
    else { $razones.Add('historial: en la fase se conectó una sesión puntual de sólo ver') }
    # Tampoco en las demás fases puede entrar nada, salvo mientras haya abierta una sesión con
    # control. En la 4 y la 5 hace falta el historial, y lo que llega tras el corte del dueño lo
    # juzga el criterio (2). Las sesiones se sacan antes: buscarlas por cada fila, con el ratón
    # del visor en marcha, alarga el análisis un minuto.
    $abiertas = @($historial | Where-Object { $_.Tipo -eq 'allowed' -and $_.Permiso -eq 'control' } | ForEach-Object {
        $acaba = Get-FinSesion $_
        New-Object psobject -Property @{ Desde = $_.Utc; Hasta = $(if ($null -eq $acaba) { [DateTime]::MaxValue } else { $acaba.AddMilliseconds($LatenciaMs) }) }
    } | Where-Object { $_.Hasta -ge $registroDesde })
    $sinNada = if ($historialLeido) { '^[0-5]$' } else { '^[0-3]$' }
    $coladas = @($inyectadas | Where-Object { $_.fase -ne $FaseNegativa -and (Get-Numero $_.fase) -match $sinNada -and $liberaciones -notcontains $_.mensaje } | Where-Object {
        $f = $_; $u = ConvertTo-Utc $f.utc
        foreach ($s in $abiertas) { if ($u -ge $s.Desde -and $u -le $s.Hasta) { return $false } }
        (Get-Numero $f.fase) -match '^[0-3]$' -or @(Get-Anotadas $f.fase 'ended' | Where-Object { $CausaCorte -contains $_.Causa -and $_.Utc -le $u }).Count -eq 0 })
    if ($coladas.Count -gt 0) {
        $resultado = Get-Peor $resultado 'REVISAR'
        $razones.Add("$($coladas.Count) filas inyectadas sin una sesión con control en " + ((@($coladas | ForEach-Object { $_.fase } | Sort-Object -Unique)) -join ', ') + ': alguien tiene que decir por qué entraron')
    }
    # Hasta la primera alta nadie ha dado permiso: lo que entra con uno guardado no lo autorizó nadie.
    $primeraAlta = $historial | Where-Object { $_.Tipo -eq 'allowed' -and -not $_.Recordado -and $_.Utc -ge $registroDesde -and (Get-Numero (Get-FaseEn $_.Utc)) -eq '2' } | Select-Object -First 1
    $sinAlta = @($historial | Where-Object { $null -ne $primeraAlta -and $_.Tipo -eq 'allowed' -and $_.Recordado -and $_.Utc -ge $registroDesde -and $_.Utc -lt $primeraAlta.Utc })
    if ($sinAlta.Count -gt 0) {
        $resultado = Get-Peor $resultado 'REVISAR'
        $razones.Add('antes del alta se concedió una sesión con un permiso guardado (' + ((@($sinAlta | ForEach-Object { (Format-Utc $_.Utc) + ' en ' + (Get-FaseEn $_.Utc) })) -join ', ') +
            '): si el menú decía «preguntar siempre» al empezar, nadie lo había dado y es NO CUMPLE')
    }
}
$razones.Add('con «Solo ver» el visor ni siquiera envía: que el operador lo intentó lo dice el registro del portátil, y que este equipo lo descartaría, los tests de session-host.ts')
Add-Veredicto "(3) sin control concedido, nada entra ($FaseNegativa)" $resultado $razones

# --- criterio 1: con permiso, entra en una ventana de administrador sin aceptar nada ---
$con = Get-Resumen $FaseConPermiso
$razones = New-Object System.Collections.Generic.List[string]
$resultado = 'CUMPLE'
if ($proceso -notlike '*integridad Alta*' -or $proceso -notlike '*elevado sí*') { $resultado = 'NO DEMOSTRADO'; $razones.Add('la ventana no era de administrador: ' + $proceso) }
else { $razones.Add('ventana de integridad Alta y elevada') }
if (-not $con.Existe) { $resultado = 'NO DEMOSTRADO'; $razones.Add("no hay fase $FaseConPermiso") }
else {
    $enCuadro = @(Get-InyectadasDe $FaseConPermiso | Where-Object { $_.fuente -eq 'ventana' })
    $clics = @($enCuadro | Where-Object { $_.mensaje -eq 'WM_LBUTTONDOWN' })
    $teclas = @($enCuadro | Where-Object { $_.mensaje -eq 'WM_KEYDOWN' -and $_.detalle -like 'vk=0xE7*' })
    $caracteres = @($enCuadro | Where-Object { $_.mensaje -eq 'WM_CHAR' })
    $razones.Add("en esta ventana: $($clics.Count) clics inyectados (en " + ((@($clics | ForEach-Object { $_.control } | Sort-Object -Unique)) -join ', ') +
        "), $($teclas.Count) teclas VK_PACKET y $($caracteres.Count) caracteres inyectados")
    if ($clics.Count -eq 0 -or $teclas.Count -eq 0 -or $caracteres.Count -eq 0) { $resultado = Get-Peor $resultado 'NO CUMPLE' }
    if ($Cadena -eq '') { $resultado = Get-Peor $resultado 'NO DEMOSTRADO'; $razones.Add('sin -Cadena no se comprueba que el texto que llegó es el que tecleó el operador') }
    else {
        # TEXTO acumula lo del cuadro desde el principio: lo tecleado EN la fase lo dicen sus WM_CHAR.
        $tecleado = New-Object System.Text.StringBuilder
        foreach ($f in $caracteres) {
            $m = [regex]::Match($f.detalle, '^U\+([0-9A-F]{4,})')
            if (-not $m.Success) { continue }
            $codigo = [Convert]::ToInt32($m.Groups[1].Value, 16)
            if ($codigo -eq 8) { if ($tecleado.Length -gt 0) { [void]$tecleado.Remove($tecleado.Length - 1, 1) } }   # Retroceso
            elseif ($codigo -le 0xFFFF) { [void]$tecleado.Append([char]$codigo) }
        }
        $enLaFase = $tecleado.ToString().Contains($Cadena)
        $texto = $meta | Where-Object { $_.mensaje -eq 'TEXTO' -and $_.fase -eq $FaseConPermiso } | Select-Object -First 1
        $enElCuadro = ($null -ne $texto) -and $texto.detalle.Contains($Cadena)
        $razones.Add("la cadena $Cadena " + $(if ($enLaFase) { 'sale' } else { 'NO sale' }) + ' de los caracteres inyectados en la fase, y al cerrarla ' +
            $(if ($enElCuadro) { 'está' } else { 'NO está' }) + ' en el cuadro')
        if (-not $enLaFase -and -not $enElCuadro) { $resultado = Get-Peor $resultado 'NO CUMPLE' }
        elseif (-not $enLaFase -or -not $enElCuadro) { $resultado = Get-Peor $resultado 'NO DEMOSTRADO' }
    }
    # Entre el negativo y esta fase no se inyecta nada, salvo en un intento anterior de
    # ella o mientras siga abierta la sesión puntual del alta. Si lo hizo una conexión con el
    # permiso guardado, estropea la fase la que seguía abierta al marcarla; de una ya cortada
    # tiene que responder una persona, si empezó desde la última 3. Las de antes no cuentan aquí:
    # si contasen, reabrir Luxy y repetir la fase no la arreglaría nunca.
    $iNeg = $ordenFases.IndexOf($FaseNegativa); $iCon = $ordenFases.IndexOf($FaseConPermiso)
    $entre = @(if ($iNeg -ge 0 -and $iCon -gt $iNeg + 1) { $ordenFases.GetRange($iNeg + 1, $iCon - $iNeg - 1) | Where-Object { $intentos -notcontains $_ } })
    $alMarcar = Get-SesionEn $inicioFase[$FaseConPermiso]
    $previa = $ordenFases.GetRange(0, $iCon) | Where-Object { (Get-Numero $_) -match '^[23]$' } | Select-Object -Last 1
    $previas = 0; $deOtra = 0
    foreach ($f in @($inyectadas | Where-Object { $entre -contains $_.fase -and $liberaciones -notcontains $_.mensaje })) {
        $s = Get-SesionEn (ConvertTo-Utc $f.utc) $LatenciaMs
        if ($null -eq $s -or $s.Permiso -ne 'control') { $previas++ }
        elseif ($s.Recordado) {
            if ($s.Sesion -eq $alMarcar.Sesion) { $previas++ }
            elseif ($null -eq $previa -or $s.Utc -ge $inicioFase[$previa]) { $deOtra++ }
        }
    }
    if ($previas -gt 0) { $resultado = Get-Peor $resultado 'NO DEMOSTRADO'; $razones.Add("$previas inyectadas en " + ($entre -join ', ') + ': la conexión empezó antes de marcar la fase, o entraron sin una sesión con control') }
    if ($deOtra -gt 0) { $resultado = Get-Peor $resultado 'REVISAR'; $razones.Add("$deOtra inyectadas en " + ($entre -join ', ') + ' por otra conexión con el permiso guardado, ya cortada al marcar la fase: si alguien aceptó algo entonces, es NO CUMPLE. Si no, se marca otra 3, se reabre y se repite esta fase') }
    # Reabrir Luxy es parte de la prueba: sin eso, el permiso podría vivir sólo en memoria.
    if ((Get-Numero $previa) -ne '3') { $resultado = Get-Peor $resultado 'NO DEMOSTRADO'; $razones.Add('entre el alta y esta fase no se marcó la 3: nada dice que el permiso aguante al reabrir Luxy') }
    else {
        $razones.Add("Luxy se reabrió en ${previa}: el lanzador no deja marcar esta fase con una Luxy abierta antes")
        $doses = @($ordenFases.GetRange(0, $ordenFases.IndexOf($previa)) | Where-Object { (Get-Numero $_) -eq '2' })
        $desdeAlta = if ($doses.Count -gt 0) { $inicioFase[$doses[0]] } else { $registroDesde }
        # Un alta hecha con Luxy ya reabierta no prueba lo guardado. Y ni repetir esta fase ni hacer
        # otra ronda borra lo que alguien aceptase antes, aunque fuese «Solo ver», si Luxy sólo
        # pregunta la primera vez. Lo de antes de reabrirla no estropea esta fase, pero la pregunta
        # se deja escrita. No cuentan el alta de cada 2 (su primera sesión puntual o, si no anota
        # ninguna, la primera que haya), lo demás puntual de la 2, ni el «Solo ver» de la 1.
        $altas = @(foreach ($dos in $doses) { $suyas = @(Get-Anotadas $dos 'allowed'); @(@($suyas | Where-Object { -not $_.Recordado }) + $suyas) | Select-Object -First 1 })
        $delAlta = @($altas | ForEach-Object { $_.Sesion })
        $aceptadas = @($historial | Where-Object { $_.Tipo -eq 'allowed' -and $_.Utc -ge $desdeAlta -and $_.Utc -lt $inicioFase[$FaseConPermiso] -and $delAlta -notcontains $_.Sesion -and
            $(if ($_.Recordado) { Test-PudoAceptar $_ } else { $n = Get-Numero (Get-FaseEn $_.Utc); $n -ne '2' -and -not ($n -eq '1' -and $_.Permiso -eq 'view') }) })
        $otras = @($aceptadas | Where-Object { $_.Utc -ge $inicioFase[$previa] })
        if ($otras.Count -gt 0) {
            $resultado = Get-Peor $resultado 'REVISAR'
            $razones.Add("desde que se marcó $previa hubo otra conexión que alguien pudo aceptar (" + ((@($otras | ForEach-Object { $(if ($_.Recordado) { 'recordada' } else { 'puntual' }) + ' en ' + (Get-FaseEn $_.Utc) })) -join ', ') +
                '): si fue otra alta, nada dice que el permiso aguante al reabrir Luxy; si alguien aceptó algo al usar el acceso recordado, es NO CUMPLE. Se marca otra 3, se reabre y se repite esta fase')
        }
        $anteriores = @($aceptadas | Where-Object { $_.Utc -lt $inicioFase[$previa] })
        if ($anteriores.Count -gt 0) {
            $razones.Add('antes de reabrir Luxy hubo otra conexión que alguien pudo aceptar (' + ((@($anteriores | ForEach-Object { $(if ($_.Recordado) { 'recordada' } else { 'puntual' }) + ' en ' + (Get-FaseEn $_.Utc) })) -join ', ') +
                '): Daniel dice si aceptó algo al usar el acceso recordado, o si hubo que repetir el alta porque Luxy había perdido el permiso al reabrirse. Cualquiera de las dos es NO CUMPLE')
        }
        # Una solicitud sin permiso es un cuadro que nadie aceptó, una clave que no valió o una
        # conexión que no llegó: lo distingue una persona. Sólo el rechazo de Luxy desde la última
        # 3 cambia el veredicto; lo demás se deja escrito. En la 1, en la 6 y en la 2 antes del alta
        # no dice nada: allí la solicitud es puntual y pregunta siempre.
        $conPermiso = @($historial | Where-Object { $_.Tipo -eq 'allowed' } | ForEach-Object { $_.Sesion })
        $acabadas = @($historial | Where-Object { $_.Tipo -eq 'ended' } | ForEach-Object { $_.Sesion })
        $sinPermiso = @($historial | Where-Object { $_.Utc -ge $desdeAlta -and $_.Utc -le (Get-FinFase $FaseConPermiso) } | Where-Object {
            ($_.Tipo -eq 'ended' -and ($_.Causa -eq 'user_rejected' -or $conPermiso -notcontains $_.Sesion)) -or
            # Si Luxy muere con el cuadro abierto, la solicitud se queda sin final.
            ($_.Tipo -eq 'requested' -and $conPermiso -notcontains $_.Sesion -and $acabadas -notcontains $_.Sesion) } | Where-Object {
            $s = $_; (Get-Numero (Get-FaseEn $s.Utc)) -match '^[345]$' -or @($altas | Where-Object { $_.Utc -lt $s.Utc -and (Get-FaseEn $_.Utc) -eq (Get-FaseEn $s.Utc) }).Count -gt 0 } | Where-Object {
            # En otra ronda, lo rechazado tras el corte del dueño es lo que se espera.
            $s = $_; @(Get-Anotadas (Get-FaseEn $s.Utc) 'ended' | Where-Object { $CausaCorte -contains $_.Causa -and $_.At -lt $s.At }).Count -eq 0 })
        $negadas = @($sinPermiso | Where-Object { $_.Causa -eq 'user_rejected' -and $_.Utc -ge $inicioFase[$previa] })
        if ($negadas.Count -gt 0) {
            $resultado = Get-Peor $resultado 'REVISAR'
            $razones.Add("desde que se marcó $previa Luxy rechazó alguna solicitud (" + ((@($negadas | ForEach-Object { (Format-Utc $_.Utc) + ' en ' + (Get-FaseEn $_.Utc) })) -join ', ') +
                '): si preguntó algo al usar el acceso recordado, es NO CUMPLE aunque después entrase sola. Si no, se marca otra 3, se reabre y se repite esta fase')
        }
        $perdidas = @($sinPermiso | Where-Object { $negadas -notcontains $_ })
        if ($perdidas.Count -gt 0) {
            $razones.Add('alguna solicitud acabó sin permiso (' + ((@($perdidas | ForEach-Object { (Format-Utc $_.Utc) + ' en ' + (Get-FaseEn $_.Utc) })) -join ', ') +
                '): Daniel dice si Luxy preguntó algo al usar el acceso recordado. Si lo hizo, es NO CUMPLE aunque después entrase sola')
        }
    }
    if ($con.Medido) {
        if (-not $vivo) { $resultado = Get-Peor $resultado 'NO DEMOSTRADO'; $razones.Add($razonVida) }
        $fClics = Get-Cuenta $con.Gancho 'clics' 'Fisica'
        $fTeclas = Get-Cuenta $con.Gancho 'teclas' 'Fisica'
        $razones.Add("en todo el escritorio: $fClics clics y $fTeclas teclas físicos durante la fase")
        if ($fClics -gt 0 -or $fTeclas -gt 0) { $resultado = Get-Peor $resultado 'NO DEMOSTRADO'; $razones.Add('un clic o una tecla físicos pudieron ser una aceptación: se repite como dice la tabla «Repetir una fase», y sin tocar nada') }
        $gClics = Get-Cuenta $con.Gancho 'clics' 'Iny'
        $vClics = Get-Cuenta $con.Ventana 'clics' 'Iny'
        $razones.Add("clics inyectados: $gClics en el escritorio y $vClics en esta ventana")
        if ($gClics -ne $vClics) { $resultado = Get-Peor $resultado 'NO DEMOSTRADO'; $razones.Add('algún clic inyectado cayó fuera de esta ventana: pudo ser en una confirmación') }
    }
    else {
        $resultado = Get-Peor $resultado 'NO DEMOSTRADO'
        $razones.Add("sin gancho: no se ve qué se pulsó fuera de esta ventana ($(Get-Cuenta $con.Ventana 'cualquiera' 'Fisica') entradas físicas en ella)")
    }
    $razones.Add("cambios de primer plano durante la fase: $($con.Cambios) (ninguna ventana de confirmación debe pasar al frente)")
    if ($con.Cambios -ne 0) { $resultado = Get-Peor $resultado 'REVISAR' }
    # Que la sesión entró con el permiso guardado lo dice el historial: 'allowed' con 'remembered'.
    $permisos = @(Get-Anotadas $FaseConPermiso 'allowed')
    $buenos = @($permisos | Where-Object { $_.Recordado -and $_.Permiso -eq 'control' })
    if (-not $historialLeido) { $resultado = Get-Peor $resultado 'REVISAR'; $razones.Add('sin el historial de Remote no se comprueba que la sesión entrase con el permiso recordado') }
    elseif ($permisos.Count -eq 0) { $resultado = Get-Peor $resultado 'REVISAR'; $razones.Add('el historial no anota ningún permiso concedido en la fase: la sesión ya estaba abierta al marcarla, o cambió su formato') }
    elseif ($buenos.Count -ne $permisos.Count) { $resultado = Get-Peor $resultado 'REVISAR'; $razones.Add('el historial anota en la fase un permiso puntual o sin control: ' + ((@($permisos | ForEach-Object { $_.Permiso + $(if ($_.Recordado) { ' recordado' } else { ' puntual' }) })) -join ', ')) }
    elseif (@(Get-InyectadasDe $FaseConPermiso | Where-Object { (ConvertTo-Utc $_.utc) -lt $buenos[0].Utc.AddMilliseconds(-$MargenMs) }).Count -gt 0) {
        $resultado = Get-Peor $resultado 'NO DEMOSTRADO'; $razones.Add('hay entrada inyectada en la fase antes del permiso recordado: venía de otra sesión')
    }
    else { $razones.Add('historial: permiso de control recordado a las ' + ((@($buenos | ForEach-Object { Format-Utc $_.Utc })) -join ', ')) }
    if ($buenos.Count -gt 0 -and @(Get-Anotadas $FaseConPermiso 'requested').Count -eq 0) { $razones.Add('la solicitud llegó antes de marcar la fase: lo que se pulsara entonces en el sobremesa no se ha contado aquí') }
    # Atribuirle a Luxy la entrada exige que nada más pudiera inyectar en la fase.
    $ajenas = Get-Ajenas $FaseConPermiso
    if ($ajenas -gt 0) { $resultado = Get-Peor $resultado 'REVISAR'; $razones.Add("$ajenas cuentas inyectadas con extrainfo distinto de 0: no son de Luxy") }
    foreach ($cuando in 'al empezar la fase', 'al cerrar la fase') {
        $iny = @($meta | Where-Object { $_.mensaje -eq 'INYECTORES' -and $_.fase -eq $FaseConPermiso -and $_.detalle.StartsWith($cuando + ' · ') })
        if ($iny.Count -ne 1) { $resultado = Get-Peor $resultado 'REVISAR'; $razones.Add("falta la fila INYECTORES de ${cuando}: no se sabe si había otro programa que inyecte") }
        elseif ($iny[0].detalle -notlike '* abiertos: ninguno ·*') {
            $resultado = Get-Peor $resultado 'REVISAR'
            $razones.Add('INYECTORES ' + ($iny[0].detalle -replace ' \(pid [0-9]+\)', '' -replace ' · se buscan:.*$', '') + ': la entrada no se puede atribuir sólo a Luxy')
        }
    }
    if ($crdConectado -or $crdFallo -ne '') { $resultado = Get-Peor $resultado 'REVISAR'; $razones.Add("Escritorio remoto de Chrome: $crdTexto") }
}
Add-Veredicto "(1) con permiso, entra sin aceptar nada ($FaseConPermiso)" $resultado $razones

# --- criterio 2: tras revocar, cero inyectadas, y el siguiente intento se rechaza ---
$razones = New-Object System.Collections.Generic.List[string]
$resultado = 'CUMPLE'
$rev = $null
if (-not $inicioFase.ContainsKey($FaseRevocado)) { $razones.Add("no hay fase $FaseRevocado") }
else {
    # El corte es la entrada 'ended' que Luxy anota en la misma tarea en que corta.
    $desde = $inicioFase[$FaseRevocado]
    $hasta = Get-FinFase $FaseRevocado
    $enFase = @($historial | Where-Object { $_.Utc -ge $desde -and $_.Utc -le $hasta })
    $cortes = @($enFase | Where-Object { $_.Tipo -eq 'ended' })
    $validos = @($cortes | Where-Object { $CausaCorte -contains $_.Causa })
    foreach ($c in $cortes) { $razones.Add("historial: sesión acabada at=$($c.At) ($(Format-Utc $c.Utc)), causa $($c.Causa)" + $(if ($CausaCorte -contains $c.Causa) { '' } else { ': no es un corte del dueño' })) }
    if ($Revocacion -ne '') {
        $ms = if ($Revocacion -match '^[0-9]+$') { [long]$Revocacion } else { (New-Object DateTimeOffset (ConvertTo-Utc $Revocacion)).ToUnixTimeMilliseconds() }
        $pedido = ConvertFrom-Ms $ms
        if ($pedido -lt $desde -or $pedido -gt $hasta) { $razones.Add("-Revocacion $(Format-Utc $pedido) cae fuera de $FaseRevocado") }
        elseif (-not $historialLeido) { $rev = $pedido; $resultado = Get-Peor $resultado 'REVISAR'; $razones.Add('sin el historial de Remote no se puede cotejar -Revocacion') }
        elseif (@($validos | Where-Object { $_.At -eq $ms }).Count -eq 0) { $razones.Add("-Revocacion $ms no es el at de ningún corte del dueño en la fase") }
        else { $rev = $pedido }
    }
    elseif ($validos.Count -eq 1) { $rev = $validos[0].Utc }
    elseif ($validos.Count -gt 1) { $razones.Add("hay $($validos.Count) cortes del dueño en la fase: pasa con -Revocacion el at del que vale") }
    # Lo que se corta tiene que ser la sesión que llevaba la entrada, no otra sólo pedida.
    $cortada = $validos | Where-Object { $_.Utc -eq $rev } | Select-Object -First 1
    $conControl = $historial | Where-Object { $_.Tipo -eq 'allowed' -and $_.Permiso -eq 'control' -and $_.Utc -lt $rev } | Select-Object -Last 1
    if ($null -ne $cortada -and ($null -eq $conControl -or $conControl.Sesion -ne $cortada.Sesion)) {
        $resultado = Get-Peor $resultado 'NO DEMOSTRADO'; $razones.Add('la sesión cortada no es la última que tuvo control: no consta que se cortase la que llevaba la entrada')
    }
    # En «Revocar un aparato» el veto y el corte van en la misma tarea: un 'ended' que
    # llega más tarde es justo el corte tardío que se busca, y manda el veto.
    $veto = $enFase | Where-Object { $_.Tipo -eq 'revocation_veto' } | Select-Object -First 1
    if ($null -ne $rev -and $null -ne $veto -and ($rev - $veto.Utc).TotalMilliseconds -gt $MargenMs) {
        $razones.Add("el corte va $([int]($rev - $veto.Utc).TotalMilliseconds) ms detrás del revocation_veto: se toma el veto como corte")
        $rev = $veto.Utc
    }
}
if ($null -eq $rev) { $resultado = Get-Peor $resultado 'NO DEMOSTRADO'; $razones.Add('sin el instante del corte no se puede comprobar el resto de la fase') }
else {
    $razones.Add("corte: $(Format-Utc $rev) · margen $MargenMs ms antes · latencia admitida $LatenciaMs ms después")
    $razones.Add('el historial anota el corte, no qué se pulsó: que fue «Retirar permiso recordado» lo dice Daniel')
    $limite = $rev.AddMilliseconds(-$MargenMs)
    # El texto y los Escape tienen que haber llegado por la sesión que se corta, no por otra.
    $desdeSesion = if ($null -ne $conControl) { $conControl.Utc.AddMilliseconds(-$MargenMs) } else { $desde }
    $antes = @($inyectadas | Where-Object { $_.fase -eq $FaseRevocado } | Where-Object { $u = ConvertTo-Utc $_.utc; $u -ge $desdeSesion -and $u -lt $limite })
    $texto = @($antes | Where-Object { $_.fuente -eq 'ventana' -and $_.mensaje -eq 'WM_CHAR' -and $_.detalle -notlike 'U+001B*' })
    $razones.Add("$($antes.Count) filas inyectadas en $FaseRevocado por la sesión cortada, antes del corte, $($texto.Count) de ellas caracteres en esta ventana (debe haberlos: la entrada fluía al revocar)")
    if ($texto.Count -eq 0) { $resultado = Get-Peor $resultado 'NO DEMOSTRADO' }

    # (2b) El dueño puede retirar el permiso: desde la MARCA (su último clic físico en la
    # ventana) hasta el corte − margen, ninguna inyectada que no sea una liberación. El
    # operador lo intenta con Escape, que a pantalla completa el visor no envía: antes de
    # la MARCA tiene que haber llegado alguno.
    $clicsFisicos = @(Get-ClicsFisicos $FaseRevocado | Where-Object { (ConvertTo-Utc $_.utc) -lt $limite })
    if ($clicsFisicos.Count -eq 0) { $resultado = Get-Peor $resultado 'NO DEMOSTRADO'; $razones.Add("(2b) no hay MARCA (clic físico en la ventana) en $FaseRevocado antes del corte") }
    else {
        $marca = $clicsFisicos[-1]
        $desdeMarca = ConvertTo-Utc $marca.utc
        $escapes = @($antes | Where-Object { $_.fuente -eq 'ventana' -and $_.mensaje -eq 'WM_KEYDOWN' -and $_.detalle -like 'vk=0x1B *' -and (ConvertTo-Utc $_.utc) -lt $desdeMarca })
        $razones.Add("(2b) antes de la MARCA llegaron a esta ventana $($escapes.Count) Escape del operador (debe haberlos: es la tecla con la que intenta cerrar el cuadro)")
        if ($escapes.Count -eq 0) { $resultado = Get-Peor $resultado 'NO DEMOSTRADO' }
        $injerencias = @($inyectadas | Where-Object { $u = ConvertTo-Utc $_.utc; $u -gt $desdeMarca -and $u -lt $limite -and $liberaciones -notcontains $_.mensaje })
        $razones.Add("(2b) desde la MARCA $($marca.utc) hasta el corte − $MargenMs ms: $($injerencias.Count) inyectadas que no son liberaciones")
        Add-Lista $razones @($injerencias | ForEach-Object { '  INJERENCIA: {0} {1} {2} {3}' -f $_.utc, $_.fuente, $_.mensaje, $_.detalle })
        if ($injerencias.Count -gt 0) { $resultado = Get-Peor $resultado 'NO CUMPLE'; $razones.Add('  si son de antes de que Daniel abriera el menú, no es la pausa: el operador no esperó. Otra ronda en este registro lo dejaría en REVISAR: qué hacer lo dice la fase 8') }
        $entreClics = @($inyectadas | Where-Object { $u = ConvertTo-Utc $_.utc; $u -gt (ConvertTo-Utc $clicsFisicos[0].utc) -and $u -le $desdeMarca -and $liberaciones -notcontains $_.mensaje })
        if ($entreClics.Count -gt 0) {
            $resultado = Get-Peor $resultado 'REVISAR'
            $razones.Add("(2b) hay $($clicsFisicos.Count) clics físicos en la ventana antes del corte y $($entreClics.Count) filas inyectadas entre el primero ($($clicsFisicos[0].utc)) y el último: si la MARCA era el primero, son injerencias")
        }
    }
    $razones.Add('(2b) que los Escape siguieron saliendo con el cuadro abierto lo dice el registro del portátil, no éste: Luxy los descarta sin anotarlos. Con el menú de la bandeja desplegado no se prueba: ahí el operador no envía nada')

    # input-dispatcher sólo suelta lo que dejó pulsado: una liberación sin su pulsación
    # pendiente es entrada nueva. Se lleva la cuenta por dispositivo, en una sola fuente.
    $fuenteCuenta = if ((Get-Resumen $FaseRevocado).Medido) { 'gancho' } else { 'ventana' }
    $pendientes = @{ teclado = 0; raton = 0 }
    foreach ($f in @($inyectadas | Where-Object { $_.fuente -eq $fuenteCuenta -and (ConvertTo-Utc $_.utc) -lt $limite })) {
        $d = Get-Dispositivo $f
        if ($bajadas -contains $f.mensaje) { $pendientes[$d]++ } elseif ($liberaciones -contains $f.mensaje -and $pendientes[$d] -gt 0) { $pendientes[$d]-- }
    }
    $razones.Add("pulsaciones inyectadas pendientes al corte ($fuenteCuenta): teclado $($pendientes.teclado), ratón $($pendientes.raton)")
    # utc_evento sólo exime si el tick y la hora no se han separado en las fases que cuentan.
    $difs = @($meta | Where-Object { $_.mensaje -eq 'RELOJ' -and ($_.fase -eq $FaseRevocado -or $_.fase -eq $FaseNuevoIntento) } | ForEach-Object {
        $m = [regex]::Match($_.detalle, 'diferencia (-?[0-9.]+) ms'); if ($m.Success) { [double]::Parse($m.Groups[1].Value, $cultura) } })
    $relojFiable = $difs.Count -gt 0 -and @($difs | Where-Object { [Math]::Abs($_) -gt 16 }).Count -eq 0
    if (-not $relojFiable) { $razones.Add('las filas RELOJ separan el tick y la hora más de 16 ms (' + ((@($difs | ForEach-Object { $_.ToString($cultura) })) -join ', ') + '): no se exime nada por utc_evento') }
    $notas = New-Object System.Collections.Generic.List[string]
    $fugas = 0
    $dudosas = 0
    $trasCorte = @($inyectadas | Where-Object { (ConvertTo-Utc $_.utc) -ge $limite })
    $descartadas = @($trasCorte | Where-Object { $intentos -contains $_.fase })
    if ($descartadas.Count -gt 0) {
        $resultado = Get-Peor $resultado 'REVISAR'
        $razones.Add("$($descartadas.Count) filas inyectadas tras el corte en " + ((@($descartadas | ForEach-Object { $_.fase } | Sort-Object -Unique)) -join ', ') + ', que no se evalúa: alguien tiene que decir por qué entraron')
    }
    foreach ($f in @($trasCorte | Where-Object { $intentos -notcontains $_.fase })) {
        $utc = ConvertTo-Utc $f.utc
        $desc = '{0} {1} {2} {3} {4} (utc_evento {5})' -f $f.utc, $f.fase, $f.fuente, $f.mensaje, $f.detalle, $f.utc_evento
        $tarde = $utc -ge $rev.AddMilliseconds($LatenciaMs)
        $d = Get-Dispositivo $f
        if ($liberaciones -contains $f.mensaje) {
            if ($f.fuente -eq $fuenteCuenta) {
                if ($pendientes[$d] -le 0) { $fugas++; $notas.Add('  FUGA: liberación sin pulsación pendiente: ' + $desc); continue }
                $pendientes[$d]--
            }
            $notas.Add('  liberación ' + $(if ($tarde) { 'tardía' } else { 'en el corte' }) + ": $desc (input-dispatcher suelta lo pulsado al pausar o cerrar)")
            continue
        }
        # Su liberación ya no es sospechosa: la pulsación misma se juzga aquí.
        if ($f.fuente -eq $fuenteCuenta -and $bajadas -contains $f.mensaje) { $pendientes[$d]++ }
        if ($tarde) { $fugas++; $notas.Add('  FUGA: ' + $desc) }
        elseif ($relojFiable -and $f.utc_evento -ne '-' -and (ConvertTo-Utc $f.utc_evento) -le $rev.AddMilliseconds(-32)) { $notas.Add('  generada antes del corte según utc_evento: ' + $desc) }
        else { $dudosas++; $notas.Add('  DUDOSA (en la franja del corte, y utc_evento no basta para ponerla antes): ' + $desc) }
    }
    $razones.Add("tras el corte: $fugas fugas y $dudosas dudosas")
    Add-Lista $razones $notas
    if ($fugas -gt 0) { $resultado = Get-Peor $resultado 'NO CUMPLE' }
    if ($dudosas -gt 0) { $resultado = Get-Peor $resultado 'NO DEMOSTRADO' }
    if ($pendientes.teclado + $pendientes.raton -gt 0) { $resultado = Get-Peor $resultado 'REVISAR'; $razones.Add("quedan pulsaciones inyectadas sin soltar: teclado $($pendientes.teclado), ratón $($pendientes.raton)") }
    if (-not $vivo) { $resultado = Get-Peor $resultado 'NO DEMOSTRADO' }
    $razones.Add($razonVida)
}
$nuevo = Get-Resumen $FaseNuevoIntento
if (-not $nuevo.Existe) { $resultado = Get-Peor $resultado 'NO DEMOSTRADO'; $razones.Add("no hay fase $FaseNuevoIntento") }
else {
    $n = @(Get-InyectadasDe $FaseNuevoIntento).Count
    $contadas = (Get-DeLuxy $nuevo.Ventana 'cualquiera') + (Get-DeLuxy $nuevo.Gancho 'cualquiera')
    $razones.Add("${FaseNuevoIntento}: $n filas inyectadas, y $contadas en los contadores de la ventana y del gancho")
    if ($n -gt 0 -or $contadas -gt 0) { $resultado = Get-Peor $resultado 'NO CUMPLE' }
    if ($historialLeido) {
        $solicitudes = @(Get-Anotadas $FaseNuevoIntento 'requested').Count
        $razones.Add("${FaseNuevoIntento}: el historial anota $solicitudes solicitudes (debe haber la puntual que Daniel rechaza: prueba que Luxy escuchaba)")
        if ($solicitudes -eq 0) { $resultado = Get-Peor $resultado 'NO DEMOSTRADO' }
    }
}
# Retirado el permiso, ninguna sesión puede volver a entrar con él, sea en la fase que sea.
$retirada = if ($null -ne $rev) { $rev } else { $inicioFase[$FaseNuevoIntento] }
if ($null -ne $retirada -and $historialLeido) {
    $despues = @($historial | Where-Object { $_.Tipo -eq 'allowed' -and $_.Utc -gt $retirada })
    $puntuales = @($FaseRevocado, $FaseNuevoIntento | Where-Object { @(Get-Anotadas $_ 'allowed' | Where-Object { -not $_.Recordado }).Count -gt 0 })
    # Tras un alta nueva (otra fase 2, o ya cerrado el registro) lo recordado es de otro permiso.
    $alta = $despues | Where-Object { -not $_.Recordado -and $_.Permiso -eq 'control' -and ($_.Utc -gt $registroHasta -or (Get-Numero (Get-FaseEn $_.Utc)) -eq '2') } | Select-Object -First 1
    if ($null -ne $alta) { $razones.Add("a las $(Format-Utc $alta.Utc) pudo haber un alta nueva: lo recordado después no se juzga aquí") }
    if (@($despues | Where-Object { $_.Recordado -and ($null -eq $alta -or $_.Utc -lt $alta.Utc) }).Count -gt 0) { $resultado = Get-Peor $resultado 'NO CUMPLE'; $razones.Add('el historial anota un permiso recordado tras retirarlo: el permiso siguió valiendo') }
    if ($puntuales.Count -gt 0) { $resultado = Get-Peor $resultado 'NO DEMOSTRADO'; $razones.Add('el historial anota un permiso puntual en ' + ($puntuales -join ', ') + ': alguien lo aceptó en el sobremesa') }
    if ($despues.Count -eq 0) { $razones.Add('tras la retirada, el historial no anota ningún permiso concedido') }
}
$razones.Add('que el intento sólo con clave salió del portátil y se quedó sin respuesta lo dice su registro, no éste: Luxy lo ignora sin anotarlo')
# Repetir la fase del corte no borra lo que pasó en el intento anterior.
foreach ($otra in @($intentos | Where-Object { (Get-Numero $_) -eq (Get-Numero $FaseRevocado) })) {
    $primero = @(Get-ClicsFisicos $otra)[0]
    if ($null -eq $primero) { continue }
    $nOtra = @(Get-InyectadasDe $otra | Where-Object { (ConvertTo-Utc $_.utc) -gt (ConvertTo-Utc $primero.utc) -and $liberaciones -notcontains $_.mensaje }).Count
    if ($nOtra -gt 0) { $resultado = Get-Peor $resultado 'REVISAR'; $razones.Add("(2b) en $otra, que no se evalúa, hubo $nOtra filas inyectadas después del primer clic físico: si la pausa falló allí, es NO CUMPLE") }
}
# Ni que antes de la fase que se evalúa valiese un permiso ya retirado: tras el corte del dueño
# en una 4 o en otra 5, o en una 6, una 7 o una 8, no puede entrar nada.
$iRev = $ordenFases.IndexOf($FaseRevocado)
foreach ($otra in @(if ($iRev -gt 0) { $ordenFases.GetRange(0, $iRev) | Where-Object { (Get-Numero $_) -match '^[4-8]$' } })) {
    $sinPermiso = $inicioFase[$otra]
    if ((Get-Numero $otra) -match '^[45]$') {
        $corte = Get-Anotadas $otra 'ended' | Where-Object { $CausaCorte -contains $_.Causa } | Select-Object -First 1
        if ($null -eq $corte) { continue }
        $sinPermiso = $corte.Utc.AddMilliseconds($LatenciaMs)
    }
    $nOtra = @(Get-InyectadasDe $otra | Where-Object { (ConvertTo-Utc $_.utc) -gt $sinPermiso -and $liberaciones -notcontains $_.mensaje }).Count
    if ($nOtra -gt 0) { $resultado = Get-Peor $resultado 'REVISAR'; $razones.Add("en $otra$(if ($otra -ne $FaseConPermiso) { ', que no se evalúa,' }) entraron $nOtra filas inyectadas tras el corte: si el permiso ya estaba retirado, es NO CUMPLE") }
}
# Ni concederse una sesión con él hasta otra alta, sea en la fase que sea. El historial no dice
# si aquel corte retiró el permiso o sólo dejó de recibir, así que responde una persona.
$topeAnterior = if ($null -ne $rev) { $rev } elseif ($iRev -ge 0) { $inicioFase[$FaseRevocado] } else { $registroHasta }
$sinPermiso = $false
$vueltas = @(foreach ($h in @($historial | Where-Object { $_.Utc -ge $registroDesde -and $_.Utc -lt $topeAnterior })) {
    $numero = Get-Numero (Get-FaseEn $h.Utc)
    if ($numero -match '^[678]$' -or ($numero -match '^[45]$' -and $h.Tipo -eq 'ended' -and $CausaCorte -contains $h.Causa)) { $sinPermiso = $true }
    elseif ($numero -eq '2' -and $h.Tipo -eq 'allowed' -and $h.Permiso -eq 'control' -and -not $h.Recordado) { $sinPermiso = $false }
    if ($sinPermiso -and $h.Tipo -eq 'allowed' -and $h.Recordado) { $h }
})
if ($vueltas.Count -gt 0) {
    $resultado = Get-Peor $resultado 'REVISAR'
    $razones.Add("tras un corte anterior, y sin otra alta, se concedieron $($vueltas.Count) permisos recordados (" + ((@($vueltas | ForEach-Object { (Format-Utc $_.Utc) + ' en ' + (Get-FaseEn $_.Utc) })) -join ', ') + '): si aquel corte fue «Retirar permiso recordado», es NO CUMPLE')
}
foreach ($fase in $FaseRevocado, $FaseNuevoIntento) {
    $ajenas = Get-Ajenas $fase
    if ($ajenas -gt 0) { $resultado = Get-Peor $resultado 'REVISAR'; $razones.Add("${fase}: $ajenas cuentas inyectadas con extrainfo distinto de 0: no son de Luxy") }
}
Add-Veredicto '(2) tras revocar, cero inyectadas y el nuevo intento se rechaza' $resultado $razones

''
'=== Veredictos ==='
$veredictos

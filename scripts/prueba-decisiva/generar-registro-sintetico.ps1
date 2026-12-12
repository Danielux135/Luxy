# Escribe un registro con las fases de la prueba decisiva usando las funciones
# reales de la ventana (por reflexión) y eventos sintéticos. No abre ninguna
# ventana, no instala ganchos ni envía entrada: sirve para probar analizar-registro.ps1.
# Deja también revocacion.txt, con el instante del corte en milisegundos.
#
#   limpio               todo como debe salir, con un retroceso mientras teclea
#   fuga                 un clic inyectado sin permiso y una tecla 300 ms después del corte
#   sin-gancho           como limpio, pero sin gancho global
#   sin-pausa            tras la MARCA entran tres teclas inyectadas antes del corte
#   sin-marca            Daniel no hace el clic de MARCA en la fase 5
#   teclado-muerto       el gancho de teclado deja de llamarse desde la fase 3
#   teclado-error        el gancho de teclado no llegó a instalarse (el de ratón sí)
#   inyector             la lista de inyectores encuentra un proceso abierto (explorer)
#   extrainfo            toda la entrada de la fase 4 lleva extrainfo 0x4C4C
#   extrainfo-suelta     además de la buena, un movimiento con extrainfo en la fase 4
#   marcado-tarde        la conexión y C4 caen en la fase 3; en la 4, un clic y una letra
#   fisica-en-4          una tecla física durante la fase 4
#   repetida             la fase 4 sale mal por una tecla física y se repite como 4b
#   clic-fuera           un clic inyectado de la fase 4 cae en otra ventana
#   primer-plano         otra ventana pasa al frente durante la fase 4
#   liberaciones         tras el corte, sólo liberaciones sin su pulsación, durante 2 s
#   pulsada-al-cortar    una tecla sin soltar al corte, y su liberación después
#   par-en-el-corte      una pulsación y su liberación 5 ms antes del corte, con la hora escrita
#   tope-cola            la cola del gancho está llena y una fuga tras el corte no deja fila
#   cola-al-cerrar       4500 inyectadas en la cola al cerrar la ventana
#   reloj                utc_evento 90 ms por detrás de utc, y una fuga justo tras el corte
#   vida-antes           7-vida se marca primero; después mueren los dos ganchos
#   gancho-ciego         en las fases 4 y 5 el gancho no ve las teclas que sí llegan a la ventana
#   entra-en-0           en la calibración entra un clic inyectado
#   entra-en-2           en la fase 2 entra un movimiento inyectado
#   uno-repetida         en la fase 1 entra un clic inyectado y se repite, limpia, como 1b
#   sin-escape           en la fase 5 el operador no manda ningún Escape antes de la MARCA
#   sin-c5               en la fase 5 sólo llegan los Escape: no entra texto
#   dos-clics            tras la MARCA entran tres teclas inyectadas, y Daniel repite el clic
#   cinco-repetida       lo mismo, pero Daniel empieza de nuevo en 5b
#   boton-sin-soltar     como pulsada-al-cortar, pero su liberación no llega nunca
#   seis-repetida        en la 6 entra una letra, y se repite, limpia, como 6b
#   sin-cerrar           con la ventana abierta en 8-revision: aún no hay FIN
#   entra-en-6           en el nuevo intento entra una tecla inyectada
#   uno-en-6             en el nuevo intento entra un solo movimiento inyectado: una fila
#   uno-en-1             sin permiso entra un solo movimiento inyectado: una fila
param([string]$Variante = 'limpio', [string]$Dir = '')
$ErrorActionPreference = 'Stop'
$raiz = if ($PSScriptRoot) { $PSScriptRoot } else { (Get-Location).ProviderPath }
Set-Location -LiteralPath $raiz
Add-Type -AssemblyName System.Windows.Forms
Add-Type -Path (Join-Path $raiz 'ventana-prueba-entrada.cs') -ReferencedAssemblies System.Windows.Forms, System.Drawing
$T = [LuxyPruebaEntrada]
$F = [Reflection.BindingFlags]'NonPublic,Public,Static'
$FN = [Reflection.BindingFlags]'NonPublic'
function Llamar([string]$nombre, [object[]]$argumentos) {
    $metodo = $T.GetMethod($nombre, $F)
    if ($null -eq $argumentos) { $argumentos = @() }
    $parametros = $metodo.GetParameters()
    $valores = New-Object 'object[]' $parametros.Length
    for ($i = 0; $i -lt $parametros.Length; $i++) {
        $valor = $argumentos[$i]
        if ($null -ne $valor) { $valor = [System.Management.Automation.LanguagePrimitives]::ConvertTo($valor, $parametros[$i].ParameterType) }
        $valores[$i] = $valor
    }
    return $metodo.Invoke($null, $valores)
}
function Poner([string]$campo, $valor) { $T.GetField($campo, $F).SetValue($null, $valor) }
function Leer([string]$campo) { return , $T.GetField($campo, $F).GetValue($null) }
$tEvento = $T.GetNestedType('Evento', $FN)
$tLectura = $T.GetNestedType('Lectura', $FN)
$tEventoGancho = $T.GetNestedType('EventoGancho', $FN)
function Tick { return [BitConverter]::ToUInt32([BitConverter]::GetBytes([Environment]::TickCount), 0) }
function L([uint32]$dispositivo, [uint32]$origen) {
    $l = [Activator]::CreateInstance($tLectura, $true)
    $tLectura.GetField('Ok').SetValue($l, $true)
    $tLectura.GetField('Dispositivo').SetValue($l, $dispositivo)
    $tLectura.GetField('Origen').SetValue($l, $origen)
    return $l
}
function Ventana([int]$msg, [long]$w, [long]$l, $lectura, [string]$control, [long]$extra = 0) {
    $e = [Activator]::CreateInstance($tEvento, $true)
    $tEvento.GetField('Msg').SetValue($e, $msg)
    $tEvento.GetField('Hwnd').SetValue($e, [IntPtr]0x1234)
    $tEvento.GetField('W').SetValue($e, [IntPtr]$w)
    $tEvento.GetField('L').SetValue($e, [IntPtr]$l)
    $tEvento.GetField('Utc').SetValue($e, [DateTime]::UtcNow)
    $tEvento.GetField('Ms').SetValue($e, [long]0)
    $tEvento.GetField('Tick').SetValue($e, (Tick))
    $tEvento.GetField('Extra').SetValue($e, [long]$extra)
    $tEvento.GetField('Bucle').SetValue($e, $lectura)
    $tEvento.GetField('Despacho').SetValue($e, $lectura)
    $tEvento.GetField('Enviado').SetValue($e, [uint32]0)
    $tEvento.GetField('Control').SetValue($e, $control)
    $tEvento.GetField('Propagado').SetValue($e, $false)
    [void](Llamar 'Registrar' @($e))
}
# Un gancho que Windows ha quitado no llama a AnotarGancho: el evento no deja rastro.
$vivo = @{ teclado = $true; raton = $true }
function Gancho([bool]$teclado, [int]$msg, [bool]$inyectada, [bool]$texto, [long]$extra = 0) {
    if ($teclado -and -not $vivo.teclado) { return }
    if (-not $teclado -and -not $vivo.raton) { return }
    [void](Llamar 'AnotarGancho' @($teclado, $msg, $inyectada, $false, $texto, (Tick), [long]$extra, 10, 20, [uint32]0))
}
function Fase([string]$nombre) {
    [IO.File]::WriteAllText((Join-Path $Dir 'fase.txt'), $nombre)
    [void](Llamar 'LeerFase' @($false))
    [void](Llamar 'VaciarGancho')
}
function Fisica {
    Gancho $true 0x100 $false $false
    Gancho $false 0x200 $false $false
}
# Un carácter de texto por la vía de Luxy (VK_PACKET), en la ventana y en el gancho.
function Letra([char]$c, [long]$extra = 0) {
    Gancho $true 0x100 $true $true $extra
    Ventana 0x100 0xE7 0x00610001 (L 1 2) 'texto' $extra
    Ventana 0x102 ([int]$c) 0x00610001 (L 0 0) 'texto' $extra
    Gancho $true 0x101 $true $true $extra
    Ventana 0x101 0xE7 0xC0610001 (L 1 2) 'texto' $extra
}
# Una tecla con su código, no VK_PACKET. Retroceso y Escape dan además su carácter de control.
function Tecla([int]$vk, [int]$scan) {
    $l = 1 + $scan * 0x10000
    Gancho $true 0x100 $true $false
    Ventana 0x100 $vk $l (L 1 2) 'texto'
    Ventana 0x102 $vk $l (L 0 0) 'texto'
    Gancho $true 0x101 $true $false
    Ventana 0x101 $vk ($l + 0xC0000000) (L 1 2) 'texto'
}
function Clic([string]$control, [long]$extra = 0) {
    Gancho $false 0x201 $true $false $extra
    Ventana 0x201 1 0x00140010 (L 2 2) $control $extra
    Gancho $false 0x202 $true $false $extra
    Ventana 0x202 0 0x00140010 (L 2 2) $control $extra
}
# La MARCA de la fase 5: un clic FÍSICO de Daniel en la zona.
function Marca {
    Gancho $false 0x201 $false $false
    Ventana 0x201 1 0x00140010 (L 2 1) 'zona'
    Gancho $false 0x202 $false $false
    Ventana 0x202 0 0x00140010 (L 2 1) 'zona'
}

# La fase 5 hasta la MARCA: C5, dos Escape para ver que salen del visor, y el clic de Daniel.
function Empezar-Corte {
    if ($Variante -ne 'sin-c5') { foreach ($c in [char[]]'c5') { Letra $c } }
    if ($Variante -ne 'sin-escape') { Tecla 0x1B 1; Tecla 0x1B 1 }
    Start-Sleep -Milliseconds 40
    if ($Variante -ne 'sin-marca') { Marca }
}
# La pausa falla: con el menú abierto siguen entrando teclas.
function Colar-Teclas {
    for ($i = 0; $i -lt 3; $i++) {
        Start-Sleep -Milliseconds 60
        Gancho $true 0x100 $true $false
        Gancho $true 0x101 $true $false
    }
}

# La lista de inyectores busca nombres que no existen, para que la fila diga
# «ninguno» como en una prueba bien preparada, esté abierto lo que esté en este PC.
# En «inyector» busca explorer, que siempre está abierto.
$lista = [string[]]$T.GetField('INYECTORES', $F).GetValue($null)
for ($i = 0; $i -lt $lista.Length; $i++) { $lista[$i] = 'no-existe-inyector-' + $i }
if ($Variante -eq 'inyector') { $lista[0] = 'explorer' }

[void](Llamar 'AbrirRegistro' @($Dir, 'PID 4242 · integridad Alta (0x3000) · elevado sí · tipo de elevación Full (elevado con UAC) · UIAccess 0 · sesión 1 · en job no'))
if ($Variante -ne 'sin-gancho') {
    Poner 'ganchoInstalado' $true
    Poner 'ganchosPuestos' $true
    Poner 'estadoGanchos' 'teclado activo · ratón activo · primer plano activo'
}
if ($Variante -eq 'teclado-error') {
    Poner 'estadoGanchos' 'teclado ERROR 5 · ratón activo · primer plano activo'
    $vivo.teclado = $false
}
$cuadro = New-Object System.Windows.Forms.TextBox
Poner 'cuadro' $cuadro

if ($Variante -eq 'vida-antes') {
    Fase '7-vida'
    Fisica
    $vivo.teclado = $false
    $vivo.raton = $false
}
Fase '0-calibracion'
Ventana 0x201 1 0x00140010 (L 2 1) 'zona'
Fisica
if ($Variante -eq 'entra-en-0') { Clic 'zona' }
Fase '1-negativo-sin-grant'
Fisica
Start-Sleep -Milliseconds 20
if ($Variante -eq 'fuga') { Gancho $false 0x201 $true $false }
if ($Variante -eq 'uno-en-1') { Gancho $false 0x200 $true $false }
# En vida-antes, el clic del operador cae en otra ventana: sólo lo vería el gancho, ya muerto.
if ($Variante -eq 'vida-antes') { Gancho $false 0x201 $true $false }
if ($Variante -eq 'uno-repetida') { Clic 'zona'; Start-Sleep -Milliseconds 20; Fase '1b-negativo-sin-grant'; Fisica; Start-Sleep -Milliseconds 20 }
Fase '2-autorizacion'
Gancho $false 0x201 $false $false
Start-Sleep -Milliseconds 20
if ($Variante -eq 'entra-en-2') { Gancho $false 0x200 $true $false }
Fase '3-reapertura'
if ($Variante -eq 'teclado-muerto') { $vivo.teclado = $false }
if ($Variante -eq 'marcado-tarde') {
    Start-Sleep -Milliseconds 300          # más que la latencia: la sesión del alta ya acabó
    Gancho $false 0x201 $false $false      # Daniel acepta con un clic físico: sólo se cuenta
    Clic 'zona'
    Clic 'texto'
    foreach ($c in [char[]]'k3x9') { Letra $c }
    $cuadro.Text = 'k3x9'
}
Fase '4-reconexion-con-grant'
if ($Variante -eq 'gancho-ciego') { $vivo.teclado = $false }
if ($Variante -eq 'marcado-tarde') {
    Clic 'zona'
    Letra 'z'
    $cuadro.Text = 'k3x9z'
}
else {
    $extra = if ($Variante -eq 'extrainfo') { 0x4C4C } else { 0 }
    Clic 'zona' $extra
    Clic 'texto' $extra
    if ($Variante -eq 'limpio') {
        foreach ($c in [char[]]'k3z') { Letra $c }
        Tecla 0x08 0x0E
        foreach ($c in [char[]]'x9') { Letra $c }
    }
    else { foreach ($c in [char[]]'k3x9') { Letra $c $extra } }
    $cuadro.Text = 'k3x9'
    if ($Variante -eq 'extrainfo-suelta') { Gancho $false 0x200 $true $false 0x4C4C }
    if ($Variante -in 'fisica-en-4', 'repetida') { Gancho $true 0x100 $false $false }
    if ($Variante -eq 'clic-fuera') { Gancho $false 0x201 $true $false; Gancho $false 0x202 $true $false }
    if ($Variante -eq 'primer-plano') { [void](Llamar 'RevisarPrimerPlano' @([IntPtr]::Zero, (Tick), 'prueba')) }
}
if ($Variante -eq 'repetida') {
    Fase '3b-reapertura'
    Fase '4b-reconexion-con-grant'
    Clic 'zona'
    Clic 'texto'
    foreach ($c in [char[]]'k3x9') { Letra $c }
    $cuadro.Text = 'k3x9k3x9'
}
if ($Variante -eq 'reloj') { Poner 'utcReferencia' ([DateTime]$T.GetField('utcReferencia', $F).GetValue($null)).AddMilliseconds(-90) }
Fase '5-revocado'
Empezar-Corte
$cuadro.Text = 'k3x9c5'
if ($Variante -in 'sin-pausa', 'dos-clics', 'cinco-repetida') { Colar-Teclas }
if ($Variante -eq 'dos-clics') { Start-Sleep -Milliseconds 40; Marca }
if ($Variante -eq 'cinco-repetida') { Fase '5b-revocado'; Empezar-Corte }
if ($Variante -in 'pulsada-al-cortar', 'boton-sin-soltar') {
    # Un botón que el operador dejó pulsado antes de la MARCA: se apunta con su hora de antes.
    $pulsado = [Activator]::CreateInstance($tEventoGancho, $true)
    $tEventoGancho.GetField('Teclado').SetValue($pulsado, $false)
    $tEventoGancho.GetField('Msg').SetValue($pulsado, 0x201)
    $tEventoGancho.GetField('Tick').SetValue($pulsado, [uint32]((Tick) - 30))
    $tEventoGancho.GetField('Utc').SetValue($pulsado, [DateTime]::UtcNow.AddMilliseconds(-30))
    $tEventoGancho.GetField('Fase').SetValue($pulsado, '5-revocado')
    (Leer 'colaGancho').Insert(0, $pulsado)
    $enFase = Leer 'ganchoFase'
    $cuentas = $enFase.GetType().GetField('Cualquiera').GetValue($enFase)
    $cuentas[0]++
}
Start-Sleep -Milliseconds 120
$rev = [DateTimeOffset]::UtcNow.ToUnixTimeMilliseconds()
if ($Variante -eq 'par-en-el-corte') {
    # Las horas se escriben, 5 ms antes del corte: si se esperase, dependerían de lo cargado
    # que esté el equipo, y a más de 20 ms el par ya no cae en la franja.
    Gancho $true 0x100 $true $false
    Gancho $true 0x101 $true $false
    $cola = Leer 'colaGancho'
    foreach ($e in $cola[$cola.Count - 2], $cola[$cola.Count - 1]) { $tEventoGancho.GetField('Utc').SetValue($e, [DateTimeOffset]::FromUnixTimeMilliseconds($rev - 5).UtcDateTime) }
}
if ($Variante -eq 'reloj') { Gancho $true 0x100 $true $true }
Start-Sleep -Milliseconds 30
if ($Variante -eq 'pulsada-al-cortar') { Gancho $false 0x202 $true $false }
if ($Variante -eq 'fuga') { Start-Sleep -Milliseconds 270; Gancho $true 0x100 $true $true; Start-Sleep -Milliseconds 1500 }
if ($Variante -eq 'liberaciones') {
    for ($i = 0; $i -lt 6; $i++) {
        Start-Sleep -Milliseconds 300
        Gancho $true 0x101 $true $true
        Ventana 0x101 0xE7 0xC0610001 (L 1 2) 'texto'
        if ($i % 2 -eq 0) { Gancho $false 0x202 $true $false; Ventana 0x202 0 0x00140010 (L 2 2) 'zona' }
    }
}
if ($Variante -eq 'tope-cola') {
    # La cola se llena con huecos, que se quitan antes de escribir: la fuga se descarta
    # en AnotarGancho como con 50.000 inyectadas reales, sin escribir 50.000 filas.
    Start-Sleep -Milliseconds 300
    $cola = Leer 'colaGancho'
    $antes = $cola.Count
    $huecos = [Array]::CreateInstance($tEventoGancho, [int]$T.GetField('TOPE_COLA_GANCHO', $F).GetValue($null) - $antes)
    [void]$cola.GetType().GetMethod('AddRange').Invoke($cola, @(, $huecos))
    Gancho $true 0x100 $true $true
    $cola.RemoveRange($antes, $huecos.Length)
}
if ($Variante -eq 'gancho-ciego') { $vivo.teclado = $true }
Fase '6-nuevo-intento'
Fisica
Start-Sleep -Milliseconds 20
if ($Variante -eq 'seis-repetida') { Start-Sleep -Milliseconds 300; Letra 'z'; Fase '6b-nuevo-intento'; Fisica; Start-Sleep -Milliseconds 20 }
if ($Variante -eq 'uno-en-6') { Gancho $false 0x200 $true $false }
if ($Variante -eq 'entra-en-6') { Gancho $true 0x100 $true $true; Gancho $true 0x101 $true $true }
if ($Variante -ne 'vida-antes') {
    Fase '7-vida'
    Fisica
}
if ($Variante -eq 'cola-al-cerrar') {
    for ($i = 0; $i -lt 4500; $i++) { [void](Llamar 'AnotarGancho' @($false, 0x200, $true, $false, $false, (Tick), [long]0, $i, 20, [uint32]0)) }
}
if ($Variante -eq 'sin-cerrar') { Fase '8-revision' } else { [void](Llamar 'Cerrar') }
[IO.File]::WriteAllText((Join-Path $Dir 'revocacion.txt'), [string]$rev)

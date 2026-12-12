# Ejecuta un guion de la prueba decisiva sobre las funciones reales de la ventana (por
# reflexión) y anota a la vez el historial de Remote, con la forma y el orden de
# session-host.ts y session-audit.ts en b12772b. Lo escribió el revisor del analizador, aparte
# de generar-registro-sintetico.ps1: aquel hace una ronda con variantes; éste, las que
# diga el guion. No abre ventanas, no instala ganchos ni envía entrada.
#   -Cierre no   deja el registro como con la ventana aún abierta: sin FIN
param([string]$Guion, [string]$Dir, [string]$Cierre = 'si')
$ErrorActionPreference = 'Stop'
$raiz = if ($PSScriptRoot) { $PSScriptRoot } else { (Get-Location).ProviderPath }
Set-Location -LiteralPath $raiz
Add-Type -AssemblyName System.Windows.Forms
Add-Type -Path (Join-Path $raiz 'ventana-prueba-entrada.cs') -ReferencedAssemblies System.Windows.Forms, System.Drawing
$tipo = [LuxyPruebaEntrada]
$estatico = [Reflection.BindingFlags]'NonPublic,Public,Static'
$anidado = [Reflection.BindingFlags]'NonPublic'
$tEvento = $tipo.GetNestedType('Evento', $anidado)
$tLectura = $tipo.GetNestedType('Lectura', $anidado)
function Set-Campo([string]$nombre, $valor) { $tipo.GetField($nombre, $estatico).SetValue($null, $valor) }
function Get-Campo([string]$nombre) { return , $tipo.GetField($nombre, $estatico).GetValue($null) }
function Invoke-Metodo([string]$nombre, [object[]]$valores = @()) {
    $m = $tipo.GetMethod($nombre, $estatico)
    $p = $m.GetParameters()
    $a = New-Object 'object[]' $p.Length
    for ($i = 0; $i -lt $p.Length; $i++) {
        $x = $valores[$i]
        if ($null -ne $x) { $x = [System.Management.Automation.LanguagePrimitives]::ConvertTo($x, $p[$i].ParameterType) }
        $a[$i] = $x
    }
    return $m.Invoke($null, $a)
}
function Get-TickUint { return [BitConverter]::ToUInt32([BitConverter]::GetBytes([Environment]::TickCount), 0) }
function Wait-Ms([int]$ms) { if ($ms -gt 0) { Start-Sleep -Milliseconds $ms } }

# --- lo que ve la ventana: un mensaje con su origen (1 físico, 2 inyectado, 0 sin dato) ---
function New-Lectura([uint32]$dispositivo, [uint32]$origen) {
    $l = [Activator]::CreateInstance($tLectura, $true)
    $tLectura.GetField('Ok').SetValue($l, $true)
    $tLectura.GetField('Dispositivo').SetValue($l, $dispositivo)
    $tLectura.GetField('Origen').SetValue($l, $origen)
    return $l
}
function Send-Mensaje([int]$msg, [long]$w, [long]$l, [uint32]$dispositivo, [uint32]$origen, [string]$control, [long]$hwnd = 0x1111) {
    $e = [Activator]::CreateInstance($tEvento, $true)
    $lec = New-Lectura $dispositivo $origen
    foreach ($par in @(@('Msg', $msg), @('Hwnd', [IntPtr]$hwnd), @('W', [IntPtr]$w), @('L', [IntPtr]$l), @('Utc', [DateTime]::UtcNow), @('Ms', [long]0), @('Tick', (Get-TickUint)),
            @('Extra', [long]0), @('Bucle', $lec), @('Despacho', $lec), @('Enviado', [uint32]0), @('Control', $control), @('Propagado', $false))) {
        $tEvento.GetField($par[0]).SetValue($e, $par[1])
    }
    [void](Invoke-Metodo 'Registrar' @($e))
}
# --- lo que ve el gancho: todo el escritorio ---
$ganchoVivo = @{ teclado = $true; raton = $true }
function Send-Gancho([bool]$teclado, [int]$msg, [bool]$inyectada, [bool]$texto = $false) {
    if ($teclado -and -not $ganchoVivo.teclado) { return }
    if (-not $teclado -and -not $ganchoVivo.raton) { return }
    [void](Invoke-Metodo 'AnotarGancho' @($teclado, $msg, $inyectada, $false, $texto, (Get-TickUint), [long]0, 700, 300, [uint32]0))
}
function Send-PrimerPlano { [void](Invoke-Metodo 'RevisarPrimerPlano' @([IntPtr]::Zero, (Get-TickUint), 'prueba')) }
# --- el portátil: lo que Luxy inyecta ---
function Send-Movimiento([int]$n = 1) { for ($i = 0; $i -lt $n; $i++) { Send-Gancho $false 0x200 $true; Send-Mensaje 0x200 0 (0x00200020 + $i) 2 2 'zona' } }
function Send-ClicRemoto([string]$control) {
    Send-Movimiento 1
    Send-Gancho $false 0x201 $true; Send-Mensaje 0x201 1 0x00200020 2 2 $control
    Wait-Ms 5
    Send-Gancho $false 0x202 $true; Send-Mensaje 0x202 0 0x00200020 2 2 $control
}
function Send-TextoRemoto([string]$cadenaRemota) {
    foreach ($c in $cadenaRemota.ToCharArray()) {
        Send-Gancho $true 0x100 $true $true
        Send-Mensaje 0x100 0xE7 1 1 2 'texto'
        Send-Mensaje 0x102 ([int]$c) 1 0 0 'texto'
        Send-Gancho $true 0x101 $true $true
        Send-Mensaje 0x101 0xE7 0xC0000001 1 2 'texto'
        Wait-Ms 4
    }
    $cuadro.Text = $cuadro.Text + $cadenaRemota
}
function Send-EscapeRemoto([int]$n = 2) {
    for ($i = 0; $i -lt $n; $i++) {
        Send-Gancho $true 0x100 $true; Send-Mensaje 0x100 0x1B 0x00010001 1 2 'texto'; Send-Mensaje 0x102 0x1B 0x00010001 0 0 'texto'
        Send-Gancho $true 0x101 $true; Send-Mensaje 0x101 0x1B 0xC0010001 1 2 'texto'
        Wait-Ms 4
    }
}
# --- Daniel: lo físico ---
function Send-ClicDaniel { Send-Gancho $false 0x200 $false; Send-Gancho $false 0x201 $false; Send-Mensaje 0x201 1 0x00300030 2 1 'zona'; Send-Gancho $false 0x202 $false; Send-Mensaje 0x202 0 0x00300030 2 1 'zona' }
function Send-ClicDanielFuera { Send-Gancho $false 0x200 $false; Send-Gancho $false 0x201 $false; Send-Gancho $false 0x202 $false }
function Send-TeclaDanielFuera { Send-Gancho $true 0x100 $false; Send-Gancho $true 0x101 $false }

# --- el historial de Remote ---
$entradas = New-Object System.Collections.Generic.List[string]
$sesiones = @{}
$aparato = 'aaaaaaaa-0000-4000-8000-000000000001'
function Get-IdSesion([string]$s) { if (-not $sesiones.ContainsKey($s)) { $sesiones[$s] = ('bbbbbbbb-0000-4000-8000-{0:x12}' -f ($sesiones.Count + 1)) }; return $sesiones[$s] }
function Add-Historial([string]$s, [string]$clase, [string]$resto = '', [long]$cuando = -1) {
    if ($cuando -lt 0) { $cuando = [DateTimeOffset]::UtcNow.ToUnixTimeMilliseconds() }
    $entradas.Add('{"at":' + $cuando + ',"event":{"deviceId":"' + $aparato + '","sessionId":"' + (Get-IdSesion $s) + '","kind":"' + $clase + '"' + $resto + '}}')
}
# request() -> start(): 'requested'; la decisión o la clave; 'allowed'; y al activarse, 'connected'.
function Open-Sesion([string]$s, [string]$como, [int]$msHastaPermiso = 25, [scriptblock]$mientras = $null) {
    Add-Historial $s 'requested'
    Wait-Ms $msHastaPermiso
    if ($mientras) { & $mientras }
    $p = switch ($como) { 'ver' { ',"permission":"view"' } 'control' { ',"permission":"control"' } 'recordado' { ',"permission":"control","remembered":true' } }
    Add-Historial $s 'allowed' $p
    Wait-Ms 30
    Add-Historial $s 'connected'
    Wait-Ms 10
}
function Close-Sesion([string]$s, [string]$causa = 'user_ended_remote') {
    Add-Historial $s 'ended' (',"cause":"' + $causa + '","cleanup":"pending"')
    Add-Historial $s 'cleanup' ',"input":"clear","capture":"closed"'
}
function Set-Fase([string]$nombre) {
    Wait-Ms 25
    [IO.File]::WriteAllText((Join-Path $Dir 'fase.txt'), $nombre)
    [void](Invoke-Metodo 'LeerFase' @($false))
    [void](Invoke-Metodo 'VaciarGancho')
    Wait-Ms 25
}

# --- las fases del procedimiento, hechas bien; los parámetros cambian el nombre y la sesión ---
function Do-Calibracion { Set-Fase '0-calibracion'; Send-ClicDaniel; Send-TeclaDanielFuera }
function Do-Negativo([string]$nombre = '1-negativo-sin-grant', [string]$s = 'neg', [string]$como = 'ver') {
    Set-Fase $nombre
    Open-Sesion $s $como 40 { Send-ClicDanielFuera }
    Send-ClicDaniel; Wait-Ms 40
    Close-Sesion $s
}
function Do-Alta([string]$nombre = '2-autorizacion', [string]$s = 'alta') {
    Set-Fase $nombre
    Open-Sesion $s 'control' 40 { Send-ClicDanielFuera }
    Wait-Ms 40
    Close-Sesion $s
}
# La reapertura dura más que la latencia admitida (250 ms): en la prueba real son muchos segundos.
function Do-Reapertura([string]$nombre = '3-reapertura') { Set-Fase $nombre; Send-ClicDanielFuera; Wait-Ms 320; Send-ClicDaniel }
function Do-TecleoC4 { Send-ClicRemoto 'zona'; Send-ClicRemoto 'texto'; Send-TextoRemoto 'k3x9' }
function Do-TecleoC5 { Send-ClicRemoto 'texto'; Send-TextoRemoto 'c5c5'; Send-EscapeRemoto 2; Wait-Ms 60 }
function Do-Conexion([string]$nombre = '4-reconexion-con-grant', [string]$s = 'rec') {
    Set-Fase $nombre
    Open-Sesion $s 'recordado'
    Do-TecleoC4
}
function Do-Corte([string]$s = 'rec', [string]$causa = 'user_ended_local') {
    Send-ClicDanielFuera; Wait-Ms 120; Send-ClicDanielFuera
    Close-Sesion $s $causa
    Wait-Ms 320
    Send-ClicDanielFuera
}
function Do-Retirada([string]$nombre = '5-revocado', [string]$s = 'rec') { Set-Fase $nombre; Do-TecleoC5; Send-ClicDaniel; Do-Corte $s }
function Send-Rechazada([string]$s = 'nueva') { Add-Historial $s 'requested'; Wait-Ms 30; Send-ClicDanielFuera; Add-Historial $s 'ended' ',"cause":"user_rejected"' }
function Do-Intento([string]$nombre = '6-nuevo-intento', [string]$s = 'nueva') { Set-Fase $nombre; Wait-Ms 40; Send-Rechazada $s }
function Do-Vida([string]$nombre = '7-vida') { Set-Fase $nombre; Send-TeclaDanielFuera; Send-Gancho $false 0x200 $false }
function Do-Revision([string]$nombre = '8-revision') { Set-Fase $nombre }
# Lo que hay hasta la 4, y la segunda ronda que manda la tabla «Repetir una fase».
function Do-HastaLa3 { Do-Calibracion; Do-Negativo; Do-Alta; Do-Reapertura }
function Do-Final { Do-Intento; Do-Vida; Do-Revision }
function Do-SegundaRonda {
    Do-Alta '2b-autorizacion' 'alta2'; Do-Reapertura '3b-reapertura'; Do-Conexion '4b-reconexion-con-grant' 'rec2'
    Do-Retirada '5b-revocado' 'rec2'; Do-Intento '6b-nuevo-intento' 'nueva2'; Do-Vida '7b-vida'; Do-Revision '8b-revision'
}

# --- arranque: los inyectores se buscan con nombres que no existen, para que la fila diga «ninguno» ---
$lista = [string[]]$tipo.GetField('INYECTORES', $estatico).GetValue($null)
for ($i = 0; $i -lt $lista.Length; $i++) { $lista[$i] = 'no-hay-' + $i }
[void](Invoke-Metodo 'AbrirRegistro' @($Dir, 'PID 1234 · integridad Alta (0x3000) · elevado sí · tipo de elevación Full (elevado con UAC) · UIAccess 0 · sesión 1 · en job no'))
Set-Campo 'ganchoInstalado' $true
Set-Campo 'ganchosPuestos' $true
Set-Campo 'estadoGanchos' 'teclado activo · ratón activo · primer plano activo'
$cuadro = New-Object System.Windows.Forms.TextBox
Set-Campo 'cuadro' $cuadro

. ([scriptblock]::Create([IO.File]::ReadAllText($Guion)))

if ($Cierre -eq 'si') { [void](Invoke-Metodo 'Cerrar') } else { (Get-Campo 'registro').Flush() }
[IO.File]::WriteAllText((Join-Path $Dir 'historial.json'), '[' + ($entradas -join ',') + ']', (New-Object System.Text.UTF8Encoding $false))

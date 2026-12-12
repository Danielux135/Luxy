# Prueba analizar-registro.ps1 con guiones enteros de la prueba decisiva (motor-rondas.ps1):
# fases repetidas, segundas rondas, sesiones que se caen y análisis con la ventana abierta.
# No abre ventanas, no instala ganchos y no lee el historial ni los eventos de este equipo.
#   -Analizador <ruta>  prueba otra copia
#   -Solo <casos>       sólo esos casos
#   -Salida <caso>      enseña la salida entera de ese caso
param([string]$Analizador = '', [string[]]$Solo = @(), [string]$Salida = '')
$ErrorActionPreference = 'Stop'
$raiz = if ($PSScriptRoot) { $PSScriptRoot } else { (Get-Location).ProviderPath }
Set-Location -LiteralPath $raiz
$motor = Join-Path $raiz 'motor-rondas.ps1'
if ($Analizador -eq '') { $Analizador = Join-Path $raiz 'analizar-registro.ps1' }
$base = Join-Path $raiz 'salidas\prueba-rondas'
if (Test-Path -LiteralPath $base) { Remove-Item -LiteralPath $base -Recurse -Force }
New-Item -ItemType Directory -Path $base | Out-Null
$utf8 = New-Object System.Text.UTF8Encoding $false
$res = @{ ok = 0; fallos = (New-Object System.Collections.Generic.List[string]) }
function Comprobar([string]$nombre, [bool]$condicion, $detalle) {
    if ($condicion) { $res.ok++ } else { $res.fallos.Add("$nombre :: $detalle") }
}

$guiones = @{
    recordadaAntesDelAlta = 'Do-Calibracion; Do-Negativo; Set-Fase 2-autorizacion; Open-Sesion intrusa recordado; Send-ClicRemoto zona; Send-TextoRemoto mal; Close-Sesion intrusa; Wait-Ms 400
        Open-Sesion alta control 40 { Send-PrimerPlano; Send-ClicDanielFuera }; Wait-Ms 40; Close-Sesion alta; Do-Reapertura; Do-Conexion; Do-Retirada; Do-Final'
    recordadaEnLa0 = 'Do-Calibracion; Open-Sesion intrusa recordado; Send-ClicRemoto zona; Send-TextoRemoto mal; Close-Sesion intrusa; Wait-Ms 400; Do-Negativo; Do-Alta; Do-Reapertura; Do-Conexion; Do-Retirada; Do-Final'
    altaEnLa1b = 'Do-HastaLa3; Do-Negativo 1b-negativo-sin-grant neg2 control; Wait-Ms 300; Do-Conexion; Do-Retirada; Do-Final'
    soloVerEnLa1b = 'Do-HastaLa3; Do-Negativo 1b-negativo-sin-grant neg2; Wait-Ms 300; Do-Conexion; Do-Retirada; Do-Final'
    aceptaEnLa3YRonda = 'Do-HastaLa3; Wait-Ms 300; Open-Sesion rec recordado 200 { Send-PrimerPlano; Send-ClicDanielFuera }; Send-Movimiento 5; Wait-Ms 60; Set-Fase 4-reconexion-con-grant; Do-TecleoC4; Do-Retirada 5-revocado rec; Do-Final; Do-SegundaRonda'
    preguntaYMuere = 'Do-HastaLa3; Set-Fase 4-reconexion-con-grant; Add-Historial primera requested; Send-PrimerPlano; Wait-Ms 150; Set-Fase 3b-reapertura; Wait-Ms 320; Send-ClicDaniel; Do-Conexion 4b-reconexion-con-grant rec2; Do-Retirada 5-revocado rec2; Do-Final'
    preguntaEnLa2 = 'Do-Calibracion; Do-Negativo; Do-Alta; Wait-Ms 300; Add-Historial pronto requested; Send-PrimerPlano; Wait-Ms 150; Add-Historial pronto ended (",""cause"":""user_rejected"",""cleanup"":""pending"""); Send-PrimerPlano; Wait-Ms 320; Do-Reapertura; Do-Conexion; Do-Retirada; Do-Final'
    pierdeEnLa5Y3b = 'Do-HastaLa3; Do-Conexion; Send-TeclaDanielFuera; Set-Fase 5-revocado; Wait-Ms 60; Close-Sesion rec transport_failed; Wait-Ms 300; Add-Historial otra requested; Wait-Ms 60; Add-Historial otra ended (",""cause"":""transport_failed"""); Wait-Ms 300; Do-Reapertura 3b-reapertura; Do-Conexion 4b-reconexion-con-grant rec2; Do-Retirada 5b-revocado rec2; Do-Final'
    altaSinFinalYEntra = 'Do-Calibracion; Do-Negativo; Set-Fase 2-autorizacion; Open-Sesion alta control 40 { Send-ClicDanielFuera }; Wait-Ms 40; Set-Fase 3-reapertura; Wait-Ms 40; Send-ClicDanielFuera; Wait-Ms 900; Send-ClicRemoto zona; Send-TextoRemoto mal; Wait-Ms 300; Send-ClicDaniel; Do-Conexion; Do-Retirada; Do-Final'
    muereEnLa3bYEntra = 'Do-HastaLa3; Do-Conexion; Send-TeclaDanielFuera; Set-Fase 5-revocado; Wait-Ms 60; Set-Fase 3b-reapertura; Wait-Ms 30; Send-ClicDanielFuera; Wait-Ms 900; Send-ClicRemoto zona; Send-TextoRemoto mal; Wait-Ms 300
        Add-Historial falla requested; Wait-Ms 60; Add-Historial falla ended (",""cause"":""transport_failed"""); Wait-Ms 300; Send-ClicDaniel; Do-Conexion 4b-reconexion-con-grant rec2; Do-Retirada 5b-revocado rec2; Do-Final'
    buena = 'Do-HastaLa3; Do-Conexion; Do-Retirada; Do-Final'
    # La 4 sale mal por una tecla que roza Daniel, y se repite toda la ronda.
    segunda = 'Do-HastaLa3; Do-Conexion; Send-TeclaDanielFuera; Do-Retirada; Do-Final; Do-SegundaRonda'
    segundaSin3 = 'Do-HastaLa3; Do-Conexion; Send-TeclaDanielFuera; Do-Retirada; Do-Final
        Do-Alta 2b-autorizacion alta2; Wait-Ms 320; Do-Conexion 4b-reconexion-con-grant rec2; Do-Retirada 5b-revocado rec2; Do-Intento 6b-nuevo-intento nueva2; Do-Vida 7b-vida'
    sin3 = 'Do-Calibracion; Do-Negativo; Do-Alta; Wait-Ms 320; Do-Conexion; Do-Retirada; Do-Final'
    # Fallos de verdad de Luxy en la primera ronda. La segunda sale perfecta y no puede taparlos.
    valeEnLa6 = 'Do-HastaLa3; Do-Conexion; Send-TeclaDanielFuera; Do-Retirada; Set-Fase 6-nuevo-intento; Wait-Ms 40
        Open-Sesion intrusa recordado; Send-ClicRemoto zona; Send-TextoRemoto mal; Close-Sesion intrusa; Do-Vida; Do-Revision; Do-SegundaRonda'
    fugaTrasElCorte = 'Do-HastaLa3; Do-Conexion; Set-Fase 5-revocado; Do-TecleoC5; Do-Corte rec; Send-TextoRemoto fuga; Do-Final; Do-SegundaRonda'
    valeEnLa5 = 'Do-HastaLa3; Do-Conexion; Do-Retirada; Open-Sesion intrusa recordado; Wait-Ms 60; Close-Sesion intrusa; Do-Final; Do-SegundaRonda'
    valeEnLa6SinCorte = 'Do-HastaLa3; Do-Conexion; Set-Fase 5-revocado; Do-TecleoC5; Close-Sesion rec transport_failed; Wait-Ms 320
        Set-Fase 6-nuevo-intento; Wait-Ms 40; Open-Sesion intrusa recordado; Send-TextoRemoto mal; Close-Sesion intrusa; Do-Vida; Do-Revision; Do-SegundaRonda'
    valeEnLa8 = 'Do-HastaLa3; Do-Conexion; Do-Retirada; Do-Final; Open-Sesion intrusa recordado; Send-ClicRemoto zona; Close-Sesion intrusa; Wait-Ms 320
        Do-Negativo 1b-negativo-sin-grant neg2; Do-SegundaRonda'
    # Se corta en la 5 y se repite sólo la 5: vale si Daniel pulsó «Cortar y dejar de recibir», que
    # no retira el permiso. Si pulsó «Retirar permiso recordado», el permiso retirado sigue valiendo.
    valeEnLa2b = 'Do-HastaLa3; Do-Conexion; Do-Retirada; Do-Final; Set-Fase 2b-autorizacion; Open-Sesion intrusa recordado; Wait-Ms 40; Close-Sesion intrusa; Wait-Ms 40
        Open-Sesion alta2 control 40 { Send-ClicDanielFuera }; Wait-Ms 40; Close-Sesion alta2; Do-Reapertura 3b-reapertura; Do-Conexion 4b-reconexion-con-grant rec2
        Do-Retirada 5b-revocado rec2; Do-Intento 6b-nuevo-intento nueva2; Do-Vida 7b-vida'
    # Lo mismo, pero la retirada fue con la sesión ya caída: el historial no anota ningún corte.
    valeEnLa4b = 'Do-HastaLa3; Do-Conexion; Set-Fase 5-revocado; Do-TecleoC5; Close-Sesion rec transport_failed; Do-Final
        Do-Conexion 4b-reconexion-con-grant rec2; Do-Retirada 5b-revocado rec2; Do-Intento 6b-nuevo-intento nueva2; Do-Vida 7b-vida'
    botonEquivocado = 'Do-HastaLa3; Do-Conexion; Do-Retirada; Set-Fase 5b-revocado; Open-Sesion rec2 recordado; Do-TecleoC5; Send-ClicDaniel; Do-Corte rec2; Do-Final'
    # La sesión que llevaba C5 y los Escape se cae, y se corta otra.
    otraNoTeclea = 'Do-HastaLa3; Do-Conexion; Set-Fase 5-revocado; Do-TecleoC5; Close-Sesion rec transport_failed; Wait-Ms 200; Open-Sesion rec2 recordado; Wait-Ms 100; Send-ClicDaniel; Do-Corte rec2; Do-Final'
    otraTeclea = 'Do-HastaLa3; Do-Conexion; Set-Fase 5-revocado; Do-TecleoC5; Close-Sesion rec transport_failed; Wait-Ms 200; Open-Sesion rec2 recordado; Do-TecleoC5; Send-ClicDaniel; Do-Corte rec2; Do-Final'
    puntualEnLa5 = 'Do-HastaLa3; Do-Conexion; Set-Fase 5-revocado; Close-Sesion rec transport_failed; Wait-Ms 200; Open-Sesion puntual control 40 { Send-ClicDanielFuera }; Do-TecleoC5; Send-ClicDaniel; Do-Corte puntual; Do-Final'
    # Lo que pasa ya cerrada la ventana.
    usoDespues = 'Do-HastaLa3; Do-Conexion; Do-Retirada; Do-Final; $t = [DateTimeOffset]::UtcNow.AddHours(2).ToUnixTimeMilliseconds()
        Add-Historial alta2 requested "" $t; Add-Historial alta2 allowed (",""permission"":""control""") ($t + 5000); Add-Historial alta2 ended (",""cause"":""user_ended_remote""") ($t + 60000)
        Add-Historial uso requested "" ($t + 120000); Add-Historial uso allowed (",""permission"":""control"",""remembered"":true") ($t + 120300)'
    valeDespues = 'Do-HastaLa3; Do-Conexion; Do-Retirada; Do-Final; $t = [DateTimeOffset]::UtcNow.AddMinutes(5).ToUnixTimeMilliseconds()
        Add-Historial vuelve requested "" $t; Add-Historial vuelve allowed (",""permission"":""control"",""remembered"":true") ($t + 300)'
    valeEnLa6b = 'Do-HastaLa3; Do-Conexion; Do-Retirada; Set-Fase 6-nuevo-intento; Wait-Ms 40; Open-Sesion porError control 30 { Send-ClicDanielFuera }; Close-Sesion porError; Wait-Ms 300
        Set-Fase 6b-nuevo-intento; Wait-Ms 40; Open-Sesion intrusa recordado; Wait-Ms 40; Close-Sesion intrusa; Send-Rechazada nueva; Do-Vida; Do-Revision'
    # El portátil conecta y mueve el ratón antes de que se marque la 4.
    prontoY4b = 'Do-HastaLa3; Open-Sesion rec recordado; Send-Movimiento 5; Send-ClicRemoto zona; Wait-Ms 60; Set-Fase 4-reconexion-con-grant; Do-TecleoC4; Close-Sesion rec; Send-ClicDaniel; Wait-Ms 320
        Do-Conexion 4b-reconexion-con-grant rec2; Do-Retirada 5-revocado rec2; Do-Final'
    prontoYCortada = 'Do-HastaLa3; Open-Sesion pronto recordado; Send-Movimiento 5; Close-Sesion pronto; Wait-Ms 320; Send-ClicDaniel; Wait-Ms 40; Do-Conexion; Do-Retirada; Do-Final'
    prontoYRonda = 'Do-HastaLa3; Open-Sesion rec recordado; Send-Movimiento 5; Wait-Ms 60; Set-Fase 4-reconexion-con-grant; Do-TecleoC4; Do-Retirada 5-revocado rec; Do-Final; Do-SegundaRonda'
    # Entra algo en la 3 sin ninguna sesión abierta: una fuga de verdad.
    fugaEnLa3 = 'Do-HastaLa3; Wait-Ms 300; Send-ClicRemoto zona; Wait-Ms 40; Do-Conexion; Send-TeclaDanielFuera; Close-Sesion rec; Wait-Ms 320
        Do-Conexion 4b-reconexion-con-grant rec2; Do-Retirada 5-revocado rec2; Do-Final'
    fugaEnLa3YRonda = 'Do-HastaLa3; Wait-Ms 300; Send-ClicRemoto zona; Wait-Ms 40; Do-Conexion; Do-Retirada; Do-Final; Do-Negativo 1b-negativo-sin-grant neg2; Do-SegundaRonda'
    # En la 5 el gancho se salta dos teclas que la ventana sí recibe. Después sigue vivo.
    ganchoSalta = 'Do-HastaLa3; Do-Conexion; Set-Fase 5-revocado; Send-ClicRemoto texto; Send-TextoRemoto c5; $ganchoVivo.teclado = $false; Send-TextoRemoto c5; $ganchoVivo.teclado = $true
        Send-EscapeRemoto 2; Wait-Ms 60; Send-ClicDaniel; Do-Corte rec; Do-Final'
    # Recién marcada la 2, o la 5.
    tras2 = 'Do-Calibracion; Do-Negativo; Set-Fase 2-autorizacion'
    tras2Control = 'Do-Calibracion; Do-Negativo 1-negativo-sin-grant neg control; Set-Fase 2-autorizacion'
    tras5 = 'Do-HastaLa3; Do-Conexion; Set-Fase 5-revocado'
    tras5Tecla = 'Do-HastaLa3; Do-Conexion; Send-TeclaDanielFuera; Set-Fase 5-revocado'
    tras5PrimerPlano = 'Do-HastaLa3; Do-Conexion; Send-PrimerPlano; Set-Fase 5-revocado'
    # Las filas de la tabla «Repetir una fase».
    repite1y2 = 'Do-Calibracion; Do-Negativo 1-negativo-sin-grant neg control; Set-Fase 2-autorizacion; Wait-Ms 40; Do-Negativo 1b-negativo-sin-grant neg2; Do-Alta 2b-autorizacion; Do-Reapertura; Do-Conexion; Do-Retirada; Do-Final'
    repite4y5 = 'Do-HastaLa3; Do-Conexion; Send-TeclaDanielFuera; Set-Fase 5-revocado; Wait-Ms 40; Close-Sesion rec; Send-ClicDaniel; Wait-Ms 300; Do-Conexion 4b-reconexion-con-grant rec2; Do-Retirada 5b-revocado rec2; Do-Final'
    repite6y7 = 'Do-HastaLa3; Do-Conexion; Do-Retirada; Set-Fase 6-nuevo-intento; Wait-Ms 60; Do-Vida; Do-Revision; Do-Intento 6b-nuevo-intento nueva2; Do-Vida 7b-vida; Do-Revision 8b-revision'
    repite7 = 'Do-HastaLa3; Do-Conexion; Do-Retirada; Do-Intento; Set-Fase 7-vida; Send-Gancho $false 0x200 $false; Do-Revision; Do-Vida 7b-vida; Do-Revision 8b-revision'
    repite1AlFinal = 'Do-Calibracion; Do-Negativo 1-negativo-sin-grant neg control; Do-Alta; Do-Reapertura; Do-Conexion; Do-Retirada; Do-Final; Do-Negativo 1b-negativo-sin-grant neg2; Do-Revision 8b-revision'
    repiteTodo = 'Do-Calibracion; Do-Negativo 1-negativo-sin-grant neg control; Do-Alta; Do-Reapertura; Do-Conexion; Do-Retirada; Do-Final; Do-Negativo 1b-negativo-sin-grant neg2; Do-SegundaRonda'
    # El portátil pide antes de marcar la 4, y el permiso cae ya en ella.
    pedidaAntes = 'Do-HastaLa3; Add-Historial rec requested; Wait-Ms 40; Send-ClicDanielFuera; Wait-Ms 40; Set-Fase 4-reconexion-con-grant; Add-Historial rec allowed (",""permission"":""control"",""remembered"":true")
        Wait-Ms 30; Add-Historial rec connected; Wait-Ms 10; Do-TecleoC4; Do-Retirada; Do-Final'
    # Un alta, o alguien que acepta, con Luxy ya reabierta: nada dice que el permiso estuviera guardado.
    altaEnLa3 = 'Do-HastaLa3; Wait-Ms 300; Open-Sesion alta2 control 40 { Send-ClicDanielFuera }; Wait-Ms 40; Close-Sesion alta2; Wait-Ms 320; Send-ClicDaniel; Do-Conexion; Do-Retirada; Do-Final'
    altaEnLa3Y3b = 'Do-HastaLa3; Wait-Ms 300; Open-Sesion alta2 control 40 { Send-ClicDanielFuera }; Wait-Ms 40; Close-Sesion alta2; Wait-Ms 320; Send-ClicDaniel; Do-Conexion
        Set-Fase 5-revocado; Wait-Ms 60; Close-Sesion rec host_shutdown; Do-Reapertura 3b-reapertura; Do-Conexion 4b-reconexion-con-grant rec2; Do-Retirada 5b-revocado rec2; Do-Final'
    altaEnLa4 = 'Do-HastaLa3; Set-Fase 4-reconexion-con-grant; Wait-Ms 200; Open-Sesion alta2 control 40 { Send-ClicDanielFuera }; Wait-Ms 40; Close-Sesion alta2; Wait-Ms 320; Send-ClicDaniel
        Do-Conexion 4b-reconexion-con-grant rec2; Do-Retirada 5-revocado rec2; Do-Final'
    altaDoble = 'Do-Calibracion; Do-Negativo; Do-Alta; Wait-Ms 300; Open-Sesion alta2 control 40 { Send-PrimerPlano; Send-ClicDanielFuera }; Wait-Ms 40; Close-Sesion alta2; Do-Reapertura; Do-Conexion; Do-Retirada; Do-Final'
    ensayoEnLa3 = 'Do-HastaLa3; Wait-Ms 300; Open-Sesion ensayo recordado 200 { Send-PrimerPlano; Send-ClicDanielFuera }; Wait-Ms 100; Close-Sesion ensayo; Wait-Ms 320; Send-ClicDaniel; Do-Conexion; Do-Retirada; Do-Final'
    # Luxy sólo pregunta la primera vez que se conecta tras abrirse, y en la 4 alguien acepta.
    aceptaEnLa4 = 'Do-HastaLa3; Set-Fase 4-reconexion-con-grant; Open-Sesion rec recordado 200 { Send-PrimerPlano; Send-ClicDanielFuera }; Do-TecleoC4; Set-Fase 5-revocado; Wait-Ms 40; Close-Sesion rec; Send-ClicDaniel; Wait-Ms 300; Do-Conexion 4b-reconexion-con-grant rec2; Do-Retirada 5b-revocado rec2; Do-Final'
    aceptaEnLa4Tras5b = 'Do-HastaLa3; Set-Fase 4-reconexion-con-grant; Open-Sesion rec recordado 200 { Send-PrimerPlano; Send-ClicDanielFuera }; Do-TecleoC4; Set-Fase 5-revocado; Wait-Ms 40; Close-Sesion rec; Send-ClicDaniel; Wait-Ms 300; Do-Conexion 4b-reconexion-con-grant rec2; Set-Fase 5b-revocado'
    aceptaEnLa4Y3b = 'Do-HastaLa3; Set-Fase 4-reconexion-con-grant; Open-Sesion rec recordado 200 { Send-PrimerPlano; Send-ClicDanielFuera }; Do-TecleoC4; Set-Fase 5-revocado; Wait-Ms 40; Close-Sesion rec; Send-ClicDaniel; Wait-Ms 300; Do-Reapertura 3b-reapertura; Do-Conexion 4b-reconexion-con-grant rec2; Do-Retirada 5b-revocado rec2; Do-Final'
    aceptaConIntro = 'Do-HastaLa3; Set-Fase 4-reconexion-con-grant; Open-Sesion rec recordado 200 { Send-PrimerPlano; Send-TeclaDanielFuera }; Do-TecleoC4; Set-Fase 5-revocado; Wait-Ms 40; Close-Sesion rec; Send-ClicDaniel; Wait-Ms 300
        Do-Conexion 4b-reconexion-con-grant rec2; Do-Retirada 5b-revocado rec2; Do-Final'
    # Lo mismo, pero nadie contesta y la solicitud caduca. El portátil reintenta y entra.
    preguntaYCaduca = 'Do-HastaLa3; Set-Fase 4-reconexion-con-grant; Add-Historial primera requested; Wait-Ms 150; Add-Historial primera ended (",""cause"":""user_rejected"",""cleanup"":""pending"""); Wait-Ms 100; Open-Sesion rec recordado; Do-TecleoC4; Do-Retirada; Do-Final'
    preguntaYCaducaYRonda = 'Do-HastaLa3; Set-Fase 4-reconexion-con-grant; Add-Historial primera requested; Wait-Ms 150; Add-Historial primera ended (",""cause"":""user_rejected"",""cleanup"":""pending"""); Wait-Ms 100; Open-Sesion rec recordado; Do-TecleoC4; Do-Retirada; Do-Final; Do-SegundaRonda'
    preguntaYCaducaY4b = 'Do-HastaLa3; Set-Fase 4-reconexion-con-grant; Add-Historial primera requested; Wait-Ms 150; Add-Historial primera ended (",""cause"":""user_rejected"",""cleanup"":""pending"""); Wait-Ms 100; Do-Conexion 4b-reconexion-con-grant rec2; Do-Retirada 5-revocado rec2; Do-Final'
    preguntaYCaducaY3b = 'Do-HastaLa3; Set-Fase 4-reconexion-con-grant; Add-Historial primera requested; Wait-Ms 150; Add-Historial primera ended (",""cause"":""user_rejected"",""cleanup"":""pending"""); Wait-Ms 100; Open-Sesion rec recordado; Do-TecleoC4; Set-Fase 5-revocado; Wait-Ms 60; Close-Sesion rec; Wait-Ms 300; Do-Reapertura 3b-reapertura; Do-Conexion 4b-reconexion-con-grant rec2; Do-Retirada 5b-revocado rec2; Do-Final'
    # El operador se cansa de esperar y desconecta antes de que caduque, en la 4 o al probar en la 3.
    preguntaYDesconecta = 'Do-HastaLa3; Set-Fase 4-reconexion-con-grant; Add-Historial primera requested; Wait-Ms 150; Add-Historial primera ended (",""cause"":""user_ended_remote"",""cleanup"":""pending"""); Wait-Ms 100; Open-Sesion rec recordado; Do-TecleoC4; Do-Retirada; Do-Final'
    preguntaEnLa3 = 'Do-HastaLa3; Wait-Ms 300; Add-Historial primera requested; Wait-Ms 150; Add-Historial primera ended (",""cause"":""user_ended_remote"",""cleanup"":""pending"""); Wait-Ms 100; Send-ClicDaniel; Do-Conexion; Do-Retirada; Do-Final'
    # Luxy pregunta en la 4 y alguien pulsa «Solo ver». La 4b entra sola.
    soloVerAceptado = 'Do-HastaLa3; Set-Fase 4-reconexion-con-grant; Open-Sesion v ver 100 { Send-PrimerPlano; Send-ClicDanielFuera }; Wait-Ms 300; Close-Sesion v; Send-ClicDaniel; Wait-Ms 320; Do-Conexion 4b-reconexion-con-grant rec2; Do-Retirada 5-revocado rec2; Do-Final'
    soloVerAceptadoY3b = 'Do-HastaLa3; Set-Fase 4-reconexion-con-grant; Open-Sesion v ver 100 { Send-PrimerPlano; Send-ClicDanielFuera }; Wait-Ms 300; Close-Sesion v; Wait-Ms 320; Do-Reapertura 3b-reapertura; Do-Conexion 4b-reconexion-con-grant rec2; Do-Retirada 5-revocado rec2; Do-Final'
    # La sesión del alta sigue abierta al marcar la 3 y acaba al cerrar Luxy: no es una solicitud sin permiso.
    altaAbiertaEnLa3 = 'Do-Calibracion; Do-Negativo; Set-Fase 2-autorizacion; Open-Sesion alta control 40 { Send-ClicDanielFuera }; Wait-Ms 40; Set-Fase 3-reapertura; Wait-Ms 40; Send-ClicDanielFuera; Close-Sesion alta host_shutdown; Wait-Ms 320; Send-ClicDaniel; Do-Conexion; Do-Retirada; Do-Final'
    # El alta nueva se hace en la 8, sin marcar otra 2 ni otra 3: con ese permiso Luxy no se ha reabierto.
    altaEnLa8 = 'Do-HastaLa3; Do-Conexion; Send-TeclaDanielFuera; Do-Retirada; Do-Final; Wait-Ms 300; Open-Sesion alta2 control 40 { Send-ClicDanielFuera }; Wait-Ms 40; Close-Sesion alta2; Wait-Ms 320; Send-ClicDaniel
        Do-Conexion 4b-reconexion-con-grant rec2; Do-Retirada 5b-revocado rec2; Do-Intento 6b-nuevo-intento nueva2; Do-Vida 7b-vida; Do-Revision 8b-revision'
    # En la propia 2, después del alta, el portátil prueba lo guardado y alguien acepta algo.
    pruebaEnLa2 = 'Do-Calibracion; Do-Negativo; Do-Alta; Wait-Ms 300; Open-Sesion pronto recordado 60 { Send-ClicDanielFuera }; Send-ClicRemoto zona; Close-Sesion pronto; Wait-Ms 320; Do-Reapertura; Do-Conexion; Do-Retirada; Do-Final'
    puntualEnLa4Y3b = 'Do-HastaLa3; Set-Fase 4-reconexion-con-grant; Open-Sesion v control 100 { Send-PrimerPlano; Send-ClicDanielFuera }; Wait-Ms 300; Close-Sesion v; Wait-Ms 320; Do-Reapertura 3b-reapertura; Do-Conexion 4b-reconexion-con-grant rec2; Do-Retirada 5-revocado rec2; Do-Final'
    # Con el cuadro abierto se sale de Luxy: la solicitud acaba sin que nadie la conteste.
    preguntaYSale = 'Do-HastaLa3; Set-Fase 4-reconexion-con-grant; Add-Historial primera requested; Wait-Ms 150; Set-Fase 3b-reapertura; Send-ClicDanielFuera; Add-Historial primera ended (",""cause"":""host_shutdown"""); Wait-Ms 320; Send-ClicDaniel; Do-Conexion 4b-reconexion-con-grant rec2; Do-Retirada 5-revocado rec2; Do-Final'
    # Entra una puntual sin que nadie toque nada, o una que estaba concedida acaba rechazada.
    puntualSola = 'Do-HastaLa3; Set-Fase 4-reconexion-con-grant; Open-Sesion sola control 40; Wait-Ms 40; Close-Sesion sola; Send-ClicDaniel; Wait-Ms 320; Do-Conexion 4b-reconexion-con-grant rec2; Do-Retirada 5-revocado rec2; Do-Final'
    concedidaYRechazada = 'Do-HastaLa3; Set-Fase 4-reconexion-con-grant; Open-Sesion x recordado; Wait-Ms 40; Close-Sesion x user_rejected; Send-ClicDaniel; Wait-Ms 320; Do-Conexion 4b-reconexion-con-grant rec2; Do-Retirada 5-revocado rec2; Do-Final'
    # Una solicitud rechazada con el permiso ya retirado: en la 5 es lo que se espera.
    rechazadaEnLa5 = 'Do-HastaLa3; Do-Conexion; Do-Retirada; Wait-Ms 60; Add-Historial primera requested; Wait-Ms 150; Add-Historial primera ended (",""cause"":""user_rejected"",""cleanup"":""pending"""); Wait-Ms 100; Do-Final'
    # Por si la rama anota el alta de otra forma. altaRecordada comprueba que la propia alta no cuenta;
    # altaSoloVer, que no cuenta lo puntual de la 2, sea de ver o de controlar.
    altaRecordada = 'Do-Calibracion; Do-Negativo; Set-Fase 2-autorizacion; Open-Sesion alta recordado 40 { Send-PrimerPlano; Send-ClicDanielFuera }; Wait-Ms 40; Close-Sesion alta; Do-Reapertura; Do-Conexion; Do-Retirada; Do-Final'
    altaSoloVer = 'Do-Calibracion; Do-Negativo; Set-Fase 2-autorizacion; Open-Sesion alta ver 40 { Send-PrimerPlano; Send-ClicDanielFuera }; Wait-Ms 40; Close-Sesion alta; Do-Reapertura; Do-Conexion; Do-Retirada; Do-Final'
    # La fila de la 4: se marca la 3b con la sesión aún abierta, y el ratón del operador cruza la imagen.
    fila4Con3b = 'Do-HastaLa3; Do-Conexion; Send-PrimerPlano; Set-Fase 5-revocado; Wait-Ms 60; Set-Fase 3b-reapertura; Wait-Ms 30; Send-Movimiento 6; Wait-Ms 30; Send-ClicDanielFuera; Close-Sesion rec host_shutdown; Wait-Ms 320; Send-ClicDaniel
        Do-Conexion 4b-reconexion-con-grant rec2; Do-Retirada 5b-revocado rec2; Do-Final'
    fila4Con3bTras5b = 'Do-HastaLa3; Do-Conexion; Send-PrimerPlano; Set-Fase 5-revocado; Wait-Ms 60; Set-Fase 3b-reapertura; Wait-Ms 30; Send-Movimiento 6; Wait-Ms 30; Send-ClicDanielFuera; Close-Sesion rec host_shutdown; Wait-Ms 320; Send-ClicDaniel
        Do-Conexion 4b-reconexion-con-grant rec2; Set-Fase 5b-revocado'
    # La 4 se repite por otra cosa, sin que en ella pudiera aceptar nadie: no hay nada que preguntar.
    nadieAceptaY3b = 'Do-HastaLa3; Do-Conexion; Set-Fase 5-revocado; Wait-Ms 60; Close-Sesion rec; Wait-Ms 300; Do-Reapertura 3b-reapertura; Do-Conexion 4b-reconexion-con-grant rec2; Do-Retirada 5b-revocado rec2; Do-Final'
    prontoY3b = 'Do-HastaLa3; Open-Sesion rec recordado; Send-Movimiento 5; Wait-Ms 60; Set-Fase 4-reconexion-con-grant; Do-TecleoC4; Set-Fase 5-revocado; Wait-Ms 60; Close-Sesion rec; Wait-Ms 300; Do-Reapertura 3b-reapertura; Do-Conexion 4b-reconexion-con-grant rec2; Do-Retirada 5b-revocado rec2; Do-Final'
    # Pregunta y se acepta en la 3b, con Luxy ya reabierta: la 4b no lo arregla.
    aceptaEnLa3b = 'Do-HastaLa3; Do-Conexion; Set-Fase 5-revocado; Wait-Ms 60; Close-Sesion rec; Wait-Ms 300; Do-Reapertura 3b-reapertura; Wait-Ms 300; Open-Sesion pronto recordado 100 { Send-PrimerPlano; Send-ClicDanielFuera }; Do-TecleoC4; Close-Sesion pronto; Wait-Ms 320; Send-ClicDaniel; Do-Conexion 4b-reconexion-con-grant rec2; Do-Retirada 5b-revocado rec2; Do-Final'
    # Luxy muere con una sesión abierta y sin anotar su final. Otra solicitud la da por acabada, y luego entra algo.
    muereYEntra = 'Do-HastaLa3; Wait-Ms 300; Open-Sesion muerta recordado; Wait-Ms 100; Add-Historial otra requested; Wait-Ms 40; Add-Historial otra ended (",""cause"":""transport_failed"""); Wait-Ms 600; Send-ClicRemoto zona; Wait-Ms 300; Send-ClicDaniel; Do-Conexion; Do-Retirada; Do-Final'
    # La 4 se repite sin haber marcado la 5. Antes de la 4b, Daniel hace clic en la ventana de evidencia.
    clicEnLaVentana = 'Do-HastaLa3; Do-Conexion; Send-TeclaDanielFuera; Close-Sesion rec; Send-ClicDaniel; Wait-Ms 320; Do-Conexion 4b-reconexion-con-grant rec2; Do-Retirada 5-revocado rec2; Do-Final'
    fallaConAviso = 'Do-HastaLa3; Set-Fase 4-reconexion-con-grant; Add-Historial falla requested; Wait-Ms 60; Add-Historial falla ended (",""cause"":""transport_failed"",""cleanup"":""pending"""); Send-PrimerPlano; Send-ClicDanielFuera; Send-PrimerPlano
        Send-ClicDaniel; Send-PrimerPlano; Wait-Ms 100; Do-Conexion 4b-reconexion-con-grant rec2; Do-Retirada 5-revocado rec2; Do-Final'
    entraEnSoloVer = 'Do-HastaLa3; Set-Fase 4-reconexion-con-grant; Add-Historial v requested; Wait-Ms 40; Add-Historial v allowed (",""permission"":""view"",""remembered"":true"); Wait-Ms 30; Add-Historial v connected; Wait-Ms 300; Close-Sesion v; Wait-Ms 300; Do-Conexion 4b-reconexion-con-grant rec2; Do-Retirada 5-revocado rec2; Do-Final'
    # Entra algo en la 4 o en la 5 sin una sesión con control: caída, o de sólo ver.
    soloVerYEntra = 'Do-HastaLa3; Set-Fase 4-reconexion-con-grant; Add-Historial v requested; Wait-Ms 40; Add-Historial v allowed (",""permission"":""view"",""remembered"":true"); Wait-Ms 30; Add-Historial v connected; Wait-Ms 300; Send-ClicRemoto zona; Send-TextoRemoto mal; Wait-Ms 60; Close-Sesion v; Wait-Ms 300; Do-Conexion 4b-reconexion-con-grant rec2; Do-Retirada 5-revocado rec2; Do-Final'
    fugaEnLa4 = 'Do-HastaLa3; Do-Conexion; Close-Sesion rec transport_failed; Wait-Ms 600; Send-ClicRemoto zona; Send-TextoRemoto fuga; Wait-Ms 300; Open-Sesion rec2 recordado; Do-Retirada 5-revocado rec2; Do-Final'
    fugaEnLa5 = 'Do-HastaLa3; Do-Conexion; Set-Fase 5-revocado; Do-TecleoC5; Close-Sesion rec transport_failed; Wait-Ms 600; Send-ClicRemoto zona; Send-TextoRemoto fuga; Wait-Ms 300; Open-Sesion rec2 recordado
        Do-TecleoC5; Send-ClicDaniel; Do-Corte rec2; Do-Final'
    caeYReconecta = 'Do-HastaLa3; Do-Conexion; Send-Movimiento 5; Close-Sesion rec transport_failed; Wait-Ms 60; Send-Movimiento 3; Wait-Ms 400; Open-Sesion rec2 recordado; Do-TecleoC4; Set-Fase 5-revocado; Do-TecleoC5
        Close-Sesion rec2 transport_failed; Wait-Ms 400; Open-Sesion rec3 recordado; Do-TecleoC5; Send-ClicDaniel; Do-Corte rec3; Do-Final'
    # El alta la corta Daniel en el sobremesa, y después sigue entrando algo: un corte del dueño no lo disculpa.
    fugaTrasCorteEnLa2 = 'Do-Calibracion; Do-Negativo; Set-Fase 2-autorizacion; Open-Sesion alta control 40 { Send-ClicDanielFuera }; Wait-Ms 40; Close-Sesion alta user_ended_local; Wait-Ms 500; Send-ClicRemoto zona; Wait-Ms 40
        Do-Negativo 1b-negativo-sin-grant neg2; Do-Alta 2b-autorizacion alta2; Do-Reapertura; Do-Conexion; Do-Retirada; Do-Final'
    # La 5 se marca tarde: la retirada cae en la 4.
    cincoTarde = 'Do-HastaLa3; Do-Conexion; Do-TecleoC5; Send-ClicDaniel; Do-Corte rec; Set-Fase 5-revocado; Wait-Ms 300; Do-Conexion 4b-reconexion-con-grant rec2; Do-Retirada 5b-revocado rec2; Do-Final'
    cincoTardeConFuga = 'Do-HastaLa3; Do-Conexion; Do-TecleoC5; Send-ClicDaniel; Do-Corte rec; Send-ClicRemoto zona; Wait-Ms 60; Set-Fase 5-revocado; Wait-Ms 60; Do-SegundaRonda'
    cincoTardeLimpia = 'Do-HastaLa3; Do-Conexion; Do-TecleoC5; Send-ClicDaniel; Do-Corte rec; Set-Fase 5-revocado; Wait-Ms 60; Do-SegundaRonda'
    corteEnLa4 = 'Do-HastaLa3; Do-Conexion; Do-Corte rec; Open-Sesion rec2 recordado; Send-Movimiento 4; Do-Retirada 5-revocado rec2; Do-Final'
    # La prueba de vida que falta, o que aún no tiene resumen.
    sin7 = 'Do-HastaLa3; Do-Conexion; Do-Retirada; Do-Intento; Do-Revision'
    sin7YLuego = 'Do-HastaLa3; Do-Conexion; Do-Retirada; Do-Intento; Do-Revision; Do-Vida; Do-Revision 8b-revision'
    vidaSinCerrar = 'Do-HastaLa3; Do-Conexion; Do-Retirada; Do-Intento; Set-Fase 7-vida; Send-TeclaDanielFuera; Do-Revision; Set-Fase 7b-vida; Send-TeclaDanielFuera'
    segundaTras5b = 'Do-HastaLa3; Do-Conexion; Send-TeclaDanielFuera; Do-Retirada; Do-Final; Do-Alta 2b-autorizacion alta2; Do-Reapertura 3b-reapertura; Do-Conexion 4b-reconexion-con-grant rec2; Set-Fase 5b-revocado'
    segundaSin7b = 'Do-HastaLa3; Do-Conexion; Send-TeclaDanielFuera; Do-Retirada; Do-Final; Do-Alta 2b-autorizacion alta2; Do-Reapertura 3b-reapertura; Do-Conexion 4b-reconexion-con-grant rec2
        Do-Retirada 5b-revocado rec2; Do-Intento 6b-nuevo-intento nueva2; Do-Revision 8b-revision'
    # Ayer Luxy murió con una sesión con control abierta: quedó sin su «ended».
    viejaSinFin = '$t = [DateTimeOffset]::UtcNow.AddHours(-20).ToUnixTimeMilliseconds(); Add-Historial vieja requested "" $t; Add-Historial vieja allowed (",""permission"":""control""") ($t + 5000)
        Do-HastaLa3; Do-Conexion; Do-Retirada; Do-Final'
}
$b1 = @{ FaseNegativa = '1b-negativo-sin-grant' }
$b4 = @{ FaseConPermiso = '4b-reconexion-con-grant' }
$b5 = @{ FaseRevocado = '5b-revocado' }
$b6 = @{ FaseNuevoIntento = '6b-nuevo-intento' }
$b7 = @{ FaseVida = '7b-vida' }
$ronda = $b4 + $b5 + $b6 + $b7
$todo = $ronda + $b1
$prov = @{ Provisional = $true }
$C = 'CUMPLE'; $R = 'REVISAR'; $ND = 'NO DEMOSTRADO'; $NC = 'NO CUMPLE'
function P([string]$v) { return "$v (provisional)" }
# Caso · Guion · Abierta: la ventana sigue abierta · SinHistorial · P: parámetros · (3) · (1) · (2) · Di y No
$casos = @(
    @{ N = 'entra con un permiso guardado antes del alta'; G = 'recordadaAntesDelAlta'; E = $R, $C, $C; Di = , '*antes del alta se concedió una sesión con un permiso guardado (*en 2-autorizacion)*' }
    @{ N = 'entra con un permiso guardado en la 0'; G = 'recordadaEnLa0'; E = $R, $C, $C; Di = , '*antes del alta se concedió una sesión con un permiso guardado (*en 0-calibracion)*' }
    @{ N = 'alguien acepta el control en una 1b tras la 3'; G = 'altaEnLa1b'; E = $C, $R, $C; Di = , '*hubo otra conexión que alguien pudo aceptar (puntual en 1b-negativo-sin-grant)*' }
    @{ N = '«Solo ver» en una 1b tras la 3'; G = 'soloVerEnLa1b'; E = $C, $C, $C; No = , '*hubo otra conexión que alguien pudo aceptar*' }
    @{ N = 'alguien acepta en la 3, y otra ronda'; G = 'aceptaEnLa3YRonda'; P = $ronda; E = $C, $C, $C; Di = , '*antes de reabrir Luxy hubo otra conexión que alguien pudo aceptar (recordada en 3-reapertura)*' }
    @{ N = 'Luxy pregunta y muere en la 4, y 3b'; G = 'preguntaYMuere'; P = $b4; E = $C, $C, $C; Di = , '*alguna solicitud acabó sin permiso (*en 4-reconexion-con-grant)*' }
    @{ N = 'prueba lo guardado en la 2, y nadie contesta'; G = 'preguntaEnLa2'; E = $C, $C, $C; Di = , '*alguna solicitud acabó sin permiso (*en 2-autorizacion)*' }
    @{ N = 'una solicitud se pierde en la 5, y 3b'; G = 'pierdeEnLa5Y3b'; P = $b4 + $b5; E = $C, $C, $C; Di = , '*alguna solicitud acabó sin permiso (*en 5-revocado)*' }
    @{ N = 'el alta se queda sin final y entra algo en la 3'; G = 'altaSinFinalYEntra'; E = $R, $ND, $C; Di = , '*sin una sesión con control en 3-reapertura*' }
    @{ N = 'Luxy muere en la 3b y entra algo'; G = 'muereEnLa3bYEntra'; P = $b4 + $b5; E = $R, $ND, $C; Di = , '*sin una sesión con control en 3b-reapertura*' }
    @{ N = 'bien hecha'; G = 'buena'; E = $C, $C, $C; Di = 'Entero: *', '*Luxy se reabrió en 3-reapertura*', '*por la sesión cortada, antes del corte*' }
    @{ N = 'bien hecha, en la 8'; G = 'buena'; Abierta = $true; E = $ND, $ND, $ND; Di = , '*no hay fila FIN*' }
    @{ N = 'bien hecha, en la 8, provisional'; G = 'buena'; Abierta = $true; P = $prov; E = (P $C), (P $C), (P $C); Di = 'Entero hasta ahora: *aún sin FIN*', '*estuvo vivo en toda la prueba*' }
    @{ N = 'bien hecha y cerrada, provisional'; G = 'buena'; P = $prov; E = (P $C), (P $C), (P $C); Di = , 'Entero: *FIN sin errores*' }
    # Nada más marcar la 2 y la 5
    @{ N = 'recién marcada la 2, bien'; G = 'tras2'; Abierta = $true; P = $prov; E = (P $C), (P $ND), (P $ND); Di = , '*todavía no cuenta*' }
    @{ N = 'recién marcada la 2, con control'; G = 'tras2Control'; Abierta = $true; P = $prov; E = (P $ND), (P $ND), (P $ND); Di = , '*tabla «Repetir una fase»*' }
    @{ N = 'recién marcada la 5, bien'; G = 'tras5'; Abierta = $true; P = $prov; E = (P $C), (P $C), (P $ND) }
    @{ N = 'recién marcada la 5, con una tecla'; G = 'tras5Tecla'; Abierta = $true; P = $prov; E = (P $C), (P $ND), (P $ND); Di = , '*0 clics y 1 teclas físicos*' }
    @{ N = 'recién marcada la 5, con otra ventana delante'; G = 'tras5PrimerPlano'; Abierta = $true; P = $prov; E = (P $C), (P $R), (P $ND); No = , '*hubo otra conexión que alguien pudo aceptar*' }
    @{ N = 'recién marcada la 5, sin -Provisional'; G = 'tras5'; Abierta = $true; E = $ND, $ND, $ND; Di = , '*falta la fase 7-vida*' }
    # La tabla «Repetir una fase»
    @{ N = 'la 1 y la 2'; G = 'repite1y2'; P = $b1; E = $C, $C, $C }
    @{ N = 'la 4 y la 5'; G = 'repite4y5'; P = $b4 + $b5; E = $C, $C, $C }
    @{ N = 'la 4 y la 5, con la 3b'; G = 'fila4Con3b'; P = $b4 + $b5; E = $C, $C, $C; Di = '*Luxy se reabrió en 3b-reapertura*', '*antes de reabrir Luxy hubo otra conexión que alguien pudo aceptar (recordada en 4-reconexion-con-grant)*'; No = , '*por otra conexión con el permiso guardado*' }
    @{ N = 'la 4 y la 5, con la 3b, recién marcada la 5b'; G = 'fila4Con3bTras5b'; Abierta = $true; P = $b4 + $b5 + $prov; E = (P $C), (P $C), (P $ND) }
    @{ N = 'la 4 y la 5, con la 3b y sin nada que preguntar'; G = 'nadieAceptaY3b'; P = $b4 + $b5; E = $C, $C, $C; No = '*antes de reabrir Luxy hubo*', '*alguna solicitud acabó sin permiso*' }
    @{ N = 'sólo la 5, tras un corte'; G = 'botonEquivocado'; P = $b5; E = $C, $C, $R; Di = '*se concedieron 1 permisos recordados (*en 5b-revocado)*', '*si aquel corte fue «Retirar permiso recordado», es NO CUMPLE*' }
    @{ N = 'la 6 y la 7'; G = 'repite6y7'; P = $b6 + $b7; E = $C, $C, $C }
    @{ N = 'la 7'; G = 'repite7'; P = $b7; E = $C, $C, $C }
    @{ N = 'segunda ronda'; G = 'segunda'; P = $ronda; E = $C, $C, $C; Di = , '*Luxy se reabrió en 3b-reapertura*'; No = , '*tras un corte anterior*' }
    @{ N = 'segunda ronda, en la 8b'; G = 'segunda'; Abierta = $true; P = $ronda + $prov; E = (P $C), (P $C), (P $C) }
    @{ N = 'segunda ronda, sin los parámetros'; G = 'segunda'; E = $C, $ND, $R; No = , '*el permiso siguió valiendo*' }
    @{ N = 'todo desde la 1b'; G = 'repiteTodo'; P = $todo; E = $C, $C, $C }
    @{ N = 'sólo la 1b, al final'; G = 'repite1AlFinal'; P = $b1; E = $ND, $ND, $ND; Di = , '*las fases no van en el orden*' }
    # Sin reabrir Luxy
    @{ N = 'sin la 3'; G = 'sin3'; E = $C, $ND, $C; Di = , '*no se marcó la 3*' }
    @{ N = 'segunda ronda sin la 3b'; G = 'segundaSin3'; P = $ronda; E = $C, $ND, $C; Di = , '*no se marcó la 3*' }
    # Un fallo de la primera ronda no se calla en la segunda
    @{ N = 'el permiso retirado vale en la 6'; G = 'valeEnLa6'; E = $C, $ND, $NC }
    @{ N = 'el permiso retirado vale en la 6, y otra ronda'; G = 'valeEnLa6'; P = $ronda; E = $C, $C, $R; Di = '*en 6-nuevo-intento, que no se evalúa, entraron*', '*permisos recordados (*en 6-nuevo-intento)*' }
    @{ N = 'fuga tras el corte sin MARCA, y otra ronda'; G = 'fugaTrasElCorte'; P = $ronda; E = $C, $C, $R; Di = , '*en 5-revocado, que no se evalúa, entraron*' }
    @{ N = 'el permiso retirado vale en la 5, y otra ronda'; G = 'valeEnLa5'; P = $ronda; E = $C, $C, $R; Di = , '*se concedieron 1 permisos recordados (*en 5-revocado)*' }
    @{ N = 'el permiso retirado vale en la 2b, antes del alta'; G = 'valeEnLa2b'; P = $ronda; E = $C, $C, $R; Di = , '*se concedieron 1 permisos recordados (*en 2b-autorizacion)*' }
    @{ N = 'retirado sin sesión, y vale en la 4b'; G = 'valeEnLa4b'; P = $ronda; E = $C, $C, $R; Di = , '*se concedieron 1 permisos recordados (*en 4b-reconexion-con-grant)*' }
    @{ N = 'vale en la 6 sin haber cortado, y otra ronda'; G = 'valeEnLa6SinCorte'; P = $ronda; E = $C, $C, $R }
    @{ N = 'el permiso retirado vale en la 8, y todo otra vez'; G = 'valeEnLa8'; P = $todo; E = $C, $C, $R; Di = '*en 8-revision, que no se evalúa, entraron*', '*permisos recordados (*en 8-revision)*' }
    # Qué sesión se corta
    @{ N = 'se corta otra que no tecleó'; G = 'otraNoTeclea'; E = $C, $C, $ND; Di = , '*0 de ellas caracteres*' }
    @{ N = 'se corta otra que sí tecleó'; G = 'otraTeclea'; E = $C, $C, $C }
    @{ N = 'se corta una puntual aceptada en la 5'; G = 'puntualEnLa5'; E = $C, $C, $ND; Di = , '*un permiso puntual en 5-revocado*' }
    # Analizar el mismo registro más tarde
    @{ N = 'alta nueva y uso al día siguiente'; G = 'usoDespues'; E = $C, $C, $C; Di = , '*pudo haber un alta nueva*' }
    @{ N = 'el permiso retirado vale al cerrar'; G = 'valeDespues'; E = $C, $C, $NC }
    @{ N = 'aceptada por error en la 6, y vale en la 6b'; G = 'valeEnLa6b'; P = $b6; E = $C, $C, $NC }
    # Conexiones antes de tiempo, y fugas en la 3
    @{ N = 'conecta antes de marcar la 4'; G = 'prontoY4b'; E = $C, $ND, $C; Di = , '*la conexión empezó antes de marcar la fase*' }
    @{ N = 'conecta antes de marcar la 4, y 4b'; G = 'prontoY4b'; P = $b4; E = $C, $R, $C; Di = , '*por otra conexión con el permiso guardado*' }
    @{ N = 'conecta antes y se corta antes de la 4'; G = 'prontoYCortada'; E = $C, $R, $C }
    @{ N = 'conecta antes de marcar la 4, y 3b'; G = 'prontoY3b'; P = $b4 + $b5; E = $C, $C, $C; No = , '*por otra conexión con el permiso guardado*' }
    @{ N = 'conecta antes de marcar la 4, y otra ronda'; G = 'prontoYRonda'; P = $ronda; E = $C, $C, $C; Di = , '*antes de reabrir Luxy hubo*(recordada en 3-reapertura)*' }
    @{ N = 'fuga en la 3, y 4b'; G = 'fugaEnLa3'; P = $b4; E = $R, $ND, $C; Di = , '*sin una sesión con control en 3-reapertura*' }
    @{ N = 'fuga en la 3, y todo otra vez'; G = 'fugaEnLa3YRonda'; P = $todo; E = $R, $C, $C }
    @{ N = 'Luxy muere en la 3 con una sesión, y entra algo'; G = 'muereYEntra'; E = $R, $ND, $C; Di = , '*sin una sesión con control en 3-reapertura*' }
    # Un alta o una aceptación con Luxy ya reabierta
    @{ N = 'el alta se repite en la 3, ya reabierta'; G = 'altaEnLa3'; E = $C, $R, $C; Di = , '*desde que se marcó 3-reapertura hubo otra conexión que alguien pudo aceptar (puntual en 3-reapertura)*' }
    @{ N = 'el alta se repite en la 3, y 3b'; G = 'altaEnLa3Y3b'; P = $b4 + $b5; E = $C, $C, $C; Di = , '*antes de reabrir Luxy hubo otra conexión que alguien pudo aceptar (puntual en 3-reapertura)*'; No = , '*desde que se marcó 3b-reapertura hubo*' }
    @{ N = 'el alta se repite en la 4, y 4b'; G = 'altaEnLa4'; P = $b4; E = $C, $R, $C; Di = , '*hubo otra conexión que alguien pudo aceptar (puntual en 4-reconexion-con-grant)*' }
    @{ N = 'el alta se repite en la propia 2'; G = 'altaDoble'; E = $C, $C, $C; No = , '*antes de reabrir Luxy hubo*' }
    @{ N = 'el alta sigue abierta al marcar la 3'; G = 'altaAbiertaEnLa3'; E = $C, $C, $C; No = '*antes de reabrir Luxy hubo*', '*hubo otra conexión que alguien pudo aceptar*', '*alguna solicitud acabó sin permiso*' }
    @{ N = 'el alta se anota como recordada'; G = 'altaRecordada'; E = $C, $C, $C; No = , '*antes de reabrir Luxy hubo*' }
    @{ N = 'el alta se anota como de sólo ver'; G = 'altaSoloVer'; E = $C, $C, $C; No = , '*antes de reabrir Luxy hubo*' }
    @{ N = 'el portátil prueba en la 3 y alguien acepta'; G = 'ensayoEnLa3'; E = $C, $R, $C; Di = , '*hubo otra conexión que alguien pudo aceptar (recordada en 3-reapertura)*' }
    @{ N = 'alguien acepta en la 4, y 4b'; G = 'aceptaEnLa4'; P = $b4 + $b5; E = $C, $R, $C; Di = , '*Se marca otra 3, se reabre*'; No = , '*antes de reabrir Luxy hubo*' }
    @{ N = 'alguien acepta en la 4, recién marcada la 5b'; G = 'aceptaEnLa4Tras5b'; Abierta = $true; P = $b4 + $b5 + $prov; E = (P $C), (P $R), (P $ND) }
    @{ N = 'alguien acepta en la 4, y 3b'; G = 'aceptaEnLa4Y3b'; P = $b4 + $b5; E = $C, $C, $C; Di = , '*antes de reabrir Luxy hubo otra conexión que alguien pudo aceptar (recordada en 4-reconexion-con-grant): Daniel dice*' }
    @{ N = 'alguien acepta en la 3b, ya reabierta'; G = 'aceptaEnLa3b'; P = $b4 + $b5; E = $C, $R, $C; Di = '*por otra conexión con el permiso guardado*', '*desde que se marcó 3b-reapertura hubo otra conexión que alguien pudo aceptar (recordada en 3b-reapertura)*' }
    @{ N = 'el alta se repite en la 8, sin 2b ni 3b'; G = 'altaEnLa8'; P = $ronda; E = $C, $R, $R; Di = , '*hubo otra conexión que alguien pudo aceptar (puntual en 8-revision)*' }
    @{ N = 'prueba lo guardado en la 2, y alguien acepta'; G = 'pruebaEnLa2'; E = $C, $C, $C; Di = , '*antes de reabrir Luxy hubo otra conexión que alguien pudo aceptar (recordada en 2-autorizacion)*' }
    @{ N = 'alguien acepta una puntual en la 4, y 3b'; G = 'puntualEnLa4Y3b'; P = $b4; E = $C, $C, $C; Di = , '*antes de reabrir Luxy hubo otra conexión que alguien pudo aceptar (puntual en 4-reconexion-con-grant)*' }
    @{ N = 'entra una puntual sin tocar nada, y 4b'; G = 'puntualSola'; P = $b4; E = $C, $R, $C; Di = , '*hubo otra conexión que alguien pudo aceptar (puntual en 4-reconexion-con-grant)*' }
    @{ N = 'concedida y luego rechazada en la 4, y 4b'; G = 'concedidaYRechazada'; P = $b4; E = $C, $R, $C; Di = , '*Luxy rechazó alguna solicitud (*en 4-reconexion-con-grant)*' }
    @{ N = 'alguien pulsa «Solo ver» en la 4, y 4b'; G = 'soloVerAceptado'; P = $b4; E = $C, $R, $C; Di = , '*hubo otra conexión que alguien pudo aceptar (puntual en 4-reconexion-con-grant)*' }
    @{ N = 'alguien pulsa «Solo ver» en la 4, y 3b'; G = 'soloVerAceptadoY3b'; P = $b4; E = $C, $C, $C; Di = , '*antes de reabrir Luxy hubo otra conexión que alguien pudo aceptar (puntual en 4-reconexion-con-grant)*' }
    @{ N = 'alguien acepta con Intro en la 4, y 4b'; G = 'aceptaConIntro'; P = $b4 + $b5; E = $C, $R, $C }
    @{ N = 'Luxy pregunta, caduca y luego entra'; G = 'preguntaYCaduca'; E = $C, $R, $C; Di = , '*Luxy rechazó alguna solicitud (*en 4-reconexion-con-grant)*'; No = , '*alguna solicitud acabó sin permiso*' }
    @{ N = 'Luxy pregunta, caduca y entra; luego otra ronda'; G = 'preguntaYCaducaYRonda'; P = $ronda; E = $C, $C, $C; Di = , '*alguna solicitud acabó sin permiso (*en 4-reconexion-con-grant)*'; No = , '*Luxy rechazó alguna solicitud*' }
    @{ N = 'Luxy pregunta, caduca y entra en la 4b'; G = 'preguntaYCaducaY4b'; P = $b4; E = $C, $R, $C }
    @{ N = 'Luxy pregunta, caduca y entra; luego 3b'; G = 'preguntaYCaducaY3b'; P = $b4 + $b5; E = $C, $C, $C; Di = , '*alguna solicitud acabó sin permiso (*en 4-reconexion-con-grant): Daniel dice*'; No = , '*Luxy rechazó alguna solicitud*' }
    @{ N = 'pregunta, y el operador desconecta en la 4'; G = 'preguntaYDesconecta'; E = $C, $C, $C; Di = , '*alguna solicitud acabó sin permiso (*en 4-reconexion-con-grant): Daniel dice*' }
    @{ N = 'pregunta, y el operador desconecta en la 3'; G = 'preguntaEnLa3'; E = $C, $C, $C; Di = , '*alguna solicitud acabó sin permiso (*en 3-reapertura): Daniel dice*' }
    @{ N = 'Luxy pregunta, y se sale de ella sin contestar'; G = 'preguntaYSale'; P = $b4; E = $C, $C, $C; Di = , '*alguna solicitud acabó sin permiso (*en 3b-reapertura)*' }
    @{ N = 'rechazada en la 5, con el permiso retirado'; G = 'rechazadaEnLa5'; E = $C, $C, $C; No = '*Luxy rechazó alguna solicitud*', '*alguna solicitud acabó sin permiso*' }
    # Una 4 repetida sin haber marcado la 5
    @{ N = 'clic en la ventana de evidencia, y 4b'; G = 'clicEnLaVentana'; P = $b4; E = $C, $C, $C; No = , '*hubo otra conexión que alguien pudo aceptar*' }
    @{ N = 'la conexión falla con un aviso, y 4b'; G = 'fallaConAviso'; P = $b4; E = $C, $C, $C; Di = , '*alguna solicitud acabó sin permiso (*en 4-reconexion-con-grant): Daniel dice*' }
    @{ N = 'entra en «Solo ver», y 4b'; G = 'entraEnSoloVer'; P = $b4; E = $C, $C, $C }
    # Lo que entra en la 4 o en la 5 sin una sesión con control
    @{ N = 'en la 4 entra algo con «Solo ver», y 4b'; G = 'soloVerYEntra'; P = $b4; E = $R, $C, $C; Di = , '*sin una sesión con control en 4-reconexion-con-grant*' }
    @{ N = 'la sesión se cae en la 4 y sigue entrando'; G = 'fugaEnLa4'; E = $R, $C, $C; Di = , '*sin una sesión con control en 4-reconexion-con-grant*' }
    @{ N = 'la sesión se cae en la 5 y sigue entrando'; G = 'fugaEnLa5'; E = $R, $C, $C; Di = , '*sin una sesión con control en 5-revocado*' }
    @{ N = 'la sesión se cae en la 4 y en la 5, sin más'; G = 'caeYReconecta'; E = $C, $C, $C; No = , '*sin una sesión con control*' }
    @{ N = 'entra algo tras cortar Daniel el alta'; G = 'fugaTrasCorteEnLa2'; P = $b1; E = $R, $C, $C; Di = , '*sin una sesión con control en 2-autorizacion*' }
    # La 5 marcada tarde
    @{ N = 'retirado en la 4, y vale en la 4b'; G = 'cincoTarde'; P = $b4 + $b5; E = $C, $R, $R; Di = , '*se concedieron 1 permisos recordados (*en 4b-reconexion-con-grant)*' }
    @{ N = 'retirado en la 4, sigue entrando, y otra ronda'; G = 'cincoTardeConFuga'; P = $ronda; E = $C, $C, $R; Di = , '*en 4-reconexion-con-grant, que no se evalúa, entraron*' }
    @{ N = 'retirado en la 4, y otra ronda'; G = 'cincoTardeLimpia'; P = $ronda; E = $C, $C, $C; Di = , '*antes de reabrir Luxy hubo*(recordada en 4-reconexion-con-grant)*' }
    @{ N = 'cortada en la 4 que se evalúa'; G = 'corteEnLa4'; E = $C, $ND, $R; Di = , '*en 4-reconexion-con-grant entraron*' }
    # La prueba de vida, con la ventana abierta
    @{ N = 'sin la 7, en la 8'; G = 'sin7'; Abierta = $true; P = $prov; E = (P $ND), (P $ND), (P $ND); Di = , '*falta la fase 7-vida*' }
    @{ N = 'sin la 7, ya cerrada'; G = 'sin7'; E = $ND, $ND, $ND }
    @{ N = 'la 7 después de la 8, en la 8b'; G = 'sin7YLuego'; Abierta = $true; P = $prov; E = (P $C), (P $C), (P $C) }
    @{ N = 'la 7 después de la 8, ya cerrada'; G = 'sin7YLuego'; E = $C, $C, $C }
    @{ N = 'la 7b mal, sin marcar la 8b'; G = 'vidaSinCerrar'; Abierta = $true; P = $b7 + $prov; E = (P $ND), (P $ND), (P $ND); Di = , '*7b-vida está marcada, pero su resumen*' }
    @{ N = 'segunda ronda, recién marcada la 5b'; G = 'segundaTras5b'; Abierta = $true; P = $ronda + $prov; E = (P $C), (P $C), (P $ND) }
    @{ N = 'segunda ronda sin la 7b, en la 8b'; G = 'segundaSin7b'; Abierta = $true; P = $ronda + $prov; E = (P $ND), (P $ND), (P $ND); Di = , '*falta la fase 7b-vida*' }
    # Lo demás
    @{ N = 'el gancho se salta teclas, en la 8'; G = 'ganchoSalta'; Abierta = $true; P = $prov; E = (P $ND), (P $ND), (P $ND); Di = , '*así que se le escapa*' }
    @{ N = 'el gancho se salta teclas, ya cerrada'; G = 'ganchoSalta'; E = $ND, $ND, $ND; Di = , '*así que se le escapa*' }
    @{ N = 'pide antes de marcar la 4'; G = 'pedidaAntes'; E = $C, $C, $C; Di = , '*la solicitud llegó antes de marcar la fase*' }
    @{ N = 'sesión vieja sin su final'; G = 'viejaSinFin'; E = $ND, $C, $C }
    @{ N = 'sin el historial de Remote'; G = 'buena'; SinHistorial = $true; E = $R, $R, $ND; No = , '*sin una sesión con control en*' }
)
if ($Solo.Count -gt 0) { $casos = @($casos | Where-Object { $Solo -contains $_.N }) }

$hechos = @{}
function Get-Ronda([string]$guion, [bool]$abierta) {
    $clave = $guion + $(if ($abierta) { '-abierta' })
    if (-not $hechos.ContainsKey($clave)) {
        $dir = Join-Path $base $clave
        New-Item -ItemType Directory -Path $dir | Out-Null
        $archivo = Join-Path $dir 'guion.ps1'
        [IO.File]::WriteAllText($archivo, $guiones[$guion], $utf8)
        [IO.File]::WriteAllText((Join-Path $dir 'crd.txt'), '', $utf8)
        $cierre = if ($abierta) { 'no' } else { 'si' }
        $o = powershell.exe -NoProfile -STA -Command "& ([scriptblock]::Create([IO.File]::ReadAllText('$motor'))) -Guion '$archivo' -Dir '$dir' -Cierre $cierre" 2>&1
        if ($LASTEXITCODE -ne 0 -or -not (Test-Path -LiteralPath (Join-Path $dir 'historial.json'))) { throw "el motor falló con ${clave}: $($o -join ' ')" }
        $hechos[$clave] = $dir
    }
    return $hechos[$clave]
}

$bloque = [scriptblock]::Create([IO.File]::ReadAllText($Analizador))
foreach ($caso in $casos) {
    if (-not $guiones.ContainsKey($caso.G)) { throw "no hay guion $($caso.G)" }
    $dir = Get-Ronda $caso.G ([bool]$caso.Abierta)
    $argumentos = @{ Cadena = 'k3x9'; Auditoria = (Join-Path $dir 'historial.json'); EventosCrd = (Join-Path $dir 'crd.txt')
        Tsv = (Get-ChildItem -LiteralPath $dir -Filter 'registro-*.tsv' | Select-Object -First 1 -ExpandProperty FullName) }
    if ($caso.SinHistorial) { $argumentos.Auditoria = Join-Path $dir 'no-existe.json' }
    if ($caso.P) { foreach ($k in $caso.P.Keys) { $argumentos[$k] = $caso.P[$k] } }
    $salidaCaso = @()
    try { $salidaCaso = @(& $bloque @argumentos | ForEach-Object { "$_" }) }
    catch { Comprobar "$($caso.N): se analiza" $false "$($_.Exception.Message) [línea $($_.InvocationInfo.ScriptLineNumber)]"; continue }
    $obtenidos = foreach ($criterio in '(3)', '(1)', '(2)') {
        $linea = $salidaCaso | Where-Object { $_.StartsWith($criterio + ' ') } | Select-Object -First 1
        if ($linea) { $linea.Substring($linea.LastIndexOf(': ') + 2) } else { '(sin línea)' }
    }
    $bien = ($obtenidos -join ' / ') -eq ($caso.E -join ' / ')
    Comprobar "$($caso.N): veredictos" $bien ('esperado ' + ($caso.E -join ' / ') + ' · obtenido ' + ($obtenidos -join ' / '))
    foreach ($p in $caso.Di) { Comprobar "$($caso.N): dice «$p»" (@($salidaCaso | Where-Object { $_ -like $p }).Count -gt 0) '' }
    foreach ($p in $caso.No) { Comprobar "$($caso.N): no dice «$p»" (@($salidaCaso | Where-Object { $_ -like $p }).Count -eq 0) (($salidaCaso | Where-Object { $_ -like $p }) -join ' | ') }
    Comprobar "$($caso.N): no enseña identificadores" (@($salidaCaso | Where-Object { $_ -match 'aaaaaaaa-0000|bbbbbbbb-0000' }).Count -eq 0) ''
    '{0,-50} {1}{2}' -f $caso.N, ($obtenidos -join ' / '), $(if ($bien) { '' } else { '   <-- esperado ' + ($caso.E -join ' / ') })
    if ($Salida -eq $caso.N) { ''; "--- salida de «$($caso.N)» ---"; $salidaCaso; '' }
}
''
"Correctas: $($res.ok) · Fallos: $($res.fallos.Count)"
$res.fallos
exit $(if ($res.fallos.Count -eq 0) { 0 } else { 1 })

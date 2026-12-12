# Prueba la ventana de evidencia con su bucle de mensajes real, pero OCULTA: se
# construye con Construir(), se crea su ventana nativa y nunca se le pide
# mostrarse. No instala ganchos (eso lo hace Shown, que no llega a ocurrir), no
# envía entrada al escritorio y no toca el portapapeles. Cada caso va en un
# proceso aparte, porque la clase guarda su estado en campos estáticos.
#   fin              la fase «fin» la cierra
#   caducidad        a los 120 min se cierra sola
#   fin-sin-disco    «fin» la cierra y suelta los ganchos aunque no se pueda escribir
#   caducidad-sin-disco  lo mismo con la caducidad
#   pegar            el cuadro descarta WM_PASTE y Ctrl+V, y no tiene menú
#   textos           cada texto cabe en su sitio en el peor caso, nada se solapa y el
#                    aviso de sesión de Luxy no la tapa
#   pantalla-sin-disco  si no se puede escribir, la pantalla enseña los errores
#   -Fuente <ruta>   prueba otra copia del .cs
param([string]$Caso = '', [string]$Dir = '', [string]$Imagen = '', [string]$Fuente = '')
$ErrorActionPreference = 'Stop'
$raiz = if ($PSScriptRoot) { $PSScriptRoot } else { (Get-Location).ProviderPath }
Set-Location -LiteralPath $raiz
$yo = Join-Path $raiz 'probar-ventana-oculta.ps1'
if ($Fuente -eq '') { $Fuente = Join-Path $raiz 'ventana-prueba-entrada.cs' }

if ($Caso -eq '') {
    $base = Join-Path $raiz 'salidas\prueba-ventana-oculta'
    if (Test-Path -LiteralPath $base) { Remove-Item -LiteralPath $base -Recurse -Force }
    $bien = 0; $mal = @()
    foreach ($c in 'fin', 'caducidad', 'fin-sin-disco', 'caducidad-sin-disco', 'pantalla-sin-disco', 'pegar', 'textos') {
        $d = Join-Path $base $c
        New-Item -ItemType Directory -Path $d | Out-Null
        $o = @(powershell.exe -NoProfile -STA -Command "& ([scriptblock]::Create([IO.File]::ReadAllText('$yo'))) -Caso $c -Dir '$d' -Imagen '$Imagen' -Fuente '$Fuente'")
        if ($LASTEXITCODE -ne 0) { $mal += "$c salió con $LASTEXITCODE" }
        foreach ($l in $o) {
            if ($l -like 'BIEN *') { $bien++ } elseif ($l -like 'MAL *') { $mal += $l } else { "  [$c] $l" }
        }
    }
    ''
    "Correctas: $bien · Fallos: $($mal.Count)"
    $mal
    exit $(if ($mal.Count -eq 0) { 0 } else { 1 })
}

function Comprobar([string]$nombre, [bool]$condicion, $detalle) {
    if ($condicion) { "BIEN $Caso · $nombre" } else { "MAL $Caso · $nombre :: $detalle" }
}
Add-Type -AssemblyName System.Windows.Forms, System.Drawing
Add-Type -Path $Fuente -ReferencedAssemblies System.Windows.Forms, System.Drawing
Add-Type -TypeDefinition @'
using System;
using System.Runtime.InteropServices;
public static class Enviar
{
    [DllImport("user32.dll")] public static extern IntPtr SendMessage(IntPtr hwnd, int msg, IntPtr w, IntPtr l);
}
'@
$T = [LuxyPruebaEntrada]
$F = [Reflection.BindingFlags]'NonPublic,Public,Static'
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
function Leer([string]$campo) { return $T.GetField($campo, $F).GetValue($null) }
function Poner([string]$campo, $valor) { $T.GetField($campo, $F).SetValue($null, $valor) }

$proceso = 'PID 123456 · integridad Alta (0x3000) · elevado sí · tipo de elevación Default (sin token dividido) · UIAccess 0 · sesión 1 · en job no'
[void](Llamar 'AbrirRegistro' @($Dir, $proceso))
$ventana = Llamar 'Construir' @($proceso)
$hwnd = $ventana.Handle        # crea la ventana nativa; sin Visible, sigue oculta
Comprobar 'empieza oculta' (-not (Llamar 'IsWindowVisible' @($hwnd))) ''

if ($Caso -eq 'pegar') {
    $cuadro = Leer 'cuadro'
    $hc = $cuadro.Handle
    Comprobar 'sin atajos ni menú' (-not $cuadro.ShortcutsEnabled) ''
    $cuadro.Text = 'k3'
    [void][Enviar]::SendMessage($hc, 0x0302, [IntPtr]::Zero, [IntPtr]::Zero)        # WM_PASTE
    Comprobar 'WM_PASTE no cambia el cuadro' ($cuadro.Text -eq 'k3') "quedan $($cuadro.Text.Length) caracteres"
    [void][Enviar]::SendMessage($hc, 0x0102, [IntPtr]0x16, [IntPtr]::Zero)          # WM_CHAR de Ctrl+V
    Comprobar 'el carácter de Ctrl+V no pega' ($cuadro.Text -eq 'k3') "quedan $($cuadro.Text.Length) caracteres"
    [void][Enviar]::SendMessage($hc, 0x0102, [IntPtr]0x78, [IntPtr]::Zero)          # una «x» sí entra
    Comprobar 'una letra sí entra' ($cuadro.Text.Contains('x')) ''
    [void](Llamar 'Cerrar')
    $filas = @(Get-Content -LiteralPath (Leer 'rutaRegistro') -Encoding UTF8 | ConvertFrom-Csv -Delimiter "`t")
    $pegados = @($filas | Where-Object { $_.mensaje -eq 'PEGAR' })
    Comprobar 'cada intento deja fila PEGAR' ($pegados.Count -ge 1 -and $pegados[0].detalle -eq 'descartado: el cuadro no admite pegar') $pegados.Count
    "filas PEGAR: $($pegados.Count)"
    exit 0
}

if ($Caso -eq 'textos') {
    # El peor caso de cada texto que cambia.
    Poner 'ganchoInstalado' $true
    Poner 'ganchosPuestos' $true
    Poner 'estadoGanchos' 'teclado activo · ratón activo · primer plano activo · la ventana se cierra sola a las 22:41:07.123 hora local'
    Poner 'descartadosGancho' ([long]12345)
    Poner 'erroresGancho' 123
    Poner 'errores' 12
    Poner 'hayInyectadaGancho' $true
    Poner 'ultimaInyectadaUtc' ([DateTime]::UtcNow)
    Poner 'fase' '4-reconexion-con-grant'
    Poner 'textoPrimerPlano' 'otra ventana · proceso codex-computer-use-swift · pid 123456 · hwnd 0xFFFFFFFF'
    Poner 'ultimo' '22:41:07.123 · rotulo-inyectores · WM_NCLBUTTONDBLCLK · vk=0xE7 (VK_PACKET, texto Unicode) scan=0x61 ext=0 rep=1 · NO-DISPONIBLE'
    $lista = [string[]]$T.GetField('INYECTORES', $F).GetValue($null)
    Poner 'inyectoresPantalla' (($lista | ForEach-Object { $_ + ' ×3' }) -join ', ')
    foreach ($n in 'ventanaFase', 'ventanaTotal', 'ganchoFase', 'ganchoTotal') {
        $c = Leer $n
        foreach ($campo in 'Cualquiera', 'Clics', 'Teclas', 'Texto', 'Caracteres', 'Rueda', 'Movimientos') {
            $v = $c.GetType().GetField($campo).GetValue($c)
            for ($i = 0; $i -lt 4; $i++) { $v[$i] = 23456 }
        }
        $c.GetType().GetField('Discrepancias').SetValue($c, 999)
    }
    [void](Llamar 'Refrescar' @($true))
    $bmp = New-Object System.Drawing.Bitmap 1, 1
    $g = [System.Drawing.Graphics]::FromImage($bmp)
    $fmt = New-Object System.Drawing.StringFormat
    $fmt.HotkeyPrefix = [System.Drawing.Text.HotkeyPrefix]::None
    $controles = @($ventana.Controls)
    foreach ($c in $controles) {
        if ($c -is [System.Windows.Forms.Label]) {
            $alto = $g.MeasureString($c.Text, $c.Font, (New-Object System.Drawing.SizeF $c.Width, 10000), $fmt).Height
            Comprobar "cabe $($c.Name)" ($alto -le $c.Height) ('{0:N1} px en {1}' -f $alto, $c.Height)
            '{0}: {1:N1} px de {2}' -f $c.Name, $alto, $c.Height
        }
        foreach ($o in $controles) {
            if ($controles.IndexOf($o) -gt $controles.IndexOf($c)) { Comprobar "$($c.Name) no pisa $($o.Name)" (-not $c.Bounds.IntersectsWith($o.Bounds)) "$($c.Bounds) / $($o.Bounds)" }
        }
        # Con poca pantalla la ventana se encoge y pone barras: ahí no cabe todo a la vez, y es a propósito.
        Comprobar "$($c.Name) dentro de la ventana" ($ventana.AutoScroll -or ($c.Right -le $ventana.ClientSize.Width -and $c.Bottom -le $ventana.ClientSize.Height)) "$($c.Bounds)"
    }
    $area = [System.Windows.Forms.Screen]::PrimaryScreen.WorkingArea
    Comprobar 'cabe en la pantalla' ($area.Contains($ventana.Bounds)) "$($ventana.Bounds) en $area"
    # El aviso de sesión de Luxy (session-indicator.ts): 370 x 52, arriba a la derecha, a 16 px.
    $aviso = New-Object System.Drawing.Rectangle ($area.Right - 386), ($area.Top + 16), 370, 52
    Comprobar 'el aviso de sesión de Luxy no la tapa' (-not $aviso.IntersectsWith($ventana.Bounds)) "$aviso y $($ventana.Bounds)"
    if ($Imagen -ne '') {
        # Retrato de la ventana sin mostrarla: se crean los controles y se pide su WM_PRINT.
        $crear = [System.Windows.Forms.Control].GetMethod('CreateControl', [Reflection.BindingFlags]'NonPublic,Instance', $null, [type[]]@([bool]), $null)
        [void]$crear.Invoke($ventana, @($true))
        $retrato = New-Object System.Drawing.Bitmap $ventana.Width, $ventana.Height
        $ventana.DrawToBitmap($retrato, (New-Object System.Drawing.Rectangle 0, 0, $ventana.Width, $ventana.Height))
        $retrato.Save($Imagen, [System.Drawing.Imaging.ImageFormat]::Png)
        Comprobar 'sigue oculta tras el retrato' (-not (Llamar 'IsWindowVisible' @($hwnd))) ''
    }
    [void](Llamar 'Cerrar')
    exit 0
}

if ($Caso -eq 'pantalla-sin-disco') {
    (Leer 'registro').Dispose()     # desde aquí, toda escritura falla
    [IO.File]::WriteAllText((Join-Path $Dir 'fase.txt'), '4-reconexion-con-grant')
    $parar = New-Object System.Windows.Forms.Timer
    $parar.Interval = 1200
    $parar.add_Tick({ [System.Windows.Forms.Application]::ExitThread() })
    $parar.Start()
    [System.Windows.Forms.Application]::Run()
    $parar.Stop()
    $enPantalla = (Leer 'etiquetaUltimo').Text
    Comprobar 'la pantalla enseña los errores' ($enPantalla -match 'Errores anotados: [1-9]') $enPantalla
    exit 0
}

# --- cierre con el bucle de mensajes real ---
# Identificadores de gancho inventados: quitarlos falla sin tocar nada, y deja ver
# si los campos quedan a cero.
Poner 'ganchoInstalado' $true
Poner 'ganchosPuestos' $true
Poner 'ganchoTeclado' ([IntPtr]1)
Poner 'ganchoRaton' ([IntPtr]2)
Poner 'ganchoPrimerPlano' ([IntPtr]3)
$estado = @{ cerrada = $false; visible = $false }
$cronometro = [Diagnostics.Stopwatch]::StartNew()
$ventana.add_VisibleChanged({ if ($ventana.Visible) { $estado.visible = $true } })
$ventana.add_FormClosed({ $estado.cerrada = $true; $estado.ms = $cronometro.ElapsedMilliseconds; [System.Windows.Forms.Application]::ExitThread() })
$guardia = New-Object System.Windows.Forms.Timer
$guardia.Interval = 6000
$guardia.add_Tick({ [System.Windows.Forms.Application]::ExitThread() })
$guardia.Start()
if ($Caso -like '*-sin-disco') { (Leer 'registro').Dispose() }     # desde aquí, toda escritura falla
if ($Caso -like 'fin*') { [IO.File]::WriteAllText((Join-Path $Dir 'fase.txt'), 'fin') }
else { Poner 'abiertaDesdeMs' ([long]((Leer 'reloj').ElapsedMilliseconds - 7200000 + 400)) }
[System.Windows.Forms.Application]::Run()
$guardia.Stop()
Comprobar 'se cierra sola' ($estado.cerrada -and $estado.ms -lt 2000) "cerrada $($estado.cerrada) a los $($estado.ms) ms"
Comprobar 'nunca se ha visto' (-not $estado.visible) ''
Comprobar 'registro cerrado' ([bool](Leer 'cerrado')) ''
$ganchos = @((Leer 'ganchoTeclado'), (Leer 'ganchoRaton'), (Leer 'ganchoPrimerPlano') | ForEach-Object { $_.ToInt64() })
Comprobar 'ningún gancho puesto' ((($ganchos -join ',') -eq '0,0,0') -and -not (Leer 'ganchosPuestos')) ($ganchos -join ',')
"cerrada a los $($estado.ms) ms"
if ($Caso -notlike '*-sin-disco') {
    $filas = @(Get-Content -LiteralPath (Leer 'rutaRegistro') -Encoding UTF8 | ConvertFrom-Csv -Delimiter "`t")
    $cierre = @($filas | Where-Object { $_.mensaje -eq 'CIERRE' })
    $esperado = if ($Caso -eq 'fin') { 'fase fin: la ventana se cierra como con su X' } else { 'caducidad: 120 min desde que se abrió; la ventana se cierra sola' }
    Comprobar 'una fila CIERRE con su razón' ($cierre.Count -eq 1 -and $cierre[0].detalle -eq $esperado) (($cierre | ForEach-Object { $_.detalle }) -join ' | ')
    Comprobar 'FIN es la última fila' ($filas[$filas.Count - 1].mensaje -eq 'FIN') $filas[$filas.Count - 1].mensaje
}
exit 0

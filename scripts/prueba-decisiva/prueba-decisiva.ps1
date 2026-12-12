# Herramienta del PC que se controla para la prueba decisiva de Luxy Remote.
#
#   -Accion orden      construye la orden de arranque y comprueba su sintaxis; no lanza nada
#   -Accion comprobar  comprobaciones previas de sólo lectura (por defecto); 7 si algo bloquea
#   -Accion lanzar     abre la ventana de evidencia FUERA del job de Claude
#   -Accion fase -Fase <nombre>   escribe fase.txt y espera su fila FASE; no la marca si
#                      la Luxy abierta no es la del repositorio, recién compilada, ni la 4
#                      si no se ha reabierto después de la 3
#   -Accion cerrar     fase «fin»; si no se cierra, CloseMainWindow; nunca Stop-Process.
#                      Sólo dice «Cerrada» si la ventana escribió FIN
#
#   powershell.exe -NoProfile -ExecutionPolicy Bypass -File prueba-decisiva.ps1 -Accion comprobar
#
# Tres cerrojos, cada uno con su razón al lado:
#  - $ganchoAutorizadoPorDaniel: el sí de Daniel al gancho global. Decide $metodo;
#    sin él la ventana arranca sin gancho (EjecutarSinGancho).
#  - $hashAprobado: el SHA-256 del .cs que aprobó Daniel.
#  - $autorizadoPorDaniel: el sí de Daniel, delante del sobremesa, a abrir la ventana
#    AHORA. Se pone el día de la prueba; si falta, «lanzar» sale con 5.
param(
    [ValidateSet('orden', 'comprobar', 'lanzar', 'fase', 'cerrar')][string]$Accion = 'comprobar',
    [string]$Fase = '',
    # Dónde escribe la ventana; por defecto, en «datos», al lado de este guion.
    [string]$Carpeta = '',
    # La copia del repositorio cuya Luxy se mide; por defecto, la que contiene este guion.
    [string]$Repositorio = ''
)
# Dicho por Daniel en la sesión del sobremesa el 2026-12-11: «Sí, con gancho» y, tras
# preguntar qué era y leer la explicación, «Sí, lo mantengo». Vale para el sobremesa.
$ganchoAutorizadoPorDaniel = $true
$autorizadoPorDaniel = $false
$hashAprobado = 'PENDIENTE'     # SHA-256 del .cs, con BOM, tal como lo aprobó Daniel
$metodo = if ($ganchoAutorizadoPorDaniel) { 'Ejecutar' } else { 'EjecutarSinGancho' }
$ErrorActionPreference = 'Stop'
# Rutas absolutas: el hijo arranca por WMI, con otra carpeta actual. Una relativa que se pase
# cuenta desde donde se ejecuta esto.
$aqui = (Get-Location).ProviderPath
$raiz = if ($PSScriptRoot) { $PSScriptRoot } else { $aqui }
$carpeta = if ($Carpeta -eq '') { Join-Path $raiz 'datos' } else { [IO.Path]::GetFullPath([IO.Path]::Combine($aqui, $Carpeta)) }
$fuente = Join-Path $raiz 'ventana-prueba-entrada.cs'
$rutaFase = Join-Path $carpeta 'fase.txt'
$errorArranque = Join-Path $carpeta 'arranque-error.txt'
# Sin barra final: con ella, y un espacio en la ruta, git recibe la comilla de cierre como parte
# de la ruta y falla.
$repo = [IO.Path]::GetFullPath($(if ($Repositorio -eq '') { Join-Path $raiz '..\..' } else { [IO.Path]::Combine($aqui, $Repositorio) })).TrimEnd('\')
$listaAntitrampas = Join-Path $raiz 'antitrampas.txt'
$diaYHora = "dd/MM' a las 'HH:mm:ss"

function Get-HashFuente {
    $bytes = [IO.File]::ReadAllBytes($fuente)
    $sha = [Security.Cryptography.SHA256]::Create()
    try { return [BitConverter]::ToString($sha.ComputeHash($bytes)).Replace('-', '') } finally { $sha.Dispose() }
}

# El hijo comprueba el SHA-256 y compila LOS MISMOS bytes que ha comprobado: entre
# la comprobación y la compilación no se vuelve a leer el archivo.
# «lanzar» borra fase.txt antes de crearlo: si ya hay uno, es que se rindió y pidió
# cerrar, y la ventana no se abre.
function New-OrdenHijo([string]$hash) {
    $plantilla = '$b = [IO.File]::ReadAllBytes(''<FUENTE>''); ' +
        'if ([BitConverter]::ToString([Security.Cryptography.SHA256]::Create().ComputeHash($b)).Replace(''-'', '''') -ne ''<HASH>'') ' +
        '{ Set-Content -Encoding UTF8 -LiteralPath ''<ERROR>'' -Value ''SHA-256 distinto del aprobado: no se compila''; exit 6 }; ' +
        'try { Add-Type -TypeDefinition ([Text.Encoding]::UTF8.GetString($b, 3, $b.Length - 3)) -ReferencedAssemblies System.Windows.Forms,System.Drawing -ErrorAction Stop; ' +
        'if (Test-Path -LiteralPath ''<FASE>'') { Set-Content -Encoding UTF8 -LiteralPath ''<ERROR>'' -Value ''Se pidió cerrar antes de abrirse: no se abre''; exit 9 }; ' +
        'exit [LuxyPruebaEntrada]::<METODO>(''<CARPETA>'') } ' +
        'catch { $_ | Out-String | Set-Content -Encoding UTF8 -LiteralPath ''<ERROR>''; exit 3 }'
    return $plantilla.Replace('<FUENTE>', $fuente).Replace('<HASH>', $hash).Replace('<ERROR>', $errorArranque).
        Replace('<FASE>', $rutaFase).Replace('<METODO>', $metodo).Replace('<CARPETA>', $carpeta)
}

function New-LineaOrdenes([string]$hijo) {
    $exe = Join-Path $PSHOME 'powershell.exe'
    return [char]34 + $exe + [char]34 + ' -NoProfile -STA -WindowStyle Hidden -Command ' + [char]34 + $hijo + [char]34
}

function Test-Orden([string]$hijo) {
    $tokens = $null
    $errores = $null
    [void][System.Management.Automation.Language.Parser]::ParseInput($hijo, [ref]$tokens, [ref]$errores)
    $fallos = New-Object System.Collections.Generic.List[string]
    if ($errores.Count -gt 0) { $fallos.Add('sintaxis: ' + (($errores | ForEach-Object { $_.Message }) -join '; ')) }
    if ($hijo.IndexOf([char]34) -ge 0) { $fallos.Add('lleva comillas dobles') }
    if ((New-LineaOrdenes $hijo).Length -ge 8000) { $fallos.Add('la línea de órdenes es demasiado larga') }
    return $fallos
}

# La lista vive en la ventana (INYECTORES); aquí se lee de su código para no copiarla.
function Get-ListaInyectores {
    $texto = [IO.File]::ReadAllText($fuente)
    $m = [regex]::Match($texto, 'string\[\] INYECTORES = \{([^}]*)\}')
    if (-not $m.Success) { throw 'No encuentro la lista INYECTORES en la ventana.' }
    return @([regex]::Matches($m.Groups[1].Value, '"([^"]+)"') | ForEach-Object { $_.Groups[1].Value })
}

# Un antitrampas vigila todo el PC mientras su juego está abierto, y no se sabe cómo trata unos
# ganchos globales ni la entrada inyectada: con uno en marcha no se abre la ventana.
function Get-Antitrampas {
    $nombres = @(Get-Content -LiteralPath $listaAntitrampas -Encoding UTF8 | Where-Object { $_ -ne '' })
    return @(Get-Process -ErrorAction SilentlyContinue | Where-Object { $nombres -contains $_.ProcessName } |
        ForEach-Object { $_.ProcessName } | Sort-Object -Unique)
}

function Get-InstanciasVentana {
    return @(Get-CimInstance Win32_Process -Filter "Name = 'powershell.exe'" |
        Where-Object { $_.CommandLine -and $_.CommandLine.Contains('LuxyPruebaEntrada') -and $_.ProcessId -ne $PID })
}

function Get-RegistroActual {
    $ultimo = Get-ChildItem -LiteralPath $carpeta -Filter 'registro-*.tsv' -ErrorAction SilentlyContinue |
        Sort-Object LastWriteTime | Select-Object -Last 1
    if ($null -eq $ultimo) { return $null }
    return $ultimo.FullName
}

# Las filas se leen línea a línea, como dice la LEYENDA de la ventana.
function Get-Filas([string]$tsv) {
    $lineas = @(Get-Content -LiteralPath $tsv -Encoding UTF8)
    $filas = @($lineas | ConvertFrom-Csv -Delimiter "`t")
    if ($filas.Count -ne $lineas.Count - 1) { throw "El registro no se lee entero: $($filas.Count) filas de $($lineas.Count - 1) líneas." }
    return $filas
}

# Mientras la ventana escribe, una lectura puede pillar una línea a medias: en las
# esperas se vuelve a intentar en lugar de fallar.
function Get-FilasSiPuede([string]$tsv) {
    try { return @(Get-Filas $tsv) } catch { return @() }
}

# Las esperas buscan sólo texto ASCII («`tFASE`t<nombre> »): no dependen de cómo lea
# Select-String los caracteres de fuera de ASCII.
function Test-Linea([string]$tsv, [string]$texto) {
    return [bool](Select-String -LiteralPath $tsv -SimpleMatch -Pattern $texto -Quiet -ErrorAction SilentlyContinue)
}

# Qué Luxy se mide: la que esté abierta. La instalada (Luxy.exe) y la del repositorio
# (electron.exe con apps/desktop) comparten datos, y sólo puede haber una: con la
# instalada abierta, la otra se cierra nada más arrancar. Escribe lo que ve y deja en
# $script:luxyMal por qué no vale, o nada. Que no haya ninguna no es un fallo: en la
# fase 3 se cierra.
function Show-Luxy {
    $mal = New-Object System.Collections.Generic.List[string]
    $rama = "$(& git -C $repo rev-parse --abbrev-ref HEAD)"
    $commit = "$(& git -C $repo rev-parse --short=12 HEAD)"
    $cambiados = @(& git -C $repo status --porcelain --untracked-files=no).Count
    $m = [regex]::Match("$(& git -C $repo log -g -1 --format=%gd --date=unix HEAD)", '\{([0-9]+)\}')
    $movido = if ($m.Success) { [DateTimeOffset]::FromUnixTimeSeconds([long]$m.Groups[1].Value).LocalDateTime } else { $null }
    $salida = Join-Path $repo 'apps\desktop\out\main\index.js'
    $compilado = if (Test-Path -LiteralPath $salida) { (Get-Item -LiteralPath $salida).LastWriteTime } else { $null }
    "Repositorio: rama $rama, commit $commit" + $(if ($cambiados -gt 0) { ", $cambiados archivos con cambios sin confirmar" } else { '' }) +
        ' · compilado ' + $(if ($null -eq $compilado) { 'nunca' } else { 'el ' + $compilado.ToString($diaYHora) })
    # Sin rama o sin compilar no hay con qué comparar: la Luxy abierta puede ser la buena.
    if ($rama -eq '' -or $null -eq $compilado) {
        $script:luxyAbierta = $null
        $script:luxyMal = "en $repo no hay una Luxy compilada: pasa -Repositorio '<carpeta de Luxy>' o, si es esa, npm run build"
        return
    }

    $electron = Join-Path $repo 'node_modules\electron\dist\electron.exe'
    $abiertas = @(Get-CimInstance Win32_Process -Filter "Name = 'Luxy.exe' OR Name = 'electron.exe'" |
        Where-Object { $_.CommandLine -notmatch '--type=' -and ($_.Name -eq 'Luxy.exe' -or $_.CommandLine -match 'apps[\\/]desktop') })
    if ($abiertas.Count -eq 0) { 'Luxy: no está abierta' }
    foreach ($l in $abiertas) {
        "Luxy: $($l.ExecutablePath), PID $($l.ProcessId), abierta el $($l.CreationDate.ToString($diaYHora))"
        if ($l.ExecutablePath -ne $electron) { $mal.Add("la Luxy abierta (PID $($l.ProcessId)) no es la del repositorio: que Daniel la cierre desde su icono de la bandeja") }
        elseif ($l.CreationDate -lt $compilado) { $mal.Add("la Luxy abierta (PID $($l.ProcessId)) es anterior a lo compilado: ciérrala y vuelve a abrirla") }
        elseif ($null -eq $movido -or $compilado -lt $movido) { $mal.Add('lo compilado es anterior al último cambio de rama o de commit: npm run build') }
    }
    $script:luxyMal = $mal -join '; '
    $script:luxyAbierta = if ($abiertas.Count -eq 1) { $abiertas[0].CreationDate } else { $null }
}

# La fase 4 prueba un permiso guardado en disco: la Luxy abierta tiene que ser posterior a
# la 3. La X de su ventana sólo la esconde, y al «abrirla» vuelve la misma. Da la razón
# para no marcarla, o nada.
function Test-Reabierta([string]$tsv) {
    $ultima = Get-Filas $tsv | Where-Object { $_.mensaje -eq 'FASE' -and $_.detalle -match '^[23]([^0-9]|$)' } | Select-Object -Last 1
    if ($null -eq $ultima -or $ultima.detalle[0] -ne '3') { return 'después del alta va la 3, en la que se reabre Luxy' }
    $marcada = [DateTime]::ParseExact($ultima.utc, "yyyy-MM-dd'T'HH:mm:ss.fff'Z'", [Globalization.CultureInfo]::InvariantCulture, [Globalization.DateTimeStyles]'AssumeUniversal, AdjustToUniversal')
    if ($null -eq $script:luxyAbierta) { return 'no hay ninguna Luxy abierta' }
    if ($script:luxyAbierta.ToUniversalTime() -le $marcada) { return 'la Luxy abierta es la de antes de la 3: que Daniel la cierre con «Salir completamente», en el icono de la bandeja, y se vuelve a abrir' }
}

# Windows arranca su servicio de hora, corrige el reloj de golpe a los
# SpecialPollInterval segundos (32.768: 9,1 h) y lo para. Un salto durante la prueba
# deja los tres criterios en NO DEMOSTRADO.
function Get-ProximoSaltoHora {
    $servicio = Get-CimInstance Win32_Service -Filter "Name = 'w32time'"
    if (-not $servicio.ProcessId) { return $null }
    $cada = (Get-ItemProperty -LiteralPath 'HKLM:\SYSTEM\CurrentControlSet\Services\W32Time\TimeProviders\NtpClient').SpecialPollInterval
    $salto = (Get-CimInstance Win32_Process -Filter "ProcessId = $($servicio.ProcessId)").CreationDate.AddSeconds($cada)
    if ($salto -lt (Get-Date)) { return $null }
    return $salto
}

# Escribe lo que ve y deja en $script:bloqueos lo que impediría lanzar.
function Show-Comprobaciones {
    $bloqueos = New-Object System.Collections.Generic.List[string]
    $script:bloqueos = $bloqueos
    $bytes = [IO.File]::ReadAllBytes($fuente)
    $hash = Get-HashFuente
    $conBom = $bytes.Length -ge 3 -and $bytes[0] -eq 0xEF -and $bytes[1] -eq 0xBB -and $bytes[2] -eq 0xBF
    "Código: SHA-256 $hash · BOM " + $(if ($conBom) { 'sí' } else { 'NO' })
    if (-not $conBom) { $bloqueos.Add('el .cs no empieza por BOM: el hijo lo saltaría mal') }
    if ($hash -ne $hashAprobado) { $bloqueos.Add("el SHA-256 no es el aprobado ($hashAprobado)") }
    # Con @(): PowerShell 5.1 deshace el array de uno al devolverlo, y un solo proceso no tiene .Count.
    $otras = @(Get-InstanciasVentana)
    if ($otras.Count -gt 0) { $bloqueos.Add('ya hay una ventana de prueba abierta: PID ' + (($otras | ForEach-Object { $_.ProcessId }) -join ', ')) }

    $vigilan = @(Get-Antitrampas)
    'Antitrampas en marcha: ' + $(if ($vigilan.Count -eq 0) { 'ninguno' } else { $vigilan -join ', ' })
    if ($vigilan.Count -gt 0) { $bloqueos.Add('hay un antitrampas en marcha (' + ($vigilan -join ', ') + '): que Daniel cierre el juego y su cliente') }

    # Un inyector abierto no invalida un cero, pero impide atribuir a Luxy una
    # inyectada, que es el positivo de (1): se cierran todos antes de lanzar.
    $lista = Get-ListaInyectores
    $abiertos = @(Get-Process -ErrorAction SilentlyContinue | Where-Object { $lista -contains $_.ProcessName } |
        Sort-Object ProcessName, Id | ForEach-Object { '{0} (pid {1}, sesión {2})' -f $_.ProcessName, $_.Id, $_.SessionId })
    'Otros programas que pueden inyectar entrada, abiertos: ' + $(if ($abiertos.Count -eq 0) { 'ninguno' } else { $abiertos -join ', ' })
    if ($abiertos.Count -gt 0) { $bloqueos.Add('programas que pueden inyectar entrada, abiertos: ' + ($abiertos -join ', ') + '; ciérralos') }

    # Escritorio remoto de Chrome: remoting_desktop sólo existe con un cliente conectado,
    # y su entrada sale INYECTADA igual que la de Luxy.
    $crd = @(Get-Process remoting_desktop -ErrorAction SilentlyContinue)
    $ultimo = $null
    # Sin eventos, o sin Escritorio remoto de Chrome instalado, no es un fallo.
    try { $ultimo = Get-WinEvent -FilterHashtable @{ LogName = 'Application'; ProviderName = 'chromoting'; Id = 1, 2 } -MaxEvents 1 -ErrorAction Stop }
    catch { if ($_.FullyQualifiedErrorId -notlike 'NoMatching*') { throw } }
    $estadoCrd = if ($null -eq $ultimo) { 'sin eventos' } elseif ($ultimo.Id -eq 1) { 'último evento: cliente CONECTADO ' + $ultimo.TimeCreated.ToString('HH:mm:ss') } else { 'último evento: desconectado ' + $ultimo.TimeCreated.ToString('HH:mm:ss') }
    'Escritorio remoto de Chrome: ' + $(if ($crd.Count -gt 0) { 'remoting_desktop ABIERTO' } else { 'sin remoting_desktop' }) + ' · ' + $estadoCrd
    if ($crd.Count -gt 0 -or ($null -ne $ultimo -and $ultimo.Id -eq 1)) { $bloqueos.Add('Escritorio remoto de Chrome tiene un cliente conectado: desconéctalo') }

    # Sólo informa: «lanzar» pide la consola oculta, y una consola oculta no se pasa
    # al terminal predeterminado.
    $delegacion = (Get-ItemProperty -LiteralPath 'HKCU:\Console\%%Startup' -ErrorAction SilentlyContinue).DelegationConsole
    'Terminal predeterminado: ' + $(if (-not $delegacion) { 'sin fijar (lo decide Windows)' }
        elseif ($delegacion -eq '{B23D10C0-E52E-411E-9D5B-C09FDF709C7D}') { 'Host de la consola de Windows' } else { "otro ($delegacion)" })

    Show-Luxy
    if ($script:luxyMal -ne '') { $bloqueos.Add($script:luxyMal) }

    # 120 min: lo que dura la ventana abierta (CADUCIDAD_MS).
    $salto = Get-ProximoSaltoHora
    'Reloj de Windows: ' + $(if ($null -eq $salto) { 'sin corrección prevista' } else { 'se corregirá de golpe el ' + $salto.ToString($diaYHora) })
    if ($null -ne $salto -and $salto -lt (Get-Date).AddMinutes(120)) { $bloqueos.Add('Windows corregirá la hora de golpe a las ' + $salto.ToString('HH:mm:ss') + ', dentro de la prueba: lanza después') }
    if ($bloqueos.Count -eq 0) { 'Comprobaciones: nada impide lanzar.' }
    else { 'Comprobaciones: NO se puede lanzar todavía:'; $bloqueos | ForEach-Object { ' - ' + $_ } }
}

Add-Type -TypeDefinition @'
using System;
using System.Runtime.InteropServices;
public static class VentanaVisible
{
    [DllImport("user32.dll")] public static extern bool IsIconic(IntPtr hwnd);
}
'@

switch ($Accion) {
    'orden' {
        $hijo = New-OrdenHijo $hashAprobado
        $fallos = Test-Orden $hijo
        New-LineaOrdenes $hijo
        if ($fallos.Count -eq 0) { 'Orden válida: sin errores de sintaxis ni comillas dobles.'; exit 0 }
        $fallos | ForEach-Object { 'FALLO: ' + $_ }
        exit 1
    }
    'comprobar' {
        Show-Comprobaciones
        if ($script:bloqueos.Count -gt 0) { exit 7 }
        exit 0
    }
    'lanzar' {
        "Método: $metodo · gancho global " + $(if ($ganchoAutorizadoPorDaniel) { 'autorizado por Daniel' } else { 'NO autorizado: arranca sin gancho' })
        if (-not $autorizadoPorDaniel) { 'No se lanza: falta el sí de Daniel, delante del PC, a abrir la ventana ahora.'; exit 5 }
        Show-Comprobaciones
        if ($script:bloqueos.Count -gt 0) { exit 7 }
        $hijo = New-OrdenHijo $hashAprobado
        $fallos = Test-Orden $hijo
        if ($fallos.Count -gt 0) { $fallos | ForEach-Object { 'FALLO: ' + $_ }; exit 1 }
        [void](New-Item -ItemType Directory -Force -Path $carpeta)
        Remove-Item -LiteralPath $rutaFase, $errorArranque -ErrorAction SilentlyContinue
        $previos = @(Get-ChildItem -LiteralPath $carpeta -Filter 'registro-*.tsv' -ErrorAction SilentlyContinue | ForEach-Object { $_.FullName })
        $desde = Get-Date
        # Win32_Process.Create la cuelga de WmiPrvSE: fuera del job de la app de Claude.
        # ShowWindow = 0 (SW_HIDE) esconde la consola desde el principio y hace que
        # Windows no la pase a Windows Terminal. Si ese SW_HIDE llegase al primer
        # ShowWindow del formulario, la ventana se vuelve a mostrar en Shown y, si aun
        # así no se ve, no instala los ganchos.
        $arranque = New-CimInstance -ClassName Win32_ProcessStartup -ClientOnly -Property @{ ShowWindow = [uint16]0 }
        $r = Invoke-CimMethod -ClassName Win32_Process -MethodName Create -Arguments @{
            CommandLine = (New-LineaOrdenes $hijo); CurrentDirectory = $carpeta; ProcessStartupInformation = $arranque }
        if ($r.ReturnValue -ne 0) { "Win32_Process.Create devolvió $($r.ReturnValue)"; exit 1 }
        $pidVentana = [int]$r.ProcessId
        "Lanzada: PID $pidVentana"
        $reloj = [Diagnostics.Stopwatch]::StartNew()
        $tsv = $null
        $hayGanchos = $false
        while ($reloj.ElapsedMilliseconds -lt 20000 -and -not $hayGanchos) {
            Start-Sleep -Milliseconds 250
            if ($null -eq (Get-Process -Id $pidVentana -ErrorAction SilentlyContinue)) { break }
            if ($null -eq $tsv) {
                $tsv = Get-ChildItem -LiteralPath $carpeta -Filter 'registro-*.tsv' -ErrorAction SilentlyContinue |
                    Where-Object { $previos -notcontains $_.FullName } | Select-Object -First 1 -ExpandProperty FullName
            }
            if ($tsv) { $hayGanchos = Test-Linea $tsv "`tGANCHOS`t" }
        }
        $proceso = Get-Process -Id $pidVentana -ErrorAction SilentlyContinue
        if ($null -eq $proceso) {
            'La ventana no sigue abierta.'
            if (Test-Path -LiteralPath $errorArranque) { Get-Content -LiteralPath $errorArranque -Encoding UTF8 }
            Get-ChildItem -LiteralPath $carpeta -Filter 'error-*.txt' -ErrorAction SilentlyContinue |
                Where-Object { $_.LastWriteTime -ge $desde } | ForEach-Object { $_.Name; Get-Content -LiteralPath $_.FullName -Encoding UTF8 }
            exit 1
        }
        $problemas = New-Object System.Collections.Generic.List[string]
        # MainWindowHandle sólo da ventanas visibles y sin dueño: 0 es «oculta o aún
        # sin crear». Sin gancho, la fila GANCHOS sale antes de crear la ventana.
        $hwnd = [IntPtr]::Zero
        $espera = [Diagnostics.Stopwatch]::StartNew()
        while ($espera.ElapsedMilliseconds -lt 5000) {
            $proceso.Refresh()
            $hwnd = $proceso.MainWindowHandle
            if ($hwnd -ne [IntPtr]::Zero) { break }
            Start-Sleep -Milliseconds 100
        }
        $estadoVentana = if ($hwnd -eq [IntPtr]::Zero) { 'sin ventana visible (oculta o aún sin crear)' }
            elseif ([VentanaVisible]::IsIconic($hwnd)) { 'minimizada' } else { 'visible' }
        'Ventana: ' + $estadoVentana
        if ($estadoVentana -ne 'visible') { $problemas.Add('la ventana no está visible: ' + $estadoVentana) }
        "Registro: $tsv"
        $filas = if ($tsv) { @(Get-FilasSiPuede $tsv) } else { @() }
        $filas | Where-Object { 'PROCESO', 'GANCHOS', 'INYECTORES', 'ERROR' -contains $_.mensaje } |
            ForEach-Object { '{0}: {1}' -f $_.mensaje, $_.detalle }
        $ganchos = $filas | Where-Object { $_.mensaje -eq 'GANCHOS' } | Select-Object -First 1
        if ($null -eq $ganchos) { $problemas.Add('en 20 s no ha aparecido la fila GANCHOS') }
        elseif ($metodo -eq 'Ejecutar' -and -not $ganchos.detalle.StartsWith('teclado activo · ratón activo · primer plano activo')) {
            $problemas.Add('los ganchos no están activos: ' + $ganchos.detalle)
        }
        $datos = $filas | Where-Object { $_.mensaje -eq 'PROCESO' } | Select-Object -First 1
        foreach ($exigido in 'integridad Alta', 'elevado sí', 'en job no') {
            if ($null -eq $datos -or -not $datos.detalle.Contains($exigido)) { $problemas.Add("la fila PROCESO no dice «$exigido»") }
        }
        if ($problemas.Count -gt 0) {
            'NO vale para la prueba:'
            $problemas | ForEach-Object { ' - ' + $_ }
            # La fase «fin» la cierra como su X: quita los ganchos y escribe FIN.
            [IO.File]::WriteAllText($rutaFase, 'fin', (New-Object System.Text.UTF8Encoding $false))
            'Se le ha pedido cerrarse (fase fin). Confírmalo con -Accion cerrar.'
            exit 8
        }
        'Lista para la fase 0-calibracion.'
        exit 0
    }
    'fase' {
        # La ventana guarda el nombre limpio y recortado: sólo se admite uno que no
        # cambie al guardarse, o su fila FASE no se encontraría.
        if ($Fase -cnotmatch '^[A-Za-z0-9._-]{1,120}\z') { 'Nombre de fase no válido: letras, cifras, punto, guion o guion bajo, hasta 120.'; exit 1 }
        if ($Fase -eq 'fin') { 'La fase fin la escribe -Accion cerrar.'; exit 1 }
        $tsv = Get-RegistroActual
        if ($null -eq $tsv) { 'No hay registro: ¿está abierta la ventana?'; exit 1 }
        $patron = "`tFASE`t" + $Fase + ' '
        # Un nombre repetido casaría con la fila vieja: cada fase lleva el suyo.
        if (Test-Linea $tsv $patron) { "La fase $Fase ya se usó: elige otro nombre."; exit 1 }
        Show-Luxy
        if ($script:luxyMal -ne '') { "No se marca la fase: $($script:luxyMal)"; exit 1 }
        if ($Fase -match '^4([^0-9]|$)') {
            $sinReabrir = Test-Reabierta $tsv
            if ($sinReabrir) { "No se marca la fase: $sinReabrir"; exit 1 }
        }
        [IO.File]::WriteAllText($rutaFase, $Fase, (New-Object System.Text.UTF8Encoding $false))
        $reloj = [Diagnostics.Stopwatch]::StartNew()
        while ($reloj.ElapsedMilliseconds -lt 5000) {
            # La ventana puede estar escribiendo: si no se lee entero, se vuelve a mirar.
            $filas = if (Test-Linea $tsv $patron) { @(Get-FilasSiPuede $tsv) } else { @() }
            if ($filas.Count -gt 0) {
                $filas | Where-Object { $_.mensaje -eq 'FASE' -and $_.detalle.StartsWith($Fase + ' ') } |
                    ForEach-Object { 'FASE anotada: ' + $_.utc + ' · ' + $_.detalle }
                $filas | Where-Object { $_.mensaje -eq 'INYECTORES' } | Select-Object -Last 1 |
                    ForEach-Object { 'INYECTORES: ' + $_.detalle }
                exit 0
            }
            Start-Sleep -Milliseconds 100
        }
        "En 5 s la ventana no ha anotado la fase $Fase."
        exit 1
    }
    'cerrar' {
        [IO.File]::WriteAllText($rutaFase, 'fin', (New-Object System.Text.UTF8Encoding $false))
        # Todas las que haya, también una que aún no haya abierto su registro. Se buscan
        # por su línea de órdenes y no por el PID del registro: si la ventana ya salió,
        # Windows puede haber dado su PID a otro programa.
        foreach ($instancia in @(Get-InstanciasVentana)) {
            $p = Get-Process -Id $instancia.ProcessId -ErrorAction SilentlyContinue
            if (-not $p -or $p.WaitForExit(10000)) { continue }
            'La fase fin no la ha cerrado en 10 s: se le pide cerrar como con su X (CloseMainWindow).'
            [void]$p.CloseMainWindow()
            if (-not $p.WaitForExit(10000)) { "Sigue abierta (PID $($p.Id)). No se mata: que Daniel la cierre con su X."; exit 1 }
        }
        $tsv = Get-RegistroActual
        if ($null -eq $tsv) { 'No hay registro.'; exit 1 }
        $filas = @(Get-Filas $tsv)
        $filas | Where-Object { 'CIERRE', 'GANCHOS', 'FIN', 'ERROR' -contains $_.mensaje } |
            ForEach-Object { '{0} {1}: {2}' -f $_.utc, $_.mensaje, $_.detalle }
        if (@($filas | Where-Object { $_.mensaje -eq 'FIN' }).Count -ne 1) {
            "La ventana ya no está, pero no escribió FIN: el registro no está entero. Registro: $tsv"
            exit 1
        }
        "Cerrada. Registro: $tsv"
        exit 0
    }
}

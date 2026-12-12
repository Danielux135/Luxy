# Cuánto tarda el análisis con un registro grande, como el de una prueba real con el ratón
# del visor pasando por la ventana. Se hace con la ventana aún abierta y una sesión viva que se
# corta sola a los 10 minutos: importa. No abre ventanas ni instala ganchos.
param([int]$Movimientos = 6000)
$ErrorActionPreference = 'Stop'
$raiz = if ($PSScriptRoot) { $PSScriptRoot } else { (Get-Location).ProviderPath }
Set-Location -LiteralPath $raiz
$dir = Join-Path $raiz 'salidas\prueba-medida'
if (Test-Path -LiteralPath $dir) { Remove-Item -LiteralPath $dir -Recurse -Force }
New-Item -ItemType Directory -Path $dir | Out-Null
$utf8 = New-Object System.Text.UTF8Encoding $false
$guion = Join-Path $dir 'guion.ps1'
[IO.File]::WriteAllText($guion, "Do-HastaLa3; Do-Conexion; Send-Movimiento $Movimientos; Do-Retirada; Do-Final", $utf8)
[IO.File]::WriteAllText((Join-Path $dir 'crd.txt'), '', $utf8)
$motor = Join-Path $raiz 'motor-rondas.ps1'
$o = powershell.exe -NoProfile -STA -Command "& ([scriptblock]::Create([IO.File]::ReadAllText('$motor'))) -Guion '$guion' -Dir '$dir' -Cierre no" 2>&1
if ($LASTEXITCODE -ne 0) { throw ($o -join ' ') }
$tsv = Get-ChildItem -LiteralPath $dir -Filter 'registro-*.tsv' | Select-Object -First 1 -ExpandProperty FullName
$reloj = [Diagnostics.Stopwatch]::StartNew()
$s = @(powershell.exe -NoProfile -Command "& ([scriptblock]::Create([IO.File]::ReadAllText('$raiz\analizar-registro.ps1'))) -Provisional -Cadena k3x9 -Tsv '$tsv' -Auditoria '$dir\historial.json' -EventosCrd '$dir\crd.txt'")
"$((Get-Item -LiteralPath $tsv).Length) bytes · análisis en $([int]$reloj.Elapsed.TotalSeconds) s"
$s | Where-Object { $_ -like 'Entero*' -or $_ -like 'PROBLEMAS*' -or $_ -match '^\([123]\) ' }

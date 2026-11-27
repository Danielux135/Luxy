<#
.SYNOPSIS
    Construye el ZIP de diagnostico de Luxy para Windows x64.
.EXAMPLE
    .\scripts\package-remote-diagnostics.ps1 -DateStamp 20261126
.EXAMPLE
    .\scripts\package-remote-diagnostics.ps1 -DateStamp 20261126 -Revision 2
#>
[CmdletBinding()]
param(
    [ValidatePattern('^[0-9]{8}$')]
    [string]$DateStamp = (Get-Date -Format 'yyyyMMdd'),
    [ValidateRange(1, 99)]
    [int]$Revision = 1
)
$ErrorActionPreference = 'Stop'

function Get-StreamDigest([IO.Stream]$Stream) {
    $sha = [Security.Cryptography.SHA256]::Create()
    try { return [BitConverter]::ToString($sha.ComputeHash($Stream)).Replace('-', '').ToLowerInvariant() }
    finally { $sha.Dispose(); $Stream.Dispose() }
}

function Assert-Win64([string]$FilePath) {
    $reader = [IO.BinaryReader]::new([IO.File]::OpenRead($FilePath))
    try {
        if ($reader.ReadUInt16() -ne 0x5a4d) { throw "Ejecutable no valido: $FilePath" }
        $reader.BaseStream.Position = 60
        $reader.BaseStream.Position = $reader.ReadInt32()
        if ($reader.ReadUInt32() -ne 0x4550 -or $reader.ReadUInt16() -ne 0x8664) {
            throw "Se esperaba un binario AMD64: $FilePath"
        }
    } finally { $reader.Dispose() }
}

$repo = Split-Path -Parent $PSScriptRoot
$desktop = Join-Path $repo 'apps\desktop'
$electron = Join-Path $repo 'node_modules\electron\dist'
$builder = Join-Path $repo 'node_modules\.bin\electron-builder.cmd'
$asarCli = Join-Path $repo 'node_modules\@electron\asar\bin\asar.js'
$marker = 'luxy-remote-diagnostics-v1'
$markerName = "$marker.flag"
$revisionSuffix = if ($Revision -gt 1) { "-r$Revision" } else { '' }
$edition = "$DateStamp$revisionSuffix"
$release = Join-Path $desktop "release\Luxy-Remote-Diagnostico-$edition"
$destination = Join-Path $release "Luxy-Remote-Diagnostico-Windows-x64-$edition.zip"
$token = [Guid]::NewGuid().ToString('N')
$tempBase = [IO.Path]::GetFullPath([IO.Path]::GetTempPath()).TrimEnd('\')
$stage = Join-Path $tempBase "luxy-diagnostic-$token"
$partial = Join-Path $release "$token.partial"
$oldDiscovery = $env:CSC_IDENTITY_AUTO_DISCOVERY

[void][IO.Directory]::CreateDirectory($stage)
Push-Location $repo
try {
    $env:CSC_IDENTITY_AUTO_DISCOVERY = 'false'
    & npm.cmd run build
    if ($LASTEXITCODE -ne 0) { throw 'Fallo la compilacion de Luxy.' }

    Set-Location -LiteralPath $desktop
    & $builder --win --x64 --dir --publish never --config electron-builder.yml "-c.electronDist=$electron" "-c.directories.output=$stage"
    if ($LASTEXITCODE -ne 0) { throw 'Fallo electron-builder.' }

    $unpacked = Join-Path $stage 'win-unpacked'
    $resources = Join-Path $unpacked 'resources'
    $asar = Join-Path $resources 'app.asar'
    $native = Join-Path $resources 'app.asar.unpacked\node_modules\@koromix\koffi-win32-x64\win32_x64\koffi.node'
    Assert-Win64 (Join-Path $unpacked 'Luxy.exe')
    Assert-Win64 $native
    $capture = Join-Path $resources 'native\windows-capture.exe'
    $compiledCapture = Join-Path $desktop 'out\native\windows-capture.exe'
    Assert-Win64 $capture
    if ((Get-StreamDigest ([IO.File]::OpenRead($capture))) -ne (Get-StreamDigest ([IO.File]::OpenRead($compiledCapture)))) {
        throw 'El capturador nativo empaquetado difiere de la compilacion.'
    }
    Add-Type -AssemblyName System.IO.Compression.FileSystem
    $helperPackage = [IO.Compression.ZipFile]::OpenRead((Join-Path $resources 'native\Luxy.RemoteCapture.msix'))
    try {
        $helperEntry = $helperPackage.GetEntry('windows-capture.exe')
        if ($null -eq $helperEntry -or (Get-StreamDigest ($helperEntry.Open())) -ne (Get-StreamDigest ([IO.File]::OpenRead($compiledCapture)))) {
            throw 'El paquete de captura sin borde contiene un auxiliar distinto.'
        }
    } finally { $helperPackage.Dispose() }
    if ((Get-StreamDigest ([IO.File]::OpenRead((Join-Path $resources 'native\register-capture.ps1')))) -ne
        (Get-StreamDigest ([IO.File]::OpenRead((Join-Path $desktop 'native\windows-capture\register-capture.ps1'))))) {
        throw 'El registro del capturador difiere del original.'
    }

    Set-Location -LiteralPath $stage
    & node $asarCli extract-file $asar 'out\main\index.js'
    if ($LASTEXITCODE -ne 0) { throw 'Falta el proceso principal en el ASAR.' }
    $publishedMain = Join-Path $stage 'index.js'
    $compiledMain = Join-Path $desktop 'out\main\index.js'
    if ((Get-StreamDigest ([IO.File]::OpenRead($publishedMain))) -ne (Get-StreamDigest ([IO.File]::OpenRead($compiledMain))) -or
        -not [IO.File]::ReadAllText($publishedMain).Contains($marker)) {
        throw 'El proceso principal empaquetado no corresponde al diagnostico compilado.'
    }
    foreach ($asset in @('out\viewer-preload\viewer.cjs', 'out\renderer\patron-luxy\index.html', 'out\renderer\patron-luxy\paint.js')) {
        & node $asarCli extract-file $asar $asset
        if ($LASTEXITCODE -ne 0) { throw "Falta un recurso del visor o del patron: $asset" }
        $packedAsset = Join-Path $stage ([IO.Path]::GetFileName($asset))
        if ((Get-StreamDigest ([IO.File]::OpenRead($packedAsset))) -ne (Get-StreamDigest ([IO.File]::OpenRead((Join-Path $desktop $asset))))) {
            throw "El recurso del visor o del patron difiere de la compilacion: $asset"
        }
    }
    $agent = Join-Path $resources 'agent\host-entry.js'
    $compiledAgent = Join-Path $desktop 'out\agent\host-entry.js'
    if ((Get-StreamDigest ([IO.File]::OpenRead($agent))) -ne (Get-StreamDigest ([IO.File]::OpenRead($compiledAgent)))) {
        throw 'El agente empaquetado no corresponde a la compilacion.'
    }
    [IO.File]::WriteAllBytes((Join-Path $resources $markerName), [Text.Encoding]::ASCII.GetBytes("$marker`n"))

    # El origen es la salida nueva del empaquetador. Se conserva el arbol de Electron completo.
    Add-Type -AssemblyName System.IO.Compression
    Add-Type -AssemblyName System.IO.Compression.FileSystem
    [void][IO.Directory]::CreateDirectory($release)
    $files = [IO.Directory]::GetFiles($unpacked, '*', [IO.SearchOption]::AllDirectories)
    [Array]::Sort($files, [StringComparer]::Ordinal)
    $prefix = "Luxy-Remote-Diagnostico$revisionSuffix/"
    $fixedTime = [DateTimeOffset]::new(2000, 1, 1, 0, 0, 0, [TimeSpan]::Zero)
    $zip = [IO.Compression.ZipFile]::Open($partial, [IO.Compression.ZipArchiveMode]::Create)
    try {
        foreach ($file in $files) {
            $name = $prefix + $file.Substring($unpacked.Length + 1).Replace('\', '/')
            $entry = $zip.CreateEntry($name, [IO.Compression.CompressionLevel]::Optimal)
            $entry.LastWriteTime = $fixedTime
            $entryStream = $entry.Open()
            try {
                $inputStream = [IO.File]::OpenRead($file)
                try { $inputStream.CopyTo($entryStream) } finally { $inputStream.Dispose() }
            } finally { $entryStream.Dispose() }
        }
    } finally { $zip.Dispose() }

    $zip = [IO.Compression.ZipFile]::OpenRead($partial)
    try {
        if ($zip.Entries.Count -ne $files.Count) { throw 'El inventario del ZIP no coincide.' }
        foreach ($file in $files) {
            $name = $prefix + $file.Substring($unpacked.Length + 1).Replace('\', '/')
            $entry = $zip.GetEntry($name)
            if ($null -eq $entry -or (Get-StreamDigest ($entry.Open())) -ne (Get-StreamDigest ([IO.File]::OpenRead($file)))) {
                throw "El ZIP difiere del paquete: $name"
            }
        }
    } finally { $zip.Dispose() }

    if ([IO.File]::Exists($destination)) {
        [IO.File]::Replace($partial, $destination, [System.Management.Automation.Language.NullString]::Value)
    }
    else { [IO.File]::Move($partial, $destination) }
    Write-Output $destination
    Write-Output ("SHA-256 {0} ({1} bytes)" -f (Get-StreamDigest ([IO.File]::OpenRead($destination))), ([IO.FileInfo]$destination).Length)
} finally {
    Pop-Location
    $env:CSC_IDENTITY_AUTO_DISCOVERY = $oldDiscovery
    if ([IO.File]::Exists($partial)) { Remove-Item -LiteralPath $partial -Force }
    $stageInfo = Get-Item -LiteralPath $stage
    if ($stageInfo.Parent.FullName -eq $tempBase -and $stageInfo.Name -eq "luxy-diagnostic-$token" -and
        -not ($stageInfo.Attributes -band [IO.FileAttributes]::ReparsePoint)) {
        Remove-Item -LiteralPath $stageInfo.FullName -Recurse -Force
    }
}

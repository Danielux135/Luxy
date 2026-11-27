[CmdletBinding()]
param([Parameter(Mandatory=$true)][string]$OutputDirectory)
$ErrorActionPreference = 'Stop'
Add-Type -Path (Join-Path $PSScriptRoot 'IdentityPackage.cs')
$icon = [IO.File]::ReadAllBytes((Join-Path $PSScriptRoot '../../build/icon.ico'))
# The application's ICO contains a single 256px PNG.
$length = [BitConverter]::ToUInt32($icon, 14)
$start = [BitConverter]::ToUInt32($icon, 18)
if ($length -lt 8 -or ([long]$start + $length) -gt $icon.Length -or [BitConverter]::ToString($icon,$start,8) -ne '89-50-4E-47-0D-0A-1A-0A') {
    throw 'Falta el PNG del icono de Luxy.'
}
$logo = Join-Path $OutputDirectory ([Guid]::NewGuid().ToString('N') + '.png')
$partial = Join-Path $OutputDirectory ([Guid]::NewGuid().ToString('N') + '.msix')
$package = Join-Path $OutputDirectory 'Luxy.RemoteCapture.msix'
$manifest = Join-Path $OutputDirectory ([Guid]::NewGuid().ToString('N') + '.xml')
try {
    [IO.File]::WriteAllBytes($logo, $icon[$start..($start + $length - 1)])
    $xml = [xml][IO.File]::ReadAllText((Join-Path $PSScriptRoot 'AppxManifest.xml'))
    $now = [DateTime]::UtcNow
    $day = [int]($now.Date - [DateTime]::new(2020,1,1)).TotalDays
    $xml.Package.Identity.Version = '1.{0}.{1}.{2}' -f $day, ($now.Hour * 60 + $now.Minute), ($now.Second * 1000 + $now.Millisecond)
    $xml.Save($manifest)
    [LuxyCaptureIdentityPackage]::Write($manifest, $logo, (Join-Path $OutputDirectory 'windows-capture.exe'), $partial)
    if ([IO.File]::Exists($package)) { [IO.File]::Replace($partial, $package, [System.Management.Automation.Language.NullString]::Value) }
    else { [IO.File]::Move($partial, $package) }
    [IO.File]::Copy((Join-Path $PSScriptRoot 'register-capture.ps1'), (Join-Path $OutputDirectory 'register-capture.ps1'), $true)
} finally {
    if ([IO.File]::Exists($logo)) { [IO.File]::Delete($logo) }
    if ([IO.File]::Exists($manifest)) { [IO.File]::Delete($manifest) }
    if ([IO.File]::Exists($partial)) { [IO.File]::Delete($partial) }
}

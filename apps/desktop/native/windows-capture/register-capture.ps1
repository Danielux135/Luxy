[CmdletBinding()]
param([ValidateSet('Inspect','Install')][string]$Mode = 'Inspect')
$ErrorActionPreference = 'Stop'
$packageName = 'Luxy.RemoteCapture.Test'
$packageFile = Join-Path $PSScriptRoot 'Luxy.RemoteCapture.msix'
$helper = Join-Path $PSScriptRoot 'windows-capture.exe'

function Get-MatchingCapture {
    $installed = Get-AppxPackage -Name $packageName | Where-Object IsFramework -eq $false | Select-Object -First 1
    if ($null -eq $installed) { return $null }
    if ($installed.Publisher -ne 'CN=Luxy, OID.2.25.311729368913984317654407730594956997722=1') { return $null }
    $actual = Join-Path $installed.InstallLocation 'windows-capture.exe'
    if (![IO.File]::Exists($actual)) { return $null }
    $actualHash = (Get-FileHash -LiteralPath $actual).Hash
    # The previous release speaks the same --monitor protocol. Pin its manifest
    # (including the alias target) and payload when reusing an existing grant.
    # Explicit Install still requires the current build.
    if ($Mode -eq 'Inspect' -and $installed.PackageFamilyName -ceq 'Luxy.RemoteCapture.Test_1sc0fn5jc2dfc' -and
        [version]$installed.Version -eq [version]'1.2529.696.22006' -and
        $actualHash -eq '1399F6A3499485AC673B11F59FE91C3B125FD94840E3363D7AA986C9E9E3CB24') {
        $previousManifest = Join-Path $installed.InstallLocation 'AppxManifest.xml'
        if ((Get-FileHash -LiteralPath $previousManifest).Hash -eq
            '1FFA333255377BE8D2B14577A7E409E9A9A35C191BC3E30F9A5358711BF80EA3') { return $installed }
    }
    Add-Type -AssemblyName System.IO.Compression.FileSystem
    $zip = [IO.Compression.ZipFile]::OpenRead($packageFile)
    try {
        $manifestStream = $zip.GetEntry('AppxManifest.xml').Open()
        try {
            $manifest = [xml]::new()
            $manifest.XmlResolver = $null
            $manifest.Load($manifestStream)
        } finally { $manifestStream.Dispose() }
    } finally { $zip.Dispose() }
    if ([version]$installed.Version -ne [version]$manifest.Package.Identity.Version) { return $null }
    if ($actualHash -ne (Get-FileHash -LiteralPath $helper).Hash) { return $null }
    return $installed
}

try {
    Import-Module -Name (Join-Path $PSHOME 'Modules\Microsoft.PowerShell.Utility\Microsoft.PowerShell.Utility.psd1')
    $package = Get-MatchingCapture
    if ($null -eq $package) {
        if ($Mode -eq 'Inspect') { exit 10 }
        # Windows 11's test-package installation requires explicit administrator consent.
        # Elevate only the inbox installer command, never Luxy, the capturer, or a local script.
        $path64 = [Convert]::ToBase64String([Text.Encoding]::Unicode.GetBytes($packageFile))
        $digest = (Get-FileHash -LiteralPath $packageFile).Hash
        $command = @'
$ErrorActionPreference = 'Stop'
$p = [Text.Encoding]::Unicode.GetString([Convert]::FromBase64String('__PATH__'))
try {
    $s = [IO.File]::Open($p, 'Open', 'Read', 'Read')
    try {
        $sha = [Security.Cryptography.SHA256]::Create()
        try { $hash = [BitConverter]::ToString($sha.ComputeHash($s)).Replace('-','') } finally { $sha.Dispose() }
        if ($hash -ne '__HASH__') { exit 11 }
        Add-AppxPackage -Path $p -AllowUnsigned -ForceUpdateFromAnyVersion -ErrorAction Stop
    } finally { $s.Dispose() }
} catch { exit 12 }
exit 0
'@
        $command = $command.Replace('__PATH__', $path64).Replace('__HASH__', $digest)
        $encoded = [Convert]::ToBase64String([Text.Encoding]::Unicode.GetBytes($command))
        $ps = Join-Path $PSHOME 'powershell.exe'
        $job = Start-Process -FilePath $ps -Verb RunAs -WindowStyle Hidden -Wait -PassThru -ArgumentList @('-NoProfile','-NonInteractive','-EncodedCommand',$encoded)
        if ($job.ExitCode -ne 0) { exit 12 }
        $package = Get-MatchingCapture
        if ($null -eq $package) { exit 13 }
    }
    [Console]::WriteLine($package.PackageFamilyName)
} catch { exit 12 }
exit 0

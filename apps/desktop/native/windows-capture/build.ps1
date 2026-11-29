[CmdletBinding()]
param(
    [Parameter(Mandatory=$true)][string]$OutputPath,
    [switch]$SelfTest,
    [switch]$WithIdentityPackage
)
$ErrorActionPreference = 'Stop'
if (-not [Environment]::Is64BitOperatingSystem) { throw 'El capturador requiere Windows x64.' }
$fx = Join-Path $env:WINDIR 'Microsoft.NET\Framework64\v4.0.30319'
$meta = Join-Path $env:WINDIR 'System32\WinMetadata'
$csc = Join-Path $fx 'csc.exe'
$destination = [IO.Path]::GetFullPath($OutputPath)
$parent = [IO.Path]::GetDirectoryName($destination)
[void][IO.Directory]::CreateDirectory($parent)
$temp = Join-Path $parent ('windows-capture-' + [Guid]::NewGuid().ToString('N') + '.exe')
try {
    $flags = @('/nologo','/target:exe','/platform:x64','/optimize+','/debug-','/warnaserror+',('/out:' + $temp))
    foreach ($name in @('System.Runtime','System.Runtime.InteropServices.WindowsRuntime','System.Runtime.WindowsRuntime')) {
        $flags += '/reference:' + (Join-Path $fx ($name + '.dll'))
    }
    foreach ($name in @('Foundation','Graphics','Security','Media','Globalization','Storage')) {
        $flags += '/reference:' + (Join-Path $meta ('Windows.' + $name + '.winmd'))
    }
    $flags += @('/reference:System.Windows.Forms.dll','/reference:System.Drawing.dll','/reference:System.Web.Extensions.dll')
    foreach ($name in @('UIAutomationClient','UIAutomationTypes','WindowsBase')) {
        $flags += '/reference:' + (Join-Path $fx ('WPF\' + $name + '.dll'))
    }
    $sources = @('Program.cs','MonitorBinding.cs','DesktopEvents.cs','FrameSource.cs','BorderlessCapture.cs')
    $sources += @('SharedFrames.cs','IslandContext.cs','IslandWindow.cs')
    if ($SelfTest) {
        $flags += '/define:CAPTURE_TEST'
        $sources += 'SyntheticTest.cs'
    }
    foreach ($name in $sources) { $flags += Join-Path $PSScriptRoot $name }
    & $csc @flags
    if ($LASTEXITCODE -ne 0 -or -not [IO.File]::Exists($temp)) { throw 'Fallo la compilacion del capturador Windows.' }
    if ([IO.File]::Exists($destination)) {
        [IO.File]::Replace($temp, $destination, [System.Management.Automation.Language.NullString]::Value)
    } else {
        try { [IO.File]::Move($temp, $destination) }
        catch [IO.IOException] {
            if (-not [IO.File]::Exists($destination)) { throw }
            [IO.File]::Replace($temp, $destination, [System.Management.Automation.Language.NullString]::Value)
        }
    }
    if ($WithIdentityPackage) { & (Join-Path $PSScriptRoot 'build-identity.ps1') -OutputDirectory $parent }
} finally {
    if ([IO.File]::Exists($temp)) { [IO.File]::Delete($temp) }
}

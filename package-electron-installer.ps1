$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName System.IO.Compression.FileSystem
$src = (Resolve-Path 'electron\release\win-unpacked').Path
$zip = Join-Path (Get-Location) 'windows\Moodm-v10.0.0-Electron.zip'
if (Test-Path -LiteralPath $zip) { Remove-Item -LiteralPath $zip -Force }
[IO.Compression.ZipFile]::CreateFromDirectory($src, $zip, [IO.Compression.CompressionLevel]::Optimal, $false)
$hash = (Get-FileHash -LiteralPath $zip -Algorithm SHA256).Hash
$size = (Get-Item -LiteralPath $zip).Length
$dir = (Resolve-Path 'web\public\downloads\pkg').Path
$stream = [IO.File]::OpenRead($zip)
try {
  $buffer = New-Object byte[] (20MB)
  $i = 1
  while (($read = $stream.Read($buffer, 0, $buffer.Length)) -gt 0) {
    $part = Join-Path $dir ('moodm-v10.0.0.part' + $i)
    $output = [IO.File]::Create($part)
    try { $output.Write($buffer, 0, $read) } finally { $output.Dispose() }
    $i++
  }
} finally { $stream.Dispose() }
Write-Output ("Package=$size SHA=$hash Parts=" + ($i - 1))
$source = Join-Path (Get-Location) 'windows\installer\MoodmInstaller.cs'
$visuals = Join-Path (Get-Location) 'windows\installer\CinematicInstallerVisuals.cs'
$installer = Join-Path (Get-Location) 'windows\installer\MoodmInstaller-v10.exe'
$icon = Join-Path (Get-Location) 'windows\Moodm.App\Assets\moodm.ico'
$smoke = Join-Path (Get-Location) 'web\public\images\nights-smoke-hero.jpg'
$artwork = Join-Path (Get-Location) 'web\public\images\frank-ocean-blonde.png'
$compiled = Join-Path $env:TEMP ('MoodmInstaller-v10-' + $PID + '.cs')
$compiledVisuals = Join-Path $env:TEMP ('MoodmInstallerVisuals-v10-' + $PID + '.cs')
$utf8WithBom = New-Object System.Text.UTF8Encoding($true)
$text = [IO.File]::ReadAllText($source, [Text.Encoding]::UTF8)
$text = $text.Replace('ChunkCount = 0; // Filled by package-release.ps1', ('ChunkCount = ' + ($i - 1) + '; // Electron package'))
$text = $text.Replace('PackageBytes = 0; // Filled by package-release.ps1', ('PackageBytes = ' + $size + '; // Electron package'))
$text = $text.Replace('PackageSha256 = "PACKAGE_SHA256"', ('PackageSha256 = "' + $hash + '"'))
[IO.File]::WriteAllText($compiled, $text, $utf8WithBom)
[IO.File]::WriteAllText($compiledVisuals, [IO.File]::ReadAllText($visuals, [Text.Encoding]::UTF8), $utf8WithBom)
& 'C:\Windows\Microsoft.NET\Framework64\v4.0.30319\csc.exe' /nologo /codepage:65001 /platform:x64 /target:winexe "/win32icon:$icon" "/resource:$smoke,Moodm.Installer.Smoke" "/resource:$artwork,Moodm.Installer.Artwork" /reference:System.dll,System.Drawing.dll,System.Windows.Forms.dll,System.IO.Compression.dll,System.IO.Compression.FileSystem.dll,Microsoft.CSharp.dll "/out:$installer" $compiled $compiledVisuals
if ($LASTEXITCODE -ne 0) { throw 'Falló la compilación del instalador visual.' }
Write-Output "Installer=$installer"

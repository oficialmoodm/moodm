$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName System.IO.Compression.FileSystem
$rcPath = Join-Path (Get-Location) 'rc\10.0.1-rc.2'
New-Item -ItemType Directory -Force -Path $rcPath | Out-Null
$sourceDir = (Resolve-Path 'rc\10.0.1-rc.2-final\win-unpacked').Path
$zipPath = Join-Path $rcPath 'Moodm-v10.0.1-rc.2-Electron.zip'
if (Test-Path -LiteralPath $zipPath) { throw 'El paquete RC ya existe; usa una versión única.' }
[IO.Compression.ZipFile]::CreateFromDirectory($sourceDir, $zipPath, [IO.Compression.CompressionLevel]::Optimal, $false)
$hash = (Get-FileHash -LiteralPath $zipPath -Algorithm SHA256).Hash
$size = (Get-Item -LiteralPath $zipPath).Length
$source = [IO.File]::ReadAllText((Resolve-Path 'windows\installer\MoodmInstaller.cs').Path, [Text.Encoding]::UTF8)
$source = $source.Replace('10.0.0', '10.0.1-rc.2')
$source = $source.Replace('PackageBytes = 0; // Filled by package-release.ps1', ('PackageBytes = ' + $size + '; // RC'))
$source = $source.Replace('PackageSha256 = "PACKAGE_SHA256"', ('PackageSha256 = "' + $hash + '"'))
$source = $source.Replace('if (localZip == null) DownloadPackage(zipPath);', 'if (localZip == null) throw new InvalidOperationException("Coloca el paquete ZIP de la candidata junto al instalador.");')
$encoding = New-Object System.Text.UTF8Encoding($true)
$tempSource = Join-Path $env:TEMP ('MoodmRcInstaller-' + $PID + '.cs')
$tempVisuals = Join-Path $env:TEMP ('MoodmRcVisuals-' + $PID + '.cs')
[IO.File]::WriteAllText($tempSource, $source, $encoding)
[IO.File]::WriteAllText($tempVisuals, [IO.File]::ReadAllText((Resolve-Path 'windows\installer\CinematicInstallerVisuals.cs').Path, [Text.Encoding]::UTF8), $encoding)
$icon = (Resolve-Path 'windows\Moodm.App\Assets\moodm.ico').Path
$smoke = (Resolve-Path 'web\public\images\nights-smoke-hero.jpg').Path
$artwork = (Resolve-Path 'web\public\images\frank-ocean-blonde.png').Path
$exePath = Join-Path $rcPath 'MoodmSetup-10.0.1-rc.2.exe'
& 'C:\Windows\Microsoft.NET\Framework64\v4.0.30319\csc.exe' /nologo /codepage:65001 /platform:x64 /target:winexe "/win32icon:$icon" "/resource:$smoke,Moodm.Installer.Smoke" "/resource:$artwork,Moodm.Installer.Artwork" /reference:System.dll,System.Drawing.dll,System.Windows.Forms.dll,System.IO.Compression.dll,System.IO.Compression.FileSystem.dll,Microsoft.CSharp.dll "/out:$exePath" $tempSource $tempVisuals
if ($LASTEXITCODE -ne 0) { throw 'Falló la compilación del instalador RC.' }
[PSCustomObject]@{ Package = $zipPath; PackageBytes = $size; PackageSha256 = $hash; Installer = $exePath; InstallerSha256 = (Get-FileHash -LiteralPath $exePath -Algorithm SHA256).Hash } | ConvertTo-Json | Set-Content -Encoding utf8 (Join-Path $rcPath 'manifest.json')
Write-Output ('RC creada en ' + $rcPath)

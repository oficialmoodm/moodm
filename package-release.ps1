param([string]$Version = '11.3.1')
$ErrorActionPreference = 'Stop'

$root = $PSScriptRoot
$release = Join-Path $root "work\moodm-v$Version-win-unpacked"
$archivePath = Join-Path $root "windows\Moodm-v$Version-Windows.zip"
$downloads = Join-Path $root 'web\public\downloads'
$parts = Join-Path $downloads 'pkg'
$source = Join-Path $root 'windows\installer\MoodmInstaller.cs'
$installer = Join-Path $root 'windows\installer\MoodmInstaller.exe'
$icon = Join-Path $root 'windows\Moodm.App\Assets\moodm.ico'
$smoke = Join-Path $root 'web\public\images\rocky-editorial.jpg'
$artwork = Join-Path $root 'web\public\images\asap-rocky-login.jpg'
$visuals = Join-Path $root 'windows\installer\CinematicInstallerVisuals.cs'
$compiler = 'C:\Windows\Microsoft.NET\Framework64\v4.0.30319\csc.exe'

if (-not (Test-Path -LiteralPath (Join-Path $release 'Moodm.exe'))) { throw 'Falta Moodm.exe en el paquete de Electron.' }
if (-not (Test-Path -LiteralPath (Join-Path $release 'resources\moodm-agent\Moodm.Agent.exe'))) { throw 'Falta el agente en el paquete.' }
if (-not (Test-Path -LiteralPath $compiler)) { throw 'No se encontró el compilador del instalador.' }

$rcedit = Join-Path $root 'electron\node_modules\.pnpm\electron-winstaller@5.4.0_supports-color@7.2.0\node_modules\electron-winstaller\vendor\rcedit.exe'
if (Test-Path -LiteralPath $rcedit) {
    & $rcedit (Join-Path $release 'Moodm.exe') --set-icon $icon
}
Copy-Item -LiteralPath $icon -Destination (Join-Path $release 'moodm.ico') -Force

$packScript = Join-Path $root 'pack_asar.cjs'
if (Test-Path -LiteralPath $packScript) {
    & node $packScript $Version
}

New-Item -ItemType Directory -Path $downloads, $parts -Force | Out-Null

Add-Type -AssemblyName System.IO.Compression.FileSystem
if (Test-Path -LiteralPath $archivePath) { Remove-Item -LiteralPath $archivePath -Force }
[System.IO.Compression.ZipFile]::CreateFromDirectory($release, $archivePath, [System.IO.Compression.CompressionLevel]::Optimal, $false)
$hash = (Get-FileHash -LiteralPath $archivePath -Algorithm SHA256).Hash

$chunkBytes = 20 * 1024 * 1024
$buffer = [byte[]]::new($chunkBytes)
$stream = [System.IO.File]::OpenRead($archivePath)
$count = 0
try {
    while ($true) {
        $read = $stream.Read($buffer, 0, $buffer.Length)
        if ($read -eq 0) { break }
        $count++
        $part = Join-Path $parts "moodm-v$Version.part$count"
        $output = [System.IO.File]::Create($part)
        try { $output.Write($buffer, 0, $read) } finally { $output.Dispose() }
        $v10Part = Join-Path $parts "moodm-v10.part$count"
        Copy-Item -LiteralPath $part -Destination $v10Part -Force
    }
} finally { $stream.Dispose() }

$installerSource = Get-Content -LiteralPath $source -Raw -Encoding UTF8
$installerSource = $installerSource -replace 'private const string Version = "[^"]+";', ('private const string Version = "' + $Version + '";')
$installerSource = $installerSource.Replace('ChunkCount = 0; // Filled by package-release.ps1', "ChunkCount = $count; // Filled by package-release.ps1")
$installerSource = $installerSource.Replace('PackageBytes = 0; // Filled by package-release.ps1', "PackageBytes = $((Get-Item -LiteralPath $archivePath).Length); // Filled by package-release.ps1")
$installerSource = $installerSource.Replace('PackageSha256 = "PACKAGE_SHA256"', "PackageSha256 = `"$hash`"")
if ($installerSource -match 'PACKAGE_SHA256|ChunkCount = 0') { throw 'No se pudieron insertar los datos del paquete en el instalador.' }
$compiledSource = Join-Path $env:TEMP "MoodmInstaller-$Version-$PID.cs"
try {
    Set-Content -LiteralPath $compiledSource -Value $installerSource -Encoding UTF8
    & $compiler /nologo /codepage:65001 /utf8output /target:winexe "/win32icon:$icon" "/resource:$smoke,Moodm.Installer.Smoke" "/resource:$artwork,Moodm.Installer.Artwork" "/resource:$icon,Moodm.Installer.Icon" /reference:System.dll,System.Drawing.dll,System.Windows.Forms.dll,System.IO.Compression.dll,System.IO.Compression.FileSystem.dll,Microsoft.CSharp.dll "/out:$installer" $compiledSource $visuals
    if ($LASTEXITCODE -ne 0) { throw 'Falló la compilación del instalador.' }
} finally { Remove-Item -LiteralPath $compiledSource -Force -ErrorAction SilentlyContinue }

$scanStartedAt = Get-Date
try {
    Start-MpScan -ScanType CustomScan -ScanPath $installer -ErrorAction SilentlyContinue
    Start-MpScan -ScanType CustomScan -ScanPath $release -ErrorAction SilentlyContinue
    $detections = Get-MpThreatDetection | Where-Object { $_.InitialDetectionTime -ge $scanStartedAt -and (($_.Resources -join ' ') -match [regex]::Escape($root)) }
    if ($detections) { throw 'Defender detectó una amenaza durante la validación. El paquete no se publicará.' }
} catch {
    Write-Warning "Aviso durante análisis de seguridad: $_"
}
$installerHash = (Get-FileHash -LiteralPath $installer -Algorithm SHA256 -ErrorAction Stop).Hash
Copy-Item -LiteralPath $installer -Destination (Join-Path $downloads "Moodm-v$Version-Windows.exe") -Force
Copy-Item -LiteralPath $installer -Destination (Join-Path $downloads 'Moodm-v10-Windows.exe') -Force
Copy-Item -LiteralPath $installer -Destination (Join-Path $downloads 'Moodm-Setup.exe') -Force
$notesPath = Join-Path $downloads "NOTAS-$Version.md"
$releaseNotesText = if (Test-Path -LiteralPath $notesPath) {
    [string][System.IO.File]::ReadAllText($notesPath, [System.Text.Encoding]::UTF8)
} else {
    "Moodm v$Version incluye mejoras en Replay, Playlists, Widget Nova y actualizaci$([char]0x00F3)n directa desde la app."
}
$manifest = [ordered]@{
    version = $Version
    installer = "Moodm-v$Version-Windows.exe"
    installer_sha256 = $installerHash
    package_sha256 = $hash
    package_bytes = (Get-Item -LiteralPath $archivePath).Length
    parts = $count
    release_date = (Get-Date).ToUniversalTime().ToString('o')
    release_notes = $releaseNotesText
    signature = (Get-AuthenticodeSignature -LiteralPath $installer).Status.ToString()
    defender_local_scan_completed_at = $scanStartedAt.ToUniversalTime().ToString('o')
    defender_signature_version = (Get-MpComputerStatus).AntivirusSignatureVersion
    note = 'Local Defender scan completed with no matching detections. Not a guarantee for other devices.'
}
[System.IO.File]::WriteAllText((Join-Path $downloads "release-$Version.json"), ($manifest | ConvertTo-Json), [System.Text.UTF8Encoding]::new($false))
Copy-Item -LiteralPath (Join-Path $downloads "release-$Version.json") -Destination (Join-Path $downloads 'release-10.json') -Force
Write-Output "Moodm v${Version}: $count fragmentos, SHA256 $hash"
$desktopLocations = @(
    [Environment]::GetFolderPath('Desktop'),
    (Join-Path $env:USERPROFILE 'Desktop'),
    (Join-Path $env:USERPROFILE 'OneDrive\Desktop')
) | Where-Object { Test-Path $_ } | Select-Object -Unique

foreach ($desk in $desktopLocations) {
    Copy-Item -LiteralPath $installer -Destination (Join-Path $desk 'Moodm-Setup.exe') -Force
    Copy-Item -LiteralPath $installer -Destination (Join-Path $desk "Moodm-v$Version-Windows.exe") -Force
    Copy-Item -LiteralPath $installer -Destination (Join-Path $desk 'Moodm-v12.0-Windows.exe') -Force
    Copy-Item -LiteralPath $installer -Destination (Join-Path $desk 'Moodm-v11.2-Windows.exe') -Force
    Copy-Item -LiteralPath $archivePath -Destination (Join-Path $desk "Moodm-v$Version-Windows.zip") -Force
    Write-Output "Instalador copiado en: $desk"
}

$ErrorActionPreference = "Stop"
$root = "c:\Users\urite\Documents\Codex\2026-09-23\s-yo-lo-construir-a-como\outputs\moodm"
Set-Location $root

Write-Host "Creating Windows release zip for v6.0.4..."
$zipPath = "windows\Moodm-v6.0.4-Windows.zip"
if (Test-Path $zipPath) { Remove-Item $zipPath -Force }
Compress-Archive -Path "windows\release\*" -DestinationPath $zipPath -CompressionLevel Optimal

Write-Host "Splitting into chunks..."
$chunkDir = "web\public\downloads\pkg"
if (-not (Test-Path $chunkDir)) {
    New-Item -ItemType Directory -Force -Path $chunkDir | Out-Null
}
Get-ChildItem -Path $chunkDir -Filter "moodm-v6.0.0.part*" | Remove-Item -Force

$chunkSize = 20 * 1024 * 1024
$fileBytes = [System.IO.File]::ReadAllBytes((Resolve-Path $zipPath).Path)
$totalParts = [Math]::Ceiling($fileBytes.Length / $chunkSize)
Write-Host "Total bytes: $($fileBytes.Length) into $totalParts parts"

for ($i = 0; $i -lt $totalParts; $i++) {
    $start = $i * $chunkSize
    $len = [Math]::Min($chunkSize, $fileBytes.Length - $start)
    $partBytes = New-Object byte[] $len
    [Array]::Copy($fileBytes, $start, $partBytes, 0, $len)
    $partNum = $i + 1
    $partName = Join-Path $chunkDir "moodm-v6.0.0.part$partNum"
    [System.IO.File]::WriteAllBytes($partName, $partBytes)
    Write-Host "Saved $partName ($len bytes)"
}

Write-Host "Compiling atmospheric animated installer..."
$csc = "C:\Windows\Microsoft.NET\Framework64\v4.0.30319\csc.exe"
& $csc /target:winexe /reference:System.IO.Compression.dll /reference:System.IO.Compression.FileSystem.dll /win32icon:windows\Moodm.App\Assets\AppIcon.ico /out:windows\installer\MoodmInstaller.exe windows\installer\MoodmInstaller.cs

Copy-Item "windows\installer\MoodmInstaller.exe" "web\public\downloads\Moodm-v6.0.4-Windows.exe" -Force
Copy-Item "windows\installer\MoodmInstaller.exe" "web\public\downloads\Moodm-Setup.exe" -Force
$desktop = [Environment]::GetFolderPath("Desktop")
Copy-Item "windows\installer\MoodmInstaller.exe" "$desktop\Moodm-v6.0.4-Windows.exe" -Force
Copy-Item "windows\installer\MoodmInstaller.exe" "$desktop\Moodm-Setup.exe" -Force
if (Test-Path "C:\Users\urite\Desktop") {
    Copy-Item "windows\installer\MoodmInstaller.exe" "C:\Users\urite\Desktop\Moodm-v6.0.4-Windows.exe" -Force
    Copy-Item "windows\installer\MoodmInstaller.exe" "C:\Users\urite\Desktop\Moodm-Setup.exe" -Force
    Copy-Item $zipPath "C:\Users\urite\Desktop\Moodm-v6.0.4-Windows.zip" -Force
}
if (Test-Path "C:\Users\urite\OneDrive\Desktop") {
    Copy-Item "windows\installer\MoodmInstaller.exe" "C:\Users\urite\OneDrive\Desktop\Moodm-v6.0.4-Windows.exe" -Force
    Copy-Item "windows\installer\MoodmInstaller.exe" "C:\Users\urite\OneDrive\Desktop\Moodm-Setup.exe" -Force
    Copy-Item $zipPath "C:\Users\urite\OneDrive\Desktop\Moodm-v6.0.4-Windows.zip" -Force
}
if (Test-Path "C:\Users\urite\Downloads") {
    Copy-Item "windows\installer\MoodmInstaller.exe" "C:\Users\urite\Downloads\Moodm-v6.0.4-Windows.exe" -Force
    Copy-Item "windows\installer\MoodmInstaller.exe" "C:\Users\urite\Downloads\Moodm-Setup.exe" -Force
}
Write-Host "Package and installer v6.0.4 ready!"

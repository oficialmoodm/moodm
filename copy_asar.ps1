$packedAsar = "work\moodm-v11.3.2-win-unpacked\resources\app.asar"
if (Test-Path $packedAsar) {
    $dest1 = "C:\Users\urite\AppData\Local\Moodm\App\resources\app.asar"
    if (Test-Path (Split-Path $dest1)) {
        Copy-Item -LiteralPath $packedAsar -Destination $dest1 -Force
        Write-Output "Updated AppData\Local\Moodm\App\resources\app.asar"
    }
    $dest2 = "C:\Users\urite\AppData\Local\Programs\Moodm\resources\app.asar"
    if (Test-Path (Split-Path $dest2)) {
        Copy-Item -LiteralPath $packedAsar -Destination $dest2 -Force
        Write-Output "Updated Programs\Moodm\resources\app.asar"
    }
}

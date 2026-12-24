$ErrorActionPreference = 'SilentlyContinue'
Get-Process -Name "Moodm","Moodm.SystemBridge","Moodm.Agent","electron" -ErrorAction SilentlyContinue | Stop-Process -Force
Start-Sleep -Milliseconds 800

$unpackedDir = "work\moodm-v15.0.0-win-unpacked"
$destApp = "C:\Users\urite\AppData\Local\Moodm\App"
$destProg = "C:\Users\urite\AppData\Local\Programs\Moodm"

$packedAsar = "$unpackedDir\resources\app.asar"
$dest1 = "$destApp\resources\app.asar"
$dest2 = "$destProg\resources\app.asar"

$bridgeSrc = "windows\release\agent\Moodm.SystemBridge.exe"
$bridgeUnpacked = "$unpackedDir\resources\moodm-agent\Moodm.SystemBridge.exe"
$bridgeDest1 = "$destApp\resources\moodm-agent\Moodm.SystemBridge.exe"

if (Test-Path $bridgeSrc) {
    foreach ($target in @($bridgeUnpacked, $bridgeDest1)) {
        $parent = Split-Path $target
        if (Test-Path (Split-Path $parent)) {
            if (-not (Test-Path $parent)) { New-Item -ItemType Directory -Path $parent -Force | Out-Null }
            Copy-Item -LiteralPath $bridgeSrc -Destination $target -Force
            Write-Output "Updated $target"
        }
    }
}

if (Test-Path $packedAsar) {
    if (Test-Path (Split-Path $dest1)) {
        Copy-Item -LiteralPath $packedAsar -Destination $dest1 -Force
        Write-Output "Updated $dest1"
    }
    if (Test-Path (Split-Path $dest2)) {
        Copy-Item -LiteralPath $packedAsar -Destination $dest2 -Force
        Write-Output "Updated $dest2"
    }
}

# Sync exe if updated
$unpackedExe = "$unpackedDir\Moodm.exe"
$destExe = "$destApp\Moodm.exe"
if ((Test-Path $unpackedExe) -and (Test-Path $destApp)) {
    Copy-Item -LiteralPath $unpackedExe -Destination $destExe -Force
    Write-Output "Updated $destExe"
}

$appExe = "$destApp\Moodm.exe"
if (Test-Path $appExe) {
    $dir = Split-Path $appExe
    $result = Invoke-CimMethod -ClassName Win32_Process -MethodName Create -Arguments @{
        CommandLine = "`"$appExe`""
        CurrentDirectory = $dir
    }
    if ($result.ReturnValue -eq 0) {
        Write-Output "Launched on interactive desktop (PID: $($result.ProcessId)): $appExe"
    } else {
        Start-Process -FilePath $appExe -WorkingDirectory $dir
        Write-Output "Launched via Start-Process: $appExe"
    }
}

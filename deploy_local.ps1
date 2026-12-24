$ErrorActionPreference = "Stop"
Get-Process -Name "Moodm*", "Moodm.App*", "Moodm.Agent*" -ErrorAction SilentlyContinue | Stop-Process -Force -ErrorAction SilentlyContinue
Start-Sleep -Milliseconds 800

$appDir = Join-Path $env:LOCALAPPDATA "Moodm\App"
if (Test-Path $appDir) {
    try {
        Remove-Item $appDir -Recurse -Force -ErrorAction Stop
    } catch {
        $backupName = "App_old_" + [DateTime]::UtcNow.Ticks
        try {
            Rename-Item -Path $appDir -NewName $backupName -ErrorAction SilentlyContinue
        } catch { }
    }
}
if (-not (Test-Path $appDir)) {
    New-Item -ItemType Directory -Force -Path $appDir | Out-Null
}

Write-Host "Copying release files to $appDir..."
Copy-Item -Path "windows\release\*" -Destination $appDir -Recurse -Force

$desktopList = @(
    [Environment]::GetFolderPath("Desktop"),
    "C:\Users\urite\Desktop",
    "C:\Users\urite\OneDrive\Desktop"
) | Select-Object -Unique | Where-Object { Test-Path $_ }

$wshell = New-Object -ComObject WScript.Shell
foreach ($d in $desktopList) {
    $shortcut = $wshell.CreateShortcut((Join-Path $d "Moodm.lnk"))
    $shortcut.TargetPath = Join-Path $appDir "Moodm.App.exe"
    $shortcut.WorkingDirectory = $appDir
    $shortcut.Description = "Moodm 5.0 Desktop App"
    $shortcut.Save()
    Write-Host "Updated desktop shortcut: $(Join-Path $d 'Moodm.lnk')"
}

# Also verify Moodm-v5.0-Windows.exe is on Desktops
$installerSrc = "windows\installer\MoodmInstaller.exe"
$zipSrc = "windows\Moodm-v5.0-Windows.zip"
if (Test-Path $installerSrc) {
    foreach ($d in $desktopList) {
        Copy-Item $installerSrc (Join-Path $d "Moodm-v5.0-Windows.exe") -Force
        if (Test-Path $zipSrc) {
            Copy-Item $zipSrc (Join-Path $d "Moodm-v5.0-Windows.zip") -Force
        }
    }
    Write-Host "Copied installer executable to Desktops: Moodm-v5.0-Windows.exe"
}

$targetExe = Join-Path $appDir "Moodm.App.exe"
Start-Process -FilePath $targetExe -WorkingDirectory $appDir
Write-Host "Started Moodm 5.0 successfully!"

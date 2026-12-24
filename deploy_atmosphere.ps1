$d = "$env:LOCALAPPDATA\Moodm\App"
if (!(Test-Path $d)) {
    New-Item -ItemType Directory -Path $d -Force | Out-Null
}

Stop-Process -Name "Moodm.App","Moodm.Agent" -Force -ErrorAction SilentlyContinue
Start-Sleep -Milliseconds 500

Copy-Item "windows\release\*" $d -Recurse -Force
Write-Host "Updated full release package in $d"

$desk = [Environment]::GetFolderPath('Desktop')
Copy-Item "windows\installer\MoodmInstaller.exe" "$desk\Moodm-v6.0.4-Windows.exe" -Force -ErrorAction SilentlyContinue
Copy-Item "windows\installer\MoodmInstaller.exe" "web\public\downloads\Moodm-v6.0.4-Windows.exe" -Force -ErrorAction SilentlyContinue

Start-Process "$d\Moodm.App.exe"
Write-Host "Moodm.App v6.0.4 launched successfully with 3D Medals, Letter-by-Letter tracking, and Atmosphere!"

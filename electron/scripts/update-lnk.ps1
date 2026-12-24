$WshShell = New-Object -ComObject WScript.Shell
$DesktopPath = [System.Environment]::GetFolderPath('Desktop')
$ShortcutPath = Join-Path $DesktopPath "Moodm.lnk"
$TargetPath = "C:\Users\urite\AppData\Local\Moodm\App\Moodm.exe"
$IconPath = "C:\Users\urite\AppData\Local\Moodm\App\moodm.ico"

$Shortcut = $WshShell.CreateShortcut($ShortcutPath)
$Shortcut.TargetPath = $TargetPath
$Shortcut.WorkingDirectory = "C:\Users\urite\AppData\Local\Moodm\App"
$Shortcut.Description = "Moodm"
if (Test-Path $IconPath) {
    $Shortcut.IconLocation = "$IconPath, 0"
}
$Shortcut.Save()
Write-Host "Shortcut updated: $ShortcutPath -> $TargetPath"

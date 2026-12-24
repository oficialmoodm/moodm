$p = Start-Process "windows\release\Moodm.App.exe" -PassThru
Start-Sleep -Seconds 3
if ($p -and -not $p.HasExited) {
    Write-Host "Moodm 5.0 is RUNNING! PID: $($p.Id)"
} else {
    Write-Host "Moodm 5.0 exited"
}

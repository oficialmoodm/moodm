<#
.SYNOPSIS
    Ajustes de sistema y privacidad enfocados en un laboratorio de auditorías en hardware físico.
#>

[CmdletBinding()]
param(
    [switch]$AddToolsDefenderExclusion
)

Write-Host "[*] Configurando Explorador de Windows (extensiones y archivos ocultos visibles)..." -ForegroundColor Cyan
$explorerAdv = "HKCU:\Software\Microsoft\Windows\CurrentVersion\Explorer\Advanced"
Set-ItemProperty -Path $explorerAdv -Name "HideFileExt" -Value 0 -Force
Set-ItemProperty -Path $explorerAdv -Name "Hidden" -Value 1 -Force

Write-Host "[*] Habilitando Modo Desarrollador (symlinks y herramientas de dev/auditoría)..." -ForegroundColor Cyan
$devModeKey = "HKLM:\SOFTWARE\Microsoft\Windows\CurrentVersion\AppModelUnlock"
if (-not (Test-Path $devModeKey)) { New-Item -Path $devModeKey -Force | Out-Null }
Set-ItemProperty -Path $devModeKey -Name "AllowDevelopmentWithoutDevLicense" -Value 1 -Force

Write-Host "[*] Reduciendo sugerencias y contenido promocional de Windows..." -ForegroundColor Cyan
$cdmKey = "HKCU:\Software\Microsoft\Windows\CurrentVersion\ContentDeliveryManager"
if (Test-Path $cdmKey) {
    Set-ItemProperty -Path $cdmKey -Name "SubscribedContent-338388Enabled" -Value 0 -Force
    Set-ItemProperty -Path $cdmKey -Name "SubscribedContent-338389Enabled" -Value 0 -Force
    Set-ItemProperty -Path $cdmKey -Name "SystemPaneSuggestionsEnabled" -Value 0 -Force
    Set-ItemProperty -Path $cdmKey -Name "SilentInstalledAppsEnabled" -Value 0 -Force
}

Write-Host "[*] Configurando política de ejecución de PowerShell (RemoteSigned)..." -ForegroundColor Cyan
Set-ExecutionPolicy -ExecutionPolicy RemoteSigned -Scope LocalMachine -Force

# En hardware físico NO desactivamos Windows Defender por seguridad;
# solo añadimos exclusión a C:\Lab\Tools si el usuario lo solicita explícitamente.
if ($AddToolsDefenderExclusion) {
    Write-Host "[*] Añadiendo exclusión de Defender únicamente para C:\Lab\Tools..." -ForegroundColor Yellow
    if (Test-Path "C:\Lab\Tools") {
        Add-MpPreference -ExclusionPath "C:\Lab\Tools"
    }
}

Write-Host "[*] Deshabilitando hibernación opcionalmente para ahorrar espacio en SSD si se desea (no aplicado por defecto)." -ForegroundColor DarkGray
Write-Host "[OK] Ajustes base aplicados." -ForegroundColor Green

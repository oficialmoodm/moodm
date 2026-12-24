<#
.SYNOPSIS
    Script de aprovisionamiento inicial de WinLabOS (ejecutado al primer inicio).
.DESCRIPTION
    Crea la estructura de carpetas C:\Lab, aplica ajustes base del laboratorio,
    instala herramientas de pentesting/red/web mediante winget y prepara WSL2.
#>

[CmdletBinding()]
param(
    [string]$ConfigPath = "C:\WinLabOS\config\tools.json",
    [switch]$SkipWsl,
    [switch]$AddToolsDefenderExclusion
)

$ErrorActionPreference = "Continue"
$LogFile = "C:\WinLabOS\provision.log"
Start-Transcript -Path $LogFile -Append

Write-Host "=========================================" -ForegroundColor Cyan
Write-Host "  WinLabOS - Aprovisionamiento Inicial   " -ForegroundColor Cyan
Write-Host "=========================================" -ForegroundColor Cyan

if (-not (Test-Path $ConfigPath)) {
    Write-Error "No se encontró el archivo de configuración en $ConfigPath"
    Stop-Transcript
    exit 1
}

$config = Get-Content -Path $ConfigPath -Raw | ConvertFrom-Json

# 1. Crear estructura de trabajo del laboratorio
Write-Host "`n[1/4] Creando estructura de carpetas de laboratorio..." -ForegroundColor Cyan
foreach ($folder in $config.labFolders) {
    if (-not (Test-Path $folder)) {
        New-Item -ItemType Directory -Path $folder -Force | Out-Null
        Write-Host "      + $folder" -ForegroundColor DarkGray
    }
}

# 2. Aplicar ajustes de sistema y laboratorio
$hardeningScript = Join-Path $PSScriptRoot "hardening-lab.ps1"
if (Test-Path $hardeningScript) {
    Write-Host "`n[2/4] Aplicando configuración base del sistema..." -ForegroundColor Cyan
    & $hardeningScript -AddToolsDefenderExclusion:$AddToolsDefenderExclusion
}

# 3. Instalar herramientas declaradas en tools.json vía Winget
Write-Host "`n[3/4] Instalando herramientas mediante Winget..." -ForegroundColor Cyan
$wingetCmd = Get-Command winget -ErrorAction SilentlyContinue
if (-not $wingetCmd) {
    Write-Warning "Winget no está disponible todavía. Actualiza 'App Installer' desde Microsoft Store o ejecuta este script más tarde."
}
else {
    $categories = $config.winget.PSObject.Properties
    foreach ($cat in $categories) {
        Write-Host "   -> Categoría: $($cat.Name)" -ForegroundColor Yellow
        foreach ($pkgId in $cat.Value) {
            Write-Host "      Instalando $pkgId..."
            winget install --id $pkgId --exact --silent --accept-package-agreements --accept-source-agreements
        }
    }
}

# 4. Habilitar WSL2 y distro de auditoría (Kali Linux por defecto)
if (-not $SkipWsl -and $config.wsl.enabled) {
    Write-Host "`n[4/4] Habilitando WSL2 y plataforma de virtualización..." -ForegroundColor Cyan
    dism.exe /online /enable-feature /featurename:Microsoft-Windows-Subsystem-Linux /all /norestart | Out-Null
    dism.exe /online /enable-feature /featurename:VirtualMachinePlatform /all /norestart | Out-Null
    Write-Host "      WSL2 habilitado. Tras reiniciar el equipo, instala tu distro ejecutando:" -ForegroundColor Yellow
    Write-Host "      wsl --install -d $($config.wsl.defaultDistro)" -ForegroundColor White
}

Write-Host "`n[OK] Aprovisionamiento de WinLabOS completado. Log guardado en $LogFile" -ForegroundColor Green
Write-Host "Recomendación: reinicia el equipo para finalizar la activación de WSL2 y cambios del sistema." -ForegroundColor Yellow
Stop-Transcript

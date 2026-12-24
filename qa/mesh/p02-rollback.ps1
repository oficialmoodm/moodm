<#
.SYNOPSIS
  Script de restauración (Rollback) para MOODM MESH 0.7.1 - Fase P0.2
.DESCRIPTION
  Detiene Moodm.exe y restaura la instalación previa respaldada en Backups\pre-p02-20261124-225212
#>

$ErrorActionPreference = 'Stop'

Write-Host "==========================================" -ForegroundColor Cyan
Write-Host "MOODM MESH 0.7.1 - Rollback a estado P0.1" -ForegroundColor Cyan
Write-Host "==========================================" -ForegroundColor Cyan

$localAppData = $env:LOCALAPPDATA
$appDir = Join-Path $localAppData "Moodm\App"
$backupDir = Join-Path $localAppData "Moodm\Backups\pre-p02-20261124-225212"

if (!(Test-Path $backupDir)) {
  Write-Error "No se encontro el directorio de respaldo: $backupDir"
}

Write-Host "[1/3] Deteniendo procesos de Moodm.exe..." -ForegroundColor Yellow
Stop-Process -Name Moodm -Force -ErrorAction SilentlyContinue
Start-Sleep -Seconds 2

Write-Host "[2/3] Restaurando app.asar..." -ForegroundColor Yellow
$backupAsar = Join-Path $backupDir "app.asar"
$targetAsar = Join-Path $appDir "resources\app.asar"
if (Test-Path $backupAsar) {
  Copy-Item $backupAsar $targetAsar -Force
  Write-Host "✓ app.asar restaurado con exito." -ForegroundColor Green
}

Write-Host "[3/3] Restaurando recursos de mesh..." -ForegroundColor Yellow
$backupMesh = Join-Path $backupDir "mesh"
$targetMesh = Join-Path $appDir "resources\mesh"
if (Test-Path $backupMesh) {
  Copy-Item $backupMesh $targetMesh -Recurse -Force
  Write-Host "✓ resources/mesh restaurado con exito." -ForegroundColor Green
}

Write-Host "==========================================" -ForegroundColor Cyan
Write-Host "Rollback finalizado con exito." -ForegroundColor Green
Write-Host "Puedes iniciar Moodm nuevamente ejecutando Moodm.exe." -ForegroundColor Cyan
Write-Host "==========================================" -ForegroundColor Cyan

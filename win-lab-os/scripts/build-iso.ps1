<#
.SYNOPSIS
    Construye una ISO personalizada de WinLabOS a partir de una ISO oficial de Windows 10/11.
.DESCRIPTION
    1. Extrae la ISO oficial de Windows.
    2. Convierte install.esd a install.wim si es necesario.
    3. Monta el índice de edición elegido con DISM.
    4. Elimina bloatware AppX común.
    5. Inyecta drivers colocados en ..\drivers\ (útil para hardware físico: Wi-Fi, NVMe, chipset).
    6. Copia los scripts y configuraciones de WinLabOS a C:\WinLabOS dentro de la imagen.
    7. Añade autounattend.xml a la raíz de la ISO y compila una ISO booteable UEFI/BIOS con oscdimg.exe.
.EXAMPLE
    .\build-iso.ps1 -SourceIso "..\iso\Win11_24H2_Spanish_x64.iso" -ImageIndex 6 -OutputIso "..\iso\WinLabOS.iso"
#>

[CmdletBinding()]
param(
    [Parameter(Mandatory = $true)]
    [string]$SourceIso,

    [Parameter(Mandatory = $false)]
    [int]$ImageIndex = 1,

    [Parameter(Mandatory = $false)]
    [string]$OutputIso = (Join-Path $PSScriptRoot "..\iso\WinLabOS.iso"),

    [Parameter(Mandatory = $false)]
    [string]$WorkDir = "C:\WinLabOS_Build",

    [Parameter(Mandatory = $false)]
    [switch]$ListEditionsOnly
)

$ErrorActionPreference = "Stop"

# Verificar privilegios de administrador
$isAdmin = ([Security.Principal.WindowsPrincipal][Security.Principal.WindowsIdentity]::GetCurrent()).IsInRole([Security.Principal.WindowsBuiltInRole]::Administrator)
if (-not $isAdmin) {
    Write-Error "Este script requiere ejecutarse como Administrador (DISM necesita elevación)."
    exit 1
}

$SourceIso = (Resolve-Path $SourceIso).Path
$ProjectRoot = (Resolve-Path (Join-Path $PSScriptRoot "..")).Path
$DriversDir = Join-Path $ProjectRoot "drivers"
$ConfigDir = Join-Path $ProjectRoot "config"
$ScriptsDir = Join-Path $ProjectRoot "scripts"

# Buscar oscdimg.exe del Windows ADK
function Find-Oscdimg {
    $candidates = @(
        "${env:ProgramFiles(x86)}\Windows Kits\10\Assessment and Deployment Kit\Deployment Tools\amd64\Oscdimg\oscdimg.exe",
        "${env:ProgramFiles}\Windows Kits\10\Assessment and Deployment Kit\Deployment Tools\amd64\Oscdimg\oscdimg.exe"
    )
    foreach ($path in $candidates) {
        if (Test-Path $path) { return $path }
    }
    $cmd = Get-Command oscdimg.exe -ErrorAction SilentlyContinue
    if ($cmd) { return $cmd.Source }
    return $null
}

$oscdimg = Find-Oscdimg
if (-not $ListEditionsOnly -and -not $oscdimg) {
    Write-Error @"
No se encontró oscdimg.exe (Windows ADK - Deployment Tools).
Instálalo primero con:
    winget install Microsoft.WindowsADK
(Asegúrate de incluir 'Deployment Tools' en la instalación).
"@
    exit 1
}

$IsoExtractDir = Join-Path $WorkDir "iso_root"
$MountDir = Join-Path $WorkDir "mount"

if (Test-Path $WorkDir) {
    Write-Host "[*] Limpiando directorio de trabajo previo: $WorkDir" -ForegroundColor Yellow
    Remove-Item -Path $WorkDir -Recurse -Force
}
New-Item -ItemType Directory -Path $IsoExtractDir, $MountDir -Force | Out-Null

Write-Host "[1/7] Montando ISO oficial: $SourceIso" -ForegroundColor Cyan
$mountResult = Mount-DiskImage -ImagePath $SourceIso -PassThru
try {
    $driveLetter = ($mountResult | Get-Volume).DriveLetter
    $isoDrive = "${driveLetter}:\"
    Write-Host "      Copiando archivos desde $isoDrive hacia $IsoExtractDir..."
    robocopy $isoDrive $IsoExtractDir /E /NFL /NDL /NJH /NJS | Out-Null
    if ($LASTEXITCODE -ge 8) { throw "Error copiando archivos de la ISO (robocopy exit $LASTEXITCODE)." }
}
finally {
    Dismount-DiskImage -ImagePath $SourceIso | Out-Null
}

$wimPath = Join-Path $IsoExtractDir "sources\install.wim"
$esdPath = Join-Path $IsoExtractDir "sources\install.esd"
$imageFile = if (Test-Path $wimPath) { $wimPath } elseif (Test-Path $esdPath) { $esdPath } else { throw "No se encontró install.wim ni install.esd en la ISO." }

if ($ListEditionsOnly) {
    Write-Host "`nEdiciones disponibles en ${imageFile}:" -ForegroundColor Green
    dism /Get-WimInfo /WimFile:"$imageFile"
    exit 0
}

# Convertir ESD a WIM si la ISO oficial viene comprimida como install.esd
if (-not (Test-Path $wimPath) -and (Test-Path $esdPath)) {
    Write-Host "[2/7] Convirtiendo install.esd (índice $ImageIndex) a install.wim..." -ForegroundColor Cyan
    dism /Export-Image /SourceImageFile:"$esdPath" /SourceIndex:$ImageIndex /DestinationImageFile:"$wimPath" /Compress:max /CheckIntegrity
    if ($LASTEXITCODE -ne 0) { throw "Falló la exportación de install.esd a install.wim." }
    Remove-Item -Path $esdPath -Force
    $ImageIndex = 1
}
else {
    Write-Host "[2/7] Usando install.wim existente (índice $ImageIndex)." -ForegroundColor Cyan
    Set-ItemProperty -Path $wimPath -Name IsReadOnly -Value $false
}

Write-Host "[3/7] Montando imagen Windows con DISM..." -ForegroundColor Cyan
Mount-WindowsImage -ImagePath $wimPath -Index $ImageIndex -Path $MountDir | Out-Null

try {
    Write-Host "[4/7] Eliminando paquetes AppX innecesarios (bloatware)..." -ForegroundColor Cyan
    $bloatPatterns = @(
        "Clipchamp.Clipchamp",
        "Microsoft.BingNews",
        "Microsoft.BingWeather",
        "Microsoft.GamingApp",
        "Microsoft.GetHelp",
        "Microsoft.Getstarted",
        "Microsoft.MicrosoftOfficeHub",
        "Microsoft.MicrosoftSolitaireCollection",
        "Microsoft.People",
        "Microsoft.PowerAutomateDesktop",
        "Microsoft.Todos",
        "Microsoft.WindowsFeedbackHub",
        "Microsoft.Xbox.TCUI",
        "Microsoft.XboxGameOverlay",
        "Microsoft.XboxGamingOverlay",
        "Microsoft.XboxIdentityProvider",
        "Microsoft.XboxSpeechToTextOverlay",
        "Microsoft.YourPhone",
        "Microsoft.ZuneMusic",
        "Microsoft.ZuneVideo",
        "MicrosoftCorporationII.QuickAssist"
    )

    $installedApps = Get-AppxProvisionedPackage -Path $MountDir
    foreach ($app in $installedApps) {
        foreach ($pattern in $bloatPatterns) {
            if ($app.DisplayName -like "*$pattern*") {
                Write-Host "      - Removiendo $($app.DisplayName)" -ForegroundColor DarkGray
                Remove-AppxProvisionedPackage -Path $MountDir -PackageName $app.PackageName | Out-Null
            }
        }
    }

    # Inyectar drivers para hardware físico si existen en ..\drivers\
    if ((Test-Path $DriversDir) -and (Get-ChildItem -Path $DriversDir -Filter "*.inf" -Recurse -ErrorAction SilentlyContinue)) {
        Write-Host "[5/7] Inyectando drivers de hardware desde $DriversDir..." -ForegroundColor Cyan
        Add-WindowsDriver -Path $MountDir -Driver $DriversDir -Recurse -ForceUnsigned | Out-Null
    }
    else {
        Write-Host "[5/7] Sin drivers personalizados en $DriversDir (omitido)." -ForegroundColor DarkGray
    }

    Write-Host "[6/7] Copiando payload de WinLabOS dentro de la imagen (C:\WinLabOS)..." -ForegroundColor Cyan
    $targetPayload = Join-Path $MountDir "WinLabOS"
    New-Item -ItemType Directory -Path (Join-Path $targetPayload "config"), (Join-Path $targetPayload "scripts") -Force | Out-Null
    Copy-Item -Path (Join-Path $ConfigDir "tools.json") -Destination (Join-Path $targetPayload "config\") -Force
    Copy-Item -Path (Join-Path $ScriptsDir "first-logon.ps1") -Destination (Join-Path $targetPayload "scripts\") -Force
    Copy-Item -Path (Join-Path $ScriptsDir "hardening-lab.ps1") -Destination (Join-Path $targetPayload "scripts\") -Force

    Write-Host "      Guardando cambios y desmontando imagen..." -ForegroundColor Cyan
    Dismount-WindowsImage -Path $MountDir -Save | Out-Null
}
catch {
    Write-Warning "Ocurrió un error modificando la imagen. Desmontando sin guardar..."
    Dismount-WindowsImage -Path $MountDir -Discard | Out-Null
    throw
}

# Copiar autounattend.xml en la raíz de la ISO
Copy-Item -Path (Join-Path $ConfigDir "autounattend.xml") -Destination (Join-Path $IsoExtractDir "autounattend.xml") -Force

# Asegurar carpeta de salida
$outParent = Split-Path -Parent $OutputIso
if (-not (Test-Path $outParent)) { New-Item -ItemType Directory -Path $outParent -Force | Out-Null }

Write-Host "[7/7] Generando ISO booteable UEFI/BIOS en $OutputIso..." -ForegroundColor Cyan
$etfsboot = Join-Path $IsoExtractDir "boot\etfsboot.com"
$efisys = Join-Path $IsoExtractDir "efi\microsoft\boot\efisys.bin"

& $oscdimg -m -o -u2 -udfver102 -bootdata:"2#p0,e,b$etfsboot#pEF,e,b$efisys" $IsoExtractDir $OutputIso
if ($LASTEXITCODE -ne 0) { throw "oscdimg falló con código $LASTEXITCODE." }

Write-Host "`n[OK] ISO generada correctamente: $OutputIso" -ForegroundColor Green
Write-Host "Siguiente paso recomendado: pruébala primero en una VM y luego flashea a USB con Ventoy o Rufus." -ForegroundColor Yellow

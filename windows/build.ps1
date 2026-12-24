param([string]$DotnetPath, [switch]$SkipTests)
$ErrorActionPreference = 'Stop'
if (-not $DotnetPath) {
    $localSdk = Join-Path $PSScriptRoot '../../../work/tooling/dotnet/dotnet.exe'
    if (Test-Path -LiteralPath $localSdk) { $DotnetPath = (Resolve-Path -LiteralPath $localSdk).Path }
    else { $DotnetPath = (Get-Command dotnet -ErrorAction Stop).Source }
}
$env:DOTNET_ROOT = Split-Path $DotnetPath
$env:DOTNET_CLI_TELEMETRY_OPTOUT = '1'
Push-Location $PSScriptRoot
try {
    if (-not $SkipTests) {
        & $DotnetPath test Moodm.Tests/Moodm.Tests.csproj -c Release --nologo
        if ($LASTEXITCODE) { throw 'Fallaron las pruebas del motor.' }
    }
    if (Test-Path -LiteralPath release) { Remove-Item -LiteralPath release -Recurse -Force }
    & $DotnetPath publish Moodm.App/Moodm.App.csproj -c Release --self-contained true -o release --nologo
    if ($LASTEXITCODE) { throw 'Falló la compilación WinUI.' }
    & $DotnetPath publish Moodm.Agent/Moodm.Agent.csproj -c Release --self-contained true -o release/agent --nologo
    if ($LASTEXITCODE) { throw 'Falló la compilación del agente.' }
    if (-not (Test-Path release/MainWindow.xbf)) { throw 'Faltan los recursos XAML en la distribución.' }
    Write-Output 'Listo: release/Moodm.App.exe'
} finally { Pop-Location }

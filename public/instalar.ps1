# Instala o Lounge para Windows: baixa, instala em silêncio e abre.
# Uso (PowerShell):  irm https://sala.vitrinii.com.br/instalar.ps1 | iex
$ErrorActionPreference = "Stop"
$ProgressPreference = "SilentlyContinue"
$setup = Join-Path $env:TEMP "Lounge-Setup.exe"
Write-Host "Baixando o Lounge..." -ForegroundColor Cyan
Invoke-WebRequest "https://github.com/Gabrielbenin/lounge/releases/latest/download/Lounge-Setup.exe" -OutFile $setup -UseBasicParsing
Write-Host "Instalando..." -ForegroundColor Cyan
Start-Process $setup -ArgumentList "/S" -Wait
Remove-Item $setup -ErrorAction SilentlyContinue
$app = Join-Path $env:LOCALAPPDATA "Lounge\lounge.exe"
if (-not (Test-Path $app)) { throw "A instalação não terminou. Tente de novo ou baixe pelo site." }
Start-Process $app
Write-Host "Pronto! O Lounge abriu e tem atalho no menu Iniciar." -ForegroundColor Green

# Instala o Lounge para Windows: baixa, instala em silêncio e abre.
# Uso (PowerShell):  irm https://sala.vitrinii.com.br/instalar.ps1 | iex
# Cria atalho na área de trabalho e no menu Iniciar (aparece na busca do Windows).
# Não abre junto com o Windows.
$ErrorActionPreference = "Stop"
$ProgressPreference = "SilentlyContinue"
$setup = Join-Path $env:TEMP "Lounge-Setup.exe"
Write-Host "Baixando o Lounge..." -ForegroundColor Cyan
Invoke-WebRequest "https://github.com/Gabrielbenin/lounge/releases/latest/download/Lounge-Setup.exe" -OutFile $setup -UseBasicParsing
Write-Host "Instalando..." -ForegroundColor Cyan
Get-Process lounge -ErrorAction SilentlyContinue | Stop-Process -Force
Start-Process $setup -ArgumentList "/S" -Wait
Remove-Item $setup -ErrorAction SilentlyContinue
$app = Join-Path $env:LOCALAPPDATA "Lounge\lounge.exe"
if (-not (Test-Path $app)) { throw "A instalacao nao terminou. Tente de novo ou baixe pelo site." }

# Atalhos: área de trabalho e menu Iniciar (o instalador costuma criar; aqui garante).
$shell = New-Object -ComObject WScript.Shell
$places = @(
  [Environment]::GetFolderPath("Desktop"),
  (Join-Path ([Environment]::GetFolderPath("ApplicationData")) "Microsoft\Windows\Start Menu\Programs")
)
foreach ($dir in $places) {
  $lnk = Join-Path $dir "Lounge.lnk"
  if (-not (Test-Path $lnk)) {
    $s = $shell.CreateShortcut($lnk)
    $s.TargetPath = $app
    $s.WorkingDirectory = Split-Path $app
    $s.IconLocation = "$app,0"
    $s.Description = "Lounge"
    $s.Save()
  }
}

# Não abre junto com o Windows.
$run = "HKCU:\Software\Microsoft\Windows\CurrentVersion\Run"
(Get-ItemProperty $run -ErrorAction SilentlyContinue).PSObject.Properties |
  Where-Object { "$($_.Value)" -match "\\Lounge\\lounge\.exe" } |
  ForEach-Object { Remove-ItemProperty $run -Name $_.Name -ErrorAction SilentlyContinue }

Start-Process $app
Write-Host "Pronto! O Lounge abriu. Tem atalho na area de trabalho e na busca do Windows." -ForegroundColor Green

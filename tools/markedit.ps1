# MarkEdit como app de desktop (janela própria, sem barra de navegador), usando o motor do Microsoft Edge.
#   markedit.ps1             abre o MarkEdit
#   markedit.ps1 -Instalar   cria atalhos na Área de Trabalho e no Menu Iniciar
#   markedit.ps1 -Remover    remove os atalhos
param([switch]$Instalar, [switch]$Remover)
$ErrorActionPreference = 'Stop'

$raiz = Split-Path -Parent $PSScriptRoot
$index = Join-Path $raiz 'index.html'
$icone = Join-Path $raiz 'build\icon.ico'
$atalhos = @(
  (Join-Path ([Environment]::GetFolderPath('Desktop')) 'MarkEdit.lnk'),
  (Join-Path ([Environment]::GetFolderPath('Programs')) 'MarkEdit.lnk')
)

if ($Remover) {
  $atalhos | ForEach-Object { Remove-Item $_ -ErrorAction SilentlyContinue }
  Write-Host 'Atalhos do MarkEdit removidos.'
  return
}

$edge = (Get-ItemProperty 'HKLM:\SOFTWARE\Microsoft\Windows\CurrentVersion\App Paths\msedge.exe' -ErrorAction SilentlyContinue).'(default)'
if (-not $edge -or -not (Test-Path $edge)) { $edge = Join-Path ${env:ProgramFiles(x86)} 'Microsoft\Edge\Application\msedge.exe' }
if (-not (Test-Path $edge)) { throw 'Microsoft Edge não encontrado neste computador.' }

# Perfil separado: os projetos do MarkEdit ficam isolados do seu navegador
$perfil = Join-Path $env:LOCALAPPDATA 'MarkEdit\Perfil'
$url = ([System.Uri]$index).AbsoluteUri
$argumentos = @(
  "--app=`"$url`"",
  "--user-data-dir=`"$perfil`"",
  '--no-first-run',
  '--no-default-browser-check',
  '--autoplay-policy=no-user-gesture-required',
  '--disable-background-timer-throttling',
  '--disable-renderer-backgrounding',
  '--disable-backgrounding-occluded-windows',
  '--disable-features=CalculateNativeWinOcclusion',
  '--start-maximized'
) -join ' '

if ($Instalar) {
  $sh = New-Object -ComObject WScript.Shell
  foreach ($l in $atalhos) {
    $s = $sh.CreateShortcut($l)
    $s.TargetPath = $edge
    $s.Arguments = $argumentos
    $s.WorkingDirectory = $raiz
    $s.IconLocation = "$icone,0"
    $s.Description = 'MarkEdit - editor de video'
    $s.Save()
  }
  Write-Host 'Pronto! Abra o MarkEdit pelo atalho na Area de Trabalho ou no Menu Iniciar.'
  return
}

Start-Process -FilePath $edge -ArgumentList $argumentos

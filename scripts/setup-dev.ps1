<#
.SYNOPSIS
  Verifica os pre-requisitos de engenharia do projeto SoftHam Frotas 360 no Windows.
#>

$ErrorActionPreference = 'Continue'
Write-Host "=== SoftHam Frotas 360 - Verificacao de Ambiente Local ===" -ForegroundColor Cyan

$checks = @(
  @{ Name = 'git';    Required = $true;  Hint = 'Instale Git for Windows' },
  @{ Name = 'node';   Required = $true;  Hint = 'Instale Node.js 22 LTS' },
  @{ Name = 'pnpm';   Required = $true;  Hint = 'Execute corepack enable ou npm i -g pnpm@10' },
  @{ Name = 'docker'; Required = $false; Hint = 'Instale Docker Desktop para rodar Postgres/Redis/MinIO locais (ou configure .env para servidor remoto)' }
)

foreach ($item in $checks) {
  $cmd = Get-Command $item.Name -ErrorAction SilentlyContinue
  if ($cmd) {
    $ver = (& $item.Name --version 2>$null | Select-Object -First 1)
    Write-Host ("[OK]   {0,-8} -> {1}" -f $item.Name, $ver) -ForegroundColor Green
  } elseif ($item.Required) {
    Write-Host ("[ERRO] {0,-8} -> Ausente. {1}" -f $item.Name, $item.Hint) -ForegroundColor Red
  } else {
    Write-Host ("[AVISO]{0,-8} -> Ausente. {1}" -f $item.Name, $item.Hint) -ForegroundColor Yellow
  }
}

if (Test-Path '.env') {
  Write-Host "[OK]   .env     -> Encontrado na raiz do projeto." -ForegroundColor Green
} else {
  Write-Host "[AVISO].env     -> Ainda nao criado. Execute: Copy-Item .env.example .env" -ForegroundColor Yellow
}

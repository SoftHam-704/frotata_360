param(
  [switch]$Rebuild
)

$ErrorActionPreference = 'Stop'
$RootDir = Split-Path -Parent $PSScriptRoot
Set-Location $RootDir

if (-not (Test-Path ".env")) {
  Write-Error "Arquivo .env nao encontrado em $RootDir. Configure as credenciais do SaveInCloud antes de iniciar."
  exit 1
}

$DistIndex = Join-Path $RootDir "apps\web\dist\index.html"
if ($Rebuild -or -not (Test-Path $DistIndex)) {
  Write-Host "[SoftHam Frotas 360] Compilando frontend React/Vite (apps/web/dist)..." -ForegroundColor Cyan
  & node "node_modules\vite\bin\vite.js" build "apps\web" --emptyOutDir=false
  if ($LASTEXITCODE -ne 0) {
    Write-Error "Falha ao compilar o frontend."
    exit $LASTEXITCODE
  }
}

Write-Host "[SoftHam Frotas 360] Iniciando servidor unificado (Frontend + API + SaveInCloud RLS+FORCE)..." -ForegroundColor Green
Write-Host "[SoftHam Frotas 360] Acesse no navegador: http://127.0.0.1:4000" -ForegroundColor Yellow
& node "apps\api\src\main.ts"

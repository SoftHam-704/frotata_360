<#
.SYNOPSIS
  Verifica o desvio de relogio local em relacao a Hora Legal Brasileira (a.st1.ntp.br)
  conforme exigencia de auditoria da Resolucao CONTRAN n. 1.026/2026.
#>

$targetNtp = "a.st1.ntp.br"
Write-Host "=== Verificacao de Sincronismo NTP.br ($targetNtp) ===" -ForegroundColor Cyan

try {
  $output = w32tm /stripchart /computer:$targetNtp /samples:3 /dataonly 2>&1
  $output | ForEach-Object { Write-Host $_ }
} catch {
  Write-Host "Falha ao consultar w32tm contra $targetNtp : $($_.Exception.Message)" -ForegroundColor Red
  exit 1
}

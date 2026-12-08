# Testes Ponta a Ponta (`tests/e2e/`)

Suíte Playwright planejada para validar jornadas críticas de negócio no portal web:

1. Onboarding de CNPJ com exibição do painel **Dinheiro na Mesa** (SNE 40% + risco NIC).
2. Fluxo completo de notificação de multa, aceite digital de indicação de condutor e mudança de status.
3. Roteamento de desmobilização comprovando seleção automática entre **Trilha RENAVE** (ex.: SP com CNAE revenda) e **Trilha ATPV-e Digital** (ex.: RJ ou CNPJ sem CNAE de comércio).
4. Bloqueio preventivo quando o certificado e-CNPJ A1 estiver expirado ou houver gravame financeiro ativo.

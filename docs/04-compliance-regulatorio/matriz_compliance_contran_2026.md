# Matriz de Compliance Regulatório — CONTRAN e SENATRAN 2026

Esta matriz amarra cada obrigação legal levantada na pesquisa regulatória de 2026 diretamente ao controle técnico implementado no **SoftHam Frotas 360**. Nenhum módulo entra em produção sem evidência de teste automatizado cobrindo o item correspondente.

## Rastreabilidade norma -> engenharia

| Norma / Dispositivo | Obrigação legal resumida | Controle técnico no SoftHam Frotas 360 | Módulo / Artefato |
| --- | --- | --- | --- |
| Res. CONTRAN nº 1.026/2026 (Art. 7º) | RENAVE restrito a estabelecimentos com CNAE principal de comércio de veículos; frotas circulantes e locadoras não acessam diretamente sem loja/revenda | Validação automática do CNAE principal em `legal_entities`; roteamento automático para ATPV-e Digital quando o CNPJ vendedor for frota/locadora | `demobilization-renave` + `uf-capabilities.ts` |
| Res. CONTRAN nº 1.026/2026 (Anexo 1.3.2) | Fornecedor de software de gestão automotiva não pode atuar como integrador RENAVE credenciado nem manter vínculo societário cruzado | Arquitetura de integrador parceiro externo via porta agnóstica `RenavePartnerPort`; zero credenciamento direto da SoftHam como integradora | `packages/renave-contract/src/port.ts` + ADR-004 |
| Res. CONTRAN nº 1.026/2026 (Portabilidade 60 dias) | Garantia de migração entre integradores RENAVE em até 60 dias sem perda de histórico | Suporte simultâneo a dois ou mais integradores parceiros com troca de provider por configuração; todos os dados e protocolos ficam no banco próprio | `RenavePartnerPort` + `demobilization_cases` |
| Res. CONTRAN nº 1.026/2026 (Art. 30) | Bloqueio automático de operações quando o certificado digital e-CNPJ estiver vencido | Watchdog diário (alertas em 60/30/15/7/1 dias) e trava dura no cofre `certificates-vault` impedindo assinatura/envio após `valid_to` | `certificates-vault` + `apps/worker` |
| Res. CONTRAN nº 1.026/2026 (Art. 32 § 3º) | Vedação de venda casada entre software de gestão, serviços financeiros e tarifas governamentais | Planos modulares independentes; faturas discriminam assinatura SaaS separada do repasse oficial SERPRO (Portaria SENATRAN nº 417/2026) | `finance-payments` |
| Res. CONTRAN nº 1.026/2026 (CTB art. 330 § 5º) | Multa gravíssima de R$ 293,47 e sanções cadastrais por irregularidade no livro/registro de movimento de veículos | Pré-checagem obrigatória de NF-e, placa/chassi, restrições e validade do e-CNPJ antes de acionar entrada/saída de estoque | `demobilization-renave` + `fiscal-nfe` |
| Res. CONTRAN nº 1.026/2026 (Segurança e Auditoria) | Datacenter no Brasil, RTO <= 4h, logs imutáveis por 5 anos sincronizados com Hora Legal Brasileira (Observatório Nacional) | Infraestrutura AWS `sa-east-1`, Terraform Multi-AZ, tabela `audit_events` append-only com hash SHA-256 + S3 Object Lock 1.830 dias + `a.st1.ntp.br` | `compliance-audit` + `infra/terraform` + `scripts/check-ntp-br.ps1` |
| Circular SENATRAN nº 2/2026 (vigente 20/11/2026) | Bloqueio operacional para veículos com gravame de financiamento ativo na esteira RENAVE | Verificação obrigatória de `vehicle_restrictions` (tipo `GRAVAME_FINANCIAMENTO`) antes de liberar abertura de venda/estoque | `efrotas-monitor` + `demobilization-renave` |
| Res. CONTRAN nº 1.027/2026 | CRLV-e exclusivamente digital; ATPV-e com assinatura eletrônica avançada ou qualificada; transferência custodiada | Renovação automática de CRLV-e no portal e app do motorista (QR offline); trilha ATPV-e integrada a provedor Gov.br/ICP-Brasil | `efrotas-monitor` + `apps/mobile` + `demobilization-renave` |
| Res. CONTRAN nº 1.032/2026 (SISV) | Dispensa de vistoria física na entrada de veículo usado em estoque RENAVE | Fluxo otimizado na Trilha RENAVE dispensando agendamento de ECV na entrada de estoque e anexando dossiê fotográfico mobile do pátio | `operations-tco` + `demobilization-renave` |
| CTB art. 284 (SNE) e art. 257 § 8º (NIC) | Desconto de 40% em multas no SNE até o vencimento; multa NIC = 2× a multa original (exposição total, multa + NIC, = 3×) quando PJ não identifica o real infrator no prazo | Alertas automáticos de prazo com contador regressivo, fluxo mobile de aceite de indicação pelo motorista e lote de pagamento SNE | `fines-sne-nic` + `apps/mobile` |
| Portaria SENATRAN nº 417/2026 | Tabela oficial de preços SERPRO (RENAVE R$ 5,48; consultas e-Frotas R$ 0,32–0,45; eventos push R$ 0,79–1,12; CRLV-e QR R$ 0,28–0,41; venda digital R$ 6,28) | Tabela de custos versionada no módulo financeiro para cálculo exato de margem por tenant e transparência de repasse em fatura | `finance-payments` + `roi-engine.ts` |

## Checklist de prontidão para auditoria

Antes da virada para produção comercial, a equipe deve executar quatro verificações formais:

1. Teste de carga no endpoint `/v1/webhooks/serpro/efrotas` comprovando p99 abaixo de 150 ms sob 200 requisições simultâneas.
2. Teste de intrusão lógica confirmando que o usuário de banco `app_runtime` não consegue ler linhas de outro `tenant_id` nem executar `UPDATE`/`DELETE` em `audit_events`.
3. Teste de deriva de relógio (`scripts/check-ntp-br.ps1`) validando desvio inferior a 500 ms em relação a `a.st1.ntp.br`.
4. Simulação de troca de provedor em `RENAVE_ACTIVE_PROVIDER` (`partner-a` -> `partner-b`) sem alteração de código e sem perda de protocolo histórico.

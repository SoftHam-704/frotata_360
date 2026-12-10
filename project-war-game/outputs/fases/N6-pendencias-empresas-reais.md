# Fase N6 — Relatório de Pendências das Empresas Reais (Somente Leitura)

- **Data da inspeção:** 2026-12-10
- **Banco inspecionado:** `renave` (SaveInCloud, schema `frotas`, papel `frotas_app`, modo **somente leitura**)
- **Regra cumprida:** nenhum dado da empresa `135` foi alterado ou inventado.

## Empresa `135` — `SoftHam Frotas 360 Homologacao Ltda`

### Estado atual encontrado no banco (`renave.frotas`)
- **`frotas.empresa`:** `id = 135`, `cnpj = 55360360000196`, `ativo = true`
- **`frotas.legal_entities` (`le_homolog_matriz`):**
  - `uf = "SP"`
  - `primary_cnae = "4930202"`
- **`frotas.company_settings`:**
  - `business_profile = "GARAGEM_RENAVE"`
  - `dealer_cnae_principal = "4511-1/02"`
  - `dealer_uf = "PE"`
  - `renave_integrator_provider = "SERPRO_HOMOLOG"`

### Divergência histórica detectada (`A-09`)
- `legal_entities` ainda carrega `uf = "SP"` e `primary_cnae = "4930202"` (da fase inicial de Frota), enquanto `company_settings` está configurada como `GARAGEM_RENAVE` com `dealer_uf = "PE"` e `dealer_cnae_principal = "4511-1/02"`.
- A partir da N4, salvar o cadastro pela tela **Configurações** sincroniza automaticamente as duas fontes.

### Itens que ficarão pendentes após a aplicação da Migration 010
1. **Reconciliação UF / CNAE:** confirmar na aba *Empresa* se o estabelecimento principal opera em `PE` com `4511-1/02` (ou `SP` / `4930-2/02`).
2. **Identificação & Fiscal (opcionais, conforme B-V3-07):** nome fantasia (`trade_name`), inscrição estadual/municipal, regime tributário (`tax_regime`).
3. **Endereço e Contatos:** CEP, logradouro, número, bairro, município, telefone, WhatsApp, e-mail geral e fiscal.
4. **Responsável legal:** nome, CPF, cargo, e-mail e telefone.
5. **Certificado Digital e-CNPJ A1:** nenhum certificado ativo no cofre (`CERTIFICADO_A1` pendente na barra de prontidão).
6. **Credencia (SENATRAN):** status permanece `NAO_INICIADO` até atualização pelo administrador.

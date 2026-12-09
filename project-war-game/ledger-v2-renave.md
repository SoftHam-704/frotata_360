# Ledger de Decisões e Bloqueios — War Game v2 (Dual-Profile `FROTA` + `GARAGEM_RENAVE`)

- **Versão:** `v2` (2026-12-09) — preserva `ledger.md` (`v1`) intacto.
- **Regra de ouro:** **Nenhuma decisão `D-*` é tomada pela IA.** A Metade 2 (execução da Fase R0 em diante) **só começa** após aprovação escrita do Hamilton registrada abaixo.
- **Credenciais:** **ZERO credencial externa é necessária nas Fases R0, R1, R2, R3 e R4.** Tudo roda localmente + SaveInCloud + mock determinístico fiel ao contrato `RenavePartnerPort`. Credenciais reais entram apenas na **Fase R5**.

---

## 1. Decisões Estratégicas Abertas (`D-07` a `D-12`) — GATE HUMANO

| ID | Tema | Opção (a) — Recomendada | Opção (b) — Alternativa | Status | Aprovação do Hamilton |
|---|---|---|---|---|---|
| `D-07` | **Perfis suportados na base** | Tabela dedicada `frotas.company_settings` (`RLS+FORCE`) com `FROTA` (default, 100% intacto), `GARAGEM_RENAVE` e `HIBRIDO` + **Módulo de Configurações** na UI como seletor no boot | Apenas `FROTA` e `GARAGEM_RENAVE` | **APROVADA** | Hamilton (09/12/2026) — implementado via `008_frotas_company_settings.sql` + `CompanySettingsView` |
| `D-08` | **Marca / Domínio do perfil Garagem** | Manter por enquanto no mesmo domínio `frotas360.softham.com.br` com subtítulo *"RENAVE · Garagens & Concessionárias"* até definir marca própria | Já criar nome/subdomínio separado (ex.: `renave.softham.com.br`) | **ABERTA** | *Aguardando* |
| `D-09` | **Integradora RENAVE parceira (Fase R5)** | Construir Fases R0–R4 sobre a porta agnóstica `RenavePartnerPort` + SERPRO Homologação gratuito; escolher parceira (Datastock/Trillia ou B3) apenas na Fase R5 | Já definir hoje qual integradora parceira será contratada | **ABERTA** | *Aguardando* |
| `D-10` | **Origem da chave NF-e (44 dígitos)** | Nas Fases R2–R3: digitação + validação módulo 11 + importação de XML; conectar emissão automática via **MeuDFe** na etapa seguinte | Exigir integração direta com MeuDFe já na Fase R2 | **ABERTA** | *Aguardando* |
| `D-11` | **Custos de preparação e multas em consignados no perfil Garagem** | Exibir aba enxuta de *Preparação & Multas em Consignado* para calcular margem líquida real do veículo | Ocultar 100% qualquer tela de custos/multas no perfil Garagem | **ABERTA** | *Aguardando* |
| `D-12` | **Proteção da versão boa antes da Fase R0** | Fazer `git commit` + tag `v1.0-frotas-baseline` das Fases 12–16 no GitHub antes de iniciar a Fase R0 | Iniciar Fase R0 mantendo Fases 12–16 sem commit | **ABERTA** | *Aguardando* |

> **Formato rápido de aprovação:** *"Aprovo D-07 a D-12 conforme recomendação (a). Registre no ledger e pode iniciar a Fase R0."* (Ou indique qualquer ajuste por código `D-XX`.)

---

## 2. Mapa de Credenciais RENAVE (Somente na Fase R5)

| ID | Credencial / Acesso | Para quê serve | Fase que precisa | O que fazemos antes (R0–R4) | Como será entregue (`PLY-006` §5) |
|---|---|---|---|---|---|
| `CRED-R01` | Acesso **SERPRO Renave-WS Homologação** (gratuito 24h) | Validar payload real e mTLS contra `hom.renave.estaleiro.serpro.gov.br/renave-ws` | **Fase R5** | Adaptador `mock-homolog` determinístico em `RenavePartnerPort` | Canal opaco (`.env` no servidor, nunca chat/Git) |
| `CRED-R02` | Contrato + **API Key da Integradora RENAVE Parceira** (ex.: Datastock/Trillia ou B3) | Transmitir entradas, consignações e saídas em produção (Res. CONTRAN 1.026/2026) | **Fase R5** | Porta agnóstica `RenavePartnerPort` pronta para plugar | Canal opaco (cifrado AES-256-GCM em `renave_partner_credentials`) |
| `CRED-R03` | **e-CNPJ A1** de 1 garagem piloto com CNAE principal `4511-1/02` | Validar credenciamento CREDENCIA + upload real no Cofre A1 | **Fase R5** | Certificado de teste local no Cofre A1 | Upload direto na tela do Cofre A1 |
| `CRED-R04` | Instância **WhatsApp Evolution** de produção | Disparar link Zero-App `/m/:token` real para compradores/consignantes | **Fase R5** | Adaptador mock/log local | Canal opaco (`.env` no servidor) |

---

## 3. Itens `[INDEFINIDO]` e Bloqueios de Baixo Risco

| ID | O que falta | Por que importa | Fase dependente | Suposição temporária | Risco de assumir errado | Pergunta para o Hamilton |
|---|---|---|---|---|---|---|
| `BLK-R01` | Definir quais 3 garagens/concessionárias participarão do piloto | Validar fluxo real de entrada/consignação/venda sem cartório | Fase R5 | Usar tenant demo sintético (`GARAGEM_RENAVE`, SP, CNAE `4511-1/02`) nas Fases R0–R4 | Médio (sem piloto não há validação de campo `E3`) | Quais 3 garagens ou concessionárias da sua rede vamos convidar para o piloto? |
| `BLK-R02` | Confirmar se o contrato da integradora escolhida exige webhook próprio de retorno de status | Pode exigir 1 endpoint adicional em `/api/webhooks/renave-partner` | Fase R5 | Polling/resposta síncrona na porta `RenavePartnerPort` | Baixo (fácil adicionar webhook depois) | Assim que escolher a integradora (`D-09`), pode nos passar a doc técnica da API dela? |

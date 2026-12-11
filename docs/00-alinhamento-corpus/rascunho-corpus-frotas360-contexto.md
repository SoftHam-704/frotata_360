---
id: PRD-Frotas360
title: SoftHam Frotas 360 — Contexto do Produto (Rascunho para Revisão)
version: 0.2
status: Draft
owner: SoftHam
classification: Product
validation:
  implementation_status: HomologationReady # War Game v3 (N0-N7) concluido localmente; Migration 010 na nuvem aguarda gate humano
  evidence_floor: E2                      # piso: E2 no codigo, 114+ testes automatizados e inspecao real SaveInCloud
  production_verified: false
  verified_by: Gerencia de Projeto (Antigravity) + Hamilton
  verification_date: 2026-12-10
  iris_status: IRIS Fase A local ativa no portal; integracao com iris-corpus oficial permanece pendente (E0).
relationships:
  related: [products/tyrescontrol, products/meudfe, products/repone, products/quickcash]
---

# SoftHam Frotas 360 — Contexto do Produto

> **Ao reconferir este arquivo, comece pela §7 (Fronteiras).**
>
> Material de trabalho da IRIS. Contém apenas o que é **específico do SoftHam Frotas 360**. Os padrões universais da casa — multi-tenant *schema-per-tenant*, o "porteiro" (`salesmasters_master.empresas`), auth padrão da frota, usuário RO do banco e política de segredos — vivem nos slots compartilhados do Corpus e aqui são apenas referenciados (regra do `_GABARITO`). **A IRIS ainda NÃO está ligada** a este produto; as seções 4 e 5 são candidatas (`E0`).

## 1. Identidade do sistema

- **Nome / versão:** SoftHam Frotas 360 (`v0.1` — protótipo local executável; Fase 1 em planejamento via War Game).
- **O que faz:** gestão de **multas, compliance documental e risco operacional de frotas corporativas circulantes** no Brasil. Na Fase 1, monitora infrações via **SERPRO e-Frotas**, controla prazos do desconto legal **SNE (40%)**, automatiza a **indicação digital de condutor (evitando multa NIC)** em 2 toques via link seguro WhatsApp/PWA, acompanha vencimento de **CRLV-e** e **CNH**, mede **economia real auditada** (sem inflar desconto do governo) e protege certificados **e-CNPJ A1** em cofre AES-256-GCM com auditoria imutável WORM (SHA-256 + NTP.br). Opera de forma autônoma para clientes novos e conversa pelas arestas com **TyresControl** (viagens/motoristas) e **MeuDFe** (MDF-e/fiscal) quando o cliente já usa a suíte SoftHam.
- **Nicho SoftHam:** gestão de frota / compliance de trânsito e documentação veicular. Distinto do **TyresControl** (pneus, viagens, diesel), do **MeuDFe** (emissão fiscal SEFAZ) e do **QuickCash** (financeiro/caixa).
- **Quem usa (perfis):**
  - **Gestor de Frota / Diretor Financeiro:** acompanha a Torre de Controle 360°, fila de prazos de 72h, extrato forense de economia auditada e ranking de custo de infração por motorista/placa.
  - **Operador de Frota:** cadastra veículos/motoristas/escalas, acompanha indicações de condutor e renovações de CRLV-e/CNH.
  - **Motorista (via link seguro WhatsApp/PWA, sem instalar app):** recebe notificação da infração, assina termo digital de indicação de condutor ou contesta, e consulta o CRLV-e do veículo.
- **IRIS deste produto:** Maestro + 2º hop. Antes de construir especialista, ler `[[REF-Consulta-a-Especialista]]` (E2) e `[[PLY-007-Construir-Especialista-de-Dominio]]`; o slot obedece `[[_LEIA]]` de `especialistas/`.

## 2. Glossário do domínio

| Termo | Significado |
|---|---|
| e-Frotas (SERPRO) | Serviço oficial do SERPRO/SENATRAN que envia notificações push (webhooks) de infrações, restrições e dados de veículos de frotas PJ. Exige resposta HTTP 200 em `< 1s` (reenvio de falhas apenas às 23h). |
| SNE (Desconto 40%) | Sistema de Notificação Eletrônica (CTB arts. 282-A e 284). Concede 40% de desconto em multas pagas até o vencimento com renúncia de recurso. É benefício legal do governo, não "ganho criado pelo software". |
| NIC | Multa por Não Identificação do Condutor (CTB art. 257 § 8º). Aplicada a veículos de Pessoa Jurídica quando o condutor real não é indicado no prazo; a multa NIC vale 2× a multa original (a original continua devida: exposição total, multa + NIC, = 3×). |
| AIT | Auto de Infração de Trânsito — identificador único da autuação emitida por órgão autuador (PRF, DNIT, DER, DETRAN, prefeitura). |
| CRLV-e | Certificado de Registro e Licenciamento de Veículo em meio exclusivamente digital (Resolução CONTRAN nº 1.027/2026). |
| Indicação de Condutor (Zero-App) | Fluxo digital no qual o motorista recebe link seguro (WhatsApp/PWA), confere a infração e assina termo eletrônico (IP + data/hora do servidor + hash SHA-256) assumindo ou contestando a condução. |
| Economia Medida Real | Valor efetivamente preservado por ação auditada na plataforma: prazos críticos de SNE (≤ 7 dias) resgatados após alerta ou NIC evitada por indicação concluída no prazo. Separado da referência legal SNE. |
| Cofre A1 | Armazenamento cifrado (AES-256-GCM com envelope encryption) do certificado digital e-CNPJ A1 do cliente; bloqueia operações no segundo exato da expiração (Art. 30 Res. CONTRAN 1.026/2026). |
| Trilha WORM | Log de auditoria imutável com encadeamento criptográfico `prev_hash` + payload → `event_hash` (SHA-256) e relógio sincronizado via NTP.br, com guarda de 5 anos. |
| Trilha ATPV-e / Trilha RENAVE | Dois caminhos legais de desmobilização (Fase 2) escolhidos pelo motor de 27 UFs conforme UF do veículo e CNAE do CNPJ vendedor (Res. CONTRAN 1.026/2026). |

## 3. Modelo de dados (resumido)

> **Modelo vigente (2026-12-10 — ADR-006 rev. 3 + ADR-007):** banco PostgreSQL 16 **`renave`** (SaveInCloud), **schema único `frotas` com `RLS + FORCE`** em todas as 26 tabelas (`frotas_app` sem `BYPASSRLS`, isolamento transacional por `app.empresa_id`), porteiro **`salesmasters_master.public.empresas` somente leitura (`D-24`)**. Cadastro da empresa estendido em `frotas.legal_entities` e seletor de 3 nichos concretos (`REVENDA_USADOS`, `CONCESSIONARIA` seminovos sem promessa de 0 km, `FROTA`) em `frotas.company_settings` (Migration `010`, pronta para aplicação controlada via `scripts/run-migrations.mjs`). Dinheiro sempre em inteiros de centavos (`bigint`).

| Entidade | Guarda | Campos-chave |
|---|---|---|
| `legal_entities` | CNPJs do cliente (matriz/filiais) | cnpj, razao_social, uf, primary_cnae, secondary_cnaes, is_ite_bodybuilder |
| `certificates_a1` | Cofre cifrado de e-CNPJ A1 | legal_entity_id, thumbprint_sha256, valid_from, valid_to, encrypted_pfx_blob, dek_encrypted, status |
| `vehicles` | Frota monitorada | plate (Mercosul), renavam, uf, legal_entity_id, crlv_expires_at, has_active_gravame, status |
| `drivers` | Motoristas da empresa | name, cpf, cnh_number, cnh_category, cnh_expires_at, phone_whatsapp, status |
| `vehicle_driver_assignments` | Vínculo/escala de condução (para sugerir condutor) | vehicle_id, driver_id, started_at, ended_at, source (`LOCAL` \| `TYRESCONTROL` \| `MEUDFE`) |
| `efrotas_webhook_inbox` | Transactional Inbox `< 1s` do SERPRO | external_event_id (UNIQUE), payload_json, signature_valid, status (`RECEIVED` \| `PROCESSED` \| `DEAD_LETTER`), attempts |
| `traffic_fines` | Multas/AITs capturadas | ait_number, vehicle_id, infraction_date, sne_deadline, driver_id_deadline, original_amount_cents, sne_eligible, driver_id_pending, nominated_driver_id, status |
| `driver_nomination_terms` | Prova forense do aceite NIC via PWA | fine_id, driver_id, decision (`ACCEPTED` \| `CONTESTED`), signed_at_ntp, ip_address, user_agent, term_hash_sha256 |
| `audited_savings` | Extrato real de economia comprovada | fine_id, event_type (`SNE_DEADLINE_RESCUED` \| `NIC_AVOIDED_BY_NOMINATION`), avoided_cost_cents, occurred_at |
| `audit_events` | Trilha imutável WORM (5 anos) | actor_user_id, action, entity_type, entity_id, payload_json, occurred_at_ntp, prev_hash, event_hash |
| `public.uf_capabilities` | Mapa oficial das 27 UFs (CONTRAN 2026) | uf, renave_status (`ACTIVE` \| `HOMOLOGATION` \| `NOT_ADHERED`), sale_notification_days |

## 4. Tools / ações possíveis ⚠️ CANDIDATAS — IRIS NÃO ligada

**Não há tool viva.** O Frotas 360 ainda não consome o `iris-corpus` nem expõe `/iris/ask`. As tools abaixo são candidatas (`E0`) para a Fase B (somente após War Game específico de IRIS):

| Tool (candidata) | O que faria | L/E |
|---|---|---|
| `consultar_multas_criticas` | Listar multas com prazo SNE ou indicação NIC vencendo em ≤ N dias | Leitura |
| `consultar_economia_auditada` | Retornar extrato de economia real medida vs. referência SNE e exposição NIC | Leitura |
| `consultar_ranking_infracoes` | Ranking de custo e quantidade de infrações por motorista ou placa no período | Leitura |
| `consultar_documentos_vencendo` | Listar CRLV-e, CNH de motoristas e certificados e-CNPJ A1 vencendo em ≤ N dias | Leitura |
| `consultar_status_indicacao` | Verificar status de aceite/contestação de indicação de condutor por AIT ou placa | Leitura |

## 5. Perguntas frequentes (intenções reais — candidatas `E0`)

- "Quais multas perdem o desconto de 40% do SNE esta semana?"
- "Quais infrações ainda estão sem indicação de condutor e podem virar multa NIC?"
- "Quanto o Frotas 360 economizou de verdade para minha empresa neste mês?"
- "Qual motorista ou caminhão mais gerou custo de multa nos últimos 90 dias?"
- "Tem algum certificado e-CNPJ A1, CRLV-e ou CNH vencendo nos próximos 30 dias?"
- "Como funciona o prazo da multa NIC e por que o desconto do SNE exige renúncia de recurso?"

## 6. Regras de negócio que a IRIS precisa respeitar

- **Desconto SNE (40%) é benefício legal do governo, nunca ganho atribuído ao software.** A IRIS só pode reportar como "economia gerada pela plataforma" o que estiver registrado em `audited_savings` (`SNE_DEADLINE_RESCUED` ou `NIC_AVOIDED_BY_NOMINATION`). `[E2]` (`packages/shared-domain/src/roi-engine.ts`)
- **Nunca somar SNE 40% + NIC na mesma multa como ganho garantido.** Exposição de risco e economia medida são métricas separadas. `[E2]` (`roi-engine.ts`)
- **Certificado e-CNPJ A1 vencido bloqueia imediatamente qualquer operação externa** (Art. 30 Res. CONTRAN 1.026/2026). `[E2]` (`uf-capabilities.ts`, `compliance-contran-2026.test.mjs`)
- **Gravame ativo bloqueia transferência/desmobilização** (Circular SENATRAN nº 2/2026). `[E2]` (`compliance-contran-2026.test.mjs`)
- **Mapa das 27 UFs RENAVE (2026):** exatamente 11 ativas, 3 em homologação e 13 não aderidas; frotas circulantes sem CNAE de comércio roteiam sempre para ATPV-e digital. Consignação (`4512-9/02`) e ITE com CNAE secundário são elegíveis; intermediação genérica (`7490-1/04`) é bloqueada. `[E2]` (`uf-capabilities.ts`, `compliance-contran-2026.test.mjs`)
- **Webhooks SERPRO e-Frotas exigem resposta HTTP 200 em `< 1s`**; falhas só são reenviadas às 23h. `[E2]` (`ADR-003`)
- **Trilha de auditoria WORM é append-only** (nunca editar ou apagar registros; integridade validada por cadeia `prev_hash` → `event_hash`). `[E2]` (`apps/api/src/infra/security.ts`, `store.ts`)

## 7. Fronteiras (o que este sistema NÃO faz)

> Toda linha abaixo tem as 4 partes obrigatórias do `_GABARITO`: o que não existe · data da medição · quem mediu · condição de saída.

- **Não emite documentos fiscais (NF-e, CT-e, MDF-e) nem transmite à SEFAZ.**
  - *Desde quando se sabe:* 2026-12-08 · *Quem mediu:* Gerência de Projeto (leitura de `apps/api/src/server.ts` e `ADR-006` rev. 2) · *Condição de saída:* implementação da Fase 2 (Desmobilização) com contrato formal de integração ao **MeuDFe** ou gateway fiscal aprovado pelo Hamilton.
- **Não faz gestão de pneus por eixo, estoque de tanque de diesel nem margem de frete por viagem** (isso é do **TyresControl**).
  - *Desde quando se sabe:* 2026-12-08 · *Quem mediu:* Gerência de Projeto (comparação com `products/tyrescontrol/contexto.md`) · *Condição de saída:* decisão estratégica do Hamilton de fundir escopos (não prevista; a integração é apenas leitura pelas arestas).
- **Não é sistema financeiro/caixa/DRE** (isso é do **QuickCash**) nem contabilidade (**MasterCount**).
  - *Desde quando se sabe:* 2026-12-08 · *Quem mediu:* Gerência de Projeto (`ADR-001` rev. 2) · *Condição de saída:* não prevista (fronteira permanente de nicho).
- **Não executa ainda transferências reais no RENAVE nem emissão de ATPV-e em produção** (apenas simulação de elegibilidade no protótipo; operação real é Fase 2).
  - *Desde quando se sabe:* 2026-12-08 · *Quem mediu:* Gerência de Projeto (`apps/api/src/server.ts` e `diagnostico_alinhamento_corpus_e_decisoes.md`) · *Condição de saída:* conclusão da Fase 2 com contrato assinado de integradora RENAVE parceira e homologação validada.
- **Não possui aplicativo móvel nativo (iOS/Android) publicado em loja** (na Fase 1 o motorista opera via link seguro WhatsApp/PWA).
  - *Desde quando se sabe:* 2026-12-08 · *Quem mediu:* Gerência de Projeto (`apps/mobile/src/` contém apenas `.gitkeep`; `ADR-002` rev. 2) · *Condição de saída:* demanda comprovada em clientes pagantes após a Fase 1 justificando build e publicação Expo/App Store/Play Store.
- **Não realiza pagamento bancário/PIX em lote de multas ou IPVA.**
  - *Desde quando se sabe:* 2026-12-08 · *Quem mediu:* Gerência de Projeto (`apps/api/src/server.ts`) · *Condição de saída:* aprovação da Fase 3 com parceiro bancário/PIX homologado em produção.
- **Não possui IRIS conversacional ligada em runtime (`/iris/ask`) nem banco PostgreSQL em produção ainda.**
  - *Desde quando se sabe:* 2026-12-08 · *Quem mediu:* Gerência de Projeto (`apps/api/src/server.ts` e `apps/api/src/infra/store.ts`) · *Condição de saída:* conclusão da Fase 0 (PostgreSQL `basefrotas`) e Fase 4 (IRIS Fase A via fallback de disco) do War Game v1.

## Histórico

| Versão | Data | Autor | Alteração |
|---|---|---|---|
| 0.1 (Draft) | 2026-12-08 | Gerência de Projeto (Antigravity) | Primeiro rascunho no formato oficial `_GABARITO.md`, mantido no repositório do produto para revisão do Hamilton antes de envio ao Corpus (`T:\IRIS Global\softham-corpus\products\frotas360\contexto.md`). |

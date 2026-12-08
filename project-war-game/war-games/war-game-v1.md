# WAR-GAME v1 — SoftHam Frotas 360 (Fase 1: Multas & Compliance da Frota Circulante)

- **Versão:** `v1` (2026-12-08)
- **Escopo:** Fase 1 completa (da fundação PostgreSQL até o piloto pago com 3 a 5 frotas reais).
- **Autor:** Gerência de Projeto (Antigravity)
- **Aprovação de premissas (`D-01` a `D-06`):** Hamilton em 2026-12-08.
- **Natureza deste documento:** **PLANEJAMENTO E SIMULAÇÃO DE FALHAS.** Nenhum código de produção é alterado durante o War Game.

---

## 1. Contexto, Objetivo e Público-Alvo

- **Contexto:** O SoftHam Frotas 360 nasce para atacar a dor financeira imediata de frotas corporativas e transportadoras no Brasil: perda do prazo de desconto legal SNE (40%), multas NIC em dobro por atraso na indicação de condutor, circulação com CRLV-e ou CNH vencidos e falta de visibilidade do custo real de infrações por motorista/placa. O repositório já possui base regulatória validada (`E2`), domínio puro CONTRAN 2026 (`uf-capabilities.ts`, `roi-engine.ts`) e um protótipo local executável com 15/15 testes passando (`c5acb58`).
- **Objetivo Principal da Fase 1:** colocar em produção na infraestrutura real da SoftHam (**Hostinger → Nuvion**) uma plataforma enxuta, segura e auditável de **Multas & Compliance da Frota Circulante**, validada com **3 a 5 clientes piloto reais** (base TyresControl/MeuDFe + novos), entregando os 4 diferenciais competitivos imediatos:
  1. **Fluxo Zero-App do Motorista** (indicação de condutor NIC em 2 toques via link seguro WhatsApp/PWA + CRLV-e);
  2. **Auto-sugestão de Condutor** (escala local + conector opcional read-only para TyresControl/MeuDFe);
  3. **Extrato Forense de Economia Real Auditada + Ranking de Custo por Motorista/Placa**;
  4. **IRIS Fase A** (conhecimento regulatório e operacional via Corpus).
- **Público-Alvo:**
  - Gestores de frota e diretores financeiros de transportadoras (ETCs) e frotas corporativas (15 a 500 veículos) — querem números claros em reais e fila de urgência de 72h, não burocracia.
  - Motoristas na estrada — baixo letramento digital, rejeitam instalar apps e esquecem senhas; precisam resolver em 2 toques no WhatsApp.

---

## 2. Stack Real, Restrições e O Que NÃO Pode Acontecer

### Stack definida (padrão E3/E4 da casa)
- **Backend:** Node.js 22 + TypeScript + Express + `pg` (SQL explícito, sem ORM pesado).
- **Banco de Dados:** PostgreSQL 16 (`basefrotas`), **schema-per-tenant** via porteiro compartilhado `salesmasters_master.empresas` + `SET LOCAL search_path` por transação (`ADR-006` rev. 2). Tabelas de referência em `public`.
- **Fila/Webhook:** Transactional Inbox no PostgreSQL (`efrotas_webhook_inbox`) + worker `FOR UPDATE SKIP LOCKED` (`ADR-003` rev. 2 — sem Redis na Fase 1).
- **Frontend:** React / Next.js + rotas responsivas PWA para o motorista (`ADR-002` rev. 2 — sem app nativo Expo na Fase 1).
- **Hospedagem:** Hostinger migrando para Nuvion (Brasil) — zero AWS/Terraform na Fase 1.
- **IA:** IRIS Fase A via `InPromptCorpusProvider` (fallback de disco enquanto chave RO do Storin não existe — `PLY-006`).

### Restrições e Limites
- Nenhuma credencial externa é necessária nas **Fases 0 a 4** (tudo roda local + WireMock SERPRO). Credenciais reais entram apenas na **Fase 5** (ver `ledger.md`).
- Segredos nunca entram em Git, chat, log ou artefato de build (emenda §5 do `PLY-006` — cano opaco).
- Custo enxuto: zero serviços pagos desnecessários antes do piloto.
- Commit, push e deploy somente com o "pode" explícito do Hamilton.

### O que NÃO pode acontecer (Riscos Críticos)
1. **Vazamento de dados entre tenants** por `search_path` residual no pool de conexões `pg`.
2. **Perda de webhook do SERPRO** por resposta `>= 1s` (reenvio só às 23h).
3. **Vazamento ou armazenamento em texto claro** de certificado `.pfx`/`.p12` ou senha A1.
4. **Operação externa executada com e-CNPJ A1 vencido** (violação direta Art. 30 Res. CONTRAN 1.026/2026).
5. **Inflar ROI** creditando ao software os 40% do SNE concedidos pelo governo.
6. **Quebrar os 15 testes de compliance/integração existentes** ou sobrescrever uma versão funcional.
7. **Esconder incertezas** ou inventar formato de payload SERPRO sem validar contra o contrato/homologação.

---

## 3. Caminho Crítico (Fases 0 a 5)

```text
Fase 0 (Fundação PG + Porteiro)
  → Fase 1 (Cofre A1 + WORM + Frota/Motoristas)
    → Fase 2 (Inbox SERPRO <1s + Worker + WireMock)
      → Fase 3 (Zero-App NIC PWA + ROI Forense + Arestas TyresControl/MeuDFe)
        → Fase 4 (Portal Web Executivo + IRIS Fase A)
          → [CHECKPOINT CREDENCIAIS HAMILTON]
            → Fase 5 (Homologação SERPRO + Piloto Real 3–5 Frotas)
```

---

## 4. Plano Detalhado por Fase (Ação · Reação · Contra-Ação)

### Fase 0 — Fundação Enxuta, PostgreSQL `basefrotas` e Multi-Tenant Schema-per-Tenant
- **Objetivo:** estabelecer o esqueleto real de produção (Express + TS + `pg` + runner de migrações multi-schema + helper transacional `withTenantSchema` + healthcheck com NTP.br), mantendo 100% dos testes atuais verdes.
- **O que será feito:** criar schema base do tenant (`migrations/001_tenant_core.sql`), tabela `public.uf_capabilities` com seed das 27 UFs, middleware de resolução de tenant (porteiro `salesmasters_master.empresas` em produção + mock determinístico local para testes), helper `withTenantSchema(schema, fn)` usando `BEGIN` + `SET LOCAL search_path TO <identificador_validado>, public` + `COMMIT/ROLLBACK`, e teste automatizado provando isolamento entre 2 tenants simultâneos no mesmo pool `pg`.
- **O que NÃO será feito:** não construir telas de negócio, não integrar SERPRO, não tocar no banco de produção ainda, não instalar Redis/Expo/Terraform.
- **Suposição otimista:** PostgreSQL local sobe via Docker Compose em 1 minuto e o teste de isolamento multi-tenant passa na 1ª tentativa.
- **Suposição pessimista:** Docker não está rodando na estação ou `search_path` vaza entre conexões do pool `pg` sob concorrência.
- **Ação:** configurar `apps/api` com Express + `pg`, criar runner de migrações e suíte de teste de concorrência com 2 schemas (`tenant_a`, `tenant_b`).
- **Reação:** (a) Docker/Postgres local indisponível; (b) SQL injection potencial se o nome do schema não for validado por regex estrita `^[a-z][a-z0-9_]{1,62}$`; (c) esquecimento de `bloqueio_ativo` no porteiro.
- **Contra-ação:** (a) documentar fallback para instância Postgres local/dev ou subir container via `docker-compose.dev.yml`; (b) validar `schemaName` com allowlist regex antes de `SET LOCAL search_path`; (c) espelhar exatamente o contrato `empresas.status = 'ATIVO'` e `bloqueio_ativo = false` do porteiro da casa.
- **Modos de falha prováveis:** `SET search_path` fora de transação (vaza para a próxima query da mesma conexão no pool); migration aplicada só no `public` e não nos schemas de tenant.
- **Como detectar:** teste automatizado disparando 20 queries paralelas alternando `tenant_a` e `tenant_b` com pool tamanho 2 e verificando zero cruzamento de linhas.
- **Como recuperar:** encapsular toda query de negócio obrigatoriamente em `withTenantSchema` (nunca expor `pool.query` cru nos serviços de domínio).
- **Critérios de saída:** Express respondendo `/health` (com status NTP.br), migrations rodando limpas em `tenant_a` e `tenant_b`, teste de isolamento concorrente passando, e 15/15 testes existentes ainda passando.
- **Critérios de aborto:** se após 2 tentativas o isolamento de `search_path` sob concorrência falhar ou o ambiente não tiver PostgreSQL acessível para teste real.
- **Orçamento de tentativas:** máx. 2 ciclos de correção por falha.

---

### Fase 1 — Cofre de Certificados A1 (AES-256-GCM), Auditoria WORM e Cadastros Base
- **Objetivo:** implementar persistência real em PostgreSQL do Cofre A1 com bloqueio estrito de vencimento, trilha WORM SHA-256 encadeada e CRUDs de Empresas (CNPJs), Veículos, Motoristas e Vínculos de Condução.
- **O que será feito:** migrar a lógica já provada de `security.ts` (AES-256-GCM fail-closed) para PostgreSQL, adicionar leitura de metadados X.509 (`valid_from`, `valid_to`, CNPJ titular, thumbprint SHA-256), bloquear operações no segundo exato da expiração, implementar `audit_events` append-only (sem `UPDATE`/`DELETE` para a role da aplicação) e endpoints autenticados de veículos/motoristas/escala.
- **O que NÃO será feito:** não armazenar `.pfx` em disco sem cifra, não logar senha do certificado, não integrar ainda com SERPRO ou WhatsApp.
- **Suposição otimista:** biblioteca/módulo X.509 lê `.pfx` de teste e extrai datas/CNPJ limpos sem dependência nativa quebrada no Windows.
- **Suposição pessimista:** parsing de PKCS#12 (`.pfx`) exige OpenSSL legado (RC2-40-CBC comum em certificados ICP-Brasil A1 antigos) e falha no Node 22 / OpenSSL 3 padrão.
- **Ação:** implementar parser PKCS#12 compatível com certificados ICP-Brasil (ex.: `node-forge` puro JS, imune ao problema de legacy provider do OpenSSL 3) e testar com certificado autoassinado de teste gerado localmente.
- **Reação:** `VAULT_MASTER_KEY_HEX` ausente no boot ou `.pfx` com senha incorreta.
- **Contra-ação:** boot **fail-closed** se `VAULT_MASTER_KEY_HEX` faltar ou tiver tamanho != 64 hex chars; erro `422` limpo em senha inválida sem gravar nada nem logar a senha.
- **Modos de falha prováveis:** chave mestra fraca em dev vazando para produção; quebra da cadeia `prev_hash` sob duas gravações simultâneas no mesmo tenant.
- **Como detectar:** teste de concorrência gravando 10 eventos de auditoria em paralelo e rodando verificador de integridade da cadeia WORM.
- **Como recuperar:** usar `pg_advisory_xact_lock` por tenant ao calcular `prev_hash` → `event_hash` na inserção de `audit_events`.
- **Critérios de saída:** upload/cifra/decifra de `.pfx` de teste funcionando, bloqueio automático para certificado vencido testado, cadeia WORM íntegra sob concorrência, CRUDs de frota/motoristas/escala com testes de integração passando.
- **Critérios de aborto:** qualquer risco de exposição de `.pfx` ou senha em log/banco sem cifra, ou quebra de cadeia WORM não resolvida em 2 tentativas.
- **Orçamento de tentativas:** máx. 2 ciclos por falha.

---

### Fase 2 — Ingestão SERPRO e-Frotas (`< 1s`), Worker `SKIP LOCKED` e WireMock Fiel
- **Objetivo:** construir a espinha dorsal de captura de multas e CRLV-e com SLA `< 1s` garantido, 100% testável offline via simulador WireMock do SERPRO.
- **O que será feito:** endpoint `POST /v1/webhooks/serpro/efrotas` (valida HMAC/token, grava em `efrotas_webhook_inbox` com `ON CONFLICT (external_event_id) DO NOTHING`, retorna HTTP 200), worker `FOR UPDATE SKIP LOCKED` com backoff exponencial e `DEAD_LETTER`, mapeamento do contrato `packages/efrotas-contract` para `traffic_fines`, e stubs WireMock simulando eventos reais (nova autuação, atualização SNE, CRLV-e, rajada de 50 webhooks simultâneos).
- **O que NÃO será feito:** não chamar API real do SERPRO (ainda sem credenciais), não instalar Redis.
- **Suposição otimista:** rajada de 50 webhooks simultâneos responde com p99 `< 100 ms` e processa 100% sem duplicidade.
- **Suposição pessimista:** webhook chega para placa ainda não cadastrada ou com payload parcial/inesperado do SERPRO, travando o worker em loop infinito.
- **Ação:** testar explicitamente 4 cenários hostis: (1) evento duplicado 3x; (2) placa desconhecida; (3) assinatura HMAC inválida; (4) payload malformado.
- **Reação:** payload inesperado gera exceção não tratada e bloqueia a fila.
- **Contra-ação:** isolamento por item no worker (erro em 1 evento não aborta o lote); placa desconhecida cria alerta `UNMATCHED_PLATE` para o gestor sem perder o AIT; após 5 falhas move para `DEAD_LETTER` com payload bruto intacto.
- **Modos de falha prováveis:** endpoint HTTP fazendo trabalho pesado (ex.: chamada externa ou cálculo de relatório) antes de responder 200, estourando 1s.
- **Como detectar:** teste automatizado medindo latência p99 do endpoint sob carga concorrente (critério `< 200 ms`).
- **Como recuperar:** remover qualquer I/O síncrono fora do `INSERT` na inbox.
- **Critérios de saída:** p99 `< 200 ms` no webhook, idempotência 100% provada, DLQ e reprocessamento testados, zero dependência de Redis.
- **Critérios de aborto:** p99 acima de 500 ms em ambiente local ou perda silenciosa de evento.
- **Orçamento de tentativas:** máx. 2 ciclos por falha.

---

### Fase 3 — Diferenciais Competitivos (Fluxo Zero-App NIC, ROI Forense e Arestas SoftHam)
- **Objetivo:** implementar exatamente o que coloca o Frotas 360 à frente de Frota 162, MultaZero, Recursos de Trânsito, Sofit e FroX.
- **O que será feito:**
  1. **Fluxo Zero-App do Motorista (PWA):** geração de token assinado de uso controlado com expiração, tela mobile ultra-leve (`/m/:token`) exibindo dados da infração + 2 botões (*Assumir Indicação* / *Contestar com Motivo*), gravação de `driver_nomination_terms` (IP, User-Agent, timestamp NTP.br, hash SHA-256) e registro automático na trilha WORM + `audited_savings` (`NIC_AVOIDED_BY_NOMINATION`).
  2. **Adaptador de Notificação (WhatsApp/E-mail):** porta limpa `NotificationPort` com adaptador mock local (e adaptador Evolution/WhatsApp + SMTP pronto para credenciais na Fase 5).
  3. **Auto-sugestão de Condutor:** motor que busca primeiro na escala local (`vehicle_driver_assignments`) e expõe porta opcional read-only (`ExternalFleetEdgePort`) para consultar viagens do **TyresControl** ou MDF-e do **MeuDFe** quando habilitado para o tenant.
  4. **Motor Financeiro Honesto (`roi-engine.ts`) + Ranking:** endpoints de extrato forense (separando referência SNE de economia realmente auditada) e ranking de custo de infração por motorista e por placa.
- **O que NÃO será feito:** não criar app nativo Expo, não fazer escrita nos bancos do TyresControl ou MeuDFe, não cobrar pagamento PIX em lote.
- **Suposição otimista:** motorista completa o aceite em < 15 segundos no celular sem login e o extrato forense atualiza em tempo real.
- **Suposição pessimista:** link do WhatsApp vaza ou é aberto após o prazo de indicação, ou o motorista tenta clicar duas vezes.
- **Ação:** exigir confirmação dos últimos 4 dígitos do CPF (ou data de nascimento) no link PWA antes de gravar o termo, bloquear links expirados ou já assinados (idempotente) e registrar cada tentativa na trilha WORM.
- **Reação:** motorista contesta a indicação ("não estava dirigindo").
- **Contra-ação:** status da multa muda para `DRIVER_CONTESTED`, dispara alerta imediato na Fila de 72h do gestor com a justificativa e mantém o relógio NIC visível para reatribuição manual.
- **Modos de falha prováveis:** duplo clique gerando dois registros em `audited_savings` (dupla contagem de economia).
- **Como detectar:** teste de integração disparando 2 aceites simultâneos para o mesmo AIT e verificando exatamente 1 termo e 1 registro de economia.
- **Como recuperar:** constraint `UNIQUE (fine_id, event_type)` em `audited_savings` e `UNIQUE (fine_id)` em `driver_nomination_terms` aceitos.
- **Critérios de saída:** fluxo completo (webhook → sugestão de motorista → disparo mock WhatsApp → aceite PWA com validação de CPF → termo WORM + economia auditada + ranking) testado ponta a ponta.
- **Critérios de aborto:** qualquer possibilidade de dupla contagem no extrato financeiro ou aceite sem validação mínima de identidade do motorista.
- **Orçamento de tentativas:** máx. 2 ciclos por falha.

---

### Fase 4 — Portal Web Executivo + IRIS Fase A (Conhecimento)
- **Objetivo:** entregar a interface executiva polida para gestores/diretores financeiros e ligar a **IRIS Fase A** (conhecimento puro via Corpus, sem acesso a banco).
- **O que será feito:**
  - Portal React/Next.js com: **Torre de Controle 360°**, **Fila de Urgência 72h** (SNE vencendo, NIC sem condutor, CNH/CRLV-e/A1 vencendo), **Extrato Forense de Economia Auditada**, **Ranking de Custo por Motorista/Placa**, gestão de frota/motoristas/cofre A1 e telas PWA do motorista.
  - **IRIS Fase A (`PLY-006`):** rota `/api/iris/ask` somente conhecimento (`tools: []`), carregando `contexto.md` + `CODEX-DA-IRIS.md` em modo fallback de disco (health reportando `mode: "disk"` até existir chave RO no Storin — conforme `PLY-006`).
- **O que NÃO será feito:** não ligar IRIS Fase B (leitura de banco exige War Game específico posterior), não copiar `.env` de outro produto.
- **Suposição otimista:** gestor entende em 30 segundos o que vence hoje e quanto já foi salvo de verdade.
- **Suposição pessimista:** interface sobrecarregada de termos técnicos (RENAVE/WORM) afasta o gestor operacional, ou a IRIS inventa dados da frota na Fase A.
- **Ação:** linguagem 100% orientada a reais e prazos na UI; prompt da IRIS Fase A travado com a doutrina `CODEX-DA-IRIS.md` (se perguntarem número da frota na Fase A, ela informa claramente que ainda está em modo Conhecimento e indica a tela exata do painel).
- **Reação:** usuário pergunta *"quantas multas eu tenho?"* para a IRIS Fase A.
- **Contra-ação:** resposta honesta guiando para a Torre de Controle sem chutar nenhum número.
- **Modos de falha prováveis:** vazamento de erro técnico cru na UI; CORS ou token JWT expirado travando a sessão sem aviso claro.
- **Como detectar:** testes manuais/E2E de login, expiração de sessão, navegação completa e perguntas de fronteira para a IRIS Fase A.
- **Como recuperar:** interceptor HTTP padronizado e testes de fronteira no endpoint `/api/iris/ask`.
- **Critérios de saída:** todas as telas da Fase 1 operando contra o backend PostgreSQL real, build de produção limpo (`typecheck` + `build` + testes verdes), IRIS Fase A respondendo corretamente sobre regras SNE/NIC/CRLV-e e recusando inventar números.
- **Critérios de aborto:** falha de build ou IRIS Fase A alucinando dados de cliente.
- **Orçamento de tentativas:** máx. 2 ciclos por falha.

---

### Fase 5 — Cutover de Homologação SERPRO, Deploy Hostinger/Nuvion e Piloto Real (3–5 Frotas)
- **Objetivo:** trocar o WireMock pelas credenciais reais do SERPRO e-Frotas, validar com e-CNPJ A1 real em homologação e subir o piloto com 3 a 5 frotas da base SoftHam.
- **O que será feito:** solicitar ao Hamilton o pacote de credenciais do `ledger.md` (entrega por canal opaco — emenda §5 `PLY-006`), provisionar `basefrotas` + registros no porteiro `salesmasters_master.empresas` em Hostinger/Nuvion, validar handshake mTLS/OAuth e webhook real `< 1s` em homologação SERPRO, ativar envio real WhatsApp/SMTP e acompanhar os primeiros 30 dias com 3 a 5 frotas piloto.
- **O que NÃO será feito:** não abrir venda em massa antes de validar o recebimento real de webhooks `< 1s` e economia medida nos pilotos.
- **Suposição otimista:** payload real de homologação SERPRO casa 100% com `packages/efrotas-contract` e os pilotos validam ROI > 1,5x no 1º mês.
- **Suposição pessimista:** campo ou formato de data/assinatura do webhook real do SERPRO diverge da documentação pública, ou o tempo de resposta em Hostinger/Nuvion sofre latência de TLS.
- **Ação:** rodar primeiro em homologação SERPRO com log estruturado (sem segredos) do payload bruto na `efrotas_webhook_inbox` para inspecionar o formato real antes de ativar produção.
- **Reação:** divergência de schema no payload real do SERPRO.
- **Contra-ação:** atualizar apenas o parser em `packages/efrotas-contract` + adicionar fixture real anonimizada nos testes automatizados, sem perder nenhum evento (já salvo bruto na inbox).
- **Modos de falha prováveis:** `bloqueio_ativo` no porteiro travando login do piloto (`E3` cicatriz do TyresControl); deriva de relógio NTP no servidor.
- **Como detectar:** checklist de smoke test pós-deploy (login no porteiro, `/health` NTP < 500 ms, envio de webhook de teste, envio de WhatsApp de teste).
- **Como recuperar:** rollback imediato da versão anterior no servidor e correção cirúrgica.
- **Critérios de saída:** 3 a 5 clientes piloto ativos recebendo eventos reais `< 1s`, pelo menos 1 fluxo completo de indicação NIC via PWA validado em campo e extrato forense conferido pelo cliente.
- **Critérios de aborto:** indisponibilidade recorrente de webhook `>= 1s` ou qualquer anomalia de isolamento entre tenants.
- **Orçamento de tentativas:** máx. 2 ciclos por falha antes de escalar ao Hamilton.

---

## 5. Tabela Mestra de Riscos (`R-01` a `R-18`)

| Código | Descrição do Risco | Prob. | Impacto | Como Detectar | Como Recuperar | Quando Parar | Quem Decide |
|---|---|---|---|---|---|---|---|
| `R-01` | Vazamento de `search_path` no pool `pg` entre tenants | Média | Crítico | Teste de concorrência com 2 tenants e pool pequeno | Usar exclusivamente `SET LOCAL search_path` dentro de transação `withTenantSchema` | Qualquer leitura cruzada | Gerente / Hamilton |
| `R-02` | `bloqueio_ativo` ou `status != 'ATIVO'` no porteiro travar login do piloto (`E3`) | Alta | Alto | Smoke test de login após provisionar tenant | Conferir e liberar registro em `salesmasters_master.empresas` | Login falhando sem erro claro | Gerente |
| `R-03` | Webhook SERPRO responder `>= 1s` (reenvio só às 23h) | Média | Crítico | Métrica de latência p99 do endpoint `/v1/webhooks/serpro/efrotas` | Garantir apenas validação + `INSERT` na inbox síncrono | p99 > 300 ms | Gerente |
| `R-04` | Payload real de homologação SERPRO divergir da doc pública | Alta | Alto | Inspeção do `payload_json` bruto salvo na inbox em homologação | Ajustar parser + gravar fixture de regressão + reprocessar inbox | Parser rejeitando eventos reais | Gerente |
| `R-05` | Certificado `.pfx` ICP-Brasil antigo falhar no OpenSSL 3 do Node 22 | Alta | Alto | Teste com `.pfx` real/gerado com RC2/3DES | Usar `node-forge` (JS puro) para leitura PKCS#12 | Erro `unsupported` no parse | Gerente |
| `R-06` | `VAULT_MASTER_KEY_HEX` ausente ou fraca em produção | Baixa | Crítico | Validação fail-closed no boot do servidor | Abortar boot imediatamente se ausente ou `< 32 bytes` | Servidor subir sem chave válida | Gerente / Hamilton |
| `R-07` | Operação externa disparada com e-CNPJ A1 vencido (Art. 30 Res. 1.026) | Baixa | Crítico | Gate obrigatório checando `valid_to > now_ntp()` antes de toda chamada | Bloquear operação + disparar alerta 60/30/15/7/1d | Qualquer chamada passar vencida | Gerente |
| `R-08` | Dupla contagem de economia no extrato forense (cliques duplos / retries) | Média | Alto | Constraint `UNIQUE` + teste de concorrência | `UNIQUE (fine_id, event_type)` em `audited_savings` | Divergência no extrato | Gerente |
| `R-09` | Fraude ou repúdio no link PWA de indicação de condutor (NIC) | Média | Alto | Exigir últimos 4 dígitos do CPF + gravar IP, User-Agent, NTP.br e hash SHA-256 | Permitir contestação formal e revisão do gestor antes do protocolo | Dúvida jurídica no DETRAN estadual | Hamilton |
| `R-10` | Bloqueio ou queda da API de WhatsApp (Evolution / Meta) | Média | Médio | Healthcheck de envio + fila de retry na tabela de notificações | Fallback automático para e-mail + alerta na Fila de 72h do gestor | > 3 falhas consecutivas de envio | Gerente |
| `R-11` | Deriva de relógio > 500 ms frente ao NTP.br (`a.st1.ntp.br`) | Baixa | Médio | Checagem periódica no `/health` | Ajustar NTP do servidor Hostinger/Nuvion | Deriva > 500 ms persistente | Gerente / Infra |
| `R-12` | Quebra da cadeia hash WORM (`prev_hash`) sob escrita concorrente | Média | Alto | Verificador de integridade da cadeia nos testes de carga | `pg_advisory_xact_lock` por tenant na escrita de `audit_events` | Qualquer hash inválido | Gerente |
| `R-13` | Chave RO do `iris-corpus` no Storin ainda bloqueada no provedor (`E2` em `PLY-006`) | Alta | Baixo | `/health` da IRIS reportando `mode: "disk"` | Operar IRIS Fase A via fallback de disco sem copiar chave de escrita | Tentativa de usar chave de escrita | Hamilton |
| `R-14` | IRIS Fase A inventar números da frota do cliente | Média | Alto | Testes de fronteira perguntando contagens/valores na Fase A | Travar prompt com `CODEX-DA-IRIS.md` + `tools: []` | Qualquer número inventado | Gerente |
| `R-15` | Atraso na liberação de credenciais SERPRO e-Frotas | Alta | Médio | Acompanhamento no `ledger.md` | Avançar 100% das Fases 0–4 com WireMock; cutover só na Fase 5 | Fase 4 concluída sem credencial | Hamilton |
| `R-16` | Escopo inflar para RENAVE/NF-e/App Nativo antes do piloto pago | Média | Alto | Revisão de PR/fase contra a seção "O que NÃO será feito" | Congelar Fase 2 até Gate de 3–5 pilotos pagantes | Qualquer feature fora da Fase 1 | Hamilton |
| `R-17` | Vazamento de segredo em Git, log ou chat | Baixa | Crítico | `.gitignore` + revisão `git diff --cached` + cano opaco (`PLY-006` §5) | Revogar e rotacionar chave imediatamente | Qualquer segredo exposto | Hamilton |
| `R-18` | Executor entrar em loop de refatoração ou quebrar testes existentes | Média | Médio | Orçamento de máx. 2 tentativas + rodar `node --test` após cada bloco | Parar, registrar no `ledger.md` e escalar para revisão | 2 falhas seguidas no mesmo passo | Gerente |

---

## 6. Unknown Unknowns (Mapa de Incerteza)

- **Known Knowns (sabemos que sabemos):** regras CONTRAN 1.026/1.027/1.032/2026 (`E2`), SLA `< 1s` do webhook e-Frotas (`E2`), padrão *schema-per-tenant* + porteiro da SoftHam (`E3`/`E4`), concorrentes existentes (`E2`), e que TyresControl/MeuDFe já rodam em produção (`E3`).
- **Known Unknowns (sabemos que não sabemos ainda):** formato exato byte-a-byte dos payloads de webhook em homologação SERPRO; tempo real de aprovação do credenciamento SERPRO/Credencia; qual provedor WhatsApp (Evolution já usado na casa vs. Meta Cloud API) o Hamilton prefere para o piloto.
- **Unknown Knowns (conhecimento tácito da casa que precisamos respeitar):** cicatrizes do RepOne/TyresControl/MeuDFe (como `bloqueio_ativo` no porteiro, chave RO do Storin bloqueada no provedor e proibição de `SET search_path` fora de transação).
- **Unknown Unknowns (pontos cegos prováveis a vigiar):** exigências específicas de alguns DETRANs estaduais sobre o formato do termo digital de indicação de condutor (alguns aceitam aceite eletrônico simples + CNH anexa, outros exigem protocolo específico no portal SNE/CDT); tarifas ou limites de rate-limit não documentados na homologação do e-Frotas.

---

## 7. Armadilhas de Ferramentas e APIs

1. **SERPRO e-Frotas:** exige mTLS/certificado válido e resposta `< 1s`; reenvio apenas às 23h. Nunca fazer download de PDF ou disparo de WhatsApp na thread HTTP do webhook.
2. **PostgreSQL + `pg` Pool:** `SET search_path` (sem `LOCAL`) contamina a conexão para o próximo tenant. **Regra absoluta:** sempre `BEGIN` → `SET LOCAL search_path TO <tenant>, public` → queries → `COMMIT`/`ROLLBACK`.
3. **Node 22 + OpenSSL 3:** certificados A1 antigos podem usar cifras legadas (RC2-40-CBC) recusadas pelo OpenSSL 3 padrão; usar `node-forge` para parsing PKCS#12 evita quebra em produção.
4. **Windows PowerShell 5.1 (estação local):** não usar `&&`/`||` em comandos de automação; sempre usar `;` e checar `$LASTEXITCODE`.
5. **Corpus / Storin (`PLY-006`):** não copiar `.env` de outro produto (evita vazar chave de escrita do Corpus); Fase A sobe em fallback de disco até existir chave RO dedicada.

---

## 8. Instruções para Executor Frio e Comandos Prontos

Qualquer agente executando uma fase futura deve:
1. Ler este `war-game-v1.md`, `ledger.md` e `success.md` antes de editar qualquer arquivo.
2. Executar **apenas a fase autorizada**, respeitando estritamente "O que NÃO será feito".
3. Rodar os testes existentes + os novos testes da fase ao final.
4. Nunca fazer `git commit`, `git push` ou deploy sem o "pode" explícito do Hamilton.
5. Se falhar 2 vezes no mesmo ponto, **parar**, registrar o sinal de erro no `ledger.md` e pedir revisão.

### Comandos Prontos
- **Iniciar Fase 0:** *"Leia `project-war-game/war-games/war-game-v1.md`, `ledger.md` e `success.md`. Não replaneje. Execute somente a Fase 0. Não avance sem autorização. Se encontrar falha, consulte a Tabela Mestra de Riscos antes de improvisar. Pare ao final e entregue relatório curto."*
- **Próxima Fase:** *"Execute somente a próxima fase aprovada no `war-game-v1.md`. Não pule critérios de saída. Não altere ADRs sem aprovação. Pare ao final."*
- **Travamento:** *"A execução travou. Consulte `war-game-v1.md`, Tabela Mestra de Riscos e `ledger.md`. Explique: qual risco ocorreu, qual sinal apareceu, qual contra-ação recomenda e se devemos continuar, abortar ou revisar."*
- **Auditoria:** *"Audite o `war-game-v1.md` sem reescrever tudo. Aponte riscos faltantes, critérios fracos ou pontos de loop e proponha ajustes pontuais."*

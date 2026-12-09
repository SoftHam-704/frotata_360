# WAR-GAME v3 — Cadastro da Empresa e Seletor de Nicho de Mercado

> Plano executável gerado pelo estrategista (modelo forte, esforço alto). O executor lê ESTE arquivo, não replaneja, executa **uma fase por vez** e para ao final de cada uma.
> Versão: `war-game-v3-cadastro-empresa-e-nichos` (2026-12-09). `war-game-v1.md` e `war-game-v2-dual-profile-renave.md` preservados intactos.
> Contexto e diagnóstico completos: [RELATORIO-GERENTE-v3.md](../RELATORIO-GERENTE-v3.md). Decisões e pendências: [ledger-v3-nichos.md](../ledger-v3-nichos.md). Critérios de pronto: [success-v3-nichos.md](../success-v3-nichos.md).

## Preâmbulo

Frase de controle: **"Não execute ainda. Primeiro simule como este projeto pode falhar."**
Este plano assume que **cada fase pode falhar**. Durante a Metade 1 (este documento), nenhum arquivo de produção, banco, migration ou deploy foi alterado.

Relação com o v2: as fases R0 a R5 do v2 planejavam o perfil duplo. Parte foi construída por outro caminho (tabela `company_settings` em vez de coluna em `empresa`; checagem inline em vez de middleware). O v3 **não refaz** o v2: parte do código como está hoje.

---

## 1. Contexto

O **SoftHam Frotas 360** é um SaaS multiempresa em TypeScript: API Node 22 sem framework (`apps/api`), portal React + Vite + Tailwind (`apps/web`), PostgreSQL 16 na SaveInCloud (banco `renave`, schema único `frotas`), com isolamento por empresa via RLS + FORCE (ADR-006 revisão 3).

Hoje o sistema tem dois perfis reais (`FROTA`, `GARAGEM_RENAVE`) e um combinado (`HIBRIDO`), guardados em `frotas.company_settings.business_profile`. A tela de Configurações tem 6 campos e só troca o menu. Não existe cadastro da empresa usuária: `frotas.empresa` guarda CNPJ e razão social. O certificado digital fica em outra tela.

A direção avaliou a tela como vaga e pediu um formulário de Configurações da Empresa com cadastro, certificado digital e um seletor de nicho que governe o sistema para garagens de revenda, concessionárias e frotas de caminhões.

## 2. Objetivo

Entregar o formulário **Configurações da Empresa** em cinco abas (Empresa, Endereço e contatos, Certificado digital, Nicho de mercado, Parâmetros do nicho), em que o nicho determina seis coisas verificáveis: módulos visíveis, tela inicial, rotas liberadas no servidor, CNAE aceito, lista de pré-requisitos e vocabulário.

Sucesso é: três empresas de demonstração, uma por nicho, cada uma vendo só o que é seu, com regressão zero no que já funciona.

## 3. Público

- **Usuário final:** administrador de uma garagem, concessionária ou transportadora. Não é técnico. Preenche o cadastro uma vez e volta para renovar o certificado.
- **Quem decide:** direção (aprova as decisões `D-*`) e gerência de projeto (acompanha as fases).
- **Quem executa:** subagente `executor` (Sonnet), frio, uma fase por vez. Varredura no `batedor` (Haiku). Especificação de schema no `arquiteto` e auditoria no `revisor` (modelo forte).

## 4. Stack

- **Backend:** Node.js 22 + TypeScript executado direto (`node apps/api/src/main.ts`), `pg` com SQL explícito, papel `frotas_app` sem privilégio.
- **Banco:** PostgreSQL 16.11, SaveInCloud, banco `renave`, schema `frotas`. Porteiro em banco separado e compartilhado: `salesmasters_master.public.empresas`.
- **Frontend:** React + Vite + Tailwind v4. Sem roteador; navegação por estado em `App.tsx`. Componentes de formulário em `apps/web/src/components/crud/CrudFormSection.tsx`.
- **Testes:** `node --test`, lista fixa no `package.json`. Sem framework de teste de frontend.
- **Consulta de CNPJ e CEP:** `[INDEFINIDO — D-19]`.
- **Executor de migrations:** `[INDEFINIDO — D-23]`. Não existe para `001_frotas` em diante.
- **Emissor de NF-e:** `[INDEFINIDO — D-10 do v2]`.

## 5. Restrições

1. **Mudança só aditiva.** Proibido `DROP`, `RENAME` ou alteração de tipo em tabela ou coluna existente.
2. **Regressão zero.** Todos os testes existentes continuam verdes, incluindo `fase15` e `fase16`.
3. **Compatibilidade.** `business_profile` e o corpo atual de `PUT /api/v1/settings/company` continuam funcionando.
4. **Segredos em cano opaco (PLY-006 §5).** Nunca ler `.env`, nunca imprimir chave ou senha. A senha do certificado e o conteúdo do `.pfx` não entram em log, em resposta de erro nem na trilha WORM.
5. **Nada de `git commit`, `push`, deploy ou migration no banco da nuvem sem "pode" explícito da direção.**
6. **Porteiro intocado.** Nenhuma escrita em `salesmasters_master`.
7. **Honestidade de produto.** Nenhum texto de tela promete zero-quilômetro, consignação, NF-e ou integração real com integradora.
8. **Sem dependência nova** sem decisão registrada. A casa tem utilitários próprios de máscara e validação.

## 6. O que NÃO pode acontecer

- Perder o trabalho não commitado do módulo Garagem.
- Um operador conseguir trocar o nicho, o certificado ou criar um administrador.
- Uma empresa ler ou gravar dado cadastral de outra.
- Trocar o nicho e o usuário concluir que perdeu os veículos em estoque.
- O sistema aceitar certificado de outro CNPJ.
- O executor construir zero-quilômetro, consignação ou CRUD de filiais "aproveitando a viagem".
- Um nicho entrar no catálogo sem mudar nada de concreto.
- Uma migration rodar no banco da nuvem sem reversão escrita e testada.

## 7. Caminho crítico

```text
[GATE HUMANO: D-13 a D-24 aprovadas; D-22 com "pode" para commit e tag]
  → N0 (baseline protegida, rede de testes fechada, estado do banco conhecido)
    → N1 (papéis no servidor)
      → N2 (migration 010 aditiva + reversão + teste em PostgreSQL real)
        → N3 (catálogo de nichos e validações puras)
          → N4 (API de cadastro, nichos e prontidão)
            → N5 (formulário em 5 abas e menu derivado)
              → N6 (migração das empresas, 3 demos, onboarding)
                → N7 (auditoria adversarial + verificação visual + docs)
                  → [GATE HUMANO FINAL: "pode" para deploy]
```

N3 não depende de N2 e pode ser feita antes, se a ordem ajudar. Todas as outras são sequenciais.

---

## 8. Fases

### Fase N0 — Baseline protegida e rede de testes fechada

- **Objetivo:** conhecer e congelar o estado atual antes de qualquer mudança.
- **O que será feito:**
  - Rodar `tsc --noEmit` e o build do portal com o trabalho não commitado. Registrar o resultado.
  - Rodar a suíte completa, incluindo `fase15` e `fase16`, e registrar a contagem real.
  - Acrescentar `fase15-company-settings-boot.test.mjs` e `fase16-renave-dealer-bloco1.test.mjs` à lista do script `test` no `package.json`.
  - Com "pode" (D-22): commit do estado atual e tag `v1.1-baseline-pre-nichos`.
  - Consultas somente leitura no banco `renave`, pela direção ou com credencial entregue pelo cano opaco: versões em `public.schema_migrations`; empresas sem linha em `legal_entities`; grants de `frotas_app` em `empresa` e `legal_entities`.
  - Reproduzir o achado A-03 (`clientIp` em `server.ts:561`) e registrar se é defeito real.
- **O que NÃO será feito:** nenhuma correção de código além da linha do `package.json`. Nenhuma escrita no banco.
- **Suposição otimista:** tudo compila, 89 testes passam, o banco está na migration 009 e toda empresa tem estabelecimento.
- **Suposição pessimista:** o trabalho não commitado não compila; algum teste por texto quebrou com a refatoração do `App.tsx`; o banco está atrás do repositório.
- **Ação:** rodar, medir, registrar, proteger.
- **Reação:** falha de `tsc`; teste vermelho; `EPERM` no build em `S:\`; migration ausente no banco.
- **Contra-ação:** registrar a falha como achado e **parar**. Corrigir é outra fase, com autorização. Para o `EPERM`, usar `--emptyOutDir=false`.
- **Modos de falha prováveis:** commitar `.env` ou segredo; commitar código que não compila como "versão boa"; consulta no banco com papel errado.
- **Como detectar:** `git diff --cached --stat` e busca por `.env`, `.pfx`, `password` antes do commit; saída do `tsc`.
- **Como recuperar:** o commit ainda não foi enviado; `git reset --soft` desfaz sem perder arquivos.
- **Critérios de saída:** relatório em `outputs/fases/N0.md` com contagem real de testes, resultado de `tsc` e build, estado do banco e hash da tag. Ledger atualizado em B-V3-01, B-V3-02 e B-V3-09.
- **Critérios de aborto:** `tsc` ou build falham; qualquer teste vermelho; segredo no índice do git; banco em estado diferente do repositório.
- **Orçamento:** tokens 40k · chamadas 20 · tempo 25 min · tentativas 2.
- **Despacho:**
  ```yaml
  o_que: baseline, testes na lista, conferência de banco e build
  pior_passo: commit do trabalho não commitado sem levar segredo nem código quebrado
  modelo: sonnet (executor); haiku (batedor) para as consultas e contagens
  esforco: medium
  risco: perder ou sujar a única cópia de ~3.300 linhas de trabalho
  ```

### Fase N1 — Papéis no servidor

- **Objetivo:** fechar a falha em que só uma rota confere o papel do usuário (achado A-01), antes de concentrar poderes no formulário novo.
- **O que será feito:**
  - Criar um helper único de autorização por papel, em arquivo próprio de `apps/api/src/infra/`.
  - Aplicar conforme a matriz aprovada em D-18 nas rotas: envio e revogação de certificado, CRUD de usuários, `PUT /renave-dealer/uf-fees`, `PUT /alerts/config`, `PUT /settings/company`.
  - Impedir que um não administrador crie ou promova administrador.
  - Corrigir A-03 se a N0 confirmou.
  - Corrigir A-08: `getCompanySettingsPg` distingue "sem linha" (devolve padrão) de "erro" (propaga).
  - Suíte nova `fase17-authz-roles.test.mjs`, com um caso negativo por rota e por papel.
- **O que NÃO será feito:** novos papéis; tela de permissões; mudança no login ou no JWT.
- **Suposição otimista:** dez pontos de edição pequenos e uma suíte de testes.
- **Suposição pessimista:** alguma tela do portal depende de operador chamar rota de administrador; algum teste antigo usa operador para criar usuário.
- **Ação:** helper + aplicação cirúrgica por rota, sem substituições amplas em `server.ts`.
- **Reação:** teste antigo passa a receber 403; tela mostra erro genérico.
- **Contra-ação:** ajustar o teste antigo para usar administrador só se o cenário era de administrador; caso contrário, registrar no ledger e parar. Mensagem de 403 em português claro.
- **Modos de falha prováveis:** esquecer uma rota; edição ampla em `server.ts` trocar o bloco errado (cicatriz da Fase 14); deixar a empresa sem nenhum administrador ao rebaixar o último.
- **Como detectar:** teste que percorre a lista de rotas sensíveis com token de operador e exige 403 em todas; `git diff` restrito às linhas previstas.
- **Como recuperar:** reverter o commit da fase; a tag da N0 é o ponto de retorno.
- **Critérios de saída:** `fase17` verde; suíte completa verde; `tsc --noEmit` limpo; auditoria do `revisor` sem achado crítico.
- **Critérios de aborto:** qualquer rota sensível responder 200 a operador após 2 tentativas; quebra em teste antigo sem explicação.
- **Orçamento:** tokens 60k · chamadas 25 · tempo 35 min · tentativas 2.
- **Despacho:**
  ```yaml
  o_que: autorização por papel nas rotas sensíveis
  pior_passo: cobrir todas as rotas sem edição ampla em server.ts (2.118 linhas)
  modelo: sonnet (executor); opus (revisor) na auditoria
  esforco: high
  risco: escalada de privilégio em produção, incluindo o certificado da empresa
  ```

### Fase N2 — Schema: migration 010 aditiva

- **Objetivo:** dar lugar no banco ao cadastro e aos nichos, sem tocar no que existe.
- **O que será feito:**
  - `arquiteto` escreve a especificação do DDL conforme D-13 e D-14: colunas opcionais em `frotas.legal_entities` (cadastro, endereço, contatos, responsável, Credencia, marcas, marcação de principal com índice único parcial por empresa); em `frotas.company_settings`, lista de nichos, nicho principal e restrição que amarra `business_profile` aos nichos.
  - `executor` escreve `database/migrations/010_frotas_company_profile_niches.sql`, idempotente, com preenchimento inicial: nichos derivados do `business_profile` atual; estabelecimento principal marcado.
  - Escrever a reversão correspondente em arquivo separado.
  - Conforme D-23: executor de migrations com registro em `public.schema_migrations`.
  - Primeiro teste contra PostgreSQL real (Docker local, `pnpm db:up`): aplica 000 a 010, confere `relrowsecurity` e `relforcerowsecurity` em todas as tabelas de `frotas`, isola duas empresas, aplica e desfaz a 010.
- **O que NÃO será feito:** aplicar no banco da nuvem (isso é ato da direção, com "pode"); criar tabela nova sem decisão; apagar `dealer_cnae_principal` ou `dealer_uf`.
- **Suposição otimista:** as colunas entram, o preenchimento inicial cobre todas as linhas, o teste em Docker passa.
- **Suposição pessimista:** existe empresa sem `legal_entities`; existe CNPJ duplicado entre estabelecimentos; o Docker local não sobe na máquina.
- **Ação:** especificar, escrever, testar em banco local, entregar a migration e a reversão para aplicação humana.
- **Reação:** a restrição de consistência rejeita linha existente; o índice único parcial falha por duas linhas marcadas; `frotas_app` sem permissão de `UPDATE` em `legal_entities`.
- **Contra-ação:** o preenchimento inicial roda **antes** de criar as restrições; empresa sem estabelecimento recebe um criado a partir de `frotas.empresa` com UF marcada como pendente, nunca inventada; grants explícitos na própria migration.
- **Modos de falha prováveis:** coluna `NOT NULL` sem padrão travando a tabela; restrição criada antes do preenchimento; esquecer `FORCE` se houver tabela nova; inventar UF para satisfazer o `NOT NULL` existente.
- **Como detectar:** teste em PostgreSQL real; consulta em `pg_class`; contagem de linhas antes e depois.
- **Como recuperar:** arquivo de reversão testado; como tudo é aditivo, a aplicação antiga continua funcionando com as colunas novas presentes.
- **Critérios de saída:** migration e reversão no repositório; teste em PostgreSQL real verde; suíte completa verde; auditoria do `revisor` sem achado crítico; instrução de aplicação em uma página para a direção.
- **Critérios de aborto:** qualquer alteração destrutiva necessária; a N0 mostrou banco da nuvem divergente do repositório e isso não foi resolvido; impossibilidade de testar em banco real.
- **Orçamento:** tokens 80k · chamadas 30 · tempo 45 min · tentativas 2.
- **Despacho:**
  ```yaml
  o_que: especificação e migration 010 com reversão e teste em banco real
  pior_passo: preenchimento inicial em empresas sem estabelecimento, sem inventar dado
  modelo: opus (arquiteto) na especificação; sonnet (executor) na escrita; opus (revisor) na auditoria
  esforco: high
  risco: schema em banco de nuvem compartilhado; isolamento entre empresas
  ```

### Fase N3 — Catálogo de nichos e validações

- **Objetivo:** ter uma única fonte, em código puro e testado, do que cada nicho significa.
- **O que será feito**, em `packages/shared-domain/src/`:
  - Catálogo tipado: para cada nicho, rótulo, descrição, módulos, tela inicial, CNAEs principais aceitos, pré-requisitos e vocabulário.
  - Catálogo de módulos: identificador, itens de menu e prefixos de rota.
  - `deriveBusinessProfile(nichos)`: comércio → `GARAGEM_RENAVE`; frota → `FROTA`; ambos → `HIBRIDO`.
  - `resolveEnabledModules(nichos)` e `resolveHomeView(nichoPrincipal)`.
  - `evaluateReadiness(nichos, cadastro, certificado)`: lista de pré-requisitos com situação e motivo.
  - Validação de CNPJ e CPF com dígito verificador; validação de CNAE por nicho, recusando secundário e o código `7490-1/04`, com a exceção ITE.
  - Testes unitários para cada função, com casos negativos.
- **O que NÃO será feito:** acesso a banco ou rede; alteração de `uf-capabilities.ts` além de reutilizar os conjuntos existentes.
- **Suposição otimista:** funções pequenas, testes diretos.
- **Suposição pessimista:** a lista de CNAEs por nicho não está confirmada (B-V3-03) e o executor inventa uma.
- **Ação:** escrever o catálogo com a lista temporária já existente em `uf-capabilities.ts`, marcada como provisória e com data.
- **Reação:** dúvida sobre a qual nicho pertence um CNAE.
- **Contra-ação:** não decidir; deixar o CNAE no conjunto mais amplo de comércio, registrar no ledger e seguir.
- **Modos de falha prováveis:** um nicho ficar idêntico a outro nos seis pontos; rótulos escritos fora do catálogo; listas de CNAE fixas em mais de um lugar.
- **Como detectar:** teste que falha se dois nichos tiverem os seis pontos iguais; busca por códigos de CNAE fora do pacote de domínio.
- **Como recuperar:** fase sem efeito colateral; basta corrigir e rodar os testes.
- **Critérios de saída:** testes unitários verdes; teste de "nicho decorativo" verde; nenhum código de CNAE fora de `shared-domain`.
- **Critérios de aborto:** necessidade de decidir regra regulatória não registrada.
- **Orçamento:** tokens 50k · chamadas 20 · tempo 30 min · tentativas 2.
- **Despacho:**
  ```yaml
  o_que: catálogo de nichos e módulos, derivações e validações puras
  pior_passo: regra de CNAE por nicho sem fonte primária confirmada
  modelo: sonnet (executor)
  esforco: medium
  risco: aceitar CNAE inválido e a loja ter a adesão ao RENAVE recusada
  ```

### Fase N4 — API de cadastro, nichos e prontidão

- **Objetivo:** expor o cadastro e os nichos com as regras aplicadas no servidor, não só na tela.
- **O que será feito:**
  - Módulo próprio em `apps/api/src/infra/` (leitura e gravação do estabelecimento principal e dos nichos), com um único despachante chamado por `server.ts`.
  - `GET /api/v1/settings/company` passa a devolver também cadastro, nichos, módulos habilitados, tela inicial e prontidão. Os campos antigos permanecem.
  - `PUT /api/v1/settings/company` aceita o corpo novo e continua aceitando o antigo (só `businessProfile`), convertendo-o em nichos.
  - Guarda por módulo substitui a checagem inline de `/renave-dealer/*`.
  - Troca de nicho conforme D-21: prévia de impacto em rota de leitura; bloqueio com operação RENAVE pendente; nada é apagado.
  - `dealer_cnae_principal` e `dealer_uf` passam a ser lidos do estabelecimento principal.
  - Evento WORM a cada alteração, com os nomes dos campos alterados e sem CPF, senha ou conteúdo de certificado.
  - No envio de certificado: conferir que o CNPJ do certificado é o do estabelecimento; tratar `subjectCnpjOverride` conforme B-V3-08.
  - Suíte `fase18-company-profile-niches.test.mjs`: compatibilidade do corpo antigo, isolamento entre duas empresas, 403 por papel, 403 por módulo, CNAE por nicho, bloqueio de troca com pendência.
- **O que NÃO será feito:** consulta externa de CNPJ no servidor sem D-19 aprovada; CRUD de filiais; mudança no JWT.
- **Suposição otimista:** a `fase15` e a `fase16` passam sem alteração.
- **Suposição pessimista:** o modo local em memória (`fallbackCompanySettings`) diverge do modo PostgreSQL e os testes, que rodam no modo local, não pegam o defeito real.
- **Ação:** implementar no módulo novo, manter os dois modos coerentes, testar no local e no PostgreSQL real da N2.
- **Reação:** `PUT` com identificador de estabelecimento de outra empresa; corpo antigo sem nichos; nicho de comércio sem CNAE.
- **Contra-ação:** o identificador do estabelecimento nunca vem do cliente, é resolvido no servidor a partir do token; corpo antigo é convertido; nicho de comércio sem CNAE salva, mas fica "não pronto" na prontidão, com o motivo.
- **Modos de falha prováveis:** nichos e `business_profile` divergirem; senha de certificado em log de erro; resposta diferente entre modo local e PostgreSQL.
- **Como detectar:** restrição no banco (N2); teste que procura a senha de teste em toda saída de log; a mesma suíte rodando nos dois modos.
- **Como recuperar:** reverter o commit da fase; o schema da N2 é compatível com a API antiga.
- **Critérios de saída:** `fase15`, `fase16`, `fase17`, `fase18` e demais verdes; `tsc --noEmit` limpo; auditoria do `revisor` sem achado crítico.
- **Critérios de aborto:** qualquer leitura ou gravação cruzada entre empresas; quebra do corpo antigo; segredo em log.
- **Orçamento:** tokens 90k · chamadas 35 · tempo 50 min · tentativas 2.
- **Despacho:**
  ```yaml
  o_que: API de cadastro, nichos, prontidão e guarda por módulo
  pior_passo: manter compatibilidade do corpo antigo e coerência entre modo local e PostgreSQL
  modelo: sonnet (executor); opus (revisor) na auditoria
  esforco: high
  risco: vazamento entre empresas e guarda de módulo liberando rota errada
  ```

### Fase N5 — Formulário em cinco abas e menu derivado

- **Objetivo:** substituir a tela atual pelo formulário completo, usando o padrão visual da casa.
- **O que será feito:**
  - Novo componente de Configurações em abas, com `CrudFormSection`, `CrudField`, `CrudInput`, `CrudSelect`, `CrudSwitch` e as máscaras existentes. Máscara de CEP e busca conforme D-19.
  - Aba Certificado reaproveitando a lógica de `CertificateVaultView`; o item de menu "Cofre e-CNPJ A1" passa a abrir essa aba (D-16).
  - Aba Nicho com seleção múltipla, nicho principal e prévia do que muda antes de salvar.
  - Barra de prontidão no topo.
  - Menu do desktop **e a gaveta do celular** derivados do catálogo da N3; remover as quatro cópias da regra de tela inicial em `App.tsx`.
  - Carga inicial condicionada aos módulos: garagem não carrega o resumo de frota.
  - Selo visível de "homologação" nas telas de garagem enquanto os protocolos RENAVE forem simulados (achado A-11).
  - Para não administrador: tudo em leitura, com aviso.
- **O que NÃO será feito:** redesenho de outras telas; troca de roteador; refatoração geral de `App.tsx`; biblioteca nova de formulário.
- **Suposição otimista:** o formulário reaproveita componentes e os testes por texto continuam passando.
- **Suposição pessimista:** os testes que leem `App.tsx` como texto quebram com a remoção das cópias da regra; `EPERM` no build.
- **Ação:** construir o componente novo ao lado do antigo, trocar a importação no fim, manter o antigo até a N7.
- **Reação:** teste por texto vermelho; sessão antiga no navegador com perfil velho; usuário fecha a aba com alteração não salva.
- **Contra-ação:** ajustar o teste só se o trecho exigido mudou de lugar e o comportamento se manteve, registrando a alteração; ao salvar o nicho, atualizar a sessão local e recarregar o menu; aviso de alteração não salva.
- **Modos de falha prováveis:** termo de frota em tela de garagem; aba de certificado enviando a senha em estado que vai para o armazenamento do navegador; formulário longo sem indicar o que é obrigatório.
- **Como detectar:** verificação visual com três empresas de demonstração; busca por `passphrase` em chamadas de `sessionStorage` e `localStorage`.
- **Como recuperar:** voltar a importação para o componente antigo, que continua no repositório.
- **Critérios de saída:** `tsc --noEmit` limpo; build com `--emptyOutDir=false`; suíte completa verde; roteiro visual cumprido em desktop e em 390 px, nos três nichos, em tema claro e escuro.
- **Critérios de aborto:** regressão visual ou funcional no perfil Frota não corrigida em 2 tentativas.
- **Orçamento:** tokens 130k · chamadas 45 · tempo 70 min · tentativas 2.
- **Despacho:**
  ```yaml
  o_que: formulário de 5 abas e menu derivado do catálogo
  pior_passo: tirar a regra de perfil de App.tsx (1.234 linhas) sem quebrar os testes por texto
  modelo: sonnet (executor)
  esforco: high
  risco: regressão de navegação no perfil Frota
  ```

### Fase N6 — Empresas existentes, demonstração e onboarding

- **Objetivo:** fazer o cadastro nascer preenchido para quem já existe e para quem entra.
- **O que será feito:**
  - Conferir o preenchimento inicial da N2 nas empresas reais (somente leitura) e listar o que ficou pendente para cada uma.
  - Seeds de demonstração: três empresas, uma por nicho, com cadastro completo e dados sintéticos. A empresa 135 permanece como está.
  - Consertar `scripts/onboard-tenant.mjs` (achado A-07) para criar empresa, estabelecimento principal com UF, configuração com nicho e usuário administrador. A escrita no porteiro segue D-24.
  - Aviso de "complete seu cadastro" no primeiro acesso do administrador.
- **O que NÃO será feito:** alterar dados da empresa 135; rodar seed ou onboarding no banco da nuvem sem "pode"; criar empresa no porteiro por conta própria.
- **Suposição otimista:** toda empresa já tem estabelecimento e o preenchimento inicial bastou.
- **Suposição pessimista:** há empresa sem UF conhecida; o porteiro exige campos que o script não conhece (B-V3-05).
- **Ação:** seeds idempotentes no banco local; relatório de pendências das empresas reais; script corrigido e testado no banco local.
- **Reação:** conflito de identificador de empresa com o porteiro; seed duplicando linhas.
- **Contra-ação:** identificadores de demonstração em faixa reservada e acordada; `ON CONFLICT DO NOTHING` em tudo.
- **Modos de falha prováveis:** inventar UF ou CNAE de empresa real; seed apontado para o banco errado.
- **Como detectar:** o script imprime o banco e o papel conectados e pede confirmação antes de escrever; guarda de papel já existente.
- **Como recuperar:** os seeds de demonstração têm script de remoção por faixa de identificador.
- **Critérios de saída:** três empresas de demonstração navegáveis no ambiente local; onboarding criando uma empresa nova de ponta a ponta no banco local; relatório de pendências das empresas reais entregue.
- **Critérios de aborto:** necessidade de escrever no porteiro sem decisão; qualquer alteração na empresa 135.
- **Orçamento:** tokens 60k · chamadas 25 · tempo 40 min · tentativas 2.
- **Despacho:**
  ```yaml
  o_que: preenchimento das empresas existentes, 3 demos e onboarding
  pior_passo: empresas reais com dado faltante, sem inventar
  modelo: sonnet (executor); haiku (batedor) para o levantamento
  esforco: medium
  risco: dado cadastral falso em empresa real; escrita em banco compartilhado
  ```

### Fase N7 — Auditoria adversarial, verificação visual e documentação

- **Objetivo:** tentar refutar a entrega antes de ela ir para produção.
- **O que será feito:**
  - `revisor` (somente leitura) audita N1 a N6: vazamento entre empresas, escalada de papel, divergência entre nichos e `business_profile`, segredo em log ou WORM, CNAE por nicho, promessa de função inexistente.
  - Verificação visual nos três nichos, com o roteiro do [success-v3](../success-v3-nichos.md).
  - ADR-007 (cadastro da empresa e catálogo de nichos). Aviso de desatualização no topo de `arquitetura_sistema_softham_frotas_360.md` e `modelo_dados_e_multitenancy.md`. Atualização do rascunho de contexto do Corpus, sem gravar no Corpus oficial.
  - Remoção do componente antigo de Configurações, se aprovado.
- **O que NÃO será feito:** deploy; escrita em `T:\IRIS Global\softham-corpus`; correção feita pelo próprio revisor.
- **Suposição otimista:** nenhum achado crítico.
- **Suposição pessimista:** o revisor encontra rota sem guarda de módulo ou campo cadastral vazando entre empresas.
- **Ação:** auditoria com lista objetiva de achados e evidência.
- **Reação:** achado crítico.
- **Contra-ação:** volta à fase de origem com o achado como especificação; nova auditoria só do ponto corrigido.
- **Modos de falha prováveis:** auditoria por cortesia; revisor reescrevendo o plano em vez de apontar defeito.
- **Como detectar:** cada achado tem arquivo, linha e cenário de falha; ausência de achados vem com a lista do que foi tentado.
- **Como recuperar:** não se aplica; a fase não altera código.
- **Critérios de saída:** zero achado crítico aberto; roteiro visual cumprido; ADR-007 escrito; gate final registrado pela direção.
- **Critérios de aborto:** achado crítico não resolvido em 2 ciclos de correção.
- **Orçamento:** tokens 90k · chamadas 30 · tempo 50 min · tentativas 2.
- **Despacho:**
  ```yaml
  o_que: auditoria adversarial, verificação visual e documentação
  pior_passo: refutar isolamento entre empresas e entre nichos
  modelo: opus (revisor), somente leitura; sonnet (executor) para os documentos
  esforco: high
  risco: produção real, multiempresa, certificado digital
  ```

---

## 9. Tabela mestra de riscos (`R-33` a `R-56`)

A numeração continua a do v2 (`R-19` a `R-32`), que permanece válida.

| Código | Descrição | Prob. | Impacto | Detectar | Recuperar | Quando parar | Quem decide |
|---|---|---|---|---|---|---|---|
| R-33 | Perda do trabalho não commitado ou commit de código quebrado como "versão boa" | Média | Crítico | `tsc`, build e suíte antes do commit; `git status` | `git reset --soft`; cópia da pasta antes da N0 | `tsc` ou build falham | Direção |
| R-34 | Rede de testes furada: suítes fora da lista, RLS testado por texto, nenhum PostgreSQL real | Alta | Alto | Contagem real na N0; teste em Docker na N2 | Incluir suítes; criar teste em banco real | Suíte nova não roda no `pnpm test` | Gerência |
| R-35 | Escalada de privilégio: rota sensível sem checagem de papel | Alta | Crítico | `fase17`: operador em todas as rotas sensíveis | Helper único de autorização | Qualquer 200 indevido | Gerência / Direção |
| R-36 | Certificado: `.pfx` de outro CNPJ aceito; senha em log, WORM ou armazenamento do navegador; revogação acidental | Média | Crítico | Teste com certificado de CNPJ diferente; busca da senha de teste nos logs | Bloqueio por divergência; revogar e reenviar | Segredo exposto em qualquer saída | Direção |
| R-37 | Troca de nicho com dados: módulo some com operação RENAVE pendente; usuário acha que perdeu dados | Alta | Alto | Teste de troca com pendência; texto da prévia de impacto | Reativar o nicho devolve tudo; nada é apagado | Qualquer `DELETE` ligado à troca | Direção (D-21) |
| R-38 | Nichos e `business_profile` divergem; a guarda libera ou bloqueia errado | Média | Crítico | Restrição no banco; teste de derivação | Recalcular pela função única | Divergência em linha real | Gerência |
| R-39 | CNAE e UF com duas fontes durante a transição | Alta | Alto | Busca por leituras de `dealer_cnae_principal` e `dealer_uf` | Leitura única pelo estabelecimento principal | Duas telas mostrando valores diferentes | Gerência |
| R-40 | Preenchimento inicial falha: empresa sem estabelecimento, UF desconhecida, CNPJ duplicado | Média | Alto | Consulta da N0; teste em banco real | Estabelecimento criado como pendente; nunca inventar | Necessidade de inventar dado | Direção |
| R-41 | Migration aplicada à mão em banco de nuvem compartilhado, sem registro nem reversão | Alta | Crítico | `public.schema_migrations`; reversão testada | Arquivo de reversão | Banco diferente do repositório | Direção (D-23) |
| R-42 | Erro de leitura vira perfil `FROTA` em silêncio | Média | Alto | Teste que simula falha de banco | Propagar o erro; tela de indisponibilidade | Padrão devolvido em erro | Gerência |
| R-43 | Vazamento entre empresas nos campos e rotas novas | Baixa | Crítico | Teste com duas empresas em PostgreSQL real | RLS + FORCE; identificador nunca vindo do cliente | Qualquer linha cruzada | Direção |
| R-44 | Nicho decorativo: entra no catálogo sem efeito concreto | Alta | Médio | Teste que compara os seis pontos entre nichos | Remover do catálogo | Dois nichos idênticos | Direção (D-14) |
| R-45 | Promessa indevida: concessionária vendida com zero-quilômetro; protocolo simulado parecendo real | Média | Alto | Revisão de textos; selo de homologação | Corrigir texto; desabilitar opção | Texto prometendo função ausente | Direção (D-15) |
| R-46 | Validação de CNAE por nicho errada: aceitar secundário, aceitar `7490-1/04`, lista divergente da fonte | Alta | Alto | Testes negativos; conferência na fonte primária | Ajustar o catálogo | Lista sem fonte usada como definitiva | Direção (B-V3-03) |
| R-47 | Consulta externa de CNPJ e CEP: fora do ar, limite de uso, dado velho sobrescrevendo o digitado | Média | Baixo | Teste com serviço indisponível | Preenchimento manual sempre disponível | Formulário bloqueado por serviço externo | Direção (D-19) |
| R-48 | Porteiro compartilhado: cadastro local diverge ou afeta outros produtos da casa | Baixa | Crítico | Busca por escrita em `salesmasters_master` | Nenhuma escrita no porteiro | Qualquer `UPDATE` no porteiro | Direção (D-24) |
| R-49 | Regressão de interface: regra repetida em `App.tsx`, gaveta do celular, testes por texto | Alta | Médio | Suíte completa; roteiro visual | Voltar a importação para o componente antigo | Regressão no perfil Frota | Gerência |
| R-50 | Edição ampla em `server.ts` troca o bloco errado | Média | Alto | `git diff` restrito; módulo novo em arquivo próprio | Reverter o commit da fase | Diff fora das linhas previstas | Gerência |
| R-51 | LGPD: CPF do responsável e contatos na trilha WORM imutável | Média | Alto | Teste do conteúdo do evento WORM | Registrar só nomes de campos alterados | Dado pessoal em evento imutável | Direção |
| R-52 | Formulário para um CNPJ; cliente real tem matriz e filiais com certificado e integradora próprios | Média | Médio | Pergunta no piloto | Schema já suporta; CRUD de filiais em fase posterior | Cliente piloto com mais de um CNPJ operante | Direção (D-20) |
| R-53 | Ambiente: `EPERM` no build em `S:\`; PowerShell 5.1 sem `&&`; Docker local indisponível | Alta | Baixo | Falha de comando | `--emptyOutDir=false`; scripts `.mjs` | Build falha 2 vezes | Gerência |
| R-54 | Executor expande o escopo: zero-quilômetro, consignação, NF-e, filiais | Média | Alto | Diff fora dos arquivos previstos na fase | Reverter o excedente | Arquivo fora do escopo alterado | Gerência |
| R-55 | Docs desatualizados (AWS, Next.js, UUID) induzem o executor a erro | Média | Médio | Executor cita esses docs como fonte | ADR-006 rev. 3 e este plano são a fonte | Código seguindo o modelo UUID | Gerência |
| R-56 | Sessão antiga no navegador mantém o menu velho após a troca de nicho por outro usuário | Média | Baixo | Teste manual com duas sessões | Recarregar configurações ao receber 403 de módulo | Não bloqueia | Gerência |

---

## 10. Unknown unknowns

- **Known knowns:** estrutura das 26 tabelas e do RLS; campos e rotas atuais de configurações; ausência de checagem de papel; conteúdo da Res. CONTRAN 1.026/2026 conforme o guia do repositório; regras de CNAE principal do manual RENAVE.
- **Known unknowns:** estado real do banco `renave`; se toda empresa tem estabelecimento; lista oficial de CNAEs por tipo; o que é "etc." nos nichos; estrutura do porteiro; se o trabalho não commitado compila; finalidade de `subjectCnpjOverride`; campos fiscais exigidos pelo futuro emissor de NF-e.
- **Unknown knowns** (conhecimento tácito da casa que este plano pode não ter capturado): como as empresas são criadas hoje, já que o script de onboarding está quebrado; quem aplica migrations no banco da nuvem e com que procedimento; o que os outros produtos da casa esperam do porteiro; o padrão de formulário de cadastro de empresa já usado em RepOne ou QuickCash, que poderia ser reaproveitado.
- **Unknown unknowns:**
  - A SENATRAN pode publicar ato mudando a lista de CNAEs ou os requisitos por tipo de estabelecimento; por isso a lista fica em um único catálogo, com data.
  - Um cliente pode ser concessionária de caminhões com frota própria: três nichos na mesma empresa, com CNAE `4511-1/04`. O desenho de seleção múltipla suporta, mas o vocabulário e a tela inicial nunca foram testados nessa combinação.
  - Escritórios de despachante atendem várias lojas com o mesmo usuário; o login atual é uma empresa por usuário.
  - Grupos com um CNPJ por nicho podem querer um login único; hoje cada CNPJ é um login.
  - O certificado A3 (cartão ou token) não tem como ser enviado por formulário; o plano cobre só A1.

## 11. Armadilhas de ferramentas e ambiente

1. **TypeScript executado direto pelo Node.** `node apps/api/src/main.ts` não confere tipos. Um erro de tipo ou variável fora de escopo só aparece em execução (achado A-03). `tsc --noEmit` é obrigatório ao fim de cada fase.
2. **Dois modos de execução.** A API tem modo PostgreSQL e modo local em memória. Os testes rodam no local. Um comportamento pode estar certo em um e errado no outro.
3. **Dois papéis de banco.** Migrations rodam como `webadmin`; a API roda como `frotas_app`. Testar sempre com `frotas_app` e `set_config('app.empresa_id', …)`. A guarda de inicialização recusa papel privilegiado.
4. **FK simples atravessa o RLS.** Toda FK nova é composta `(empresa_id, coluna)`.
5. **Vite em `S:\` (SMB).** Usar `node node_modules/vite/bin/vite.js build apps/web --emptyOutDir=false`.
6. **PowerShell 5.1.** Não aceita `&&` nem `||`. Usar `;` e `$LASTEXITCODE`, ou scripts `.mjs`.
7. **Testes que leem `.tsx` como texto.** Mover ou renomear um trecho em `App.tsx` pode quebrar teste sem haver defeito. Ajustar o teste só com o comportamento preservado, e registrar.
8. **Pacotes importados por caminho relativo.** A API importa `packages/shared-domain` por `../../../packages/...`, não pelo nome do workspace. Manter o padrão.
9. **Dois arquivos de migration com prefixo `001`.** `001_tenant_core.sql` é do modelo legado e não se aplica ao schema `frotas`.
10. **`database/schema/001_initial_schema.sql` é legado** (UUID, `app.current_tenant_id`). Não usar como referência.

## 12. Critérios de saída globais

1. Três empresas de demonstração, uma por nicho, cada uma com menu, tela inicial e rotas próprias, em desktop e celular.
2. Cadastro completo editável por administrador e somente leitura para os demais, conferido no servidor.
3. Certificado digital enviado, conferido contra o CNPJ e revogado pela aba de Configurações.
4. Todos os testes verdes, incluindo `fase15` a `fase18` e o teste em PostgreSQL real.
5. Nenhuma tabela ou coluna existente removida ou renomeada.
6. Auditoria adversarial sem achado crítico aberto.
7. Gate final registrado pela direção.

## 13. Critérios de aborto globais

Parar tudo e voltar ao estrategista se:

- qualquer fase exigir mudança destrutiva de schema;
- houver leitura ou gravação cruzada entre empresas em qualquer teste;
- um segredo aparecer em log, resposta, WORM ou no git;
- o banco da nuvem estiver em estado que o repositório não explica;
- duas fases seguidas estourarem o orçamento;
- uma decisão `D-*` precisar ser tomada pelo executor.

## 14. Instruções para o executor frio

1. Confirme que D-13 a D-24 estão aprovadas e registradas no `ledger-v3-nichos.md`. Se alguma estiver "pendente", pare.
2. Leia este arquivo, o ledger e o success inteiros. Leia o ADR-006 revisão 3. **Não** use `arquitetura_sistema_softham_frotas_360.md` nem `modelo_dados_e_multitenancy.md` como fonte.
3. Execute **somente** a fase autorizada. Respeite "O que NÃO será feito" e o orçamento.
4. Não leia `.env`. Não faça commit, push, deploy nem rode migration no banco da nuvem.
5. Módulo novo vai em arquivo novo. Em `server.ts` e `App.tsx`, só edições pontuais.
6. Ao fim: `tsc --noEmit`, suíte completa, relatório curto em `project-war-game/outputs/fases/N<fase>.md`, ledger atualizado. **Pare.**
7. Se travar: tabela de riscos e ledger antes de improvisar. Se a saída exigir decisão, pare e pergunte.

## 15. Comandos

- **Iniciar:** "Leia `project-war-game/war-games/war-game-v3-cadastro-empresa-e-nichos.md`, `ledger-v3-nichos.md` e `success-v3-nichos.md` completos. Não replaneje. Execute somente a Fase N0. Não avance sem autorização. Se encontrar falha, consulte a tabela de riscos antes de improvisar. Pare ao final e entregue relatório curto."
- **Próxima fase:** "Execute somente a próxima fase aprovada do war-game-v3. Não pule critérios de saída. Não altere decisões de arquitetura sem aprovação. Mantenha todos os testes verdes. Pare ao final."
- **Travamento:** "A execução travou. Consulte o war-game-v3, a tabela de riscos e o ledger-v3. Explique qual risco ocorreu, qual sinal apareceu, qual contra-ação recomenda, e se devemos continuar, abortar ou voltar ao estrategista."
- **Auditoria do plano:** "Audite o war-game-v3. Não reescreva tudo. Procure riscos faltantes, fases fracas, critérios ruins e pontos de loop. Proponha ajustes pontuais."
- **Auditoria adversarial da entrega (`revisor`, somente leitura):** "Audite a implementação das fases N1 a N6 com postura de refutação. Não edite arquivos. Procure vazamento entre empresas, escalada de papel, divergência entre nichos e `business_profile`, segredo em log ou WORM, CNAE aceito indevidamente e texto prometendo função inexistente. Entregue achados com arquivo, linha e cenário de falha."
- **Reversão:** "Volte o repositório para a tag `v1.1-baseline-pre-nichos` em uma branch nova. Não apague a branch atual. Se a migration 010 foi aplicada, entregue à direção o arquivo de reversão e a instrução; não aplique."

## 16. Próxima ação recomendada (HUMANA)

Aprovar ou ajustar D-13 a D-24 no [ledger-v3-nichos.md](../ledger-v3-nichos.md). A D-22 (commit e tag do estado atual) é a primeira, porque protege o trabalho não commitado e não depende das demais.

Depois das aprovações e antes da N0, o `revisor` audita este plano, já com as decisões fixadas.

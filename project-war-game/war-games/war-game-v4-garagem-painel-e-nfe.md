# WAR-GAME v4 — Módulo Garagem: painel inicial e NF-e

> Plano executável gerado pelo estrategista (modelo forte, esforço alto). O executor lê ESTE arquivo, não replaneja, executa **uma fase por vez** e para ao final de cada uma.
> Versão: `war-game-v4-garagem-painel-e-nfe` (2026-12-10). v1, v2 e v3 preservados intactos.
> Diagnóstico completo: [RELATORIO-GERENTE-v4.md](../RELATORIO-GERENTE-v4.md). Decisões e pendências: [ledger-v4](../ledger-v4-garagem-painel-nfe.md). Critérios de pronto: [success-v4](../success-v4-garagem-painel-nfe.md).

## Preâmbulo

Frase de controle: **"Não execute ainda. Primeiro simule como este projeto pode falhar."**
Cada fase pode falhar. Durante a Metade 1 (este documento), nenhum arquivo de produção, banco, migration ou deploy foi alterado.

Este plano parte do código como está depois do v3 (commit `5bda917`). Não refaz o v3.

---

## 1. Contexto

O **SoftHam Frotas 360** tem um módulo para garagens e concessionárias, habilitado pelos nichos `REVENDA_USADOS` e `CONCESSIONARIA` (catálogo em `packages/shared-domain/src/niches-catalog.ts`). O módulo tem painel, estoque, entrada, venda, pessoas, Livro do art. 330 e, desde hoje, uma tela "Fiscal NF-e & Conciliação" feita para demonstração.

A análise encontrou conteúdo fabricado nas duas telas principais: gráfico de histórico inventado, nota de saúde que premia loja vazia, regras fiscais pré-aprovadas, validações que são contador de cliques. No servidor, a NF-e é só uma chave digitada, e o Livro do art. 330 corta em 100 operações.

Os protocolos RENAVE são simulados: não há integradora contratada (D-09 do v2, aberta). Não há emissão de NF-e (D-10 do v2, aberta).

## 2. Objetivo

1. **Painel:** todo número exibido tem fonte, fórmula e período; nada é fabricado; o painel responde "está tudo regular?" e "o que eu resolvo agora?".
2. **NF-e:** o módulo vincula a nota à operação, importa o XML autorizado, aplica as regras estruturais no servidor, guarda uma matriz fiscal que só vale depois de aprovada e concilia comparando dados.
3. **Emissão** fica desenhada e condicionada (fase G8), fora do compromisso desta entrega.

## 3. Público

- **Usuário final:** dono ou gerente de garagem, vendedor, e o contador que atende a loja. Não são técnicos.
- **Quem decide:** direção (aprova `D-*`) e gerência de projeto.
- **Quem executa:** `executor` (Sonnet), frio, uma fase por vez. Varredura no `batedor` (Haiku). Schema no `arquiteto` e auditoria no `revisor` (modelo forte).

## 4. Stack

- **Backend:** Node.js 22 executando TypeScript direto; `pg` com SQL explícito; papel `frotas_app`; rotas em `apps/api/src/server.ts`, lógica em `apps/api/src/infra/`.
- **Banco:** PostgreSQL 16, SaveInCloud, banco `renave`, schema `frotas`, RLS + FORCE. Executor de migrations: `scripts/run-migrations.mjs`. Última migration no repositório: 010.
- **Frontend:** React + Vite + Tailwind v4, sem roteador. Painel em `apps/web/src/components/renave/RenaveDealerDashboardView.tsx`; gráficos em `components/dashboard/DashboardVisuals.tsx`.
- **Domínio:** `packages/shared-domain/src/`.
- **Leitura de XML:** `[INDEFINIDO — B-V4-16]`. O Node não traz leitor de XML; exige dependência nova ou extração própria.
- **Provedor de emissão:** `[INDEFINIDO — D-33]`. Só importa na G8.
- **Guarda de XML:** `[INDEFINIDO — D-36]`.
- **Integradora RENAVE:** `[INDEFINIDO — D-09 do v2]`. RENAVE segue simulado.

## 5. Restrições

1. **Mudança só aditiva** em schema. Proibido `DROP`, `RENAME` ou alteração de tipo.
2. **Regressão zero.** Todos os testes existentes continuam verdes.
3. **Nada fabricado.** Nenhum número, série, status ou aprovação que não venha de dado gravado. Onde não houver dado, a tela diz "sem dados".
4. **Sem benchmark.** Nenhuma meta, faixa de aging ou margem "de mercado" no código.
5. **O sistema não decide o que é do contador.** CFOP, CST, CSOSN, alíquota e benefício só vêm da matriz aprovada. Nenhum desses valores fica fixo em código de tela ou de servidor.
6. **Nenhuma regra nasce aprovada**, nem em seed de demonstração sem rótulo.
7. **Sem emissão, transmissão ou consulta à SEFAZ** antes da G8.
8. **Segredos em cano opaco (PLY-006 §5).** Nunca ler `.env`. Conteúdo de certificado e senha fora de log, resposta e WORM.
9. **Sem `git commit`, `push`, deploy ou migration na nuvem sem "pode".**
10. **Sem dependência nova sem decisão registrada.**
11. **Honestidade de produto.** RENAVE simulado aparece como simulado; demonstração aparece como demonstração.

## 6. O que NÃO pode acontecer

- Um número fabricado continuar no painel depois da G1.
- O sistema exibir "aprovado pelo contador", "validado" ou "conciliado" sem ato gravado ou comparação feita.
- Um clique declarar um veículo sem débitos e sem gravame.
- Uma regra fiscal fixa em código virar nota emitida.
- A mesma chave de NF-e servir a dois veículos, ou à entrada e à saída do mesmo.
- O Livro do art. 330 omitir operações.
- Dado pessoal de clientes trafegar para telas que não o usam.
- O executor emitir nota, chamar a SEFAZ ou integrar provedor antes da decisão.
- O executor construir zero-quilômetro, consignação ou financeiro "aproveitando a viagem".
- Quebrar o perfil Frota ou o cadastro da empresa do v3.

## 7. Caminho crítico

```text
[GATE HUMANO: D-25 a D-36 aprovadas; D-25 com "pode" para tag e commit]
  → G0 (baseline e estado do banco)
    → G1 (verdade na tela)
      → G2 (migration 011)  ←→  G3 (domínio puro; pode andar em paralelo)
        → G4 (API do painel) → G5 (painel novo)
        → G6 (API fiscal)    → G7 (tela fiscal)
          → G9 (auditoria adversarial e verificação visual)
            → [GATE HUMANO FINAL: "pode" para migration na nuvem e deploy]

G8 (emissão em homologação): fora do caminho crítico. Só abre com D-33,
matriz aprovada por contador e credenciais de homologação.
```

G1 sozinha já entrega valor e pode ir ao ar sem as demais.

---

## 8. Fases

### Fase G0 — Baseline e estado do banco

- **Objetivo:** congelar o ponto de partida e saber em que estado o banco está.
- **O que será feito:**
  - Rodar `tsc --noEmit`, build do portal e a suíte completa; registrar a contagem real.
  - Com "pode" (D-25): commit de `docs/nfe-veiculos-novos-usados-app-renave.md` e tag `v1.2-baseline-pre-painel-nfe`.
  - Consulta somente leitura: a migration 010 está aplicada no banco `renave`? Quantas linhas há em `renave_stock_vehicles` e `renave_operations_queue` por empresa?
  - Conferir se há empresa real (fora de 135 e 9001 a 9003) com o módulo garagem em uso.
- **O que NÃO será feito:** nenhuma alteração de código; nenhuma escrita no banco.
- **Suposição otimista:** 114 testes verdes, migration 010 aplicada, só empresas de demonstração.
- **Suposição pessimista:** a 010 não foi aplicada na nuvem; há loja real com mais de 100 operações, já afetada pelo corte do Livro.
- **Ação:** rodar, medir, registrar, proteger.
- **Reação:** teste vermelho; banco atrás do repositório; operação real cortada do Livro.
- **Contra-ação:** registrar e parar. Se houver loja real afetada, a correção do Livro (parte da G4) sobe de prioridade por decisão da direção.
- **Modos de falha prováveis:** commitar segredo; consultar com papel errado.
- **Como detectar:** `git diff --cached --stat`; a guarda de papel do executor de migrations.
- **Como recuperar:** `git reset --soft` antes do push.
- **Critérios de saída:** relatório em `outputs/fases/G0.md` com contagens, hash da tag e estado da 010. Ledger atualizado em B-V4-09 e B-V4-10.
- **Critérios de aborto:** suíte vermelha; build quebrado; segredo no índice.
- **Orçamento:** tokens 30k · chamadas 15 · tempo 20 min · tentativas 2.
- **Despacho:**
  ```yaml
  o_que: baseline, contagem de testes, estado da migration 010
  pior_passo: consulta ao banco da nuvem sem escrever nada
  modelo: sonnet (executor); haiku (batedor) nas contagens
  esforco: low
  risco: partir de um estado que não é o que se pensa
  ```

### Fase G1 — Verdade na tela

- **Objetivo:** remover o que é fabricado e rotular o que é demonstração, sem construir funcionalidade nova.
- **O que será feito**, cada item conforme a decisão correspondente:
  - **Painel** (`RenaveDealerDashboardView.tsx`):
    - retirar o gráfico de histórico e a série `splineHistory` (D-26);
    - retirar o seletor de período, que volta na G5 quando filtrar de fato;
    - trocar a nota de saúde por um quadro de regularidade com contagens reais: pendências críticas, avisos, itens de prontidão faltantes (D-27). Sem pesos, sem "ÓTIMO", sem meta;
    - pílula do cabeçalho: um estado só, coerente com o selo de simulação; nada de "Integrado · Regular" enquanto carrega;
    - rótulos: "Margem bruta das vendas (desde o início)"; retirar "Giro", "Margem Líquida" e "Giro Extra";
    - rosca: só veículos no pátio, só em custo;
    - retirar o atalho "Avaliar / Aptidão" (D-29); o botão passa a abrir a ficha;
    - tratar erro das ações rápidas.
  - **Servidor** (`renave-dealer-pg.ts`): itens do checklist "UF" e "integradora" deixam de nascer verdes; refletem dado real ou somem.
  - **Tela fiscal** (`GarageNfeFiscalView.tsx`), conforme D-34:
    - nenhuma regra com `approvedByAccountant: true` de partida;
    - botão de aprovação desabilitado, com o texto "aprovação será gravada na versão com contador";
    - retirar "XSD 4.00 OK" e "Pronto MeuDFe"; a simulação vira um diagrama estático da sequência;
    - "Conciliado ✓" vira "Sem pendência registrada"; título da aba declara que a comparação de dados ainda não existe;
    - IBS e CBS: retirar o valor calculado; manter o aviso de que a regra depende de regime e data;
    - botão de exportação renomeado para "Exportar estoque (CSV)";
    - selo único e visível: "Demonstração — não emite nem valida nota fiscal".
  - Testes por texto que afirmem a ausência dos termos retirados.
- **O que NÃO será feito:** card novo; rota nova; mudança de schema; qualquer cálculo novo no servidor.
- **Suposição otimista:** edições locais em três arquivos; testes por texto continuam verdes.
- **Suposição pessimista:** algum teste por texto exige um termo que será retirado; o layout em grade do painel quebra ao tirar o gráfico.
- **Ação:** editar por blocos pequenos; conferir em 1600 px e 390 px, temas claro e escuro.
- **Reação:** teste vermelho por termo retirado; card "hero" vazio e desproporcional.
- **Contra-ação:** ajustar o teste só se ele afirmava justamente o conteúdo fabricado, registrando no relatório; reduzir o card ao que tem dado, sem preencher com outro número.
- **Modos de falha prováveis:** substituir um número fabricado por outro; deixar o componente de gráfico órfão com dados padrão de frota; remover o selo de simulação junto.
- **Como detectar:** busca por `Math.max(` com constante, coeficientes decimais e `approvedByAccountant: true` nos arquivos do módulo; teste de "loja vazia" que exige "sem dados" e nenhuma nota.
- **Como recuperar:** reverter o commit da fase; a tag da G0 é o retorno.
- **Critérios de saída:** `tsc` limpo; build limpo; suíte verde; busca pelos termos proibidos sem resultado; verificação visual da loja vazia (9002 ou equivalente) e da loja com dados.
- **Critérios de aborto:** regressão no perfil Frota; necessidade de calcular algo novo para "preencher" o painel.
- **Orçamento:** tokens 80k · chamadas 35 · tempo 45 min · tentativas 2.
- **Despacho:**
  ```yaml
  o_que: retirar conteúdo fabricado e rotular a demonstração
  pior_passo: tirar sem substituir por outro número sem fonte
  modelo: sonnet (executor)
  esforco: medium
  risco: sistema afirmando aprovação e regularidade que não existem
  ```

### Fase G2 — Migration 011

- **Objetivo:** dar ao banco os dados que o painel e o módulo fiscal precisam.
- **O que será feito:**
  - `arquiteto` especifica o DDL conforme D-30 e D-36:
    - em `frotas.renave_stock_vehicles`, colunas opcionais: data de entrada no estoque, data de "pronto para venda", data de venda, preço anunciado;
    - tabela de histórico de preço anunciado (de, para, motivo, autor, data);
    - tabela de documento fiscal: chave **única por empresa**, papel (entrada ou saída), operação tipificada, emitente, destinatário, número, série, data de emissão, valor em centavos, situação, protocolo, origem (digitada, XML importado), XML guardado, vínculo com veículo e com a operação;
    - tabela de matriz fiscal: operação × UF origem × UF destino × regime × tipo de contraparte → CFOP, CST ou CSOSN, observações; versão, vigência, situação (rascunho, aprovada, revogada), quem aprovou, identificação do contador, data;
    - parâmetros do painel por empresa: marco de entrada adotado, faixas de aging.
  - Toda tabela nova com `ENABLE` + `FORCE ROW LEVEL SECURITY`, policy `empresa_id = frotas.app_empresa_id()`, FKs compostas e grants para `frotas_app`.
  - Preenchimento inicial: datas de entrada e de venda derivadas das operações já gravadas, quando existirem; documento fiscal criado a partir das chaves já digitadas, com origem "digitada".
  - Arquivo de reversão.
  - Suíte que confere o SQL e o executor, no padrão da `fase18`.
- **O que NÃO será feito:** aplicar na nuvem; remover as colunas `nfe_*` atuais; gravar regra fiscal de exemplo como aprovada.
- **Suposição otimista:** preenchimento inicial cobre todas as linhas; nenhuma chave repetida no banco.
- **Suposição pessimista:** já há chave repetida entre veículos, e a restrição de unicidade falha; a estação continua sem PostgreSQL local para testar.
- **Ação:** especificar, escrever, testar o que for possível localmente, entregar instrução de aplicação.
- **Reação:** unicidade violada por dado existente; data de venda impossível de derivar (operação fora das 100 mais recentes não é problema no banco, só na API).
- **Contra-ação:** o preenchimento inicial marca as repetidas como "em conflito" em vez de falhar, e a unicidade vale só para as não conflitantes; data não derivável fica nula, nunca inventada.
- **Modos de falha prováveis:** esquecer `FORCE`; FK simples; XML grande em coluna sem limite; regra de exemplo aprovada no seed.
- **Como detectar:** consulta a `pg_class` após aplicar em ambiente de teste; teste que falha se existir regra aprovada sem identificação de contador.
- **Como recuperar:** arquivo de reversão; tudo é aditivo.
- **Critérios de saída:** migration e reversão no repositório; suíte verde; auditoria do `revisor` sem achado crítico; instrução de aplicação em uma página.
- **Critérios de aborto:** necessidade de mudança destrutiva; migration 010 ainda não aplicada na nuvem e sem decisão sobre a ordem.
- **Orçamento:** tokens 90k · chamadas 30 · tempo 50 min · tentativas 2.
- **Despacho:**
  ```yaml
  o_que: especificação e migration 011 com reversão
  pior_passo: unicidade da chave sobre dado existente, sem perder nem inventar
  modelo: opus (arquiteto) na especificação; sonnet (executor); opus (revisor)
  esforco: high
  risco: schema fiscal em banco compartilhado; isolamento entre empresas
  ```

### Fase G3 — Domínio puro

- **Objetivo:** uma fonte única e testada para os números do painel e para as regras estruturais de NF-e.
- **O que será feito**, em `packages/shared-domain/src/`:
  - **Indicadores**, com as definições dos capítulos 04 e 13 do especialista: capital no pátio, capital retido, dias em estoque, aging por faixas recebidas como parâmetro, capital parado, giro do período, dias médios, margem bruta por unidade, mediana, piores unidades, desconto anúncio → fechamento, dias desde a venda sem transferência. Toda função recebe o período e devolve também a contagem de registros sem dado.
  - **Leitura da chave de NF-e:** decompor em UF, ano e mês, emitente, modelo, série, número, forma de emissão e dígito; validar cada parte; tratar o emitente alfanumérico conforme B-V4-05.
  - **Catálogo de operações fiscais tipificadas:** nome, quem emite, papel (entrada ou saída), se referencia outra nota. **Sem CFOP, CST ou alíquota.**
  - **Regras estruturais:** número e série iguais aos da chave; emitente coerente com a operação; data coerente; quantidade 1 por chassi; troca em duas operações; devolução com referência.
  - **Conciliação** como função pura sobre fatos: devolve divergências tipadas, com severidade, e declara quais vias não têm dado.
  - Testes unitários com casos negativos.
- **O que NÃO será feito:** acesso a banco ou rede; qualquer tabela de CFOP; qualquer faixa ou meta padrão.
- **Suposição otimista:** funções pequenas e testáveis.
- **Suposição pessimista:** o executor embute faixas de aging "razoáveis" ou um CFOP "óbvio".
- **Ação:** escrever funções que exigem os parâmetros; sem valor padrão para faixa, meta ou código fiscal.
- **Reação:** dúvida sobre o marco de entrada ou sobre a regra do emitente na compra de pessoa jurídica.
- **Contra-ação:** o marco é parâmetro; a regra do emitente segue o guia (loja na compra de pessoa física; vendedor na compra de PJ; loja na venda) e o que fugir disso vira alerta, não bloqueio.
- **Modos de falha prováveis:** divisão por zero em loja vazia devolvendo 100%; média escondendo unidade negativa.
- **Como detectar:** teste de loja vazia exige "sem dados" em todo indicador; teste que procura códigos de quatro dígitos iniciados por 1, 2, 5 ou 6 no pacote de domínio.
- **Como recuperar:** fase sem efeito colateral.
- **Critérios de saída:** testes verdes; nenhum CFOP, CST ou percentual tributário no pacote; nenhum indicador devolve número em loja vazia.
- **Critérios de aborto:** necessidade de decidir regra fiscal ou parâmetro de negócio.
- **Orçamento:** tokens 70k · chamadas 25 · tempo 40 min · tentativas 2.
- **Despacho:**
  ```yaml
  o_que: indicadores, leitura da chave, operações tipificadas, regras estruturais, conciliação
  pior_passo: não embutir faixa, meta nem código fiscal
  modelo: sonnet (executor)
  esforco: medium
  risco: número errado com cara de precisão; regra fiscal inventada
  ```

### Fase G4 — API do painel

- **Objetivo:** o servidor calcula os números do painel, com período, e entrega só o que a tela usa.
- **O que será feito:**
  - Rota própria para o painel, em módulo novo de `apps/api/src/infra/`, usando as funções da G3: KPIs com período, aging, fila de ação (operações pendentes ou com crítica, divergências, aptidão pendente, transferências em aberto), composição do pátio.
  - Lista de veículos paginada. **Sem a lista de pessoas.**
  - Prontidão vinda do motor do v3 (`company-profile-service`), no lugar do checklist de quatro itens.
  - Livro do art. 330 sem o corte de 100: consulta própria, paginada, com exportação completa.
  - Rotas de parâmetros do painel (marco de entrada, faixas de aging), restritas a administrador.
  - Registro de data de entrada, de pronto e de venda nas operações existentes; preço anunciado e remarcação com histórico.
  - A rota `/overview` atual permanece para compatibilidade, sem a lista de pessoas se nenhuma tela depender dela.
  - Suíte nova: período filtra de fato; loja vazia devolve "sem dados"; Livro com mais de 100 operações vem completo; isolamento entre empresas; 403 para nicho sem o módulo.
- **O que NÃO será feito:** cálculo de custo de carregar, comissão, funil ou ponto de equilíbrio; mudança no fluxo de entrada e venda além de gravar as datas.
- **Suposição otimista:** as funções da G3 cobrem tudo; a rota antiga segue intacta.
- **Suposição pessimista:** alguma tela usa `people` do `/overview`; o modo local e o modo PostgreSQL divergem nos números.
- **Ação:** rota nova ao lado da antiga; mesma suíte nos dois modos.
- **Reação:** tela quebra ao tirar `people`; período sem data de venda devolve zero vendas.
- **Contra-ação:** manter `people` no `/overview` até a tela migrar, registrando a pendência; indicador sem data informa quantos registros ficaram de fora.
- **Modos de falha prováveis:** consulta sem `empresa_id`; paginação que repete ou pula linha; fuso horário deslocando a venda de dia.
- **Como detectar:** teste com duas empresas; teste de paginação com 250 operações; datas gravadas com fuso e comparadas no fuso da empresa.
- **Como recuperar:** reverter o commit; a rota antiga continua servindo.
- **Critérios de saída:** suíte verde nos dois modos; auditoria do `revisor` sem achado crítico; Livro completo comprovado por teste.
- **Critérios de aborto:** vazamento entre empresas; número diferente entre os dois modos.
- **Orçamento:** tokens 100k · chamadas 35 · tempo 55 min · tentativas 2.
- **Despacho:**
  ```yaml
  o_que: API do painel com período, fila de ação e Livro completo
  pior_passo: mesmos números no modo local e no PostgreSQL
  modelo: sonnet (executor); opus (revisor)
  esforco: high
  risco: Livro legal incompleto; dado pessoal trafegando; isolamento
  ```

### Fase G5 — Painel novo

- **Objetivo:** montar o painel sobre a API da G4, com a regra de entrada de card.
- **O que será feito:**
  - Cards da seção 7.1 do relatório: Regularidade de hoje, Fila de ação, Capital no pátio, Idade do estoque, Vendas e margem do período, Giro do período, Anúncio × fechamento, Pós-venda documental, Composição do pátio.
  - Cada card mostra, em um toque, **fonte, fórmula e período**, e quantos registros ficaram fora por falta de dado.
  - Seletor de período que filtra de fato.
  - Faixas de aging: se a loja não configurou, o card pede a configuração em vez de mostrar faixa padrão.
  - Tipo de loja declarado no cabeçalho (D-31); próprio e consignado em linhas separadas quando houver consignado.
  - Gráfico de histórico de vendas e margem por mês, **só com meses que tenham dado real**.
  - Estados de carregamento, erro e vazio próprios por card.
  - Rótulos parametrizados em `DashboardVisuals`: retirar os padrões de frota (SNE, NIC, AIT) dos componentes compartilhados ou torná-los obrigatórios.
- **O que NÃO será feito:** card de NF-e (entra na G7); card de leads, garantia, financiamento ou ponto de equilíbrio; redesenho do tema.
- **Suposição otimista:** componentes de gráfico existentes servem com rótulos novos.
- **Suposição pessimista:** com dado real e pouco histórico, o painel fica vazio e alguém pede "um número para preencher".
- **Ação:** painel honesto em loja nova: poucos cards com dado, os demais dizendo o que falta registrar.
- **Reação:** pressão por preencher; card de aging sem data de entrada nos veículos antigos.
- **Contra-ação:** estado vazio com instrução ("registre a data de entrada destes N veículos"); nenhum valor padrão.
- **Modos de falha prováveis:** centavos exibidos como reais; período do card diferente do período do seletor; card clicável sem destino.
- **Como detectar:** verificação visual com as três situações (loja vazia, loja com dez veículos, loja com vendas em três meses); teste por texto dos rótulos.
- **Como recuperar:** o painel antigo corrigido pela G1 permanece no repositório até a G9.
- **Critérios de saída:** `tsc` e build limpos; suíte verde; roteiro visual do success cumprido em 1600 px e 390 px, claro e escuro.
- **Critérios de aborto:** regressão no perfil Frota; qualquer número sem fonte.
- **Orçamento:** tokens 130k · chamadas 45 · tempo 70 min · tentativas 2.
- **Despacho:**
  ```yaml
  o_que: painel com cards de fonte, fórmula e período
  pior_passo: resistir a preencher card vazio com número sem dado
  modelo: sonnet (executor)
  esforco: high
  risco: voltar a fabricar número; regressão de layout
  ```

### Fase G6 — API fiscal

- **Objetivo:** o módulo fiscal existe no servidor: documento, importação de XML, matriz com aprovação e conciliação que compara dados.
- **O que será feito**, em módulo novo de `apps/api/src/infra/`:
  - **Documento fiscal:** criar por digitação da chave ou por importação de XML; regras estruturais da G3 aplicadas; chave única; vínculo com veículo e operação; a entrada e a venda passam a gravar documento fiscal, mantendo as colunas antigas.
  - **Importação de XML autorizado** (conforme B-V4-16): ler emitente, destinatário, número, série, data, valor, protocolo e situação de autorização, e a identificação do veículo onde houver. Tamanho máximo e tipo de arquivo validados. O XML é guardado conforme D-36. A resposta declara: "importado e conferido na estrutura; autenticidade na SEFAZ não consultada".
  - **Matriz fiscal** (D-35): CRUD de rascunho; aprovação por administrador com nome, registro profissional do contador e data; versão e vigência; revogação; evento WORM. Nenhuma regra aprovada vem de seed.
  - **Consulta de regra:** dada a operação, UFs, regime e contraparte, devolve a regra aprovada e vigente, ou "sem regra aprovada".
  - **Conciliação:** compara, por veículo, operação × documento fiscal × registro RENAVE (declarado como simulado). Divergências com código, severidade e campos comparados. A contagem física entra como via "não informada" enquanto não houver rotina.
  - **Alertas:** veículo próprio com NF-e informada; diferença de valor; chave em conflito.
  - Suíte nova: chave repetida recusada; número diferente do embutido na chave recusado; XML malformado recusado sem derrubar o servidor; operador não aprova regra; regra aprovada exige identificação do contador; isolamento entre empresas; conciliação aponta diferença de valor.
- **O que NÃO será feito:** emissão, transmissão, cancelamento, carta de correção, inutilização, manifestação, consulta à SEFAZ, DANFE; cálculo de tributo; CFOP em código.
- **Suposição otimista:** XML de NF-e de veículo usado traz chassi nas informações complementares de forma legível.
- **Suposição pessimista:** o chassi vem em texto livre, sem padrão; o XML tem 500 KB com anexos; alguém importa XML de outra empresa.
- **Ação:** leitura tolerante para o chassi (procura o padrão de 17 caracteres e marca como "encontrado em texto livre"); limite de tamanho; recusa de XML cujo emitente e destinatário não incluam o CNPJ da loja.
- **Reação:** XML sem protocolo de autorização; XML de evento em vez de nota; entidade externa maliciosa no XML.
- **Contra-ação:** sem protocolo, grava como "não autorizado" e não libera conciliação; evento é recusado com mensagem clara; leitor de XML configurado sem resolução de entidades externas.
- **Modos de falha prováveis:** ataque por XML (entidades externas, expansão); XML gravado em log; aprovação de regra sem vigência; conciliação marcando igual o que não foi comparado.
- **Como detectar:** testes com XML hostil; busca do conteúdo de teste nos logs; teste que exige o campo "vias sem dado" na resposta.
- **Como recuperar:** reverter o commit; as colunas antigas continuam valendo.
- **Critérios de saída:** suíte verde nos dois modos; auditoria do `revisor` sem achado crítico; nenhum código fiscal em arquivo-fonte.
- **Critérios de aborto:** vazamento entre empresas; necessidade de emitir ou consultar a SEFAZ para concluir; dependência de XML não aprovada.
- **Orçamento:** tokens 130k · chamadas 45 · tempo 75 min · tentativas 2.
- **Despacho:**
  ```yaml
  o_que: documento fiscal, importação de XML, matriz com aprovação, conciliação
  pior_passo: leitura segura de XML de terceiros e aprovação de regra com trilha
  modelo: sonnet (executor); opus (revisor)
  esforco: high
  risco: fiscal, multiempresa, arquivo de terceiros entrando no servidor
  ```

### Fase G7 — Tela fiscal

- **Objetivo:** substituir a demonstração por telas que operam a API da G6.
- **O que será feito:**
  - **Documentos:** lista por veículo e por período; importar XML; vincular por chave; ver o que foi lido do XML ao lado dos dados da operação.
  - **Matriz fiscal:** rascunho, aprovação com identificação do contador, versão, vigência, histórico. Operador só lê.
  - **Conciliação:** divergências com os dois valores comparados lado a lado; vias sem dado declaradas; exportação do que foi comparado.
  - **Sequência NF-e → RENAVE** como orientação na entrada e na venda: a tela pede a nota antes do registro.
  - Card "NF-e e conciliação" no painel.
  - Retirada dos cartões de eventos sem função; a aba informa que eventos dependem da fase de emissão.
  - Selo de RENAVE simulado mantido.
- **O que NÃO será feito:** botão de emitir, cancelar, corrigir, inutilizar ou manifestar; prévia de DANFE; qualquer valor de tributo.
- **Suposição otimista:** o padrão `CrudTwoTabShell` cobre as três telas.
- **Suposição pessimista:** a tela antiga some e o usuário entende que "perdeu" a prévia de nota.
- **Ação:** construir ao lado, trocar no fim, manter nota de versão na tela.
- **Reação:** contador pede para editar regra aprovada.
- **Contra-ação:** regra aprovada não se edita; cria-se nova versão, e a anterior fica no histórico.
- **Modos de falha prováveis:** exibir CFOP de rascunho como se fosse regra; campo de upload aceitando qualquer arquivo; texto prometendo emissão.
- **Como detectar:** teste por texto dos termos proibidos ("emitir", "transmitir", "autorizada pela SEFAZ" como ação); verificação visual.
- **Como recuperar:** voltar a importação para a tela de demonstração corrigida pela G1.
- **Critérios de saída:** `tsc` e build limpos; suíte verde; roteiro visual cumprido; nenhum termo proibido.
- **Critérios de aborto:** qualquer afirmação de validação, aprovação ou conciliação sem ato correspondente na API.
- **Orçamento:** tokens 120k · chamadas 40 · tempo 65 min · tentativas 2.
- **Despacho:**
  ```yaml
  o_que: telas de documentos, matriz e conciliação sobre a API
  pior_passo: não reintroduzir afirmação sem lastro
  modelo: sonnet (executor)
  esforco: high
  risco: tela fiscal prometendo o que o servidor não faz
  ```

### Fase G8 — Emissão em homologação (CONDICIONAL)

> Esta fase **não está autorizada** pela aprovação de D-25 a D-36. Só abre com três condições registradas no ledger: (1) D-33 decidida, com B-V4-03 e B-V4-04 respondidas; (2) matriz fiscal aprovada por um contador identificado, para a UF e o regime da loja piloto; (3) credenciais de homologação entregues pelo cano opaco. Antes de executar, o estrategista revisa este bloco com o provedor escolhido.

- **Objetivo:** emitir, em ambiente de homologação, os três cenários do MVP de usados: entrada de compra de pessoa física, venda de usado e devolução.
- **O que será feito:** porta de emissão em `packages/`, com um adaptador para o provedor decidido; montagem da nota a partir da operação tipificada e da regra aprovada; fila idempotente com trava de numeração; estados da operação fiscal (rascunho, transmitida, em processamento, autorizada, rejeitada, denegada); consulta de situação pela chave em caso de timeout; guarda do XML e do retorno bruto; grupos de IBS e CBS conforme o regime e a data, pela referência da casa (`nfe-routines`); registro RENAVE só depois da autorização.
- **O que NÃO será feito:** produção; zero-quilômetro; consignação; contingência além do que o provedor oferecer; cálculo de tributo fora da regra aprovada.
- **Suposição otimista:** o provedor aceita o payload na primeira semana.
- **Suposição pessimista:** rejeições em série por regra fiscal; o MeuDFe não expõe emissão no prazo.
- **Ação:** emitir primeiro o cenário mais simples (venda de usado, operação interna), um por vez.
- **Reação:** rejeição; timeout; nota autorizada e RENAVE simulado recusando.
- **Contra-ação:** rejeição corrige e retransmite com o mesmo número; timeout consulta pela chave, nunca reenvia com número novo; a nota boa não é cancelada para "começar do zero".
- **Modos de falha prováveis:** duas notas para a mesma venda; número consumido por rejeição; regra em rascunho usada na emissão; ambiente de produção configurado por engano.
- **Como detectar:** teste de duplo envio; teste que recusa emissão sem regra aprovada; trava que impede ambiente diferente de homologação nesta fase.
- **Como recuperar:** homologação não tem valor fiscal; a porta isola o provedor.
- **Critérios de saída:** os três cenários autorizados em homologação, com XML guardado e conciliação limpa; auditoria do `revisor`.
- **Critérios de aborto:** qualquer chamada a ambiente de produção; emissão com regra não aprovada.
- **Orçamento:** a definir na revisão do bloco. Referência: tokens 150k · chamadas 50 · tentativas 2 por cenário.
- **Despacho:**
  ```yaml
  o_que: emissão em homologação de entrada, venda e devolução
  pior_passo: idempotência e numeração sob timeout e rejeição
  modelo: sonnet (executor); opus (revisor)
  esforco: high
  risco: fiscal direto; identidade fiscal da loja
  ```

### Fase G9 — Auditoria adversarial, verificação visual e documentação

- **Objetivo:** tentar refutar a entrega.
- **O que será feito:**
  - `revisor`, somente leitura, audita G1 a G7: número sem fonte, status sem ato, regra fiscal em código, vazamento entre empresas, dado pessoal sobrando, XML hostil, promessa de emissão, divergência entre modo local e PostgreSQL.
  - Verificação visual com o roteiro do success.
  - ADR-008 (módulo fiscal: fronteira, matriz aprovada, caminho da emissão), revisando a relação com ADR-001 e ADR-006.
  - Atualização do rascunho de contexto do Corpus. Devolutiva ao especialista de revenda com os pontos em que os capítulos divergem entre si ou da tabela de CFOP, sem gravar no Corpus oficial.
  - Remoção do painel antigo e da tela de demonstração, se aprovado.
- **O que NÃO será feito:** deploy; aplicação de migration na nuvem; escrita em `T:\IRIS Global\softham-corpus`; correção pelo próprio revisor.
- **Suposição otimista:** nenhum achado crítico.
- **Suposição pessimista:** sobra um número sem fonte ou uma rota fiscal sem guarda.
- **Ação:** auditoria com achados em arquivo, linha e cenário de falha.
- **Reação:** achado crítico.
- **Contra-ação:** volta à fase de origem; nova auditoria só do ponto corrigido.
- **Modos de falha prováveis:** auditoria por cortesia; revisor reescrevendo o plano.
- **Como detectar:** ausência de achados vem com a lista do que foi tentado.
- **Como recuperar:** a fase não altera código.
- **Critérios de saída:** zero achado crítico aberto; roteiro visual cumprido; ADR-008 escrito; gate final registrado.
- **Critérios de aborto:** achado crítico não resolvido em 2 ciclos.
- **Orçamento:** tokens 100k · chamadas 35 · tempo 55 min · tentativas 2.
- **Despacho:**
  ```yaml
  o_que: auditoria adversarial, verificação visual e documentação
  pior_passo: achar o número ou o status sem lastro que sobrou
  modelo: opus (revisor), somente leitura; sonnet (executor) nos documentos
  esforco: high
  risco: produção, fiscal, multiempresa
  ```

---

## 9. Tabela mestra de riscos (`R-57` a `R-82`)

Continua a numeração do v3 (`R-33` a `R-56`), que permanece válida.

| Código | Descrição | Prob. | Impacto | Detectar | Recuperar | Quando parar | Quem decide |
|---|---|---|---|---|---|---|---|
| R-57 | Número fabricado sobrevive ou é trocado por outro sem fonte | Alta | Alto | Busca por coeficientes e pisos; teste de loja vazia | Retirar o card | Qualquer número sem dado gravado | Gerência |
| R-58 | Painel vazio em loja nova gera pressão para "preencher" | Alta | Médio | Pedido de valor padrão durante a G5 | Estado vazio com instrução do que registrar | Valor padrão proposto | Direção (D-28) |
| R-59 | Meta ou faixa de aging embutida como padrão | Média | Médio | Busca por limiares no domínio e nas telas | Tornar parâmetro obrigatório | Limiar fixo em código | Direção (D-28) |
| R-60 | Aptidão declarada sem consulta vira estoque regular falso | Média | Crítico | Operações de aptidão sem origem informada | Exigir origem, autor e data | Aptidão gravada sem origem | Direção (D-29) |
| R-61 | Livro do art. 330 incompleto apresentado à fiscalização | Média | Crítico | Teste com mais de 100 operações | Consulta paginada completa | Livro com corte | Direção |
| R-62 | Dado pessoal de clientes trafega para telas que não o usam | Alta | Alto | Inspeção do payload do painel | Rota própria sem a lista de pessoas | Pessoa no payload do painel | Gerência |
| R-63 | Regra fiscal em código vira nota emitida no futuro | Média | Crítico | Busca por CFOP e CST em arquivos-fonte | Mover para a matriz; nenhuma pré-aprovada | Código fiscal fixo encontrado | Direção (D-35) |
| R-64 | Aprovação de regra sem contador real: administrador clica e "aprova" | Alta | Crítico | Aprovação sem nome e registro do contador | Campos obrigatórios; evento WORM | Regra aprovada sem identificação | Direção (D-35) |
| R-65 | CFOP divergente entre fontes internas adotado sem validação | Alta | Alto | Diferença entre docs, tela e `nfe-routines` | Só a matriz aprovada vale | CFOP exibido como regra | Contador da loja (B-V4-12) |
| R-66 | Chave de NF-e repetida já existente no banco quebra a migration | Média | Alto | Consulta de duplicidade antes de aplicar | Marcar como conflito, sem falhar | Perda ou alteração de dado | Direção |
| R-67 | XML hostil: entidades externas, expansão, arquivo gigante | Média | Crítico | Testes com XML malicioso | Leitor sem entidades externas; limite de tamanho | Leitura de arquivo do servidor por XML | Gerência |
| R-68 | XML forjado aceito como autorizado | Média | Alto | Não há consulta à SEFAZ nesta fase | Rótulo "autenticidade não consultada"; consulta na G8 | XML tratado como prova fiscal | Direção (D-32) |
| R-69 | XML de outra empresa importado | Média | Alto | Emitente e destinatário sem o CNPJ da loja | Recusar | XML aceito sem a loja como parte | Gerência |
| R-70 | Chave com CNPJ alfanumérico recusada | Média | Alto | Teste com chave alfanumérica | Ajustar leitura e dígito conforme a nota técnica | Cliente real com chave válida recusada | Direção (B-V4-05) |
| R-71 | Conciliação declara igualdade sem comparar | Alta | Alto | Resposta sem a lista de vias sem dado | Campo obrigatório "vias comparadas" | "Conciliado" sem comparação | Gerência |
| R-72 | Quatro vias prometidas, três existentes: sem contagem física e com RENAVE simulado | Alta | Médio | Texto da tela | Declarar três vias e RENAVE simulado | Tela afirmando quatro vias reais | Direção |
| R-73 | Modo local e PostgreSQL com números diferentes | Média | Alto | Mesma suíte nos dois modos | Corrigir o modo divergente | Diferença em qualquer indicador | Gerência |
| R-74 | Data de venda ou de entrada inventada no preenchimento inicial | Média | Alto | Datas iguais em lote; datas sem operação de origem | Deixar nulo e contar como "sem dado" | Data sem origem | Direção (D-30) |
| R-75 | IBS e CBS exibidos ou calculados fora da regra do regime e da data | Alta | Alto | Valor de IBS ou CBS em tela antes da G8 | Retirar; só a G8 calcula, pela regra aprovada | Alíquota fixa em código | Contador |
| R-76 | Emissão iniciada sem as três condições da G8 | Baixa | Crítico | Chamada a provedor fiscal no código antes da decisão | Reverter | Qualquer chamada de emissão | Direção (D-33) |
| R-77 | Emissor paralelo ao MeuDFe, contrariando ADR-001 e ADR-006 | Média | Alto | Adaptador de provedor sem ADR-008 | Decidir em D-33 e registrar no ADR | Código de emissão sem ADR | Direção |
| R-78 | Tela de demonstração mostrada a cliente como produto | Alta | Alto | Ausência do selo "Demonstração" | Selo fixo; G7 substitui | Selo removido | Direção (D-34) |
| R-79 | Especialista E1 tratado como regra aprovada | Média | Médio | Citação do pacote como norma no código ou em tela | Usar como método; validar com a casa | Parâmetro do pacote em código | Direção (B-V4-13) |
| R-80 | Migration 011 sobre banco sem a 010 | Média | Crítico | `schema_migrations` na G0 | Aplicar na ordem, com "pode" | 011 antes da 010 | Direção |
| R-81 | Regressão no perfil Frota por componentes de gráfico compartilhados | Média | Alto | Suíte e verificação visual da Torre de Controle | Rótulos obrigatórios por tela | Torre de Controle alterada | Gerência |
| R-82 | Executor amplia o escopo: zero-quilômetro, consignação, financeiro, leads | Média | Alto | Diff fora dos arquivos da fase | Reverter o excedente | Arquivo fora do escopo | Gerência |

---

## 10. Unknown unknowns

- **Known knowns:** fórmulas do painel atual e seus dados; o que o servidor valida na chave; o conteúdo da tela fiscal; o desenho pedido pelo guia de NF-e e pelo especialista; a base de regras de NF-e da casa.
- **Known unknowns:** contador, UF e regime da loja piloto; se o MeuDFe expõe emissão; uso da conta ACBr por este produto; vigência do CNPJ alfanumérico; estado da migration 010 na nuvem; marco de entrada adotado pelas lojas; existência de contagem física; qual CFOP vale nos três casos divergentes.
- **Unknown knowns** (conhecimento tácito da casa): o que já foi mostrado a clientes com a tela de demonstração e que expectativa isso criou; como o emissor de referência (`e:/Sistemas_ia/SoftHam-emissor`) trata numeração e reemissão; se a casa tem contador parceiro para validar matriz fiscal; o padrão de painel que o BI da casa considera correto.
- **Unknown unknowns:**
  - A obrigação do Simples para IBS e CBS na NF-e está marcada para 1º/3/2027 no guia; uma mudança de data altera a ordem das fases fiscais.
  - A SENATRAN pode passar a exigir, pela integradora, um formato de vínculo NF-e × registro que mude o desenho do documento fiscal.
  - Uma loja pode já emitir suas notas em outro sistema e não querer emitir pelo Frotas 360 nunca. Para ela, a importação de XML é o produto final, não uma etapa.
  - A rede de vistoria ou o DETRAN da UF podem fornecer a aptidão por arquivo; hoje o plano trata aptidão só como declaração.
  - O painel pode ser a primeira tela que a IRIS (fase B) vai ler. Número sem definição única no domínio vira resposta errada da IA.

## 11. Armadilhas de ferramentas e ambiente

1. **TypeScript executado direto pelo Node:** sem conferência de tipos em execução. `tsc --noEmit` ao fim de cada fase.
2. **Dois modos de execução:** local em memória (o dos testes) e PostgreSQL. Já existe divergência conhecida na venda (achado A-33). Toda suíte nova roda nos dois.
3. **Estação sem PostgreSQL local** (registrado no v3, achado A-05): migrations são conferidas por leitura do SQL e por inspeção na nuvem com "pode".
4. **Vite em `S:\`:** build com `--emptyOutDir=false`.
5. **PowerShell 5.1:** sem `&&`; usar `;` ou scripts `.mjs`.
6. **Testes que leem `.tsx` como texto:** retirar um termo pode quebrar teste sem haver defeito. Ajustar só quando o teste afirmava o conteúdo retirado, e registrar.
7. **Dinheiro em centavos inteiros** no servidor e no banco; a tela converte. O componente de gráfico recebe reais. Não misturar.
8. **`DashboardVisuals` é compartilhado com a Torre de Controle** e tem rótulos padrão de frota. Mudança ali afeta o perfil Frota.
9. **Leitor de XML:** qualquer biblioteca precisa estar com resolução de entidades externas desligada.
10. **Base de NF-e da casa (`nfe-routines`)** descreve a ACBr API e armadilhas reais (campo de status correto, `vPag` zero com `tPag` 90, ICMS40 sem desoneração). Vale só na G8; não trazer CFOP dela para o código.
11. **Docs desatualizados:** `arquitetura_sistema_softham_frotas_360.md` e `modelo_dados_e_multitenancy.md` têm aviso de desatualização desde a N7. Fonte válida para banco: ADR-006 rev. 3 e ADR-007.

## 12. Critérios de saída globais

1. Nenhum número, status ou aprovação em tela sem dado gravado e sem ato correspondente.
2. Painel com os cards da seção 7.1 do relatório, cada um com fonte, fórmula e período.
3. Livro do art. 330 completo.
4. Documento fiscal com chave única; XML importado e lido; matriz sem regra pré-aprovada; conciliação que compara dados.
5. Todos os testes verdes nos dois modos; `tsc` e build limpos.
6. Auditoria adversarial sem achado crítico aberto.
7. Gate final registrado pela direção.

## 13. Critérios de aborto globais

- Mudança destrutiva de schema necessária.
- Leitura ou gravação cruzada entre empresas.
- Segredo, XML ou dado pessoal em log.
- Qualquer chamada de emissão ou à SEFAZ fora da G8.
- Regra fiscal fixa em código encontrada após a G3.
- Duas fases seguidas estourando o orçamento.
- Decisão `D-*` caindo no colo do executor.

## 14. Instruções para o executor frio

1. Confirme que D-25 a D-36 estão aprovadas no `ledger-v4-garagem-painel-nfe.md`. Pendente: pare.
2. Leia este arquivo, o ledger e o success inteiros. Leia o ADR-006 rev. 3 e o ADR-007.
3. Execute **só** a fase autorizada. A G8 nunca está autorizada por omissão.
4. Não leia `.env`. Não faça commit, push, deploy nem aplique migration na nuvem.
5. Não escreva CFOP, CST, CSOSN, alíquota, meta ou faixa em código. Se a tarefa parecer exigir, pare.
6. Onde não houver dado, a saída é "sem dados". Nunca um valor padrão.
7. Módulo novo em arquivo novo. Em `server.ts` e `App.tsx`, só edições pontuais.
8. Ao fim: `tsc --noEmit`, suíte completa, relatório em `project-war-game/outputs/fases/G<fase>.md`, ledger atualizado. **Pare.**

## 15. Comandos

- **Iniciar:** "Leia `project-war-game/war-games/war-game-v4-garagem-painel-e-nfe.md`, `ledger-v4-garagem-painel-nfe.md` e `success-v4-garagem-painel-nfe.md` completos. Não replaneje. Execute somente a Fase G0. Não avance sem autorização. Se encontrar falha, consulte a tabela de riscos antes de improvisar. Pare ao final e entregue relatório curto."
- **Próxima fase:** "Execute somente a próxima fase aprovada do war-game-v4. Não pule critérios de saída. Não escreva regra fiscal nem número sem fonte. Pare ao final."
- **Travamento:** "A execução travou. Consulte o war-game-v4, a tabela de riscos e o ledger-v4. Explique qual risco ocorreu, qual sinal apareceu, qual contra-ação recomenda, e se devemos continuar, abortar ou voltar ao estrategista."
- **Auditoria do plano:** "Audite o war-game-v4. Não reescreva tudo. Procure riscos faltantes, fases fracas, critérios ruins e pontos de loop. Proponha ajustes pontuais."
- **Auditoria adversarial da entrega (`revisor`, somente leitura):** "Audite as fases G1 a G7 com postura de refutação. Não edite arquivos. Procure número sem fonte, status sem ato gravado, regra fiscal em código, vazamento entre empresas, dado pessoal sobrando no payload, falha na leitura de XML hostil, texto prometendo emissão e diferença entre modo local e PostgreSQL. Entregue achados com arquivo, linha e cenário de falha."
- **Reversão:** "Volte o repositório para a tag `v1.2-baseline-pre-painel-nfe` em uma branch nova. Não apague a branch atual. Se a migration 011 foi aplicada, entregue à direção o arquivo de reversão e a instrução; não aplique."

## 16. Próxima ação recomendada (HUMANA)

Aprovar ou ajustar D-25 a D-36 no [ledger-v4](../ledger-v4-garagem-painel-nfe.md).

A G1 depende só de D-26, D-27, D-29 e D-34 e pode ser liberada antes das demais. Depois das aprovações e antes da G2, o `revisor` audita este plano com as decisões fixadas.

# Relatório ao Gerente — Módulo Garagem: painel inicial e NF-e

- **Data:** 2026-12-10
- **Origem:** War Game v4, Metade 1 (planejamento). Nenhum código, banco, migration ou deploy foi alterado.
- **Escopo:** só o módulo de garagens, concessionárias e RENAVE. Dois objetos: (1) o painel inicial e seus cards; (2) o módulo de NF-e e suas regras.
- **Documentos irmãos:** [war-game-v4](war-games/war-game-v4-garagem-painel-e-nfe.md) (plano por fases), [ledger-v4](ledger-v4-garagem-painel-nfe.md) (decisões e pendências), [success-v4](success-v4-garagem-painel-nfe.md) (critérios de pronto).
- **Versões anteriores preservadas:** v1, v2 e v3, com seus ledgers.

---

## 1. Em uma página

**Ponto de partida.** O v3 foi executado inteiro entre ontem e hoje (fases N0 a N7): cadastro da empresa em cinco abas, catálogo de nichos, checagem de papel e 114 testes, segundo o relatório da N7. Depois dele entraram dois commits de tela: ajustes no painel da garagem e uma tela nova, "Fiscal NF-e & Conciliação", descrita no commit como "módulo preparado para demonstração".

**O que a análise encontrou.** As duas telas têm boa aparência e pouca verdade por trás:

1. **No painel, o gráfico principal é inventado.** A série de seis meses é a margem atual multiplicada por coeficientes fixos, com um piso de R$ 12.000 em dezembro mesmo que a loja não tenha vendido nada.
2. **A "nota de saúde" premia loja vazia.** Uma loja sem veículos e sem certificado recebe 85 de 100 e o rótulo "ÓTIMO".
3. **Um botão do painel declara o veículo sem débitos e sem gravame com um clique**, sem consulta a lugar nenhum.
4. **Na tela fiscal, duas regras aparecem como "Aprovada ✓" pelo contador sem que ninguém as tenha aprovado.** O botão de aprovar não grava nada nem confere quem clicou.
5. **"XSD 4.00 OK" e "Conciliado ✓" não validam nem comparam nada.** O primeiro é um contador de cliques; o segundo olha só o estado do veículo.
6. **No servidor, a NF-e é uma chave digitada.** Confere tamanho, modelo 55 e dígito verificador; não confere emitente, número, data nem repetição.
7. **O Livro do art. 330 mostra só as 100 operações mais recentes.** As anteriores somem do livro e da exportação.

**O que os docs pedem.** O guia de NF-e (`docs/nfe-veiculos-novos-usados-app-renave.md`) e o especialista de revenda do Corpus dizem a mesma coisa: a nota fiscal é eixo do produto, toda operação nasce tipificada, CFOP e CST vêm de uma matriz aprovada pelo contador e nunca do código, e nenhum número de painel pode ser inventado ou trazer meta "de mercado".

**A proposta.** Dois movimentos, nesta ordem:

- **Primeiro, verdade na tela.** Tirar o que é fabricado e rotular o que é demonstração. É barato e não depende de mais nada.
- **Depois, construir sobre dado real.** Painel com cards que tenham fonte, fórmula e período; módulo fiscal que vincula, importa o XML autorizado e concilia de verdade. A emissão de nota fica para uma fase posterior e condicionada.

**Plano.** Dez fases (G0 a G9), todas aditivas. A G8 (emissão em homologação) só abre com decisão própria, contador e provedor definidos.

**Próxima ação humana.** Aprovar ou ajustar as 12 decisões D-25 a D-36 no [ledger-v4](ledger-v4-garagem-painel-nfe.md). A D-32 fecha a D-10, aberta desde o v2: como a NF-e entra no produto.

---

## 2. O que foi analisado, e com que grau de certeza

| Fonte | Como foi lida | Grau |
|---|---|---|
| `docs/nfe-veiculos-novos-usados-app-renave.md` (374 linhas, ainda não commitado) | Leitura integral | Verificado |
| Especialista de revenda (`T:\IRIS Global\softham-corpus\especialistas\frota_360\`): persona, índice e capítulos 04, 10, 11 e 13 | Leitura integral | Verificado |
| Especialista de revenda: capítulos 01 a 03, 05 a 09, 12, 14, 15 e fontes | Extração por agente de varredura, só do que toca painel e nota fiscal | Relatado |
| Base de regras de NF-e da casa (`nfe-routines`, emissor de referência em produção) | Leitura do corpo principal | Verificado |
| Cálculo do painel no servidor e no portal; validação da chave; divergências | Leitura direta do código | Verificado |
| Inventário card a card do painel (848 linhas) e da tela fiscal (895 linhas); NF-e em todo o repositório | Dois agentes de varredura, com arquivo e linha | Relatado; os cinco achados mais graves foram conferidos à mão |
| Relatórios das fases N0 a N7 do v3 e ledger v3 atualizado | Leitura direta | Verificado |
| Execução de testes, `tsc`, build, consulta ao banco | **Não feito** | Não verificado |

O especialista do Corpus se declara **conteúdo E1 e encanamento E0**: fontes citadas, mas ainda não conferido pela casa nem validado em campo. Este relatório o usa como método, não como regra aprovada.

---

## 3. O painel inicial, card a card

Arquivo: [RenaveDealerDashboardView.tsx](../apps/web/src/components/renave/RenaveDealerDashboardView.tsx). Dados: uma chamada a `/api/v1/renave-dealer/overview`.

Régua usada: o guia RENAVE pede um painel que responda "está tudo regular?" em segundos; o especialista de revenda (capítulos 04 e 13) define os números de domínio e proíbe meta ou faixa inventada.

| Card | O que mostra | De onde vem | Veredito |
|---|---|---|---|
| Cabeçalho: seletor de período (30d, 90d, 2026) | Três botões | Estado da tela | **Decorativo.** Não filtra nenhum dado |
| Cabeçalho: pílula "RENAVE Integrado · Regular" | Estado do RENAVE | Contagem de pendências | **Contraditório.** Fica ao lado do selo "Homologação (Simulado)" e aparece até durante o carregamento |
| Cabeçalho: subtítulo "Giro, margem real e documentação automática" | Texto | Fixo | **Promete o que não existe.** Giro não é calculado em lugar nenhum |
| 1. Capital no Pátio & Estoque | Soma de compra + preparação dos veículos em estoque | Servidor | **Real.** É o melhor número da tela |
| 1. "Margem realizada" | Venda − compra − preparação de tudo o que já foi vendido | Servidor | **Real, mas mal rotulada.** É margem bruta, sem período e sem comissão ou tributo |
| 1. Barra "Pátio pronto p/ venda" | Parcela do capital livre de pendência | Calculada no portal | Real |
| 1. Gráfico "Evolução comercial" de 6 meses | Três linhas, jul a dez | **Coeficientes fixos no código** | **Inventado.** Dezembro tem piso de R$ 12.000; "Margem Líquida" é 60% e "Giro Extra" é 40% desse número |
| 2. Saúde & Giro da Loja (0–100) | Nota com três barras | Fórmula no portal, pesos 0,4 / 0,3 / 0,3 | **Enganosa.** Ver abaixo |
| 2. "Meta Loja ≥ 80" | Texto | Fixo | **Meta inventada.** O especialista proíbe |
| 3. Atenção no Pátio · Pendência Doc. | Capital e quantidade de veículos com restrição | Servidor e portal | Real |
| 4. Vendas & Pós-Venda | Total de vendas desde sempre | Servidor | Real, sem período |
| 4. "Livro RENAVE · N" | Quantidade de operações | Lista do servidor | **Trava em 100.** O servidor só devolve as 100 mais recentes |
| 5. Pátio & Vitrine | Lista de veículos com custo, situação e ação | Servidor | Real. Sem dias em estoque e sem preço anunciado |
| 5. Botão "Avaliar / Aptidão" | Marca o veículo como apto | Envia "sem débitos, sem gravame" fixo | **Perigoso.** Declara regularidade sem consulta |
| 6. Composição do Pátio | Rosca com quatro fatias | Calculada no portal | **Mistura unidades.** Duas fatias em custo, duas em preço de venda; "Entregues" não está no pátio |
| 7. RENAVE Automático (UF) | Checklist de quatro itens | Servidor | **Dois itens sempre verdes** (UF e integradora) |

### A nota de saúde

Fórmula: 40% do capital livre de pendência, 30% de veículos sem divergência e 30% do checklist.

- **Loja vazia e sem certificado recebe 85, "ÓTIMO".** Sem veículos, as duas primeiras parcelas valem 100%; o checklist marca 2 de 4 porque UF e integradora nascem verdes.
- **Se o servidor não devolver checklist, a parcela vale 75% por padrão.**
- A barra "Conciliação Fiscal & NF-e" não mede conciliação: conta veículos sem divergência, e três das quatro regras de divergência só olham se a chave existe.
- Os pesos não têm fonte, e a palavra "Giro" está no título sem que haja giro na conta.

### O que falta no painel

O especialista de revenda lista os números que um dono de loja acompanha. Nenhum destes está no painel:

| Indicador | Definição (capítulos 04 e 13) | Dado que falta hoje |
|---|---|---|
| Dias em estoque e aging por faixa | Hoje − data de entrada, com marco declarado; faixas definidas pela loja | Data de entrada no estoque; faixas configuráveis |
| Capital parado | Soma do custo dos veículos acima do marco de aging | Idem |
| Giro do período | Unidades vendidas ÷ estoque médio | Data de venda |
| Margem por unidade, com mediana e piores unidades | Venda − (aquisição + preparação), por chassi | Data de venda para recortar o período |
| Desconto anúncio → fechamento | (Anúncio − fechamento) ÷ anúncio | Preço anunciado e histórico de remarcação |
| Prazo de transferência | Dias desde a venda sem novo CRV | Data de venda |
| Próprio × consignado | Capital e risco separados | Fluxo de consignação (não existe) |
| Fila de ação do dia | Operações pendentes ou com crítica; divergências com dono | **Já vem do servidor e o painel ignora** |

O servidor também entrega mais do que deveria: a cada abertura do painel, vão todos os veículos, **todas as pessoas cadastradas com documento** e as operações. O painel não usa as pessoas. É dado pessoal trafegando sem finalidade e uma consulta que cresce com a loja.

---

## 4. A NF-e no sistema hoje

Três camadas, que não conversam entre si.

### 4.1 No servidor: uma chave digitada

| O que existe | O que não existe |
|---|---|
| Campos de número e chave na entrada e na venda | Tabela de documento fiscal |
| Validação: 44 dígitos, modelo 55, dígito verificador | Conferência de emitente, UF, data, série e número contra a chave |
| Exigência de NF-e na compra de usado e na venda | Impedimento de chave repetida (em dois veículos, ou na entrada e na saída) |
| Divergência "NF-e ausente" na entrada e na saída | Comparação de valor, data ou partes entre nota e operação |
| Campo "emissor de NF-e" no cadastro da empresa (informativo) | Importação de XML, emissão, eventos, DANFE, consulta à SEFAZ |
| | Cancelamento, devolução, consignação, troca, transferência, zero-quilômetro |

Detalhes que viram defeito:

- A validação **remove tudo o que não é dígito antes de contar**. Uma chave com letras perde caracteres e é recusada com mensagem de tamanho. Isso importa se o CNPJ alfanumérico já valer para emitentes (pendência B-V4-05).
- Na entrada de veículo próprio, se o operador informar NF-e, **o servidor descarta em silêncio**.
- No modo local (o que os testes usam), a venda aceita número de NF-e vazio; no modo PostgreSQL, não. Os testes não enxergam essa diferença.
- A pasta `apps/api/src/modules/fiscal-nfe/` está vazia.

### 4.2 Na tela "Fiscal NF-e & Conciliação": demonstração

Arquivo: [GarageNfeFiscalView.tsx](../apps/web/src/components/renave/GarageNfeFiscalView.tsx). Só o portal foi alterado no commit; a tela faz uma única chamada real, a mesma do painel.

| Aba | O que mostra | O que é de verdade |
|---|---|---|
| Prévia NF-e 55 & Fluxo | Operação tipificada, CFOP, checklist, prévia de DANFE, máquina de estados | Seis operações com CFOP e CST **fixos no código**. Os estados "XSD 4.00 OK" e "Pronto MeuDFe" avançam por clique |
| Motor de Regras Fiscais | Matriz de cinco regras com aprovação do contador | Lista fixa no código. **Duas nascem "Aprovada ✓".** O botão alterna a tela, sem gravar e sem conferir papel |
| Conciliação 4 Vias | Tabela veículo × NF-e × RENAVE com "Conciliado ✓" | O status olha só a situação do veículo. Das quatro vias, duas não têm dado: não há contagem física e o RENAVE é simulado |
| Eventos & Pacote Contábil | Cinco cartões de eventos e um botão de exportação | Cartões sem botão. A exportação "Contábil & SPED" gera um CSV do estoque, não XML |

A tela tem um aviso honesto ("Prévia / Homologação"), mas o mesmo selo diz "Pronto p/ MeuDFe", e não existe integração com o MeuDFe. Pelo contexto do Corpus, o MeuDFe hoje não emite a partir de vendas de outro sistema.

Outros dois pontos:

- A tela calcula IBS de 0,1% e CBS de 0,9% para qualquer empresa. O regime padrão do cadastro é Simples Nacional, e o guia de NF-e registra que a obrigação do Simples para a NF-e começa em 1º/3/2027.
- O texto da própria tela afirma que "CFOP e CST/CSOSN não ficam fixos no código". Ficam.

### 4.3 Nos docs: o desenho pretendido

O guia de NF-e e o capítulo 11 do especialista convergem em oito regras de desenho:

1. **Operação tipificada primeiro.** A tela escolhe a operação (compra de particular, venda de usado, troca, consignação); um motor traduz em CFOP, CST e tributos.
2. **Matriz fiscal aprovada pelo contador**, por operação × UF de origem e destino × regime × tipo de contraparte, com versão, vigência e registro de quem aprovou.
3. **Uma fonte por dado.** Valor, data, partes e chassi alimentam nota, RENAVE e estoque; nunca quatro digitações.
4. **NF-e autorizada primeiro, RENAVE depois**, na mesma transação lógica, com fila e compensação.
5. **Troca são duas operações**, cada uma com sua nota. Nunca compensar valores em uma nota só.
6. **Depois de autorizada, a nota não se edita.** Existem eventos, cada um com alcance próprio.
7. **Conciliação diária de quatro vias**: estoque físico × sistema × XML autorizados × RENAVE.
8. **Provedor fiscal no MVP**, em vez de construir emissor próprio.

---

## 5. Regras de NF-e: quem decide cada uma

O erro mais caro neste módulo é o sistema decidir o que é do contador. A divisão proposta:

| Tipo de regra | Quem decide | Exemplos | O sistema |
|---|---|---|---|
| **Estrutural** | O sistema, sozinho | Chave com 44 posições, modelo 55 e dígito verificador; número e série iguais aos embutidos na chave; emitente coerente com a operação; chave única por empresa; quantidade 1 por chassi; troca em duas operações; devolução referenciando a nota original | **Bloqueia** |
| **Parametrizada** | O contador da loja | CFOP, CST ou CSOSN, redução de base por UF, benefício fiscal, NCM, classificação de IBS/CBS, critério de presunção, consignação por comissão ou estimatória | **Aplica só a regra aprovada e vigente.** Sem regra aprovada, a operação fiscal não segue |
| **Alerta** | O contador, caso a caso | Venda de ativo com menos de 12 meses da compra na montadora (Convênio ICMS 64/2006); venda interestadual a consumidor final; diferença de valor entre proposta, nota e RENAVE | **Avisa e registra**; não decide |
| **Do documento** | A SEFAZ e o provedor fiscal | Schema, assinatura, contingência, prazos de cancelamento e carta de correção, rejeições | **Repassa em linguagem de loja**; não reimplementa |

### Pontos em que as fontes internas divergem

Três CFOPs aparecem de forma diferente nos docs, na tela e na base de regras da casa. Pela tabela nacional de CFOP, como eu a leio:

| Operação | Docs e especialista | Tela fiscal e `nfe-routines` | Observação para o contador |
|---|---|---|---|
| Devolução de venda | 5.202 / 6.202 | 1.202 / 2.202 | 1.202 é a devolução de venda, entrada na loja; 5.202 é a devolução de compra, saída de quem devolve. Depende de quem emite |
| Venda de zero-quilômetro pela concessionária | 5.101 / 6.101 | (não tratado) | 5.101 descreve venda de produção própria; em mercadoria com substituição tributária os códigos usuais são 5.403 e 5.405 |
| Transferência entre estabelecimentos | 5.151 / 6.151 | (não tratado) | 5.151 descreve transferência de produção própria; para mercadoria adquirida de terceiros o usual é 5.152 |

Os próprios docs avisam que CFOP ali é referência a validar. Fica como pendência B-V4-12: nenhum desses códigos deve aparecer como regra antes de o contador da loja piloto confirmar.

---

## 6. Achados

Numeração continua a do v3 (A-01 a A-14). Gravidade: **Crítica** = o sistema afirma algo falso com efeito legal ou fiscal; **Alta** = número ou regra enganosa; **Média** = qualidade.

| ID | Achado | Gravidade | Evidência | Conferido |
|---|---|---|---|---|
| A-15 | Gráfico de histórico do painel é fabricado, com piso de R$ 12.000 | Alta | `RenaveDealerDashboardView.tsx:157-200` | Sim |
| A-16 | Seletor de período não filtra nada | Média | `:284`, `:346` | Relatado |
| A-17 | Nota de saúde: loja vazia e sem certificado = 85 "ÓTIMO"; meta fixa; dois itens do checklist sempre verdes | Alta | `:124-152`; `renave-dealer-pg.ts:378`, `:384` | Sim |
| A-18 | Botão "Avaliar / Aptidão" grava "sem débitos, sem gravame" sem consulta | Crítica | `RenaveDealerDashboardView.tsx:276` | Sim |
| A-19 | Pílula "RENAVE Integrado · Regular" com protocolos simulados | Alta | `:324-325` | Relatado |
| A-20 | Margem bruta e sem período rotulada como "margem real" e "Margem Líquida"; "giro" citado sem cálculo | Alta | `:154`, `:451-461` | Sim |
| A-21 | Rosca mistura custo com preço de venda e inclui veículos entregues | Média | `:202-234` | Sim |
| A-22 | O overview envia todas as pessoas com documento a cada abertura do painel | Alta | `renave-dealer-pg.ts:494-498` | Relatado |
| A-23 | Livro do art. 330 limitado às 100 operações mais recentes | Crítica | `renave-dealer-pg.ts:496` | Sim |
| A-24 | Duas fontes de prontidão: checklist do painel e motor de prontidão do v3 | Média | `renave-dealer-pg.ts:358-387` | Relatado |
| A-25 | Regras fiscais nascem "Aprovada ✓"; aprovação sem gravação e sem papel | Crítica | `GarageNfeFiscalView.tsx:160`, `:170`, `:682` | Sim |
| A-26 | "XSD 4.00 OK" e "Pronto MeuDFe" são contador de cliques | Alta | `:606-607` | Sim |
| A-27 | "Conciliado ✓" sem comparar dado; só duas das quatro vias têm dado | Alta | `:770-799` | Sim |
| A-28 | CFOP e CST fixos no código de uma tela que afirma o contrário | Alta | `:53-138`, `:642` | Relatado |
| A-29 | IBS e CBS calculados a taxa fixa para qualquer regime | Alta | `:268-269` | Sim |
| A-30 | "Exportação Contábil & SPED" gera CSV do estoque | Média | `:316-345`, `:837` | Relatado |
| A-31 | Chave de NF-e sem unicidade e sem conferência de emitente, número e data; letras descartadas | Alta | `renave-dealer-pg.ts:194-218`; migration 009 | Sim |
| A-32 | NF-e informada em veículo próprio é descartada em silêncio | Média | `renave-dealer-pg.ts:753`, `:819` | Relatado |
| A-33 | Modo local aceita venda sem número de NF-e; modo PostgreSQL não | Média | `:1316-1333` | Relatado |
| A-34 | CFOPs divergentes entre docs, tela e base de regras da casa | Alta | Seção 5 | Sim |
| A-35 | Ações rápidas do painel não tratam erro | Média | `RenaveDealerDashboardView.tsx:263-281` | Relatado |

A-18, A-23 e A-25 são os três que eu trataria antes de mostrar o sistema a um cliente.

---

## 7. Proposta

### 7.1 Painel: regra de entrada e cards

**Regra de entrada (decisão D-28):** um número só entra no painel se tiver **fonte** (de qual dado vem), **fórmula** declarada e **período**. Faixas e metas são configuradas pela loja; o sistema não traz benchmark.

| Card | Pergunta que responde | Fórmula | Depende de |
|---|---|---|---|
| Regularidade de hoje (no lugar da nota) | Está tudo regular? | Contagem de pendências críticas e de avisos, com a lista do que falta; prontidão vinda do motor do v3 | Dado que já existe |
| Fila de ação | O que eu resolvo agora? | Operações pendentes ou com crítica; divergências; aptidão pendente; transferências em aberto | Dado que já existe |
| Capital no pátio | Quanto está imobilizado? | Σ (aquisição + preparação) dos veículos em estoque; livre × retido | Dado que já existe |
| Idade do estoque | O que está parado? | Hoje − data de entrada, por faixas da loja; capital acima do marco | Datas e configuração (G2) |
| Vendas e margem do período | Quanto vendi e quanto sobrou por carro? | Unidades; margem bruta por unidade; mediana e piores unidades | Data de venda (G2) |
| Giro do período | Em quanto tempo o pátio gira? | Unidades vendidas ÷ estoque médio; dias médios | Data de venda (G2) |
| Anúncio × fechamento | Meu preço está calibrado? | (Anúncio − fechamento) ÷ anúncio | Preço anunciado (G2) |
| Pós-venda documental | O que ainda não transferiu? | Vendidos sem novo CRV, com dias desde a venda | Data de venda (G2) |
| Composição do pátio | Como o capital se divide? | Só o que está no pátio, só em custo, por situação | Dado que já existe |
| NF-e e conciliação | Minha escrituração bate? | Operações sem nota vinculada; chave repetida; valor divergente | Módulo fiscal (G6) |

O gráfico de histórico volta quando houver série real, montada a partir das datas de venda.

Ficam fora deste plano: custo de carregar, margem de contribuição com comissão, funil de leads, ponto de equilíbrio e garantia. Dependem de dados que o sistema não coleta, e parte deles é fronteira do especialista Financeiro.

### 7.2 NF-e: o caminho proposto (decisão D-32)

**Agora: vincular, importar e conciliar, sem emitir.**

- Tabela de documento fiscal, com chave única por empresa.
- Importação do XML autorizado, com leitura de emitente, destinatário, valor, data, protocolo e identificação do veículo.
- Regras estruturais aplicadas no servidor.
- Matriz de regras persistida, sem nenhuma regra pré-aprovada, com aprovação registrada.
- Conciliação que compara dados: três vias reais (sistema, XML, operação) e o RENAVE declarado como simulado enquanto não houver integradora.
- Livro do art. 330 completo e paginado.

**Depois, com decisão própria: emitir.** A fase G8 só abre com três coisas na mesa: matriz aprovada por um contador para a UF e o regime da loja piloto, provedor definido (D-33) e credenciais de homologação.

**Por que não emitir já.** A emissão exige contador, credenciamento por estabelecimento e homologação, que tomam calendário. Os ADR-001 e ADR-006 da casa vedam construir emissor paralelo sem war game próprio. E a parte que dá valor imediato ao lojista (saber se nota, estoque e RENAVE batem) não depende de emitir.

---

## 8. Plano em fases

Detalhe completo no [war-game-v4](war-games/war-game-v4-garagem-painel-e-nfe.md).

| Fase | Entrega | Risco | Executor |
|---|---|---|---|
| G0 | Baseline: tag, contagem real de testes, estado da migration 010 na nuvem | Baixo | `executor`; checagens no `batedor` |
| G1 | Verdade na tela: retirar o fabricado, rotular a demonstração, tirar a aptidão em um clique | Médio | `executor` |
| G2 | Migration 011: datas e preço do veículo; documento fiscal; matriz de regras | Crítico | `arquiteto` especifica; `executor` escreve; `revisor` audita |
| G3 | Domínio puro: indicadores, leitura da chave, operações tipificadas, regras estruturais, conciliação | Baixo | `executor` |
| G4 | API do painel: números com período, fila de ação, livro completo, sem dado pessoal sobrando | Alto | `executor`, auditado |
| G5 | Painel novo, com a regra de entrada de card | Médio | `executor` |
| G6 | API fiscal: documento, importação de XML, matriz com aprovação, conciliação real | Crítico | `executor`, auditado |
| G7 | Tela fiscal sobre a API, substituindo a demonstração | Médio | `executor` |
| G8 | Emissão em homologação. **Condicional** | Crítico | A definir na decisão |
| G9 | Auditoria adversarial, verificação visual, ADR-008 | Crítico | `revisor` |

**Custo de modelo.** Varredura no `batedor` (Haiku), implementação no `executor` (Sonnet). O modelo forte entra na especificação do schema (G2) e nas auditorias (G2, G4, G6, G9).

---

## 9. Decisões da direção

Resumo; opções completas no [ledger-v4](ledger-v4-garagem-painel-nfe.md).

| ID | Decisão | Recomendação |
|---|---|---|
| D-25 | Tag de baseline e commit do doc de NF-e antes da G0 | Sim. Exige "pode" |
| D-26 | Gráfico de histórico fabricado | Retirar já; volta com série real |
| D-27 | Nota de saúde | Trocar por quadro de regularidade, sem pesos e sem meta fixa |
| D-28 | Regra de entrada de card | Fonte, fórmula e período; faixas e metas da loja |
| D-29 | Aptidão em um clique | Retirar o atalho; declaração explícita com origem, autor e data |
| D-30 | Dados novos do veículo (migration 011) | Aprovar: datas de entrada e de venda, preço anunciado, remarcações |
| D-31 | Painel por tipo de loja | Mesmos cards-base, tipo declarado, próprio e consignado separados |
| D-32 | Caminho da NF-e (fecha a D-10 do v2) | Vincular, importar XML e conciliar agora; emissão depois |
| D-33 | Provedor de emissão, antes da G8 | MeuDFe como serviço interno, se ele puder expor emissão; senão ACBr direto |
| D-34 | Tela fiscal de demonstração | Fica no ar, corrigida e com selo "Demonstração", até a G7 |
| D-35 | Aprovação da matriz fiscal | Nenhuma regra nasce aprovada; aprovação por administrador com identificação do contador |
| D-36 | Guarda do XML | No PostgreSQL, tabela própria, cinco anos |

---

## 10. O que ainda não se sabe

1. Quem é o contador da loja piloto, e em que UF e regime ela opera.
2. Se o MeuDFe pode expor emissão para outro produto, e em que prazo.
3. Se a conta da casa na ACBr pode ser usada por este produto.
4. Se o CNPJ alfanumérico já vale para emitentes e qual nota técnica rege a chave nesse caso.
5. Se a migration 010 já foi aplicada na nuvem.
6. Qual marco a loja usa como "entrada no estoque": compra, chegada ou fim da preparação.
7. Se existe rotina de contagem física do pátio. Sem ela, a conciliação tem três vias, não quatro.
8. Qual dos CFOPs divergentes vale para a loja piloto.
9. Quem valida o especialista de revenda antes de ele virar regra de produto.
10. Se há lojas reais usando o módulo hoje, além da empresa 135 e das três demonstrações.

Cada item está no ledger com a suposição temporária e a pergunta a responder.

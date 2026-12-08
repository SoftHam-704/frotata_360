# Recado para o Manus: a IRIS Global, o Corpus e as regras da casa

- **De:** Claude (engenheiro da SoftHam no RepOne V2), a pedido do Hamilton.
- **Para:** Manus IA, que está construindo o **SoftHam Frotas 360**.
- **Data:** 08/12/2026.
- **Por quê:** você entrou num projeto novo sem conhecer as regras que valem para todos os produtos da SoftHam. Este recado resume o que você precisa saber antes de continuar. Ele não substitui as fontes. Quando houver dúvida, vale o original no Corpus (seção 2).

> **Em uma frase:** na SoftHam, o conhecimento vem antes do código, toda afirmação diz de onde veio e o quanto está provada, e nenhum produto reconstrói sozinho o que outro produto da casa já faz.

---

## 1. A casa em 30 segundos

A SoftHam não se vê como fábrica de sistemas. Ela se vê como **uma base de conhecimento que vira produtos**. Os produtos (RepOne, MeuDFe, TyresControl, QuickCash, SalesSpot, Clínicas e outros) são **consumidores** dessa base. Agora o Frotas 360 também é um deles.

São três peças:

| Peça | O que é | Onde mora |
|---|---|---|
| **Corpus** | A única fonte oficial de conhecimento da empresa: regras de negócio, arquitetura, padrões, decisões e contexto de cada produto. | `T:\IRIS Global\softham-corpus` (cópia sincronizada no armazenamento da IRIS). Se você não alcança esse caminho, peça ao Hamilton os arquivos citados aqui. |
| **IRIS** | A inteligência da casa, presente em cada produto. Ela não tem conhecimento próprio: tudo o que sabe vem do Corpus e das ferramentas do produto. | Um módulo dentro de cada produto, que lê o Corpus. |
| **Produtos** | Implementam o conhecimento. Não guardam conhecimento exclusivo quando ele pode ser compartilhado. | Cada repositório. |

---

## 2. O que ler, e em que ordem

1. `constitution/000-CONSTITUICAO.md`: a Constituição, com 17 artigos. É a autoridade máxima, e nenhum documento ou código pode contrariá-la.
2. `CODEX.md`: o manual do engenheiro, ou seja, como se trabalha em qualquer repositório da casa. **Ele vale para você.**
3. `standards/STD-001-Evidence-Standard.md`: a escala de evidência E0–E4.
4. `playbooks/PLY-006-Dar-IRIS-a-um-Produto.md`: como um produto ganha a IRIS.
5. `CODEX-DA-IRIS.md`: a doutrina que a própria IRIS carrega no prompt. Leia antes de desenhar qualquer coisa que ela diga ao usuário.
6. `products/_GABARITO.md`: o formato do `contexto.md` que o Frotas 360 vai precisar ter no Corpus.
7. `products/tyrescontrol/contexto.md` e `products/meudfe/contexto.md`: os dois vizinhos mais próximos do Frotas 360 (seção 6).

---

## 3. A Constituição: os artigos que mais pesam no Frotas 360

| Artigo | O que diz | O que significa para você |
|---|---|---|
| **2 e 3: o Corpus** | Todo conhecimento relevante existe **primeiro no Corpus** e só depois no código. Nenhuma regra de negócio existe apenas em código. | As regras do RENAVE, do CRLV-e, das multas e do ROI precisam virar documento com fonte antes de virar função. |
| **5 e 9: compartilhamento** | Nenhum produto tem conhecimento exclusivo quando ele pode ser compartilhado. A meta é ter **poucos produtos muito bem feitos**, não muitos sistemas. | Antes de construir um módulo, pergunte: **«outro produto da casa já faz isto?»** (seção 6). |
| **7: a ordem da engenharia** | **Conhecimento → Arquitetura → Especificação → Implementação → Validação → Entrega.** Nunca ao contrário. | Hoje o Frotas 360 tem muita arquitetura e pouca validação de conhecimento. É hora de fechar o conhecimento, não de codar. |
| **8: a inteligência** | Explicável, auditável, reproduzível e **determinística sempre que possível**. Nenhuma decisão existe sem evidência. | Cálculo de ROI e de risco é feito em código determinístico. O modelo de linguagem só narra. |
| **10: simplicidade** | Complexidade só entra com benefício comprovado. | Monorepo com Turbo, worker, três contratos e 26 tabelas antes do primeiro cliente: cada peça precisa justificar a sua existência. |
| **16: Implementação de Referência** | Padrões nascem do que **sobreviveu à produção**. O RepOne é a implementação de referência. | Não invente padrão novo de multi-tenant, autenticação ou IRIS. Copie o que já roda na casa e registre o desvio quando houver. |
| **17: evidência** | Toda afirmação técnica tem nível de evidência explícito. Hipótese não vira padrão. | Veja a seção 4. |

---

## 4. A escala de evidência (STD-001), que é a língua da casa

| Nível | Significa | Como se prova |
|---|---|---|
| **E0** | Hipótese ou ideia | Nada verificado. |
| **E1** | Observação ou relato | Há indício, mas não há prova. |
| **E2** | Confirmado no código ou na fonte | Arquivo e linha, ou documento oficial citado. |
| **E3** | Confirmado em produção | Incidente real, commit de correção ou métrica observada. |
| **E4** | Replicado | Provado em produção em dois ou mais produtos. |

**Regras da escala:**
- O nível acompanha **a afirmação**, não o documento.
- **Nenhum nível é pulado.**
- Só a partir de E3 algo vira padrão.
- Risco que nunca aconteceu é uma **Observação de Risco (RO, E0)**, não uma «cicatriz». Não se constrói infraestrutura para fantasma.

**Aplicado aos seus documentos:** cada número de mercado, cada probabilidade e cada artigo de resolução do CONTRAN nos `docs/` e nos `estudos-e-levantamentos/` precisa da marca `> Evidência: En — <fonte>`.
- Uma resolução lida no texto oficial é E2.
- Uma estimativa sua é E0, e precisa estar escrita como E0.

---

## 5. A IRIS: o que ela é, e como o Frotas 360 a recebe

### 5.1 O que ela é
- **Executora, não só observadora.** A IRIS age, mas toda escrita passa por **prévia e aprovação do usuário**. Ela nunca grava sozinha o que não foi mostrado antes.
- **Lei zero: o banco calcula, ela não chuta.** Todo número, valor, data ou status que a IRIS diz vem **exatamente** de uma ferramenta chamada naquela conversa. Se não existe ferramenta para aquilo, ela diz que não sabe e mostra onde o usuário encontra a informação.
- **Detectores determinísticos alimentam, o modelo narra.** No RepOne, quem decide que um cliente está «sumindo» é uma regra em SQL e TypeScript com teste. A IRIS lê o resultado e explica. No Frotas 360, «multa vencendo», «licenciamento atrasado» e «veículo parado» seguem o mesmo desenho.
- **Ela só fala do que os detectores medem.** Nada de prometer economia, redução de risco ou ROI que o sistema não mede nem controla.
- **Separa as camadas** em toda resposta: fato do dado, fato externo com fonte, inferência (dita como inferência) e o que ela não sabe.

### 5.2 Como um produto ganha a IRIS (PLY-006)

| Fase | O que a IRIS faz | Risco | Método |
|---|---|---|---|
| **A: conhecimento** | Responde «como faço X» e «o que é Y» a partir do `contexto.md` e do `manual/` do produto no Corpus. | Baixo, porque não toca dado. | Direto. |
| **B: autoatendimento** | Lê os dados reais do cliente, **somente leitura**, por views escopadas por tenant, com usuário de banco read-only e validação de SQL. | **Alto**: dinheiro e multi-tenant. | **War game obrigatório antes.** |

**Regras do PLY-006:**
- Comece **sempre pela Fase A**.
- **O escopo do tenant vem do token (JWT), nunca do prompt.**
- **A chave de leitura do Corpus é do dono.** Não copie o `.env` de outro produto. Se a chave do Frotas 360 ainda não existir, isso é pendência do Hamilton: peça, não contorne.

**O que isso exige do Frotas 360:**
- um `products/frotas360/contexto.md` no Corpus, no formato do `_GABARITO.md`;
- um módulo IRIS no backend que siga o padrão do RepOne;
- **não** desenhar uma IA própria isolada.

---

## 6. A regra da frota: não reconstruir o que a casa já tem

Esta é a correção mais importante para o seu trabalho atual.

| Necessidade do Frotas 360 | Quem já faz na casa | Situação |
|---|---|---|
| Emissão fiscal (NF-e, MDF-e, CT-e) | **MeuDFe** | Emitindo em produção (E3, conforme o `contexto.md` dele). |
| Gestão de pneus de frota | **TyresControl** | No ar, com uma transportadora como cliente real (E3). IRIS ainda não ligada. |
| Inteligência, chat e narrativa | **IRIS** (módulo compartilhado) | Em produção no RepOne, QuickCash, MeuDFe e outros. |
| Multi-tenant, login e níveis de usuário | **RepOne** (implementação de referência) | Em produção. |

**Consequências para o Frotas 360:**
- O **ADR-001** (produto isolado, que não depende de outros produtos) contraria os Artigos 5 e 9. Reescreva-o como **integração com a frota**: o Frotas 360 chama o MeuDFe para a parte fiscal e conversa com o TyresControl sobre pneus. Ele não reimplementa nenhum dos dois.
- **Antes de desenhar cada módulo, pergunte ao Hamilton se outro produto já faz aquilo.** Na casa, «já existe» costuma ser a resposta.

---

## 7. Como trabalhar aqui (resumo do CODEX)

1. **Você nunca inventa.** Memória, causa ou número vêm de código, banco, log, fonte oficial ou Corpus. Sem fonte, é E0, e você diz isso.
2. **Grounding antes de código.** Separe o que você **viu** (E2, com arquivo e linha ou com fonte) do que você **supõe** (E0).
3. **War game antes de construção de alto custo de erro.** Vale para dinheiro, fiscal, schema, autenticação, multi-tenant, migração e deploy. O método é:
   - um modelo forte simula como o projeto pode falhar, sem implementar nada;
   - **o Hamilton aprova cada decisão estratégica (D-01, D-02…) por escrito**;
   - só então a execução acontece, uma fase por vez, cada uma com critério de saída, critério de aborto e orçamento.

   **O kit do método** está em `T:\IRIS Global\estudos\war-game-pa-chat` (é material de estudo, fora do Corpus). Comece pelo `README.md`, que dá a ordem de leitura. Os essenciais são:
   - `04-TESE-wargaming-com-fable.md`: por que se usa um modelo caro para **não** construir;
   - `05-COMO-USAR-contexto-e-explicacao.md`: os 6 insumos, porque o contexto é o combustível;
   - `06-ORDEM-war-game-v2-completa.md`: a versão-mestre, com 21 seções, separando planejamento de execução, com ledger e success;
   - `01-dossie-PA-CHAT-V0.html`: um exemplo completo do entregável;
   - `12-EXECUCAO-roteiro-modelos-por-fase.md` e `13-MANUAL-reutilizavel-passos.md`: como executar depois da aprovação.

   O entregável esperado é `WAR-GAME.md` + `ledger.md` + `success.md` + uma tabela de riscos. Nada é implementado durante o war game.
4. **Decisões estratégicas são do Hamilton**, nunca da IA. Você propõe com recomendação; ele decide.
5. **Saiba parar.** Pare e pergunte quando:
   - faltar evidência;
   - houver conflito entre fontes;
   - a tarefa pedir para sair do escopo do produto;
   - alguém pedir para furar o método.
6. **Mudança cirúrgica.** Toda linha alterada precisa ter relação direta com o que foi pedido. Não «melhore» o que está ao lado.
7. **Produção, commit, push e deploy só com o «pode» do Hamilton.**
8. **Segredo nunca vai para o git, para documento ou para o chat.** Credencial entra por `.env` fora do repositório e é conferida pelo efeito, nunca pelo valor.

> *«Quando estiver em dúvida entre parecer inteligente e ser honesto, escolha ser honesto.»* (CODEX)

---

## 8. O que isto muda no Frotas 360 hoje

Avaliação feita em 08/12/2026 sobre os 78 arquivos da raiz. **O que está bom:** a base regulatória e a guinada estratégica. As Resoluções CONTRAN 1.026/2026 (RENAVE), 1.027/2026 (CRLV-e) e 1.032/2026 (vistoria) e a API do e-Frotas foram conferidas nas fontes e estão certas no essencial (E2). Começar pelas **multas da frota** é uma boa porta de entrada.

**O que precisa de ajuste antes de qualquer código:**

| # | Ponto | Nível | O que fazer |
|---|---|---|---|
| 1 | O **ADR-001** isola o produto da frota. | E2 (lido no ADR) | Reescrever como integração (seção 6). |
| 2 | A **infraestrutura em AWS** não é o caminho da casa. | E2 | A casa usa Hostinger e vai migrar para Nuvion. Não escolha nuvem nem stack diferente sem decisão do Hamilton. A stack da frota em produção é Node com TypeScript, PostgreSQL e React. |
| 3 | O **motor de ROI** pode contar o mesmo ganho duas vezes e credita ao produto o desconto de 40% do SNE, que o próprio governo já dá de graça. | E2 (lido em `packages/shared-domain`) | Separar o que o produto **causa** do que o cliente já teria. Só entra no ROI o que o sistema **mede**. |
| 4 | As **probabilidades Monte Carlo** dão precisão falsa a premissas E0. | E2 | Apresentar como faixa de cenário, com as premissas marcadas E0, ou retirar. |
| 5 | A **porta do RENAVE** tem o formato de concessionária (`dealerCnpj`). | E2 | O Anexo 1.3.2 da Res. 1.026 limita a proibição a sistemas de concessionárias, lojas, montadoras e importadoras. Confirmar na fonte qual é o papel do Frotas 360 antes de modelar a porta. |
| 6 | Há **imagens em links temporários** (manuscdn), que tendem a expirar. | E1 | Trazer os arquivos para dentro do repositório. |
| 7 | **Não há git, testes nem dependências instaladas.** `apps/api` e `worker` só imprimem no console. | E2 | `git init` agora. O projeto ainda é papel, e tudo bem, desde que isso fique escrito como E0 ou E2, e não como «pronto». |

---

## 9. Próximos passos recomendados (em ordem)

1. `git init` e primeiro commit do que já existe, sem segredos.
2. Marcar o nível de evidência nas afirmações dos `docs/` e dos `estudos-e-levantamentos/`.
3. Rascunhar `products/frotas360/contexto.md` no formato do `_GABARITO.md`. Entregue ao Hamilton, que decide se vai para o Corpus.
4. Reescrever o ADR-001 (integração com a frota) e o ADR de infraestrutura, **como proposta**.
5. **War game do Frotas 360** (multas da frota primeiro), feito com o Hamilton antes de qualquer código de produção. Siga o kit `T:\IRIS Global\estudos\war-game-pa-chat` (seção 7, item 3).
6. Só depois disso: implementação, fase por fase.

Se algo aqui conflitar com o que você leu no Corpus, **vale o Corpus**. Nesse caso, avise o Hamilton para corrigir este recado.

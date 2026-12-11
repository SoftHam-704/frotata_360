# success v6 — o que faz o War Game da Garagem de balcão ser bom

## O plano é bom quando

- [x] Fases H0, HF, H1–H12 com objetivo, o que É e o que NÃO é feito, otimista/pessimista, ação/reação/contra-ação.
- [x] Diagnóstico com arquivo:linha conferido no código; o que não foi conferido está como hipótese (ledger §4).
- [x] Riscos reais (R-119 a R-150) com probabilidade, impacto, detecção, recuperação, quando parar e quem decide.
- [x] Critério de saída, critério de aborto e orçamento (tokens, chamadas, tempo, tentativas) por fase.
- [x] Despacho (modelo, esforço) por fase; crítico com `revisor` antes de consolidar.
- [x] Instruções para executor frio, com o que não tocar e as regras de dinheiro, WORM e Pgpool.
- [x] Toda regra legal com fonte primária ou marcada `[INDEFINIDO]` com fase de levantamento (HF).
- [x] Toda indefinição virou pergunta no ledger; toda escolha estratégica virou `D-*` (D-64 a D-81).
- [x] Versões anteriores preservadas (v1–v5 e adendos intocados).
- [ ] `revisor` auditou o plano (dinheiro, permissões, schema, estorno, pós-venda legal).
- [ ] Direção aprovou as `D-*` da fase a executar.

## Os NÃOs (qualquer um violado reprova)

- [x] Nada executado; nenhum código de produção; nenhuma migration aplicada; nenhum deploy; nenhum commit.
- [x] Sem caminho feliz: cada fase tem reação ruim e contra-ação.
- [x] Nenhuma incerteza escondida (INDEF-V6-*, H-V6-*, B-V6-*).
- [x] Nenhum fato inventado (prazos legais ficam "a confirmar" até a HF).
- [x] Nenhuma `D-*` decidida pela IA.
- [x] Planejamento e execução não misturados.

## Pronto para executar quando

- H0 e HF: D-64 e D-81 aprovadas.
- H1: D-64, D-69, D-80 aprovadas.
- H2 em diante: auditoria curta do plano pelo `revisor` sem achado crítico + `D-*` da fase (ledger §1.1).

## Definição de pronto por bloco

- **Bloco A (H1+H2):** nenhum valor pré-preenchido nem UF/cor/ano de reserva; moeda por função única testada; servidor recusa dinheiro inválido; textos dizem "simulado/interno"; Livro na tela completo e traduzido; `crvSecurityCode` em nenhuma resposta; toda rota da garagem confere papel pela matriz (teste com 3 papéis nos dois modos); CPF mascarado para OPERATOR; venda abaixo do custo só com gerente e motivo, com WORM; revisor sem crítico; publicado com "pode".
- **Bloco B (H3):** editar cadastro e custos com motivo e antes/depois no WORM; venda pede CRV e código quando faltam; sair do vinculado com comprovante; estorno de entrada e cancelamento de venda como operações novas (original intacta, um só por idempotência); confirmar transferência com data e comprovante, e desfazer só ADMIN; chave de saída repetida = 409; pessoa duplicada = 409 e sem sobrescrita; revisor sem crítico; publicado.
- **Bloco C (H4+H5):** 016 ensaiada, revisada e aplicada com "pode aplicar"; recompra abre ciclo com aptidão nova; venda anterior continua no período; painel idêntico para lojas sem recompra (comparação registrada); preço anunciado com histórico na tela; datas enviadas; importação com prévia, erros por linha, aptidão por linha e divergência de nota visível; publicado.
- **Bloco D (H6):** 017 aplicada; lançamentos só inclusão; soma igual ao cache sob concorrência; trava abaixo do custo e margens usam a soma; publicado.
- **Bloco E (H7):** 018 aplicada; soma de pagamentos = preço; troca cria veículo recebido sem pular aptidão/NF-e; comissão informada pelo gerente; margem bruta e contribuição com nome e fórmula; cancelamento desfaz tudo; publicado.
- **Bloco F (H8+H9):** prazos com artigo da HF ou "a confirmar"; comunicação de venda registrada; pessoas com endereço, IE e papéis; CNPJ alfanumérico tratado conforme a HF; publicado.
- **Bloco G (H10):** garagem e frota sem rolagem lateral de 390 a 1600 px, claro e escuro; chave NF-e com DV na hora; publicado.
- **Fechamento (H11):** revisor sem crítico no conjunto; `RELATORIO-GERENTE-v6.md` com as notas da persona do parecer.

## Gate humano final

- [ ] Áreas críticas passam · erro crítico corrigido · este success passa · **direção registrou o gate** no ledger v6.

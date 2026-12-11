# ledger v6 — Garagem de balcão

> Bloqueios, indefinições, hipóteses e decisões humanas do `war-games/war-game-v6-garagem-balcao.md`.
> Nada aqui vira código sem a direção responder. Nenhuma `D-*` é da IA.
> Formato de aprovação: `Aprovo D-XX conforme recomendação (a). Registre no ledger. Não implemente ainda.`
> Versão `v6` (2026-12-11). Ledgers v1–v5 preservados.

## 1. Decisões humanas (`D-64` a `D-81`) — GATE

A opção (a) é sempre a recomendada. Status inicial de todas: **pendente**.

| ID | Decisão | (a) Recomendada | (b) | (c) | Consequência de (a) | Status |
|---|---|---|---|---|---|---|
| D-64 | Escopo e ordem do v6 | 7 blocos publicáveis em série (A: H1+H2; B: H3; C: H4+H5; D: H6; E: H7; F: H8+H9; G: H10), cada um com revisor e "pode". Fora: proposta/reserva/sinal, contrato com cláusulas, anúncio/leads, consignação, financeiro, garantia, contagem física, FIPE, margem mínima, RENAVE real, emissão NF-e | v6 curto (A+B+C), resto num v7 | Tudo, com proposta e contrato | Valor cedo; 7 publicações (cada uma com risco de deploy); proposta/contrato ficam para war game futuro | aprovada (a) em 2026-12-11 |
| D-65 | Papéis da garagem | ADMIN ("Dono"), FLEET_MANAGER ("Gerente"), OPERATOR ("Balcão/Vendedor") com a matriz da H2 no servidor | Papéis novos: altera o CHECK de `002:21` (não aditiva) | Permissões configuráveis por empresa | Sem migration; não comporta um 4º perfil (ex.: despachante) sem novo war game | pendente |
| D-66 | Venda abaixo do custo | Servidor calcula o custo; OPERATOR 403; gerente/dono com motivo; WORM com custo e preço | Proposta pendente com aprovação assíncrona (exige "proposta", fora do v6) | Só aviso | Vendedor chama o gerente; até a H6 o custo é o lançado na entrada (R-123) | pendente |
| D-67 | Ciclos de estoque | Tabela de ciclos na 016; painel lê ciclos; recompra exige aptidão do ciclo | Uma linha por veículo; ciclos antigos das operações, custos "sem dado" | Proibir recompra | Troca/recompra honesta; custo: refazer a leitura do painel com prova de igualdade (R-128) | pendente |
| D-68 | Corrigir e desfazer | Nunca apagar nem reescrever: `CANCELAMENTO` novo com chave `cnc_<id>` e referência; só ADMIN; estorno só sem venda no ciclo; cancelamento só antes de confirmar transferência; aviso "registro interno; NF-e com o contador; RENAVE real a confirmar" | Marcar a original `CANCELADA` (UPDATE) | Não desfazer | Livro íntegro; só o dono desfaz; efeito real no RENAVE/SEFAZ fora | pendente |
| D-69 | Código de segurança do CRV | Só escrita; nunca em resposta, log, WORM ou exportação; "informado: sim/não"; troca só gerente/dono com motivo | (a) + cifrado com a chave do cofre (depende de D-60) | Como está | Fecha o vazamento já; segue em claro no banco | aprovada (a) em 2026-12-11 |
| D-70 | Dados pessoais nas telas | CPF mascarado para OPERATOR em listas, seletores e exportações; completo na ficha para gerente/dono; CNPJ de PJ inteiro; exportar pessoas só ADMIN; documento nunca no WORM | Tudo mascarado para todos | Como está | Mínimo necessário (LGPD); vendedor confere por nome e últimos dígitos | pendente |
| D-71 | Pessoas | Criar ≠ alterar (duplicado = 409); vazio não apaga sem "remover"; DV de CPF/CNPJ; trocar documento só gerente/dono com motivo; endereço/CEP/IE na 016; papéis escolhidos | Manter upsert e avisar | Como está | Fim da sobrescrita silenciosa; cadastros antigos inválidos pedem correção ao editar (R-149) | pendente |
| D-72 | Preparação | Lançamentos simples, só inclusão, correção por estorno; soma = preparo do ciclo (017) | OS completa (etapas, oficina, prazo, checklist) | Número único da entrada | Custo real por carro; sem gestão de oficina | pendente |
| D-73 | Comissão | Vendedor = usuário do sistema; comissão informada em reais por venda pelo gerente; despesa direta | Regra única da loja (base + percentual) calculada no servidor | Regra por vendedor | Nada inventado; (b) cabe depois se a 018 guardar valor + origem | pendente |
| D-74 | Pagamento, financiamento, troca | Linhas que somam o preço (servidor confere); financiamento com instituição; retorno separado; troca cria o veículo recebido em avaliação e só entra com aptidão e NF-e | Forma de pagamento em texto livre | Sem pagamento | Fechamento como o balcão faz; troca nunca pula trava | pendente |
| D-75 | Importação do estoque inicial | CSV, prévia, erros por linha; datas `INFORMADA`; aptidão por linha; sem chave NF-e entra com divergência visível; só ADMIN; 500 linhas; marcado importação | Chave obrigatória por linha | Não importar | Idade real do estoque desde o 1º dia; divergência visível até completar notas | pendente |
| D-76 | Pós-venda | 30/60 dias só com a contagem da HF (até lá "a confirmar", sem "vencido"); comunicação e transferência com data e comprovante; desfazer só ADMIN | Só "dias desde a venda" | — | Prazo com artigo; depende da HF | pendente |
| D-77 | Consignação (R-82) | Fora do v6; war game próprio (contrato eletrônico no RENAVE antes de anunciar) | Entra no v6 | — | Lojas de consignado não atendidas no v6 | pendente |
| D-78 | Migrations | 016 (ciclos + pessoa + pós-venda), 017 (preparação), 018 (venda), aditivas, uma por bloco; defaults da 009 ficam, com teste de valor explícito; números reservados; `--rehearse` e "pode aplicar" por migration | Uma 016 só | (a) + `DROP DEFAULT` de cor e UF | Três janelas pequenas de aplicação; defaults antigos ficam no DDL | pendente |
| D-79 | Celular | Cartões abaixo de `md`; chave com colar, grupos de 4 e DV na hora; entrada rápida no fim; câmera fora | (a) + leitura do código de barras pela API nativa do navegador | Só cartões | Sem dependência nova | pendente |
| D-80 | Textos do RENAVE simulado | "Registro interno nº … (RENAVE simulado, não enviado)"; novos números `SIM-`; Livro "Confirmada (simulada)"; sai o "RENAVE ✓" | Só textos, prefixo mantido | Esconder números | Ninguém confunde simulado com real; muda `fase16…:164` | aprovada (a) em 2026-12-11 |
| D-81 | Fontes jurídicas da garagem | Fase HF (Opus, fonte primária) antes de prazo ou texto legal novo | Só o corpus | — | ~2 h de Opus; H8 espera a HF | aprovada (a) em 2026-12-11 |

### 1.1 Gates por fase

| Fase | Exige |
|---|---|
| H0 | D-64 |
| HF | D-81 |
| H1 | D-64, D-69, D-80 |
| H2 | D-65, D-66, D-70 + auditoria curta do plano pelo `revisor` |
| H3 | D-68, D-71 |
| H4 | D-67, D-78 (+ resposta a B-V6-03) |
| H5 | D-75 |
| H6 | D-72 |
| H7 | D-73, D-74 |
| H8 | D-76 + HF concluída |
| H9 | D-71, D-70 |
| H10 | D-79 |
| H12 | TE e T10 do v5 executados + "pode" próprio |

Para liberar só o que não mexe em nada: `Aprovo D-64 e D-81 conforme recomendação (a).`
Para liberar também o lote 1: `Aprovo D-64, D-69, D-80 e D-81 conforme recomendação (a).`

## 2. Bloqueios e indefinições (`B-V6-*`)

| ID | O que falta | Por que importa | Fase | Suposição temporária | Risco de assumir errado | Pergunta à direção |
|---|---|---|---|---|---|---|
| B-V6-01 | Há cliente real usando a garagem hoje? | Muda o cuidado com H2 (papéis) e com o preenchimento dos ciclos | H0, H2, H4 | Só a empresa 135 (ledger v4, B-V4-10, 10/12) | Tirar ação de usuário real sem aviso | Algum cliente já opera a garagem? |
| B-V6-02 | Reserva dos números de migration 016–018 | O mapa do v5 (T6) previa "014", número que foi usado nos prazos; outra frente pode pegar 016 | H0, H4, H6, H7 | 016–018 reservados para o v6 a partir da aprovação de D-78 | Duas migrations com o mesmo número | Confirma a reserva? O mapa usará 019+? |
| B-V6-03 | D-37 (papéis próprios no lugar do `webadmin`) roda antes da 016? | Recado do Supervisor (10/12): senha do `webadmin` vazada em 27/11; a 015 foi aplicada com o papel atual | H4 | Aplicar a 016 como a 015, se a direção mandar | Credencial vazada usada em mais uma alteração de schema | Executa a D-37 antes da 016? |
| B-V6-04 | UF e regime da primeira loja (herdado B-V4-02) | Sem UF padrão, a loja precisa configurar a UF; taxas e regras locais por UF | H1 | UF obrigatória na configuração | Loja sem UF não consegue cadastrar | Qual UF/regime do piloto? |
| B-V6-05 | Empresa de demonstração do v5 (TE/T10) | H12 depende dela; não há `modo_demonstracao` em nenhuma migration | H12 | H12 espera | Seed em empresa errada | Quando roda o TE do v5? |
| B-V6-06 | O vendedor (OPERATOR) pode ver o custo do carro? | A matriz da H2 mostra custo a todos (o balcão precisa saber se está abaixo do custo) | H2 | Vê | Dono não quer que o vendedor veja a margem | O vendedor vê custo e margem? |
| B-V6-07 | Retenção de dados de pessoas sem negócio concluído (LGPD) | Cadastro de interessados cresce sem finalidade | H9 | Sem exclusão no v6 (vínculos e WORM) | Pedido de exclusão sem resposta | Política de retenção da casa? |
| B-V6-08 | Base de comissão das lojas-alvo | Define se a D-73 (b) vale a pena depois | H7 | Valor informado | Gerente fazer conta à mão | Como as lojas-alvo pagam comissão? |

## 3. Itens `[INDEFINIDO]` (fonte oficial necessária; respondidos na HF)

| ID | Pergunta | Fonte a consultar | Efeito no sistema | Fase |
|---|---|---|---|---|
| INDEF-V6-01 | Termo inicial e forma de contagem dos 30 dias do art. 123 §1º (CTB) | Planalto, CTB compilado | Prazo do comprador | HF → H8 |
| INDEF-V6-02 | Os 60 dias do art. 134 contam da venda ou depois dos 30 dias? | Planalto, CTB compilado; Lei 14.071/2020 | Prazo da comunicação | HF → H8 |
| INDEF-V6-03 | A saída por venda no RENAVE supre a comunicação de venda do art. 134? | Res. CONTRAN 1.026/2026; manuais SENATRAN | Texto e ação "comunicar venda" | HF → H8 |
| INDEF-V6-04 | O RENAVE prevê cancelamento/retificação de entrada e saída? Por quem, em que prazo? | Res. CONTRAN 1.026/2026; atos SENATRAN | Texto do estorno/cancelamento (H3) | HF → H3 (texto) |
| INDEF-V6-05 | Como o estoque pré-existente à adesão entra no RENAVE | Res. CONTRAN 1.026/2026 (transição) | Texto e regra da importação | HF → H5 |
| INDEF-V6-06 | Artigos da Res. 1.026/2026 citados nas telas (11, 15, 16, 18) batem com o texto oficial? | DOU / gov.br | Rótulos "Art. 15/16/18" | HF → H1 (ajuste posterior) |
| INDEF-V6-07 | CNPJ alfanumérico: vigência e DV (herdado B-V4-05) | Receita Federal | Pessoa PJ e validador `isValidCnpj` | HF → H9 |
| INDEF-V6-08 | Cancelar venda com NF-e já emitida: cancelamento (prazo) ou devolução | Contador da loja / Especialista Fiscal | Só aviso; nada é emitido no v6 | fora (contador) |
| INDEF-V6-09 | Leitura do código de barras da DANFE pela câmera nos aparelhos-alvo | Teste em aparelho | D-79 (b) | H10 (se aprovada) |

## 4. Hipóteses não confirmadas (`H-V6-*`)

Nunca promover a fato sem a verificação indicada.

| ID | Hipótese | Origem | Como confirmar | Fase |
|---|---|---|---|---|
| H-V6-01 | Produção ainda tem só a empresa 135 com ~4 veículos e ~5 operações | ledger v4, B-V4-10 (10/12) | Contagem da H0 | H0 |
| H-V6-02 | "Lista de pessoas só carrega ao abrir a tela" e "entrada = 3 telas e ~25 interações" | parecer A13 | Conferência no navegador | H10 |
| H-V6-03 | O comportamento no celular é o descrito no parecer | parecer (o app não foi rodado; nem nesta Metade 1) | Chrome 390 px | H1, H10 |
| H-V6-04 | Só `fase16…:164` afirma o prefixo `RENAVE-ENT-`; outros testes afirmam textos que H1 troca | busca nesta Metade 1 (prefixo conferido; textos não varridos) | Rodar a suíte na H1 | H1 |
| H-V6-05 | O painel por ciclo dá os mesmos números para loja sem recompra | desenho da H4 | Comparação antes/depois | H4 |
| H-V6-06 | Os estados atuais de `stock_state` (`009:46-59`) bastam para o v6 (cancelar venda volta a `EM_ESTOQUE`), sem mudar o CHECK | leitura da 009 | Spec da 016 | H4 |
| H-V6-07 | A integradora real aceita estorno/cancelamento | nenhuma fonte | HF item 4; contrato com integradora (D-09) | HF |
| H-V6-08 | Há usuários OPERATOR na produção | ledger v4 diz 1 usuário (ADMIN) | Contagem da H0 | H0 |
| H-V6-09 | Nenhuma tela além do cadastro usa `crvSecurityCode` | busca em `apps/web/src` nesta Metade 1 (só `apiClient.ts:1453`, `GarageStockCrud.tsx:54,70,196,758-759`) | Repetir a busca na H1 | H1 |
| H-V6-10 | A conciliação fiscal por operação já suporta ciclos | `fiscal-garage-adapter.ts:134-176` separa por operação | Teste na H4 | H4 |

## 5. Evidências do diagnóstico (conferidas por leitura em 2026-12-11)

O detalhe com arquivo:linha está no war game, seção 1.1. Achados novos desta Metade 1 (não estavam no parecer):

| ID | Achado | Evidência |
|---|---|---|
| N1 | Servidor não valida dinheiro (venda aceita 0; sem conferência de inteiro) | `renave-dealer-pg.ts:1071-1079,1142,998`; tela `GarageOperationsViews.tsx:411` |
| N2 | Recompra reaproveita a aptidão do ciclo anterior | `renave-dealer-pg.ts:948-956,1122-1137` |
| N3 | Nova entrada apaga `sold_at` da venda anterior; venda some do período | `renave-dealer-pg.ts:988-989`; `renave-dealer-panel.ts:109-131` |
| N4 | Modo memória diverge do PG (venda sem trava de gravame; pessoa sem atualizar cidade/UF/papéis) | `renave-dealer-pg.ts:1675-1683` × `:1102-1107`; `:1473-1477` × `:704-711` |
| N5 | Taxas da UF também com `Number()` | `GarageOperationsViews.tsx:725-727` |
| N6 | Chave de saída já ligada a outro veículo devolve `linked: true` sem ligar | `fiscal-garage-adapter.ts:49-68,79` |
| N7 | CNPJ alfanumérico recusado em pessoa (letras removidas) | `br-validators.ts:28`; `renave-dealer-pg.ts:689` |
| N8 | "Marcar vinculado" grava débito sempre e apaga a nota de aptidão | `renave-dealer-pg.ts:1233-1241` |
| N9 | Confirmar CRV sem data informada, sem comprovante e sem operação na fila | `renave-dealer-pg.ts:1189-1222` |

Itens do parecer conferidos por amostra: B1, B2, B3, B4, B5, B6, B7, B8, B9, B10, A1, A3, A5, A6 (corpus), A7, A9, A10, A11, A13 (grade 880 px), A14 e "incomoda". Não conferidos: parte de A13 (H-V6-02) e A4 só pelas abas do cockpit (`ActionCockpit.tsx:250-256`).

## 6. Herdados de versões anteriores (continuam abertos)

- `D-09` (integradora RENAVE) — RENAVE segue simulado.
- `D-33` / G8 — emissão de NF-e fora do v6.
- `D-37` — papéis próprios no lugar do `webadmin` (ver B-V6-03).
- `D-60` — troca da `VAULT_MASTER_KEY_HEX` de produção (pré-requisito de D-69 (b)).
- `B-V4-02` — UF e regime da loja piloto (B-V6-04).
- `B-V4-05` — CNPJ alfanumérico (INDEF-V6-07).
- `R-82` — escopo (consignação etc.), agora D-77.
- v5 TE/T10 — empresa e dados de demonstração (B-V6-05).

## 7. Reserva de numeração

| Recurso | Faixa reservada ao v6 | Observação |
|---|---|---|
| Decisões | D-64 a D-81 | última aprovada antes: D-63 |
| Riscos | R-119 a R-150 | v5 terminou em R-118 |
| Migrations | 016, 017, 018 | confirmar na H0 (B-V6-02) |
| Arquivos de teste | `fase53-*` a `fase60-*` | último existente: `fase52-t5-reauditoria.test.mjs` |
| Fases | H0, HF, H1 a H12 | v4 usou G, v5 usou T |

## 8. Log de versões

| Versão | Data | O que mudou | Motivo |
|---|---|---|---|
| v6 | 2026-12-11 | Plano inicial: H0, HF, H1–H12; R-119 a R-150; D-64 a D-81 (pendentes); achados N1–N9 | Parecer do gerente de concessionária ("não compraria hoje") e pedido da direção para transformar o balcão em ferramenta de uso real |

- 2026-12-11: D-64, D-69, D-80 e D-81 aprovadas pela direcao conforme recomendacao (a). Liberadas H0, HF e a auditoria do plano pelo revisor. Demais D-* seguem pendentes.

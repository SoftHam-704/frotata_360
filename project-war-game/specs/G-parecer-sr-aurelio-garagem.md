# Parecer do Sr. Aurélio — módulo Garagem (2026-12-11)

Persona: gerente de concessionária com 25 anos, exigente. Inspeção **somente por leitura de código, migrations, testes e war games** (o app não foi rodado no navegador; FiscalView, Mapa 27 UFs e leitura de XML não foram vistos em detalhe; não rodou a suíte). Conferido por Claude (amostra): B1, B2, B9 e a exposição do código de segurança do CRV em `/overview` procedem.

Veredito: **não compraria hoje**. Notas 0–10: Painel 6 · Estoque/cadastro 3 · Preparação 2 · Venda 2 · Documentação 3 · RENAVE/fiscal 3 · Pessoas 3 · Celular 4.

## Elogios (verificados pelo agente)
1. Painel não inventa número: compra zerada = "sem dado"; cada indicador devolve valor ou "sem dado" + contagem de excluídos; "?" com fonte/fórmula/período (`renave-dealer-panel.ts:122`, `garage-indicators.ts:6,129,236`, `GarageUiPrimitives.tsx:192-327`).
2. Sem meta de fábrica; faixas e limite de capital parado são da loja (`garage-indicators.ts:174`, `GarageSettingsPanel.tsx:125`).
3. Trava legal: sem aptidão limpa não entra (`renave-dealer-pg.ts:951`); com gravame/débito não sai (`:1102`).
4. Declaração de aptidão honesta, "Não é consulta ao DETRAN" (`GarageStockCrud.tsx:776-817`).
5. Clique duplo não vende duas vezes (`renave-dealer-pg.ts:923-950,1083,1136`).
6. Chave NF-e (DV + modelo 55) e chassi (17, sem I/O/Q) validados (`:206-252`).
7. Trilha WORM em toda operação; histórico de preço com motivo e autor (`011:125-156`).
8. Fiscal amarrado: regra só vale aprovada por contador (`011:352-434`); conciliação aponta chave duplicada/valor/data/partes (`fiscal-reconciliation.ts:13,159`).
9. Mês fechado no fuso de São Paulo (`garage-indicators.ts:433`).
10. Selo "RENAVE · Homologação (Simulado)" em toda tela da garagem.

## Reclamações — BLOQUEIA A COMPRA
- **B1** Valores pré-preenchidos: compra R$ 85.000 e preparo R$ 1.500 (`GarageOperationsViews.tsx:110-111`); ano 2024/2024, Prata, 25.000 km, UF PE (`GarageStockCrud.tsx:58-73`; apagar ano/KM grava 2024 e 0, `:191-194`); cidade "Recife" (`GaragePeopleCrud.tsx:48`).
- **B2** Moeda: `Number(v.replace(',', '.'))` (`GarageOperationsViews.tsx:136-137,397`): "85.000" vira 85,00; "85.000,00" vira 0. Servidor só exige valor > 0 (`:411`); venda abaixo do custo passa.
- **B3** Nada se corrige nem desfaz: não há rota de editar veículo/custo (`server.ts:1032-1168`); "CANCELAMENTO" existe só como tipo (`renave-dealer-pg.ts:41`).
- **B4** CRV e código de segurança "opcionais" no cadastro (`GarageStockCrud.tsx:752,760`), a tela de venda não pede (`GarageOperationsViews.tsx:412`), o servidor recusa a venda sem eles (`renave-dealer-pg.ts:1108`) e não há edição → carro invendável.
- **B5** "Estoque vinculado" sem saída: "Bloquear Venda" grava débito e muda estado (`renave-dealer-pg.ts:1232`); nenhuma rota reverte; venda e nova entrada recusadas (`:1090`,`:948`).
- **B6** Recompra de chassi já vendido (troca) impossível: chassi único por empresa (`009:95`), erro "Registro duplicado… AIT" (`server.ts:2580`), a tela de entrada só lista carros em avaliação (`:132`); o servidor sabe "novo ciclo" (`renave-dealer-pg.ts:358`) mas a tela não chega.
- **B7** RENAVE simulado (decisão do v4) mas textos enganam: "escrituração RENAVE roda automaticamente nos bastidores" (`GarageOperationsViews.tsx:175`), "operações enviadas à integradora" (`:747`), "Entrada registrada com sucesso! (Protocolo RENAVE-ENT-…)" (`:157`), selo verde "RENAVE ✓" (`GarageStockCrud.tsx:303`). Protocolo e código de estoque sorteados no servidor e gravados CONFIRMADA/200 (`renave-dealer-pg.ts:958,1020,1117,866`).
- **B8** `/overview` devolve `crvSecurityCode` de todos os carros (`renave-dealer-pg.ts:554,633`) sem checar papel (`server.ts:992`); venda, entrada, confirmar transferência e "vinculado" sem checagem de papel (`server.ts:1058-1130`); só mudar preço exige gerente (`renave-dealer-panel.ts:947`).
- **B9** Venda sugere custo × 1,12 fixo (`GarageOperationsViews.tsx:474`), ignora preço anunciado; "margem líquida" é bruta (venda − compra − preparo; `:438,534,537`).
- **B10** NF-e: emissão fora de escopo até G8 (decisão); mas a venda só confere DV e modelo (`renave-dealer-pg.ts:1075`), não o CNPJ nem o valor; mesma chave em duas vendas passa, a segunda fica sem vínculo e sem aviso (`fiscal-garage-adapter.ts:52-67`); a "via RENAVE" da conciliação é o próprio valor digitado (`:156`).

## ATRAPALHA O DIA A DIA
- **A1** Datas de entrada/pronto/venda e preço anunciado existem na API (`renave-dealer-pg.ts:899,1068`; `renave-dealer-panel.ts:945`) mas o cliente web não manda (`apiClient.ts:1812-1840`) e não há tela de preço. Efeito: estoque inicial com 0 dias; marco "pronto para venda" zera idade/capital/giro; "Anúncio × fechamento" vazio. Prometido na G4 do v4 e não chegou à tela.
- **A2** Preparação é um número digitado na entrada (`renave-dealer-pg.ts:978`); sem OS, fornecedor, lançamento posterior.
- **A3** Fila "Hoje na loja" não limpa: aptidão com débito grava REJEITADA_COM_CRITICA (`:865`), nenhum UPDATE na fila, painel conta como pendente para sempre (`renave-dealer-panel.ts:614`).
- **A4** Fila só fala de papel (`ActionCockpit.tsx:250`); não mostra encalhado, sem preço, retorno de cliente.
- **A5** Livro do art. 330 na tela = só as últimas 100 (`renave-dealer-pg.ts:634`); cor compara 'CONFIRMED'/'REJECTED' mas grava 'CONFIRMADA'/'REJEITADA_COM_CRITICA' (`GarageOperationsViews.tsx:853`); códigos crus.
- **A6** Pós-venda sem prazo legal: só dias desde a venda (`GarageHero.tsx:1137`, `ActionCockpit.tsx:196`); corpus traz 30 dias (comprador transferir) e 60 dias (comunicação de venda) (`09-documentacao-transferencia.md:84-94`); "Confirmar transferência" é um clique sem data/comprovante/volta (`ActionCockpit.tsx:813`, `GaragePanelContainer.tsx:206`).
- **A7** Pessoas: sem endereço/CEP/IE (NF-e); CPF só por tamanho (`renave-dealer-pg.ts:690`); papel fixo VENDEDOR+COMPRADOR (`GaragePeopleCrud.tsx:155`); CPF repetido sobrescreve nome/telefone/e-mail e apaga telefone em branco (`:704-711`); corrigir CPF cria outra pessoa; vendedor da loja não é cadastro nem tem comissão.
- **A8** Cadastro do carro: versão existe no banco (`009:37`) mas a tela junta em "Modelo / Versão"; faltam combustível, câmbio, FIPE, avaliação, laudo, foto, chave reserva, manual, observação.
- **A9** "Registrar venda" a partir do painel não leva o carro (`GaragePanelContainer.tsx:244`).
- **A10** Margem negativa escondida na lista (`GarageStockCrud.tsx:358`).
- **A11** Erro de banco chega cru como 500 (`server.ts:2568-2585`); texto de duplicado fala em "AIT".
- **A12** "Retido" é chute provisório (`renave-dealer-panel.ts:127`).
- **A13** Celular: Estoque/Pessoas em tabela com rolagem lateral (`CrudTwoTabShell.tsx:504`); chave de 44 dígitos na mão; entrada = 3 telas e ~25 interações; lista de pessoas só carrega ao abrir a tela (`:115`).
- **A14** UF padrão PE em todo lugar (`renave-dealer-pg.ts:254,629,769`).

## INCOMODA
Jargão (DERIVADA/NOTA_FISCAL `format.ts:156`, tipo cru no cockpit, "(APTO)", nome de tabela no "?" `renave-dealer-panel.ts:219`, "Art. 15/16"); valor nulo vira "R$ 0,00" nas telas de estoque/operação (`GarageStockCrud.tsx:75`, `GarageOperationsViews.tsx:37`); linha do tempo com Entrada antes de Aptidão (`ActionCockpit.tsx:681,705`); preparo some se compra é zero (`:613`); período sem "mês passado" (`GaragePanelView.tsx:50`).

## O que falta (ordem de peso no faturamento)
1 Fechamento (proposta, sinal, forma de pagamento, financiamento/retorno, troca que gera entrada do usado, vendedor/comissão, despesas, contrato/recibo). 2 Preparação por OS. 3 Precificação (preço anunciado com remarcação, margem mínima, encalhado, FIPE/avaliação). 4 Anúncio e leads. 5 Pós-venda documental (30/60 dias, comunicação de venda, despachante, taxas por UF no custo). 6 Consignação com contrato (R-82, fora de escopo por decisão). 7 RENAVE integrado e emissão NF-e (D-09, D-33, G8). 8 Contagem física do pátio. 9 Financeiro. 10 Garantia/pós-venda.

## As 10 exigências antes de entrar numa loja
1 Tirar todo valor pré-preenchido e o ×1,12. 2 Moeda BR com máscara; venda abaixo do custo só com aprovação do gerente conferida no servidor. 3 Editar veículo/custos com motivo e trilha; estornar entrada; cancelar venda; sair do "vinculado" com comprovante; confirmar transferência com data/comprovante/confirmação. 4 CRV e código de segurança na venda; recomprar chassi vendido (troca). 5 Preparação em lançamentos de OS que somam ao custo. 6 Telas de preço anunciado/remarcação e datas entrada/pronto/venda, com importação do estoque inicial com data real. 7 Venda completa e margem com nome certo. 8 Pós-venda com prazos 30/60 e comunicação de venda. 9 Segurança/LGPD: esconder código de segurança, permissão por papel, CPF mascarado, exportação restrita. 10 Textos honestos sobre RENAVE, Livro sem corte, situações traduzidas, fila que limpa o resolvido.

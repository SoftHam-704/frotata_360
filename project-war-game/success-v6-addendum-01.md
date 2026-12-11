# success v6 — adendo 01 (o que mudou no "pronto")

> Complementa `success-v6-garagem-balcao.md`. Onde divergirem, vale este. Plano: `war-games/war-game-v6-addendum-01-auditoria-e-hf.md`.

## O plano é bom quando (acréscimos)

- [x] Os 30 achados da auditoria têm destino explícito: acatado, refutado com evidência ou transformado em D-\* (plano do adendo, §2).
- [x] Os dois bloqueios têm solução desenhada: regra única de operação efetiva (§3) e migration 016 só inclusão (§4).
- [x] Os seis pontos sem decisão viraram D-82 a D-87, com (a)(b)(c) e consequência. D-88 a D-91 cobrem o que a auditoria exigiu além deles.
- [x] H1 começável sem D-\* pendente (§5 e §14).
- [x] Critérios de saída por código de saída (§9) e orçamento revisado para executor frio (§10).
- [x] Numeração de migrations, testes, decisões e riscos reservada (ledger do adendo, §8).
- [x] Os riscos que a auditoria disse faltarem estão na tabela (R-151 a R-162).
- [ ] `revisor` fez a conferência curta da §5 (APTO).
- [ ] Direção registrou "Aprovo o adendo 01 do v6 como plano da H1".
- [ ] Direção aprovou o lote da H2 antes da H2 e o lote B antes da H3-M.

## Os NÃOs (seguem valendo)

- [x] Nada executado nesta revisão: nenhum código, migration, commit, deploy nem `.env`.
- [x] Nenhuma D-\* nova decidida pela IA (todas pendentes).
- [x] Fato sem fonte primária ficou fora da regra: chave NF-e com letras (D-89, INDEF-V6-10).
- [x] Versões preservadas: plano, ledger e success do v6 não foram alterados.

## Pronto para executar quando (substitui a seção do success v6)

- **H1:** D-64, D-69 e D-80 aprovadas; P6 e P7 aprovadas; adendo aprovado para a H1; conferência curta APTO.
- **H2 em diante:** gates do ledger do adendo, §4.

## Definição de pronto por bloco (mudanças)

- **Bloco A (H1+H2), além do success v6:**
  - parser recusa "1500.50", "85.5", "1.50" e aceita "R$ 1.234,56";
  - venda com código de segurança diferente do gravado → 409;
  - CNPJ alfanumérico válido aceito em pessoa PJ, e pessoa antiga inválida continua legível;
  - textos C2, C3, C5, C6 e C7 corrigidos, e nenhum texto de venda diz "comunicado" ou "transferido";
  - recompra pela rota → 409 até a H4;
  - matriz por rota em tabela única, com teste de registro;
  - papel relido na gravação (D-83);
  - CPF mascarado também no Fiscal para OPERATOR (D-87);
  - lista de pessoas mascarada para todos e exportação no servidor;
  - motivo com documento → 422;
  - app sem `contratoGaragem` → 409 `APP_DESATUALIZADO`;
  - H0-bis feita e UF configurada;
  - C1–C6 e C8 com exit 0.
- **Migration 016 (H3-M):**
  - `frotas_app` sem UPDATE e DELETE na fila (pós-checagem);
  - `cancels_operation_id` com FK composta, CHECK e índice único parcial;
  - retrato preenchido e `NOT NULL`, com gatilho;
  - `.down` aborta com `CANCELAMENTO`;
  - ensaio fora de horário com exit 0;
  - aplicada com D-91 resolvida e "pode aplicar 016".
- **Bloco B (H3), além do success v6:**
  - todo leitor da fila usa a regra de operação efetiva (teste estático), exceto a contagem da chave de entrada;
  - "vender → cancelar → vender com a mesma nota" passa nos dois modos, sem `CHAVE_REPETIDA`;
  - compra, venda, nota, partes e datas só se corrigem por estorno (D-85);
  - Livro lê o retrato;
  - editar chassi, placa ou RENAVAM antes da entrada zera a aptidão;
  - publicado só com a 016 aplicada.
- **Bloco C (H4+H5):**
  - migration é a 017;
  - pós-venda em tabela de eventos só inclusão;
  - preenchimento só com operações efetivas;
  - espelho com escrita dupla e script de reparo entregues;
  - foto do painel antes e depois da 017 igual para loja sem recompra;
  - importação separa art. 16 e art. 15, com a data real do lançamento no Livro.
- **Blocos D e E:** migrations 018 e 019.
- **Bloco F:** nenhum texto mostra "vencido"; prazos de 30 e 60 dias como "estimado / a confirmar"; comunicação como evento separado.
- **Bloco G:** chave NF-e com letras só se a HF-bis confirmar a regra na fonte primária (D-89).

## Gate humano

- [ ] Conferência curta do `revisor` (H1) · lote H2 aprovado · lote B aprovado antes da H3-M · direção registrou cada gate no ledger do adendo.

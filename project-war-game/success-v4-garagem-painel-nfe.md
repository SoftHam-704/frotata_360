# Critérios de Sucesso — War Game v4 (Módulo Garagem: painel e NF-e)

## 1. Qualidade do próprio War Game v4 (Metade 1)

- [x] Fases claras (G0 a G9), cada uma com "o que será feito" e "o que NÃO será feito".
- [x] Ação, reação, contra-ação, suposição otimista e pessimista, modos de falha, detecção e recuperação em todas as fases.
- [x] Critério de saída, critério de aborto, orçamento e despacho em todas as fases. A G8 tem orçamento de referência, a fixar na revisão do bloco.
- [x] Tabela mestra de riscos (`R-57` a `R-82`) com "quem decide" e "como recuperar".
- [x] Unknown unknowns e armadilhas de ferramentas documentados.
- [x] Instruções para executor frio e comandos prontos.
- [x] Versões anteriores preservadas.
- [x] Todo indefinido virou pergunta no ledger (`B-V4-01` a `B-V4-17`).
- [x] Análise baseada no código real, com o que foi e o que não foi verificado declarado.

### Os NÃOs

- [x] Não executou nada: zero código de produção, zero migration, zero dependência, zero commit.
- [x] Não assumiu caminho feliz.
- [x] Não escondeu incertezas: testes, `tsc`, build e banco não foram executados nem consultados.
- [x] Não inventou regra fiscal: os CFOPs divergentes estão como pendência para o contador.
- [x] Não deixou decisão `D-*` para a IA.
- [ ] **Pendente:** auditoria do plano pelo `revisor`, depois das aprovações e antes da G2.

---

## 2. Gate de entrada da Metade 2

**Para a G0 e a G1:**

- [ ] D-25, D-26, D-27, D-29 e D-34 aprovadas e registradas.
- [ ] D-25 com "pode" explícito.
- [ ] B-V4-14 respondida (a tela já foi mostrada a cliente?).

**Para a G2 em diante:**

- [ ] D-28, D-30, D-31, D-32, D-35 e D-36 aprovadas e registradas.
- [ ] B-V4-09 (migration 010 na nuvem) e B-V4-16 (leitor de XML) respondidas.
- [ ] `revisor` auditou o plano com as decisões fixadas; nenhum achado crítico aberto.

**Para a G8:**

- [ ] D-33 decidida; B-V4-03 e B-V4-04 respondidas.
- [ ] Matriz fiscal aprovada por contador identificado, para a UF e o regime do piloto (B-V4-01, B-V4-02, B-V4-12).
- [ ] Credenciais de homologação entregues pelo cano opaco.
- [ ] Bloco da G8 revisado pelo estrategista com o provedor escolhido.

---

## 3. Definition of Done

### 3.1 Nada fabricado

- [ ] Nenhuma série, coeficiente ou piso numérico escrito à mão nos arquivos do módulo.
- [ ] Loja vazia: nenhum card mostra nota, percentual ou "ótimo"; todos dizem "sem dados" ou o que falta registrar.
- [ ] Nenhum texto afirma integração, validação, aprovação ou conciliação sem ato gravado.
- [ ] RENAVE aparece como simulado em toda tela que mostra protocolo.
- [ ] Nenhuma meta ou faixa fixa em código.

### 3.2 Painel

Para cada card:

- [ ] Mostra, em um toque, **fonte, fórmula e período**.
- [ ] Informa quantos registros ficaram fora por falta de dado.
- [ ] O seletor de período muda o número.
- [ ] O mesmo número sai igual no modo local e no modo PostgreSQL.

Cards exigidos: Regularidade de hoje, Fila de ação, Capital no pátio, Idade do estoque, Vendas e margem do período, Giro do período, Anúncio × fechamento, Pós-venda documental, Composição do pátio, NF-e e conciliação.

- [ ] Idade do estoque sem faixas configuradas pede a configuração.
- [ ] Composição do pátio só com veículos no pátio e só em custo.
- [ ] Margem rotulada como bruta, com mediana e as piores unidades.
- [ ] Estoque próprio e consignado nunca somados na mesma linha.
- [ ] O payload do painel não contém a lista de pessoas.
- [ ] A Torre de Controle do perfil Frota continua idêntica.

### 3.3 Aptidão e Livro

- [ ] Não existe botão que declare aptidão sem origem, autor e data.
- [ ] O Livro do art. 330 devolve todas as operações, comprovado por teste com mais de 100.
- [ ] A exportação do Livro traz o mesmo total da tela.

### 3.4 NF-e

- [ ] Documento fiscal com chave única por empresa; chave repetida é recusada com mensagem clara.
- [ ] Número e série diferentes dos embutidos na chave são recusados.
- [ ] Emitente incoerente com a operação gera alerta.
- [ ] XML autorizado importado: emitente, destinatário, número, valor, data e protocolo lidos e mostrados ao lado da operação.
- [ ] XML sem a loja como emitente ou destinatário é recusado.
- [ ] XML hostil ou malformado é recusado sem derrubar o servidor e sem ir para log.
- [ ] A tela informa que a autenticidade na SEFAZ não foi consultada.
- [ ] Veículo próprio com NF-e informada gera aviso, não descarte silencioso.

### 3.5 Matriz fiscal

- [ ] Nenhum CFOP, CST, CSOSN ou alíquota em arquivo-fonte.
- [ ] Nenhuma regra aprovada vem de seed ou de código.
- [ ] Aprovação exige nome e registro do contador, versão e vigência, e gera evento WORM.
- [ ] Operador não aprova; servidor responde 403.
- [ ] Regra aprovada não se edita; nova versão preserva a anterior.
- [ ] Operação sem regra aprovada aparece como "sem regra aprovada", nunca com um código de referência no lugar.

### 3.6 Conciliação

- [ ] Compara operação × documento fiscal × registro RENAVE, campo a campo (valor, data, partes, chassi).
- [ ] Toda resposta declara quais vias foram comparadas e quais não têm dado.
- [ ] Diferença de valor aparece com os dois valores lado a lado.
- [ ] A palavra "conciliado" só aparece para veículo com comparação feita e sem divergência.

### 3.7 Limites respeitados

- [ ] Nenhuma chamada de emissão, transmissão ou consulta à SEFAZ no código (fora da G8).
- [ ] Nenhum botão de emitir, cancelar, corrigir, inutilizar ou manifestar.
- [ ] Nenhum cálculo de tributo.
- [ ] Nenhuma funcionalidade de zero-quilômetro, consignação, financeiro ou leads.

### 3.8 Nada do que existia quebrou

- [ ] Todos os testes anteriores verdes; `tsc --noEmit` e build limpos.
- [ ] Nenhuma tabela ou coluna removida ou renomeada.
- [ ] Empresa 135 e demonstrações 9001 a 9003 navegam como antes, salvo o que a G1 retira.
- [ ] Migration 011 com reversão.
- [ ] Auditoria adversarial sem achado crítico aberto.

---

## 4. Roteiro de verificação visual (fase G9)

Em 1600 px e 390 px, temas claro e escuro.

1. **Loja vazia.** Abrir o painel. Conferir: nenhum número fabricado, nenhuma nota, cada card dizendo o que falta.
2. **Loja com dez veículos, sem vendas.** Conferir capital no pátio, composição e fila de ação. Cards de vendas e giro dizem "sem vendas no período".
3. **Loja com vendas em três meses.** Trocar o período e ver os números mudarem. Conferir a margem por unidade contra a ficha de dois veículos.
4. **Idade do estoque sem faixas.** Conferir o pedido de configuração; configurar; ver o card preencher.
5. **Tocar em três cards** e ler fonte, fórmula e período.
6. **Ficha de um veículo em avaliação.** Conferir que a aptidão pede origem, autor e data.
7. **Livro do art. 330** em empresa com mais de 100 operações: total da tela igual ao da exportação.
8. **Importar um XML válido.** Ver os campos lidos ao lado da operação.
9. **Importar um XML com valor diferente da venda.** Ver a divergência com os dois valores.
10. **Vincular a mesma chave a outro veículo.** Ver a recusa.
11. **Matriz fiscal como operador.** Só leitura.
12. **Matriz fiscal como administrador.** Criar rascunho, aprovar informando o contador, tentar editar a aprovada.
13. **Perfil Frota.** Torre de Controle idêntica à da tag de baseline.

---

## 5. Gate humano final

- [ ] Critérios 3.1 a 3.8 comprovados com evidência.
- [ ] Roteiro visual cumprido.
- [ ] A direção registrou o "pode" para aplicar a migration 011 na nuvem e para o deploy.

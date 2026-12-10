# Critérios de Sucesso — War Game v3 (Cadastro da Empresa e Seletor de Nicho)

## 1. Qualidade do próprio War Game v3 (Metade 1)

- [x] Fases claras (N0 a N7), cada uma com "o que será feito" e "o que NÃO será feito".
- [x] Ação, reação, contra-ação, suposição otimista e pessimista, modos de falha, detecção e recuperação em todas as fases.
- [x] Critério de saída, critério de aborto, orçamento (tokens, chamadas, tempo, tentativas) e despacho (modelo, esforço) em todas as fases.
- [x] Tabela mestra de riscos (`R-33` a `R-56`) com "quem decide" e "como recuperar".
- [x] Unknown unknowns e armadilhas de ferramentas e ambiente documentados.
- [x] Instruções para executor frio e comandos prontos.
- [x] Versões anteriores (v1, v2 e seus ledgers) preservadas.
- [x] Todo indefinido virou pergunta no `ledger-v3-nichos.md` (`B-V3-01` a `B-V3-12`).
- [x] Inventário baseado no código real, com o que foi e o que não foi verificado declarado.

### Os NÃOs

- [x] Não executou nada: zero código de produção, zero migration, zero dependência, zero commit.
- [x] Não assumiu caminho feliz.
- [x] Não escondeu incertezas: nada foi executado, e isso está dito.
- [x] Não inventou fatos: a lista de CNAE por nicho e o estado do banco estão como pendência.
- [x] Não deixou decisão `D-*` para a IA.
- [ ] **Pendente:** auditoria do plano pelo `revisor`, a fazer depois das aprovações e antes da N0.

---

## 2. Gate de entrada da Metade 2 (antes da fase N0)

- [x] D-13 a D-24 aprovadas por escrito e registradas no `ledger-v3-nichos.md`.
- [x] D-22 com "pode" explícito para commit e tag.
- [ ] Nenhum bloqueio de risco alto sem resposta ou sem suposição temporária aceita (B-V3-01, B-V3-02, B-V3-05, B-V3-08, B-V3-09).
- [ ] `revisor` auditou o plano com as decisões fixadas; nenhum achado crítico aberto.
- [ ] Executor consegue iniciar a N0 lendo apenas os três documentos v3 e o ADR-006 revisão 3.

---

## 3. Definition of Done da entrega

A entrega só está pronta com todos os itens comprovados.

### 3.1 O formulário é um cadastro

- [x] Um administrador consegue preencher e salvar: razão social, nome fantasia, inscrições, regime, CNAE principal e secundários, endereço completo, contatos e responsável legal.
- [x] O CNPJ aparece e não é editável.
- [x] Um operador abre a mesma tela e vê tudo em leitura. O servidor recusa a gravação com 403.
- [x] Campo obrigatório faltando aparece na barra de prontidão com o motivo.

### 3.2 O certificado digital está em Configurações

- [x] Envio de `.pfx` com senha funciona pela aba.
- [x] Certificado de outro CNPJ é recusado.
- [x] Validade e dias restantes aparecem; vencido bloqueia operação externa.
- [x] A senha não aparece em log, resposta de erro, trilha WORM nem armazenamento do navegador.
- [x] Um operador não consegue enviar nem revogar.

### 3.3 O nicho tem efeito concreto

Para cada um dos três nichos, com uma empresa de demonstração:

- [ ] **Módulos:** o menu mostra só os módulos do nicho, no desktop e na gaveta do celular (390 px).
- [ ] **Tela inicial:** o login cai na tela do nicho principal.
- [x] **Rotas:** o servidor responde 403 a rota de módulo não habilitado.
- [x] **CNAE:** o cadastro recusa CNAE fora da lista do nicho, recusa `7490-1/04` e recusa CNAE apenas secundário (salvo ITE).
- [x] **Pré-requisitos:** a barra de prontidão lista os itens do nicho.
- [ ] **Vocabulário:** nenhuma tela de garagem mostra "motorista", "NIC" ou "frota"; nenhuma tela de frota mostra "estoque" ou "pátio".
- [x] Um teste automatizado falha se dois nichos do catálogo tiverem os seis pontos iguais.
- [ ] Empresa com dois nichos vê os módulos dos dois e abre na tela do principal.

### 3.4 Troca de nicho é segura

- [x] Antes de salvar, a tela mostra o que aparece, o que some e quantos registros ficam ocultos.
- [x] Nenhum registro é apagado; reativar o nicho devolve tudo.
- [x] Com operação RENAVE pendente, a desativação do nicho de comércio é bloqueada com explicação.
- [x] A troca gera evento na trilha WORM, sem dado pessoal.

### 3.5 Nada do que existia quebrou

- [x] Todos os testes anteriores verdes, incluindo `fase15` e `fase16`, agora dentro do `pnpm test`.
- [x] `tsc --noEmit` limpo e build do portal limpo.
- [x] O corpo antigo de `PUT /api/v1/settings/company` (só `businessProfile`) continua aceito.
- [x] A empresa 135 navega como antes.
- [x] Nenhuma tabela ou coluna existente removida ou renomeada.

### 3.6 Segurança e isolamento

- [x] `fase17`: toda rota sensível responde 403 a operador.
- [ ] Teste em PostgreSQL real: todas as tabelas de `frotas` com RLS + FORCE; duas empresas não se enxergam nos campos novos.
- [x] `business_profile` nunca diverge dos nichos (restrição no banco e teste).
- [x] Migration 010 com reversão testada.
- [x] Auditoria adversarial final sem achado crítico aberto.

### 3.7 Honestidade de produto

- [x] Nenhum texto promete zero-quilômetro, consignação, emissão de NF-e ou integração real com integradora.
- [x] As telas de garagem mostram que os protocolos RENAVE são de homologação enquanto forem simulados.

---

## 4. Roteiro de verificação visual (fase N7)

Executar em tema claro e escuro, em desktop e em 390 px.

1. Entrar como administrador da demonstração **Frota**. Conferir menu, tela inicial e Configurações completas.
2. Entrar como administrador da demonstração **Revenda**. Conferir menu de garagem, painel e barra de prontidão.
3. Entrar como administrador da demonstração **Concessionária**. Conferir o campo de marca e o aviso sobre zero-quilômetro.
4. Em Revenda, marcar também Frota, ver a prévia, salvar e conferir os dois grupos de menu.
5. Tentar desmarcar Revenda com uma operação RENAVE pendente. Conferir o bloqueio.
6. Entrar como operador. Conferir Configurações em leitura e a ausência de botões de certificado.
7. Enviar um certificado de teste de outro CNPJ. Conferir a recusa.
8. Entrar na empresa 135 e percorrer a Torre de Controle e o módulo de garagem como estavam.

---

## 5. Gate humano final

- [ ] Critérios 3.1 a 3.7 comprovados com evidência.
- [ ] Roteiro visual cumprido.
- [ ] A direção registrou o "pode" para aplicar a migration 010 na nuvem e para o deploy.

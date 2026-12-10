# Adendo 02 ao War Game v4 — emissão própria de NF-e (MeuDFe como referência)

- **Data:** 2026-12-10. **Não substitui** o plano nem o adendo 01: onde houver conflito sobre **G6, G7 e G8**, este adendo vale.
- **Origem:** instrução da direção em 2026-12-10: *"nossa missão é entregar o pacote completo ao cliente; o MeuDFe é só referência; use tudo que puder de lá, já passamos por todas as dores com emissores fiscais"*, mais o inventário de código do MeuDFe e o mapa de reaproveitamento.
- **O que muda:** o Frotas 360 **emite** a NF-e modelo 55 da garagem (entrada de compra de pessoa física, venda de usado, devolução), com a ACBr API REST, em ambiente de homologação até o "pode" da direção. A G8 deixa de ser condicional. O MeuDFe segue sendo outro produto, sem integração: nada aqui o chama nem depende dele.

---

## 0. Princípio: o fiscal serve a TODOS os nichos (decisão da direção, 2026-12-10)

O módulo fiscal (documento, importação de XML, matriz, conciliação e, na G8, a emissão) **não é da garagem**. Serve a todo nicho de mercado, hoje e no futuro: revenda de usados, concessionária, frota e transportadora, e os que vierem.

- **Módulo próprio `FISCAL`** no catálogo de nichos, habilitado em todos os nichos. Rotas em `/api/v1/fiscal/`, fora do prefixo `/api/v1/renave-dealer/` (que tem guarda de garagem).
- **Núcleo neutro:** os arquivos fiscais não citam estoque, pátio, RENAVE nem aptidão. Vocabulário: operação, documento, item, bem.
- **Adaptadores por nicho:** a garagem liga o fiscal ao estoque por um adaptador separado; cada nicho acrescenta o seu catálogo de operações e as suas regras na matriz. Operação desconhecida não é bloqueada.
- **Vínculos:** a 011 só tem vínculo composto com veículo e operação da garagem. Para os demais nichos o documento existe sem vínculo até a migration 012 (B-V4-20, vínculo genérico a bens).
- **A G8 (emissão) herda o princípio:** o emitente é a empresa, qualquer que seja o nicho; o builder não assume veículo. O grupo de veículo (`veicProd`, chassi) só entra quando o item for veículo.

### 0.1 O núcleo é agnóstico de modelo de documento (direção, 2026-12-10)

A transportadora dificilmente emite NF-e: o documento dela é o **CT-e (modelo 57)** e o **MDF-e (modelo 58)**. Por isso o núcleo fiscal não é centrado em NF-e:

- O **modelo** do documento (55, 57, 58; 62 e 67 reconhecidos e fora do escopo atual; 65 fora de escopo definitivo) é campo de primeira classe, lido da chave de 44 posições.
- Campos comuns a todos (chave, modelo, número, série, data, emitente, protocolo, `cStat`, autorizada) e extratores por modelo; o que não é extraído fica nulo e marcado como extração parcial.
- Regras específicas de NF-e (troca em duas operações, devolução com referência, quantidade 1 por chassi) só valem para o modelo 55.
- **G6** reconhece, importa e concilia os três modelos. **Nenhuma emissão de CT-e ou MDF-e** está no plano atual: a G8 emite NF-e (garagem). A emissão de CT-e e MDF-e para a transportadora seria uma fase própria (ver ledger, B-V4-21), e o MeuDFe tem os dois em produção como referência.

## 1. Decisões registradas (ver ledger-v4, seção 2c)

| ID | Decisão | Situação |
|---|---|---|
| D-32 | **Alterada:** de "vincular, importar e conciliar agora; emitir depois" para **emitir no Frotas 360** (o "depois" chegou). Importar XML continua existindo (nota recebida de PJ, nota emitida fora, conferência) | Instrução da direção, 2026-12-10 |
| D-33 | **Opção (b):** ACBr API direto, reaproveitando o que o MeuDFe e o emissor de referência já aprenderam. Fica descartado o MeuDFe como serviço (não tem acesso entre sistemas) | Interpretação da instrução; confirmar |
| B-V4-16 | **Resolvido:** `fast-xml-parser` na mesma versão do MeuDFe (5.9.3), leitura reforçada (ver §4) | Instrução da direção; confirmar |

## 2. Escopo revisto

| Fase | Antes | Agora |
|---|---|---|
| G6 | API fiscal: documento, importação de XML, matriz, conciliação | **Igual**, mais: leitor de XML reforçado e **extração completa** (emitente, destinatário, valor, data, protocolo, itens, chassi) |
| G7 | Tela fiscal sobre a API | Igual, mais a tela de **prévia, emissão e acompanhamento** (G8) |
| G8 | Emissão em homologação (condicional) | **Compromisso.** Dividida em três: **G8a** infraestrutura ACBr (cliente, empresa e certificado, trava de ambiente, numeração, status), **G8b** builder e emissão dos três cenários, **G8c** eventos (cancelamento, carta de correção, inutilização, devolução com `NFref`) |
| G9 | Auditoria final | Igual, com a lista de lições (§3) como roteiro de refutação |

A G8 continua **só em homologação**. Produção exige "pode" próprio, matriz aprovada por contador e a trava do §5.

## 3. O que reaproveitar do MeuDFe (mapa verificado)

Origem: `E:\Sistemas_ia\MeuDFe\backend`. **Portar** = copiar a lógica e os testes, adaptando ao padrão do Frotas 360 (SQL explícito, RLS + FORCE, centavos, TypeScript executado direto, sem `zod`/Express). **Desenho** = só o padrão, reescrever.

| Peça | Origem | Como entra no Frotas 360 |
|---|---|---|
| Status que autorizam e que ocupam número | `lib/nfe-status.ts` (17 linhas) | **Portar.** `[100,120,150]` autorizam; `[100,101,102,120,150,151]` ocupam número. A skill `nfe-routines` omite o 120: vale o MeuDFe |
| Cliente ACBr | `services/acbr.service.ts` | **Portar** cache de token (margem de 30 s), `extractErrorMessage` (une com " · "), mapeamento de 402 e 429, binários. **Acrescentar:** timeout (`AbortSignal`), trava de concorrência no token, URLs e escopos por ambiente |
| Texto SEFAZ | `shared/sefaz-text.ts` | **Portar como está** (apara, Latin-1, máximo 60, espaço invisível) |
| Builder do payload | `lib/nfe-payload.ts` (475 linhas) | **Portar e adaptar:** CFOP não pode vir de padrão fixo; `tpNF` define o primeiro dígito; `indPres` e `indIntermed` por parâmetro; emitente pessoa física; nota de entrada; `NFref`; ICMS por regra aprovada, nunca `pICMS 0` fixo; remover o e-mail de contato fixo |
| Grupo `veicProd` | `buildVeicProd` (258-308) | **Portar** e usar só para veículo **novo** (0 km está fora de escopo agora); para usado, identificação por descrição e informações complementares |
| Validador | `lib/nfe-validator.ts` | **Portar o padrão**, estendendo: CFOP × `tpNF`, chassi, `NFref` em finalidade 2/3/4, IE do destinatário |
| Numeração | `shared/numeracao.ts` | **Portar** (próximo, confirmar só após autorização, pular número queimado) **e aplicar na NF-e**, o que o MeuDFe não faz |
| Importação de XML | `lib/veiculo-import.ts` | **Desenho.** Reescrever com extração completa e proteção (§4) |
| Cadastro de empresa e certificado na ACBr | `modules/empresa/empresa.acbr.ts` | **Adaptar** a ordem: cadastrar → certificado (campo `password`, não `senha`) → configurar NF-e com o CRT real |
| Resolução de município | `nfe.service.ts:230-243` | **Portar** `unaccent(lower(regexp_replace(...)))`; nunca `9999999` em silêncio (recusar) |
| Tradução de rejeição | `lib/rejeicoes-sefaz.ts` | **Adaptar:** hoje cobre 5 códigos de MDF-e/CT-e. Construir a tabela da NF-e, em linguagem de loja |
| Testes puros | `payload-fiscal.test.ts` (19 de NF-e), `nfe-status.test.ts` (3), `veiculo-import.test.ts` (14), `rejeicoes-sefaz.test.ts` (15) | **Portar** os casos puros como base da suíte da G8 |
| Cofre do certificado | `cofre-certificado.ts` | **Não portar.** O Frotas 360 já tem cofre A1 próprio (AES-256-GCM, RLS) |

## 4. Importação de XML (B-V4-16 resolvido)

- Biblioteca: `fast-xml-parser` **5.9.3**, a mesma do MeuDFe. Registrar a dependência no `package.json` raiz, versão fixa, sem `^`.
- Reforço obrigatório (o MeuDFe não tem): recusar `DOCTYPE`/entidades; limite de tamanho por arquivo (a especificação da 011 propôs 1 MiB) e de quantidade por requisição; exigir `nfeProc` com `protNFe` e `cStat` 100/150 para tratar como **autorizada**, e rotular o resto como "recebida, não autorizada"; tipo de arquivo validado; nunca gravar o XML em log.
- Extração completa: emitente, destinatário, número, série, data de emissão, valor total, protocolo, itens, e chassi/placa/RENAVAM em `infCpl` ou `veicProd`.
- A resposta declara sempre: "estrutura lida e conferida; autenticidade na SEFAZ não consultada" (a consulta de status entra na G8a).
- Os testes do `veiculo-import.test.ts` entram como base, mais casos de XML hostil.

## 5. Guardas obrigatórias (as dores que o MeuDFe pagou)

**Ambiente (lição 32 do mapa, incidente real: nota autorizada em homologação por seletor errado, e o inverso é o risco aqui):**
1. O ambiente é **por empresa**, grava-se em tabela, padrão **homologação**, e **nunca vem do corpo da requisição**.
2. Mudar para produção: só `ADMIN`, com confirmação em duas etapas, justificativa e evento WORM, e só se uma variável global do servidor (`NFE_ALLOW_PRODUCTION`) estiver ligada. Sem ela, é impossível, mesmo para administrador.
3. O `.env` hoje tem `ACBR_AMBIENTE=producao`. O código **ignora** esse valor para decidir o ambiente da empresa; ele só vale como teto global.
4. Teste que prova: nenhuma rota, com nenhum corpo, emite em produção com a variável desligada.

**Numeração (lições 1 a 5, 8, 10):**
5. Número vem de contador **transacional** com trava de linha, por empresa e série, e só é confirmado após autorização (100/120/150). Rejeição não queima número; 539 pula o número queimado; rascunho com `acbr_id` não pode ser excluído (o MeuDFe deixou isso passar).
6. Série própria do Frotas 360 por empresa, configurável (lição 5: a 539 vem de sistema legado emitindo na mesma série). Valor padrão é decisão da loja e do contador (B-V4-18).
7. Timeout do polling **não** zera o status: estado "em processamento", resolvido por consulta de status com o `acbr_id`, nunca por reenvio com número novo.
8. Exceção da ACBr grava estado de erro com motivo, em vez de deixar status 0 sem explicação (lição 9).

**Pós-autorização e dados (lições 6, 7, 11):**
9. XML, PDF, cancelamento e consulta usam o **`acbr_id`**, nunca a chave de acesso. `registrado` não é autorizado: só `codigo_status` 100/120/150, lido do campo real da resposta.
10. Dinheiro em centavos inteiros no banco e no código. Nada de `::float` e `.toFixed` sobre valor do banco.

**Campos fiscais (lições 13 a 22, 24, 25, 28 a 31):**
11. `tPag 90` exige `vPag 0` e `indPag 0`; finalidade 1 usa 99. ICMS40 só com `orig` e `CST`; o par `vICMSDeson`/`motDesICMS` só junto.
12. `vTotDFe` nunca vai na NF-e. `cNF` com 8 dígitos. `dhEmi` com o fuso da UF do emitente e 2 minutos de recuo. `infRespTec` obrigatório, vindo de configuração (sem e-mail fixo no código).
13. `indIEDest`: `ISENTO` vira 2 sem a tag IE; vazio vira 9.
14. Chassi vazio ou inválido: **erro explícito** antes de enviar (a ACBr faz o grupo sumir calado). Se usar `veicProd`: `tpOp` e `condVeic` **inteiros** na REST; `tpOp 0` (Outros) é válido e nunca pode ser trocado por 1.
15. Certificado: campo `password`; logotipo em binário cru, no máximo 200 KB. CRT real enviado à ACBr na configuração (sem ele, a ACBr assume 3 e quebra com ICMSSN).
16. Município: sem `9999999` nem em silêncio; recusar com mensagem.

**Isolamento:**
17. Tudo da emissão fica em módulo próprio; uma tabela ausente ou recurso de ramo nunca derruba a empresa inteira (lição 23, incidente de 20/09 no MeuDFe): leitura degrada, escrita falha alto.

## 6. O que não existe no MeuDFe e é nosso para construir

| Item | Por quê |
|---|---|
| Nota de **entrada** emitida pela loja (tpNF 0, compra de pessoa física, CFOP de entrada vindo da regra aprovada) | É o primeiro passo do fluxo da garagem |
| **Devolução** com `finNFe 4` e `NFref` obrigatório, e tpNF conforme o sentido | A skill `nfe-routines` registra que devolução de venda recebida é entrada |
| **Carta de correção** e **inutilização** | Não existem na NF-e do MeuDFe |
| **Consulta de status** por rota e reconciliação com a ACBr | O MeuDFe só consulta no polling interno |
| **Tratamento da 539** na NF-e | Só existe em CT-e, MDF-e e NF-Com |
| **Tabela de rejeições** da NF-e em linguagem de loja | O MeuDFe cobre 5 códigos, nenhum de NF-e |
| Matriz fiscal aprovada alimentando CFOP, CST/CSOSN e alíquota | No MeuDFe o CFOP é digitado e o ICMS sai com alíquota zero |
| Trava de ambiente (§5) e checagem de papel nas rotas | Ausentes no MeuDFe |

## 7. O que a direção precisa fornecer (pelo cano opaco, nunca no chat)

| ID | O que | Para quê | Fase |
|---|---|---|---|
| CRED-F01 | Credenciais de **homologação** da ACBr com escopo `nfe` | Emitir em homologação. O MeuDFe registrou 403 no escopo `nfe` em homologação em 20/09 e depois concluiu que a causa era a credencial local, não o escopo. A memória dele tem uma NF-e autorizada em homologação em 27/07: o estado atual não foi confirmado | G8a |
| CRED-F02 | Um certificado A1 **de teste**, de um CNPJ credenciado como emissor de NF-e na SEFAZ da UF da loja piloto | Emitir em homologação. O certificado da M&M no MeuDFe venceu em 05/08/2026 | G8a |
| CRED-F03 | Autorização de um CNPJ de homologação com inscrição estadual ativa | Emitente de teste | G8a |

O código nunca recebe essas credenciais por mensagem, e o agente nunca lê o `.env`: a conexão do executor com a ACBr é testada por quem tem o acesso, com um roteiro escrito.

## 8. Decisões novas para a direção (ledger, seção 2c)

| ID | Decisão | Recomendação |
|---|---|---|
| D-38 | Onde mora o certificado quando a emissão passa por ACBr | O cofre A1 atual continua guardando o `.pfx` cifrado. O envio à ACBr acontece **na hora do cadastro**, com a senha só em memória, **nunca gravada**; trocar o certificado repete o envio. Dois pontos de verdade (ACBr e cofre) exigem checagem de divergência |
| D-39 | Trava de produção (§5, itens 1 a 4) | Aprovar como escrito: ambiente por empresa em tabela, padrão homologação, produção só com variável global ligada, confirmação em duas etapas e evento WORM |
| D-40 | Série da NF-e do Frotas 360 | Série própria por empresa, configurável; o valor inicial é da loja e do contador |
| D-41 | Quando a nota é emitida no fluxo da garagem | Pela própria operação: entrada e venda geram a prévia; a transmissão é um ato explícito do usuário; o registro no RENAVE só depois da autorização (sequência NF-e → RENAVE), com o RENAVE ainda simulado |

## 9. Riscos novos (continuam a numeração do plano)

| Código | Risco | Impacto | Mitigação |
|---|---|---|---|
| R-83 | Emissão em produção por engano (via corpo, variável ou `.env`) | Crítico | §5, itens 1 a 4; teste de que nada emite em produção com a trava desligada |
| R-84 | Número de NF-e queimado ou duplicado (539) por concorrência ou legado | Alto | Contador transacional com trava de linha; série própria; não confirmar antes da autorização |
| R-85 | Nota autorizada e estado local não gravado (timeout, queda) | Alto | Estado "em processamento", consulta por `acbr_id`, reconciliação periódica |
| R-86 | Senha ou `.pfx` do certificado em log, banco ou resposta | Crítico | D-38: senha só em memória; testes que procuram a senha de teste nas saídas |
| R-87 | Regra fiscal em código (CFOP, alíquota) por pressa na G8 | Crítico | Matriz aprovada; teste que varre o código; sem regra aprovada a prévia diz "sem regra aprovada" e a transmissão é bloqueada |
| R-88 | XML hostil ou nota de outra empresa importados | Alto | §4; recusa se a loja não for emitente nem destinatário |
| R-89 | Divergência entre o certificado na ACBr e o do cofre | Médio | Checagem de impressão digital; alerta de validade (60/30/15/7/1 dia) |
| R-90 | Credencial de homologação indisponível ou com escopo errado trava a G8a | Médio | CRED-F01 antes da fase; a fase para se o 403 reaparecer, sem tentar produção |
| R-91 | Falha silenciosa de campo (grupo some, número vira string) | Alto | Testes portados do MeuDFe; contrato da REST conferido contra o Swagger publicado pela ACBr |

## 10. Critérios de saída adicionais

- Todos os testes puros portados verdes, mais os novos de entrada, devolução e trava de ambiente.
- Os três cenários autorizados **em homologação** (G8b) e os eventos (G8c), com XML guardado e conciliação limpa.
- Nenhuma emissão em produção, comprovada por teste e por consulta ao registro de transmissões.
- Auditoria do `revisor` percorrendo as 17 guardas do §5 uma a uma.

## 11. Segurança encontrada no caminho (fora do escopo, para o Supervisor)

O inventário do MeuDFe achou: senhas de certificado e senha master em texto claro em arquivos de memória do projeto dele; login sem limite de tentativas; nenhuma checagem de papel nas rotas; cancelamento de NF-e que força o status 101 sem conferir o retorno da ACBr. Nada disso afeta o Frotas 360, mas é do conhecimento da direção. Não reproduzi nenhum valor.

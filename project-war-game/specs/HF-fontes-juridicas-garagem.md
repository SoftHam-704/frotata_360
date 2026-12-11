# HF — Fontes jurídicas da garagem (prazos, RENAVE, transferência e CNPJ)

War game v6 (SoftHam Frotas 360), fase HF. Levantamento feito na fonte primária em 2026-12-11. Nenhum código foi alterado. O ledger também não foi alterado: a última seção traz o status proposto dos `INDEF-V6-*` para o gerente registrar.

Regra de leitura deste documento: **[FATO]** = está na letra da norma consultada; **[LEITURA]** = interpretação nossa, que precisa de confirmação; **[NÃO CONFIRMADO NA FONTE PRIMÁRIA]** = só há fonte secundária ou documento não normativo; **[INDEFINIDO]** = fora do alcance da HF (contador ou advogado).

## Método e fontes

| Fonte | URL | Consulta (UTC / hora local da máquina, UTC-4) |
|---|---|---|
| CTB, texto compilado vigente (Planalto) | https://www.planalto.gov.br/ccivil_03/leis/l9503compilado.htm | 2026-12-11 19:46 UTC / 15:46 |
| CTB, texto original com as redações anteriores riscadas (Planalto) | https://www.planalto.gov.br/ccivil_03/leis/l9503.htm | 2026-12-11 19:46 UTC |
| Res. CONTRAN 1.026/2026, impressão do in.gov.br ("Publicado em: 01/07/2026, Edição 121-B, Extra B, p. 11") | https://www.gov.br/transportes/pt-br/assuntos/transito/conteudo-contran/resolucoes/resolucao10262026n.pdf/@@display-file/file | 2026-12-11 19:47 UTC |
| Res. CONTRAN 1.026/2026, página certificada do DOU (Edição 120-C, Extra, 30/06/2026, pp. 6–9) | https://www.gov.br/transportes/pt-br/assuntos/transito/conteudo-contran/resolucoes/Resoluo1026.pdf/@@display-file/file | 2026-12-11 19:47 UTC |
| Retificação da Res. 1.026 (DOU nº 125, 07/07/2026, p. 53) | https://www.gov.br/transportes/pt-br/assuntos/transito/conteudo-contran/resolucoes/Resolucao10262026R.pdf/@@display-file/file | 2026-12-11 19:50 UTC |
| Circular SENATRAN nº 2, de 30/09/2026 (cronograma da Res. 1.026; DOU 30/09/2026, Extra C, p. 18) | https://www.gov.br/transportes/pt-br/assuntos/transito/conteudo-contran/resolucoes/circular022026.pdf/@@display-file/file | 2026-12-11 19:50 UTC |
| Res. CONTRAN 1.027/2026 (registro, licenciamento e transferência; DOU 18/08/2026, Extra B, p. 10) | https://www.gov.br/transportes/pt-br/assuntos/transito/conteudo-contran/resolucoes/resolucao10272026.pdf/@@display-file/file | 2026-12-11 19:47 UTC |
| Res. CONTRAN 1.032/2026 (vistoria; altera o art. 7º da 1.027; DOU 28/10/2026, p. 139) | https://www.gov.br/transportes/pt-br/assuntos/transito/conteudo-contran/resolucoes/resolucao10322026.pdf/@@display-file/file | 2026-12-11 19:56 UTC |
| Lista oficial de Resoluções CONTRAN (gov.br; "Modificado em 04/11/2026 10:16"; mais recente: 1.033) | https://www.gov.br/transportes/pt-br/assuntos/transito/conteudo-Senatran/resolucoes-contran | 2026-12-11 19:49 UTC |
| SENATRAN, Nota Técnica 551/2026 e Análise das contribuições da consulta pública da Res. 1.026 (documentos preparatórios, **não normativos**) | https://www.gov.br/transportes/pt-br/assuntos/transito/senatran/analise-das-contribuicoes/Nota_Tecnica_551.pdf e .../Resoluo1026_2026AnlisedasContribuies.pdf | 2026-12-11 19:51 UTC |
| IN RFB nº 2.229/2024 (DOU nº 201, 16/10/2024, Seção 1, p. 84) | https://pesquisa.in.gov.br/imprensa/servlet/INPDFViewer?jornal=515&data=16/10/2024&pagina=84 | 2026-12-11 19:54 UTC |
| Retificação do Anexo Único da IN RFB 2.229 (DOU 25/10/2024, p. 28) | https://pesquisa.in.gov.br/imprensa/servlet/INPDFViewer?jornal=515&data=25/10/2024&pagina=28 | 2026-12-11 19:54 UTC |
| Receita Federal, "Cálculo dos dígitos verificadores de CNPJ alfanumérico" (manual técnico) | https://www.gov.br/receitafederal/pt-br/centrais-de-conteudo/publicacoes/documentos-tecnicos/cnpj/manual-dv-cnpj.pdf | 2026-12-11 19:53 UTC |
| Receita Federal, Perguntas e respostas CNPJ alfanumérico | https://www.gov.br/receitafederal/pt-br/centrais-de-conteudo/publicacoes/perguntas-e-respostas/cnpj/cnpj-alfanumerico.pdf | 2026-12-11 19:53 UTC |
| Receita Federal, página do programa CNPJ Alfanumérico (cronograma) | https://www.gov.br/receitafederal/pt-br/acesso-a-informacao/acoes-e-programas/programas-e-atividades/cnpj-alfanumerico | 2026-12-11 19:55 UTC |
| Lei 9.784/1999, arts. 66 e 69 (Planalto) | https://www.planalto.gov.br/ccivil_03/leis/l9784.htm | 2026-12-11 19:56 UTC |
| Código Civil, art. 132 (Planalto, compilado) | https://www.planalto.gov.br/ccivil_03/leis/2002/l10406compilada.htm | 2026-12-11 19:56 UTC |

Como foi feito: download por HTTP direto (curl) dos servidores do Planalto, do gov.br e do in.gov.br; PDFs convertidos com `pdftotext`; HTML do Planalto convertido com marcação dos trechos riscados (`<strike>`, `<s>`, `line-through`). As buscas web serviram só para achar os documentos. Nenhum texto abaixo vem de página secundária.

Como foi checada a redação vigente: (1) CTB — o compilado foi comparado com o original; o que está riscado no original está marcado REVOGADO; (2) resoluções — situação conferida na lista oficial do gov.br ("Em vigor", "Revoga", "Alterada por") e no texto das resoluções posteriores (1.027 a 1.033). A Res. 1.032/2026 altera só o art. 7º da 1.027 (vistoria), artigo que este documento não usa. (3) As duas publicações da Res. 1.026 (30/06 e 01/07) foram comparadas palavra a palavra: os artigos são idênticos (só mudam quebras de página e rodapés).

Limites: a lista do gov.br foi modificada em 04/11/2026. Uma busca por resoluções 1.034 ou posteriores não achou nada, mas o DOU posterior a 04/11/2026 não foi varrido página a página.

Fonte inacessível: o portal `normas.receita.fazenda.gov.br` (texto anotado da IN 2.119 e da IN 2.229) só abre com JavaScript. Foram 2 tentativas (link do ato e link do anexo), as duas sem texto. Em seu lugar foi usada a publicação no DOU, que é a fonte oficial. O Anexo XV (formato e DV) está como **imagem** no DOU e não pôde ser extraído como texto. A regra do DV vem do manual técnico e das perguntas e respostas da própria Receita (fonte institucional primária, mas não é o ato normativo).

---

## 1. CTB art. 123, I e § 1º — 30 dias para o novo CRV (INDEF-V6-01)

**Dispositivo:** CTB art. 123, I e § 1º. **Redação original de 1997, vigente.** No l9503.htm não há redação riscada nem nota de alteração para o inciso I e o § 1º. O § 4º (transferência por meio eletrônico) foi incluído pela Lei 15.153/2025 e não muda o prazo.
**Trecho vigente (§ 1º):** "No caso de transferência de propriedade, o prazo para o proprietário adotar as providências necessárias à efetivação da expedição do novo Certificado de Registro de Veículo é de trinta dias [...]".
**Infração ligada:** CTB art. 233 (infração, penalidade e medida com redação da Lei 14.071/2020): deixar de efetuar o registro em 30 dias nas hipóteses do art. 123 é infração **média**, com multa e **remoção**. Quem responde é o comprador (novo proprietário).
**Regulamentação vigente:** Res. CONTRAN 1.027/2026, art. 26, § 2º: "o novo proprietário deverá, no prazo máximo de trinta dias, apresentar a Autorização para Transferência de Propriedade do Veículo [...] ao órgão [...] competente para registro da comunicação de venda". Esse dispositivo está na seção do CRV físico (ATPV no verso).
**REVOGADA — não usar:** Res. CONTRAN 809/2020 (ATPV-e, comunicação de venda), revogada pela Res. 1.027/2026, art. 60, I. A lista do gov.br confirma: "Revogada pela Resolução 1027/26".

**O que a letra NÃO diz [FATO]:** nem o CTB nem a Res. 1.027 dizem **de quando** se contam os 30 dias. Também não dizem se são dias corridos ou úteis. O CTB não tem regra geral de contagem de prazo. Regras gerais que existem:
- Lei 9.784/1999, art. 66: exclui o dia do começo, inclui o do vencimento e prorroga para o primeiro dia útil; "§ 2º Os prazos expressos em dias contam-se de modo contínuo." Pelo art. 69, a lei é **subsidiária** e vale para a administração **federal**. O DETRAN é órgão estadual. Aplicar essa regra é [LEITURA].
- Código Civil, art. 132: "computam-se os prazos, excluído o dia do começo, e incluído o do vencimento"; se o vencimento cair em feriado, prorroga para o dia útil seguinte.

**Leituras possíveis do termo inicial [LEITURA]:**
- L1: data da venda declarada no comprovante (ATPV ou ATPV-e);
- L2: data do reconhecimento de firma da ATPV física (a Res. 1.027, art. 26, caput, exige firma reconhecida para o comprovante valer);
- L3: data em que as duas assinaturas da ATPV-e foram registradas no Renavam (Res. 1.027, art. 27, § 3º: só então a ATPV-e é "formalizada como comprovante");
- L4: data de saída gravada no RENAVE (Res. 1.026, art. 18, IV), que é a única que o sistema tem com certeza.

**Recomendação conservadora para a tela:** contar a partir da **data mais cedo conhecida**, que na prática é a data da venda/saída gravada; usar **30 dias corridos**; **não** prorrogar para dia útil (prorrogar só atrasaria o alerta). Rótulo: "Prazo do comprador (CTB art. 123 § 1º): estimado em dd/mm — termo inicial a confirmar". Nunca mostrar "vencido" nem atribuir culpa à loja. O dever é do comprador; a loja só acompanha.

---

## 2. CTB art. 134 — 60 dias para o antigo proprietário comunicar (INDEF-V6-02)

**Dispositivo:** CTB art. 134, caput e parágrafo único, **redação dada pela Lei 14.071/2020 (Vigência)**.
**Trecho vigente (caput):** "No caso de transferência de propriedade, expirado o prazo previsto no § 1º do art. 123 deste Código sem que o novo proprietário tenha tomado as providências [...], o antigo proprietário deverá encaminhar ao órgão executivo de trânsito do Estado ou do Distrito Federal, no prazo de 60 (sessenta) dias, cópia autenticada do comprovante de transferência de propriedade, devidamente assinado e datado, sob pena de ter que se responsabilizar solidariamente pelas penalidades impostas e suas reincidências até a data da comunicação."
**Parágrafo único (Lei 14.071/2020):** o comprovante pode ser substituído por "documento eletrônico com assinatura eletrônica válida, na forma regulamentada pelo Contran".

REVOGADAS — não usar (riscadas no l9503.htm):
> ~~Art. 134. [...] o proprietário antigo deverá encaminhar ao órgão executivo de trânsito do Estado dentro de um prazo de trinta dias, cópia autenticada do comprovante [...]~~ (original de 1997)
> ~~Parágrafo único. [...] poderá ser substituído por documento eletrônico, na forma regulamentada pelo Contran. (Incluído pela Lei nº 13.154, de 2015)~~

**Regulamentação vigente (Res. 1.027/2026):**
- art. 26, §§ 3º e 4º: mesma regra do CTB para o CRV físico ("no prazo máximo de sessenta dias"); a solidariedade vai "até a data do efetivo registro da comunicação de venda";
- art. 26, § 10: "O registro eletrônico da comunicação de venda desobriga o antigo proprietário e o novo proprietário da adoção dos procedimentos previstos nos §§ 2º ao 4º.";
- art. 28, § 4º: na ATPV-e, registradas as duas assinaturas e feitas as validações, "a comunicação de venda será automaticamente gerada e registrada no Renavam";
- art. 30: "O registro da comunicação de venda no Renavam produzirá os efeitos previstos no art. 134 do Código de Trânsito Brasileiro [...]". Parágrafo único: a comunicação não muda "por si só" a responsabilidade por tributos, gravames e multas regidos por lei específica.

**Ambiguidade [LEITURA]:** "expirado o prazo [de 30 dias] [...] no prazo de 60 dias" admite duas leituras:
- L-A: os 60 dias começam quando terminam os 30. O antigo proprietário teria até o dia 90 contado da venda.
- L-B: os 60 dias contam da transferência (venda). O dever só nasce depois do dia 30, e o prazo final é o dia 60.

O texto não decide. A Res. 1.027 repete a fórmula sem fixar o termo inicial.

**Recomendação conservadora para a tela:** usar **L-B (data da venda + 60 dias corridos)**, rotulada "a confirmar". Para a loja, porém, o ponto principal é outro. Na venda de usado pelo RENAVE, a formalização exige a ATPV-e assinada (Res. 1.026, art. 18, § 2º), e a comunicação de venda é gerada **automaticamente** quando as duas assinaturas são registradas (Res. 1.027, art. 28, § 4º). Por isso a tela deve perguntar **"Comunicação de venda registrada? (data e comprovante)"**. A contagem regressiva só tem sentido enquanto a resposta for "não". Mostrar "vencido" só depois de a direção (ou o advogado) escolher a leitura.

---

## 3. Res. CONTRAN 1.026/2026 — artigos citados nas telas (INDEF-V6-06)

**Situação:** Res. CONTRAN nº 1.026, de 26/06/2026, **em vigor** (lista do gov.br: "Em vigor"; sem "Alterada por"). Publicada no DOU de 30/06/2026, Edição 120-C, Extra, pp. 6–9; a data de 30/06 é confirmada pela própria Retificação ("publicada no Diário Oficial da União em 30 de junho de 2026, p. 6-9"). A impressão do in.gov.br traz "Publicado em: 01/07/2026, Edição 121-B, Extra B, p. 11", com texto idêntico; a divergência de data foi registrada e não muda nenhum artigo. Vigência na publicação (art. 36). Os estabelecimentos tiveram 90 dias para se adequar (art. 33), prorrogáveis pela SENATRAN (§ 4º); a Circular SENATRAN nº 2/2026 fixou o cronograma até 20/11/2026. A Retificação mexe só no item 1.2.2 do Anexo (atuação das integradoras). **Revogou as Res. 797/2020 e 818/2021 (art. 35): REVOGADAS — não usar.**

Texto oficial dos artigos usados pela garagem (resumo; termos entre aspas são literais):

- **Art. 1º, § 1º:** o Renave é "o único meio eletrônico admitido" para a escrituração de entrada e saída, substituindo os livros físicos (CTB art. 330 § 6º). **§ 2º:** "Não constituem escopo do Renave a efetivação da transferência de propriedade [...], incluindo a formalização do contrato de compra e venda, a coleta de assinaturas eletrônicas [...]".
- **Art. 2º, X:** "identificação prévia de entrada" = validação eletrônica da identificação do veículo antes da entrada (conceito diferente da consulta de débitos). **XI e XII:** termos de entrega para entrada e para saída, emitidos pelo Renave com assinatura eletrônica do proprietário.
- **Art. 5º, VI:** o estabelecimento deve "emitir Nota Fiscal Eletrônica - NF-e correspondente às operações descritas no inciso III" (entrada, saída, transferência, consignação), com correspondência entre a nota e o registro.
- **Art. 7º, caput e § 2º:** os estabelecimentos "deverão solicitar sua adesão" pelo sistema Credencia, com CNAE principal compatível; a adesão é "obrigatória em todo o território nacional" para quem vende veículos **novos** (§ 2º).
- **Art. 10 e art. 30:** certificado digital **e-CNPJ, padrão ICP-Brasil, válido**. O texto não exige o tipo A1.
- **Art. 11, caput:** a entrada gera, no Renavam, a "anotação informativa de 'veículo em estoque'" ou a "restrição 'veículo em estoque vinculado'". **§ 1º:** elas só saem com a saída ou com a regularização. **§ 2º:** "Os registros eletrônicos de estoque somente serão realizados em relação a veículos que não possuam restrições impeditivas ou débitos não liquidados." Vale para todo registro, de entrada **e de saída**.
- **Art. 14:** na compra de usado, a loja deve "I - emitir a respectiva NF-e de compra; e II - assinar a Autorização para Transferência de Propriedade do Veículo em Meio Digital".
- **Art. 15 (compra de usado), dados mínimos:** I estabelecimento comprador; II identificação prévia de entrada; III vendedor; IV data de entrada; V valor da compra; VI título do negócio; VII "o número e a chave da NF-e de venda" (sic; na compra, o art. 14 chama de "NF-e de compra"); VIII "a data de reconhecimento de firma da assinatura do vendedor ou a data e hora da assinatura eletrônica avançada ou qualificada". Parágrafo único: a identificação prévia pode ser trocada por vistoria.
- **Art. 16 (entrada de usado "que já é de propriedade do estabelecimento"), dados mínimos:** I estabelecimento proprietário; II identificação prévia de entrada; III data de entrada; IV valor do veículo; V título "entrada em estoque de veículo próprio". A lista **não** inclui NF-e.
- **Art. 18 (venda de usado), dados mínimos:** I estabelecimento vendedor; II "a identificação do veículo, incluindo o número do Certificado de Registro de Veículo e o respectivo código de segurança"; III comprador; IV data de saída; V valor da venda; VI título do negócio; VII "o número e a chave da NF-e de venda". **§ 1º:** comprador é o destinatário da venda, "independentemente da conclusão da transferência de propriedade". **§ 2º:** a venda se formaliza "mediante a emissão da NF-e de saída, acompanhada da Autorização para Transferência de Propriedade do Veículo em Meio Digital assinada eletronicamente". **§ 3º:** o comprador deve providenciar a transferência no DETRAN. **§ 4º:** "A expedição de novo Certificado de Registro de Veículo em nome do comprador será informada ao estabelecimento vendedor por meio do Renave."
- **Art. 25:** falta, **atraso** ou fraude na escrituração, física ou eletrônica, é punida com multa de infração gravíssima (CTB art. 330 § 5º). **Art. 29:** a adesão autoriza o acesso aos dados de NF-e no SPED "para fins exclusivos de operacionalização do Renave".
- **Ligado:** Res. 1.027/2026, art. 4º: o CRV passa a ser expedido "exclusivamente em meio digital, por meio do CRLV-e". O "novo CRV" do art. 18 § 4º hoje é um CRLV-e.
- **Ligado (CTB art. 330, § 3º, redação original):** "A entrada e a saída de veículos [...] registrar-se-ão no mesmo dia em que se verificarem assinaladas, inclusive, as horas a elas correspondentes".

### 3.1 Conferência das citações nas telas e mensagens

| # | Onde | Citação no sistema | Texto oficial | Veredito |
|---|---|---|---|---|
| C1 | `GarageOperationsViews.tsx:91,252`; `renave-dealer-pg.ts:911,915` | "Art. 15" = compra de terceiro, exige vendedor e NF-e | Art. 15 = registro da compra de usado; III vendedor; VII número **e** chave da NF-e | **Bate.** O código exige número e chave (`validateNfeAccessKey44`, `renave-dealer-pg.ts:217-224`). O art. 15 também pede II (identificação prévia de entrada) e VIII (data da firma ou da assinatura eletrônica do vendedor). A presença desses campos no cadastro **não foi conferida** nesta fase; conferir na H5/H9. |
| C2 | `GarageOperationsViews.tsx:253` ("Art. 16 · sem NF-e") e `:330` ("dispensa NF-e de entrada de compra") | Art. 16 = veículo próprio, sem NF-e | Art. 16 não lista NF-e entre os dados mínimos, mas o art. 5º, VI obriga NF-e "correspondente" às operações de entrada e saída | **Diverge em parte.** "Art. 16" bate. "Dispensa NF-e" vai além da letra: o art. 16 só não pede a chave no registro. Se há obrigação fiscal de nota nesse caso é pergunta para o contador. Texto sugerido: "Art. 16: o registro não pede chave de NF-e; obrigação fiscal a confirmar com o contador". |
| C3 | `GarageStockCrud.tsx:476` ("Declarar aptidão prévia (Art. 11)"); `renave-dealer-pg.ts:416,831-832,954` ("Art. 11 par. 2o") | Art. 11 § 2º = sem débitos nem restrições impeditivas | Art. 11 § 2º diz exatamente isso, para **todo** registro (entrada e saída) | **Bate no artigo.** O rótulo "aptidão **prévia**" pode ser confundido com a "identificação prévia de entrada" (art. 2º, X; art. 15, II), que é outra coisa. Sugestão: "Consulta de débitos e restrições (art. 11, § 2º)". |
| C4 | `GarageOperationsViews.tsx:353`; `renave-dealer-pg.ts:1073,1077,1113,1683` ("Art. 18") | Venda exige comprador, NF-e, CRV e código de segurança | Art. 18, II, III e VII | **Bate.** |
| C5 | `renave-dealer-pg.ts:1209` ("Art. 18 par. 4o") | Confirmação manual de novo CRV | § 4º: o novo CRV "será informado ao estabelecimento vendedor por meio do Renave" | **Bate no artigo.** Ressalvas: (1) no RENAVE real a informação **vem do sistema**; a confirmação manual é registro interno enquanto o RENAVE for simulado (D-80); (2) pela Res. 1.027, art. 4º, o "novo CRV" hoje é o CRLV-e. |
| C6 | `renave-dealer-pg.ts:396` ("divergência detectável no SPED - Art. 29") | Art. 29 diria que a divergência é detectável no SPED | Art. 29 só autoriza o acesso aos dados de NF-e no SPED para operar o Renave | **Diverge.** O art. 29 não diz que haverá cruzamento ou detecção. Trocar por "Art. 5º, VI (NF-e correspondente ao registro)" e tirar "detectável". |
| C7 | `renave-dealer-pg.ts:493` ("Certificado Digital e-CNPJ A1 ICP-Brasil (Art. 10 / Art. 30)") | Exige e-CNPJ A1 | Arts. 10 e 30: e-CNPJ ICP-Brasil válido, **sem** tipo | **Diverge pouco:** "A1" não está na norma (pode ser preferência da integradora). Tirar "A1" ou marcar "exigência da integradora". |
| C8 | `renave-dealer-pg.ts:485` ("CNAE Principal compatível (Res. 1.026/2026)") | — | Art. 7º, caput, I | **Bate**; citar "art. 7º". |
| C9 | `renave-dealer-panel.ts:856`; `renave-dealer-pg.ts:1311` ("Art. 330 do CTB + Resolução CONTRAN 1.026/2026") | Livro eletrônico | CTB art. 330 § 6º (Lei 13.154/2015) e Res. 1.026, art. 1º, § 1º | **Bate.** |
| C10 | `GarageOperationsViews.tsx:587-588` ("A saída do estoque RENAVE e o lançamento no Livro [...] são registrados automaticamente ao concluir a venda") | — | Res. 1.026, art. 1º § 2º e art. 18 § 2º: a transferência e a ATPV-e ficam fora do Renave | **Risco de leitura errada:** o texto já será trocado pela D-80. O texto novo **não pode** sugerir que a comunicação de venda ou a transferência foram feitas (ver item 5). |
| C11 | `renave-dealer-pg.ts:265` (`sourceReference`: "A confirmar [...] (Res. CONTRAN 1.026/2026)") | Taxas e procedimentos por UF | A Res. 1.026 não fixa taxas de DETRAN; o art. 32 manda a SENATRAN fixar o preço público das integradoras | **Bate** como "a confirmar". |

---

## 4. Cancelamento ou retificação de registro de entrada/saída no RENAVE (INDEF-V6-04; H-V6-07)

**[FATO] A Res. 1.026/2026 não prevê cancelamento, estorno ou retificação de registro de entrada ou de saída por compra ou venda.** A busca no texto completo por "cancel", "retific", "estorn" e "corre" só achou:
- art. 20, § 7º: **venda de veículo consignado** cancelada se o consignante não assinar a ATPV-e em 30 dias ou cancelar o contrato, "com a baixa da anotação informativa no Renave";
- art. 20, §§ 8º a 10: o contrato de consignação pode ser cancelado antes da assinatura da ATPV-e. Nesse caso a loja emite "NF-e de devolução de mercadoria em consignação" e registra a saída no Renave;
- art. 21, § 1º: na falência, os contratos de consignação são cancelados "com a correspondente baixa do registro de entrada em estoque";
- art. 26: cancelamento da **adesão** do estabelecimento (sanção).

A competência para o que falta é da SENATRAN: art. 3º, II ("desenvolver e padronizar os procedimentos operacionais do Renave"), XI ("procedimentos e as especificações técnicas complementares") e XIII ("tratar os casos omissos"). Os manuais da solução tecnológica citados nos arts. 13, 15, 16 e 18 **não** foram achados em fonte pública nesta fase.

**[FATO] A Res. 1.027/2026 regula o cancelamento do lado da transferência (Renavam), não do estoque:**
- art. 22: a intenção de venda pode ser cancelada pelo proprietário "a qualquer tempo [...] desde que a comunicação de venda ainda não tenha sido realizada";
- art. 29, caput: a ATPV-e pode ser cancelada pelo proprietário enquanto não houver comunicação de venda registrada;
- art. 29, § 2º: depois da comunicação, a ATPV-e só pode ser cancelada "por decisão judicial, fraude ou erro material comprovado em processo administrativo, ou distrato formal das partes antes da efetivação da transferência", com assinaturas eletrônicas avançadas ou qualificadas das duas partes, "preservados o histórico, as evidências e os efeitos já produzidos perante terceiros";
- art. 29, § 3º: o cancelamento só produz efeito após confirmação no Renavam.

**[NÃO CONFIRMADO NA FONTE PRIMÁRIA]:** um resultado de busca atribuiu à Nota Técnica 551/2026 a "inutilização da saída de estoque no RENAVE". A leitura completa da NT 551 e da Análise das contribuições **não** achou esse trecho. Não usar.

**Efeito no sistema (H3):** o estorno ou cancelamento da garagem é **registro interno**. Texto sugerido: "Registro interno. No RENAVE real, o cancelamento depende de procedimento da SENATRAN e da integradora, não previsto na Res. CONTRAN 1.026/2026. A ATPV-e já assinada só se cancela nos casos do art. 29 da Res. 1.027/2026. NF-e: com o contador." A regra D-68 (nunca apagar, operação de `CANCELAMENTO` com referência) segue a mesma lógica do art. 29 § 2º da 1.027 ("preservados o histórico, as evidências"). Como a Res. 1.026, art. 25, pune o **atraso** na escrituração, o cancelamento não deve sumir com a data e a hora originais do registro.

---

## 5. O registro de saída por venda no RENAVE supre a comunicação de venda? (INDEF-V6-03)

**[FATO] Pela letra, não.** Base:
- Res. 1.026, art. 1º, § 2º: a efetivação da transferência, a formalização do contrato e a coleta de assinaturas "não constituem escopo do Renave";
- Res. 1.026, art. 18, § 2º: a venda se formaliza com a NF-e de saída **mais** a ATPV-e assinada eletronicamente; § 3º: o comprador providencia a transferência no DETRAN;
- Res. 1.027, art. 23: a comunicação de venda é o registro formal do comprovante de transferência (CTB art. 124, III) "junto ao Renavam";
- Res. 1.027, art. 28, § 4º: a comunicação é gerada **automaticamente** quando as duas assinaturas da ATPV-e são registradas no Renavam;
- Res. 1.027, art. 28, § 6º: para os estabelecimentos do art. 330, a comunicação "**poderá** ser realizada automaticamente mediante integração sistêmica entre o Renave e as plataformas de transferência e assinatura eletrônicas homologadas". "Poderá" = possibilidade que depende de integração, não efeito automático da saída;
- Res. 1.027, art. 30: quem produz os efeitos do art. 134 é o **registro da comunicação de venda no Renavam**.

**Apoio (não normativo):** na consulta pública da Res. 1.026, o DETRAN-SP propôs que a saída por venda tivesse "os mesmos efeitos da comunicação de venda prevista no artigo 134". A SENATRAN respondeu: "A comunicação de venda é etapa própria da transferência de propriedade. Apesar da movimentação de saída e da comunicação de venda serem etapas interligadas, são distintas do ponto de vista normativo e operacional." (Análise das contribuições, gov.br, consulta às 19:51 UTC.) A proposta não foi incorporada.

**[LEITURA]** Na venda de usado pelo RENAVE, a comunicação acontece quando as duas assinaturas da ATPV-e são registradas, e não quando a loja registra a saída. A loja precisa da evidência da comunicação: ATPV-e assinada pelas duas partes ou comprovante da comunicação. A Circular SENATRAN nº 2/2026 (item 2.4) previa integrar ao Renave as etapas de intenção e comunicação de venda entre 9 e 13/11/2026, e as assinaturas eletrônicas no mesmo período. O efeito prático disso depende da integradora (D-09).

**Efeito no sistema (H8):** "Comunicação de venda" é um evento **separado** da saída, com data e comprovante. A saída no RENAVE (simulado ou real) nunca marca a comunicação como feita. A tela mostra o prazo do item 2 só enquanto a comunicação não estiver registrada.

---

## 6. Estoque pré-existente à adesão (INDEF-V6-05; D-75)

**[FATO] A Res. 1.026/2026 não tem regra de transição para o estoque que já estava na loja na data da adesão.** O que existe:
- art. 33: 90 dias de adequação contados da publicação. § 1º: credenciamentos e procedimentos do regime anterior continuam valendo nesse período. § 3º: depois disso, os efeitos de autorizações não regularizadas cessam. § 4º: a SENATRAN pode prorrogar; foi o que fez a Circular nº 2/2026, com fases até 20/11/2026;
- art. 16: registro de entrada de usado "que já é de propriedade do estabelecimento", com título "entrada em estoque de veículo próprio". [LEITURA] É o caminho natural para o carro que **já está em nome da loja** no Renavam;
- art. 15 e art. 14: compra de terceiro com NF-e de compra e ATPV-e assinada. [LEITURA] É o caminho para o carro comprado antes da adesão que **ainda está em nome do vendedor anterior**. A norma não diz como tratar uma compra antiga feita com ATPV física;
- Res. 1.027, art. 59: CRV físico e ATPV do verso emitidos antes continuam válidos; art. 58, § 4º: processos de transferência já iniciados podem terminar pelo procedimento anterior quando houver "etapa irreversível".

**Outra ambiguidade com efeito direto:** o art. 7º, caput, diz que os estabelecimentos "deverão solicitar sua adesão", mas o § 2º só chama de "obrigatória em todo o território nacional" a adesão de quem vende veículo **novo**. O art. 4º, V ainda manda os DETRANs aprovarem livros **físicos**, e o art. 25 fala em "livros [...] físicos ou eletrônicos". Para loja que só vende usado, a obrigação de aderir pode depender do DETRAN da UF ([LEITURA]; liga-se a B-V6-04). Pelo art. 34 (que altera a Res. 807/2020), o financiamento a estabelecimento do art. 330 só pode ser apontado se o veículo estiver no estoque do Renave. Isso empurra a adesão na prática.

**Recomendação conservadora para a importação (H5):** importar como **registro interno** com datas `INFORMADA` e marca "importação". Separar por linha: (a) "veículo já em nome da loja → art. 16"; (b) "comprado de terceiro antes da adesão → art. 15, a regularizar com NF-e e ATPV". Nunca afirmar que a importação equivale ao registro no RENAVE. O CTB art. 330 § 3º manda registrar no mesmo dia, com hora, e o art. 25 da 1.026 pune o atraso. Por isso o Livro deve mostrar a data **real** do lançamento ao lado da data informada de entrada, e nunca substituir uma pela outra.

---

## 7. CNPJ alfanumérico (INDEF-V6-07; B-V4-05; achado N7)

**Ato:** IN RFB nº 2.229, de 15/10/2024, publicada no DOU nº 201 de 16/10/2024, Seção 1, p. 84. Altera a IN RFB 2.119/2022. **Vigente.** A página da Receita não registra revogação; o Anexo Único foi retificado no DOU de 25/10/2024, p. 28, só na renumeração dos subitens 5.1 → 4.1.
- Art. 1º (novo parágrafo único do art. 2º da IN 2.119): "O CNPJ adotará o formato alfanumérico composto por quatorze posições, conforme disposto no Anexo XV, com previsão de implementação a partir de julho de 2026."
- Art. 3º: "entrará em vigor 10 (dez) dias após sua publicação". A página da Receita indica 25/10/2024. Pela LC 95/1998, art. 8º, § 1º, o cálculo dá 26/10/2024. A diferença não afeta o sistema.

**Implementação (página do programa, Receita):** "O CNPJ Alfanumérico será atribuído, a partir de Julho de 2026, exclusivamente a novas inscrições"; o primeiro CNPJ alfanumérico foi previsto para 31/07/2026. **Em 11/12/2026 já pode haver clientes PJ com CNPJ que tem letras.** Os CNPJs numéricos continuam válidos e os dois formatos coexistem (Perguntas e respostas, itens 6 e 7).

**Regra do DV (manual técnico e P&R da Receita; o Anexo XV no DOU é imagem):**
- 14 posições: as 12 primeiras com `0–9` ou `A–Z` maiúsculas; as 2 últimas são os DVs, sempre numéricos;
- valor de cada caractere = código ASCII − 48 (`0`=0 … `9`=9; `A`=17, `B`=18 … `Z`=42);
- módulo 11 com os **mesmos pesos** do CNPJ numérico (2 a 9 da direita para a esquerda, recomeçando após o 8º). Se o resto for 0 ou 1, o DV é 0; senão, 11 − resto. O 2º DV inclui o 1º;
- exemplo oficial: `12.ABC.345/01DE` → DVs `35` (`12.ABC.345/01DE-35`).

**Efeito no sistema (H9):** `isValidCnpj` (`packages/shared-domain/src/value-objects/br-validators.ts:28`) e o cadastro de pessoa (`renave-dealer-pg.ts:689`) usam `replace(/\D/g, '')`. Isso **apaga as letras** e recusa um CNPJ alfanumérico válido. Os pesos de `br-validators.ts:31-32` já são os da Receita. Basta normalizar (maiúsculas, tirar `.`, `/`, `-`), aceitar `^[0-9A-Z]{12}[0-9]{2}$` e trocar `Number(digits[i])` por `charCodeAt − 48`. Teste com o exemplo oficial. CPF não muda.
**Risco ligado [NÃO CONFIRMADO NA FONTE PRIMÁRIA]:** a chave de acesso da NF-e contém o CNPJ do emitente. A Nota Técnica conjunta NF-e 2025.001 (portal nfe.fazenda.gov.br) trata do CNPJ alfanumérico na chave, mas **não foi lida**. `validateNfeAccessKey44` (`renave-dealer-pg.ts:218`) também usa `\D`. Levar à frente fiscal e ao contador antes de mexer.

---

## 8. NF-e: prazo de cancelamento ou devolução na venda desfeita (INDEF-V6-08)

**[INDEFINIDO]** — fora da HF por decisão do plano. Fica com o contador da loja ou com o especialista fiscal. Único dado normativo de trânsito encontrado: no cancelamento de consignação, a Res. 1.026, art. 20, § 10, manda emitir "NF-e de devolução de mercadoria em consignação". A Res. 1.026 não trata de NF-e na compra ou venda desfeita.

---

## Tabela: regra → artigo → redação → data da consulta → efeito no sistema

| Regra | Artigo | Redação (vigente?) | Consulta | Efeito no sistema |
|---|---|---|---|---|
| Novo CRV em 30 dias após a transferência | CTB 123, I e § 1º; Res. 1.027 art. 26 § 2º | 1997, vigente; 1.027 vigente | 2026-12-11 19:46 / 19:47 UTC | H8: "prazo do comprador" = venda + 30 corridos, estimado, "termo inicial a confirmar"; sem "vencido" |
| Infração do comprador sem registro em 30 dias | CTB 233 | Lei 14.071/2020, vigente | 19:46 UTC | Só texto informativo; a responsabilidade é do comprador |
| Comunicação pelo antigo proprietário em 60 dias | CTB 134 caput e p.ú.; Res. 1.027 art. 26 §§ 3º, 4º e 10 | Lei 14.071/2020, vigente; o texto de 1997 (30 dias) está REVOGADO | 19:46 / 19:47 UTC | H8: venda + 60 corridos (leitura conservadora L-B), "a confirmar"; vale só enquanto a comunicação não estiver registrada |
| Comunicação automática na ATPV-e | Res. 1.027 art. 28 § 4º e § 6º; art. 30 | vigente | 19:47 UTC | H8: evento "comunicação registrada" com data e comprovante; a saída no RENAVE não a marca |
| Saída no RENAVE ≠ comunicação de venda | Res. 1.026 art. 1º § 2º, art. 18 §§ 2º e 3º; Res. 1.027 arts. 23 e 30 | vigentes | 19:47 UTC | D-80/H8: nenhum texto diz "comunicado" ou "transferido" ao registrar a saída |
| Contagem de prazo em dias | sem regra no CTB; Lei 9.784 art. 66 (subsidiária, federal); CC art. 132 | vigentes | 19:56 UTC | Corridos; sem prorrogação para dia útil na tela (conservador); pergunta P1 |
| Registro só sem débitos ou restrições impeditivas | Res. 1.026 art. 11 § 2º | vigente | 19:47 UTC | Trava de entrada **e** de saída (já existe); rótulo "consulta de débitos e restrições" |
| Anotação "veículo em estoque" / "estoque vinculado" | Res. 1.026 art. 11 caput e § 1º; art. 2º IX | vigente | 19:47 UTC | Estado "vinculado" só para pendência surgida **depois** da entrada ou retomada (art. 2º IX); conferir com N8 |
| Dados mínimos da compra de usado | Res. 1.026 arts. 14 e 15 | vigente | 19:47 UTC | Exigir vendedor, NF-e (número e chave), data de entrada, valor; conferir II (identificação prévia) e VIII (data da firma ou assinatura) na H5/H9 |
| Entrada de veículo próprio | Res. 1.026 art. 16 | vigente | 19:47 UTC | Registro sem chave NF-e; obrigação fiscal → contador; texto "dispensa NF-e" corrigido |
| Dados mínimos da venda de usado | Res. 1.026 art. 18 I–VII | vigente | 19:47 UTC | Bate com o código (CRV, código de segurança, NF-e número e chave) |
| Novo CRV informado ao vendedor | Res. 1.026 art. 18 § 4º; Res. 1.027 art. 4º | vigentes | 19:47 UTC | Confirmação manual = registro interno enquanto simulado; nome "CRLV-e" |
| Livro no mesmo dia, com hora | CTB 330 § 3º; Res. 1.026 arts. 1º § 1º e 25 | 1997 vigente; 1.026 vigente | 19:46 / 19:47 UTC | Livro guarda data e hora reais do lançamento; importação e datas `INFORMADA` nunca substituem a data real |
| Cancelamento ou retificação de entrada/saída | Res. 1.026 (silente; arts. 3º II, XI e XIII) | vigente | 19:47 UTC | H3: "registro interno; RENAVE real depende de SENATRAN e integradora" |
| Cancelamento de ATPV-e e da intenção de venda | Res. 1.027 arts. 22 e 29 | vigente | 19:47 UTC | H3/H8: aviso de que a venda com ATPV-e assinada só se desfaz nos casos do art. 29 § 2º |
| Consignação cancelada → NF-e de devolução e saída | Res. 1.026 art. 20 §§ 7º a 10 | vigente | 19:47 UTC | Fora do v6 (D-77); registrar para o war game de consignação |
| Adesão: Credencia, CNAE, e-CNPJ | Res. 1.026 arts. 7º, 8º, 10 e 30 | vigente | 19:47 UTC | Rótulos do checklist: citar art. 7º; tirar "A1" |
| Prazo de adequação e cronograma | Res. 1.026 art. 33; Circular SENATRAN 2/2026 | vigentes | 19:47 / 19:50 UTC | Contexto para D-09 e importação (H5) |
| CNPJ alfanumérico | IN RFB 2.229/2024; manual DV da Receita | vigente; 1º CNPJ previsto para 31/07/2026 | 19:53–19:55 UTC | H9: validador aceita `[0-9A-Z]{12}[0-9]{2}`, valor ASCII−48, mesmos pesos |
| NF-e: cancelamento ou devolução | — | [INDEFINIDO] | — | Só aviso; contador |

---

## Divergências entre o sistema e o texto oficial (resumo)

1. **C2** — "Art. 16 · sem NF-e" e "dispensa NF-e de entrada": o art. 16 não pede chave no registro, mas o art. 5º, VI exige NF-e correspondente às operações. Trocar o texto; a dúvida fiscal vai para o contador.
2. **C6** — "divergência detectável no SPED - Art. 29": o art. 29 só autoriza o acesso ao SPED. Citar o art. 5º, VI e tirar "detectável".
3. **C7** — "e-CNPJ A1": a norma não fixa o tipo.
4. **C3** — "aptidão prévia (Art. 11)": o artigo está certo, mas o nome confunde com a "identificação prévia de entrada" (art. 2º, X).
5. **C5** — "novo CRV": desde a Res. 1.027, art. 4º, é CRLV-e; e no RENAVE real a informação vem do sistema (art. 18 § 4º).
6. **C10** — texto de venda que sugere efeito automático: já coberto pela D-80. O texto novo não pode sugerir comunicação de venda.
7. **N7** — CNPJ alfanumérico recusado (`br-validators.ts:28`; `renave-dealer-pg.ts:689`). O formato está em vigor desde julho de 2026.
8. As citações "Art. 15", "Art. 18", "Art. 11 § 2º", "Art. 18 § 4º", "Art. 330 + Res. 1.026" e "art. 7º (CNAE)" **batem** com o texto oficial.

---

## Perguntas à direção

P1. **Termo inicial e contagem dos 30 dias (CTB 123 § 1º).** A letra não diz de quando contam. Recomendo (a): contar da data da venda/saída gravada, em dias corridos, sem prorrogar para dia útil, rotulado "estimado — a confirmar". Alternativas: (b) da data da firma ou das assinaturas da ATPV-e, que o sistema ainda não grava; (c) mostrar só "dias desde a venda", sem prazo. Aprova (a)?

P2. **Termo inicial dos 60 dias (CTB 134).** Leituras: L-B (venda + 60) ou L-A (fim dos 30 + 60 = venda + 90). Recomendo (a): mostrar a data conservadora (venda + 60) como "a confirmar" e nunca "vencido" até o advogado ou o despachante da loja piloto confirmar a leitura. Leva a pergunta ao advogado?

P3. **Comunicação de venda separada da saída.** A letra e a SENATRAN tratam saída e comunicação como etapas distintas. Recomendo (a): evento próprio "comunicação de venda registrada" (data + comprovante: ATPV-e assinada pelas duas partes ou comprovante do DETRAN), sem nenhum automatismo a partir da saída. Aprova?

P4. **Texto do estorno/cancelamento (H3).** A Res. 1.026 não prevê cancelamento de entrada ou saída. Recomendo (a): o texto do item 4 ("registro interno; RENAVE real depende de SENATRAN e integradora; ATPV-e assinada só nos casos do art. 29 da Res. 1.027"). Pedir por escrito à integradora candidata (D-09) como ela cancela ou retifica. Aprova?

P5. **Loja só de usados e estoque pré-existente.** A adesão obrigatória só está explícita para quem vende novos (art. 7º § 2º). Pergunta 1: a loja piloto já está aderida ou é obrigada pelo DETRAN da UF (liga-se a B-V6-04)? Pergunta 2: na importação, aprova separar "já em nome da loja (art. 16)" de "comprado de terceiro antes da adesão (art. 15, a regularizar)", tudo marcado como registro interno?

P6. **Ajustes de texto C2, C3, C5, C6 e C7.** Entram na H1 (mesmo bloco dos textos da D-80) ou ficam para depois? Recomendo a H1, porque são só textos.

P7. **CNPJ alfanumérico.** Em vigor desde julho de 2026. Antecipar a correção do validador (pequena e pura) da H9 para a H1, junto com o DV de CPF/CNPJ do item 12 da H1? Recomendo antecipar: a H1 já vai passar a exigir DV, e sem a correção ela recusaria CNPJ alfanumérico válido.

---

## INDEF-V6-* respondidos ou reabertos

| ID | Status proposto | Resposta curta | Pendência |
|---|---|---|---|
| INDEF-V6-01 | **Reaberto (parcial)** | 30 dias confirmados (CTB 123 § 1º, 1997 vigente; Res. 1.027 art. 26 § 2º). O dever é do comprador (CTB 233). O termo inicial e a forma de contagem **não** estão na letra | P1 |
| INDEF-V6-02 | **Reaberto (parcial)** | 60 dias confirmados (CTB 134, Lei 14.071/2020; o texto de 30 dias de 1997 está revogado). Termo inicial ambíguo (L-A × L-B). A comunicação registrada no Renavam produz os efeitos do 134 (Res. 1.027 art. 30) e desobriga o rito físico (art. 26 § 10) | P2 (advogado) |
| INDEF-V6-03 | **Respondido pela letra (com leitura a confirmar)** | Não supre: a saída e a comunicação são etapas distintas (Res. 1.026 arts. 1º § 2º e 18 § 2º; Res. 1.027 arts. 23, 28 §§ 4º e 6º, 30; resposta da SENATRAN na consulta pública) | P3 |
| INDEF-V6-04 | **Respondido: a norma silencia** | A Res. 1.026 não prevê cancelamento ou retificação de entrada/saída (só consignação e falência). A SENATRAN tem a competência (art. 3º II, XI e XIII). A Res. 1.027 art. 29 regula o cancelamento da ATPV-e | P4; H-V6-07 continua aberta (integradora) |
| INDEF-V6-05 | **Respondido: a norma silencia** | Não há transição para o estoque pré-existente. Há o art. 16 (veículo próprio), o art. 33 (90 dias) e a Circular 2/2026. A obrigação de adesão para loja só de usados é ambígua | P5 |
| INDEF-V6-06 | **Respondido** | 15, 18, 11 § 2º, 18 § 4º, 7º e 330 batem. Divergências C2, C3, C5, C6 e C7 | P6 |
| INDEF-V6-07 | **Respondido** | IN RFB 2.229/2024 vigente; 12 posições alfanuméricas e 2 DVs numéricos; módulo 11, ASCII − 48, mesmos pesos; 1º CNPJ previsto para 31/07/2026 | P7; NF-e com CNPJ alfanumérico não confirmado |
| INDEF-V6-08 | **Continua [INDEFINIDO]** | Fora da HF (contador). Só a devolução na consignação aparece na Res. 1.026 (art. 20 § 10) | contador |
| INDEF-V6-09 | Fora da HF | Teste em aparelho (H10) | — |

---

## Não verificado

1. **Manuais da solução tecnológica do Renave** (citados nos arts. 13, 15, 16 e 18 da Res. 1.026) e eventual portaria SENATRAN de procedimentos (cancelamento, retificação, transição). Não foram achados em fonte pública nesta fase.
2. **DOU posterior a 04/11/2026** (data da última modificação da lista do gov.br). A busca não achou resolução 1.034 ou posterior, mas não houve varredura página a página.
3. **Anexo XV da IN RFB 2.119** (texto da IN 2.229): é imagem no DOU, e o portal de normas da Receita exige JavaScript (2 tentativas). A regra do DV vem do manual técnico e das P&R da Receita.
4. **NT NF-e 2025.001** (CNPJ alfanumérico na chave de acesso): não lida.
5. **Aplicação da Lei 9.784/1999 ou do Código Civil à contagem dos prazos dos arts. 123 e 134** perante os DETRANs: é interpretação, sem dispositivo de trânsito que a confirme.
6. **Quem é o "antigo proprietário" do art. 134 na venda pela loja** quando o carro de estoque nunca foi transferido para o nome dela no Renavam. A Res. 1.026 fala só em "anotação informativa de veículo em estoque" (art. 11). Levar ao advogado junto com P2.
7. **Data de publicação da Res. 1.026:** 30/06/2026 (DOU certificado e Retificação) contra 01/07/2026 (impressão do in.gov.br). O texto é igual; a diferença só mexe em 1 dia no fim do prazo de adequação (28 ou 29/09/2026), já substituído pela Circular nº 2/2026.

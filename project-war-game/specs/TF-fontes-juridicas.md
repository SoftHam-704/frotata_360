# TF — Fontes jurídicas das regras de multa que viram cálculo

War game v5 (SoftHam Frotas 360), fase TF. Levantamento feito na fonte primária. Nenhum código foi alterado.

## Método e fontes

| Fonte | URL | Consulta (UTC / local UTC-4) |
|---|---|---|
| CTB, texto compilado e vigente (Planalto) | https://www.planalto.gov.br/ccivil_03/leis/l9503compilado.htm | 2026-12-11 12:27 UTC / 08:27 local |
| CTB, texto original com as redações anteriores riscadas (Planalto) | https://www.planalto.gov.br/ccivil_03/leis/l9503.htm | 2026-12-11 12:29 UTC / 08:29 local |
| Lei 14.071/2020 (Planalto) | https://www.planalto.gov.br/ccivil_03/_Ato2019-2022/2020/Lei/L14071.htm | 2026-12-11 12:33 UTC |
| Lei 14.229/2021 (Planalto) | https://www.planalto.gov.br/ccivil_03/_Ato2019-2022/2021/Lei/L14229.htm | 2026-12-11 12:33 UTC |
| Lei 14.599/2023 (Planalto) | https://www.planalto.gov.br/ccivil_03/_Ato2023-2026/2023/Lei/L14599.htm | 2026-12-11 12:33 UTC |
| Lista oficial de Resoluções CONTRAN (gov.br, página "Modificado em 04/11/2026", mais recente listada: Res. 1.033 de 22/10/2026) | https://www.gov.br/transportes/pt-br/assuntos/transito/conteudo-Senatran/resolucoes-contran | 2026-12-11 12:30 UTC |
| Res. CONTRAN 918/2022 (texto do DOU) | https://www.gov.br/transportes/pt-br/assuntos/transito/conteudo-contran/resolucoes/Resolucao9182022.pdf/@@display-file/file | 2026-12-11 12:30 UTC |
| Res. CONTRAN 918/2022 (compilada, gov.br) | https://www.gov.br/transportes/pt-br/assuntos/transito/conteudo-Senatran/resolucoes2/Resoluo918.compilada.pdf/@@display-file/file | 2026-12-11 12:32 UTC |
| Res. CONTRAN 991/2023 (única alteração da 918) | https://www.gov.br/transportes/pt-br/assuntos/transito/conteudo-contran/resolucoes/Resolucao9912023.pdf/@@display-file/file | 2026-12-11 12:31 UTC |
| Res. CONTRAN 710/2017 (multa NIC) | https://www.gov.br/transportes/pt-br/assuntos/transito/conteudo-contran/resolucoes/resolucao7102017.pdf/@@display-file/file | 2026-12-11 12:31 UTC |
| Res. CONTRAN 710/2017, retificação (renumeração dos arts. 6 a 11) | https://www.gov.br/transportes/pt-br/assuntos/transito/conteudo-contran/resolucoes/resolucao7102017_retificacao.pdf/@@display-file/file | 2026-12-11 12:31 UTC |
| Res. CONTRAN 710/2017, página HTML no gov.br ("Publicado em 19/12/2022") | https://www.gov.br/transportes/pt-br/assuntos/transito/conteudo-contran/resolucao-contran-no-710-de-25-de-outubro-de-2017 | 2026-12-11 12:32 UTC |
| Res. CONTRAN 931/2022 (SNE) | https://www.gov.br/transportes/pt-br/assuntos/transito/conteudo-contran/resolucoes/Resolucao9312022.pdf/@@display-file/file | 2026-12-11 12:33 UTC |

As páginas foram baixadas por HTTP direto (curl) dos servidores do Planalto e do gov.br e convertidas em texto. Os trechos riscados do Planalto foram detectados pelas marcas `<strike>`/`<s>` e `text-decoration: line-through`. As buscas web (firecrawl_search) serviram só para localizar documentos; nenhum texto abaixo vem de página secundária.

Observação sobre o Planalto: a página "compilado" (l9503compilado.htm) mostra apenas a redação vigente. As redações anteriores riscadas só aparecem na página original (l9503.htm). As duas páginas foram comparadas e a redação vigente é igual nas duas.

---

## 1. CTB art. 257 §§ 2º e 3º — quem responde: proprietário ou condutor

**Dispositivo:** Lei 9.503/1997 (CTB), art. 257, §§ 1º, 2º e 3º. Redação original de 1997; o Planalto não mostra redação anterior riscada nem nota de alteração.
**URL:** https://www.planalto.gov.br/ccivil_03/leis/l9503compilado.htm (consulta em 2026-12-11 12:27 UTC)

> Art. 257. As penalidades serão impostas ao condutor, ao proprietário do veículo, ao embarcador e ao transportador, salvo os casos de descumprimento de obrigações e deveres impostos a pessoas físicas ou jurídicas expressamente mencionados neste Código.
>
> § 1º Aos proprietários e condutores de veículos serão impostas concomitantemente as penalidades de que trata este Código toda vez que houver responsabilidade solidária em infração dos preceitos que lhes couber observar, respondendo cada um de per si pela falta em comum que lhes for atribuída.
>
> § 2º Ao proprietário caberá sempre a responsabilidade pela infração referente à prévia regularização e preenchimento das formalidades e condições exigidas para o trânsito do veículo na via terrestre, conservação e inalterabilidade de suas características, componentes, agregados, habilitação legal e compatível de seus condutores, quando esta for exigida, e outras disposições que deva observar.
>
> § 3º Ao condutor caberá a responsabilidade pelas infrações decorrentes de atos praticados na direção do veículo.

Complemento (art. 257, § 9º, redação original):

> § 9º O fato de o infrator ser pessoa jurídica não o exime do disposto no § 3º do art. 258 e no art. 259.

Complemento (Res. CONTRAN 918/2022, art. 5º, caput): a indicação só cabe quando "o condutor do veículo seja o responsável pela infração, não seja o proprietário ou o principal condutor do veículo e não seja identificado no ato do cometimento da infração".

**Regra para o código:** cada infração tem um responsável. Se a infração é de "ato praticado na direção" (§ 3º), o responsável é o condutor e cabe indicar o condutor. Se é de regularização, documentação, conservação ou características do veículo (§ 2º), o responsável é sempre o proprietário: não cabe indicação e não há risco de NIC. O cadastro de códigos de infração precisa de um campo `responsavel` (CONDUTOR | PROPRIETARIO) e a tela de indicação só deve aparecer para CONDUTOR.

---

## 2. CTB art. 257 § 7º — prazo para indicar o condutor

**Dispositivo:** CTB art. 257, § 7º, **redação dada pela Lei nº 14.071, de 2020** (Vigência). A Lei 14.071/2020 foi publicada no DOU de 14/10/2020 e, pelo seu art. 7º, entrou em vigor 180 dias depois da publicação. A data de 12 de abril de 2021 é confirmada pela própria Res. CONTRAN 918/2022 (art. 4º, § 6º, e art. 11), que trata "NA expedidas antes de 12 de abril de 2021" como regime anterior.
**URL:** https://www.planalto.gov.br/ccivil_03/leis/l9503compilado.htm (consulta em 2026-12-11 12:27 UTC)

Texto vigente:

> § 7º Quando não for imediata a identificação do infrator, o principal condutor ou o proprietário do veículo terá o prazo de 30 (trinta) dias, contado da notificação da autuação, para apresentá-lo, na forma em que dispuser o Contran, e, transcorrido o prazo, se não o fizer, será considerado responsável pela infração o principal condutor ou, em sua ausência, o proprietário do veículo. (Redação dada pela Lei nº 14.071, de 2020) (Vigência)

REVOGADA — não usar (texto original de 1997, riscado em l9503.htm):

> ~~§ 7º Não sendo imediata a identificação do infrator, o proprietário do veículo terá quinze dias de prazo, após a notificação da autuação, para apresentá-lo, na forma em que dispuser o CONTRAN, ao fim do qual, não o fazendo, será considerado responsável pela infração.~~

REVOGADA — não usar (riscado em l9503.htm):

> ~~§ 7º Não sendo imediata a identificação do infrator, o principal condutor ou o proprietário do veículo terá quinze dias de prazo, após a notificação da autuação, para apresentá-lo, na forma em que dispuser o Conselho Nacional de Trânsito (Contran), ao fim do qual, não o fazendo, será considerado responsável pela infração o principal condutor ou, em sua ausência, o proprietário do veículo. (Redação dada pela Lei nº 13.495, 2017)~~

Dispositivos ligados ao prazo, todos vigentes:

- CTB art. 281-A (incluído pela Lei 14.071/2020): "Na notificação de autuação e no auto de infração, quando valer como notificação de autuação, deverá constar o prazo para apresentação de defesa prévia, que não será inferior a 30 (trinta) dias, contado da data de expedição da notificação."
- CTB art. 282-A, § 2º (redação da Lei 14.071/2020): "Na hipótese de notificação prevista no caput deste artigo [notificação eletrônica], o proprietário ou o condutor autuado será considerado notificado 30 (trinta) dias após a inclusão da informação no sistema eletrônico e do envio da respectiva mensagem."
- Res. CONTRAN 918/2022, art. 4º, § 2º: "Na NA constará a data do término do prazo para a apresentação da defesa da autuação pelo proprietário do veículo, principal condutor ou pelo condutor infrator devidamente identificado, que não será inferior a 30 (trinta) dias, contados da data de expedição da NA ou publicação por edital, observado o disposto no art. 14."
- Res. CONTRAN 918/2022, art. 5º, VI: o formulário de identificação traz a "data do término do prazo para a identificação do condutor infrator e interposição da defesa da autuação".
- Res. CONTRAN 918/2022, art. 6º, I: o proprietário é responsável "caso não haja identificação do condutor infrator até o término do prazo fixado na NA".
- Res. CONTRAN 918/2022, art. 29: "A contagem dos prazos para apresentação de condutor e interposição da defesa da autuação e dos recursos de que trata esta Resolução será em dias consecutivos, excluindo-se o dia da notificação ou publicação por meio de edital, e incluindo-se o dia do vencimento. Parágrafo único. Considera-se prorrogado o prazo até o 1º (primeiro) dia útil se o vencimento cair em feriado, sábado, domingo, em dia que não houver expediente ou este for encerrado antes da hora normal."

**Regra para o código:** o prazo legal para indicar o condutor é de **30 dias corridos contados da notificação da autuação**. O dia da notificação não conta; o dia do vencimento conta; se o vencimento cair em dia sem expediente, o prazo passa para o próximo dia útil. **A fonte da verdade é a data-limite impressa na NA**, que é a que o órgão vai aplicar. O sistema deve gravar essa data quando o AIT entra. Se a data não for informada, o padrão calculado é "data da notificação + 30 dias corridos, ajustado para dia útil". Nunca usar um padrão menor como se fosse o prazo legal. Um prazo interno mais curto para o motorista confirmar é SLA da empresa e deve ter outro nome e outro campo.
Leitura combinada, a confirmar com o jurídico: no SNE, o art. 282-A § 2º considera o autuado notificado 30 dias após a inclusão no sistema, e só então começam os 30 dias do § 7º.

---

## 3. CTB art. 257 § 8º — valor da multa NIC da pessoa jurídica que não indica

**Dispositivo:** CTB art. 257, § 8º, **redação dada pela Lei nº 14.229, de 2021** (Vigência). A Lei 14.229/2021 foi publicada no DOU de 22/10/2021. Pelo seu art. 7º, III, a alteração do art. 257 entrou em vigor "após decorridos 180 (cento e oitenta) dias de sua publicação oficial". Pelo nosso cálculo (LC 95/1998, art. 8º, § 1º), isso dá 20/04/2022. Essa data não foi conferida em fonte oficial.
**URL:** https://www.planalto.gov.br/ccivil_03/leis/l9503compilado.htm (consulta em 2026-12-11 12:27 UTC). Texto da lei alteradora: https://www.planalto.gov.br/ccivil_03/_Ato2019-2022/2021/Lei/L14229.htm

**Confirmado: o valor é "2 (duas) vezes o da multa originária".**

Texto vigente:

> § 8º Após o prazo previsto no § 7º deste artigo, se o infrator não tiver sido identificado, e o veículo for de propriedade de pessoa jurídica, será lavrada nova multa ao proprietário do veículo, mantida a originada pela infração, cujo valor será igual a 2 (duas) vezes o da multa originária, garantidos o direito de defesa prévia e de interposição de recursos previstos neste Código, na forma estabelecida pelo Contran. (Redação dada pela Lei nº 14.229, de 2021) (Vigência)

REVOGADA — não usar (texto original de 1997, riscado em l9503.htm):

> ~~§ 8º Após o prazo previsto no parágrafo anterior, não havendo identificação do infrator e sendo o veículo de propriedade de pessoa jurídica, será lavrada nova multa ao proprietário do veículo, mantida a originada pela infração, cujo valor é o da multa multiplicada pelo número de infrações iguais cometidas no período de doze meses.~~

**Regra para o código:** só se aplica quando o proprietário é **pessoa jurídica**. A NIC é **uma nova multa, somada à original**, que continua de pé. O valor da NIC é **2 × o valor da multa originária**. Não existe mais o multiplicador "número de infrações iguais em 12 meses". A exposição total da PJ que não indica fica assim: original (1×) + NIC (2×) = **3× o valor original**. Exemplo: grave de R$ 195,23 dá NIC de R$ 390,46 e total de R$ 585,69. Se o proprietário for pessoa física, não há NIC.
Nota de cálculo: a "multa originária" é o valor cheio da infração. Se a infração já tiver fator agravante próprio (art. 258, § 2º), o valor-base é o valor agravado; leitura nossa do texto. Pela Res. 710, art. 4º, VII, a notificação da NIC informa o valor "integral e com o desconto aplicável nos termos do art. 284", ou seja, a NIC também admite o desconto do art. 284.

---

## 4. Resolução do CONTRAN que regulamenta a indicação do condutor e a NIC

O conjunto **vigente** é formado por três resoluções. Segundo a lista oficial do gov.br (consultada em 2026-12-11, com resoluções até a 1.033/2026), nenhuma delas foi revogada, e nenhuma resolução posterior trata da NIC.

### 4.1 Res. CONTRAN nº 918, de 28 de março de 2022 (DOU de 01/04/2022, em vigor desde 01/04/2022): procedimento de autuação, notificação e identificação do condutor

- Na lista do gov.br aparece como "Alterada pela Resolução 991/23". A Res. 991/2023 só mudou os arts. 25 e 27 (GRU/PagTesouro e cartão), então os artigos de identificação estão com a redação original. A versão "Compilada" no gov.br foi conferida e os arts. 5º, 6º, 7º, 21 e 29 são idênticos ao DOU.
- A 918 revogou as Res. 156/04, 424/12, 442/13, 574/15, 619/16, 697/17, 736/18 e 845/21 (art. 38). A Res. 404/2012 já tinha sido revogada pela 619/16. **A 918 não revoga a Res. 710/2017.**
- Artigos relevantes:
  - **Art. 4º, § 2º**: o prazo de defesa e de indicação que consta na NA é de pelo menos 30 dias contados da expedição da NA (transcrito no item 2).
  - **Art. 5º, caput e incisos I a X**: o formulário de identificação acompanha a NA. Campos mínimos: órgão, dados do condutor (nome, CNH, identidade, CPF), assinatura do proprietário e do condutor, placa e AIT, data do término do prazo, consequências da não identificação "nos termos dos §§ 7º e 8º do art. 257 do CTB", e a regra de que a indicação "somente será acatada e produzirá efeitos legais se o formulário de identificação do condutor estiver corretamente preenchido, sem rasuras, com assinaturas originais do condutor e do proprietário do veículo".
  - **Art. 5º, § 1º, II** (PJ privada sem assinatura do condutor): anexar "cópia de documento onde conste cláusula de responsabilidade por infrações cometidas pelo condutor e comprove a posse do veículo no momento do cometimento da infração", com, no mínimo, a identificação do veículo, do proprietário e do condutor, a cláusula de responsabilidade e o período de posse.
  - **Art. 5º, § 5º**: o formulário pode ser substituído por outro documento que tenha as informações mínimas.
  - **Art. 5º, § 8º**: "Para fins de indicação do condutor infrator, o principal condutor equipara-se ao proprietário do veículo."
  - **Art. 6º**: "O proprietário do veículo será considerado responsável pela infração cometida, respeitado o disposto no § 2º do art. 5º, nas seguintes situações: I - caso não haja identificação do condutor infrator até o término do prazo fixado na NA; II - caso a identificação seja feita em desacordo com o estabelecido no art. 5º; ou III - caso não haja registro de comunicação de venda à época da infração."
  - **Art. 7º**: "Ocorrendo a hipótese prevista no art. 6º e sendo o proprietário do veículo pessoa jurídica, será imposta multa, nos termos do § 8º do art. 257 do CTB, expedindo-se a NP ao proprietário do veículo, nos termos de regulamentação específica."
  - **Art. 8º**: em arrendamento, comodato ou aluguel registrado no Detran, o possuidor equipara-se ao proprietário. As notificações só vão para o possuidor se o contrato tiver vigência de 180 dias ou mais.
  - **Art. 20**: pagamento até o vencimento da NP = "valor original x 0,80".
  - **Art. 21**: pagamento pelo SNE sem defesa nem recurso = "valor original x 0,60", "em qualquer fase do processo, até o vencimento da multa".
  - **Art. 29**: contagem em dias consecutivos (transcrito no item 2).

### 4.2 Res. CONTRAN nº 710, de 25 de outubro de 2017 (DOU de 30/10/2017): "Regulamenta os procedimentos para a imposição da penalidade de multa à pessoa jurídica proprietária do veículo por não identificação do condutor infrator (multa NIC)"

- É a "regulamentação específica" citada no art. 7º da Res. 918. Na lista do gov.br aparece sem marca de revogação.
- **Revogou a Res. CONTRAN 151/2003**, junto com a 162/2004 e a 393/2011. A lista do gov.br registra a 151/03 como "Revogada pela Resolução 710/17", e o texto da 710 diz: "Ficam revogadas as Resoluções CONTRAN nº 151, de 8 de outubro de 2003, nº 162, de 26 de maio de 2004, e nº 393, de 25 de outubro de 2011." Esse texto é o art. 10 no DOU e passou a art. 9º pela retificação. **A Res. 151 não está vigente.**
- Artigos relevantes, com a numeração após a retificação:
  - **Art. 1º**: "A penalidade de multa por não identificação do condutor infrator (multa NIC), prevista no § 8º do art. 257 do Código de Trânsito Brasileiro (CTB), será aplicada à pessoa jurídica proprietária do veículo pela autoridade de trânsito responsável pela lavratura do auto da infração originária para a qual não houve regular identificação do condutor infrator. Parágrafo único. A aplicação da penalidade de multa NIC dispensa lavratura de auto de infração e expedição de notificação da autuação."
  - **Art. 2º**: "O arquivamento do auto da infração originária para a qual não houve regular identificação do condutor infrator ensejará o cancelamento da correspondente penalidade de multa NIC."
  - **Art. 3º** (texto ainda publicado, mas **INCOMPATÍVEL com a lei vigente — não usar**): ~~"O valor da multa NIC será obtido com a multiplicação do valor previsto para a multa originária pelo número de infrações iguais cometidas no período de 12 (doze) meses."~~ Os §§ 1º a 3º definem "infrações iguais". O art. 7º (antigo 8º) trata de recálculo do "fator multiplicador". Esse artigo regulamentava a redação de 1997 do § 8º, revogada pela Lei 14.229/2021. A página HTML da Res. 710 no gov.br ("Publicado em 19/12/2022") ainda mostra o art. 3º sem nota de alteração. Prevalece a lei (2×). Essa conclusão é nossa, por hierarquia e lei posterior; não há ato formal do CONTRAN que revogue o art. 3º.
  - **Art. 4º, VII**: a notificação da NIC traz o "valor da multa integral e com o desconto aplicável nos termos do art. 284 do CTB".
  - **Art. 5º** (antigo 6º): "A falta de pagamento da multa NIC impedirá a transferência de propriedade e o licenciamento do veículo, nos termos do art. 124, VIII, combinado com o art. 128 e com o art. 131, § 2º, todos do CTB."
  - **Art. 6º** (antigo 7º): "Da imposição da penalidade de multa NIC caberá recurso, na forma dos arts. 285 e seguintes do CTB."

### 4.3 Res. CONTRAN nº 931, de 28 de março de 2022 (DOU de 01/04/2022, em vigor desde 01/04/2022): Sistema de Notificação Eletrônica (SNE)

- **Art. 2º**: o SNE funciona "mediante adesão prévia".
- **Art. 5º**: "Considera-se expedida a notificação de autuação, para fins de cumprimento do prazo de trinta dias de que trata o inciso II do parágrafo único do art. 281 do CTB, a efetiva disponibilização da notificação no SNE, devendo essa informação ser registrada no sistema."
- **Art. 9º, § 1º**: os documentos de arrecadação são gerados "I - com desconto de quarenta por cento nas condições estabelecidas pelo § 1º do art. 284 do CTB; II - com desconto de vinte por cento, até o vencimento, nos termos do caput do art. 284 do CTB, facultada ao infrator a possibilidade de apresentar defesa ou recurso; ou III - acrescido de juros de mora, nos termos do § 4º do art. 284 do CTB [...]". O **§ 4º** diz: "O SNE não permitirá o parcelamento das multas de trânsito."
- **Art. 11**: "O SNE disponibilizará o Formulário de Identificação do Condutor Infrator, referente às notificações de autuação informadas eletronicamente."

**Regra para o código:** use a Res. 918/2022 para o procedimento de indicação, o prazo, a contagem e os documentos exigidos da PJ; a Res. 710/2017 para a NIC (só PJ, sem novo AIT, cai junto se o AIT original for arquivado, admite recurso e o desconto do art. 284, e bloqueia licenciamento e transferência enquanto não for paga), **ignorando o multiplicador do art. 3º**; e a Res. 931/2022 para o SNE. Não usar a Res. 151/2003 nem a 404/2012.

---

## 5. CTB art. 284 — pagamento com desconto (20% e 40%)

**Dispositivo:** CTB art. 284, caput (redação original de 1997, sem alteração) e §§ 1º a 6º.
**URL:** https://www.planalto.gov.br/ccivil_03/leis/l9503compilado.htm (consulta em 2026-12-11 12:27 UTC)

Texto vigente:

> Art. 284. O pagamento da multa poderá ser efetuado até a data do vencimento expressa na notificação, por oitenta por cento do seu valor.
>
> § 1º Caso o infrator declare pelo sistema de notificação eletrônica de que trata o art. 282-A deste Código a opção por não apresentar defesa prévia nem recurso, reconhecendo o cometimento da infração, o pagamento da multa poderá ser efetuado por 60% (sessenta por cento) do seu valor, em qualquer fase do processo, até o vencimento do prazo de pagamento da multa, desde que a adesão ao sistema seja realizada antes do correspondente envio da notificação da autuação. (Redação dada pela Lei nº 14.599, de 2023)
>
> § 2º O recolhimento do valor da multa não implica renúncia ao questionamento administrativo, que pode ser realizado a qualquer momento, respeitado o disposto no § 1º. (Incluído pela Lei nº 13.281, de 2016) (Vigência)
>
> § 3º Não incidirá cobrança moratória e não poderá ser aplicada qualquer restrição, inclusive para fins de licenciamento e transferência, enquanto não for encerrada a instância administrativa de julgamento de infrações e penalidades. (Incluído pela Lei nº 13.281, de 2016) (Vigência)
>
> § 4º Encerrada a instância administrativa de julgamento de infrações e penalidades, a multa não paga até o vencimento será acrescida de juros de mora equivalentes à taxa referencial do Sistema Especial de Liquidação e de Custódia (Selic) para títulos federais acumulada mensalmente, calculados a partir do mês subsequente ao da consolidação até o mês anterior ao do pagamento, e de 1% (um por cento) relativamente ao mês em que o pagamento estiver sendo efetuado. (Incluído pela Lei nº 13.281, de 2016) (Vigência)
>
> § 5º O sistema de notificação eletrônica de que trata o art. 282-A deste Código deve disponibilizar, na mesma plataforma, campo destinado à apresentação de defesa prévia e de recurso, quando o infrator não reconhecer o cometimento da infração, na forma regulamentada pelo Contran. (Redação dada pela Lei nº 14.440, de 2022)
>
> § 6º O desconto previsto no § 1º deste artigo será concedido ainda que o órgão responsável pela aplicação da penalidade de multa não tiver aderido ao sistema de notificação eletrônica de que trata o art. 282-A deste Código, desde que o infrator tenha cumprido os requisitos nele descritos. (Incluído pela Lei nº 14.599, de 2023)

A Lei 14.599/2023 foi publicada no DOU de 20/06/2023 e entrou em vigor na publicação (art. 8º).

REVOGADA — não usar (riscadas em l9503.htm):

> ~~Parágrafo único. Não ocorrendo o pagamento da multa no prazo estabelecido, seu valor será atualizado à data do pagamento, pelo mesmo número de UFIR fixado no art. 258.~~ (original de 1997)
>
> ~~§ 1º Caso o infrator opte pelo sistema de notificação eletrônica, se disponível, conforme regulamentação do Contran, e opte por não apresentar defesa prévia nem recurso, reconhecendo o cometimento da infração, poderá efetuar o pagamento da multa por 60% (sessenta por cento) do seu valor, em qualquer fase do processo, até o vencimento da multa. (Incluído pela Lei nº 13.281, de 2016)~~
>
> ~~§ 1º Caso o infrator opte pelo sistema de notificação eletrônica, conforme regulamentação do Contran, e opte por não apresentar defesa prévia nem recurso, reconhecendo o cometimento da infração, poderá efetuar o pagamento da multa por 60% (sessenta por cento) do seu valor, em qualquer fase do processo, até o vencimento da multa. (Redação dada pela Lei nº 14.071, de 2020)~~
>
> ~~§ 1º Caso o infrator declare pelo sistema de notificação eletrônica de que trata o art. 282-A deste Código a opção por não apresentar defesa prévia nem recurso, reconhecendo o cometimento da infração, o pagamento da multa poderá ser efetuado por 60% (sessenta por cento) do seu valor, em qualquer fase do processo, até o vencimento do prazo de pagamento da multa. (Redação dada pela Lei nº 14.440, de 2022)~~
>
> ~~§ 5º O sistema de notificação eletrônica, referido no § 1º deste artigo, deve disponibilizar, na mesma plataforma, campo destinado à apresentação de defesa prévia e de recurso, quando o condutor não reconhecer o cometimento da infração, na forma regulamentada pelo Contran. (Incluído pela Lei nº 14.071, de 2020)~~

Atenção: o art. 21 da Res. CONTRAN 918/2022 (texto de 2022, não alterado) ainda não menciona a exigência de "adesão antes do envio da notificação da autuação". Essa exigência foi criada pela Lei 14.599/2023, e prevalece a lei.

**Regra para o código:**
- **Desconto de 20%** (paga 80%): vale para qualquer infrator que pague até o vencimento da NP. Pode apresentar defesa ou recurso (Res. 931, art. 9º, § 1º, II).
- **Desconto de 40%** (paga 60%) exige **todas** as condições abaixo:
  - (a) o infrator aderiu ao SNE **antes** do envio da NA daquele AIT;
  - (b) declarou pelo SNE que não vai apresentar defesa prévia nem recurso, reconhecendo a infração;
  - (c) paga até o vencimento do prazo de pagamento.

  A elegibilidade é por AIT: comparar `data_adesao_sne < data_envio_NA`. O desconto vale mesmo que o órgão autuador não tenha aderido ao SNE (§ 6º).
- Os dois descontos não se somam: são alternativos (60% ou 80% do valor).
- Depois do vencimento não há desconto. Encerrada a instância administrativa, incidem Selic e 1% no mês do pagamento (§ 4º). A Res. 918 detalha nos arts. 22 e 23: até o último dia do mês seguinte ao vencimento, "valor original x 1,01"; depois disso, Selic acumulada mais 1%.
- O SNE não parcela (Res. 931, art. 9º, § 4º).

---

## 6. CTB art. 259 — pontos por gravidade

**Dispositivo:** CTB art. 259, caput e incisos I a IV, **redação original de 1997**. Não há redação riscada nem nota de alteração no Planalto, e a Lei 14.071/2020 não mexeu nesses números. O § 4º tem redação dada pela Lei 14.071/2020.
**URL:** https://www.planalto.gov.br/ccivil_03/leis/l9503compilado.htm (consulta em 2026-12-11 12:27 UTC)

> Art. 259. A cada infração cometida são computados os seguintes números de pontos:
> I - gravíssima - sete pontos;
> II - grave - cinco pontos;
> III - média - quatro pontos;
> IV - leve - três pontos.
>
> § 4º Ao condutor identificado será atribuída pontuação pelas infrações de sua responsabilidade, nos termos previstos no § 3º do art. 257 deste Código, exceto aquelas: (Redação dada pela Lei nº 14.071, de 2020)
> I - praticadas por passageiros usuários do serviço de transporte rodoviário de passageiros em viagens de longa distância [...] (Incluído pela Lei nº 14.071, de 2020)
> II - previstas no art. 221, nos incisos VII e XXI do art. 230 e nos arts. 232, 233, 233-A, 240 e 241 deste Código, sem prejuízo da aplicação das penalidades e medidas administrativas cabíveis; (Incluído pela Lei nº 14.071, de 2020)
> III - puníveis de forma específica com suspensão do direito de dirigir. (Incluído pela Lei nº 14.071, de 2020) (Vigência)

REVOGADA — não usar (riscada em l9503.htm):

> ~~§ 4º Ao condutor identificado no ato da infração será atribuída pontuação pelas infrações de sua responsabilidade, nos termos previstos no § 3º do art. 257, excetuando-se aquelas praticadas por passageiros usuários do serviço de transporte rodoviário de passageiros [...] (Incluído pela Lei nº 13.103, de 2015)~~

Valores de referência (CTB art. 258, redação dada pela Lei nº 13.281, de 2016): gravíssima R$ 293,47; grave R$ 195,23; média R$ 130,16; leve R$ 88,38. A redação anterior em UFIR (180/120/80/50 UFIR) está riscada e REVOGADA — não usar. Pela Res. 918/2022, art. 10, § 4º, a advertência por escrito não gera pontos.

**Regra para o código:** gravíssima = 7, grave = 5, média = 4, **leve = 3**. Os pontos não são atribuídos ao condutor nos casos do art. 259 § 4º: infrações dos arts. 221, 230 VII e XXI, 232, 233, 233-A, 240 e 241, e infrações punidas especificamente com suspensão. A gravidade deve vir do **código da infração** (tabela do MBFT), não do valor em reais. Multas agravadas (art. 258, § 2º) multiplicam o valor sem mudar a gravidade.

---

## 7. CTB art. 261 — limites de pontos para suspensão

**Dispositivo:** CTB art. 261. O caput tem redação dada pela Lei 13.281/2016; o inciso I e as alíneas a, b e c têm redação ou inclusão da Lei 14.071/2020; o § 5º tem redação dada pela Lei 14.071/2020.
**URL:** https://www.planalto.gov.br/ccivil_03/leis/l9503compilado.htm (consulta em 2026-12-11 12:27 UTC)

Texto vigente:

> Art. 261. A penalidade de suspensão do direito de dirigir será imposta nos seguintes casos: (Redação dada pela Lei nº 13.281, de 2016) (Vigência)
> I - sempre que, conforme a pontuação prevista no art. 259 deste Código, o infrator atingir, no período de 12 (doze) meses, a seguinte contagem de pontos: (Redação dada pela Lei nº 14.071, de 2020) (Vigência)
> a) 20 (vinte) pontos, caso constem 2 (duas) ou mais infrações gravíssimas na pontuação; (Incluído pela Lei nº 14.071, de 2020) (Vigência)
> b) 30 (trinta) pontos, caso conste 1 (uma) infração gravíssima na pontuação; (Incluído pela Lei nº 14.071, de 2020) (Vigência)
> c) 40 (quarenta) pontos, caso não conste nenhuma infração gravíssima na pontuação; (Incluído pela Lei nº 14.071, de 2020) (Vigência)
> II - por transgressão às normas estabelecidas neste Código, cujas infrações preveem, de forma específica, a penalidade de suspensão do direito de dirigir. (Incluído pela Lei nº 13.281, de 2016) (Vigência)
>
> § 1º Os prazos para aplicação da penalidade de suspensão do direito de dirigir são os seguintes: (Redação dada pela Lei nº 13.281, de 2016) (Vigência)
> I - no caso do inciso I do caput: de 6 (seis) meses a 1 (um) ano e, no caso de reincidência no período de 12 (doze) meses, de 8 (oito) meses a 2 (dois) anos; (Incluído pela Lei nº 13.281, de 2016) (Vigência)
>
> § 3º A imposição da penalidade de suspensão do direito de dirigir elimina a quantidade de pontos computados, prevista no inciso I do caput ou no § 5º deste artigo, para fins de contagem subsequente. (Redação dada pela Lei nº 14.071, de 2020) (Vigência)
>
> § 5º No caso do condutor que exerce atividade remunerada ao veículo, a penalidade de suspensão do direito de dirigir de que trata o caput deste artigo será imposta quando o infrator atingir o limite de pontos previsto na alínea c do inciso I do caput deste artigo, independentemente da natureza das infrações cometidas, facultado a ele participar de curso preventivo de reciclagem sempre que, no período de 12 (doze) meses, atingir 30 (trinta) pontos, conforme regulamentação do Contran. (Redação dada pela Lei nº 14.071, de 2020) (Vigência)
>
> § 6º Concluído o curso de reciclagem previsto no § 5º, o condutor terá eliminados os pontos que lhe tiverem sido atribuídos, para fins de contagem subsequente. (Incluído pela Lei nº 13.154, de 2015)
>
> § 7º O motorista que optar pelo curso previsto no § 5º não poderá fazer nova opção no período de 12 (doze) meses. (Redação dada pela Lei nº 13.281, de 2016) (Vigência)
>
> § 8º A pessoa jurídica concessionária ou permissionária de serviço público tem o direito de ser informada dos pontos atribuídos, na forma do art. 259, aos motoristas que integrem seu quadro funcional, exercendo atividade remunerada ao volante, na forma que dispuser o Contran. (Incluído pela Lei nº 13.154, de 2015)

REVOGADAS — não usar (riscadas em l9503.htm):

> ~~I - sempre que o infrator atingir a contagem de 20 (vinte) pontos, no período de 12 (doze) meses, conforme a pontuação prevista no art. 259; (Incluído pela Lei nº 13.281, de 2016)~~
>
> ~~§ 3º A imposição da penalidade de suspensão do direito de dirigir elimina os 20 (vinte) pontos computados para fins de contagem subsequente. (Incluído pela Lei nº 12.547, de 2011)~~
>
> ~~§ 5º O condutor que exerce atividade remunerada em veículo, habilitado na categoria C, D ou E, será convocado pelo órgão executivo de trânsito estadual a participar de curso preventivo de reciclagem sempre que, no período de um ano, atingir quatorze pontos, conforme regulamentação do Contran. (Incluído pela Lei nº 13.154, de 2015)~~
>
> ~~§ 5º O condutor que exerce atividade remunerada em veículo, habilitado na categoria C, D ou E, poderá optar por participar de curso preventivo de reciclagem sempre que, no período de 1 (um) ano, atingir 14 (quatorze) pontos, conforme regulamentação do Contran. (Redação dada pela Lei nº 13.281, de 2016)~~
>
> Também riscados: o caput original de 1997 ("prazo mínimo de um mês até o máximo de um ano") e os §§ 1º anteriores (20 pontos; redação original e redação da Lei 12.547/2011).

**Regra para o código:** a janela é **móvel de 12 meses** por condutor.
- Condutor comum: limite de **20** pontos se houver 2 ou mais gravíssimas na janela, **30** se houver exatamente 1 gravíssima, **40** se não houver nenhuma.
- **Condutor que exerce atividade remunerada** (campo EAR na CNH): limite fixo de **40**, independentemente da natureza das infrações. Ele pode fazer o curso preventivo de reciclagem ao atingir **30** pontos, no máximo uma vez a cada 12 meses (§ 7º). O curso zera os pontos (§ 6º).
- A suspensão também zera a contagem (§ 3º).
- Infrações com suspensão específica (inciso II) suspendem independentemente dos pontos.
- Alertas sugeridos: avisar perto do limite aplicável a cada motorista (20, 30 ou 40) e, para o EAR, avisar aos 30 pontos.
- A pontuação não deve somar infrações excluídas pelo art. 259 § 4º nem advertências.

---

## 8. CTB art. 230, V — licenciamento (exemplo de infração do proprietário)

**Dispositivo:** CTB art. 230, inciso V. Redação original de 1997, sem redação riscada no Planalto. A cominação comum aos incisos I a VI vem logo após o inciso VI.
**URL:** https://www.planalto.gov.br/ccivil_03/leis/l9503compilado.htm (consulta em 2026-12-11 12:27 UTC)

> Art. 230. Conduzir o veículo:
> [...]
> V - que não esteja registrado e devidamente licenciado;
> VI - com qualquer uma das placas de identificação sem condições de legibilidade e visibilidade:
> Infração - gravíssima;
> Penalidade - multa e apreensão do veículo;
> Medida administrativa - remoção do veículo;

Nota: o texto do art. 230 ainda diz "apreensão do veículo", mas a penalidade de apreensão foi revogada do rol do art. 256 (inciso IV: "(Revogado pela Lei nº 13.281, de 2016)"). Na prática, as consequências são a multa e a medida administrativa de remoção.

**Natureza:** gravíssima (7 pontos; R$ 293,47, sem fator multiplicador no texto). **Responsabilidade:** é do **proprietário**, porque se encaixa no art. 257 § 2º ("prévia regularização e preenchimento das formalidades e condições exigidas para o trânsito do veículo na via terrestre"). Essa classificação é inferência nossa a partir do § 2º; ver "Não verificado". Como a responsabilidade é do proprietário, **não cabe indicação de condutor** e não há NIC. O inciso V não está entre as exceções de pontuação do art. 259 § 4º, II, que cita só os incisos VII e XXI do art. 230.

**Regra para o código:** o AIT do art. 230 V (licenciamento vencido) é marcado como `responsavel = PROPRIETARIO`, gravidade gravíssima, valor-base R$ 293,47. O fluxo de "indicar condutor" não é oferecido e não é gerada exposição a NIC. O risco que pode ser evitado é o vencimento do CRLV, então o sistema deve alertar antes do vencimento do licenciamento.

---

## Tabela: Regra -> Dispositivo -> Valor para o código

| Regra | Dispositivo | Valor para o código |
|---|---|---|
| Responsável pela infração | CTB 257 §§ 2º e 3º | `CONDUTOR` (atos na direção) ou `PROPRIETARIO` (regularização, documentos, conservação e características do veículo) |
| Cabe indicação de condutor? | CTB 257 § 3º e § 7º; Res. 918 art. 5º | só se `responsavel = CONDUTOR` e o condutor não foi identificado no ato |
| Prazo para indicar | CTB 257 § 7º (Lei 14.071/2020); CTB 281-A; Res. 918 arts. 4º § 2º e 29 | 30 dias corridos contados da notificação da autuação; vale a data impressa na NA; exclui o dia inicial, inclui o final e prorroga para o próximo dia útil |
| Notificação pelo SNE | CTB 282-A § 2º | notificado 30 dias após a inclusão no sistema (o prazo de 30 dias corre depois disso; leitura a confirmar) |
| NIC: quem paga | CTB 257 § 8º; Res. 710 art. 1º | só proprietário pessoa jurídica |
| NIC: valor | CTB 257 § 8º (Lei 14.229/2021) | `nic = 2 × valor_original`; a multa original continua; total = 3 × original |
| NIC: multiplicador por "infrações iguais em 12 meses" | CTB 257 § 8º redação 1997; Res. 710 art. 3º | REVOGADO / incompatível: não usar |
| NIC cai junto com o AIT | Res. 710 art. 2º | se o AIT original for arquivado, a NIC é cancelada |
| NIC admite desconto do 284 | Res. 710 art. 4º, VII | sim: o valor integral e o valor com desconto aparecem na NP da NIC |
| NIC não paga | Res. 710 art. 5º (pós-retificação) | bloqueia licenciamento e transferência |
| Desconto padrão | CTB 284 caput; Res. 918 art. 20 | paga 0,80 × valor até o vencimento da NP; pode recorrer |
| Desconto SNE | CTB 284 § 1º (Lei 14.599/2023) e § 6º; Res. 918 art. 21; Res. 931 art. 9º § 1º I | paga 0,60 × valor (desconto de 40%) se: adesão ao SNE **antes do envio da NA**, renúncia a defesa e recurso pelo SNE, e pagamento até o vencimento |
| Descontos acumulam? | CTB 284 caput e § 1º | não: 0,60 ou 0,80 |
| Após o vencimento | CTB 284 § 4º; Res. 918 arts. 22 e 23 | sem desconto; até o fim do mês seguinte, ×1,01; depois, Selic acumulada + 1% |
| Valores-base | CTB 258 (Lei 13.281/2016) | Gravíssima 29347 c; Grave 19523 c; Média 13016 c; Leve 8838 c (em centavos) |
| Pontos | CTB 259 | Gravíssima 7; Grave 5; Média 4; **Leve 3** |
| Infrações sem pontos para o condutor | CTB 259 § 4º | arts. 221, 230 VII e XXI, 232, 233, 233-A, 240 e 241; infrações com suspensão específica; advertência (Res. 918 art. 10 § 4º) |
| Suspensão: condutor comum | CTB 261 I a, b, c (Lei 14.071/2020) | janela móvel de 12 meses: 20 pts (2 ou mais gravíssimas), 30 pts (1 gravíssima), 40 pts (nenhuma) |
| Suspensão: EAR | CTB 261 § 5º (Lei 14.071/2020) | 40 pts fixo; curso preventivo opcional aos 30 pts, uma vez a cada 12 meses |
| Licenciamento | CTB 230 V | gravíssima, 7 pts, R$ 293,47, remoção; responsável: proprietário |

---

## Divergências com o código atual

Comparação feita com o código em 2026-12-11. Os números de linha foram conferidos no arquivo.

| # | Onde | O que o código faz | O que a fonte diz | Divergência |
|---|---|---|---|---|
| D1 | `apps/api/src/infra/control-tower-pg.ts` L296-297 | `nicMultiplier = 2`; `nicRiskValue = original × 2` | CTB 257 § 8º: NIC = 2 × multa originária, e a original continua | **Bate com a lei** para o valor da NIC. Para mostrar a exposição total, somar a original (3×). Conferir se a tela não apresenta o 2× como "total". |
| D2 | `packages/shared-domain/src/roi-engine.ts` L82-85 | `nicPenaltyExposureCents += originalAmountCents` (1×), com comentário "no minimo ao valor integral adicional" | NIC = 2 × original | **Diverge.** A exposição a NIC fica pela metade. O certo é `2 × originalAmountCents` e só quando o proprietário é PJ e a infração é de responsabilidade do condutor. O comentário também está errado ("no mínimo 1×"). Além disso, o motor do ROI e o control-tower usam multiplicadores diferentes (1× contra 2×): o mesmo dado vai mostrar números diferentes em telas diferentes. |
| D3 | `packages/shared-domain/src/roi-engine.ts` L68 | desconto SNE = `original × 0.4` quando `sneDiscount40Eligible` | CTB 284 § 1º: paga 60%, ou seja, desconto de 40% | **Bate com a lei** no valor. O que falta é a condição: a elegibilidade exige adesão ao SNE **antes do envio da NA**, renúncia a defesa e recurso e pagamento até o vencimento (Lei 14.599/2023). Verificar como `sneDiscount40Eligible` é calculado. O mesmo vale para `sne40Value = original × 0.6` em control-tower-pg.ts L295, que está correto como "valor a pagar". O desconto de 20% (art. 284 caput) não aparece em nenhum dos dois arquivos; nenhuma ocorrência foi encontrada em `apps/api/src` nem em `packages/shared-domain/src`. |
| D4 | `apps/api/src/infra/control-tower-pg.ts` L830 (e L299-301) | prazo de indicação padrão = agora + 48 h | CTB 257 § 7º: 30 dias corridos da notificação; data impressa na NA (Res. 918 arts. 4º § 2º e 29) | **Diverge.** O padrão de 48 h não tem base legal como prazo de indicação. Tratar como SLA interno, se for essa a intenção, e guardar o prazo legal em outro campo. Também diverge porque conta a partir de "agora" (cadastro no sistema) e não da notificação. |
| D5 | `apps/api/src/server.ts` L591 | `driverIdDeadlineDays ?? 7` | 30 dias corridos da notificação | **Diverge** (7 ≠ 30), e diverge de D4 (48 h ≠ 7 dias): o mesmo conceito tem dois padrões diferentes no sistema. |
| D6 | `apps/api/src/infra/control-tower-pg.ts` L345 (`points`) e L338-344 (`severity`) | pontos: ≥ 29347 → 7; ≥ 19523 → 5; senão **4** (a Leve recebe 4); a gravidade é deduzida pelo valor em centavos | CTB 259: Leve = **3** | **Diverge.** A Leve deve receber 3. Além disso, deduzir gravidade e pontos pelo valor erra em multas agravadas (art. 258 § 2º): por exemplo, uma média ×2 (R$ 260,32) cai como "Grave"/5 pts, e uma grave ×3 cai como "Gravíssima"/7. A gravidade deve vir do código da infração. |

Ocorrências relacionadas encontradas, fora do pedido e não analisadas a fundo:
- `apps/api/src/infra/alert-engine-pg.ts` L6 e L359-373: alerta `NIC_72H` ("72h restantes para indicação").
- `control-tower-pg.ts` L827 e `server.ts` L590: prazo SNE padrão de 5 dias.

O prazo legal do desconto SNE é o "vencimento do prazo de pagamento da multa" que consta na NP, e não um número fixo de dias.

---

## Não verificado

1. **Natureza "proprietário" do art. 230 V na tabela oficial.** O Manual Brasileiro de Fiscalização de Trânsito (Res. CONTRAN 985/2022, alterada pelas Res. 1003/23, 1009/24, 1012/24, 1013/24 e 1031/26) traz para cada código de infração o campo "infrator" (proprietário ou condutor). Os anexos (PDFs grandes) não foram abertos. A classificação do item 8 vem só do art. 257 § 2º do CTB. A tabela `código de infração -> responsável/gravidade/pontos` do sistema deve ser montada a partir do MBFT vigente.
2. **Data exata de vigência do § 8º (Lei 14.229/2021).** "20/04/2022" é cálculo nosso pela LC 95/1998; o Planalto só traz o link "(Vigência)".
3. **Revogação formal do art. 3º da Res. 710/2017.** Não encontramos ato do CONTRAN que altere ou revogue esse artigo. A página HTML do gov.br ainda o exibe. A conclusão de que não se aplica é nossa (lei posterior e superior). Confirmar com o jurídico.
4. **Contagem combinada SNE (282-A § 2º) + § 7º.** A leitura de que os 30 dias para indicar só começam 30 dias depois da disponibilização no SNE é interpretação; não há dispositivo que diga isso com essas palavras. A Res. 931, art. 5º, trata apenas da "expedição" da NA.
5. **Res. 918/2022 e Lei 14.599/2023.** O art. 21 da Res. 918 (compilada no gov.br) não incorporou a condição de "adesão antes do envio da NA". Não foi verificado se o órgão máximo executivo (Senatran) publicou portaria ou instrução complementar sobre isso.
6. **Jurisprudência** (por exemplo, o tema do STJ sobre dupla notificação da NIC, noticiado em 11/01/2022) não foi lida na fonte primária. A notícia do STJ encontrada na busca cita a redação antiga do § 8º.
7. **Portal de Resoluções "consolidadas" (homologação)** em `/conteudo-contran/resolucoes_consolidadas/resolucoes-contran-homologacao`: foi baixado, mas só tinha o link da página HTML da 710. Não foi examinado além disso.

# NF-e de veículos novos e usados — módulo do aplicativo

Complemento ao guia *RENAVE — Revendas e Concessionárias*, para quem vai desenvolver o aplicativo de gestão de revendas e concessionárias: por que a emissão de Nota Fiscal Eletrônica (NF-e) de veículos novos e usados é parte central do produto, quais operações fiscais o sistema precisa cobrir, como o veículo aparece no XML, como tratar tributação sem transformar o software em consultoria fiscal, e como sincronizar NF-e, estoque e Registro Nacional de Veículos em Estoque (RENAVE).

> [!WARNING]
> Este documento organiza legislação, leiaute oficial da NF-e e prática de mercado para apoiar decisão de produto e desenvolvimento. Ele não substitui o contador e o advogado tributário da loja, nem a validação na Secretaria da Fazenda (SEFAZ) de cada unidade da federação (UF) onde o cliente opera. CFOP, Código de Situação Tributária (CST), Código de Situação da Operação no Simples Nacional (CSOSN), alíquota, base de cálculo e benefício fiscal citados aqui são **referências de enquadramento** para desenhar o sistema — a regra que vale para uma loja concreta depende da UF, do regime tributário, da operação e da parametrização aprovada pelo contador dela.

Ao longo do texto, três rótulos separam o que é norma do que é decisão sua:

- **Fato oficial:** o que está em lei, convênio, resolução, manual de orientação do contribuinte (MOC) ou nota técnica (NT) oficial.
- **Prática de mercado:** o que emissores, provedores fiscais e sistemas de gestão de lojas já fazem hoje. Serve como referência, não como norma.
- **Recomendação:** sugestão de arquitetura, escopo ou processo para o seu aplicativo.

## Resposta curta: sim, e é o eixo do aplicativo

Sim, parceiro: a NF-e não é um botão no fim da venda. Ela é o documento que amarra, ao mesmo tempo:

- o **estoque** — é a NF-e de entrada que documenta a origem do veículo e a de saída que documenta para quem ele foi;
- o **RENAVE** — a Resolução CONTRAN nº 1.026/2026 exige NF-e emitida de forma integrada e sincronizada com cada registro, e os dados mínimos de entrada, saída e transferência incluem número e chave da NF-e correspondente;
- a **tributação** — ICMS, substituição tributária (ST), IPI, PIS, Cofins e, agora, IBS e CBS são calculados e destacados a partir dela;
- a **transferência e o emplacamento** — sem NF-e de venda consistente, o comprador trava no DETRAN, e o veículo novo nem pode ser registrado sem a cadeia fiscal e de estoque correta;
- o **financiamento** — valor, comprador e veículo da NF-e precisam bater com o contrato e com o apontamento da garantia;
- a **contabilidade** — é o XML autorizado que alimenta SPED, apuração e o custo de aquisição que depois define margem, crédito e tributo na revenda.

**Fato oficial:** a adesão ao RENAVE implica autorização de acesso aos dados de NF-e da loja no Sistema Público de Escrituração Digital (SPED), para fins exclusivos de operacionalização do RENAVE (art. 29 da Resolução nº 1.026/2026). Ou seja, divergência entre NF-e e registro no RENAVE não é um erro interno invisível: ela é, por desenho, detectável pelo poder público.

**Recomendação:** trate o módulo fiscal como núcleo do aplicativo, no mesmo nível do estoque e do RENAVE — e não como integração acessória contratada no fim do projeto. Toda tela de compra, venda, consignação, transferência e devolução nasce de uma operação fiscal tipificada, e é essa tipificação que decide CFOP, tributos, documentos referenciados e a sequência NF-e × RENAVE.

## Mapa de operações fiscais do aplicativo

Cada movimentação física ou jurídica do veículo corresponde a uma operação fiscal própria, com emitente, destinatário, CFOP e documentos referenciados próprios. A tabela abaixo é o mapa inicial do módulo. Os CFOPs são a **referência usual** encontrada na prática e em respostas estaduais; o primeiro dígito muda com a origem/destino (1 e 5 = interno, 2 e 6 = interestadual, 3 e 7 = exterior).

| Operação | Quem emite a NF-e | CFOP de referência | Cuidados do aplicativo |
| --- | --- | --- | --- |
| Compra de usado de pessoa física | A própria loja, como NF-e de entrada | 1.102 / 2.102 — compra para comercialização | Pessoa física não emite nota; a loja é emitente e o vendedor aparece como remetente. Valor = contrato e pagamento comprovável |
| Compra de usado de PJ/contribuinte | O vendedor PJ emite a NF-e de venda; a loja registra a entrada | Na loja, espelho da nota do vendedor; na origem, 5.102 / 6.102 | Capturar o XML da nota recebida, conferir chassi e valor, e vincular ao custo de aquisição |
| Veículo recebido em troca (parte do pagamento) | Duas operações: compra do usado que entra + venda do veículo que sai | Entrada 1.102 / 2.102; saída conforme a venda | Nunca compensar valores numa nota só. Troca é compra e venda simultâneas, cada uma com sua NF-e, seu valor e seu registro no RENAVE |
| Venda de usado do estoque próprio | A loja | 5.102 / 6.102 | Benefício de redução de base, quando houver, é estadual e precisa estar parametrizado e citado na nota |
| Consignação — entrada do veículo | A loja emite a entrada simbólica; o consignante segue a regra da UF dele | 1.917 / 2.917 — entrada de mercadoria recebida em consignação | Exige contrato eletrônico de consignação registrado no RENAVE antes de anunciar ou vender (art. 20 da Resolução nº 1.026/2026) |
| Consignação — venda ao comprador final | A loja, em nome da operação consignada | 5.115 / 6.115 — venda de mercadoria recebida em consignação | A propriedade só se transfere após a ATPV-e do consignante; comissão da loja é receita distinta da venda |
| Consignação — devolução ao consignante | A loja | 5.918 / 6.918 — devolução simbólica de mercadoria recebida em consignação | Distrato/cancelamento no RENAVE, baixa da anotação e restituição da posse caminham juntos |
| Consignação — devolução simbólica após venda | Quem a UF e o contador definirem para fechar o ciclo simbólico | 5.919 / 6.919 — devolução simbólica de mercadoria vendida em consignação | Aplicável **quando** o desenho fiscal da UF usar a remessa/devolução simbólica; não force onde não couber |
| Veículo próprio / saída do ativo imobilizado | A loja proprietária | 5.551 / 6.551 — venda do ativo imobilizado | Não é venda de estoque: sem CFOP de revenda, sem benefício de usado de estoque sem conferir a regra, e com atenção ao alerta do Convênio ICMS 64/2006 abaixo |
| Transferência entre filiais/estabelecimentos | O estabelecimento de origem | 5.151 / 6.151 (transferência para comercialização) como referência usual | No RENAVE, transferência entre estabelecimentos só se conclui com a confirmação da loja compradora; NF-e e registro precisam nascer juntos |
| Devolução ou cancelamento de venda | O comprador devolve com nota própria, ou a loja emite conforme o caso e a UF | 5.202 / 6.202 (devolução de venda) como referência, com NF-e referenciada | Cancelamento de NF-e tem prazo e condições; fora dele, o caminho é devolução documentada — nunca apagar a nota |
| Compra de 0 km da montadora/importadora | A montadora/importadora emite; a concessionária registra a entrada | Na concessionária, espelho da nota da montadora | Veículo vem com pré-cadastro no RENAVAM e grupo `veicProd` completo; conferir chassi contra a fila de pendentes da montadora |
| Venda de 0 km pela concessionária | A concessionária | 5.101 / 6.101 — venda de produção do estabelecimento / mercadoria, como referência usual de concessionárias | Grupo `veicProd` obrigatório no item; ICMS-ST já recolhido na cadeia precisa estar refletido corretamente |
| Faturamento direto montadora → consumidor | A montadora fatura ao consumidor; a concessionária entrega | Regido pelo Convênio ICMS 51/2000, não por CFOP isolado | A concessionária pode **não** ser a emitente da nota de venda: o app precisa representar operação em que ela participa sem emitir essa NF-e |
| Venda direta a frotista, governo e grandes consumidores | Montadora ou concessionária, conforme o desenho da venda | `tpOp = 3` no `veicProd` quando for venda de 0 km nesse modelo | Benefícios, isenções e regras de compra governamental são por ente e por UF; parametrizar, não presumir |
| Test-drive, demonstração e ativo da loja | Conforme a movimentação (remessa, retorno, imobilização) | Definido por UF e contador | **Alerta apenas:** veículo de test-drive/ativo vendido antes de 12 meses da aquisição direta da montadora pode cair na lógica do Convênio ICMS 64/2006 — ver seção de tributação |

> [!WARNING]
> **CFOP não é código para gravar no código-fonte.** O mesmo 5.102 pode estar certo numa UF e errado noutra para a mesma venda, se mudarem benefício, ST ou destino. **Recomendação:** o aplicativo deve ter um **motor de regras fiscais configurável** — tabela de operações tipificadas × UF de origem × UF de destino × regime × tipo de contraparte, versionada, com vigência, aprovada pelo contador da loja e com registro de quem aprovou e quando. Tela de venda escolhe a *operação*; quem traduz operação em CFOP, CST/CSOSN e tributos é o motor, nunca o vendedor digitando código.

## A NF-e modelo 55 por dentro

**Fato oficial:** a NF-e que documenta compra, venda, transferência, consignação e devolução de veículos é a **modelo 55**, leiaute 4.00, definida pelo Ajuste SINIEF 07/2005 e pelo Manual de Orientação do Contribuinte (MOC) publicado no Portal Nacional da NF-e. Ela existe apenas como arquivo XML assinado digitalmente e autorizado pela SEFAZ da UF do emitente (ou por SEFAZ Virtual autorizadora). A Nota Fiscal de Consumidor Eletrônica (NFC-e, modelo 65) não substitui a modelo 55 nessas operações de estoque e RENAVE.

### Quem emite, para quem, e com que desenho

- **Emitente:** quem promove a operação. Na venda, a loja; na compra de pessoa física, a própria loja emite a nota *de entrada*; no faturamento direto, a montadora — mesmo que quem entregue seja a concessionária.
- **Destinatário/remetente:** na saída, o comprador identificado (CPF ou CNPJ, endereço completo e, quando contribuinte, inscrição estadual — IE); na entrada de pessoa física, o vendedor como remetente, sem IE de contribuinte. O indicador de IE do destinatário (`indIEDest`) muda a validação e o tratamento de ICMS: contribuinte, isento ou não contribuinte não são intercambiáveis.
- **Natureza da operação (`natOp`):** texto que descreve a operação ("venda de veículo usado", "compra de veículo para comercialização", "devolução de venda") e precisa ser coerente com CFOP, tipo (entrada/saída) e finalidade. Natureza genérica demais é causa comum de questionamento fiscal.
- **Finalidade (`finNFe`):** normal, complementar, de ajuste ou devolução. Devolução e complementação **referenciam** a NF-e anterior pelo grupo de documentos referenciados (`NFref`/`refNFe`, com a chave de 44 dígitos) — sem referência, a devolução perde o vínculo com a operação original.
- **Presença e canal (`indPres`, `indIntermed`):** operação presencial na loja, não presencial pela internet/teleatendimento ou presencial fora do estabelecimento. Venda fechada por portal ou marketplace precisa refletir o intermediador quando houver.
- **Pagamento (grupo `pag` e, quando houver, cobrança):** forma (à vista/a prazo), meio de pagamento (Pix, cartão, boleto, transferência, financiamento), valor pago e troco quando aplicável; venda a prazo com duplicatas carrega o grupo de cobrança (`cobr`) com número, vencimento e valor de cada parcela. O total da nota, o somatório dos pagamentos e o financeiro da venda precisam fechar entre si.
- **Transporte e entrega (grupo `transp` e locais de retirada/entrega):** modalidade de frete, transportador quando houver e endereço de entrega diverso do destinatário. Veículo entregue em outra UF ou retirado na loja muda a leitura fiscal da operação.
- **Informações complementares (`infCpl`) e do Fisco (`infAdFisco`):** é onde moram, de forma estruturada no seu sistema e textual na nota, o dispositivo legal de um benefício aplicado, a identificação completa do veículo usado, dados do financiamento quando exigidos e referências a contrato, ATPV-e e registro no RENAVE.

### XML, DANFE, chave e protocolo

- O **XML autorizado** é o documento fiscal. É ele que se guarda, se envia ao contador e se apresenta ao Fisco.
- O **DANFE** (Documento Auxiliar da NF-e) é a representação gráfica do XML: acompanha o veículo, serve ao comprador e traz a chave de acesso e o protocolo — mas não substitui o XML.
- A **chave de acesso** tem 44 dígitos e embute UF, ano/mês, CNPJ do emitente, modelo 55, série, número, forma de emissão e código numérico com dígito verificador. É a chave que vai para o registro no RENAVE.
- A **autorização** é o ato da SEFAZ: retorna protocolo, data/hora e status. Antes dela, não há nota — há um XML em trânsito.

### Eventos: corrigir sem reescrever a história

Depois de autorizada, a NF-e não se edita. O que existe são **eventos** registrados na SEFAZ, cada um com alcance próprio:

| Evento ou ato | Para que serve | Limite que o app precisa respeitar |
| --- | --- | --- |
| Cancelamento | Extinguir NF-e autorizada quando a operação não se concretizou | Prazo e condições são definidos em norma nacional e pela UF, e exigem justificativa; venda já registrada no RENAVE ou veículo já entregue não se resolve com cancelamento simples |
| Carta de Correção Eletrônica (CC-e) | Corrigir erro que não altera valor, imposto, partes nem identificação essencial | Não corrige valor, base, alíquota, dados cadastrais de emitente/destinatário nem data com efeito fiscal. Erro em comprador, valor ou chassi, em regra, **não** é caso de CC-e |
| Inutilização de numeração | Invalidar número pulado ou que seria usado em nota não autorizada | Número inutilizado não volta; a sequência por série precisa de controle rígido para não gerar buraco sem inutilização |
| Manifestação do destinatário | O destinatário confirma, declara ciência, desconhece ou declara operação não realizada | Aplicável às notas em que a loja é destinatária (ex.: compra de PJ, transferência recebida); desconhecimento de nota desconhecida protege a loja e deve ser rotina, não exceção |
| Nota de devolução / complementar / de ajuste | Documentar o desfazimento ou a correção econômica da operação | Sempre com referência à NF-e original e reflexo coordenado em estoque, RENAVE e financeiro |

**Guarda:** emitente e destinatário devem conservar o XML pelo prazo decadencial/prescricional aplicável — na prática do setor, **no mínimo 5 anos**, junto dos eventos associados. **Recomendação:** guarde XML autorizado, XML dos eventos, DANFE gerado e o retorno bruto da SEFAZ, com busca por chave, chassi, placa e CPF/CNPJ da contraparte.

### Contingência não é modo offline improvisado

**Fato oficial (MOC):** a emissão prevê formas de contingência — entre elas a SEFAZ Virtual de Contingência (SVC-AN e SVC-RS), o Evento Prévio de Emissão em Contingência (EPEC) e, em hipóteses próprias, formulário de segurança (FS-DA). Cada uma tem `tpEmis` próprio, justificativa, data/hora de entrada em contingência e obrigação de transmitir/regularizar depois. **Recomendação:** o aplicativo não inventa contingência: ele segue a forma que o provedor fiscal e a SEFAZ da UF suportarem, sinaliza na tela que a loja está em contingência, e bloqueia o registro no RENAVE até a autorização definitiva daquela NF-e — porque o RENAVE pede número e chave de uma nota que precisa existir de forma estável.

## Como o veículo aparece no XML

### Veículo novo: o grupo `veicProd`, com 24 campos

**Fato oficial (MOC, grupo JA):** o leiaute da NF-e tem um grupo próprio, `veicProd` — "informar apenas quando se tratar de veículos novos". Quando o grupo é gerado, seus campos são obrigatórios. São 24:

| Campo | Conteúdo |
| --- | --- |
| `tpOp` | Tipo da operação: 1 = venda concessionária; 2 = faturamento direto para consumidor final; 3 = venda direta para grandes consumidores (frotista, governo etc.); 0 = outros |
| `chassi` | Chassi com 17 caracteres — o VIN, código de identificação do veículo |
| `cCor` | Código da cor, conforme tabela de cada montadora |
| `xCor` | Descrição da cor |
| `pot` | Potência máxima do motor, em cavalo-vapor (CV) |
| `cilin` | Cilindradas, em centímetros cúbicos |
| `pesoL` | Peso líquido, em toneladas, com 4 casas decimais |
| `pesoB` | Peso bruto total, em toneladas, com 4 casas decimais |
| `nSerie` | Serial (série) do veículo |
| `tpComb` | Tipo de combustível, pela tabela RENAVAM |
| `nMotor` | Número do motor |
| `CMT` | Capacidade máxima de tração, em toneladas, com 4 casas decimais |
| `dist` | Distância entre eixos |
| `anoMod` | Ano modelo |
| `anoFab` | Ano de fabricação |
| `tpPint` | Tipo de pintura |
| `tpVeic` | Tipo de veículo, pela tabela RENAVAM |
| `espVeic` | Espécie de veículo, pela tabela RENAVAM |
| `VIN` | Condição do VIN: `R` = remarcado, `N` = normal |
| `condVeic` | Condição do veículo: 1 = acabado, 2 = inacabado, 3 = semiacabado |
| `cMod` | Código marca/modelo, pela tabela RENAVAM |
| `cCorDENATRAN` | Código da cor segundo as regras de pré-cadastro do DENATRAN (01 = amarela, 04 = branca, 11 = preta etc.) |
| `lota` | Capacidade máxima de lotação, incluído o motorista |
| `tpRest` | Tipo de restrição: 0 = não há, 1 = alienação fiduciária, 2 = arrendamento mercantil, 3 = reserva de domínio, 4 = penhor, 9 = outras |

**Leitura de produto:** esses dados não nascem na tela de venda. Eles vêm do pré-cadastro do veículo no RENAVAM feito pela montadora/importadora e da ficha do modelo. **Recomendação:** o cadastro de modelos do aplicativo deve guardar, por versão, potência, cilindrada, pesos, CMT, distância entre eixos, lotação, `cMod`, tipo e espécie RENAVAM — e o cadastro da unidade guarda chassi, motor, série, cor (nos dois códigos: montadora e DENATRAN) e anos. Na venda do 0 km, o vendedor confere; ele não digita 24 campos.

### Veículo usado: identificação inequívoca sem `veicProd`

Não presuma que o usado usa o `veicProd`: o grupo, no leiaute, é de **veículos novos**. Para o usado, a identificação inequívoca se constrói assim:

- **No item da nota:** descrição completa e estável — marca, modelo, versão, ano de fabricação/modelo, cor e combustível — com código de produto interno vinculado ao cadastro único do veículo no estoque.
- **Nas informações complementares:** placa, chassi completo, número do RENAVAM, ano/modelo, cor e, quando útil à operação e à vistoria, a quilometragem na entrada/saída.
- **Na Reforma Tributária:** o novo grupo `identProd` do leiaute (NT 2025.002-RTC) prevê tipo de identificação `01 = RENAVAM`, com o código em `cIdentProd`, obrigatório em situações específicas — entre elas operações ligadas ao crédito presumido de bem móvel usado adquirido de pessoa física não contribuinte para revenda. Ver a seção da Reforma.

A regra de ouro é a mesma do guia do RENAVE: **uma única fonte por dado**. Chassi é a chave natural do veículo; placa e RENAVAM são identificadores validados a partir dele. Se a NF-e diz um chassi e o estoque diz outro, o erro não é "da nota" nem "do estoque" — é do cadastro, e o fluxo deve parar antes de emitir.

### O item da nota, além do veículo

- **NCM:** a classificação fiscal do veículo (capítulo 87 da NCM, na posição correspondente ao tipo — automóveis, motocicletas, caminhões etc.). NCM errado contamina ICMS-ST, IPI e os novos campos da Reforma. Guarde o NCM no cadastro do modelo, validado pelo contador.
- **CEST:** o Código Especificador da Substituição Tributária, quando a operação e o segmento o exigirem — típico na cadeia do 0 km sujeita à ST. É parâmetro da regra fiscal, não digitação livre.
- **Quantidade e unidade:** veículo é item unitário — quantidade 1, unidade comercial coerente (em regra, unidade). Dois veículos nunca são "quantidade 2" de um mesmo item: cada chassi é um item ou uma nota própria, conforme a operação.
- **Valor, desconto e composição:** valor unitário igual ao preço negociado e ao valor informado ao RENAVE; desconto incondicional no campo próprio, não embutido sem registro. **Acessórios, opcionais, peças e serviços** instalados ou prestados na venda são itens distintos quando forem mercadorias/serviços distintos — com NCM, tributação e, no caso de serviço, documento próprio (NFS-e) quando aplicável. Misturar tudo no preço do veículo sem discriminar distorce margem, garantia e tributo.

## Tributação por cenário, sem transformar o guia em consultoria

O aplicativo **calcula**; quem **define** o cálculo é a parametrização fiscal aprovada pelo contador de cada loja. Esta seção mostra o que o motor de regras precisa ser capaz de representar — não a resposta para uma loja específica.

### Veículo novo: ST na cadeia, IPI e o faturamento direto

- **ICMS-ST (fato oficial, desenho geral):** veículos novos estão, em regra, no regime de substituição tributária para frente: a montadora/importadora recolhe antecipadamente o ICMS das operações seguintes, calculado sobre base presumida (preço sugerido ao público, com margem de valor agregado — MVA — definida em convênio/protocolo e na lei estadual). Quando a concessionária revende, o ICMS próprio da cadeia já foi recolhido por ST, e a nota precisa refletir isso no CST e nos campos de ST — sem destaque duplicado e sem ignorar hipóteses de ressarcimento/complemento previstas na UF.
- **Faturamento direto (Convênio ICMS 51/2000):** quando a montadora fatura direto ao consumidor e a concessionária envolvida entrega o veículo, o convênio disciplina a partilha: a parcela do imposto relativa à operação sujeita à ST é devida à UF de localização da concessionária que entrega. O aplicativo da concessionária precisa representar essa operação mesmo sem ser ele o emissor da nota de venda — comissão, entrega e registro de estoque têm tratamento próprio.
- **IPI:** incide na saída da indústria/importação, compondo a cadeia do 0 km antes da concessionária. Para a loja, ele aparece no custo e nos documentos da montadora; o motor deve saber recebê-lo e espelhá-lo quando a regra exigir, sem tratá-lo como tributo da revenda de usados.
- **PIS/Cofins no 0 km:** seguem o regime da loja (cumulativo ou não cumulativo) sobre a receita, conforme o enquadramento dela — parâmetro do cadastro fiscal do estabelecimento, não da operação isolada.

### Veículo usado: a margem aparece em tributos diferentes, por caminhos diferentes

- **ICMS — redução de base é estadual.** O fundamento nacional é o Convênio ICM 15/81 e convênios que o seguiram, mas o percentual e as condições vivem no regulamento de cada UF. **Exemplos verificados, apenas como ilustração estadual:** em São Paulo, o art. 11 do Anexo II do RICMS/SP reduz em **90%** a base de cálculo na saída de veículos usados, condicionado a que a entrada não tenha sido onerada pelo imposto (ou tenha tido base reduzida pelo mesmo fundamento), com entrada e saída comprovadas por documento fiscal próprio e escrituração regular; em Santa Catarina, o RICMS/SC prevê redução de **95%** da base na saída de veículo automotor usado, nas condições do seu Anexo 2. Percentuais de outras UFs **não** devem ser presumidos a partir desses dois.
- **Sem crédito na compra de pessoa física:** quem compra de particular não recebe ICMS destacado para creditar. É justamente essa ausência que a redução de base compensa no ICMS — e que o crédito presumido compensa no IBS/CBS, como se vê na seção da Reforma.
- **Lei nº 9.716/1998, art. 5º — a equiparação à consignação:** pessoas jurídicas com objeto social de compra e venda de veículos automotores podem equiparar, para efeitos tributários, a venda de veículos usados — inclusive os recebidos como parte do preço de venda de novos ou usados — a operação de consignação. Na prática federal, a receita considerada passa a ser a **diferença** entre o preço de alienação e o custo de aquisição documentado. Sem NF-e de entrada com o custo, não há diferença comprovável: é mais um motivo para a nota de entrada ser inegociável no fluxo.
- **A divergência sobre o percentual de presunção (lucro presumido):** a Receita Federal historicamente sustentou que, equiparada à consignação/intermediação, a diferença seria presumida a **32%** para IRPJ e CSLL. A jurisprudência do Superior Tribunal de Justiça (STJ) é firme em sentido diverso: a equiparação não converte compra e venda em prestação de serviços, aplicando-se os coeficientes de **8% (IRPJ) e 12% (CSLL)** sobre a diferença — orientação reafirmada em julgados de 2026 da Segunda Turma. **Recomendação:** o aplicativo não escolhe lado. Ele guarda custo, preço e diferença por veículo, exporta os dois cenários para a contabilidade e registra qual critério a loja, orientada pelo contador/advogado, adotou em cada período.
- **Simples Nacional — desenho oposto:** segundo as Soluções de Consulta Cosit nº 166/2014 e nº 42/2017, a equiparação da Lei nº 9.716/1998 **não** se aplica ao Simples. Na venda por conta própria, a receita bruta é o **valor total da venda** (excluídas vendas canceladas e descontos incondicionais), tributada pelo Anexo I da LC nº 123/2006. Já a consignação muda conforme o contrato: por **comissão** (arts. 693 a 709 do Código Civil), a receita é a comissão, pelo Anexo III; por contrato **estimatório** (arts. 534 a 537), a receita é o produto da venda, pelo Anexo I. O aplicativo precisa distinguir esses três desenhos no cadastro da operação, porque eles mudam o imposto da mesma venda.
- **Lucro real:** a margem é apurada contabilmente, com créditos e custos conforme o regime — o que o app deve garantir é rastro: custo de aquisição, despesas vinculadas ao veículo quando a contabilidade as apropria, preço e tributos por unidade.

### Interestadual, ativo e alertas

- **DIFAL:** na venda interestadual a consumidor final não contribuinte, pode ser devido o diferencial entre a alíquota interna do destino e a interestadual, conforme a Emenda Constitucional nº 87/2015 e a legislação aplicável. Em veículo, essa hipótese aparece menos no balcão e mais na venda online/entrega em outra UF — o motor deve prever o cenário, com validação do contador, em vez de tratá-lo como impossível.
- **CST/CSOSN e origem:** cada item carrega CST (regime normal) ou CSOSN (Simples), código de benefício fiscal (`cBenef`) quando a UF exige, e origem da mercadoria (nacional, importada etc.). Origem errada em veículo importado usado é erro silencioso que só aparece na fiscalização.
- **Convênio ICMS 64/2006 — apenas alerta:** pessoa jurídica de locação de veículos, arrendamento mercantil ou produtor agropecuário que vende veículo adquirido direto da montadora **antes de 12 meses** da aquisição deve recolher ICMS em favor da UF do domicílio do adquirente, nas condições do convênio — tese cuja constitucionalidade o Supremo Tribunal Federal reconheceu no Tema 1012 (RE 1.025.986). Lojas que giram test-drive, frota própria ou veículos de diretoria precisam que o aplicativo **aponte** qualquer venda de ativo com menos de 12 meses da aquisição da montadora para análise do contador. O app alerta; ele não decide o enquadramento sozinho.

**Trilha de auditoria fiscal:** toda NF-e emitida deve guardar, junto do XML, a versão da regra aplicada — operação tipificada, UF, regime, CFOP, CST/CSOSN, base, alíquota, benefício e quem parametrizou/aprovou. Quando a SEFAZ ou a contabilidade perguntar "por que esta nota saiu assim?", a resposta precisa estar no sistema, não na memória de quem vendeu.

## Reforma Tributária em dezembro de 2026: IBS e CBS já estão na nota

A Reforma Tributária do Consumo (Emenda Constitucional nº 132/2023 e Lei Complementar nº 214/2025) criou o Imposto sobre Bens e Serviços (IBS) e a Contribuição sobre Bens e Serviços (CBS), além do Imposto Seletivo. Para o desenvolvedor, a reforma não é um tema de 2033: ela já mudou o leiaute, a validação e a obrigação acessória da NF-e em 2026.

### O que já é fato em dezembro de 2026

- **Grupos novos no leiaute (fato oficial):** a NT 2025.002-RTC adaptou a NF-e/NFC-e ao IBS, à CBS e ao Imposto Seletivo, com grupo `IBSCBS` por item (situação tributária `CST-IBS/CBS`, classificação `cClassTrib`, base, alíquotas de IBS estadual e municipal e de CBS, e valores), grupos de totais correspondentes e campos como `indBemMovelUsado`, grupo de redução de base (`gRedBC`) e grupo de identificação do produto (`identProd`).
- **Versão vigente verificada:** a **versão 1.60 da NT 2025.002-RTC, publicada em 4 de dezembro de 2026** e aprovada pelo Ato Técnico Conjunto RFB/SUFIS/CGIBS nº 14, de 3 de dezembro de 2026, com implantação em produção em três etapas: **14/12/2026, 22/03/2027 e 26/04/2027**. Entre as novidades estão identificação adicional de emitente/destinatário, contranota de produtor rural, o `identProd` (com `tpIdentProd = 01` para RENAVAM) e redução de base para bens de capital usados (arts. 406 e 407 da LC nº 214/2025). Quem emite precisa tratar versão de NT como dependência viva do sistema, não como evento único.
- **Obrigatoriedade no regime regular (fato oficial):** pelo Ato Conjunto RFB/CGIBS nº 4, de 30 de julho de 2026, a emissão dos documentos fiscais eletrônicos do IBS/CBS tornou-se obrigatória, para a NF-e modelo 55, em relação a fatos geradores ocorridos a partir de **3 de agosto de 2026**. Em 2026, ano de teste, as alíquotas são de 0,9% de CBS e 0,1% de IBS (arts. 343 e 346 da LC nº 214/2025), com dispensa de recolhimento para quem cumpre as obrigações acessórias (art. 348, § 1º).
- **A rejeição 1115 não elimina a obrigação:** a regra que rejeitaria a NF-e sem o grupo IBSCBS (rejeição 1115, "Grupo IBSCBS não informado") foi mantida como **implementação futura**, sem data de produção definida nas versões recentes da NT — flexibilização formalizada pelo Ato Técnico Conjunto CGIBS/RFB nº 1, de 31 de julho de 2026. Na prática: a nota sem os campos pode ser **autorizada**, mas a loja continua **obrigada** a informá-los, e a dispensa de recolhimento de 2026 está condicionada ao cumprimento das obrigações acessórias. Autorização da SEFAZ não é atestado de conformidade com a Reforma.
- **Simples Nacional — data exata confirmada em fonte oficial:** o Ato Conjunto nº 4/2026 fixou 1º de janeiro de 2027 para os optantes, mas o **Ato Conjunto RFB/CGIBS nº 7, de 11 de novembro de 2026**, alterou o § 1º do art. 1º: para o Simples, a obrigatoriedade começa em **1º de janeiro de 2027** apenas nas hipóteses de NFS-e das alíneas "d" a "h" do inciso III (serviços em geral, locações, condomínios e residuais) e em **1º de março de 2027 nas demais hipóteses — o que inclui a NF-e modelo 55 de venda de mercadorias**. Para o seu aplicativo: loja do Simples que vende veículo passa a dever IBS/CBS na NF-e por fatos geradores a partir de 1º de março de 2027, sem prejuízo de confirmar a redação consolidada vigente na data da implantação.

### Usados na Reforma: crédito presumido e tributação econômica da margem

- **Crédito presumido (LC nº 214/2025, art. 171):** o contribuinte do **regime regular** pode apropriar créditos presumidos de IBS e de CBS na aquisição, **para revenda**, de bem móvel usado de pessoa física não contribuinte ou inscrita como MEI. O crédito é calculado aplicando as alíquotas do bem sobre o valor de aquisição registrado em documento admitido pela administração tributária, e é **vinculado**: só deduz o IBS/CBS devidos na revenda **daquele mesmo bem**. É esse mecanismo que faz o efeito econômico se aproximar da tributação da margem: débito sobre o preço de revenda, crédito presumido sobre o custo de aquisição.
- **A data da aquisição muda a alíquota do crédito:** para a CBS, aquisições até 31/12/2026 usam a alíquota vigente na revenda; a partir de 1º/1/2027, a da aquisição. Para o IBS, a alíquota da revenda vale para aquisições até 31/12/2032 e a da aquisição a partir de 1º/1/2033 (art. 171, § 1º). **Recomendação:** guarde, por veículo, data e valor de aquisição, documento que os comprova e o RENAVAM — sem isso, o crédito presumido de 2027 em diante não se sustenta.
- **Bens adquiridos até 31/12/2026 sem crédito de PIS/Cofins:** os arts. 406 e 407 da LC nº 214/2025 tratam de redução da base/alíquota zero sobre a parcela até o valor líquido de aquisição em hipóteses específicas de revenda, detalhadas nos regulamentos (Decreto nº 12.955/2026, da CBS, e Resolução CGIBS nº 6/2026, do IBS) e refletidas no grupo `gRedBC` da NT 1.60. **Não** transforme esses artigos em regra automática do app sem validação do contador sobre o estoque de transição da loja: a hipótese não se confunde com a compra de pessoa física do art. 171.
- **O que não afirmar:** alíquota cheia futura de IBS/CBS, percentual definitivo de crédito ou tratamento de cada UF/município. Alíquotas de referência serão fixadas por lei específica de cada ente e a transição vai até 2033. O aplicativo deve parametrizar alíquota por ente, bem e período — nunca embutir um percentual "da Reforma" no código.

**Recomendação de arquitetura:** trate IBS/CBS como uma **segunda camada tributária por item**, ao lado do ICMS: mesma base de fatos (operação, bem, contraparte, valores), motores e trilhas separados, e totais reconciliados. Durante a transição, a mesma venda vai carregar os dois mundos — e a conciliação precisa provar os dois.

## Integração técnica da emissão

### Pré-requisitos por estabelecimento

- **Credenciamento como emissor de NF-e** na SEFAZ da UF de cada estabelecimento, com inscrição estadual ativa. Cada filial/CNPJ emite com o seu credenciamento, a sua série e a sua numeração.
- **Certificado digital e-CNPJ ICP-Brasil** do estabelecimento. **Prática de mercado:** o modelo **A1** (arquivo, validade de 1 ano) é o que provedores e servidores usam para emissão automatizada; o **A3** (cartão/token, validade maior) exige dispositivo presente e costuma inviabilizar emissão em nuvem sem componente local. Certificado em nuvem de prestador credenciado é uma terceira via que precisa ser validada com o provedor fiscal. O mesmo e-CNPJ serve ao RENAVE (art. 30 da Resolução nº 1.026/2026 veda acesso com certificado expirado, suspenso ou revogado), então a validade dele é um monitoramento só.
- **Ambientes separados:** homologação para testar leiaute, regra e rejeição sem valor fiscal, e produção para emitir de verdade. Nenhuma regra fiscal nova sobe direto para produção.

### Fluxo de emissão que o sistema deve implementar

1. Montar o XML a partir da operação tipificada e da regra fiscal versionada.
2. Validar localmente contra o schema (XSD) vigente e contra regras de negócio (totais, chassi, contraparte, documentos referenciados).
3. Assinar o XML com o certificado do estabelecimento.
4. Transmitir ao web service da SEFAZ autorizadora (ou via provedor fiscal) e tratar o retorno de forma **assíncrona e idempotente**: cada tentativa referencia a mesma chave de acesso; timeout não é autorização nem rejeição — é estado "em processamento", a ser resolvido por **consulta de status pela chave**, nunca por reenvio com número novo.
5. Persistir retorno bruto, protocolo, XML autorizado e eventos, e só então liberar os efeitos: baixa de estoque, registro no RENAVE, financeiro e entrega.

**Rejeições e denegações não são a mesma coisa.** Rejeição é erro de dado ou de regra: corrige-se e retransmite-se **com o mesmo número**, porque a nota nunca existiu. Denegação é irregularidade fiscal do emitente ou do destinatário perante a SEFAZ: não se corrige com dado novo, não se reutiliza o número da mesma forma e a operação para até a regularização cadastral. A tela do usuário precisa dizer, em linguagem de loja, qual dos dois aconteceu, qual campo causou e o que fazer — código de rejeição sozinho não atende ninguém.

### Segurança, multiempresa e observabilidade

- **Senha do certificado nunca em texto claro** no banco do aplicativo, em log ou em tela. Cofre de segredos, acesso por serviço, rotação e trilha de quem acessou. Vazamento de `.pfx` + senha é vazamento da identidade fiscal da loja.
- **Segregação multiempresa real:** certificado, série, numeração, regras fiscais, fila e XML de uma loja inacessíveis a outra, inclusive para a sua equipe de suporte sem autorização registrada.
- **Fila com idempotência e trava de numeração:** dois usuários (ou um retry automático) nunca geram duas notas para a mesma venda, e dois processos nunca consomem o mesmo número da mesma série.
- **Logs e métricas operacionais:** tempo de autorização por UF, taxa de rejeição por código, contingências, certificados a vencer em 30/15/7 dias e notas presas em "em processamento". Problema fiscal que aparece primeiro no painel não vira multa no cliente.

## Sincronização NF-e × RENAVE × estoque

### Sequência recomendada

**Entrada de usado (compra de pessoa física):**

1. Consulta de aptidão do veículo e identificação prévia/vistoria, conforme o guia do RENAVE.
2. Contrato/compra fechada com valor e contraparte congelados no cadastro único.
3. Emissão da NF-e de entrada → aguardar **autorização**.
4. Com número e chave da NF-e autorizada, registrar a **entrada no RENAVE**.
5. Só então o veículo fica "em estoque, disponível" para anúncio e venda.

**Saída (venda de usado ou de 0 km):**

1. Proposta aprovada com preço, comprador e condições congelados.
2. Emissão da NF-e de venda → aguardar **autorização**.
3. Com número e chave, registrar a **saída no RENAVE**, com a ATPV-e no fluxo dos usados.
4. Liberar entrega, financeiro/financiamento e baixa definitiva do estoque.

**Recomendação:** NF-e primeiro, RENAVE em seguida, na mesma transação lógica do sistema — com fila e compensação, não com o usuário clicando em dois sistemas. A ordem inversa (RENAVE pedindo uma chave que ainda não existe) ou a emissão paralela sem trava é a origem da maioria das divergências.

### Quando um lado aceita e o outro rejeita

| Situação | O que fazer | O que nunca fazer |
| --- | --- | --- |
| NF-e autorizada, RENAVE rejeita | Manter o veículo em estado "vendido/entrada pendente de RENAVE", diagnosticar a crítica, corrigir o dado na origem (cadastro, ATPV-e, aptidão) e reprocessar o registro com a mesma NF-e | Cancelar a NF-e boa para "começar do zero" sem analisar o efeito fiscal e o prazo de cancelamento |
| RENAVE registrado, NF-e rejeitada | Tratar como divergência crítica: a NF-e rejeitada não existiu; emitir a correta e avaliar, com a integradora, como regularizar o vínculo número/chave no registro | Deixar o registro apontando para uma chave inexistente e seguir vendendo |
| Erro de comprador, valor ou chassi após autorização | Fora do alcance da CC-e, em regra: avaliar cancelamento dentro do prazo/condições ou devolução + nova nota, sempre com reflexo coordenado no RENAVE | "Corrigir" editando o XML ou o cadastro sem documento fiscal que sustente a correção |
| Cancelamento de NF-e já registrada no RENAVE | Primeiro mapear o efeito no RENAVE com a integradora (estorno/cancelamento do registro), depois executar o ato fiscal, registrando motivo, autor e ordem dos eventos | Cancelar a nota e descobrir depois que o estoque do RENAVAM continua baixado |
| Devolução após entrega e transferência iniciada | Nota de devolução referenciada, reentrada em estoque e no RENAVE, e tratamento do CRV/transferência com o DETRAN | Reutilizar a mesma ficha de estoque como se a venda nunca tivesse existido |
| Troca (outro veículo entra na negociação) | Fechar a operação original e abrir a nova como compra + venda novas, cada uma com NF-e e RENAVE próprios | Alterar valor da nota original para "absorver" a troca |

### Máquina de estados fiscal do veículo e da operação

Modele dois estados acoplados: o do **veículo** e o da **operação fiscal**. Nenhum salto pode pular a autorização da NF-e nem o retorno do RENAVE.

```text
VEÍCULO
em negociação de entrada
  -> entrada fiscal pendente      (NF-e de entrada em emissão)
  -> em estoque                   (NF-e autorizada + entrada RENAVE confirmada)
  -> reservado                    (proposta aprovada, sem efeito fiscal)
  -> saída fiscal pendente        (NF-e de venda em emissão)
  -> vendido                      (NF-e autorizada + saída RENAVE confirmada)
  -> devolvido / em regularização (devolução, cancelamento ou divergência aberta)
  -> transferido / consignado devolvido / baixado (com documento próprio)

OPERAÇÃO FISCAL (cada NF-e)
rascunho -> validada -> transmitida -> em processamento
  -> autorizada -> (eventos: cancelada | corrigida por CC-e | devolvida)
  -> rejeitada  (corrige e retransmite com o mesmo número)
  -> denegada   (para tudo; regularização cadastral na SEFAZ)
```

### Conciliação diária

**Recomendação:** rode, todo dia, uma conciliação de quatro vias — **estoque físico × estoque do sistema × XML autorizados × registros no RENAVE** — e gere relatório de divergências com dono e prazo:

- veículo fisicamente na loja sem NF-e de entrada ou sem entrada no RENAVE;
- NF-e autorizada sem registro correspondente no RENAVE (e vice-versa);
- valor, comprador ou chassi diferentes entre proposta, NF-e e RENAVE;
- veículo vendido com transferência de propriedade ainda não informada pelo RENAVE após o prazo esperado;
- numeração com buracos sem inutilização e notas presas em processamento.

Divergência fiscal não envelhece bem: a que hoje é um relatório vira, na fiscalização, a diferença entre o SPED que o RENAVE pode consultar (art. 29) e o livro que a loja declarou.

## Experiência do usuário e telas do módulo fiscal

- **Pré-visualização antes de emitir:** uma tela que mostra a nota como ela vai sair — operação tipificada, contraparte, veículo, valores, CFOP/CST calculados, tributos, benefício aplicado e informações complementares — com o DANFE em rascunho. Emitir é confirmar algo conferido, não descobrir o resultado.
- **Checklist de dados faltantes:** antes da transmissão, listar o que bloqueia (certificado vencido, IE do destinatário, chassi divergente, custo de aquisição ausente, regra fiscal não aprovada para aquela UF/regime) e o que apenas alerta (quilometragem não informada, e-mail do comprador ausente).
- **Alertas de divergência em dinheiro:** preço negociado na proposta × valor da NF-e × valor informado ao RENAVE precisam ser iguais ou ter diferença explicada e registrada (desconto, acessório, serviço). Diferença sem explicação bloqueia a emissão.
- **Emissão em lote só onde faz sentido:** transferências programadas entre filiais ou regularizações assistidas podem ser agrupadas para conferência; venda ao consumidor é unitária por natureza — um veículo, um comprador, uma nota. Lote nunca pode esconder rejeição individual: cada item retorna sucesso ou erro próprio.
- **Pós-autorização em um clique:** reimprimir DANFE, baixar o XML, enviar XML + DANFE ao comprador e ao contador, e consultar a nota pela chave — tudo a partir da ficha do veículo.
- **Exportação contábil:** pacote por período com XML autorizados e de eventos, relação nota × chassi × operação e arquivo no formato que a contabilidade/SPED da loja consome. Se o contador precisa pedir XML por e-mail, o módulo falhou.
- **Permissões por papel:** quem vende não altera regra fiscal; quem parametriza regra não emite sem aprovação; cancelar nota, inutilizar número e forçar regularização são atos com permissão própria, justificativa obrigatória e trilha. Regra fiscal vale com vigência e aprovação — nunca como edição silenciosa retroativa.

## Construir o emissor ou contratar um provedor fiscal

| Critério | Construir emissão própria | Contratar provedor fiscal (API) |
| --- | --- | --- |
| Escopo técnico | Schema, assinatura, web services de cada autorizadora, contingência, eventos, DANFE e atualizações de NT | O seu app consome uma API e trata estados, webhooks e erros traduzidos |
| Atualização de leiaute | Sua equipe lê e implementa cada NT — como a 2025.002-RTC, que saiu em versões sucessivas até a 1.60 em dez/2026 | É obrigação contratual do provedor, com prazo de homologação a cobrar em contrato |
| Rejeições e suporte | Você vira a mesa de ajuda fiscal de cada UF | Provedor costuma ter base de rejeições e suporte especializado; o seu suporte cuida da loja |
| Custo | Sem mensalidade por nota, mas com custo permanente de equipe fiscal-técnica e homologações | Custo por nota/mensalidade previsível, diluído entre clientes |
| Risco | Atraso numa NT para a emissão de todas as lojas ao mesmo tempo; contingência mal implementada é seu incidente | Dependência de fornecedor: exige contrato com SLA, exportação integral dos XML e plano de troca |
| Diferenciação | Nenhuma para o lojista: nota autorizada é commodity regulada | O seu diferencial fica onde importa: estoque, RENAVE, venda e conciliação |

**Recomendação para o MVP:** contrate um provedor fiscal com API madura de NF-e modelo 55, suporte a eventos, contingência SVC, multiempresa e cobertura das UFs do piloto — e construa, dentro de casa, o que é seu de verdade: operação tipificada, motor de regras parametrizado pelo contador, máquina de estados, sincronização com a integradora RENAVE e conciliação. Reavalie construir emissão própria só se o volume de notas e a equipe dedicada tornarem o custo do provedor maior que o custo **permanente** de acompanhar MOC, NTs e 27 legislações — e mesmo assim, trate a decisão como criar uma segunda empresa regulada dentro da primeira.

## Roadmap do módulo fiscal

| Fase | Entrega | Critério de saída |
| --- | --- | --- |
| 0 — Fundação fiscal | Cadastro de estabelecimentos com certificado, credenciamento, série e regime; operação tipificada; motor de regras versionado | Contador da loja piloto aprova, por escrito, a matriz de operações × UF × regime |
| 1 — MVP de usados | Entrada de pessoa física, venda de usado próprio e devolução simples, via provedor fiscal, sincronizados com estoque e RENAVE | Ciclo completo compra → estoque → venda executado em homologação e depois em produção com a loja piloto, sem divergência na conciliação por 30 dias |
| 2 — Consignação e troca | Entrada/venda/devolução de consignado, veículo em troca, transferência entre estabelecimentos | Contrato eletrônico RENAVE, desenho comissão × estimatório no Simples e devoluções simbólicas validados por UF |
| 3 — Zero-quilômetro | Compra da montadora, `veicProd` a partir do cadastro de modelos, venda de concessionária e faturamento direto | Conferência automática chassi × pré-cadastro RENAVAM e operação Convênio ICMS 51/2000 representada sem emissão indevida pela concessionária |
| 4 — Reforma em produção | Grupos IBS/CBS por item, `identProd`/RENAVAM, crédito presumido por veículo e relatórios de transição | Notas do regime regular com IBS/CBS corretos, estoque de transição (adquiridos até 31/12/2026) inventariado e Simples parametrizado para 1º/3/2027 |
| 5 — Escala | Novas UFs e regimes como configuração, conciliação automatizada e alertas preditivos de rejeição | Entrada de uma nova UF sem alteração de código, só de parametrização aprovada |

## Checklist de validação antes de codificar para valer

**Com o contador da loja piloto:**

- Matriz de operações × CFOP × CST/CSOSN × benefício, por UF e por regime (Simples, presumido, real).
- Tratamento do custo de aquisição e da diferença da Lei nº 9.716/1998, com o critério de presunção adotado (8%/12% × 32%) registrado.
- Desenho da consignação (comissão × estimatório) e das devoluções simbólicas na UF do piloto.
- Inventário do estoque de transição da Reforma e critério de crédito presumido por veículo.

**Com a integradora RENAVE:**

- Sequência oficial NF-e → registro, críticas possíveis e como regularizar vínculo número/chave divergente.
- Operações de estorno/cancelamento do registro e seus efeitos sobre uma NF-e já autorizada.
- Retorno da expedição do novo CRV e eventos que fecham o ciclo da venda.

**Com a loja piloto e o provedor fiscal:**

- Certificado A1 válido, credenciamento ativo e emissão em homologação de todos os cenários da fase.
- Plano de contingência testado e fluxo de cancelamento/devolução executado ao menos uma vez em homologação.
- Exportação de XML aceita pela contabilidade da loja sem retrabalho.

## Perguntas para responder antes de codificar

1. **Quais UFs** as primeiras lojas atendem — e quem valida a regra fiscal de cada nova UF?
2. **Quais regimes tributários** os clientes usam (Simples, lucro presumido, lucro real) e em que proporção? Isso decide a ordem das parametrizações.
3. **Qual é a mistura de operações** no lançamento: só usados próprios, ou também consignados, troca, transferência entre lojas e 0 km?
4. **Provedor fiscal ou emissão própria** no MVP — e, se provedor, qual, com que SLA de atualização de NT e de suporte a rejeições?
5. **Quem parametriza e aprova** cada regra fiscal dentro da loja do cliente, e como uma aprovação fica registrada e versionada?
6. **Como as exceções serão tratadas**: quem pode destravar uma divergência NF-e × RENAVE, com que justificativa, e quem responde pela loja enquanto ela está aberta?

## Fontes oficiais

- Portal Nacional da NF-e — MOC, leiautes, notas técnicas e serviços: https://www.nfe.fazenda.gov.br/portal
- MOC online da NF-e/NFC-e — leiaute, incluindo o grupo JA (`veicProd`) e o grupo `identProd`: https://moc.sped.fazenda.pr.gov.br/NFe_NFCe/Leiaute.html
- Resolução CONTRAN nº 1.026, de 26 de junho de 2026 (RENAVE) — texto no Diário Oficial da União: https://www.gov.br/transportes/pt-br/assuntos/transito/conteudo-contran/resolucoes/resolucao10262026c.pdf/@@display-file/file
- Lei nº 9.716, de 26 de novembro de 1998 — art. 5º, equiparação à consignação: http://www2.camara.gov.br/legin/fed/lei/1998/lei-9716-26-novembro-1998-372325-publicacaooriginal-1-pl.html
- Lei Complementar nº 214, de 16 de janeiro de 2025 — IBS, CBS, Imposto Seletivo, arts. 171 e 406/407: https://www.planalto.gov.br/ccivil_03/leis/lcp/lcp214compilado.htm
- Ato Conjunto RFB/CGIBS nº 4, de 30 de julho de 2026 — datas de obrigatoriedade dos documentos fiscais do IBS/CBS (NF-e desde fatos geradores de 3/8/2026; Simples, na redação original, em 1º/1/2027): https://www.cte.fazenda.gov.br/PORTAL/informe.aspx?informe=176
- Ato Conjunto RFB/CGIBS nº 7, de 11 de novembro de 2026 — altera o Ato nº 4/2026 e fixa, para o Simples Nacional, 1º/3/2027 nas demais hipóteses, incluída a NF-e: https://cgibs.gov.br/upload/arquivos/202611/13061456-ato-conjunto-7-rfb-cgibs-alteracao-ato-4.pdf
- Comunicado do CGNFS-e sobre o Ato Conjunto RFB/CGIBS nº 7/2026: https://www.gov.br/nfse/pt-br/noticias/cgnfs-e-informa-ato-conjunto-rfb-cgibs-no-7-2026-atualiza-o-cronograma-de-obrigatoriedade-de-emissao-da-nfs-e-para-ibs-e-cbs
- CONFAZ — legislação de convênios ICMS (índice oficial, para localizar os Convênios ICMS 51/2000 e 64/2006 e suas alterações): https://www.confaz.fazenda.gov.br/legislacao/convenios/2022/2022

Exemplos estaduais citados no texto, identificados como tal e sem efeito nacional:

- RICMS/SP, Anexo II, art. 11 — redução de 90% da base na saída de veículos usados em São Paulo: https://legislacao.fazenda.sp.gov.br/Paginas/an2art011.aspx
- Resposta à Consulta Tributária SEFAZ-SP nº 5601/2015 — Convênio ICMS 51/2000 e faturamento direto: https://legislacao.fazenda.sp.gov.br/Paginas/RC5601_2015.aspx
- Resposta à Consulta Tributária SEFAZ-SP nº 32770/2025 — revenda de usado com base reduzida e crédito: https://legislacao.fazenda.sp.gov.br/Paginas/RC32770_2025.aspx

Fontes técnicas e jurisprudenciais de apoio, citadas no corpo do texto:

- NT 2025.002-RTC, versão 1.60 (4/12/2026) — síntese da divulgação RFB/CGIBS: https://www.totvs.com/blog/fiscal-clientes/reforma-tributaria-nf-e-e-nfc-e-nt-1-60/
- STJ, AREsp nº 3.169.515/RS (2026) — coeficientes de 8% e 12% na compra e venda de veículos usados equiparada à consignação: https://scon.stj.jus.br/SCON/GetInteiroTeorDoAcordao?num_registro=202600374366&dt_publicacao=02/07/2026
- STF, Tema 1012 (RE 1.025.986) — ICMS na venda por locadora antes de 12 meses, em comunicado do TJSP: https://www.tjsp.jus.br/NugepNac/Destaques/Comunicado?codigoComunicado=19179&pagina=98

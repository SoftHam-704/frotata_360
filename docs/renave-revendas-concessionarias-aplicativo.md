# RENAVE — Revendas e Concessionárias

Guia prático e técnico sobre o Registro Nacional de Veículos em Estoque (RENAVE) para quem vai desenvolver um aplicativo para revendas de carros, lojas multimarcas e concessionárias: a regra vigente em 2026, os fluxos de entrada e saída de estoque, as integrações necessárias e a decisão de produto mais importante — conectar o aplicativo a uma integradora autorizada ou tentar ser a integradora.

> [!WARNING]
> Este guia organiza a legislação e a documentação oficial da Secretaria Nacional de Trânsito (SENATRAN), do Serviço Federal de Processamento de Dados (SERPRO) e de DETRANs para apoiar decisão de produto e desenvolvimento. Ele não substitui validação jurídica, fiscal ou contábil, nem confirmação junto à SENATRAN e ao DETRAN da unidade da federação (UF) de cada loja. Os manuais técnicos vigentes da solução e da integradora escolhida devem ser conferidos antes de codificar qualquer integração, porque operações, campos e críticas mudam por ato da SENATRAN e por procedimento estadual.

Ao longo do texto, três rótulos ajudam a não misturar as coisas:

- **Fato oficial:** o que está na Resolução CONTRAN nº 1.026/2026, na Circular SENATRAN nº 2/2026, na Resolução CONTRAN nº 1.027/2026 ou em página oficial do SERPRO, da SENATRAN ou de um DETRAN.
- **Prática de mercado:** o que integradoras e sistemas de gestão já fazem hoje e que aparece em manuais e materiais públicos deles. Serve como referência de produto, não como norma.
- **Recomendação:** sugestão de arquitetura, de escopo ou de processo para o seu aplicativo. É decisão sua, não exigência legal.

## Resumo executivo

- **Fato oficial:** desde a Resolução CONTRAN nº 1.026, de 26 de junho de 2026, o RENAVE é o único meio eletrônico admitido para escriturar a entrada e a saída de veículos novos e usados dos estabelecimentos do art. 330 do Código de Trânsito Brasileiro (CTB), substituindo os livros físicos. O prazo geral de adequação foi de 90 dias da publicação.

- **Fato oficial:** a loja não registra sozinha no vazio. O estabelecimento deve registrar entrada, saída, transferência entre estabelecimentos e consignação **por meio de integradora autorizada** pela SENATRAN (art. 5º, inciso III, e art. 7º, § 1º, da Resolução nº 1.026/2026), depois de aderir pelo sistema Credencia, com certificado digital e-CNPJ válido, padrão ICP-Brasil.

- **Decisão crítica de produto:** existem dois caminhos, e eles não são equivalentes. O caminho **(A)** é construir um sistema de gestão para revendas e concessionárias (um DMS, na sigla em inglês usada pelo mercado) conectado a uma integradora RENAVE autorizada. O caminho **(B)** é a sua empresa virar ela mesma uma integradora autorizada. O Anexo da resolução **veda** que empresas provedoras de sistemas de gestão de concessionárias, lojas, montadoras e importadoras atuem como integradoras (item 1.3.2.4), além de exigir capital ou patrimônio mínimo de R$ 1.000.000,00, certificação ISO/IEC 27001 e uma operação auditável pesada. Se o seu aplicativo é um sistema de gestão para lojas, a leitura segura é: **em regra, opere pelo caminho (A)**. Qualquer estrutura diferente exige validação jurídica e confirmação formal da SENATRAN antes de ser prometida a clientes.

- **Fato oficial:** RENAVE não é transferência de propriedade. A própria resolução diz que não é escopo do RENAVE efetivar a transferência, formalizar o contrato de compra e venda, colher assinaturas ou constituir gravame (art. 1º, § 2º). Ele também não substitui a Nota Fiscal Eletrônica (NF-e) — pelo contrário, exige NF-e emitida de forma integrada e sincronizada com cada registro —, nem a Autorização para Transferência de Propriedade do Veículo em meio digital (ATPV-e), nem a vistoria, nem o registro, o licenciamento e o emplacamento no DETRAN.

- **Recomendação:** comece por um piloto de veículos usados em uma única UF, com uma integradora parceira já autorizada, cobrindo adesão assistida, consulta de aptidão, entrada, venda/saída e conciliação de estoque. Consignado, veículo zero-quilômetro, transferência entre lojas e financeiro/gravame entram nas fases seguintes, nessa ordem.

## O que é o RENAVE e o que ele não é

O RENAVE é o sistema eletrônico que registra as movimentações de entrada e saída de veículos, novos ou usados, e o uso de placas de experiência, pelos estabelecimentos de que trata o art. 330 do CTB. Ele é organizado e mantido pelo órgão máximo executivo de trânsito da União — hoje, a SENATRAN — e constitui um **subsistema informatizado do Registro Nacional de Veículos Automotores (RENAVAM)** (art. 1º, § 3º, da Resolução nº 1.026/2026).

O art. 330 do CTB é a obrigação de origem: os estabelecimentos que executam reformas ou recuperação de veículos, ou que compram, vendem ou desmontam veículos novos ou usados, devem manter livros de registro do movimento de entrada e saída e do uso de placas de experiência, com lançamentos no mesmo dia da operação. O § 6º do mesmo artigo permite substituir o livro físico por sistema eletrônico regulamentado pelo Conselho Nacional de Trânsito (CONTRAN). O RENAVE é esse sistema: o art. 1º, § 1º, da Resolução nº 1.026/2026 afirma que ele é o **único meio eletrônico admitido** para essa escrituração.

Na prática, quando um veículo entra no estoque pelo RENAVE, o cadastro dele no RENAVAM recebe a anotação informativa **"veículo em estoque"** ou, se surgirem pendências, restrições ou débitos posteriores à entrada, ou se o veículo tiver sido retomado, a restrição **"veículo em estoque vinculado"** (arts. 2º, incisos VII e IX, e 11 da resolução). Essa anotação só sai com o registro de saída ou com a regularização das pendências e a liquidação dos débitos.

### O que o RENAVE não faz

Essa fronteira precisa estar explícita no aplicativo, nas telas e no discurso comercial, porque é onde o lojista mais se confunde:

| Documento ou ato | Quem resolve | Relação com o RENAVE |
| --- | --- | --- |
| Transferência de propriedade | Comprador, no DETRAN competente | Fora do escopo do RENAVE (art. 1º, § 2º); a saída de estoque não conclui a transferência |
| NF-e de entrada, saída, transferência e devolução | Estabelecimento, via SEFAZ | Obrigatória e sincronizada com o registro no RENAVE (art. 5º, inciso VI) |
| ATPV-e e assinatura eletrônica | Proprietário e estabelecimento, em plataforma aplicável | Exigida nas compras e vendas de usados, por regulamentação específica (arts. 14, 15 e 18) |
| Certificado de Registro de Veículo (CRV) e CRLV-e | DETRAN, no registro/licenciamento | O RENAVE informa a expedição de novo CRV ao vendedor (art. 18, § 4º), mas não o emite |
| Vistoria e identificação prévia de entrada | Estabelecimento e rede de vistoria aplicável | A identificação prévia antecede a entrada e pode ser substituída por vistoria, nos termos da norma (arts. 12, 15, 16 e 19) |
| Financiamento, apontamento e gravame | Instituição credora e entidades registradoras | Ecossistema financeiro interoperável, fora do RENAVE; ver arts. 23 e 24 e a alteração da Resolução nº 807/2020 |
| Registro, licenciamento e emplacamento do 0 km | Proprietário, no DETRAN | Sem entrada prévia no RENAVE, o veículo novo não pode ser registrado, licenciado nem emplacado (art. 7º, § 2º) |

Em resumo: o RENAVE escritura **a posse para comercialização** — o veículo está no estoque daquela loja, por aquele título, desde aquela data, por aquele valor, com aquela NF-e. A propriedade, o documento do veículo e o dinheiro do financiamento continuam vivendo em outros sistemas, com os quais o seu aplicativo vai precisar conversar ou, no mínimo, conviver sem prometer o que não entrega.

## Base legal e o que mudou em 2026

O RENAVE não nasceu em 2026. Ele foi instituído originalmente pela Resolução CONTRAN nº 797/2020, alterada pela Resolução nº 818/2021, e conviveu com implantações estaduais graduais — primeiro para veículos zero-quilômetro, em âmbito nacional a partir de janeiro de 2022, e depois para usados nos estados que aderiram, com São Paulo tornando o uso obrigatório para lojistas de usados em 2024. A Resolução nº 1.026/2026 **revogou as Resoluções nº 797/2020 e nº 818/2021** (art. 35) e recolocou o sistema em base nacional única.

| Marco | O que estabelece |
| --- | --- |
| Lei nº 9.503/1997 (CTB), art. 330 | Obriga os estabelecimentos a escriturar entrada, saída e uso de placas de experiência; § 5º pune falta, atraso, fraude e recusa de exibição; § 6º admite o meio eletrônico |
| Lei nº 14.063/2020 | Regula assinaturas eletrônicas avançada e qualificada, usadas na ATPV-e e na consignação |
| Resolução CONTRAN nº 797/2020 e nº 818/2021 | Modelo anterior do RENAVE, **revogadas** pela Resolução nº 1.026/2026 |
| Resolução CONTRAN nº 807/2020 | Regras de apontamento e gravame; foi **alterada** pela Resolução nº 1.026/2026 para vedar apontamento quando o veículo financiado não estiver no estoque RENAVE do estabelecimento |
| Resolução CONTRAN nº 1.026, de 26/06/2026 | Institui o RENAVE nacional atual, define papéis, fluxos, sanções e, no Anexo, os requisitos das integradoras |
| Circular SENATRAN nº 2, de 30/09/2026 | Cronograma de implementação das novas etapas entre outubro e novembro de 2026 |
| Resolução CONTRAN nº 1.027, de 17/08/2026 | Normatiza registro, licenciamento e transferência de propriedade, com as modalidades convencional, eletrônica e eletrônica custodiada |

### Datas que precisam ser lidas com cuidado

- A Resolução nº 1.026/2026 é de **26 de junho de 2026** e entrou em vigor na data da publicação (art. 36). A relação oficial de resoluções do CONTRAN no portal do Ministério dos Transportes registra publicação em **30 de junho de 2026**. O PDF da resolução disponibilizado nesse mesmo portal, na versão consultada para este guia, traz cabeçalho do Diário Oficial da União de **1º de julho de 2026, Edição 121-B, Seção 1 — Extra B**, o que indica republicação ou retificação posterior. **Recomendação:** para qualquer peça jurídica, contrato ou contagem de prazo, confirme no Diário Oficial qual versão e qual data valem para o ato específico. Não construa contagem regressiva de cliente sobre uma única data sem essa conferência.

- O prazo de adequação do art. 33 é de **90 dias contados da publicação**. Tomando a publicação de 30 de junho de 2026, o mercado e os materiais de implantação trabalharam com o encerramento em **28 de setembro de 2026**. O § 4º do art. 33 permite à SENATRAN prorrogar prazos, total ou parcialmente, por decisão fundamentada, quando houver risco de descontinuidade operacional, restrição ao crédito veicular ou impacto sistêmico — e a Circular nº 2/2026 declara expressamente produzir os efeitos desse dispositivo.

- Durante os 90 dias, permaneceram válidos os credenciamentos, as autorizações e as integrações da regulamentação anterior, inclusive os estaduais. As integradoras já autorizadas por DETRANs tiveram de se regularizar perante a SENATRAN no mesmo prazo; sem regularização, os efeitos das autorizações anteriores cessam automaticamente (art. 33, §§ 1º a 3º).

### O cronograma da Circular SENATRAN nº 2/2026

A Circular nº 2, de 30 de setembro de 2026, organizou a entrada das novas funcionalidades em fases, entre outubro e novembro de 2026:

| Fase ou etapa | Período previsto | O que entra |
| --- | --- | --- |
| Fase 1, Etapa A | 1º a 15/10/2026 | Novo módulo do Credencia para integradoras do RENAVE |
| Fase 1, Etapa B | 9 a 20/10/2026 | Funcionalidade para concessionárias e lojistas indicarem, no Credencia, a integradora escolhida |
| Transversal, Etapa A | 5 a 9/10/2026 | Integração SENATRAN com sistemas de registro de ativos financeiros (garantias) |
| Transversal, Etapa B | 12 a 23/10/2026 | Operação assistida: comercialização de veículos de propriedade de concessionárias e lojistas |
| Transversal, Etapa C | 15 a 30/10/2026 | Operação assistida: comercialização de veículos consignados |
| Fase 2, Etapa A | 15 a 30/10/2026 | Novo módulo de veículos consignados |
| Transversal, Etapa D / Fase 2, Etapa B | 30/10 a 10/11/2026 | Intermediação financeira por concessionárias e lojistas, em operação assistida |
| Fase 3, Etapas A e B | 9 a 13/11/2026 | Integração ao RENAVE do registro de intenção e da comunicação de venda, e das assinaturas eletrônicas, conforme a Resolução nº 1.027/2026 |
| Fase 3, Etapa C | 16 a 20/11/2026 | Integração da etapa de transferência de propriedade ao RENAVE |
| Transversal, Etapa E | A partir de 20/11/2026 | Controle de conformidade dos apontamentos de garantias de veículos comercializados em desconformidade com a Resolução nº 1.026/2026 |

**Estado em dezembro de 2026, conforme as fontes verificáveis:** todas as janelas do cronograma já transcorreram e o controle de conformidade das garantias já tem data de início no passado (20 de novembro de 2026). Isso significa que o desenho do seu aplicativo deve tratar consignado, intermediação financeira, assinatura eletrônica e transferência integrada como parte do sistema atual, e não como "fase futura". Ao mesmo tempo, cronograma cumprido no papel não prova, por si só, que cada funcionalidade esteja operando da mesma forma em todas as UFs e em todas as integradoras. **Recomendação:** valide, com a integradora parceira e com o DETRAN da UF do piloto, o que está efetivamente disponível em produção antes de vender cada módulo.

## Quem é obrigado e quem faz o quê

### Quem precisa aderir

Pela Resolução nº 1.026/2026, **estabelecimento** é a pessoa jurídica regularmente constituída que execute reformas ou recuperação de veículos, ou que exerça atividade de compra e venda ou desmonte de veículos automotores, novos ou usados (art. 2º, inciso I). A adesão exige que o estabelecimento apresente, no objeto social e na Classificação Nacional de Atividades Econômicas (CNAE), **atividade econômica principal compatível** com compra e venda de veículos automotores novos ou usados, ou com outra atividade definida pela SENATRAN e diretamente associada ao art. 330 do CTB (art. 7º). Instituições credoras podem aderir de forma **facultativa**, quando relacionadas a operações com veículos — é essa adesão que habilita o fluxo de veículo retomado do art. 17.

Na prática, o público do seu aplicativo é:

- revendas de usados e seminovos, incluindo lojas multimarcas;
- concessionárias de veículos novos, que também costumam operar usados e seminovos;
- lojas especializadas, como as de motocicletas e de caminhões, quando enquadradas nas atividades acima;
- estabelecimentos que recebem veículos em **consignação** para venda, porque a consignação integra a escrituração obrigatória (art. 20, § 1º);
- estabelecimentos que reformam, recuperam ou desmontam veículos, para os quais a SENATRAN ainda estabelecerá procedimentos específicos de registro (art. 1º, § 4º) — trate esse público como fase posterior, não como promessa de lançamento.

Pessoa física não adere ao RENAVE como estabelecimento. Ela aparece no sistema como vendedora, compradora ou consignante das operações da loja.

Para veículos novos, a adesão é obrigatória em todo o território nacional, e é vedado registrar, licenciar ou emplacar veículo novo sem o prévio registro eletrônico de entrada em estoque no RENAVE (art. 7º, § 2º). Para usados, a obrigatoriedade decorre da escrituração do art. 330 do CTB na forma da resolução: quem compra, vende, transfere entre estabelecimentos ou recebe em consignação precisa registrar cada operação, no mesmo dia, sob pena da multa do art. 330, § 5º.

### Diferenças por UF continuam existindo

A resolução nacionaliza a regra, mas não apaga os DETRANs. Os órgãos estaduais desenvolvem e supervisionam os procedimentos operacionais na sua circunscrição, fiscalizam os estabelecimentos e aplicam a multa do art. 330, § 5º (art. 4º). O art. 7º, § 1º, permite que eles estabeleçam procedimentos complementares de operação local, desde que não imponham restrições incompatíveis com os padrões nacionais.

**Prática de mercado, como exemplo e não como regra nacional:** o DETRAN-SP trata o RENAVE como de uso obrigatório para lojistas de usados no estado, exige loja com status "autorizada e habilitada" no Credencia e vinculada a integradora, e realiza fiscalizações presenciais em lojas. O DETRAN-RS, por sua vez, publicou manual operacional próprio (Portaria DETRAN/RS nº 401/2025) com exigências locais como cadastro de administrador e operadores RENAVE, inscrição como emissor de NF-e na SEFAZ/RS e uma etapa estadual de validação nas saídas e transferências. A lição de produto é direta: **o núcleo RENAVE é nacional, mas cada UF pode ter uma camada operacional própria** — taxas, vistorias, prazos e cadastros locais precisam ser configuração por UF no aplicativo, e não código fixo.

### Os papéis no ecossistema

| Ator | Papel no RENAVE |
| --- | --- |
| SENATRAN | Organiza, coordena e mantém o RENAVE; autoriza adesão de estabelecimentos e integradoras; homologa sistemas de integração; mantém o Credencia; define requisitos técnicos, procedimentos e os valores de preço público das integradoras; supervisiona e sanciona (art. 3º) |
| SERPRO | Opera a tecnologia: o sistema Credencia, a Loja SERPRO onde o serviço RENAVE é contratado e o RENAVE-WS, o conjunto de web services que registra as operações na base oficial do RENAVAM |
| DETRANs | Procedimentos complementares locais, interoperabilidade estadual, fiscalização dos estabelecimentos e aplicação da multa do art. 330, § 5º (art. 4º) |
| Estabelecimento (loja) | Aderir pelo Credencia, informar a integradora escolhida, registrar todas as operações por meio dela, emitir a NF-e correspondente e garantir a veracidade das informações (art. 5º) |
| Integradora autorizada | Desenvolve, mantém e opera o **sistema de integração** — o sistema privado, plenamente interoperável com o RENAVE, contratado pela loja para viabilizar a comunicação e o registro (art. 2º, incisos III e IV; art. 6º) |
| Entidades registradoras e instituições credoras | Operam os sistemas de registro de ativos financeiros: apontamentos, gravames e restrições de garantias sobre veículos, em interoperabilidade com o ecossistema de trânsito (arts. 23 e 24) |
| SEFAZ e SPED | Fonte da NF-e que deve corresponder ao registro no RENAVE; a adesão ao RENAVE implica autorização de acesso aos dados de NF-e no Sistema Público de Escrituração Digital (SPED), para fins exclusivos de operacionalização do RENAVE (art. 29) |

Repare na consequência do art. 29 para o seu aplicativo: se a NF-e da loja divergir do registro no RENAVE — valor, partes, data, chave —, essa divergência é, por desenho, detectável pelo poder público. Conciliação não é um relatório bonito; é o mecanismo que impede o seu cliente de ser autuado por uma divergência que o próprio sistema dele criou.

## A decisão crítica: DMS via integradora ou ser a integradora

Esta é a decisão que define o tamanho, o custo e o risco do seu projeto. Ela precisa ser tomada antes de qualquer linha de código de integração.

### Caminho A — sistema de gestão conectado a uma integradora autorizada

O seu aplicativo é o sistema de gestão da loja: estoque, compras, vendas, NF-e, documentos, financeiro e a operação RENAVE como um módulo. Quem fala com o RENAVE-WS do SERPRO, com certificado e homologação próprios, é a **integradora parceira**. A loja indica essa integradora no Credencia, e o seu aplicativo consome a API, os eventos e as telas que a integradora disponibilizar para parceiros.

O que esse caminho exige de você:

- contrato de parceria e acesso técnico com pelo menos uma integradora autorizada, idealmente duas, para não deixar o cliente sem saída em caso de migração;
- integração com a API da integradora — e não uma suposição de acesso direto ao SERPRO;
- desenho de produto que absorva diferenças entre integradoras: campos, críticas, tempos de retorno e fluxos de assinatura podem variar dentro do padrão nacional;
- suporte de primeiro nível ao lojista, com escalonamento para a integradora quando a falha for dela — lembrando que, se a infração do lojista decorrer de ação ou omissão da integradora, ela responde solidariamente (art. 25, § 2º), o que torna a escolha do parceiro uma decisão de risco, e não só de preço.

### Caminho B — tornar-se integradora RENAVE autorizada

Aqui, a sua empresa pede autorização à SENATRAN pelo Credencia (art. 9º), submete o sistema de integração à homologação e passa a responder, ela mesma, pela comunicação com o RENAVE de todas as lojas clientes, com os requisitos do Anexo descritos na próxima seção.

O obstáculo que pode inviabilizar esse caminho para você está no item 1.3.2.4 do Anexo: **não podem atuar como integradoras as empresas provedoras de sistemas de gestão de concessionárias, de lojas de veículos, de montadoras e de importadoras de veículos.** A vedação não é só direta. O item 2.1.4 do Anexo também impede que a integradora tenha, no seu capital ou estatuto, participação de pessoas físicas ou jurídicas que tenham qualquer controle ou participação societária nas pessoas jurídicas listadas no item 1.3.2 — e a recíproca de segregação deve ser lida com o mesmo cuidado. Em linguagem de produto: se a sua empresa vende sistema de gestão para lojas, ela está, pela letra do Anexo, no grupo que a norma quis manter **fora** da função de integradora, justamente para separar quem opera a loja de quem escritura o estoque perante o governo.

Isso não significa que não exista nenhuma estrutura possível — significa que ela não pode ser presumida. Qualquer desenho alternativo, como uma empresa separada, com sócios e objeto social distintos, esbarra no item 2.1.4 e na finalidade declarada da vedação, que é prevenir conflito de interesses e assegurar segregação de funções. **Recomendação:** trate o caminho B como hipótese a ser validada, por escrito, com assessoria jurídica especializada e, se possível, em consulta formal à SENATRAN, antes de qualquer investimento em homologação. Não venda a clientes a promessa de "integradora própria" enquanto essa validação não existir.

### A tensão textual sobre autorização estadual da integradora

Há um segundo ponto que exige confirmação antes de prometer cobertura nacional, e ele está dentro da própria resolução:

- O **art. 9º, § 1º**, diz que, após a autorização da SENATRAN, a integradora poderá iniciar suas operações mediante obtenção de **autorização complementar** do DETRAN de cada estado ou do Distrito Federal onde pretenda atuar. Os §§ 2º e 3º limitam essa autorização: o DETRAN não pode exigir requisitos distintos ou adicionais aos da resolução, e a SENATRAN pode dispensar a exigência quando o estado impuser restrições indevidas, não observar os padrões nacionais ou optar por não ter procedimento próprio.

- O **item 1.2.2 do Anexo**, por outro lado, diz que as integradoras autorizadas pela SENATRAN poderão atuar em **todas as UFs**, sendo vedado aos DETRANs exigir autorização, credenciamento ou qualquer outra forma de habilitação adicional.

Os dois textos convivem na mesma resolução e apontam em direções diferentes. **Recomendação:** na escolha da integradora parceira, pergunte, UF por UF, em quais estados ela está efetivamente operando e se houve exigência de autorização complementar; e registre a interpretação vigente à época da contratação. Para o seu roadmap, "cobertura nacional" só deve virar promessa comercial depois dessa verificação estado a estado.

## Requisitos para ser integradora, segundo o Anexo da Resolução nº 1.026/2026

Mesmo que o seu caminho seja o (A), conhecer o Anexo é útil por dois motivos: ele explica por que o serviço da integradora tem o preço e a burocracia que tem, e ele é a régua para avaliar se a parceira que você está contratando está em dia — porque a desautorização dela vira problema do seu cliente e, por tabela, seu.

### Quem está impedido de ser integradora (Anexo, item 1.3.2)

Além das provedoras de sistemas de gestão, já tratadas acima, não podem ser integradoras:

- instituições financeiras, instituições de pagamento, sociedades de crédito direto, sociedades de empréstimo entre pessoas e administradoras de consórcio autorizadas pelo Banco Central;
- sociedades seguradoras supervisionadas pela Superintendência de Seguros Privados (Susep);
- leiloeiros públicos oficiais e empresas organizadoras de leilões de veículos;
- operadoras de plataforma de transferência eletrônica homologadas pela SENATRAN;
- operadoras de plataforma de assinatura eletrônica homologadas pela SENATRAN.

A autorização só é concedida a pessoa jurídica constituída e estabelecida no Brasil, mediante requerimento pelo Credencia com comprovação dos requisitos do Anexo (item 1.3.1).

### Habilitação jurídica, fiscal e trabalhista (Anexo, item 2)

- Ato constitutivo, estatuto ou contrato social em vigor e registrado, com **objeto social compatível** com desenvolvimento, operação ou gestão de soluções tecnológicas de integração de sistemas, e licença ou alvará de funcionamento, quando exigido.
- CNPJ ativo e regularidade comprovada por: certidão conjunta da Receita Federal e da Procuradoria-Geral da Fazenda Nacional, regularidade perante o Fundo de Garantia do Tempo de Serviço (FGTS), certidão negativa ou positiva com efeito de negativa de débitos trabalhistas, inscrição e regularidade no cadastro de contribuintes municipal ou distrital do domicílio.

### Capacidade econômico-financeira (Anexo, item 3)

- **Capital social integralizado ou patrimônio líquido mínimo de R$ 1.000.000,00**, mantido durante todo o período de autorização.
- Balanço patrimonial e demonstrações contábeis do último exercício, e depois **anualmente**, elaborados por contador registrado no Conselho Regional de Contabilidade, enviados em até 150 dias após o encerramento do exercício.
- Certidão negativa de falência, recuperação judicial ou execução patrimonial.
- Integradoras que superarem volume anual de transações ou parâmetros definidos pela SENATRAN devem apresentar, adicionalmente, demonstrações **auditadas por auditoria independente** registrada na Comissão de Valores Mobiliários (CVM).

### Qualificação técnica e segurança (Anexo, item 4)

- **Certificação ISO/IEC 27001 vigente**, emitida por organismo acreditado, como comprovação do sistema de gestão de segurança da informação. O prazo para obtenção e comprovação é de **270 dias contados da publicação da resolução** — contados de 30 de junho de 2026, esse marco cai no fim de março de 2027 —, com dilação apenas excepcional, motivada e sem caráter de direito subjetivo.
- Certificado digital e-CNPJ válido e tecnologia ICP-Brasil para identificação e transações.
- **Infraestrutura tecnológica redundante**, compatível com os padrões de interoperabilidade da SENATRAN.
- **Recovery Time Objective (RTO) não superior a 4 horas.**
- **Rastreabilidade integral e imutável** de cada transação, com no mínimo: identificação do usuário, IP de origem, horário sincronizado com a Hora Legal Brasileira, operação executada, dados de entrada e de saída e **hash de integridade**. Os dados devem ficar disponíveis para auditoria pelos órgãos de trânsito por **no mínimo 5 anos**.
- Controles de **prevenção a fraudes e monitoramento operacional contínuo**.
- **Processamento primário em datacenters localizados no Brasil.** Redundância ou backup internacional é admitido apenas observadas a Lei Geral de Proteção de Dados (LGPD), os regulamentos da Autoridade Nacional de Proteção de Dados (ANPD) e as diretrizes da SENATRAN, na qualidade de controladora dos dados.
- Interoperabilidade plena e contínua com o RENAVE; o mesmo sistema de integração deve ser usado durante todo o ciclo de registro de um mesmo veículo, enquanto não houver troca de integradora pelo estabelecimento.
- **Responsável técnico** formalmente indicado, pela segurança da informação e pela continuidade operacional.
- **Suporte aos estabelecimentos em horário comercial ampliado**, com canais de atendimento técnico.

### Governança, compliance e saída (Anexo, itens 5 e 6)

- Programa de integridade compatível com o porte e o risco operacional, política formal de privacidade e proteção de dados e termo de compromisso de manutenção de sigilo, no modelo da SENATRAN.
- Em caso de desautorização, falência ou liquidação da integradora, o estabelecimento pode migrar para outra integradora autorizada, e a **migração deve ser concluída em até 60 dias**. A integradora encerrada deve assegurar a **exportação íntegra, autenticada, rastreável e auditável** dos dados e, concluída a migração, promover a **eliminação segura** dos dados remanescentes, ressalvada a guarda obrigatória por lei.

**Leitura de produto:** somados, esses requisitos descrevem uma empresa de infraestrutura regulada, e não um recurso a mais num sistema de gestão. Só o binômio capital mínimo de R$ 1 milhão mais ISO/IEC 27001 mais operação auditável por 5 anos já coloca o caminho B em outra ordem de grandeza de investimento e de prazo do que o caminho A.

## Fluxos operacionais que o aplicativo precisa cobrir

Os fluxos abaixo seguem os arts. 11 a 22 da Resolução nº 1.026/2026. Onde o detalhamento vem de manual do SERPRO ou de DETRAN, isso está indicado, porque manual operacional muda com mais frequência do que a resolução.

### Adesão da loja e escolha da integradora

1. **Conferir o enquadramento:** CNPJ ativo, objeto social e CNAE principal compatíveis com compra e venda de veículos. Se não estiverem, a correção é contábil e societária, e vem antes de qualquer cadastro.
2. **Obter o e-CNPJ ICP-Brasil válido** do estabelecimento. Estabelecimentos e integradoras devem possuí-lo (art. 10), e o acesso ao RENAVE com certificado expirado, suspenso ou revogado é vedado, com bloqueio automático até a regularização (art. 30).
3. **Solicitar a adesão no Credencia**, diretamente ou por intermédio da integradora autorizada (art. 8º). A solicitação só produz efeitos com o e-CNPJ válido do estabelecimento, e a escolha da integradora é prerrogativa da loja, que responde pela contratação. Se o cadastro for feito por intermédio de integradora, o sistema de integração do estabelecimento deve ser o homologado para aquela integradora (art. 8º, § 3º).
4. **Acompanhar a análise:** a SENATRAN analisa os requerimentos em até 30 dias, prorrogáveis uma vez por igual período, com justificativa. Pendências comunicadas eletronicamente sobrestam o processo; se não forem sanadas em 30 dias, o pedido é indeferido e precisa ser reapresentado (art. 10, §§ 1º a 3º). O andamento se acompanha pelo Credencia e pelo Sistema Eletrônico de Informações (SEI) do Ministério dos Transportes.
5. **Contratar o serviço e habilitar o certificado.** Na prática operacional descrita pelo SERPRO, após a adesão a loja contrata o RENAVE na Loja SERPRO e habilita o certificado digital no Credencia. **Prática de mercado:** cada filial é cadastrada separadamente, com seu próprio CNPJ e certificado.
6. **Informar e, quando necessário, trocar a integradora:** a loja informa à SENATRAN o sistema de integração escolhido (art. 5º, inciso II). Na janela de 9 a 20 de outubro de 2026, a Circular nº 2/2026 previu a funcionalidade específica para as lojas indicarem a integradora no novo módulo do Credencia. Troca de integradora no meio do caminho exige encerrar o vínculo anterior e preservar o histórico: o aplicativo deve tratar a troca como migração assistida, com exportação e conferência do estoque, e não como simples troca de uma chave de API.

**Recomendação de produto:** transforme a adesão em um assistente dentro do aplicativo — checklist de documentos, leitura do certificado e da sua validade, status da solicitação no Credencia, integradora indicada e pendências — porque é nessa etapa, e não na tela de venda, que a maioria das lojas trava.

### Veículo zero-quilômetro: da montadora ao primeiro dono

1. **Pré-cadastro no RENAVAM** pelo fabricante, pela montadora ou pela importadora — ou, na importação por pessoa física, pela Receita Federal. Sem pré-cadastro, não há entrada (art. 12).
2. **Atribuição ao estabelecimento:** o registro de estoque da compra do veículo novo é atribuído à loja identificada como "faturado" no pré-cadastro (art. 12, § 1º). **Prática de mercado, em sistemas de gestão de concessionárias:** essa etapa aparece como uma fila de "veículos pendentes liberados pela montadora", que a concessionária consulta antes de dar entrada.
3. **Entrada em estoque**, acompanhada da **identificação prévia de entrada**, na forma definida pela SENATRAN, que pode ser substituída por vistoria veicular, a critério do estabelecimento (art. 12, §§ 2º e 3º). Com a entrada, o veículo recebe a anotação "veículo em estoque".
4. **Venda ao consumidor:** o registro de venda de veículo novo segue os dados mínimos do art. 13, com NF-e de venda integrada e sincronizada. Sem a entrada prévia, o veículo novo não pode ser registrado, licenciado nem emplacado (art. 7º, § 2º).
5. **Depois da saída:** o comprador providencia registro, licenciamento e emplacamento no DETRAN (art. 13, parágrafo único). O aplicativo da concessionária acompanha e orienta, mas não executa essa etapa pelo cliente.

**Prática de mercado no fluxo 0 km:** os sistemas de concessionária também tratam rejeição do veículo pendente, devolução à montadora e cancelamento de entrada e de rejeição, sempre como operações próprias do RENAVE-WS. Confirme no manual vigente da integradora quais dessas operações estão disponíveis e com que nomes, antes de desenhá-las como telas.

### Usado comprado de terceiro: a entrada mais comum da revenda

1. **Consulta de aptidão e identificação prévia:** antes da entrada, o aplicativo deve verificar se o veículo pode entrar. Os registros de estoque **só podem ser feitos para veículos sem restrições impeditivas e sem débitos não liquidados** (art. 11, § 2º). **Prática de mercado:** essa verificação aparece nos sistemas como "consulta de aptidão", a partir de placa, RENAVAM, número e código de segurança do CRV, retornando débitos, restrições e o código de estoque do veículo. A identificação prévia de entrada pode ser substituída por vistoria veicular, a critério do estabelecimento (art. 15, parágrafo único).
2. **NF-e de compra e ATPV-e:** na compra de usado, o estabelecimento deve emitir a NF-e de compra e assinar a ATPV-e, conforme regulamentação específica (art. 14). O registro guarda a data do reconhecimento de firma do vendedor ou a data e hora da assinatura eletrônica avançada ou qualificada dele (art. 15, inciso VIII).
3. **Registro de entrada** com os dados mínimos do art. 15. Com ele, o RENAVAM recebe a anotação "veículo em estoque" — ou "veículo em estoque vinculado", se houver pendências posteriores, restrições ou retomada.
4. **Divergência é bloqueio, não detalhe:** se a aptidão apontar débito ou restrição impeditiva, o fluxo correto é parar, orientar a regularização e registrar a tentativa. Um aplicativo que "força" a entrada empurra a loja para a autuação e para o estoque vinculado.

### Veículo próprio da loja e veículo retomado

- **Veículo próprio (art. 16):** quando o usado já é de propriedade do estabelecimento — por exemplo, um carro da frota da loja ou já transferido para o CNPJ dela —, a entrada é registrada com a identificação do estabelecimento proprietário, a identificação prévia, a data, o valor do veículo e o título "entrada em estoque de veículo próprio". Não há vendedor terceiro nem NF-e de compra nesse fluxo, e o aplicativo não deve exigir um.

- **Veículo retomado ou de execução de garantia (art. 17):** quando a propriedade foi consolidada em nome de instituição credora que aderiu facultativamente ao RENAVE, a entrada registra a instituição credora, a identificação prévia, o Número Sequencial Único (NSU) do procedimento de execução extrajudicial gerado pela SENATRAN — ou, na retomada judicial ou extrajudicial por cartório, o número do processo ou do registro —, a data, o valor e o título "entrada em estoque de veículo retomado". Nesse caso, a identificação prévia pode ser substituída pelo Auto de Apreensão Extrajudicial ou pelo Termo de Entrega ou de Disponibilização Voluntária, quando a execução estiver integrada ao subsistema específico da SENATRAN.

### Consignado: contrato eletrônico antes de anunciar

A consignação foi uma das maiores mudanças de 2026, e o art. 20 é taxativo: a consignação para comercialização integra a escrituração obrigatória e deve ser formalizada por **contrato eletrônico registrado no RENAVE**, sendo **vedada a venda ou a intermediação comercial sem o registro eletrônico prévio** (§ 1º).

1. **Contrato eletrônico de consignação**, em modelo padrão definido pela SENATRAN no manual da solução, com cláusulas fixas e campos parametrizáveis (§ 3º), firmado digitalmente pelo estabelecimento e pelo consignante proprietário, por meio do sistema de integração (§ 2º).
2. **Assinaturas:** o estabelecimento usa e-CNPJ válido; o consignante pessoa jurídica usa e-CNPJ válido; o consignante pessoa física pode usar assinatura eletrônica qualificada ou avançada, nos termos do art. 123, § 4º, do CTB e da Lei nº 14.063/2020 (§ 2º, incisos I a III).
3. **Efeito do contrato validado:** inicia-se a operação de venda e o RENAVE inclui a anotação informativa **"veículo consignado em processo de transferência"** (§ 4º). A loja é consignatária até a saída por venda ou por distrato, e **responde pelas infrações de trânsito cometidas nesse período** (caput do art. 20) — um risco que o lojista precisa enxergar na tela do veículo consignado.
4. **Venda do consignado:** a transferência de propriedade só ocorre após a assinatura da ATPV-e pelo proprietário consignante (§ 6º). Se ele não assinar em **30 dias**, ou se cancelar o contrato, a venda é cancelada, com baixa da anotação — mas as restrições de um financiamento já vinculado permanecem até a restituição integral dos valores à instituição credora (§ 7º).
5. **Cancelamento e distrato:** o contrato pode ser cancelado a qualquer momento por ambas as partes, desde que antes da assinatura da ATPV-e e, havendo financiamento com alienação fiduciária, antes da formalização do contrato de financiamento (§ 8º). O cancelamento é disponibilizado de forma instantânea e simultânea à loja, ao consignante e, se houver financiamento em curso, à instituição credora (§ 9º). Nesse caso, a loja emite a **NF-e de devolução de mercadoria em consignação**, registra a saída no RENAVE e restitui a posse ao proprietário (§ 10).
6. **Falência da loja não engole o consignado:** em falência ou liquidação judicial do estabelecimento, os veículos consignados não integram a massa falida; os contratos são cancelados no RENAVE, com baixa da entrada e restituição da posse aos proprietários (art. 21, § 1º).

**Prática estadual, como exemplo:** em São Paulo, o DETRAN-SP exige, para o consignado, NF-e de entrada em consignação mercantil (CFOP 1917, na grafia fiscal usual 1.917) e contrato de consignação formalizado, conferidos em fiscalização. Não generalize o CFOP nem o procedimento paulista para todas as UFs sem confirmar a regra fiscal estadual com a contabilidade da loja.

### Venda de usado e saída de estoque

1. **Registro de saída** com os dados mínimos do art. 18, incluindo número do CRV e código de segurança do veículo. Para esse registro, comprador é a pessoa identificada como destinatária do veículo na venda, **independentemente da conclusão da transferência de propriedade** (§ 1º).
2. **Formalização:** NF-e de saída acompanhada da ATPV-e assinada eletronicamente (§ 2º), emitida de forma integrada e sincronizada com o registro.
3. **Depois da saída:** o comprador providencia a transferência de propriedade — registro, licenciamento e emplacamento, quando for o caso — no DETRAN (§ 3º). A expedição do novo CRV em nome do comprador é **informada ao estabelecimento vendedor por meio do RENAVE** (§ 4º): o seu aplicativo deve consumir esse retorno e fechar o ciclo da venda na tela, em vez de deixar o veículo "vendido, aguardando transferência" para sempre.
4. **Financiamento na venda:** com a alteração que a Resolução nº 1.026/2026 fez na Resolução nº 807/2020, o apontamento da garantia **não pode ser realizado** quando o veículo financiado não estiver registrado no estoque do estabelecimento no RENAVE, nem quando o beneficiário do financiamento for o próprio estabelecimento do art. 330. Na prática: **sem estoque RENAVE regular, a venda financiada trava na registradora.** A ordem segura no aplicativo é saída de estoque confirmada antes, ou sincronizada com, o apontamento do gravame — nunca o contrário.

### Transferência entre estabelecimentos

A transferência de veículo novo ou usado entre lojas segue o art. 19:

- só ocorre **entre estabelecimentos aderidos** ao RENAVE (§ 1º);
- é solicitada pelo estabelecimento vendedor, com os dados mínimos do art. 19, incluindo identificação prévia de entrada e NF-e sincronizada;
- só é **concluída após a confirmação do estabelecimento comprador** no RENAVE (§ 2º) — desenhe isso como um fluxo de duas pontas, com estado "aguardando confirmação da outra loja", prazo e lembrete, e não como uma saída comum;
- concluída a transferência, o registro de entrada em estoque do comprador é feito exclusivamente em meio digital, e a transferência de propriedade correspondente deve ser providenciada no DETRAN (§ 3º). A identificação prévia pode ser substituída por vistoria, a critério do comprador (§ 4º).

### Cancelamentos, estornos e devoluções

A resolução trata expressamente do cancelamento da venda de consignado e da NF-e de devolução em consignação (art. 20, §§ 7º a 10). Para os demais casos — cancelar uma entrada lançada errada, estornar uma saída, devolver um 0 km à montadora —, o detalhamento é de manual operacional: **prática de mercado** nos sistemas atuais inclui operações de cancelar entrada, cancelar saída e devolver ou rejeitar veículo 0 km pendente, cada uma com motivo e com reflexo na NF-e correspondente. **Recomendação:** não invente a regra na interface. Levante, com a integradora parceira, a lista oficial de operações de cancelamento e estorno, os prazos de cada uma, o que acontece com a NF-e já autorizada e o que exige nova nota de devolução, e modele o aplicativo sobre essa lista. Registre sempre, na trilha do veículo, quem cancelou, quando e por quê.

### Placas de experiência: só o que a norma atual define

O art. 330 do CTB inclui o uso de placas de experiência na escrituração, e o art. 1º da Resolução nº 1.026/2026 inclui esse uso na finalidade do RENAVE. Mas o § 4º do mesmo artigo reserva à SENATRAN estabelecer, em ato próprio, os procedimentos, requisitos e especificações técnicas para o controle do uso de placas de experiência — assim como para veículos objeto de reforma ou recuperação. **Recomendação:** não coloque placa de experiência no escopo do MVP nem prometa esse módulo até que o ato e o manual vigentes sejam localizados e confirmados. Deixe o modelo de dados preparado para recebê-lo, sem tela e sem compromisso comercial.

## Dados mínimos por operação, conforme os arts. 13 a 20

A resolução define, operação a operação, o conteúdo mínimo do registro eletrônico. É esse conjunto que o seu cadastro de veículo, de cliente e de venda precisa ser capaz de produzir sem digitação de última hora. Em todos os casos, a NF-e deve ser emitida de forma integrada e sincronizada com o registro no RENAVE.

| Operação | Artigo | Dados mínimos exigidos |
| --- | --- | --- |
| Venda de veículo novo | Art. 13 | Estabelecimento vendedor; veículo; comprador; data de saída; valor da venda; título do negócio jurídico; número e chave da NF-e de venda |
| Compra de veículo usado | Art. 15 | Estabelecimento comprador; identificação prévia de entrada; vendedor; data de entrada; valor da compra; título do negócio jurídico; número e chave da NF-e; data do reconhecimento de firma ou data e hora da assinatura eletrônica do vendedor |
| Entrada de veículo próprio | Art. 16 | Estabelecimento proprietário; identificação prévia de entrada; data de entrada; valor do veículo; título "entrada em estoque de veículo próprio" |
| Entrada de veículo retomado | Art. 17 | Instituição credora com propriedade consolidada; identificação prévia de entrada; NSU da execução extrajudicial ou número do processo/registro da retomada; data de entrada; valor do veículo; título "entrada em estoque de veículo retomado" |
| Venda de veículo usado | Art. 18 | Estabelecimento vendedor; veículo, com número do CRV e código de segurança; comprador; data de saída; valor da venda; título do negócio jurídico; número e chave da NF-e de venda |
| Transferência entre estabelecimentos | Art. 19 | Estabelecimento vendedor; identificação prévia de entrada; estabelecimento comprador; data de saída do vendedor; valor da venda; título do negócio jurídico; número e chave da NF-e de venda |
| Consignação | Art. 20 | Contrato eletrônico em modelo padrão SENATRAN, com cláusulas fixas e campos parametrizáveis, assinado digitalmente pela loja (e-CNPJ) e pelo consignante (e-CNPJ, se pessoa jurídica; assinatura qualificada ou avançada, se pessoa física) |

Os **títulos do negócio jurídico** previstos na resolução são: compra, venda, transferência entre estabelecimentos, consignação e execução de garantia real sobre veículo automotor (art. 2º, inciso VI), além dos títulos específicos de entrada de veículo próprio e de veículo retomado. Modele o título como campo controlado, com lista fechada, e não como texto livre.

Duas observações de implementação:

- **A identificação do veículo não é um campo só.** Na prática dos sistemas atuais, ela combina chassi, placa, número do RENAVAM, marca, modelo e versão, ano, cor e, nas operações de usado, número do CRV, tipo de CRV e código de segurança. Sem esse conjunto, a consulta de aptidão e a entrada falham. Trate chassi como chave natural do veículo no seu banco, com placa e RENAVAM como identificadores secundários validados.

- **Valor, data e partes precisam ser os mesmos em todo lugar.** Valor da operação, data de entrada ou saída e identificação de comprador e vendedor são, ao mesmo tempo, dados do RENAVE, da NF-e, da ATPV-e e do seu estoque. O aplicativo deve ter **uma única fonte** para cada um deles, que alimenta todos os documentos — nunca quatro digitações independentes.

## Integrações do aplicativo

### A integração central: RENAVE via integradora

**Fato oficial da norma atual:** o estabelecimento registra as operações **por meio de integradora autorizada** (art. 5º, inciso III; art. 7º, § 1º). Portanto, o desenho padrão do seu aplicativo é:

```text
Seu aplicativo (DMS da loja)
        |
        |  API / eventos da integradora parceira
        v
Integradora autorizada SENATRAN  ----  Credencia (vínculo loja x integradora)
        |
        |  RENAVE-WS, com certificado da integradora
        v
SERPRO / SENATRAN  ----  RENAVAM, DETRANs, ecossistema financeiro
```

**Um alerta técnico importante:** o manual público do RENAVE-WS do SERPRO, escrito ainda sob o modelo anterior, descreve dois tipos de acesso — (i) acesso direto, em que o estabelecimento usa o próprio certificado digital, e (ii) acesso via integradora, em que a integradora usa o certificado dela e envia o cabeçalho `CNPJ-Estabelecimento` com o CNPJ da loja representada. Esse manual também é a fonte dos requisitos de transporte que continuam úteis para entender a conversa com o SERPRO: autenticação SSL mútua (two-way) com certificado de máquina previamente cadastrado no Credencia, cadeias da autoridade certificadora do SERPRO no truststore do cliente e **TLS 1.2 ou superior**.

Não presuma, a partir desse manual antigo, que o acesso direto loja–SERPRO continua válido e suficiente depois da Resolução nº 1.026/2026. A norma vigente manda registrar por meio de integradora. **Antes de codificar, confirme com a integradora parceira e no manual vigente da solução:** quais operações existem, quais são os endpoints e o Swagger atual, quais campos cada operação aceita, quais críticas retornam e como o status de cada registro é consultado. Este guia, de propósito, não lista endpoints do RENAVE-WS: eles devem sair do manual e do Swagger oficiais vigentes, obtidos no credenciamento, e não de material de terceiros ou de versões antigas.

### As demais integrações, uma a uma

| Integração | Para que serve no aplicativo | Observações |
| --- | --- | --- |
| Credencia (SENATRAN/SERPRO) | Adesão da loja, indicação e troca de integradora, habilitação de certificado | É portal web operado com e-CNPJ; o aplicativo orienta e acompanha, mas não substitui o ato da loja no portal |
| NF-e e SEFAZ | Emitir e vincular NF-e de compra, venda, transferência, consignação e devolução, com número e chave sincronizados ao RENAVE | A adesão ao RENAVE autoriza o acesso aos dados de NF-e no SPED para fins do RENAVE (art. 29); divergência é detectável |
| Certificado e-CNPJ da loja | Assinatura da adesão, do contrato de consignação e das operações que o exigem | Vencido, suspenso ou revogado bloqueia o acesso (art. 30); monitore a validade e avise antes |
| Certificado da integradora | Autenticação dela junto ao RENAVE-WS | É responsabilidade da integradora; o seu aplicativo só precisa saber diagnosticar falha de autenticação dela |
| Assinatura eletrônica e ATPV-e | Assinatura da ATPV-e nas compras e vendas de usados e do contrato de consignação pelo consignante pessoa física | Assinatura avançada ou qualificada, Lei nº 14.063/2020; operadoras de plataforma de assinatura homologadas não podem ser integradoras (Anexo, item 1.3.2.6) — são fornecedores distintos |
| DETRAN e RENAVAM | Anotação "veículo em estoque", transferência de propriedade pelo comprador, novo CRV, procedimentos estaduais | O aplicativo lê retornos e orienta o cliente; registro, licenciamento e emplacamento são atos no DETRAN |
| Vistoria e identificação prévia | Aptidão do veículo antes da entrada; vistoria substitui a identificação prévia nas hipóteses da norma | Rede e validade variam por UF e por ato da SENATRAN; **exemplo estadual:** no Rio Grande do Sul, o manual do DETRAN-RS prevê validação estadual com vistoria nas saídas e transferências |
| Financiamento, gravame e registradoras | Consulta e acompanhamento de apontamentos e restrições; bloqueio de venda financiada sem estoque RENAVE | Interoperabilidade entre ecossistemas de trânsito e financeiro (arts. 23 e 24); controle de conformidade desde 20/11/2026 |
| Pagamentos e taxas estaduais | Taxas de transferência e de movimentação por UF, quando aplicáveis | Valores e guias são estaduais e mudam; trate como tabela configurável por UF, com fonte e data de conferência exibidas |
| Estoque legado | Importação dos veículos que já estão no pátio na implantação | Exige saneamento: chassi, placa, RENAVAM, CRV, documento de compra e NF-e de cada veículo, antes da primeira entrada em massa |

### Resolução nº 1.027/2026: a transferência entra no mesmo mapa

A Resolução nº 1.027, de 17 de agosto de 2026, normatiza registro, licenciamento e transferência de propriedade e cria três modalidades de transferência: **convencional, eletrônica e eletrônica custodiada** — nesta última, o valor da negociação pode permanecer em custódia durante a operação. Ela padroniza as etapas de intenção de venda, comunicação de venda e transferência propriamente dita, integradas ao RENAVAM, com assinatura eletrônica avançada ou qualificada e vistoria mantida. A Fase 3 da Circular nº 2/2026 integrou essas etapas ao RENAVE em novembro de 2026.

Para o seu aplicativo, a consequência é de posicionamento: a jornada "vendi o carro" do lojista tende a continuar dentro do mesmo ecossistema depois da saída de estoque — intenção, comunicação, assinatura e transferência. Desenhe a tela de venda já preparada para acompanhar essas etapas como **estados posteriores à saída**, consumindo os retornos disponíveis via integradora e DETRAN, sem prometer executar atos que são do comprador e do órgão de trânsito.

## Arquitetura sugerida para o aplicativo

Tudo nesta seção é **recomendação** de engenharia e de produto, construída sobre as obrigações das seções anteriores.

### Princípios

- **O RENAVE é uma máquina de estados, não um botão.** Cada veículo tem um estado de estoque, cada operação tem um estado de processamento, e nenhuma tela deve "dar baixa" localmente antes da confirmação do registro. A fonte da verdade sobre o estoque oficial é o retorno da integradora, reconciliado com o seu banco.
- **Nenhuma operação é síncrona na interface.** Enviar entrada, saída ou consignação pode demorar, retornar crítica de negócio ou ficar pendente de confirmação de outra loja ou de assinatura do consignante. Modele tudo como fila, com tentativa, retorno e consulta de status.
- **NF-e e RENAVE nascem da mesma operação.** A venda no aplicativo gera, de um único conjunto de dados, a NF-e e o registro de saída, e só marca a operação como concluída quando os dois estiverem consistentes.

### Componentes

| Componente | Responsabilidade |
| --- | --- |
| Núcleo multiempresa e multifilial | Cada estabelecimento é um CNPJ com adesão, certificado e integradora próprios; filiais não compartilham credencial nem estoque oficial |
| Usuários, operadores e permissões | Administrador da loja, operadores de estoque, vendedor, financeiro e somente-leitura para contabilidade; cada operação RENAVE registra o operador responsável |
| Cadastro de pessoas | Compradores, vendedores e consignantes, pessoas físicas e jurídicas, com documento, contato e e-mail — necessário para assinatura eletrônica e ATPV-e |
| Cadastro de veículos | Chassi como chave, placa, RENAVAM, marca/modelo/versão, ano, cor, quilometragem, CRV e código de segurança, fotos e documentos anexos |
| Máquina de estados do estoque | Estados locais espelhando o RENAVE, descritos abaixo |
| Fila de operações RENAVE | Envio com **idempotência** por operação, retries com espera crescente apenas para falha transitória, consulta de status (polling) e recebimento de eventos (webhooks) conforme o que a integradora oferecer |
| Módulo fiscal | Emissão e importação de NF-e, vínculo número/chave com cada operação, CFOP por tipo de operação e por UF, configurado com a contabilidade |
| Módulo de documentos e assinaturas | ATPV-e, contrato de consignação, termos e comprovantes, com trilha de quem assinou, quando e por qual meio |
| Conciliação | Comparação contínua entre estoque físico, estoque no sistema, NF-es e estoque no RENAVE, com fila de divergências para tratamento |
| Alertas | Débito ou restrição nova em veículo em estoque, veículo que virou "estoque vinculado", certificado vencendo, operação presa em pendência, consignado aguardando assinatura há dias, transferência aguardando confirmação da outra loja |
| Relatórios e livro eletrônico | Livro de entrada e saída por período, por filial e por UF, exportável para fiscalização e para a contabilidade — é a exibição que o art. 330 exige que a loja consiga fazer |
| Auditoria | Trilha imutável local de cada operação: usuário, IP, horário, dados enviados, retorno, protocolo e hash — espelhando, no seu nível, a exigência que o Anexo faz à integradora |
| Migração de integradora | Exportação completa de estoque, operações e documentos, e importação conferida na nova integradora, dentro da lógica dos 60 dias do Anexo, item 6 |

### Máquina de estados sugerida para o veículo

```text
Em avaliação -> Aptidão consultada -> Entrada solicitada -> Em estoque
Em estoque -> Consignado em processo de transferência (quando consignado)
Em estoque -> Saída solicitada -> Aguardando confirmação (transferência entre lojas)
Em estoque -> Vendido, aguardando transferência do comprador -> Baixado (novo CRV emitido)
Em estoque -> Estoque vinculado (débito, restrição ou retomada posterior à entrada)
Qualquer estado de solicitação -> Rejeitado com crítica -> Corrigido -> Nova solicitação
Consignado -> Distrato ou cancelamento -> Devolvido ao proprietário (NF-e de devolução + saída)
```

Guarde, para cada transição, o identificador da operação na integradora, o retorno bruto e o horário. Quando a fiscalização ou o suporte perguntar "por que este carro não está no estoque?", a resposta precisa sair dessa trilha, e não da memória do operador.

### Modelo de dados conceitual

| Entidade | Campos que não podem faltar |
| --- | --- |
| Estabelecimento | CNPJ, razão social, CNAE, objeto social, UF, endereço, status de adesão no Credencia, integradora indicada, validade do e-CNPJ |
| Operador | Nome, CPF, e-mail, perfil, estabelecimento(s) autorizado(s), ativo ou inativo |
| Veículo | Chassi, placa, RENAVAM, marca, modelo, versão, ano, cor, quilometragem, número e tipo do CRV, código de segurança, estado de estoque, anotação RENAVE |
| Pessoa | Tipo (física ou jurídica), CPF ou CNPJ, nome, contato, e-mail, endereço |
| Operação RENAVE | Tipo (entrada, saída, transferência, consignação, cancelamento), título do negócio jurídico, veículo, contraparte, data, valor, status, idempotência, protocolo e retorno da integradora |
| Documento fiscal | Tipo de NF-e, número, chave de 44 posições, data, valor, vínculo com a operação RENAVE |
| Consignação | Contrato eletrônico, consignante, prazo, assinaturas e datas, anotação no RENAVE, estado (ativa, vendida, cancelada, devolvida) |
| Financeiro da venda | Forma de pagamento, instituição credora, número do contrato ou do apontamento, estado do gravame, quando a integradora ou a registradora retornar essa informação |
| Auditoria | Entidade, operação, usuário, IP, horário, dados de entrada e saída, hash de integridade |

### Telas e fluxos de experiência do usuário

- **Painel da loja:** veículos em estoque, em estoque vinculado, consignados, operações pendentes e com crítica, alertas do dia. É a primeira tela do lojista e deve responder "está tudo regular?" em segundos.
- **Entrada guiada de usado:** consulta de aptidão por placa ou chassi, resultado com débitos e restrições, dados do vendedor, NF-e de compra, assinatura da ATPV-e, confirmação da entrada. Um passo por tela, com o bloqueio explicado em linguagem simples quando a aptidão reprovar.
- **Ficha do veículo:** foto, dados, estado no RENAVE, histórico completo de operações, documentos, NF-es vinculadas e, no consignado, o aviso de responsabilidade por infrações e o prazo de assinatura do consignante.
- **Venda guiada:** comprador, valor, NF-e de saída, ATPV-e, registro de saída, acompanhamento do financiamento e, depois, da transferência e do novo CRV.
- **Consignação guiada:** contrato eletrônico, coleta da assinatura do consignante, acompanhamento do prazo de 30 dias da ATPV-e e distrato com NF-e de devolução.
- **Central de operações RENAVE:** fila com status por operação, crítica retornada em linguagem legível, botão de corrigir e reenviar, e consulta de status — nunca um "erro desconhecido" sem protocolo.
- **Conciliação e livro eletrônico:** divergências físico × sistema × NF-e × RENAVE e o livro de entrada e saída pronto para fiscalização.
- **Configurações por estabelecimento:** adesão, certificado e validade, integradora, emissor de NF-e, parâmetros por UF e usuários.

## Custos e modelo comercial

Esta é a seção em que é mais fácil errar com número velho. Leia os rótulos.

### O que é fato oficial

- **Preço público da integradora tem faixa oficial, mas ela depende de ato futuro da SENATRAN.** O art. 32 da Resolução nº 1.026/2026 determina que os serviços de integração ao RENAVE observem valores de preço público estabelecidos pela SENATRAN, que fixará, por ato normativo próprio, os valores **mínimo e máximo** cobráveis, com atualização periódica. É **vedado** à integradora cobrar abaixo do mínimo ou acima do máximo, e é **vedada a venda casada**: condicionar o acesso ao RENAVE à contratação de outros serviços não relacionados à sua finalidade (art. 32, § 3º). As integradoras devem dar **ampla publicidade** aos preços (§ 4º). Enquanto o ato com os valores não for localizado e conferido, **não afirme em proposta comercial qual é a faixa vigente** — pergunte à integradora, por escrito, qual ato ela está aplicando.

- **A adesão e o cadastro não são o custo recorrente.** O custo recorrente da loja é por operação e por serviço, nas camadas abaixo.

### O número do SERPRO que circula — e por que ele não pode ser tratado como atual

A Central de Ajuda do SERPRO exibiu, em sua página de perguntas frequentes do RENAVE para usados, o preço unitário de **R$ 4,43 por cada operação de entrada ou saída de estoque**, com a observação de que, para veículos novos, os eventos de entrada não seriam cobrados. Essa página, porém, está marcada como **atualizada em 26 de maio de 2022** e ainda descreve um cenário de implantação parcial por estados — ou seja, é material do modelo anterior à Resolução nº 1.026/2026. Materiais de mercado mais recentes citam valores diferentes entre si para a taxa do SERPRO por operação, o que confirma que o número de 2022 não deve ser usado como vigente.

**Recomendação:** no seu modelo de preços, trate a taxa por operação do SERPRO como **variável a confirmar** na Loja SERPRO e no contrato vigente à data da implantação de cada cliente. Monte a planilha com o campo aberto e com data de conferência, e não com R$ 4,43 fixo.

### As camadas de custo da loja

| Camada | Natureza | Observação |
| --- | --- | --- |
| Taxa por operação do serviço RENAVE (SERPRO) | Por entrada e por saída | Confirmar valor vigente na Loja SERPRO; não usar o valor de 2022 como atual |
| Serviço da integradora | Por operação, mensalidade ou combinação, dentro da faixa do art. 32 quando o ato estiver vigente | Publicidade de preços é obrigatória; venda casada é vedada |
| Taxas do DETRAN | Por UF e por ato (transferência, movimentação, vistoria) | **Prática de mercado:** vários estados reduziram a taxa de transferência para veículos negociados via RENAVE; valores são estaduais e mudam — exibir fonte e data no aplicativo |
| Certificado digital e-CNPJ | Anual, por estabelecimento | Sem ele válido, não há adesão nem operação |
| Emissor de NF-e | Sistema próprio ou contratado | Pré-requisito operacional de todas as operações |
| Vistoria e identificação prévia | Por evento, conforme UF e rede | Pode substituir a identificação prévia e é exigida em fluxos estaduais específicos |
| Seu aplicativo | Assinatura por loja ou filial, implantação, treinamento e suporte | É aqui que está a sua receita; o desenho está na recomendação abaixo |

### Se o caminho fosse ser integradora

Some, antes de qualquer receita: capital social integralizado ou patrimônio líquido de **R$ 1.000.000,00** imobilizado e mantido, processo de certificação **ISO/IEC 27001**, infraestrutura redundante com RTO de 4 horas, datacenter primário no Brasil, auditoria contábil anual — e auditada por auditor independente registrado na CVM acima de volumes definidos pela SENATRAN —, responsável técnico, suporte em horário comercial ampliado, programa de integridade e o custo jurídico da própria autorização e da homologação. E some o risco de que a vedação do item 1.3.2.4 do Anexo torne o pedido inviável para uma provedora de sistema de gestão, como tratado na seção da decisão crítica.

### Recomendação de modelo comercial para o caminho A

- Cobre pelo sistema de gestão e pelo módulo RENAVE como assinatura por estabelecimento, com implantação assistida (adesão, certificado, integradora e saneamento do estoque legado) como serviço separado e visível.
- Repasse taxas de terceiros (SERPRO, integradora, DETRAN) de forma transparente e itemizada, sem embutir valor que você não controla — a loja vai comparar com a publicidade obrigatória de preços da integradora.
- Não prometa "RENAVE grátis" nem absorva a taxa por operação no escuro: o volume de entradas e saídas por loja varia muito entre uma revenda pequena e uma concessionária.

## Riscos e sanções

### Para o estabelecimento

- **Multa de infração gravíssima do art. 330, § 5º, do CTB:** a falta de escrituração dos livros de registro, físicos ou eletrônicos, o **atraso**, a **fraude** na escrituração ou a **recusa de exibição** à autoridade sujeitam o estabelecimento a essa multa, independentemente das demais cominações legais (art. 25 da Resolução nº 1.026/2026). A aplicação é do DETRAN da circunscrição. O valor da multa gravíssima é o previsto no CTB para essa natureza; materiais de fiscalização estaduais, como os do DETRAN-SP, registram **R$ 293,47 por veículo irregular** — confira o valor vigente à época de qualquer comunicação a cliente, porque ele segue a tabela do CTB e suas atualizações.
- **Responsabilidade solidária da integradora:** no registro eletrônico, a integradora responde solidariamente com o estabelecimento quando ficar comprovado que a infração decorreu de ação ou omissão dela (art. 25, § 2º). Para o seu aplicativo, isso significa que registrar protocolo, retorno e horário de cada operação não é burocracia: é a prova que separa a culpa da loja, da integradora e do seu sistema.
- **Cancelamento da adesão e impedimento de 180 dias:** o estabelecimento que incorrer reiteradamente nas infrações do art. 25 pode ter a adesão cancelada pela SENATRAN, mediante processo administrativo, nos casos de reincidência ou de prática grave que comprometa a regularidade, a confiabilidade ou a integridade dos registros. Cancelada a adesão, novo pedido só após **180 dias** da decisão definitiva (art. 26). Para uma loja, 180 dias sem RENAVE é, na prática, 180 dias sem operar regularmente — trate qualquer risco de cancelamento do cliente como incidente crítico.
- **Venda financiada bloqueada:** sem o veículo no estoque RENAVE da loja, o apontamento da garantia não pode ser feito (alteração da Resolução nº 807/2020), e desde 20 de novembro de 2026 há controle de conformidade dos apontamentos. O risco aqui não é multa: é a venda que não fecha.

### Para a integradora

- Sanções administrativas da SENATRAN, mediante processo administrativo: **advertência, suspensão temporária do acesso ao RENAVE e desautorização** (art. 27). A desautorização, aplicada em infração grave ou reincidência, impede novo pedido por **180 dias**. Os DETRANs podem suspender ou revogar a autorização complementar na sua circunscrição, comunicando a SENATRAN, sem que isso, por si só, desautorize a integradora nacionalmente (art. 27, §§ 4º e 5º).
- **Bloqueio cautelar:** antes mesmo da conclusão do processo administrativo, a SENATRAN pode bloquear o acesso ao RENAVE quando houver indícios relevantes de irregularidade e risco de dano de difícil reparação à confiabilidade ou à segurança do sistema — e também em caso de inadimplemento de valores devidos relativos ao uso dos serviços do RENAVE, até a regularização (art. 28, §§ 2º e 3º). Para o seu produto, bloqueio da integradora parceira significa todas as lojas dela paradas: daí a recomendação de prever uma segunda integradora e um plano de migração testado, e não apenas contratual.

### Dados, finalidade e LGPD

- **Finalidade exclusiva:** o acesso e o uso dos dados do RENAVE por estabelecimentos, integradoras, entidades registradoras e outras entidades privadas só podem ocorrer para as finalidades de escrituração das movimentações e demais objetivos da resolução, vedado o uso para finalidade diversa. O tratamento deve observar governança, integridade, segurança da informação e proteção de dados estabelecidos pela SENATRAN, **na qualidade de controladora dos dados** (art. 31 e parágrafo único).
- **Autorização de acesso à NF-e no SPED:** o cadastramento e a habilitação de estabelecimentos e integradoras implicam autorização de acesso aos seus dados de NF-e junto ao SPED, **para fins exclusivos de operacionalização do RENAVE** (art. 29). Informe isso ao cliente na implantação, sem rodeios: é uma consequência legal da adesão dele.
- **Para o seu aplicativo:** você trata dados pessoais de compradores, vendedores e consignantes — documento, contato, assinatura, valores — e dados fiscais das lojas. Aplique a LGPD no seu próprio nível: base legal e finalidade por fluxo, minimização (não peça o que a operação não exige), controle de acesso por operador e por estabelecimento, criptografia, retenção definida e eliminação segura ao fim do contrato, com exportação completa para a loja. Nunca use dados de operações RENAVE dos seus clientes para finalidade comercial sua; além de ilegal, é exatamente o tipo de desvio que a norma quis prevenir ao vedar conflitos de interesse no ecossistema.

## Roadmap de MVP em fases

Tudo nesta seção é **recomendação**.

| Fase | Escopo | Critério para avançar |
| --- | --- | --- |
| 0 — Descoberta e validação | Entrevistar revendas e concessionárias, mapear a rotina real de compra e venda, fechar parceria com uma integradora autorizada e validar as perguntas jurídicas pendentes | Integradoras candidatas comparadas, uma parceira escolhida e acesso ao ambiente de testes dela |
| 1 — Protótipo de estoque e NF-e | Cadastro multiempresa, veículos, pessoas, estoque local, importação de estoque legado e emissão ou importação de NF-e vinculada | Uma loja piloto operando o estoque local sem planilha paralela |
| 2 — Piloto RENAVE de usados em uma UF | Adesão assistida no Credencia, consulta de aptidão, entrada de usado de terceiro, entrada de veículo próprio, venda com saída, conciliação e livro eletrônico | Um ciclo completo compra → estoque → venda executado em produção, com trilha e conciliação limpas |
| 3 — Consignado | Contrato eletrônico, assinatura do consignante, prazos, distrato com NF-e de devolução e alertas | Primeiro consignado vendido e primeiro distrato concluídos sem intervenção manual fora do sistema |
| 4 — Zero-quilômetro e concessionária | Fila de pré-cadastro da montadora, entrada de 0 km, venda, devolução e rejeição, conforme o manual da integradora | Uma concessionária operando o fluxo 0 km em paralelo ao de usados |
| 5 — Transferência entre lojas | Solicitação, confirmação da outra ponta, prazos e estados intermediários | Transferências concluídas entre dois estabelecimentos reais, em ambas as direções |
| 6 — Financeiro e gravame | Acompanhamento de apontamentos, restrições e conformidade, integração com o fluxo de venda financiada | Nenhuma venda financiada do piloto travada por falta de estoque RENAVE |
| 7 — Expansão nacional | Camada de procedimentos por UF, taxas estaduais, segunda integradora e plano de migração testado | Checklist por UF validado antes de ativar cada novo estado |

Duas disciplinas atravessam todas as fases: **homologação de verdade** — testar também os cenários de erro, como veículo com débito, restrição impeditiva, certificado vencido, NF-e divergente e consignante que não assina — e **nenhum módulo vendido antes de estar em produção com a integradora na UF do cliente**.

## Checklist de implantação por loja

- [ ] CNAE principal e objeto social compatíveis com compra e venda de veículos, conferidos com a contabilidade

- [ ] e-CNPJ ICP-Brasil válido, com validade monitorada no aplicativo

- [ ] Adesão solicitada e aprovada no Credencia, com status "autorizada e habilitada"

- [ ] Serviço RENAVE contratado e certificado habilitado, conforme o fluxo do SERPRO

- [ ] Integradora autorizada escolhida, indicada no Credencia e contratada, com preços publicados e conferidos

- [ ] Emissor de NF-e operando para entrada, saída, transferência, consignação e devolução

- [ ] Estoque legado saneado: chassi, placa, RENAVAM, CRV, documento e NF-e de cada veículo do pátio

- [ ] Operadores cadastrados com perfil e CPF, e treinamento feito nos fluxos de entrada, venda e consignado

- [ ] Rotina de conciliação físico × sistema × NF-e × RENAVE definida, com responsável nomeado

- [ ] Procedimento de fiscalização pronto: livro eletrônico exportável e documentos das operações acessíveis

## Perguntas que você precisa responder antes de codificar

1. **O seu aplicativo é um sistema de gestão para lojas?** Se sim, o desenho de partida é o caminho A, via integradora. A hipótese de ser integradora exige a validação jurídica e junto à SENATRAN tratada neste guia, por causa do item 1.3.2.4 do Anexo.

2. **Qual é o perfil da loja piloto?** Revenda de usados, concessionária de novos ou as duas? Isso define se o MVP começa por compra de terceiro ou por pré-cadastro de montadora.

3. **Em qual UF o piloto opera?** Os procedimentos complementares, as taxas e as exigências de vistoria dessa UF entram no escopo desde o primeiro dia.

4. **A emissão de NF-e será do seu aplicativo ou de um emissor parceiro?** A NF-e sincronizada é estrutural no RENAVE; essa decisão muda a arquitetura e o prazo do MVP.

5. **Como a assinatura eletrônica e a ATPV-e serão coletadas?** Plataforma homologada parceira, solução do DETRAN ou gov.br — lembrando que operadora de assinatura homologada é um fornecedor distinto da integradora.

6. **Qual é a sua stack e o seu modelo de hospedagem?** Isso decide como consumir a API da integradora, como guardar certificados e segredos e como garantir a trilha de auditoria com hash.

## Critérios para escolher a integradora parceira

- Autorização vigente na SENATRAN e situação regular, com comprovação documental — e regularização feita no prazo do art. 33, se ela vinha de credenciamento estadual.
- UFs em que efetivamente opera hoje, e como tratou a autorização complementar estadual onde ela foi exigida.
- Lista completa e atualizada de operações disponíveis: aptidão, entradas, saídas, transferência entre lojas, consignado, 0 km, cancelamentos e estornos, com o manual e o Swagger vigentes.
- Forma de integração oferecida a parceiros: API, webhooks ou apenas polling, ambientes de homologação e de produção, limites de uso e tempos médios de retorno.
- Tratamento de críticas de negócio: códigos, mensagens e orientação de correção por operação.
- Preços publicados, dentro da lógica do art. 32, e o que está incluído ou cobrado à parte, sem venda casada.
- Suporte em horário comercial ampliado, canal para parceiros e prazo de resposta em incidente que pare as lojas.
- Exportação completa dos dados e apoio à migração de saída, nos termos do item 6 do Anexo — pergunte antes de precisar.
- Referências de lojas do mesmo perfil e da mesma UF do seu piloto.

## Perguntas para fazer à integradora parceira

1. Quais operações do RENAVE estão em produção hoje, por UF, e quais estão apenas em homologação?
2. Como o meu aplicativo se credencia com vocês: contrato, credenciais por loja ou por parceiro, e quem assina cada chamada?
3. O vínculo loja × integradora no Credencia é feito pela loja, por vocês ou pelos dois? Quem conduz a adesão de uma loja nova?
4. Como recebemos o retorno de cada operação: resposta síncrona, webhook, polling? Qual é o identificador de protocolo de vocês e o do RENAVE?
5. Quais são as operações de cancelamento e estorno, os prazos de cada uma e o reflexo delas na NF-e?
6. Como funciona o consignado na prática: modelo de contrato, coleta de assinatura do consignante e aviso do prazo de 30 dias da ATPV-e?
7. Como tratam a transferência entre estabelecimentos quando a outra loja usa outra integradora?
8. Qual é o procedimento quando o DETRAN da UF exige etapa estadual adicional, como vistoria ou validação própria?
9. Em caso de indisponibilidade de vocês ou do RENAVE-WS, qual é o RTO, como as operações são enfileiradas e como reconciliamos depois?
10. Como é feita a exportação dos dados se a loja trocar de integradora — ou se vocês forem desautorizados?

## Perguntas jurídicas e regulatórias pendentes

- A vedação do item 1.3.2.4 do Anexo alcança exatamente qual desenho de empresa e de produto no seu caso? Há alguma estrutura societária separada que a SENATRAN aceite, sem violar o item 2.1.4? Responder por escrito, com assessoria especializada, antes de investir no caminho B.
- Qual interpretação está vigente para a tensão entre o art. 9º, § 1º (autorização complementar estadual) e o item 1.2.2 do Anexo (atuação em todas as UFs sem habilitação adicional)? Houve retificação ou ato posterior da SENATRAN sobre isso?
- Qual é a data e a versão do Diário Oficial que valem para a contagem dos prazos da Resolução nº 1.026/2026, diante da publicação de 30 de junho de 2026 e do cabeçalho de 1º de julho de 2026 na versão consultada?
- O ato da SENATRAN com os valores mínimo e máximo de preço público das integradoras (art. 32) já foi publicado? Quais são os valores e desde quando vigem?
- Qual é o valor vigente da taxa por operação do serviço RENAVE na Loja SERPRO, e ele difere entre usados e 0 km?
- Quais atos da SENATRAN já regulamentaram a identificação prévia de entrada, os termos de entrega de entrada e de saída e o controle de placas de experiência, e quais manuais vigentes os detalham?
- Em cada UF de atuação, quais procedimentos complementares o DETRAN publicou depois da Resolução nº 1.026/2026, e algum deles exige cadastro local da loja ou da integradora além do nacional?

## Fontes

Fontes oficiais consultadas para este guia. A referência normativa principal é a Resolução CONTRAN nº 1.026/2026; em caso de divergência entre este guia e a norma, o manual vigente da solução ou o ato da SENATRAN, prevalecem a norma, o manual e o ato.

- Resolução CONTRAN nº 1.026, de 26 de junho de 2026, texto integral no portal do Ministério dos Transportes: https://www.gov.br/transportes/pt-br/assuntos/transito/conteudo-contran/resolucoes/resolucao10262026c.pdf/@@display-file/file

- Relação oficial de resoluções do CONTRAN, com situação e revogações da Resolução nº 1.026/2026: https://www.gov.br/transportes/pt-br/assuntos/transito/conteudo-Senatran/resolucoes-contran?idServicoCarta=ACB99419-5373-4C25-975E-13E9E4E693C8

- Circular SENATRAN nº 2, de 30 de setembro de 2026, com o cronograma de implementação da Resolução nº 1.026/2026: https://basedeconhecimento.cgu.gov.br/bitstreams/dbb44fcb-d673-4ccc-bf93-41b76a19266c/download

- Resolução CONTRAN nº 1.027, de 17 de agosto de 2026, sobre registro, licenciamento e transferência de propriedade de veículos: https://www.gov.br/transportes/pt-br/assuntos/transito/conteudo-contran/resolucoes/resolucao10272026.pdf/@@display-file/file

- Notícia oficial sobre a Resolução nº 1.027/2026 e a transferência de veículos por meio digital, Secretaria de Comunicação Social: https://www.gov.br/secom/pt-br/acompanhe-a-secom/noticias/2026/08/transferencia-de-veiculos-podera-ser-realizada-por-meio-digital-em-todas-as-etapas

- Página do produto RENAVE na Loja SERPRO, com forma de contratação e documentação: https://loja.serpro.gov.br/renave/product/renave

- Central de Ajuda do SERPRO, perguntas frequentes do RENAVE: https://centraldeajuda.serpro.gov.br/renave/faq/renavefaq/

- Manual do RENAVE-WS do SERPRO, página inicial: https://renave.estaleiro.serpro.gov.br/renave-ws/manual/

- Manual do RENAVE-WS do SERPRO, tipos de acesso, direto e via integradora: https://renave.estaleiro.serpro.gov.br/renave-ws/manual/tipos-acesso

- Manual do RENAVE-WS do SERPRO, autenticação SSL, certificados e TLS: https://renave.estaleiro.serpro.gov.br/renave-ws/manual/dicas-ssl

- Sistema Credencia, acesso: https://credencia.estaleiro.serpro.gov.br/credencia-web/#/login

Exemplos estaduais, citados apenas como ilustração de procedimentos locais e sem generalização para outras UFs:

- Página do RENAVE do DETRAN-SP: https://www.detran.sp.gov.br/detransp/pb/renave?id=renave

- Página de estabelecimentos RENAVE do DETRAN-RS: https://www.detran.rs.gov.br/estabelecimento-renave

- Manual Operacional RENAVE do DETRAN-RS, Portaria DETRAN/RS nº 401/2025: https://admin.detran.rs.gov.br/upload/arquivos/202602/09184657-manual-descrito-fluxo-renave-rs.pdf

O Código de Trânsito Brasileiro (Lei nº 9.503/1997), em especial o art. 330, e a Lei nº 14.063/2020, sobre assinaturas eletrônicas, devem ser conferidos no Planalto, que é a fonte primária dos textos legais consolidados.

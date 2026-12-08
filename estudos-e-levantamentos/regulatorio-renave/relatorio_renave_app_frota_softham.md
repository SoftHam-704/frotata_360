# RENAVE em 2026 e arquitetura de aplicativo para a frota da SoftHam Sistemas

*Por Manus AI — 8 de dezembro de 2026*

O Registro Nacional de Veículos em Estoque (RENAVE) não é um sistema de gestão de frota em circulação, e sim a escrituração eletrônica obrigatória de entrada e saída de veículos mantidos em estoque para comercialização [1]. Para a SoftHam Sistemas, a forma correta de transformar esse ecossistema em um aplicativo voltado à frota combina duas integrações oficiais distintas da Secretaria Nacional de Trânsito (SENATRAN) e do SERPRO: o **e-Frotas** para acompanhar veículos ativos em circulação [12] e o **RENAVE** para a etapa de desmobilização, revenda estruturada ou operação de clientes com estabelecimento comercial credenciado [1] [15]. Como a Resolução CONTRAN nº 1.026, de 26 de junho de 2026, vedou que provedoras de sistemas de gestão automotiva atuem como integradoras diretas e passou a exigir R$ 1 milhão de capital e certificação ISO/IEC 27001, o caminho mais rápido e juridicamente seguro é conectar o aplicativo da SoftHam ao RENAVE via parceria de API com uma integradora autorizada, aproveitando o **TyresControl**, o **MeuDFe**, o **QuickCash** e o **SalesSpot** como diferenciais nativos [1] [18].

## O que é o RENAVE e o que mudou na regulamentação de 2026

O RENAVE é um subsistema informatizado do Registro Nacional de Veículos Automotores (RENAVAM), mantido pela SENATRAN e operado tecnicamente pelo SERPRO [1] [11]. Ele substitui os antigos livros físicos de registro de entrada e saída exigidos pelo artigo 330 do Código de Trânsito Brasileiro (CTB) para estabelecimentos que compram, vendem, consignam, reformam ou desmontam veículos [1]. O sistema não possui tela final pronta para o lojista: ele funciona como um conjunto de web services REST que exige um software cliente para enviar e consultar as transações [6] [9].

O marco regulatório mudou profundamente em 2026. A Resolução CONTRAN nº 1.026, de 26 de junho de 2026, publicada no Diário Oficial da União em edição extra de 30 de junho de 2026, revogou integralmente as Resoluções nº 797/2020 e nº 818/2021 e estabeleceu novas regras nacionais de governança, consignação, financiamento e autorização de integradoras [1]. A norma concedeu prazo inicial de 90 dias para adequação e foi escalonada pela Circular SENATRAN nº 2, de 30 de setembro de 2026, em etapas concluídas entre outubro e novembro de 2026 [1] [2].

As principais novidades trazidas pelo pacote regulatório de 2026 definem diretamente como qualquer software precisa ser desenhado:

- A indicação da integradora pelos estabelecimentos no sistema Credencia ocorreu entre 9 e 20 de outubro de 2026, e o novo módulo de veículos consignados entrou em operação assistida entre 15 e 30 de outubro de 2026 [2].
- A intermediação financeira por concessionárias e lojistas entrou em operação assistida entre 30 de outubro e 10 de novembro de 2026, enquanto a integração do RENAVE com intenção de venda, comunicação de venda, assinaturas eletrônicas e transferência de propriedade foi programada entre 9 e 20 de novembro de 2026 [2].
- A partir de 20 de novembro de 2026, entrou em vigor o controle de conformidade que impede o apontamento de garantia de financiamento quando o beneficiário é estabelecimento do artigo 330 do CTB e o veículo não está registrado em seu estoque no RENAVE [1] [2].
- A Resolução CONTRAN nº 1.027, de 17 de agosto de 2026, consolidou o CRLV-e como documento único e exclusivamente digital e passou a exigir assinatura eletrônica avançada ou qualificada na Autorização para Transferência de Propriedade do Veículo em meio digital (ATPV-e), criando ainda a transferência eletrônica custodiada [3] [19].
- A Resolução CONTRAN nº 1.032, de 22 de outubro de 2026, instituiu o Sistema Integrado de Vistorias Veiculares (SISV) e dispensou a vistoria de identificação veicular na entrada de veículo usado no estoque de estabelecimento aderido ao RENAVE, mantendo a identificação prévia de entrada quando exigível pela SENATRAN [4].

A Resolução nº 1.026/2026 também esclarece uma confusão frequente de mercado: o registro de entrada ou saída no RENAVE não efetiva sozinho a transferência de propriedade prevista no artigo 123 do CTB [1]. A escrituração de estoque controla a posse comercial do bem, enquanto a transferência definitiva depende do cumprimento das etapas digitais ou presenciais da Resolução nº 1.027/2026 junto ao órgão de trânsito competente [1] [3].

## Por que frotas em operação ficam fora do RENAVE e onde entra o e-Frotas

Um ponto decisivo para o desenho do aplicativo da SoftHam Sistemas é separar frota circulante de estoque para comercialização. O RENAVE registra o veículo como "veículo em estoque" no RENAVAM para fins de venda, e sua operação é restrita a empresas cujo objeto social e atividade principal na Receita Federal sejam compatíveis com o comércio de veículos ou com atividades especificamente enquadradas pela SENATRAN [1] [17].

A Associação Brasileira das Locadoras de Automóveis (ABLA) resume essa separação de forma direta: empresas de locação e frotistas mantêm veículos para uso contínuo em circulação, e não parados em pátio para revenda [15]. Mesmo durante a consulta pública de 2026, a locação de veículos não entrou no rol final de atividades principais do artigo 7º da Resolução nº 1.026/2026, que ficou limitado à compra e venda de veículos novos ou usados, às instituições credoras em caráter facultativo e a outras atividades que a SENATRAN venha a definir diretamente ligadas ao artigo 330 do CTB [1].

![Ciclo de vida regulatório do veículo na frota SoftHam combinando e-Frotas e RENAVE](./ciclo_vida_veiculo_frota_renave.png)

Na prática, uma operação de frota se conecta ao ecossistema SENATRAN/SERPRO em três momentos distintos do ciclo de vida do ativo:

- Na aquisição de veículos novos, toda concessionária ou montadora em venda direta já é obrigada a registrar a saída no RENAVE 0 km para que o primeiro registro e o emplacamento sejam liberados [1] [9].
- Durante toda a operação ativa na rua, o canal oficial para a frota não é o RENAVE, mas sim o **e-Frotas** do SERPRO, serviço desenhado especificamente para pequenos, médios e grandes frotistas acessarem a base da SENATRAN, baixarem o CRLV-e, consultarem restrições e receberem alertas automáticos de infrações do RENAINF e do Sistema de Notificação Eletrônica (SNE) [12] [13].
- Na desmobilização ou renovação da frota, o frotista sem CNAE principal de comércio vende o bem como ativo imobilizado emitindo NF-e e assinando a ATPV-e digital, enquanto a revenda ou concessionária compradora registra a entrada no próprio RENAVE [3] [15]. Se o grupo empresarial mantiver um CNPJ próprio de seminovos com CNAE principal de comércio de veículos, essa unidade se credencia no RENAVE e absorve a desmobilização da frota por dentro do fluxo de estoque [1] [17].

Essa arquitetura híbrida tem aderência direta ao portfólio da SoftHam Sistemas. A empresa já opera o **TyresControl** para controle de pneus, posições, recapagens, manutenção e custo por quilômetro, o **MeuDFe** para emissão de NF-e, NFC-e, NFS-e, CT-e, MDF-e e CIOT junto à SEFAZ, o **QuickCash** para gestão financeira e o **SalesSpot** para funil de vendas [18]. Unir o e-Frotas ao TyresControl resolve o dia a dia da frota ativa, enquanto acoplar o fluxo RENAVE ao MeuDFe e ao SalesSpot fecha a ponta de renovação e revenda de veículos.

## Quem pode aderir ao RENAVE, regras de CNAE e cobertura estadual

Para aderir ao RENAVE como estabelecimento comercial, a empresa precisa de um certificado digital e-CNPJ padrão ICP-Brasil válido e deve protocolar a solicitação no sistema **Credencia** da SENATRAN, diretamente ou por meio de integradora autorizada [1]. O órgão federal tem prazo de até 30 dias para análise, prorrogável uma vez por igual período, e eventuais pendências não saneadas em 30 dias levam ao indeferimento do pedido [1].

O filtro cadastral mais rígido é o código da Classificação Nacional de Atividades Econômicas (CNAE). Para revendas e concessionárias, o código de comércio de veículos precisa constar como **atividade econômica principal** no cartão CNPJ da Receita Federal, não bastando aparecer como atividade secundária nem no contrato social [1] [17]. Entre os códigos aceitos estão 4511-1/01 para automóveis novos, 4511-1/02 para automóveis usados, 4511-1/03 a 4511-1/06 para atacado de veículos leves, caminhões, reboques e ônibus, 4512-9/02 para comércio sob consignação e 4541-2/01 a 4541-2/04 para motocicletas [17]. Códigos genéricos de intermediação de negócios, como 7490-1/04, são recusados no credenciamento [17]. Já as Implementadoras, Transformadoras e Encarroçadoras (ITEs) podem apresentar o código compatível como atividade principal ou secundária [17].

A abrangência geográfica varia conforme a modalidade do veículo. O RENAVE 0 km, em operação desde janeiro de 2022, não depende de adesão estadual prévia e é obrigatório em todo o país para veículos novos acabados, inacabados via ITE, venda direta de montadoras e veículos 0 km transformados [1] [9].

No módulo de veículos usados, a operação depende da integração de cada Detran estadual. Levantamento verificado no mapa oficial da Loja Serpro em agosto de 2026 apontava 11 unidades federativas aderidas e em produção no RENAVE Usados: Espírito Santo, Goiás, Mato Grosso, Mato Grosso do Sul, Minas Gerais, Paraná, Pernambuco, Rio Grande do Sul, Santa Catarina, São Paulo e Sergipe [16]. Outras três unidades federativas figuravam em homologação naquela data — Bahia, Paraíba e Rondônia — e 13 permaneciam sem adesão produtiva no módulo de usados, incluindo Rio de Janeiro, Distrito Federal e Ceará [16]. Como a implantação estadual avança com novas portarias dos Detrans, o aplicativo precisa tratar o estado do veículo como parâmetro dinâmico de regra de negócio, checando a habilitação da unidade federativa antes de abrir um fluxo de usados.

## Operações de estoque, consignação, NF-e e transferência digital

O coração operacional do RENAVE gira em torno do registro eletrônico no mesmo dia da movimentação, conforme exigência do artigo 330, parágrafo 3º, do CTB [19]. Cada operação gera uma anotação no RENAVAM e exige correspondência exata com a Nota Fiscal Eletrônica (NF-e) [1]. Ao aderir ao sistema, tanto estabelecimentos quanto integradoras autorizam a consulta dos dados de suas NF-e no Sistema Público de Escrituração Digital (SPED) para validação exclusiva do RENAVE [1].

Os principais fluxos previstos na Resolução CONTRAN nº 1.026/2026 são:

- Entrada de veículo novo: ocorre após o pré-cadastro na Base Índice Nacional (BIN) pela montadora ou importadora e requer identificação prévia de entrada, que pode ser substituída por vistoria veicular a critério do estabelecimento [1].
- Entrada de veículo usado adquirido de terceiro: exige emissão de NF-e de entrada, assinatura eletrônica da ATPV-e, verificação de ausência de débitos ou restrições impeditivas e identificação prévia de entrada [1].
- Entrada de veículo próprio usado: permite que o estabelecimento dê entrada em veículo que já pertence ao seu próprio CNPJ, usando o título específico de entrada em estoque de veículo próprio [1].
- Entrada de veículo retomado por credora: modalidade facultativa para instituições credoras com propriedade consolidada, vinculada ao Número Sequencial Único (NSU) da execução extrajudicial ou ao número do processo judicial [1].
- Consignação eletrônica: exige contrato eletrônico padrão registrado no RENAVE antes de qualquer venda ou intermediação, assinado com e-CNPJ pelo estabelecimento e com e-CNPJ ou assinatura eletrônica avançada/qualificada pelo proprietário [1]. O estabelecimento responde pelas infrações de trânsito enquanto o carro estiver sob consignação e, se o proprietário não assinar a ATPV-e em 30 dias após a venda, a operação é cancelada [1]. Em caso de distrato, é obrigatória a emissão de NF-e de devolução de consignação e a baixa no sistema [1].
- Transferência entre estabelecimentos ou filiais: só pode ocorrer entre CNPJs aderidos ao RENAVE e é concluída em meio digital após a confirmação do estabelecimento comprador [1].
- Saída por venda: requer o número e a chave de acesso da NF-e de venda emitida de forma integrada e sincronizada, além da assinatura eletrônica da ATPV-e e do registro do comprador destinatário [1].

Um ganho importante da norma de 2026 é a proteção patrimonial. Se um estabelecimento entrar em falência ou liquidação judicial, os veículos consignados permanecem vinculados aos seus proprietários e não entram na massa falida, exigindo o cancelamento do contrato no RENAVE e a devolução da posse [1]. Já os veículos que receberem débitos ou restrições após a entrada no estoque passam ao status de "veículo em estoque vinculado" até a regularização [1].

## Custos oficiais do SERPRO, taxas dos Detrans e penalidades

Os custos de operação de um ecossistema de frota e RENAVE são públicos e definidos em normas federais e estaduais. Em âmbito federal, a Portaria SENATRAN nº 417, de 18 de junho de 2026, publicada em 19 de junho de 2026, fixou os preços unitários pagos ao SERPRO [5]:

- Registro de entrada ou saída de veículo do estoque no RENAVE: R$ 5,48 por operação [5]. No RENAVE Usados, um ciclo completo de entrada e saída soma R$ 10,96 em tarifas federais, enquanto no RENAVE 0 km a cobrança incide apenas na saída [5] [9].
- Registro, cancelamento e consulta de comunicação eletrônica de venda: R$ 4,14 por transação [5].
- Iniciar venda digital de veículos: R$ 6,28 por transação processada [5].
- Emissão de laudo ou certificado de vistoria veicular no sistema federal: R$ 3,29 [5].
- Decodificação de QR Code e validação de documento digital como o CRLV-e: de R$ 0,41 por transação na faixa inicial até 999 consultas mensais, caindo até R$ 0,28 acima de 199.999 transações [5].
- Consultas do **e-Frotas**: de R$ 0,45 por transação até 250 consultas mensais, reduzindo progressivamente em oito faixas até R$ 0,32 acima de 1.300.001 consultas [5].
- Eventos push do **e-Frotas**: de R$ 1,12 por evento enviado na faixa inicial de até 60 eventos mensais, caindo em oito faixas até R$ 0,79 acima de 800.001 eventos [5].
- Consultas online SENATRAN de veículo, condutor ou infrações na faixa inicial até 50.000 acessos: R$ 0,91 para consulta básica, R$ 1,10 com indicadores, R$ 1,62 detalhada e R$ 2,74 com imagem [5].

Além da tarifa federal do SERPRO, existem duas camadas adicionais no RENAVE. A primeira é a taxa estadual do Detran, que varia bastante conforme a unidade federativa, mas costuma ser muito menor que a transferência tradicional: em levantamento de agosto de 2026, a taxa estadual de RENAVE ia de R$ 36,54 no Paraná e R$ 40,57 em Santa Catarina até R$ 76,84 em São Paulo e R$ 193,43 em Sergipe, gerando economias entre 50% e 90% em relação ao modelo convencional [16]. A segunda camada é a remuneração da integradora autorizada, que pela Resolução nº 1.026/2026 ficará sujeita a faixas de preço público mínimo e máximo estabelecidas pela SENATRAN, sendo proibida a venda casada de outros serviços [1].

No campo sancionatório, deixar de escriturar entradas e saídas, atrasar o registro, fraudar lançamentos ou recusar a exibição à fiscalização configura infração gravíssima prevista no artigo 330, parágrafo 5º, do CTB, com multa de R$ 293,47 aplicada pelo Detran estadual [1] [19]. A reincidência ou prática grave pode cancelar a adesão do estabelecimento por 180 dias, e a integradora responde solidariamente quando a infração decorrer de sua ação ou omissão [1]. O inadimplemento dos valores devidos ao órgão federal também autoriza o bloqueio cautelar do acesso ao sistema [1].

## Barreira regulatória para integradoras e o melhor caminho para a SoftHam Sistemas

O Anexo da Resolução CONTRAN nº 1.026/2026 alterou radicalmente o modelo de negócios para empresas de tecnologia que desejam integrar sistemas ao RENAVE [1]. No regulamento anterior, qualquer software house ou equipe interna de TI podia desenvolver seu cliente e conectar estabelecimentos diretamente ao Renave-WS [9]. Agora, o artigo 5º, inciso III, e o artigo 7º, parágrafo 1º, determinam que os estabelecimentos registrem as operações por meio de **integradora autorizada pela SENATRAN**, e o Anexo impõe barreiras estruturais muito elevadas para esse credenciamento [1]:

- Vedação por conflito de interesses: não podem atuar como integradoras do RENAVE instituições financeiras, seguradoras, leiloeiros, operadoras homologadas de transferência ou assinatura eletrônica e **empresas provedoras de sistemas de gestão de concessionárias, lojas de veículos, montadoras e importadoras**, estendendo-se a proibição a sócios ou participações societárias cruzadas [1].
- Exigência financeira: capital social integralizado ou patrimônio líquido mínimo de R$ 1.000.000,00, além de envio anual de balanço patrimonial assinado por contador e, acima de determinados volumes, auditoria independente registrada na CVM [1].
- Segurança e certificação: obrigatoriedade de certificação **ISO/IEC 27001** vigente emitida por organismo acreditado, com prazo de 270 dias contados da publicação da resolução de junho de 2026 [1].
- Infraestrutura crítica: processamento primário obrigatório em datacenters localizados no território nacional, infraestrutura redundante com Recovery Time Objective (RTO) máximo de 4 horas, logs imutáveis com identificação do usuário, IP de origem, dados de entrada e saída, hash de integridade e relógio sincronizado à Hora Legal Brasileira do Observatório Nacional, mantidos por no mínimo 5 anos [1].

Para a SoftHam Sistemas, esse cenário deixa a decisão estratégica muito clara. Tentar credenciar a própria software house como integradora oficial exigiria imobilizar R$ 1 milhão de capital, custear auditoria ISO 27001 e ainda criaria impedimento legal caso a SoftHam ofereça módulos de gestão comercial para revendas ou concessionárias [1].

O caminho mais inteligente, ágil e rentável é estruturar o aplicativo da SoftHam em duas vias complementares:

1. Conexão direta ao **SERPRO e-Frotas** para toda a gestão da frota ativa dos clientes e da própria operação, usando o certificado digital e-CNPJ de cada empresa frotista credenciada no Credencia, sem barreira de capital mínimo nem vedação de software house [12] [14].
2. Conexão via **API B2B a uma Integradora RENAVE autorizada pela SENATRAN** (em modelo white-label ou conector de parceiro) para executar as operações de estoque, consignação e saída no RENAVE dos CNPJs com CNAE de comércio de veículos, enquanto o aplicativo da SoftHam controla toda a experiência mobile, a emissão sincronizada de NF-e no **MeuDFe**, o histórico de manutenção no **TyresControl** e o controle financeiro no **QuickCash** [1] [18].

Essa estratégia permite ir a mercado em semanas, mantém total conformidade com a Resolução nº 1.026/2026 e ainda posiciona a SoftHam para oferecer o aplicativo tanto para a sua operação e base de clientes de frotas quanto para grupos frotistas e locadoras que possuem loja própria de seminovos.

## Arquitetura do aplicativo de frota e desmobilização no ecossistema SoftHam

Um aplicativo pensado para a rotina real de frota e desmobilização não deve ser apenas um espelho de formulários governamentais. Ele precisa transformar eventos burocráticos em ações simples no celular do gestor de pátio, do motorista e da equipe comercial, amarrando tudo ao ERP fiscal e operacional da SoftHam [18].

![Arquitetura do aplicativo de frota e desmobilização SoftHam Frotas 360](../../docs/02-arquitetura/diagramas/01_arquitetura_sprint1.png)

A arquitetura recomendada organiza o produto em quatro camadas bem isoladas:

- Experiência mobile e web por perfil: o **gestor de frota e pátio** acessa consulta rápida de aptidão por placa/chassi, checklist fotográfico de entrada e saída, leitura de QR Code do CRLV-e e painel de pendências com prazos legais; o **motorista** consulta o CRLV-e digital, recebe avisos de infrações e abre inspeções integradas ao TyresControl; o **setor de desmobilização/revenda** acompanha contratos eletrônicos de consignação, status da ATPV-e, liberação de gravame e margem líquida de venda já descontando tarifas SERPRO e Detran.
- Núcleo orquestrador SaaS multi-tenant hospedado no Brasil: implementa uma máquina de estados para cada veículo (Em Operação -> Em Desmobilização -> Apto para Estoque -> Solicitado no RENAVE -> Confirmado -> Saída/Vendido -> Transferido), desacoplando o aplicativo de instabilidades de Detrans estaduais e respeitando o tempo de resposta máximo de 1 segundo exigido pelos webhooks do SERPRO e-Frotas [14].
- Cofre de certificados e auditoria: armazena cada certificado e-CNPJ A1 ICP-Brasil em cofre criptografado (KMS/HSM) segregado por tenant, envia alertas preventivos 30 dias antes do vencimento para evitar bloqueio automático previsto no artigo 30 da Resolução nº 1.026/2026 e grava trilha de auditoria imutável com carimbo de tempo sincronizado e retenção de 5 anos [1].
- Camada de sinergia nativa SoftHam: o **MeuDFe** gera e autoriza a NF-e na SEFAZ e injeta automaticamente o número e a chave de 44 dígitos no payload de entrada, saída ou devolução de consignação, eliminando o erro clássico de digitação manual de chave fiscal [1] [18] [19]; o **TyresControl** fornece histórico de pneus, manutenções e custo por km para precificar a desmobilização [18]; o **QuickCash** concilia boletos/PIX de taxas SERPRO e Detran por placa [18]; e o **SalesSpot** conduz o funil comercial dos veículos prontos para venda [18].

## Mapeamento técnico das APIs do Renave-WS e do e-Frotas

Mesmo operando o RENAVE por meio de uma integradora autorizada, a equipe de engenharia da SoftHam deve modelar seu domínio de dados seguindo os schemas oficiais do SERPRO para evitar dependência de um único fornecedor e facilitar eventual troca de integradora dentro do prazo legal de migração de 60 dias previsto no Anexo da Resolução nº 1.026/2026 [1].

No ambiente de homologação do **Renave-WS** (`hom.renave.estaleiro.serpro.gov.br/renave-ws`), disponível 24 horas por dia sem custo adicional, a especificação OpenAPI do perfil Estabelecimento expõe 48 endpoints REST que cobrem todo o ciclo de estoque [6] [8] [10]. A comunicação usa HTTPS com autenticação mútua por certificado digital (mTLS) e retorna datas no padrão ISO `AAAA-MM-DDTHH:MM:SS`, com códigos HTTP padronizados — destacando o status `422` com o campo `mensagemParaUsuarioFinal`, que o manual técnico recomenda exibir diretamente na tela do usuário, enquanto erros `400` e `500` trazem `logIdRastreabilidade` para suporte técnico [7] [8].

Os grupos de endpoints centrais do Renave-WS que o adaptador do aplicativo deve mapear são [10]:

- Autenticação e consultas base: `GET /api/cliente-autenticado`, `GET /api/veiculos`, `GET /api/municipios` e `GET /api/aptidao-veiculo-estoque`, que valida antes do negócio se o veículo possui débitos ou restrições impeditivas.
- Estoque de veículos usados e próprios: `POST /api/solicitacoes-entrada-estoque`, `POST /api/solicitacoes-entrada-estoque-veiculo-proprio`, `POST /api/solicitacoes-saida-estoque`, `GET /api/estoques`, `GET /api/estoques/{id}` e os cancelamentos `POST /api/solicitacoes-cancelamento-estoque` e `POST /api/solicitacoes-cancelamento-saida-estoque`.
- Consignação eletrônica (módulo 2026): `POST /api/consignados/solicitacao-entrada` e `POST /api/consignados/cancelamento`.
- Estoque 0 km e transferências: `GET /api/veiculos-zero-km-pendentes-entrada-estoque`, `POST /api/entradas-estoque-zero-km`, `POST /api/saidas-estoque-veiculo-zero-km`, `POST /api/solicitacoes-transferencia-entre-estabelecimentos` e `POST /api/solicitacoes-transferencia-entre-filiais`.
- Documentos digitais e notas fiscais: `POST /api/notas-fiscais`, `POST /api/atpv-assinatura-vendedor`, `GET /api/pdf-atpv/{placa}/{renavam}`, `GET /api/crlve/{placaVeiculo}/{renavamVeiculo}` e os termos em PDF `GET /api/estoques/{idEstoque}/termo-entrada-estoque` e `GET /api/estoques/{idEstoque}/termo-saida-estoque`.
- Mocks de teste em homologação: o SERPRO disponibiliza três clientes-padrão sem necessidade de certificado e endpoints simuladores como `POST /api/veiculos-usados-mock`, `POST /api/veiculos-zero-km-mock` e `POST /api/veiculos-consignados-mock/comunicacao-venda-eletronica-consignado`, permitindo validar todo o app antes da produção [8] [10].

Para o módulo de frota ativa no **SERPRO e-Frotas** (`efrotas.estaleiro.serpro.gov.br/efrotas/api/` em produção e `hom-efrotas.np.estaleiro.serpro.gov.br` em homologação), a integração se apoia em consultas REST e webhooks configuráveis por API [13] [14]:

- Inventário e documentos da frota: `GET /consultas/v1/veiculos` com filtro por `cnpjFilial` e paginação, retornando placa, RENAVAM, chassi, marca/modelo e quantidade de restrições [13].
- Gestão de multas e SNE: `GET /consultas/v1/infracoes/codigoOrgao/{codigoOrgao}/numeroAit/{numeroAit}/codigoInfracao/{codigoInfracao}` e download do PDF de notificação de autuação em Base64 via `GET /consultas/sne/pdf/placa/{placa}/codigoOrgao/{codigoOrgao}/numeroAit/{numeroAit}/codigoInfracao/{codigoInfracao}/NA`, incluindo vínculo da infração originária nas multas NIC para responsabilização de condutores [13] [14].
- Webhooks de eventos em tempo real: o aplicativo registra sua URL de callback pela API de gerenciamento do e-Frotas e ativa seletivamente os eventos desejados [13] [14]. O endpoint receptor precisa responder HTTP `200` em menos de 1 segundo enfileirando o payload para processamento assíncrono, pois o SERPRO aplica timeout de 1 segundo e reenvia eventos falhos apenas uma vez por dia às 23h [14].

## Plano de implantação por fases da homologação à produção

Para colocar o aplicativo no ar com baixo risco regulatório e retorno rápido para a SoftHam Sistemas, a execução deve ser dividida em quatro etapas sequenciais:

1. Definição cadastral e comercial (semanas 1 a 2): confirmar quais CNPJs usarão o app apenas para gestão de frota ativa via **e-Frotas** e quais possuem ou abrirão CNPJ/filial com CNAE principal de comércio de veículos para operar no **RENAVE** [1] [17]. Selecionar uma ou duas integradoras autorizadas pela SENATRAN com API REST documentada e SLA compatível para atuação em parceria B2B [1].
2. MVP de Frota Ativa com e-Frotas e TyresControl (semanas 3 a 6): credenciar o primeiro CNPJ frotista no Credencia, contratar o e-Frotas na Loja Serpro, homologar o receptor de webhooks com fila assíncrona abaixo de 1 segundo e publicar no app a consulta unificada de veículos, CRLV-e, restrições e alertas de infrações SNE/RENAINF cruzados com os dados do TyresControl [12] [13] [14] [18].
3. Módulo de Desmobilização e RENAVE integrado ao MeuDFe (semanas 7 a 12): implementar o adaptador agnóstico seguindo os contratos do Renave-WS, validar todos os fluxos de aptidão, entrada de veículo próprio, consignação eletrônica e saída no ambiente de homologação 24/7 do SERPRO e conectar a emissão automática da NF-e pelo MeuDFe e a conciliação de taxas pelo QuickCash [8] [10] [18].
4. Piloto controlado e escala multi-tenant (semanas 13 a 16): rodar piloto em uma unidade federativa já consolidada no RENAVE Usados, validar regras locais do Detran e da Resolução nº 1.032/2026 para identificação prévia, auditar alertas de vencimento do e-CNPJ e liberar a solução comercialmente como módulo complementar da suíte SoftHam [4] [16].

## References

[1]: https://www.gov.br/transportes/pt-br/assuntos/transito/conteudo-contran/resolucoes/Resoluo1026.pdf/@@display-file/file "Resolução CONTRAN nº 1.026 de 26 de junho de 2026 - Institui o RENAVE"
[2]: https://www.gov.br/transportes/pt-br/assuntos/transito/conteudo-contran/resolucoes/circular022026.pdf/@@display-file/file "Circular SENATRAN nº 2 de 30 de setembro de 2026 - Cronograma de implementação do RENAVE"
[3]: https://www.in.gov.br/web/dou/-/resolucao-contran-n-1.027-de-17-de-agosto-de-2026-726175265 "Resolução CONTRAN nº 1.027 de 17 de agosto de 2026 - Registro, licenciamento e transferência digital"
[4]: https://www.gov.br/transportes/pt-br/assuntos/transito/conteudo-contran/resolucoes/resolucao10322026.pdf/@@display-file/file "Resolução CONTRAN nº 1.032 de 22 de outubro de 2026 - Vistoria de identificação veicular e SISV"
[5]: https://www.gov.br/transportes/pt-br/assuntos/transito/arquivos-senatran/portarias/2026/Portaria4172026.pdf/@@display-file/file "Portaria SENATRAN nº 417 de 18 de junho de 2026 - Tabela oficial de preços RENAVE e e-Frotas"
[6]: https://centraldeajuda.serpro.gov.br/renave/central-ajuda/dicas/ "Central de Ajuda SERPRO - Integradores RENAVE"
[7]: https://renave.estaleiro.serpro.gov.br/renave-ws/manual/ "Manual Técnico Renave-WS SERPRO"
[8]: https://centraldeajuda.serpro.gov.br/renave/central-ajuda/homologacao/ "Central de Ajuda SERPRO - Ambiente de Homologação RENAVE"
[9]: https://centraldeajuda.serpro.gov.br/renave/central-ajuda/faq/ "Central de Ajuda SERPRO - Perguntas Frequentes RENAVE"
[10]: https://hom.renave.estaleiro.serpro.gov.br/renave-ws/swagger-ui.html "Swagger OpenAPI de Homologação Renave-WS SERPRO"
[11]: https://www.gov.br/pt-br/servicos/contratar-solucao-para-registro-eletronico-de-entrada-e-saida-de-veiculos-em-estoque-renave "Portal Gov.br - Obter solução digital RENAVE"
[12]: https://centraldeajuda.serpro.gov.br/efrotas/introducao/ "Central de Ajuda SERPRO - Introdução ao e-Frotas"
[13]: https://centraldeajuda.serpro.gov.br/efrotas/consultaseeventos/ "Central de Ajuda SERPRO - Consultas e Eventos do e-Frotas"
[14]: https://centraldeajuda.serpro.gov.br/efrotas/faq/ "Central de Ajuda SERPRO - Perguntas Frequentes do e-Frotas"
[15]: https://www.abla.com.br/artigo/as-locadoras-de-veiculos-e-o-renave "ABLA - As locadoras de veículos e o RENAVE"
[16]: https://renavix.com.br/renave-por-estado "Renavix - Taxas e aderência estadual do RENAVE em 2026"
[17]: https://conteudo.renavebrasil.com.br/cnae-para-o-renave "RenaveBrasil - CNAEs aceitos no credenciamento RENAVE"
[18]: https://www.softham.com.br/sobre/ "SoftHam Sistemas - Portfólio institucional e produtos próprios"
[19]: https://torquevendas.com.br/central-do-renave "Torque - Central do RENAVE atualizada com a Resolução 1.026 de 2026"

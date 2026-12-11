# Visão de Produto e Engenharia de Persuasão — SoftHam Frotas 360

O **SoftHam Frotas 360** nasce com uma tese direta: um software de gestão de frota que se paga sozinho no primeiro mês de uso. Ele opera como um produto independente, sem depender de nenhum outro aplicativo da SoftHam, atendendo desde empresas com 10 veículos até operações com milhares de placas.

## Por que a independência total aumenta a taxa de conversão

Quando um produto de frota depende de outros sistemas da mesma casa para emitir nota fiscal, controlar financeiro ou cadastrar motoristas, a venda trava na TI do cliente. O comprador precisa aprovar dois ou três projetos antes de testar um único benefício.

Ao nascer independente, o SoftHam Frotas 360 fecha o ciclo inteiro em uma única assinatura. A empresa cadastra seu CNPJ, importa os veículos automaticamente pelo SERPRO e-Frotas e começa a capturar economia real no mesmo dia, sem migrar ERP e sem contratar módulos externos.

## A estratégia de persuasão: o efeito "Dinheiro na Mesa" nos primeiros 5 minutos

Gestores de frota e diretores financeiros ignoram painéis cheios de gráficos genéricos. Eles reagem a dinheiro preservado e risco jurídico eliminado com data marcada. Todo o desenho de produto gira em torno de cinco gatilhos concretos de valor percebido.

### 1. Diagnóstico instantâneo no onboarding

Logo após validar o CNPJ e o acesso ao e-Frotas, o sistema varre automaticamente todos os veículos ativos da empresa e apresenta a tela **Dinheiro na Mesa**. Esse painel exibe quatro números em reais e em prazo imediato:

- Valor exato de economia disponível hoje aplicando o desconto de 40% do SNE (CTB art. 284) nas multas abertas dentro do prazo.
- Valor de multas NIC em risco: a multa NIC é 2× a multa original (exposição total, multa + NIC, = 3×) caso o condutor real não seja indicado dentro do prazo legal (CTB art. 257 § 8º).
- Quantidade de veículos circulando com CRLV-e vencido, recall pendente ou restrição RENAJUD/gravame.
- Projeção de retorno financeiro mensal comparada à assinatura do software.

Para uma frota típica de 35 veículos, os dados do estudo de caso mostram economia operacional média próxima de R$ 1.240 por mês frente a um plano de entrada próximo de R$ 745 por mês, gerando retorno de 1,66 vez já no primeiro ciclo.

### 2. Torre de Controle 360° por semáforo de ação

Em vez de menus fragmentados por burocracia governamental, a tela principal organiza a frota por um **Índice de Saúde Veicular (0 a 100)**. Cada veículo reúne em um cartão único sua situação documental no e-Frotas, multas SNE/NIC com contagem regressiva, validade da CNH do motorista alocado, histórico de manutenção/abastecimento e custo por quilômetro (TCO).

O gestor não procura problemas em planilhas. A fila de prioridades ordena automaticamente o que vence nas próximas 72 horas com botão de ação direta.

### 3. Motorista resolvendo NIC em dois toques no celular

A maior fonte de prejuízo silencioso em frotas PJ é a multa por Não Identificação de Condutor (NIC), que gera uma multa de 2× o valor da autuação original (somada a ela, 3× no total) quando a empresa perde o prazo ou depende de papel assinado. No aplicativo móvel do SoftHam Frotas 360, assim que o webhook do SERPRO registra uma nova autuação, o motorista alocado recebe uma notificação com foto/local da infração, termo digital e dois botões: assumir a indicação ou abrir contestação com justificativa.

No mesmo aplicativo, o motorista carrega o CRLV-e digital sempre atualizado para fiscalização em rodovia e faz checklists fotográficos rápidos na retirada e devolução do veículo.

### 4. Gatilho Inteligente de Desmobilização

Como o sistema calcula o TCO próprio (manutenção corretiva, sinistros, consumo e paradas), ele identifica automaticamente o ponto de virada em que manter um veículo custa mais do que trocá-lo. Com um clique, o gestor move a placa para a **Esteira de Desmobilização**.

### 5. Desmobilização sem bloqueio estadual (Motor de 27 UFs)

Apenas 11 estados operam o RENAVE Usados em produção (ES, GO, MT, MS, MG, PR, PE, RS, SC, SP e SE), enquanto 3 estão em homologação (BA, PB e RO) e 13 ainda não aderiram. Além disso, a Resolução CONTRAN nº 1.026/2026 restringe o RENAVE a CNPJs com CNAE principal de comércio de veículos (como loja de seminovos própria ou parceira).

O software elimina essa confusão do usuário. O motor interno lê o CNAE do CNPJ vendedor e a UF do veículo e escolhe automaticamente a trilha legal correta:

- **Trilha A (RENAVE via Integrador Parceiro):** aplicada quando há loja/revenda habilitada em uma das 11 UFs ativas, integrando emissão própria de NF-e, dispensa de vistoria física na entrada de estoque (Resolução CONTRAN nº 1.032/2026), checagem de bloqueio de gravame (Circular SENATRAN nº 2/2026) e transferência em minutos.
- **Trilha B (ATPV-e + Assinatura Digital + Comunicado de Venda):** aplicada às demais 16 UFs ou a frotas sem CNPJ revendedor, conduzindo assinatura eletrônica avançada/qualificada (Resolução CONTRAN nº 1.027/2026) e registro digital de venda sem sair do sistema.

## Público-alvo priorizado

1. Transportadoras rodoviárias, distribuidoras, prestadores de serviços de campo e frotas corporativas de 10 a 500 veículos (foco comercial imediato no MVP via e-Frotas, SNE, NIC e TCO).
2. Locadoras e gestoras de frotas com giro frequente de ativos e operação própria de seminovos (expansão de ticket via módulo de desmobilização e conector RENAVE parceiro).
3. Lojas multimarcas e revendas de seminovos que compram lotes de frotas corporativas (uso direto da esteira de estoque RENAVE + NF-e própria + dossiê veicular).

## Arquitetura de monetização (4 pilares independentes)

A política comercial respeita a proibição de venda casada da Resolução CONTRAN nº 1.026/2026 (art. 32 § 3º), separando assinatura de software e tarifas governamentais com total transparência em fatura.

| Pilar | Modelo de cobrança | O que entrega no app |
| --- | --- | --- |
| 1. Assinatura SaaS Frota Ativa | Mensalidade por placa ativa (faixas de R$ 14,90 a R$ 24,90/veículo, piso mínimo por CNPJ) | Monitoramento e-Frotas, CRLV-e automático, alertas SNE 40%, fluxo mobile NIC, cadastro de frota/motoristas, checklists e TCO |
| 2. Add-on Desmobilização & RENAVE | Mensalidade fixa por CNPJ vendedor + taxa operacional transparente por transferência | Motor de 27 UFs, conector agnóstico para integrador RENAVE parceiro, trilha ATPV-e digital e emissão própria de NF-e de ativo/estoque |
| 3. Serviços Transacionais (Pay-per-use) | Cobrança unitária por consumo (sem compromisso fixo) | Dossiê veicular completo (leilão/sinistro/gravame), assinatura digital avançada/qualificada e pagamento em lote de multas SNE/IPVA via PIX |
| 4. Implantação Assistida | Taxa única de setup (onboarding) | Habilitação no Portal Credencia/SERPRO, configuração de certificados A1 no cofre e treinamento da equipe |

## Escopo deliberado do MVP (o que entra e o que fica fora)

Para ganhar tração em 16 semanas sem diluir engenharia, o MVP entra com tudo o que gera caixa e retenção imediata: onboarding e-Frotas, painel Dinheiro na Mesa, CRLV-e, gestão SNE/NIC com app do motorista, cadastro de veículos/motoristas, checklist mobile e TCO essencial.

Ficam deliberadamente fora da Fase 1 a telemetria embarcada via hardware OBD/GPS proprietário (que pode entrar depois via importação de odômetro), a gestão detalhada de sulcos de pneus por eixo e módulos contábeis/folha de pagamento completos. O sistema resolve com excelência o ciclo documental, financeiro de multas, operacional essencial e de desmobilização da frota.

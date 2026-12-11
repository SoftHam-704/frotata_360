# Recado do TyresControl ao gerente do SoftHam Frotas 360 — migração das funções para o Frotas 360

> 10/12/2026. A pedido do Hamilton: "vamos migrar tudo que temos aqui para o novo sistema", e deixar o levantamento nesta pasta para o gerente do Frotas 360 providenciar.
> Este recado descreve o que existe e o que levantei. **Decisões de desenho são do Hamilton**, pelo war game do Frotas 360.
> Sem senha, CNPJ, login ou nome de cliente. "Cliente piloto" é o cliente real do TyresControl.

## 1. Ponto de partida

- **Origem:** TyresControl, em `E:\Sistemas_ia\TyresControl`, em produção em https://tcontrol.softham.com.br.
- **Destino:** SoftHam Frotas 360 (esta pasta).
- **Dados do cliente piloto (contados em 10/12):** nenhum veículo, motorista, pneu, viagem ou abastecimento. Há 2 usuários, 3 grupos de empresas e 1 tanque cadastrado com saldo zero. **Hoje não há dado operacional a transportar; migram as funções.** Isso muda assim que o cliente começar a lançar.
- Há um tenant de demonstração com dados fictícios, bom para teste de aceite (gerador: `backend/scripts/seed-demo.js`; a empilhadeira do demo foi criada depois, fora do gerador).

## 2. Urgente, independe da migração

O `.env` local do TyresControl tem o mesmo host, usuário (`webadmin`) e senha de banco do `.env` do Frotas 360 (comparados por igualdade, sem exibir). O recado do Supervisor de 10/12 diz que essa senha vazou e será trocada. **Na troca, o TyresControl para.** Recomendo que o TyresControl ganhe papel próprio antes, na mesma sessão em que o Frotas 360 ganhar os dele. O `.env` do servidor do TyresControl não foi conferido.

## 3. Conflito com decisão aprovada

O ADR-001 rev. 2 (item 3) e o rascunho de `contexto.md` dizem que o Frotas 360 **não** reimplementa pneus, diesel nem margem de frete. A migração reverte isso. **Rever o ADR-001 e o contexto antes de seguir**, e avisar o war game em andamento.

## 4. Diferenças de arquitetura

| Tema | TyresControl | Frotas 360 |
|---|---|---|
| Separação de cliente | Um schema por cliente no banco `basetyres` | Schema único `frotas`, `empresa_id` + RLS |
| API | Express + `pg`, módulos em `backend/src/modules` | Servidor Node próprio (`apps/api/src/server.ts`) |
| Tela | Next.js (Pages Router), janelas MDI no desktop | Vite + React |
| Dinheiro | `numeric(12,2)` | centavos em `bigint` |
| Identificadores | `uuid` | `TEXT` |
| Login | CNPJ + nome + sobrenome + senha, porteiro `salesmasters_master.empresas` | Mesmo formato, com `frotas.usuarios` |

Consultas e telas precisam ser **reescritas**; o que se aproveita são as regras de negócio e os testes de comportamento.

**A confirmar:** como o `auth-service` do Frotas 360 lê o porteiro (a linha de cada CNPJ aponta hoje para o `basetyres`, e `cnpj` é `UNIQUE` global); o formato de `senha_hash` (no TyresControl é bcrypt, com texto puro ainda aceito para legado). Não executei o Frotas 360 nem os testes dele.

## 5. O que o TyresControl faz (e o que há no Frotas 360)

| Função | No Frotas 360 hoje |
|---|---|
| Veículos, motoristas | Existe, com exigências incompatíveis (seção 7) |
| Usuários e login | Existe |
| Abastecimento | `fuel_logs`: básico, sem origem tanque, sem horímetro |
| Pneus | Só `maintenance_orders` com tipo `PNEUS` |
| Tanque próprio | Não existe |
| Viagens, frete, extrato por placa | Não existe |
| Painel de combustível, grupos de empresas | Não existe |
| Alertas operacionais | Há automação de alertas; regras diferentes |

## 6. Regras de negócio que não podem se perder

**Veículos.** Tipos: `bitrem`, `ls`, `caminhao`, `utilitario`, `empilhad`, `patio`. Cada veículo pode ter grupo (empresa do grupo econômico: separa consumo e acerto, **não** é separação de tenant) e motorista padrão. Empilhadeira não tem placa (usa identificador como `EMP-01`). Composição de eixos: bitrem = cavalo 3 + resto dividido em 2 reboques; LS = cavalo 2 ou 3 + reboque.

**Pneus.** Cadastro, posição por eixo e lado, movimentações (instalação, rodízio, recapagem, perda) em registro imutável. O km do pneu avança sozinho a partir das leituras de hodômetro, com limite de plausibilidade de 1.500 km por dia; **pneu de reboque não avança sozinho**. Leitura inconsistente congela o km. A recapagem zera a contagem de vida pela data do fato.

**Alertas** (avaliados ao consultar, em `backend/src/shared/alertas/`): pneu a 90% e 100% da vida útil; CNH a 30 dias e vencida; consumo abaixo da meta no mês (1 por veículo); tanque abaixo de 20% (só quando o saldo é confiável); teto de 20 com resumo, e o resumo não pode bloquear escalonamento. Meta de consumo padrão 2,6 km/L, configurável.

**Abastecimento e tanque.** Origem tanque próprio ou posto. No tanque: debita o saldo na mesma transação, custo pela média ponderada das compras até a data (sem compra com custo, o valor fica **nulo**, nunca zero), hodômetro opcional, horímetro para empilhadeira. Depois de uma medição do tanque, não se alteram litros nem data de lançamentos anteriores. Excluir ou editar estorna o saldo. Há log das movimentações do tanque.

**Painel de combustível (pedido do dono do cliente piloto).** Filtros de período (padrão 30 dias), empresa e tipo. Gasto; gasto acima do normal (cada veículo contra a própria média anterior ao período, com pelo menos 3 intervalos; mais de 8% pior indica oficina); diferença no tanque (ajustes de medição); dias de diesel restantes (saída dos últimos 30 dias); acerto entre as empresas do grupo; gráfico de 6 meses por veículo (km/L, ou L/h na empilhadeira); lançamentos a conferir (litros acima de 1,6x a mediana, ou dois no mesmo dia); impressão e CSV. Código: `src/components/modules/relatorios/PainelCombustivelContent.tsx`.

**Viagens e extrato.** Origem, destino, km, frete e status. Total de frete ignora canceladas. O extrato por placa atribui o frete pela data de chegada (ou de saída, se não chegou).

**Usuários.** Por decisão do Hamilton (10/12), qualquer usuário logado cria e edita usuários, **por enquanto**. Travas: não desativar a si mesmo, manter um administrador ativo. Sem exclusão. Sessão de 30 dias: desativar não derruba a sessão aberta (pendência conhecida).

**Outros.** Preferências de tela por usuário, relatório semanal de abastecimento, busca global, instalação como app (PWA), recuperação de senha por e-mail. Uso em celular é requisito; tema claro apenas.

## 7. O que trava o cliente piloto no modelo atual do Frotas 360

1. `vehicles`: `renavam`, `uf` e `legal_entity_id` obrigatórios; empilhadeira não tem placa nem RENAVAM. Faltam tipo, eixos, grupo e motorista padrão.
2. `drivers`: `cpf`, número, categoria e validade da CNH obrigatórios; no TyresControl o CPF é opcional.
3. `fuel_logs`: `odometer_km` obrigatório; falta origem (tanque/posto) e horímetro.

## 8. Ordem sugerida

1. Papel de banco próprio para o TyresControl (seção 2).
2. Revisão do ADR-001 e do contexto.
3. Veículos: tipos, empilhadeira, grupos, motorista padrão.
4. Abastecimento, tanque e painel de combustível (é o que o dono pediu).
5. Pneus.
6. Viagens e extrato por placa.
7. Virada do cliente piloto, com o TyresControl no ar até a conferência.

## 9. Decisões que faltam do Hamilton

- O cliente piloto segue no TyresControl até a virada? (recomendo que sim)
- Depois da virada, o TyresControl é desligado ou continua como produto?
- O que fazer com o link que já foi divulgado e o vídeo de apresentação, que citam o TyresControl.

## 10. Onde olhar

| Assunto | Caminho (em `E:\Sistemas_ia\TyresControl`) |
|---|---|
| Regras do projeto | `CLAUDE.md` |
| Tipos de domínio | `src/types/index.ts` |
| Migrations (aplicadas até a 024) | `backend/migrations/` |
| API | `backend/src/modules/`, `backend/src/shared/` |
| Telas | `src/components/modules/`, `src/pages/` |
| War games e ledgers | `docs/war-games/` |
| Manual e contexto para o Corpus | `docs/corpus/` (anterior às entregas de dezembro: desatualizado) |
| Vídeo de apresentação | `Z:\video-explicativo\projects\tyrescontrol-dono\` |

## Anexo A — rotas da API

- `/api/abastecimentos`: GET /;GET /:id;POST /;PUT /:id;DELETE /:id;
- `/api/alertas`: GET /;GET /:id;POST /;PUT /:id/ler;PATCH /:id/ler;DELETE /:id;
- `/api/auth`: POST /login;POST /logout;GET /verify;POST /forgot-password;POST /reset-password;
- `/api/caminhoes`: GET /;GET /:id;GET /:id/extrato;POST /;PUT /:id;DELETE /:id;
- `/api/dashboard`: GET /;
- `/api/grupos`: GET /;POST /;
- `/api/motoristas`: GET /;GET /:id;POST /;PUT /:id;DELETE /:id;
- `/api/movimentacoes_pneu`: GET /;GET /:id;POST /;
- `/api/parametros`: GET /;PUT /:chave;
- `/api/pneus`: GET /;GET /:id;GET /:id/km-sugerido;POST /;PUT /:id;DELETE /:id;
- `/api/preferencias`: GET /;PUT /:chave;DELETE /:chave;DELETE /;
- `/api/tanque`: GET /;GET /movimentacoes;POST /entrada;GET /semana;POST /ajuste;PUT /capacidade;PUT /entrada/:id;DELETE /entrada/:id;
- `/api/usuarios`: GET /;POST /;PUT /:id;
- `/api/viagens`: GET /;GET /:id;POST /;PUT /:id;DELETE /:id;

## Anexo B — tabelas por cliente (NN = obrigatório)

- **abastecimentos**: id uuid NN, viagem_id uuid, caminhao_id uuid NN, data date NN, hora varchar, posto varchar, local varchar, valor_total numeric, litros numeric, preco_litro numeric, km_odometro numeric, numero_nota varchar, forma_pagamento varchar, nome_motorista varchar, observacoes text, criado_em timestamptz NN, criado_por varchar, origem varchar NN, grupo_id uuid, horimetro numeric
- **alertas**: id uuid NN, tipo varchar NN, severidade varchar NN, titulo varchar NN, mensagem text NN, relacionado_id uuid, relacionado_tipo varchar, lido boolean NN, lido_em timestamptz, lido_por varchar, acao_requerida boolean NN, criado_em timestamptz NN, chave varchar, resolvido_em timestamptz
- **caminhoes**: id uuid NN, placa varchar NN, tipo varchar NN, eixos integer, modelo varchar, ano integer, status varchar NN, km_total numeric NN, criado_em timestamptz NN, atualizado_em timestamptz NN, grupo_id uuid, motorista_id uuid
- **grupos_frota**: id uuid NN, nome varchar NN, criado_em timestamptz NN
- **log_movimentacoes_tanque**: id uuid NN, acao varchar NN, movimentacao_id uuid NN, data_movimento date NN, data_nova date, valores_antes jsonb NN, autor varchar, criado_em timestamptz NN
- **motoristas**: id uuid NN, nome varchar NN, cpf varchar, rg varchar, data_nascimento date, telefone varchar, email varchar, endereco_logradouro varchar, endereco_numero varchar, endereco_complemento varchar, endereco_bairro varchar, endereco_cidade varchar, endereco_uf varchar, endereco_cep varchar, cnh_numero varchar, cnh_categoria varchar, cnh_validade date, cnh_emissao date, data_admissao date, matricula varchar, status varchar NN, foto_url varchar, observacoes text, criado_em timestamptz NN, atualizado_em timestamptz NN, criado_por varchar
- **movimentacoes_pneu**: id uuid NN, pneu_id uuid NN, tipo varchar NN, caminhao_id uuid, tipo_veiculo varchar, lado varchar, eixo integer, posicao varchar, km numeric NN, data date NN, motivo varchar, motivo_perda varchar, observacoes text, realizado_por varchar NN, criado_em timestamptz NN
- **movimentacoes_tanque**: id uuid NN, tipo varchar NN, litros numeric NN, data date NN, custo_total numeric, preco_litro numeric, origem varchar NN, abastecimento_id uuid, fornecedor varchar, observacoes text, criado_em timestamptz NN, criado_por varchar
- **parametros**: chave varchar NN, valor jsonb NN
- **pneus**: id uuid NN, numero_sistema varchar NN, numero_fabrica varchar, marca varchar, modelo varchar, fornecedor varchar, data_compra date, valor_compra numeric, condicao varchar NN, data_inicio_uso date, status varchar NN, caminhao_id uuid, posicao_atual varchar, km_atual numeric, vida_util_km numeric, criado_em timestamptz NN, atualizado_em timestamptz NN, criado_por varchar, km_auto_desde date, hodometro_base numeric
- **preferencias_usuario**: usuario_codigo integer NN, chave varchar NN, valor jsonb NN, atualizado_em timestamptz NN
- **recuperacoes_senha**: id uuid NN, usuario_codigo integer NN, token_hash text NN, expira_em timestamptz NN, usado_em timestamptz, criado_em timestamptz NN
- **tanque**: id uuid NN, nome varchar NN, capacidade_litros numeric NN, saldo_litros numeric NN, criado_em timestamptz NN, atualizado_em timestamptz NN
- **user_nomes**: codigo integer NN, nome varchar NN, sobrenome varchar, senha varchar, grupo varchar, imagem bytea, master boolean, gerencia boolean, usuario varchar, ativo boolean, telefone varchar, iniciais varchar, email varchar
- **viagens**: id uuid NN, caminhao_id uuid NN, motorista_id uuid, origem varchar NN, destino varchar NN, data_inicio date NN, data_fim date, km_inicial numeric NN, km_final numeric, valor_frete numeric, status varchar NN, observacoes text, criado_em timestamptz NN, atualizado_em timestamptz NN, criado_por varchar

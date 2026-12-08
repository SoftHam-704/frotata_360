# Ledger de Bloqueios e Mapa de Credenciais — SoftHam Frotas 360 (Fase 1)

> **Regra de ouro para o Hamilton:** **nenhuma credencial externa é necessária agora.** As **Fases 0, 1, 2, 3 e 4** serão construídas e testadas 100% localmente com PostgreSQL + simulador WireMock fiel ao SERPRO. Só vamos pedir as credenciais abaixo na entrada da **Fase 5 (Homologação e Piloto)**.

---

## 1. Mapa de Credenciais (Quando Pedir ao Hamilton)

| ID | Credencial / Acesso | Para quê serve | Fase que precisa | O que fazemos antes (Fases 0–4) | Como será entregue (`PLY-006` §5) |
|---|---|---|---|---|---|
| `CRED-01` | Acesso **SERPRO e-Frotas** (Homologação + Produção: Client ID, Client Secret, Webhook Secret) | Receber multas, SNE e CRLV-e reais das frotas | **Fase 5** | WireMock local fiel ao contrato `packages/efrotas-contract` | Canal opaco (`.env` no servidor, nunca no chat/Git) |
| `CRED-02` | **e-CNPJ A1** de teste/homologação (`.pfx` + senha) | Validar handshake mTLS e upload real no Cofre A1 | **Fase 5** | Certificado autoassinado gerado localmente em teste | Upload direto na tela segura do Cofre A1 em homologação |
| `CRED-03` | Provedor **WhatsApp** (Evolution API da casa ou Meta Cloud API) + **SMTP** | Disparar links Zero-App de indicação NIC para motoristas | **Fase 5** | Adaptador `NotificationPort` em modo mock/log local | Canal opaco (`.env` no servidor) |
| `CRED-04` | Banco **PostgreSQL `basefrotas`** + acesso ao porteiro `salesmasters_master.empresas` em Hostinger/Nuvion | Rodar em produção no padrão schema-per-tenant da casa | **Fase 5** | PostgreSQL local (Docker Compose) + mock do porteiro | Canal opaco (`.env` no servidor) |
| `CRED-05` | Chave **Read-Only do `iris-corpus` (Storin)** | Cutover da IRIS Fase A do modo disco para Storin | **Fase 5+** (não bloqueia Fase 4) | IRIS Fase A sobe em fallback de disco (`mode: "disk"`) conforme `PLY-006` | Pendência no provedor Storin (`Z-11`/`Z-15`) |
| `CRED-06` | **Integradora RENAVE parceira** (API Key + contrato) | Desmobilização RENAVE em UFs ativas | **Fase 2 do Produto** (fora da Fase 1) | Congelado até após pilotos pagos da Fase 1 | Só após Gate de 3–5 pilotos pagantes |

---

## 2. Bloqueios Técnicos / Decisões Pendentes de Baixo Risco

| ID | O que falta | Por que importa | Fase dependente | Suposição temporária | Risco de assumir errado | Pergunta para o Hamilton (quando chegar a hora) |
|---|---|---|---|---|---|---|
| `BLK-01` | Definir se o nome do repositório remoto permanece `frotata_360` ou será renomeado para `frotas_360` | Evitar confusão em scripts de CI/deploy futuros | Fase 0 / Fase 5 | Manter `frotata_360` atual | Baixo (apenas ajuste de URL `origin`) | Quer manter `frotata_360` ou renomear para `frotas_360` no GitHub? |
| `BLK-02` | Aprovação do rascunho `rascunho-corpus-frotas360-contexto.md` para publicação no Corpus oficial | Alimentar a IRIS Global com o conhecimento oficial do Frotas 360 | Fase 4 | Usar o rascunho local dentro do repo para IRIS Fase A | Baixo (revisão rápida) | Posso copiar o `contexto.md` revisado para `T:\IRIS Global\softham-corpus\products\frotas360\`? |
| `BLK-03` | Confirmar qual instância Evolution/WhatsApp da SoftHam será usada no piloto | Evitar contratar ferramenta duplicada | Fase 5 | Implementar adaptador compatível com Evolution API + SMTP | Baixo (porta desacoplada) | Na Fase 5, usamos a Evolution API que a SoftHam já opera? |
| `BLK-04` | Confirmar 3 a 5 clientes piloto da base TyresControl/MeuDFe | Validar economia real medida e fluxo Zero-App com motoristas reais | Fase 5 | Testar com dados sintéticos realistas nas Fases 0–4 | Médio (sem piloto não há evidência `E3`) | Quais 3 a 5 frotas da base convidaremos para o piloto gratuito/assistido? |

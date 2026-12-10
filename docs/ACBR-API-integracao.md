# Integração com a ACBr API

> Escrito em 2026-12-10, a partir da integração em produção no MeuDFe.
> **Este arquivo não contém credenciais, e não deve passar a conter.**

## Credenciais

Preencher no `.env` do **backend** do Frotas 360 (arquivo fora do git):

```env
ACBR_AMBIENTE=homologacao      # homologacao | producao
ACBR_CLIENT_ID=                # produção
ACBR_CLIENT_SECRET=            # produção
ACBR_CLIENT_ID_HOM=            # homologação
ACBR_CLIENT_SECRET_HOM=        # homologação
```

**Onde obter os valores:** no `backend/.env` do MeuDFe, ou no painel da ACBr API. Copiar de arquivo
para arquivo. Não enviar por chat, e-mail ou documento.

Se o painel permitir, o ideal é uma credencial própria do Frotas 360: a compartilhada divide a cota
com o MeuDFe, e a troca do segredo derruba os dois sistemas.

## Endereços

| Uso | URL |
|---|---|
| Autenticação (os dois ambientes) | `https://auth.acbr.api.br/realms/ACBrAPI/protocol/openid-connect/token` |
| API de produção | `https://prod.acbr.api.br` |
| API de homologação | `https://hom.acbr.api.br` |

## Autenticação

OAuth2 `client_credentials`: `POST` na URL de autenticação, corpo `application/x-www-form-urlencoded`
com `grant_type`, `client_id`, `client_secret` e `scope`. A resposta traz `access_token` e
`expires_in` (segundos). As chamadas à API usam `Authorization: Bearer <token>`.

Escopos que o MeuDFe pede:

```
empresa cep cnpj nfe nfce mdfe cte cteos nfcom dce distribuicao-nfe
```

Pedir só os que o Frotas 360 for usar.

## Cuidados (aprendidos no MeuDFe)

- Guardar o token em cache até perto de expirar, **um cache por ambiente**.
- As credenciais ficam só no backend; nunca no frontend nem em log.
- Desenvolver em homologação. Em produção os documentos têm valor fiscal.
- A empresa (CNPJ) precisa estar cadastrada na ACBr antes do envio do certificado e das emissões;
  sem isso a resposta é `EmpresaNotFound` (404).

## Referência

`backend/src/services/acbr.service.ts` no MeuDFe: autenticação, cache e escolha do ambiente.
Documentação da API: https://dev.acbr.api.br

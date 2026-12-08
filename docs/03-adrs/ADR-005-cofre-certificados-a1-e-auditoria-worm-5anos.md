# ADR-005 — Cofre de Certificados A1 (KMS) e Auditoria Imutável de 5 Anos (NTP.br)

- **Status:** Aceita
- **Data:** 2026-12-08

## Contexto

Operações junto ao SERPRO, à SEFAZ (NF-e) e a integradores parceiros dependem de certificados digitais e-CNPJ A1 dos clientes. A Resolução CONTRAN nº 1.026/2026 exige datacenter localizado no Brasil, RTO máximo de 4 horas, bloqueio imediato para e-CNPJ vencido (Art. 30), prevenção de multa gravíssima de R$ 293,47 por irregularidade de registro (CTB art. 330 § 5º) e guarda imutável de logs de auditoria por 5 anos sincronizados com a Hora Legal Brasileira do Observatório Nacional.

## Decisão

1. **Cofre com Envelope Encryption (AES-256-GCM):** nenhum arquivo `.pfx`/`.p12` ou senha de certificado é armazenado em texto claro em banco, disco ou log. Cada certificado recebe uma chave de dados (DEK) única protegida por chave mestra fora do banco (`VAULT_MASTER_KEY_HEX` ou KMS compatível na infraestrutura Hostinger/Nuvion Brasil), cifrando o binário em AES-256-GCM. A descriptografia ocorre somente em memória volátil durante a assinatura ou handshake mTLS.
2. **Bloqueio preventivo de vencimento:** o sistema extrai `valid_from`, `valid_to`, CNPJ titular e thumbprint SHA-256 no upload, dispara alertas em 60, 30, 15, 7 e 1 dia e bloqueia automaticamente operações externas no segundo exato da expiração.
3. **Auditoria imutável (WORM) de 5 anos:** toda ação crítica gera registro na tabela `audit_events` (particionada por ano, sem permissão de `UPDATE` ou `DELETE` para o papel da aplicação), encadeando `prev_hash` + payload em `event_hash` (SHA-256) com timestamp validado contra `a.st1.ntp.br`. Um job diário exporta lotes fechados e assinados para object storage dedicado em território nacional (Hostinger/Nuvion S3-compatível com retenção imutável de 1.830 dias).

## Consequências

- **Positivas:** proteção concreta contra vazamento de chaves fiscais de clientes; evidência forense pronta para auditoria SENATRAN, DETRAN ou LGPD; alinhamento antecipado aos controles ISO/IEC 27001.
- **Compromissos assumidos:** gestão disciplinada de rotação da chave mestra em variáveis de ambiente seguras no servidor Hostinger/Nuvion e alerta operacional caso a deriva do relógio NTP exceda 500 ms.

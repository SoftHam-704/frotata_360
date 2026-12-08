# Infraestrutura e Operações (`infra/`) — SoftHam Frotas 360

A infraestrutura de produção do **SoftHam Frotas 360** foi desenhada para rodar exclusivamente em datacenter localizado no Brasil (**AWS `sa-east-1`, São Paulo**), atendendo à LGPD e às exigências de soberania, continuidade e retenção da Resolução CONTRAN nº 1.026/2026.

## Componentes principais

| Pasta | Finalidade |
| --- | --- |
| `docker/` | Ambiente local de desenvolvimento (`docker-compose.dev.yml`) com PostgreSQL 16, Redis 7, MinIO (S3 local), Mailpit e WireMock simulando SERPRO e-Frotas/RENAVE |
| `terraform/modules/network-vpc/` | VPC privada Multi-AZ em São Paulo, NAT Gateway com IP fixo para whitelisting de integradores RENAVE e WAF |
| `terraform/modules/rds-postgres/` | PostgreSQL 16 Multi-AZ com criptografia em repouso, snapshots automáticos e RTO abaixo de 4 horas |
| `terraform/modules/kms-vault/` | Chaves gerenciadas KMS/HSM para Envelope Encryption dos certificados e-CNPJ A1 dos clientes |
| `terraform/modules/s3-worm-audit/` | Bucket S3 com **Object Lock (Compliance Mode)** configurado para 1.830 dias (5 anos imutáveis) |
| `ci/` | Modelo de pipeline GitHub Actions pronto para ser ativado em `.github/workflows/ci.yml` ao iniciar o repositório Git |

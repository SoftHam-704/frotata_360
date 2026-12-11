# Documentação de API Inicial — Integração com Rastreadores GPS e Telemetria

A integração com rastreadores GPS no **SoftHam Frotas 360** foi desenhada como **Prioridade 3 (camada de aceleração operacional)**, entrando sem bloquear o MVP documental e-Frotas/SNE/NIC, mas já nascendo com contrato agnóstico pronto em [openapi_gps_telemetry_v1.yaml](openapi_gps_telemetry_v1.yaml) e [packages/telemetry-contract/src/index.ts](../../packages/telemetry-contract/src/index.ts).

## Por que a integração nasce agnóstica a hardware

Quase toda empresa com 20 a 500 veículos já possui rastreadores instalados (Suntech, Teltonika, Queclink, Sascar, Autotrac, Cobli, Omnilink ou servidor Traccar próprio). Exigir a troca física de equipamentos criaria barreira comercial imediata.

A arquitetura resolve isso em dois modos complementares que alimentam o **mesmo contrato canônico de ingestão** (`POST /v1/telemetry/ingest/batch`):

1. **Modo A — Webhooks de Plataformas Existentes (Zero troca de hardware):** o cliente configura o envio push de sua plataforma atual para `POST /v1/telemetry/webhooks/{provider}` (`traccar`, `sascar`, `autotrac`, `cobli`, `omnilink` ou `generic`), e um adaptador normaliza o JSON para o modelo interno.
2. **Modo B — Gateway TCP/UDP Desacoplado (Rastreadores Diretos):** quando o cliente opta por apontar rastreadores diretamente para a SoftHam (Suntech ST310/ST4310, Teltonika Codec 8 Extended, Queclink GV55/GV300), um serviço leve de borda (`telemetry-tcp-gateway`, separado da API HTTP principal) decodifica pacotes binários/ASCII, agrupa em lotes de até 500 pontos e envia ao endpoint HTTP `/v1/telemetry/ingest/batch`.

## Como a telemetria amplia o valor dos módulos centrais

| Módulo consumidor | Dado consumido da telemetria | Valor entregue ao cliente |
| --- | --- | --- |
| `operations-tco` | Odômetro automático (`odometerKm`) e horas de ignição | Atualiza o custo por km a cada leitura recebida e dispara manutenção preventiva sem depender de digitação manual |
| `fines-sne-nic` | Posição GNSS, velocidade e crachá RFID no instante da autuação (`corroborate-fine`) | Confirma quem conduzia o veículo no horário exato da multa (prevenção de NIC) e fornece prova técnica para contestação de multas indevidas |
| `demobilization-renave` | Evento `GEOFENCE_ENTER` no pátio de desmobilização | Abre automaticamente tarefa de vistoria fotográfica no app mobile do pátio assim que o veículo estaciona para venda |
| `fleet-core` | Alerta `POWER_DISCONNECT` ou `SOS_PANIC` | Notificação imediata de risco patrimonial ou remoção indevida da bateria/rastreador |

## Segurança, autenticação e controle anti-replay

Toda chamada aos endpoints de ingestão exige três cabeçalhos obrigatórios:

- `X-Frotas360-Api-Key`: chave emitida por tenant com escopo restrito exclusivamente a `telemetry:write`.
- `X-Frotas360-Timestamp`: data/hora UTC em ISO-8601; requisições com diferença superior a 300 segundos em relação ao relógio NTP.br do servidor são rejeitadas com `HTTP 401`.
- `X-Frotas360-Signature`: HMAC-SHA256 em hexadecimal calculado sobre `"{X-Frotas360-Timestamp}.{rawJsonBody}"` usando o segredo de integração do tenant.
- `Idempotency-Key`: identificador único do lote para permitir retentativas sem duplicação.

### Exemplo de requisição `POST /v1/telemetry/ingest/batch`

```json
{
  "provider": "HARDWARE_GATEWAY_TELTONIKA",
  "sentAtUtc": "2026-12-08T19:40:00Z",
  "points": [
    {
      "packetId": "pkt-864291045512345-1733686780",
      "deviceSerial": "864291045512345",
      "plate": "ABC1D23",
      "capturedAtUtc": "2026-12-08T19:39:40Z",
      "latitude": -23.55052,
      "longitude": -46.63331,
      "speedKmh": 64.5,
      "headingDeg": 182,
      "odometerKm": 84210,
      "ignitionOn": true,
      "batteryVolts": 13.8,
      "satellites": 11,
      "eventKind": "POSITION_HEARTBEAT"
    }
  ]
}
```

### Resposta esperada (`HTTP 202 Accepted`)

```json
{
  "batchId": "7d6e35c1-4c95-47d6-8cf2-9401f44b912a",
  "acceptedCount": 1,
  "duplicatedCount": 0,
  "rejectedCount": 0
}
```

## Armazenamento de séries temporais, limites e privacidade LGPD

1. **Desacoplamento de banco:** o endpoint de ingestão grava rapidamente em fila Redis (`telemetry-ingest`) e responde `HTTP 202` em menos de 120 ms. Os workers gravam em lote (`COPY` / multi-row `INSERT`) na tabela `vehicle_telemetry_points` particionada por mês (`RANGE (captured_at_utc)`), atualizando o snapshot leve `vehicles.current_odometer_km` somente quando o odômetro avançar de forma monotônica.
2. **Retenção inteligente de custo:** pontos detalhados (a cada 30–60s) ficam quentes no PostgreSQL por 180 dias; após esse período, resumos diários de distância/viagens ficam no banco por 5 anos e os pontos brutos compactados em Parquet seguem para S3 em `sa-east-1`.
3. **Rate limits iniciais por tenant:** 120 requisições por minuto no endpoint de lote (até 60.000 pontos/min por tenant — suficiente para uma frota de 30.000 veículos transmitindo a cada 30 segundos).
4. **Privacidade LGPD para motoristas:** veículos de uso misto podem habilitar a política de janela comercial (`work_hours_privacy_mask`), ocultando coordenadas exatas em tela fora do expediente enquanto preservam a integridade da quilometragem para TCO e alertas de segurança patrimonial (`POWER_DISCONNECT`).

## Próximos passos de implementação (Fase 2 / Fase 3)

1. Adicionar as tabelas `telemetry_devices`, `telemetry_device_bindings`, `telemetry_geofences` e `vehicle_telemetry_points` (particionada mensalmente com RLS) na migração `002_telemetry_gps.sql`.
2. Implementar primeiro o adaptador de webhook **Traccar / Generic** (custo zero de licença e compatível com mais de 200 protocolos de rastreadores do mercado) antes de manter um servidor TCP proprietário.
3. Expor o endpoint `GET /v1/telemetry/vehicles/{vehicleId}/corroborate-fine` dentro da tela de multas SNE/NIC no portal web.

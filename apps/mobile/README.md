# Aplicativo Móvel (`apps/mobile`) — SoftHam Frotas 360

Aplicativo único offline-first planejado em **React Native + Expo (TypeScript)** para iOS e Android, atendendo dois perfis operacionais distintos por autenticação RBAC.

## Perfis embarcados

1. **Perfil Motorista (`src/app/(motorista)/`):**
   - Acesso rápido ao **CRLV-e digital** da placa alocada, disponível inclusive sem sinal de internet para fiscalização em rodovia.
   - Notificação imediata de autuação SNE/RENAINF com **aceite ou contestação digital de indicação de condutor (NIC)** em dois toques.
   - Checklist diário de viagem, registro de abastecimento e abertura rápida de avaria ou sinistro com foto.

2. **Perfil Pátio e Vistoriador (`src/app/(patio)/`):**
   - Vistoria fotográfica guiada de pré-desmobilização com marcação de avarias, geotag e carimbo de data/hora sincronizado.
   - Leitura rápida de placa, chassi e QR Code do CRLV-e para montar o dossiê digital de venda (aproveitando a dispensa de vistoria física na entrada de estoque RENAVE da Resolução CONTRAN nº 1.032/2026).
   - Fila offline (`src/offline/`) que persiste fotos e formulários em SQLite local e sincroniza automaticamente ao recuperar conectividade.

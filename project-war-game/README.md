# Project War Game — SoftHam Frotas 360 (Fase 1)

Este diretório segue a metodologia oficial da casa (`T:\IRIS Global\estudos\war-game-pa-chat\06-ORDEM-war-game-v2-completa.md`): **planejar duas vezes, simular todas as falhas antes de codar, e executar fase por fase com critério de saída e aborto**.

## Estrutura

```text
project-war-game/
  README.md                  # Este índice e regras de versionamento
  ledger.md                  # Bloqueios abertos e mapa exato de credenciais (quando pedir ao Hamilton)
  success.md                 # Critérios de qualidade do War Game e Definition of Done por fase
  war-games/
    war-game-v1.md           # Plano mestre executável da Fase 1 (Multas & Compliance da Frota)
```

## Versões posteriores

| Versão | Tema | Arquivos |
|---|---|---|
| v2 (2026-12-09) | Perfil duplo `FROTA` + `GARAGEM_RENAVE` | `war-games/war-game-v2-dual-profile-renave.md`, `ledger-v2-renave.md`, `success-v2-renave.md`, `visual-war-game-v2.html` |
| v3 (2026-12-09) | Cadastro da empresa e seletor de nicho de mercado | `RELATORIO-GERENTE-v3.md` (ler primeiro), `war-games/war-game-v3-cadastro-empresa-e-nichos.md`, `ledger-v3-nichos.md`, `success-v3-nichos.md`, `visual-war-game-v3.html` |

O v3 parte do código como está e não refaz o v2. Aguarda aprovação das decisões `D-13` a `D-24` antes de qualquer execução.

## Regras de Versionamento

1. **Nunca sobrescrever uma versão boa.** Qualquer revisão futura relevante deve criar `war-game-v2.md`, `war-game-v3-approved.md`, etc.
2. **Nenhuma fase avança sem cumprir 100% dos seus Critérios de Saída** e sem o "pode" do Hamilton para checkpoints críticos (commit, deploy, cutover).
3. **Se a execução travar:** consultar `war-games/war-game-v1.md` (Tabela Mestra de Riscos) e `ledger.md` antes de improvisar.

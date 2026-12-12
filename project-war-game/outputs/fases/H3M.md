# H3-M — migration 016 (2026-12-12)

- Spec: specs/H3M-spec-migration-016.md; revisor: APTO, F1-F7 incorporados (commit c9b6511; suite 577/577, tsc api 0).
- Ensaio (--rehearse --expect-pending 016): 5/5 operacoes com retrato, divergencias 0, autoteste OK; desfeito.
- Aplicada com o "pode aplicar" da direcao (--up --expect-pending 016); mesmas duas NOTICEs; 0 pendentes.
- Conferencia posterior (somente leitura, conexao da estacao = webadmin): frotas_app sem UPDATE/DELETE/TRUNCATE na fila (SELECT/INSERT sim); RLS FORCE nas duas tabelas; 4 colunas de retrato NOT NULL; gatilho ativo; 5 operacoes, 0 sem retrato, 0 sobra do autoteste. /health ok.
- Pendente: repetir a D.7 depois da primeira operacao real feita pela tela (ops = 6, divergencia 0).

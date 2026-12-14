# Na sessão na nuvem, o PostgreSQL de teste não pode morar no scratchpad

- **Data:** 2026-12-01
- **Módulo:** _shared
- **Spec relacionada:** PLAT-02
- **Tipo:** ambiente

## Contexto

Para os testes de integração, o agente sobe um PostgreSQL local (`initdb` + `pg_ctl`, com o usuário `postgres`). Com a pasta de dados dentro do scratchpad, o servidor caía no meio dos testes com `PANIC: could not open file .../pg_control: Permission denied`.

## Aprendizado

As permissões das pastas do scratchpad voltam a ser só do `root` de tempos em tempos. O processo do PostgreSQL (usuário `postgres`) perde o acesso aos próprios arquivos e para. Parece erro do teste ("Connection terminated unexpectedly"), mas é o servidor que morreu.

## Como aplicar

Crie o banco de teste na pasta do usuário `postgres`:
`su postgres -c "initdb -D /var/lib/postgresql/teste-api/data -A trust -U postgres"` e suba com `pg_ctl ... -o '-p 5433 -k /tmp'`. Use `TESTE_DATABASE_URL=postgresql://postgres@localhost:5433/postgres`.

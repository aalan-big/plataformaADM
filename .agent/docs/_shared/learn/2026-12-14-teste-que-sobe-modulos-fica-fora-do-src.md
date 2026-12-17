# Teste que sobe vários módulos não pode ficar em `src/plataforma/`: use `apps/api/testes/`

- **Data:** 2026-12-14
- **Módulo:** _shared
- **Spec relacionada:** FIS-09
- **Tipo:** armadilha

## Contexto
A FIS-09 mandava criar o teste de conformidade das rotas do ERP em `plataforma/seguranca/testes/`, subindo `BackupModule` e `FiscalModule`.

## Aprendizado
A regra `plataforma-nao-conhece-modulos` do dependency-cruiser vale para **qualquer** arquivo de `src/plataforma/`, testes inclusive: o `npm run fronteiras` falha. A pasta `apps/api/testes/` fica fora do `src/` (que o dependency-cruiser lê) e é do projeto `integracao` do Vitest, que sobe um PostgreSQL descartável mesmo para um teste que não usa banco. Troque as portas de banco, R2 e NotaBig por `{}` com `overrideProvider`: o teste só **lista** as rotas.

## Como aplicar
Teste que precisa importar mais de um módulo (conformidade, app inteiro) vai em `apps/api/testes/`, com `TESTE_DATABASE_URL` definido. Não abra exceção na regra de fronteira.

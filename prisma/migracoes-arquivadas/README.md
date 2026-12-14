# Migrações arquivadas (não são aplicadas)

Estas duas migrações ficavam em `prisma/migrations/` e estão aqui **só como registro**, com o conteúdo intacto.

Elas não se sustentavam sozinhas: a primeira só criava a tabela `usuarios`, e a segunda alterava `clientes`, que nenhuma migração criava (o banco de produção era atualizado por `prisma db push`). Com elas na pasta, o `prisma migrate deploy` falhava em qualquer banco novo, e o Prisma não conseguia gerar migrações.

Desde a PLAT-10 (2026-12-01), o histórico começa na migração de base `prisma/migrations/*_base_schema_atual/`, que cria o schema inteiro. A decisão de arquivar, e não manter, é a [ADR-006](../../.agent/docs/_arquitetura/adr/ADR-006-MIGRACOES-ANTIGAS-ARQUIVADAS.md), aprovada pelo usuário.

No banco de produção, as duas continuam registradas na tabela `_prisma_migrations`. Isso não atrapalha: o Prisma só aplica o que está em `prisma/migrations/` e ainda não foi aplicado.

**Não mova estes arquivos de volta** para `prisma/migrations/`.

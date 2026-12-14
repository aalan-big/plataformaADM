# ADR-006 — As duas migrações antigas do legado são arquivadas, e o histórico recomeça numa base única

- **Status:** Aceita em 2026-12-01 (decisão do usuário na PLAT-10)
- **Módulos afetados:** legado (`prisma/`), `plataforma`

## 1. Contexto

O `AGENT.md` §6.3 proíbe editar ou apagar migração já commitada, e o [acordo da plataforma](../../plataforma/ACORDO.md) D-26 previa manter as duas migrações antigas de `prisma/migrations/` e criar a base **por cima** delas.

Na implementação (PLAT-10), verificou-se que as duas não se sustentam: a primeira só cria `usuarios` e a segunda altera `clientes`, que nenhuma migração cria. Com elas na pasta, o `prisma migrate deploy` falha em qualquer banco novo e o `prisma migrate diff --from-migrations` (que o Prisma usa para gerar migrações) também falha.

## 2. Decisão

- As duas pastas vão, **com o conteúdo intacto** (`git mv`), para `prisma/migracoes-arquivadas/`, com um README explicando. Elas não são aplicadas.
- O histórico recomeça em `prisma/migrations/20261201230000_base_schema_atual/`, gerada do vazio até o `schema.prisma` atual.
- Em produção, a base é só marcada como aplicada (`docs/migracao-de-base-legado.md`). As duas antigas continuam registradas na tabela `_prisma_migrations` e não atrapalham (verificado numa produção simulada: `migrate status` "up to date", `migrate deploy` sem pendência).
- É uma exceção **única** à regra do §6.3. A regra continua valendo para toda migração a partir da base.

## 3. Alternativas consideradas

| Alternativa | Por que foi descartada |
|-------------|------------------------|
| Manter as antigas e criar a base por cima (D-26) | Não funciona: o Prisma não consegue reaplicar as antigas |
| Manter as antigas e inserir uma migração com data anterior à segunda | Respeita a regra ao pé da letra, mas a ordem das migrações fica confusa para quem lê |
| Apagar as antigas | Funciona igual, mas tira os arquivos da árvore; arquivar deixa o registro visível |

## 4. Consequências

- **Aceitas:** a pasta `prisma/migrations/` passa a ter um histórico que funciona do zero (CI, homologação, VPS nova).
- **Efeitos:** nota no acordo da plataforma (D-26), na regra do `AGENT.md` §6.3 e na skill `migration` §3.

## 5. Como reverter

Mover as pastas de volta não é recomendado (volta a quebrar o `migrate deploy`). Se o time quiser outro caminho, uma nova ADR substitui esta antes de o roteiro de produção ser executado.

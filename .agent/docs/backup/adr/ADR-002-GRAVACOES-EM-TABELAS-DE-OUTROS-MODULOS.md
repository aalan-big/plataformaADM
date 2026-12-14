# ADR-002 — Durante a transição, o backup grava em duas tabelas de outros módulos

- **Status:** Aceita em 2026-12-01
- **Módulos afetados:** `backup`, `licenca` (fase 5), `auditoria`

## 1. Contexto

A regra [`backend-architecture`](../../../rules/backend-architecture.md) §4.4 diz que o sistema novo só grava em tabela do `public` no **módulo dono** daquela tabela.

O backup do legado, que o módulo novo precisa reproduzir sem mudar o contrato com o ERP ([acordo](../ACORDO.md) D-09 e D-10), faz duas gravações em tabelas que **não** são dele:

1. **`licencas.hwidServidor`** (dona: `licenca`). LIC-05: quando a licença ainda não tem servidor registrado, a primeira máquina que chama uma rota de backup vira o servidor. A gravação é condicional ("só se estiver vazio") e resolve a corrida entre duas chamadas (acordo F12).
2. **`logs`** (dona: `auditoria`). O download de um backup pelo suporte é registrado com usuário, IP e licença (acordo F8).

Nenhum dos dois donos existe ainda no sistema novo (`licenca` é a fase 5; `auditoria` não tem fase própria).

## 2. Decisão

- As duas gravações ficam em **adaptadores** de `modulos/backup/infra/legado/`, atrás de portas da aplicação do backup:
  - `LicencasDoBackup.assumirServidorSeVazio(licencaId, hwid)`: um `UPDATE ... WHERE hwidServidor IS NULL OR hwidServidor = ''` num passo só, seguido da leitura do valor gravado (igual ao legado);
  - `RegistroDeAuditoria.registrar(...)`: um `INSERT` em `logs` com os mesmos campos do `registrarLog` do legado.
- Cada adaptador leva um comentário de cabeçalho apontando para esta ADR e para o módulo que vai substituí-lo.
- Quando o dono migrar, o adaptador é trocado pela chamada ao `index.ts` dele (`licenca`) ou por um evento (`auditoria`, que só escuta). A regra de negócio do backup não muda.
- Nenhuma outra gravação fora de `public.backups` é permitida no módulo sem nova ADR.

## 3. Alternativas consideradas

| Alternativa | Por que foi descartada |
|-------------|------------------------|
| Não gravar o servidor e recusar licença sem servidor | Muda a resposta para lojas com licença antiga: o ERP antigo deixaria de fazer backup (quebra o contrato) |
| Não registrar o download do suporte | Perde a trilha de quem baixou o banco de um cliente, que o legado garante |
| Antecipar `licenca` e `auditoria` | Inverte a ordem do plano: `licenca` é o módulo de maior risco depois de cobrança |
| Publicar um evento e deixar o legado gravar | O legado não escuta eventos; criar isso nele seria funcionalidade nova no legado congelado |

## 4. Consequências

- **Aceitas:** duas exceções temporárias à regra §4.4, com dono e data para acabar (fase 5 e migração da auditoria). O dependency-cruiser não enxerga SQL; a exceção é controlada pela revisão de código e pelos testes de integração dos dois adaptadores.
- **Efeitos em outros módulos:** a série da `licenca` (fase 5) precisa expor `assumirServidorSeVazio` (ou equivalente) no `index.ts`; a migração da `auditoria` precisa de um evento para o download do suporte.

## 5. Como reverter

Remover os dois adaptadores e as gravações. Isso só é possível sem quebrar o ERP depois que o dono da tabela assumir a regra (fase 5 para o servidor) ou se o time aceitar perder a trilha de auditoria do download.

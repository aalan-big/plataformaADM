# Backup 03 — Infraestrutura e rotas `/v2`

| Campo        | Valor |
|--------------|-------|
| Status       | Concluída (2026-12-01) |
| Lugar        | Sistema novo (`apps/api/src/modulos/backup/`) |
| Fase         | 1 · Backup |
| Dependências | SPEC-02; PLAT-02, PLAT-03, PLAT-04 |
| Bloqueia     | SPEC-04, SPEC-05 |
| Referência   | [acordo](../../../docs/backup/ACORDO.md) D-03 a D-07, D-12 a D-15, §4.1; [ADR-002](../../../docs/backup/adr/ADR-002-GRAVACOES-EM-TABELAS-DE-OUTROS-MODULOS.md); `common/storage/storage.service.ts`; `packages/database/src/repositories/backup.repository.ts` |

> **Revisão 1 (2026-12-01) — implementação:** sem mudança de contrato; os pontos abaixo ficam registrados.
> - **Datas em UTC:** o SQL dos adaptadores converte toda data com `AT TIME ZONE 'UTC'` (gravação e leitura). O Prisma do legado guarda `DateTime` como `timestamp` sem fuso, em UTC, e o `pg` usaria o fuso do processo (3 h de erro numa VPS em São Paulo). Coberto pelo teste 1b do repositório; aprendizado em `docs/_shared/learn/2026-12-01-datas-do-prisma-no-pg-sem-fuso.md`.
> - **`ciclosSuperados`** virou uma consulta só (com `ROW_NUMBER`), com a mesma regra do `findCiclosSuperados` do legado.
> - **Dependências:** `@aws-sdk/client-s3` e `@aws-sdk/s3-request-presigner` 3.1095.0, já presentes no lockfile pelo legado: nenhuma versão mudou.
> - **`ArmazenamentoR2`** recebe a criação do cliente S3 por parâmetro (os testes simulam o `send`; a assinatura de URL é a real).
> - **Fora da lista:** `aplicacao/index.ts` (o `index.ts` do módulo exporta de `./aplicacao`), `testes/apoio-sql.ts` (semeia cliente, plano e licença), `package-lock.json` (2 linhas da declaração do workspace).
> - **OpenAPI:** `POST /v2/erp/backups/envios` documenta as respostas `201` e `200`; os tipos de saída também saem pelo `index.ts` para a SPEC-05.

## 1. Objetivo

Ligar os casos de uso da SPEC-02 ao mundo real: SQL sobre as tabelas do `public` (por adaptadores em `infra/legado/`), o bucket R2 e as 7 rotas `/v2` documentadas no OpenAPI.

## 2. Escopo

**Dentro:** os 3 adaptadores SQL; o adaptador do R2; o relógio; o guard `MaquinaNaoRevogadaGuard`; os 2 controllers `/v2` e os schemas Zod; `backup.module.ts` e `index.ts`; testes de integração com PostgreSQL e de rota.

**Fora:** tarefas no agendador (SPEC-04); rotas antigas (SPEC-05).

## 3. Arquivos afetados

| Arquivo (em `apps/api/src/modulos/backup/`) | Ação | O quê |
|---------|------|-------|
| `infra/legado/backup-repositorio-sql.ts` | criar | `BackupRepositorio` sobre `public.backups` |
| `infra/legado/licencas-do-backup-sql.ts` | criar | `LicencasDoBackup` sobre `licencas`, `licencas_hwids_revogados`, `clientes`, `clientes_pf`, `clientes_pj`, `planos` |
| `infra/legado/registro-de-auditoria-sql.ts` | criar | `RegistroDeAuditoria` sobre `logs` (ADR-002) |
| `infra/armazenamento-r2.ts` | criar | `ArmazenamentoNaNuvem` com o SDK S3 |
| `infra/relogio-do-sistema.ts` | criar | `Relogio` com `new Date()` |
| `http/maquina-nao-revogada.guard.ts` | criar | Chama `ConferirMaquina` |
| `http/esquemas.ts` | criar | Zod de entrada e saída do `/v2` |
| `http/erp-backups.controller.ts` | criar | `/v2/erp/backups` |
| `http/backups.controller.ts` | criar | `/v2/backups` |
| `backup.module.ts` | criar | Liga portas a implementações |
| `index.ts` | criar | API pública (§6.6) |
| `apps/api/src/app.module.ts` | alterar | Importa `BackupModule` |
| `apps/api/package.json` | alterar | `@aws-sdk/client-s3` e `@aws-sdk/s3-request-presigner` 3.1095.0 |
| `apps/api/openapi.json` | regenerar | 7 rotas |
| `testes/*.integracao.test.ts`, `testes/rotas-v2.test.ts` | criar | §10 |
| `docs/erp-portas-de-entrada-backup.md` (raiz) | alterar | Seção "Rotas `/v2`" com as 7 rotas, sem mudar o texto das antigas |

## 4. Contrato da API

Todas as respostas em `{ data }` e erros em `{ erro }` (PLAT-03). Rotas do ERP com `@RotaDoErp()` (token + `X-ERP-Versao`) e `MaquinaNaoRevogadaGuard`; rotas do painel com `@RotaDoAdmin()`.

### 4.1. `GET /v2/erp/backups/status` → 200

`data` = o mesmo objeto do `/erp/backup/status` (11 campos, SPEC-02 §6.7). Erros: 401, 403 (`BACKUP_HWID_AUSENTE`, `BACKUP_MAQUINA_REVOGADA`), 404 `BACKUP_LICENCA_NAO_ENCONTRADA`.

### 4.2. `POST /v2/erp/backups/envios` → 201 (`ENVIAR`) ou 200 (`PULAR`, `AGUARDANDO_OUTRO_TERMINAL`)

Corpo (sem `hwid`, acordo D-13):

```json
{ "tipo": "full", "ciclo": "2026-11-30", "tamanhoBytes": 31457280, "codigoConteudo": "<64 hex>", "origem": "AUTOMATICO" }
```

`data` = o mesmo objeto do `url-upload`. Erros: 401, 403, 404, 409, 422 `ENTRADA_INVALIDA`, 429 `BACKUP_LIMITE_DIARIO`, 503 `BACKUP_NAO_CONFIGURADO`.

### 4.3. `POST /v2/erp/backups/envios/{uploadId}/confirmar` → 200

Corpo: `{ "ok": true }` ou `{ "ok": false, "erro": "texto até 500 caracteres" }`. `uploadId` UUID na URL (`422` se não for). `data` = `{ confirmado, uploadId, tamanhoBytes, confirmadoEm }` ou `{ confirmado: false, motivo }`.

### 4.4. `POST /v2/erp/backups/restauracoes` → 200

Corpo: `{ "ciclo": "2026-11-23" }` ou `{}` (ciclo corrente). `data` = o mesmo objeto do `url-download` do ERP.

### 4.5. `GET /v2/backups` → 200 · `GET /v2/backups/{licencaId}/eventos` → 200 · `POST /v2/backups/{licencaId}/downloads` → 201

Mesmos objetos das rotas do painel antigo. O download recebe `{ "ciclo"?: "AAAA-MM-DD", "sequencia"?: inteiro >= 0 }`. Erros com código: `BACKUP_LICENCA_NAO_ENCONTRADA`, `BACKUP_ELO_NAO_ENCONTRADO`, `BACKUP_INEXISTENTE` (404) e `BACKUP_NAO_CONFIGURADO` (503). `licencaId` UUID (`422` se não for).

## 5. Dados e eventos

Leitura e escrita em `public.backups` (dono, acordo D-03). Leitura em `licencas`, `licencas_hwids_revogados`, `clientes`, `clientes_pf`, `clientes_pj`, `planos` (acordo D-05). Escrita em `licencas."hwidServidor"` e `logs` (ADR-002). Nenhuma tabela criada ou alterada.

## 6. Especificação técnica

### 6.1. SQL sobre `public.backups`

Nomes de coluna do Prisma são `camelCase` e precisam de aspas no SQL (`"licencaId"`). Os enums do Prisma são tipos do PostgreSQL (`"TipoBackup"`, `"StatusBackup"`).

```ts
// Exemplo comentado: o envio pendente (o lock entre as máquinas da loja).
async envioPendenteDesde(licencaId: string, desde: Date) {
  const linhas = await this.banco.consultar<LinhaBackup>(
    `SELECT * FROM public.backups
      WHERE "licencaId" = $1 AND status = 'EMITIDO' AND "emitidoEm" >= $2
      ORDER BY "emitidoEm" DESC
      LIMIT 1`,
    [licencaId, desde],          // valores sempre como parâmetro, nunca colados no texto do SQL
  )
  return linhas[0] ? paraRegistro(linhas[0]) : null   // converte a linha do banco no tipo do domínio
}
```

- `criar`: o `id` é gerado com `crypto.randomUUID()` (no legado o Prisma gera no cliente; a coluna não tem padrão no banco) e `emitidoEm` vem do relógio. Os enums vão com *cast*: `$5::"TipoBackup"`.
- Cada método reproduz a consulta do repositório do legado com o mesmo filtro e a mesma ordem (ex.: `proximaSequencia` = `MAX(sequencia)` com `status <> 'FALHOU'`, + 1; `ultimoFullConfirmadoOuRemovido` = `status IN ('CONFIRMADO','REMOVIDO')`).
- `paraOPainel`: três consultas (o full mais recente por licença com `DISTINCT ON ("licencaId")`; os fragmentos confirmados por ciclo e sequência; a contagem de `FALHOU` desde a data por licença).
- `ciclosSuperados`: mesma regra de `findCiclosSuperados` (só ciclos anteriores ao do full confirmado mais recente da licença, menos os `manter` mais novos).

### 6.2. SQL das licenças (`licencas-do-backup-sql.ts`)

```sql
-- porId: a situação da licença e o nome do cliente, numa consulta só.
SELECT l.id, l."clienteId", l.status, l."isTrial", l."dataVencimento", l."hwidServidor",
       c.email, pf."nomeCompleto", pj."razaoSocial"
  FROM public.licencas l
  JOIN public.clientes c      ON c.id = l."clienteId"
  LEFT JOIN public.clientes_pf pf ON pf."clienteId" = c.id
  LEFT JOIN public.clientes_pj pj ON pj."clienteId" = c.id
 WHERE l.id = $1
```

```sql
-- assumirServidorSeVazio (ADR-002): grava SÓ se estiver vazio, num passo só.
-- Se duas máquinas chegarem juntas, o banco deixa só a primeira gravar.
UPDATE public.licencas SET "hwidServidor" = $2
 WHERE id = $1 AND ("hwidServidor" IS NULL OR "hwidServidor" = '');
SELECT "hwidServidor" FROM public.licencas WHERE id = $1;
```

`nomeCliente` = `nomeCompleto ?? razaoSocial ?? email`, como o legado. `paraOPainel` traz também `nomeDispositivo`, `criadoEm` (ordem) e `planos.nome`. A coluna `hwidServidor` e a tabela `licencas_hwids_revogados` já existem no `schema.prisma` do `main`.

### 6.3. Auditoria (`registro-de-auditoria-sql.ts`)

`INSERT INTO public.logs (id, "dataHora", "usuarioId", acao, "entidadeNome", "entidadeId", descricao, "ipAddress") VALUES (...)` com `id` gerado e `dataHora` do relógio. Falha no `INSERT` é registrada no log e **não** impede o download, como o `registrarLog` do legado (que engole o erro).

### 6.4. R2 (`armazenamento-r2.ts`)

Porte do `StorageService` do legado para a porta, com a configuração vinda de `Configuracao` (PLAT-01):

- `gerarUrlDeEnvio`: `PutObjectCommand` com `ContentLength` e `ContentType: application/zip`, assinado com `signableHeaders: new Set(['content-length'])` e validade `TTL_ENVIO_SEGUNDOS` (o tamanho entra na assinatura: o ERP não consegue mandar mais que o autorizado).
- `gerarUrlDeDownload`: `GetObjectCommand` com `ResponseContentDisposition` quando há nome, validade `TTL_DOWNLOAD_SEGUNDOS`.
- `conferirObjeto`: `HeadObject`; `NotFound`/`NoSuchKey` → `null`.
- `listarPastas`, `removerChaves` (lotes de 1000), `removerPrefixo` com `simular`.
- `forcePathStyle` e o aviso de endpoint com caminho, como no legado.
- `configurado` = bucket, chave e segredo definidos. O cliente S3 é criado só no primeiro uso.

### 6.5. Guard e controllers

```ts
// Guard do próprio módulo: roda DEPOIS do guard global (que já validou o token)
// e ANTES do pipe de validação, como o guard do legado com a LIC-05.
@Injectable()
export class MaquinaNaoRevogadaGuard implements CanActivate {
  constructor(private readonly conferirMaquina: ConferirMaquina) {}

  async canActivate(contexto: ExecutionContext): Promise<boolean> {
    const req = contexto.switchToHttp().getRequest<Request>()
    // req.erp foi preenchido pelo guard global (PLAT-04). Revogada → lança LICENCA_HWID_REVOGADO (401).
    await this.conferirMaquina.executar({ licencaId: req.erp!.licencaId, hwid: req.erp!.hwid })
    return true
  }
}
```

```ts
@Controller('v2/erp/backups')
@UseGuards(MaquinaNaoRevogadaGuard)
export class ErpBackupsController {
  constructor(private readonly solicitarEnvio: SolicitarEnvio /* , ...os outros casos de uso */) {}

  @Post('envios')
  @RotaDoErp()                                         // token RS256 + X-ERP-Versao (PLAT-04)
  @ZodResponse({ type: RespostaDoEnvioDto })           // vira documentação no OpenAPI
  async pedirEnvio(@Req() req: Request, @Body() corpo: PedidoDeEnvioDto, @Res({ passthrough: true }) res: Response) {
    // O pipe global já validou o corpo. O hwid vem do TOKEN, nunca do corpo (acordo D-13).
    const resposta = await this.solicitarEnvio.executar({ licencaId: req.erp!.licencaId, hwidDoToken: req.erp!.hwid, ...corpo })
    // 201 só quando um envio foi criado (acordo P-01); PULAR e AGUARDANDO são 200.
    res.status(resposta.acao === 'ENVIAR' ? 201 : 200)
    return resposta                                    // a plataforma embrulha em { data }
  }
}
```

- O IP do download do suporte é `req.ip` (com `trust proxy` da PLAT-04 ele já é o IP real).
- Os schemas de `http/esquemas.ts` repetem as regras do legado (`packages/schemas/src/backup`): tamanho entre 1024 e 5 GiB, `codigoConteudo` SHA-256 em hex, ciclo `AAAA-MM-DD` com a mesma regex, `origem` com padrão `AUTOMATICO`, mensagens escritas iguais às do legado.

### 6.6. Módulo e `index.ts`

`backup.module.ts` registra cada porta com um *token* e cada caso de uso por `useFactory`, passando as portas e `OpcoesDoBackup` (`{ limiteDiario: config.BACKUP_LIMITE_DIARIO }`).

```ts
// index.ts — a porta da frente do módulo. Só o que outros módulos (e o legado-erp) podem usar.
export { BackupModule } from './backup.module'
// Casos de uso que o legado-erp chama para atender as rotas antigas (SPEC-05).
export { ConsultarStatus, SolicitarEnvio, ConfirmarEnvio, SolicitarRestauracao,
         MontarPainel, ListarEventos, BaixarPeloSuporte } from './aplicacao'
export { MaquinaNaoRevogadaGuard } from './http/maquina-nao-revogada.guard'
```

Entidades, portas, repositórios e controllers **não** saem pelo `index.ts`.

## 7. Decisões desta spec

1. A junção das tabelas de licença e cliente fica num adaptador só (`licencas-do-backup-sql.ts`), que some na fase 5 (acordo D-05).
2. `id` das linhas gerado no código (§6.1), porque o banco não tem padrão para ele.
3. O guard da revogação é do módulo e é exportado para o `legado-erp` (SPEC-05).

## 8. Ajustes em outras specs

Nenhum.

## 9. Critérios de aceite

- [x] As 7 rotas `/v2` respondem conforme o §4, com `{ data }` e `{ erro }`
- [x] `openapi.json` tem as 7 rotas com corpo e resposta
- [x] Nenhum SQL monta texto com valor do usuário (só parâmetros `$n`)
- [x] Os testes de integração rodam contra o banco descartável com o schema do legado
- [x] `npm run fronteiras` passa (o `aplicacao/` não importa `infra/`; `infra/legado/` só usa `BancoDeDados`)
- [x] `docs/erp-portas-de-entrada-backup.md` lista as rotas `/v2` sem mudar o texto das antigas

## 10. Casos de teste

### 10.1. `testes/backup-repositorio-sql.integracao.test.ts`

Um caso por método da porta, com linhas semeadas em `public.backups`: (1) `criar` grava com enum certo e `id` UUID; (2) `contarEnviosDesde` ignora `FALHOU`; (3) `proximaSequencia` ignora `FALHOU`; (4) `correnteDoCiclo` ordena por sequência e exclui `REMOVIDO`; (5) `envioPendenteDesde` respeita a janela; (6) `ciclosSuperados` com 3 ciclos e `manter = 1` devolve só o mais velho; (7) `ultimoConfirmadoAntesDe` devolve um por licença; (8) `podarEventosAntesDe` apaga só os antigos.

### 10.2. `testes/licencas-do-backup-sql.integracao.test.ts`

1. `porId` de PF e de PJ → `nomeCliente` certo; inexistente → `null`.
2. `hwidRevogado` verdadeiro e falso.
3. `assumirServidorSeVazio` com servidor `null`, com `''` e com valor (não troca).
4. Duas chamadas simultâneas de `assumirServidorSeVazio` com hwids diferentes → as duas devolvem o **mesmo** hwid.

### 10.3. `testes/registro-de-auditoria-sql.integracao.test.ts`

1. Grava a linha com os campos; 2. falha do banco não lança para quem chamou.

### 10.4. `testes/armazenamento-r2.test.ts` (cliente S3 simulado)

1. A URL de envio assina `content-length`; 2. `HeadObject` com `NotFound` → `null`; 3. `removerChaves` com 2500 chaves → 3 lotes; 4. `removerPrefixo` com `simular` não chama `DeleteObjects`; 5. sem bucket → `configurado: false`.

### 10.5. `testes/rotas-v2.test.ts` (app de teste com portas em memória)

1. Cada rota sem token → 401; rota do ERP sem `X-ERP-Versao` → 400.
2. Máquina revogada → 401 `LICENCA_HWID_REVOGADO`, **mesmo com o corpo inválido** (o guard roda antes do pipe).
3. `envios` com `ENVIAR` → 201; com `PULAR` → 200.
4. `envios` com `tamanhoBytes: 10` → 422 com `detalhes[0].campo = "tamanhoBytes"` e a mensagem escrita no schema.
5. `envios` com `hwid` no corpo → ignorado (o caso de uso recebe só o do token).
6. Rota do painel com token do ERP → 401.
7. `downloads` com `licencaId` que não é UUID → 422.

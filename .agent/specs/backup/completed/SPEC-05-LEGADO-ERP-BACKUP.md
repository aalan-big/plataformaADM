# Backup 05 — Adaptador das rotas antigas no `legado-erp`

| Campo        | Valor |
|--------------|-------|
| Status       | Concluída (2026-12-02) |
| Lugar        | Sistema novo (`apps/api/src/modulos/legado-erp/`) |
| Fase         | 1 · Backup |
| Dependências | SPEC-01 (gravações), SPEC-03; PLAT-03 (`@FormatoLegado`), PLAT-04 (`@RotaDoErpLegada`) |
| Bloqueia     | SPEC-07 |
| Referência   | [acordo](../../../docs/backup/ACORDO.md) D-16, D-17, §4.2; [README do legado-erp](../../../docs/legado-erp/README.md) §4; skill `strangler` §4; risco R1 |

> **Revisão 1 (2026-12-02) — schemas copiados, não importados (decisão do usuário):** o `apps/api` compilado (`node dist/main.js`) não consegue carregar o `@startbig/schemas`, que é publicado como código TypeScript com imports sem extensão (só roda no legado, com `ts-node`). Os testes passariam (o Vitest traduz TypeScript), mas a API nova quebraria ao subir em produção. O usuário escolheu **copiar os 3 schemas do backup** para `backup/esquemas-do-legado.ts`, com um teste que compara a cópia com o original em corpos válidos e inválidos. Assim `apps/api/package.json` não ganha o `@startbig/schemas`, e `validar-como-o-legado.ts` usa a cópia. As alternativas descartadas foram compilar o pacote do legado (mexe no legado congelado e no deploy) e empacotá-lo no build do `apps/api` (ferramenta nova).

> **Revisão 2 (2026-12-02) — implementação:**
> - **Bucket no teste:** o teste do adaptador fica em `legado-erp/testes/` e só pode importar o `index.ts` do backup, que não exporta o token da porta do bucket. Em vez de abrir essa exceção, o teste sobe um **servidor S3 falso** local (`testes/contrato/backup/servidor-s3-falso.ts`, fora da lista) e aponta o `BACKUP_S3_ENDPOINT` para ele: o `ArmazenamentoR2` de verdade entra no teste, e o `HEAD` responde com o que está no `ArmazenamentoFalso` dos cenários.
> - **Apoio:** `testes/apoio-adaptador.ts` (fora da lista) sobe a plataforma real com o `LegadoErpModule` e roda a conferência de segurança do boot (`conferirRotasNoBoot`).
> - **`apps/api/package.json`** não mudou (revisão 1). Provado que o `dist` carrega o `legado-erp`: `npm run build` + `require` do módulo compilado, e `npm run openapi:conferir`.
> - **`.agent/docs/legado-erp/README.md`:** proposta ao usuário (não alterado, skill `doc` §7): marcar as rotas do backup como "atendidas pelo adaptador (BKP-05)".

## 1. Objetivo

Fazer o sistema novo atender as 7 rotas antigas do backup **exatamente** como o legado: mesmo caminho, mesma segurança, mesmo status e mesmo corpo, inclusive o formato de erro antigo. A prova é rodar as 50 gravações da SPEC-01 contra o adaptador e todas passarem.

## 2. Escopo

**Dentro:** o módulo `legado-erp` (primeiro uso: nasce aqui); 2 controllers do backup; tradução de erros nos casos em que o legado difere do padrão; o teste de contrato.

**Fora:** rotas antigas de outros assuntos (séries das outras fases).

## 3. Arquivos afetados

| Arquivo (em `apps/api/src/modulos/legado-erp/`) | Ação | O quê |
|---------|------|-------|
| `legado-erp.module.ts` | criar | Importa `BackupModule` (pelo `index.ts`) e registra os controllers |
| `index.ts` | criar | Exporta só `LegadoErpModule` |
| `backup/erp-backup-legado.controller.ts` | criar | `/erp/backup/*` |
| `backup/backups-legado.controller.ts` | criar | `/backups/*` |
| `backup/validar-como-o-legado.ts` | criar | Validação com os schemas de `@startbig/schemas` |
| `testes/contrato/backup/adaptador-confere.integracao.test.ts` | criar | As 50 gravações contra o adaptador |
| `testes/backup-legado.integracao.test.ts` | criar | Efeitos colaterais que a gravação não mostra (§10.2) |
| `apps/api/src/app.module.ts` | alterar | Importa `LegadoErpModule` |
| `apps/api/package.json` | alterar | `@startbig/schemas` (workspace) |
| `.agent/docs/legado-erp/README.md` | propor | Marcar as rotas do backup como "atendidas pelo adaptador (SPEC-05)" |

## 4. Contrato da API

As 7 rotas do [acordo](../../../docs/backup/ACORDO.md) §4.2, com o comportamento gravado na SPEC-01. Regras que o adaptador precisa reproduzir:

| Ponto | Comportamento do legado |
|-------|-------------------------|
| Status de sucesso | `GET` → 200; **todo** `POST` → 201 (inclusive `PULAR`, `AGUARDANDO_OUTRO_TERMINAL` e `confirmado: false`) |
| Corpo de sucesso | Objeto puro, sem `{ data }` |
| Erro | `{ statusCode, path, message, codigo?, detalhes? }` |
| Corpo inválido nas rotas do ERP | 400 `{ statusCode: 400, path, message: "Dados inválidos", codigo: "BACKUP_DADOS_INVALIDOS", detalhes: <issues do Zod, em inglês> }` |
| Ordem | Token → máquina revogada (401) → corpo (400) → regra |
| HWID | Lido do corpo **e** do token; divergência → 403 `BACKUP_HWID_DIVERGENTE` |
| 404 do painel | **Sem** `codigo`: `{ statusCode: 404, path, message }` |
| IP da auditoria | Primeiro item de `X-Forwarded-For`, senão `req.ip` |
| Corpo do download do painel | Sem validação: `ciclo` e `sequencia` usados se vierem |

## 5. Dados e eventos

Os mesmos da SPEC-03 (o adaptador só chama os casos de uso do backup).

## 6. Especificação técnica

### 6.1. Controller do ERP

```ts
// Atende as rotas ANTIGAS do ERP. Não tem regra: valida como o legado e chama o caso de uso.
@Controller('erp/backup')
@FormatoLegado()                     // sem { data } e erro no formato antigo (PLAT-03)
@UseGuards(MaquinaNaoRevogadaGuard)  // o mesmo guard do /v2, vindo do index.ts do backup
export class ErpBackupLegadoController {
  constructor(private readonly solicitarEnvio: SolicitarEnvio /* , ... */) {}

  @Post('url-upload')
  @RotaDoErpLegada()                 // token RS256; X-ERP-Versao opcional (PLAT-04)
  async urlUpload(@Req() req: Request, @Body() corpo: unknown) {
    // Valida com o MESMO schema do legado, para as mensagens de erro saírem iguais.
    const dados = validarComoOLegado(urlUploadBackupSchema, corpo, req.url)
    return this.solicitarEnvio.executar({
      licencaId: req.erp!.licencaId,
      hwidDoToken: req.erp!.hwid,
      hwidDoCorpo: dados.hwid,      // nas rotas antigas o corpo traz o hwid (e ele é conferido)
      tipo: dados.tipo, ciclo: dados.ciclo, tamanhoBytes: dados.tamanhoBytes,
      codigoConteudo: dados.codigoConteudo, origem: dados.origem,
    })                               // POST sem @HttpCode → 201, igual ao legado
  }
}
```

```ts
// validar-como-o-legado.ts — copia o parseBody do legado (erp-backup.service.ts).
export function validarComoOLegado<T>(
  schema: { safeParse(x: unknown): ZodSafeParseResult<T> },
  corpo: unknown,
  caminho: string,                     // req.url, que o filtro do legado põe em "path"
): T {
  const resultado = schema.safeParse(corpo)
  if (resultado.success) return resultado.data
  // Mesmo status (400), mesma mensagem e os issues do Zod sem tradução (o legado manda em inglês).
  throw new ErroNoFormatoLegado(400, {
    statusCode: 400,
    path: caminho,
    message: 'Dados inválidos',
    codigo: 'BACKUP_DADOS_INVALIDOS',
    detalhes: resultado.error.issues,
  })
}
```

- O caminho (`req.url`) é passado como parâmetro: simples de ler e de testar.
- Os demais `ErroDeNegocio` (403, 404, 409, 429, 503) saem pelo filtro da plataforma no formato antigo, com o status da tabela, que é igual ao do legado em todos os códigos do [acordo](../../../docs/backup/ACORDO.md) §4.3.

### 6.2. Controller do painel

```ts
@Controller('backups')
@FormatoLegado()
export class BackupsLegadoController {
  @Get(':licencaId/eventos')
  @RotaDoAdmin()                      // mesmo token do painel; mensagens de 401 iguais (PLAT-04)
  async eventos(@Req() req: Request, @Param('licencaId') licencaId: string) {
    return semCodigoNo404(req.url, () => this.listarEventos.executar({ licencaId }))
  }
}

// O painel antigo respondia 404 SEM "codigo" (NotFoundException do Nest). O caso de uso agora
// tem código; aqui ele é tirado para a resposta continuar igual (acordo §4.3).
async function semCodigoNo404<T>(caminho: string, acao: () => Promise<T>): Promise<T> {
  try {
    return await acao()
  } catch (erro) {
    if (erro instanceof ErroDeNegocio && erro.tipo === 'NAO_ENCONTRADO')
      throw new ErroNoFormatoLegado(404, { statusCode: 404, path: caminho, message: erro.mensagem })
    throw erro
  }
}
```

`GET /backups` e `POST /backups/:licencaId/url-download` seguem o mesmo padrão; o download monta o IP como o legado (§4) e passa `body?.ciclo ?? null` e `body?.sequencia ?? null`.

### 6.3. Teste de contrato

```ts
// Para cada gravação da SPEC-01: prepara o mesmo banco, faz a mesma requisição ao SISTEMA NOVO
// e compara com o que o legado respondeu.
describe('contrato do backup: adaptador responde igual ao legado', () => {
  for (const cenario of cenariosDoBackup) {
    it(cenario.arquivo, async () => {
      await cenario.preparar(banco)
      const resposta = await chamar(appNovo, cenario.requisicao)          // tokens assinados na hora
      const gravada = lerGravacao(`${cenario.arquivo}.json`)
      expect(compararComGravacao(resposta, gravada.resposta)).toEqual([])  // lista de diferenças vazia
    })
  }
})
```

O app novo do teste usa o mesmo `ArmazenamentoFalso` da SPEC-01 no lugar do R2 e as mesmas chaves de teste.

## 7. Decisões desta spec

1. O adaptador valida com os schemas do legado (`@startbig/schemas`), permitido só no `legado-erp` pela regra 8 da PLAT-06.
2. Os 404 do painel perdem o `codigo` no adaptador, não no caso de uso (§6.2).

## 8. Ajustes em outras specs

Nenhum.

## 9. Critérios de aceite

- [x] As 50 gravações da SPEC-01 passam contra o adaptador, sem nenhuma pulada
- [x] Nenhuma regra de negócio no `legado-erp` (só validação, chamada de caso de uso e formato)
- [x] `npm run fronteiras` passa (ninguém importa `legado-erp`; só ele importa `@startbig/schemas`)
- [x] Testes da §10.2 passando

## 10. Casos de teste

### 10.1. `testes/contrato/backup/adaptador-confere.integracao.test.ts`

Um caso por gravação da SPEC-01 (50 casos).

### 10.2. `testes/backup-legado.integracao.test.ts`

Efeitos que a resposta não mostra:

1. U10 (servidor vazio) → `licencas."hwidServidor"` passou a ser o hwid do token.
2. U1 → uma linha `EMITIDO` em `public.backups` com a chave da resposta.
3. C2 → a linha virou `FALHOU` com a mensagem enviada.
4. P4 → uma linha em `public.logs` com `acao = 'BACKUP_DOWNLOAD'` e o IP do `X-Forwarded-For`.
5. Corpo inválido **e** máquina revogada → 401 (o guard roda antes da validação).

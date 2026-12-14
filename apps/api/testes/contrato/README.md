# Ferramenta de contratos (gravar e conferir respostas do legado)

Plataforma 07 · skill `strangler` §2 · regra `strangler-migration` (nenhuma rota vira sem teste de contrato verde).

Um **teste de contrato** prova que o sistema novo responde **igual** ao legado. Ele tem duas metades:

1. **Gravar** o que o legado responde (o gabarito), num arquivo JSON por cenário.
2. **Conferir** uma implementação contra o gabarito: primeiro o próprio legado (para provar que a gravação está certa) e depois o adaptador do `legado-erp`.

## Peças

| Arquivo | Para quê |
|---------|----------|
| `formato.ts` | Tipos da gravação e do cenário |
| `coringas.ts` | `<uuid>`, `<data-iso>`, `<url-assinada>`, `<ciclo-corrente>`, `<numero>`, `<texto>`: campos que mudam a cada chamada |
| `comparar.ts` | `compararComGravacao()`: lista de diferenças com o caminho do campo |
| `chaves-de-teste.ts` | Chaves RSA e segredo do admin de teste. **Importe antes de qualquer arquivo do legado** |
| `subir-legado.ts` | `subirLegadoEmMemoria()` e `importarDoLegado()`; `GuardDoErpDeTeste` no lugar do `ErpLicencaGuard` |
| `gravar.ts` | `verificarCenario()`: grava (com `GRAVAR_CONTRATOS=1`) ou confere |

## Exemplo comentado

```ts
// legado-erp/testes/contrato/backup/legado-confere.integracao.test.ts (exemplo)
import '../../../../../../testes/contrato/chaves-de-teste'   // 1º: chaves no ambiente
import { inject, it, expect } from 'vitest'
import { importarDoLegado, subirLegadoEmMemoria, GuardDoErpDeTeste } from '../../../../../../testes/contrato/subir-legado'
import { abrirBancoDeTeste, verificarCenario } from '../../../../../../testes/contrato/gravar'

it('legado responde igual à gravação', async () => {
  // O legado é carregado em tempo de execução (o TypeScript strict do apps/api não entra nele).
  const { ErpBackupController } = await importarDoLegado('features/erp/erp-backup.controller')
  const { ErpBackupService } = await importarDoLegado('features/erp/erp-backup.service')
  const { ErpLicencaGuard } = await importarDoLegado('core/guards/erp-licenca.guard')
  const { url } = await subirLegadoEmMemoria({
    controllers: [ErpBackupController],
    providers: [ErpBackupService /* + o StorageService falso */],
    guardsTrocados: [{ guard: ErpLicencaGuard, por: new GuardDoErpDeTeste() }],
  })
  const banco = abrirBancoDeTeste(inject('urlDoBancoDeTeste'))
  const diferencas = await verificarCenario({
    url, banco, pasta: __dirname,
    cenario: {
      arquivo: 'get-erp-backup-status.servidor',
      descricao: 'servidor com full e dois fragmentos',
      token: { tipo: 'erp', licencaId: 'lic-teste-1', hwid: 'HWID-SERVIDOR-1' },
      preparar: async banco => { /* INSERTs com dados fictícios */ },
      requisicao: { metodo: 'GET', caminho: '/erp/backup/status' },
    },
  })
  expect(diferencas).toEqual([]) // lista vazia = respondeu igual
})
```

## Comandos

Conferir (o normal; roda no CI):

```bash
npm run test:integracao --workspace=apps/api
```

Gravar (só quando o comportamento do legado mudar **de propósito**, com aprovação do usuário):

```bash
npm run contrato:gravar --workspace=apps/api
```

Os dois precisam de `TESTE_DATABASE_URL` apontando para um PostgreSQL **local** (ver `CLAUDE.md`).

## Regras

- Dados **fictícios** sempre (`@example.com`, CNPJ de teste). O token real nunca vai para o JSON: fica `<token-erp>` ou `<token-admin>`.
- Gravação que nem o legado confere é gravação errada.
- Se o adaptador não bater com a gravação, corrija o adaptador, **nunca** a gravação.

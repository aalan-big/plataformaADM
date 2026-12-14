// ============================================================================
// Contrato do backup: o LEGADO (com a LIC-05) responde igual às 50 gravações
// (BKP-01 §10). É também o teste que GRAVA o gabarito:
//
//   GRAVAR_CONTRATOS=1 npx vitest run --project integracao src/modulos/legado-erp/testes/contrato/backup
//
// Gravar só quando o legado mudar DE PROPÓSITO, com aprovação do usuário.
// ============================================================================
import '../../../../../../testes/contrato/chaves-de-teste' // 1º: as chaves de teste entram no ambiente antes do legado carregar
import { describe, it, expect, beforeAll, afterAll, inject } from 'vitest'
import { readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import type { INestApplication } from '@nestjs/common'
import { GuardDoErpDeTeste, importarDoLegado, subirLegadoEmMemoria } from '../../../../../../testes/contrato/subir-legado'
import { abrirBancoDeTeste, gravando, verificarCenario } from '../../../../../../testes/contrato/gravar'
import { ArmazenamentoFalso } from './armazenamento-falso'
import { criarBancoDoContrato, prepararPrismaDoLegado } from './banco-do-contrato'
import { montarCenarios } from './cenarios'
import { cicloAtual } from './semear'

// O legado cria o cliente de e-mail (Resend) só de carregar alguns arquivos, e ele exige uma chave.
// Chave FALSA, a mesma que os testes do próprio legado usam (apps/server/test/apoio/setup.ts):
// nenhum cenário do backup envia e-mail.
process.env.RESEND_API_KEY = 're_teste_nao_envia'

const bucket = new ArmazenamentoFalso()
const cenarios = montarCenarios(bucket)
const ciclo = cicloAtual()

let app: INestApplication
let url: string
let banco: ReturnType<typeof abrirBancoDeTeste>
let apagarBanco: () => Promise<void>
let fecharPrisma: () => Promise<void>

beforeAll(async () => {
  // Um banco só destes cenários. O Prisma do legado lê DATABASE_URL quando é carregado,
  // por isso a variável muda ANTES de qualquer import do legado (todos abaixo são dinâmicos).
  const criado = await criarBancoDoContrato(inject('urlDoBancoDeTeste'))
  apagarBanco = criado.apagar
  process.env.DATABASE_URL = criado.url
  fecharPrisma = (await prepararPrismaDoLegado(criado.url)).fechar
  banco = abrirBancoDeTeste(criado.url)

  const { ErpBackupController } = await importarDoLegado('features/erp/erp-backup.controller')
  const { ErpBackupService } = await importarDoLegado('features/erp/erp-backup.service')
  const { BackupController } = await importarDoLegado('features/backup/backup.controller')
  const { BackupService } = await importarDoLegado('features/backup/backup.service')
  const { StorageService } = await importarDoLegado('common/storage/storage.service')
  const { ErpLicencaGuard } = await importarDoLegado('core/guards/erp-licenca.guard')
  ;({ app, url } = await subirLegadoEmMemoria({
    controllers: [ErpBackupController, BackupController],
    // O bucket falso no lugar do StorageService (mesmos nomes de método).
    providers: [ErpBackupService, BackupService, { provide: StorageService, useValue: bucket }],
    guardsTrocados: [{ guard: ErpLicencaGuard, por: new GuardDoErpDeTeste() }],
  }))
}, 120_000)

afterAll(async () => {
  await app?.close()
  await banco?.fechar()
  await fecharPrisma?.() // fecha as conexões do legado antes de apagar o banco
  await apagarBanco?.()
})

// Na gravação, marca os campos que dependem do dia (§6.3): o ciclo corrente vira
// "<ciclo-corrente>" (em qualquer texto) e as horas do painel viram "<numero>".
function marcarCoringasDoBackup(valor: unknown, chave = ''): unknown {
  if (typeof valor === 'string') return valor.split(ciclo).join('<ciclo-corrente>')
  if (typeof valor === 'number' && chave === 'horasDesdeUltimo') return '<numero>'
  if (Array.isArray(valor)) return valor.map(item => marcarCoringasDoBackup(item))
  if (valor && typeof valor === 'object')
    return Object.fromEntries(Object.entries(valor).map(([k, item]) => [k, marcarCoringasDoBackup(item, k)]))
  return valor
}

describe('contrato do backup: o legado responde igual às gravações', () => {
  it('são 50 cenários, com nomes de arquivo únicos', () => {
    expect(cenarios).toHaveLength(50)
    expect(new Set(cenarios.map(c => c.arquivo)).size).toBe(50)
  })

  // it.each: um teste por cenário, na ordem da lista (o painel primeiro).
  it.each(cenarios.map(c => [c.arquivo, c] as const))('legado responde igual à gravação %s', async (_nome, cenario) => {
    const diferencas = await verificarCenario({ url, banco, pasta: __dirname, cenario, momento: { '<ciclo-corrente>': ciclo } })
    if (gravando()) {
      // Reescreve o arquivo recém-gravado com os coringas do backup.
      const arquivo = join(__dirname, `${cenario.arquivo}.json`)
      writeFileSync(arquivo, JSON.stringify(marcarCoringasDoBackup(JSON.parse(readFileSync(arquivo, 'utf8'))), null, 2) + '\n')
    }
    expect(diferencas).toEqual([]) // lista vazia = respondeu igual
  })
})

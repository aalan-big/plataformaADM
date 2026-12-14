// Testes do registro de auditoria em public.logs (SPEC-03 §10.3).
import { describe, it, expect, beforeAll, afterAll } from 'vitest'
import type { BancoDeDados } from '../../../plataforma/banco/banco-de-dados'
import { RegistroDeAuditoriaSql } from '../infra/legado/registro-de-auditoria-sql'
import { abrirBanco, apagarSemeadas, loggerMudo, semearLicenca, type LicencaSemeada } from './apoio-sql'
import { RelogioParado } from './em-memoria/outras-portas-em-memoria'

let banco: BancoDeDados
let semeada: LicencaSemeada

beforeAll(async () => {
  banco = abrirBanco()
  semeada = await semearLicenca(banco) // dá um usuário que existe (logs.usuarioId aponta para usuarios)
})

afterAll(async () => {
  await apagarSemeadas(banco, [semeada])
  await banco.onModuleDestroy()
})

describe('RegistroDeAuditoriaSql', () => {
  it('1. grava a linha com os campos e a hora do relógio', async () => {
    const auditoria = new RegistroDeAuditoriaSql(banco, new RelogioParado(new Date('2026-12-01T12:00:00Z')), loggerMudo())
    await auditoria.registrar({
      usuarioId: semeada.usuarioId, acao: 'BACKUP_DOWNLOAD', entidadeNome: 'Licenca', entidadeId: semeada.licencaId,
      descricao: 'Download do backup FULL seq 0', ip: '203.0.113.7',
    })
    const linhas = await banco.consultar(
      `SELECT acao, "entidadeNome", "entidadeId", descricao, "ipAddress", "dataHora"::text AS "dataHora" FROM public.logs WHERE "usuarioId" = $1`,
      [semeada.usuarioId],
    )
    expect(linhas).toEqual([{
      acao: 'BACKUP_DOWNLOAD', entidadeNome: 'Licenca', entidadeId: semeada.licencaId,
      descricao: 'Download do backup FULL seq 0', ipAddress: '203.0.113.7', dataHora: '2026-12-01 12:00:00',
    }])
  })

  it('2. falha do banco não lança para quem chamou', async () => {
    // usuarioId que não existe em "usuarios": o banco recusa (chave estrangeira) e o adaptador engole.
    const auditoria = new RegistroDeAuditoriaSql(banco, new RelogioParado(), loggerMudo())
    await expect(auditoria.registrar({
      usuarioId: 'usuario-que-nao-existe', acao: 'BACKUP_DOWNLOAD', entidadeNome: 'Licenca', entidadeId: 'x', descricao: 'y', ip: null,
    })).resolves.toBeUndefined()
  })
})

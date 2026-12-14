// Testes das tabelas novas da ponte (fiscal FIS-13 §5.1 e §10): idempotência do ERP e assinaturas das notas.
// Roda contra um PostgreSQL DESCARTÁVEL com as migrações do apps/api aplicadas (projeto "integracao").
import { describe, it, expect, beforeAll, afterAll, beforeEach, inject } from 'vitest'
import { ClienteDoPrisma } from '../../../plataforma/banco/prisma'
import { AssinaturasDasNotasPrisma } from '../infra/prisma/assinaturas-das-notas-prisma'
import { IdempotenciaDoErpPrisma } from '../infra/prisma/idempotencia-do-erp-prisma'

let prisma: ClienteDoPrisma
let idempotencia: IdempotenciaDoErpPrisma
let assinaturas: AssinaturasDasNotasPrisma

beforeAll(() => {
  prisma = new ClienteDoPrisma({ DATABASE_URL: inject('urlDoBancoDeTeste') })
  idempotencia = new IdempotenciaDoErpPrisma(prisma)
  assinaturas = new AssinaturasDasNotasPrisma(prisma)
})
afterAll(async () => { await prisma.onModuleDestroy() })
beforeEach(async () => {
  await prisma.idempotenciaDoErp.deleteMany({})
  await prisma.assinaturaDaNota.deleteMany({})
})

const resposta = (mudar: Record<string, unknown> = {}) => ({
  licencaId: 'lic-1', chave: 'chave-1', operacao: 'EMISSAO' as const, ref: 'ref-1', resultado: { ref: 'ref-1', status: 'autorizada' }, ...mudar,
})

describe('IdempotenciaDoErpPrisma', () => {
  it('grava e busca; chave desconhecida → null; a mesma chave em outra licença é outra chave', async () => {
    expect(await idempotencia.buscar('lic-1', 'chave-1')).toBeNull()
    await idempotencia.gravar(resposta())
    expect(await idempotencia.buscar('lic-1', 'chave-1')).toEqual(resposta())
    expect(await idempotencia.buscar('lic-2', 'chave-1')).toBeNull()
  })

  it('gravar de novo a MESMA chave não troca nada e devolve o que já estava (corrida entre duas chamadas)', async () => {
    await idempotencia.gravar(resposta())
    const segunda = await idempotencia.gravar(resposta({ ref: 'ref-2', resultado: { outra: true } }))
    expect(segunda).toEqual(resposta()) // vale a primeira
    expect(await prisma.idempotenciaDoErp.count()).toBe(1)
  })

  it('duas gravações SIMULTÂNEAS da mesma chave: as duas recebem a mesma resposta, e só há uma linha', async () => {
    const [a, b] = await Promise.all([
      idempotencia.gravar(resposta({ ref: 'ref-a' })),
      idempotencia.gravar(resposta({ ref: 'ref-b' })),
    ])
    expect(a.ref).toBe(b.ref)
    expect(await prisma.idempotenciaDoErp.count()).toBe(1)
  })
})

describe('AssinaturasDasNotasPrisma', () => {
  const agora = new Date('2026-12-14T12:00:00.000Z')
  const busca = (mudar: Record<string, unknown> = {}) => ({
    licencaId: 'lic-1', assinatura: 'hash-1', ambiente: 2, refDiferenteDe: 'ref-nova', desde: new Date(agora.getTime() - 3600_000), ...mudar,
  })
  const gravada = (mudar: Record<string, unknown> = {}) => ({ licencaId: 'lic-1', assinatura: 'hash-1', ref: 'ref-antiga', ambiente: 2, criadaEm: agora, ...mudar })

  it('acha a nota igual feita dentro da janela, de outra ref', async () => {
    await assinaturas.gravar(gravada())
    expect(await assinaturas.buscarRecente(busca())).toMatchObject({ ref: 'ref-antiga', assinatura: 'hash-1' })
  })

  it('não acha: o reenvio da mesma ref, outro conteúdo, outro ambiente, outra licença, ou fora da janela', async () => {
    await assinaturas.gravar(gravada())
    expect(await assinaturas.buscarRecente(busca({ refDiferenteDe: 'ref-antiga' }))).toBeNull() //            reenvio da mesma nota
    expect(await assinaturas.buscarRecente(busca({ assinatura: 'hash-2' }))).toBeNull() //                    outro conteúdo
    expect(await assinaturas.buscarRecente(busca({ ambiente: 1 }))).toBeNull() //                            outro ambiente
    expect(await assinaturas.buscarRecente(busca({ licencaId: 'lic-2' }))).toBeNull() //                     outra licença
    expect(await assinaturas.buscarRecente(busca({ desde: new Date(agora.getTime() + 1000) }))).toBeNull() // gravada antes da janela
  })
})

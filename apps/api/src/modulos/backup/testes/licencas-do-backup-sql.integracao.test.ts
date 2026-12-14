// Testes do adaptador que lê as licenças do legado (SPEC-03 §10.2).
import { describe, it, expect, beforeAll, afterAll } from 'vitest'
import { randomUUID } from 'node:crypto'
import type { BancoDeDados } from '../../../plataforma/banco/banco-de-dados'
import { LicencasDoBackupSql } from '../infra/legado/licencas-do-backup-sql'
import { abrirBanco, apagarSemeadas, semearLicenca, type LicencaSemeada } from './apoio-sql'

let banco: BancoDeDados
let licencas: LicencasDoBackupSql
const semeadas: LicencaSemeada[] = []

// Semeia e guarda para apagar no fim.
async function semear(dados: Parameters<typeof semearLicenca>[1] = {}) {
  const s = await semearLicenca(banco, dados)
  semeadas.push(s)
  return s
}

beforeAll(() => {
  banco = abrirBanco()
  licencas = new LicencasDoBackupSql(banco)
})

afterAll(async () => {
  await apagarSemeadas(banco, semeadas)
  await banco.onModuleDestroy()
})

describe('LicencasDoBackupSql', () => {
  it('1. porId de PF e de PJ → nomeCliente certo; sem PF/PJ → e-mail; inexistente → null', async () => {
    const pf = await semear({ pf: 'José da Silva', hwidServidor: 'HWID-1', status: 'SUSPENSA', isTrial: true })
    const pj = await semear({ pj: 'Padaria LTDA' })
    const nenhum = await semear({ email: `so-email-${randomUUID()}@example.com` })

    expect(await licencas.porId(pf.licencaId)).toEqual({
      id: pf.licencaId, clienteId: pf.clienteId, status: 'SUSPENSA', isTrial: true, dataVencimento: null,
      hwidServidor: 'HWID-1', nomeCliente: 'José da Silva', email: `${pf.clienteId}@example.com`,
    })
    expect((await licencas.porId(pj.licencaId))!.nomeCliente).toBe('Padaria LTDA')
    expect((await licencas.porId(nenhum.licencaId))!.nomeCliente).toMatch(/^so-email-/)
    expect(await licencas.porId(randomUUID())).toBeNull()
  })

  it('2. hwidRevogado verdadeiro e falso', async () => {
    const l = await semear()
    await banco.consultar('INSERT INTO public.licencas_hwids_revogados (id, "licencaId", hwid) VALUES ($1, $2, $3)', [randomUUID(), l.licencaId, 'VELHO'])
    expect(await licencas.hwidRevogado(l.licencaId, 'VELHO')).toBe(true)
    expect(await licencas.hwidRevogado(l.licencaId, 'NOVO')).toBe(false)
  })

  it('3. assumirServidorSeVazio com null, com texto vazio e com valor (não troca)', async () => {
    const vazio = await semear({ hwidServidor: null })
    expect(await licencas.assumirServidorSeVazio(vazio.licencaId, 'A')).toBe('A')
    const textoVazio = await semear({ hwidServidor: '' })
    expect(await licencas.assumirServidorSeVazio(textoVazio.licencaId, 'B')).toBe('B')
    const comValor = await semear({ hwidServidor: 'ANTIGO' })
    expect(await licencas.assumirServidorSeVazio(comValor.licencaId, 'C')).toBe('ANTIGO')
  })

  it('4. duas chamadas simultâneas com hwids diferentes → as duas devolvem o MESMO hwid', async () => {
    const l = await semear({ hwidServidor: null })
    const [x, y] = await Promise.all([licencas.assumirServidorSeVazio(l.licencaId, 'X'), licencas.assumirServidorSeVazio(l.licencaId, 'Y')])
    expect(x).toBe(y)
    expect(['X', 'Y']).toContain(x)
  })

  it('painel, ids e status', async () => {
    const l = await semear({ pf: 'Maria', nomeDispositivo: 'Servidor', status: 'VENCIDA' })
    const item = (await licencas.paraOPainel()).find(i => i.id === l.licencaId)
    expect(item).toMatchObject({ clienteId: l.clienteId, status: 'VENCIDA', isTrial: false, nomeDispositivo: 'Servidor', nomeCliente: 'Maria' })
    expect(item!.plano).toMatch(/^Plano /)
    expect(await licencas.todosOsIds()).toContain(l.licencaId)
    const status = await licencas.statusDe([l.licencaId, 'nao-existe'])
    expect([...status.entries()]).toEqual([[l.licencaId, 'VENCIDA']])
  })
})

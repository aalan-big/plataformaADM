// Testes do adaptador que lê e GRAVA a ficha fiscal do legado (fiscal FIS-13 §5.3 e §10, casos 10 e 11).
// Roda contra um PostgreSQL DESCARTÁVEL (projeto "integracao" do Vitest).
// O ponto central: esta é a ÚNICA escrita do fiscal no schema "public" (exceção da ADR-003), então o teste
// prova que SÓ as colunas permitidas mudam.
import { describe, it, expect, beforeAll, afterAll } from 'vitest'
import { randomUUID } from 'node:crypto'
import type { BancoDeDados } from '../../../plataforma/banco/banco-de-dados'
import { FichaFiscalSql } from '../infra/legado/ficha-fiscal-sql'
import { abrirBanco, apagarSemeadas, semearLicencaFiscal, type Semeada } from './apoio/licencas-sql'

let banco: BancoDeDados
let fichas: FichaFiscalSql
const semeadas: Semeada[] = []

// Semeia (com ou sem ficha) e guarda para apagar no fim.
async function semear(dados: Parameters<typeof semearLicencaFiscal>[1] = {}) {
  const s = await semearLicencaFiscal(banco, dados)
  semeadas.push(s)
  return s
}

// Lê a linha CRUA da ficha (todas as colunas) para comparar antes e depois.
async function linhaDaFicha(clienteId: string): Promise<Record<string, unknown>> {
  const [linha] = await banco.consultar<Record<string, unknown>>('SELECT * FROM public.empresas_fiscal_config WHERE "clienteId" = $1', [clienteId])
  return linha!
}

// Um CNPJ de 14 dígitos que nenhum outro teste usa.
const cnpjNovo = () => String(Math.floor(Math.random() * 1e14)).padStart(14, '0')

beforeAll(() => {
  banco = abrirBanco()
  fichas = new FichaFiscalSql(banco)
})
afterAll(async () => {
  await apagarSemeadas(banco, semeadas)
  await banco.onModuleDestroy()
})

describe('FichaFiscalSql', () => {
  it('porLicenca: devolve a ficha do cliente da licença; licença sem ficha ou inexistente → null', async () => {
    const com = await semear({ ficha: { ambiente: 2, certificadoStatus: 'ATIVO', certificadoVenceEmUtc: '2027-03-01 00:00:00' } })
    const sem = await semear()
    expect(await fichas.porLicenca(com.licencaId)).toMatchObject({
      clienteId: com.clienteId, cnpj: com.cnpj, ambiente: 2, certificadoStatus: 'ATIVO', cscConfigurado: false,
      certificadoVenceEm: new Date('2027-03-01T00:00:00.000Z'), // "timestamp" sem fuso lido como UTC
    })
    expect(await fichas.porLicenca(sem.licencaId)).toBeNull()
    expect(await fichas.porLicenca(randomUUID())).toBeNull()
  })

  it('10. atualizarCertificado muda SÓ certificadoStatus, certificadoVencimento, cscConfigurado (=false) e atualizadoEm', async () => {
    const s = await semear({ ficha: { ambiente: 2, certificadoStatus: 'AUSENTE' } })
    // Liga o CSC para provar que o certificado novo o zera (o CSC antigo era da Focus).
    await banco.consultar('UPDATE public.empresas_fiscal_config SET "cscConfigurado" = true WHERE "clienteId" = $1', [s.clienteId])
    const antes = await linhaDaFicha(s.clienteId)

    await fichas.atualizarCertificado(s.clienteId, { status: 'ATIVO', venceEm: new Date('2027-05-20T10:30:00.000Z') })

    const depois = await linhaDaFicha(s.clienteId)
    expect(depois.certificadoStatus).toBe('ATIVO')
    expect(depois.cscConfigurado).toBe(false)
    expect((depois.certificadoVencimento as Date).toISOString()).toBe('2027-05-20T10:30:00.000Z') // sem desvio de fuso
    // Todas as OUTRAS colunas ficam exatamente como estavam.
    const permitidas = ['certificadoStatus', 'certificadoVencimento', 'cscConfigurado', 'atualizadoEm']
    const mudaram = Object.keys(antes).filter(c => JSON.stringify(antes[c]) !== JSON.stringify(depois[c]))
    expect(mudaram.filter(c => !permitidas.includes(c))).toEqual([])
  })

  it('10b. sem vencimento novo, o vencimento que já existia é mantido', async () => {
    const s = await semear({ ficha: { certificadoStatus: 'ATIVO', certificadoVenceEmUtc: '2027-01-01 00:00:00' } })
    await fichas.atualizarCertificado(s.clienteId, { status: 'ATIVO', venceEm: null })
    expect(((await linhaDaFicha(s.clienteId)).certificadoVencimento as Date).toISOString()).toBe('2027-01-01T00:00:00.000Z')
  })

  it('11. criar: a ficha nova nasce com ambiente 1, certificado AUSENTE e CSC desligado', async () => {
    const s = await semear() // cliente sem ficha
    const cnpj = cnpjNovo()
    expect(await fichas.criar({ licencaId: s.licencaId, cnpj, razaoSocial: 'Loja Nova LTDA', inscricaoEstadual: '123456' })).toBe('CRIADA')
    const ficha = await fichas.porLicenca(s.licencaId)
    expect(ficha).toMatchObject({ cnpj, razaoSocial: 'Loja Nova LTDA', inscricaoEstadual: '123456', ambiente: 1, certificadoStatus: 'AUSENTE', cscConfigurado: false })
  })

  it('11b. criar com CNPJ que já é de OUTRO cliente → CNPJ_DE_OUTRO_CLIENTE e nada é gravado', async () => {
    const dono = await semear({ ficha: {} })
    const outro = await semear()
    expect(await fichas.criar({ licencaId: outro.licencaId, cnpj: dono.cnpj!, razaoSocial: 'Intruso', inscricaoEstadual: null })).toBe('CNPJ_DE_OUTRO_CLIENTE')
    expect(await fichas.porLicenca(outro.licencaId)).toBeNull()
  })

  it('11c. criar para um cliente que já tem ficha não troca a ficha existente', async () => {
    const s = await semear({ ficha: {} })
    const antes = await linhaDaFicha(s.clienteId)
    expect(await fichas.criar({ licencaId: s.licencaId, cnpj: cnpjNovo(), razaoSocial: 'Outra', inscricaoEstadual: null })).toBe('CNPJ_DE_OUTRO_CLIENTE')
    expect(await linhaDaFicha(s.clienteId)).toEqual(antes)
  })

  it('11d. criar para licença inexistente → nada é gravado', async () => {
    expect(await fichas.criar({ licencaId: randomUUID(), cnpj: cnpjNovo(), razaoSocial: 'X', inscricaoEstadual: null })).toBe('CNPJ_DE_OUTRO_CLIENTE')
  })
})

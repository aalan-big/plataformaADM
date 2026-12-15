// A numeração com um PostgreSQL de verdade (fiscal FIS-07 §10.6 itens 1 e 2; critérios 4, 5, 9 e 14).
// Banco descartável com as migrações do apps/api aplicadas.
import { describe, it, expect, beforeAll, afterAll, beforeEach, inject } from 'vitest'
import { ClienteDoPrisma } from '../../../plataforma/banco/prisma'
import { ConfirmarNota } from '../aplicacao/confirmar-nota'
import { EmitirNota } from '../aplicacao/emitir-nota'
import type { PedidoDeNota } from '../aplicacao/portas/emissor-fiscal'
import { NumeracaoPrisma } from '../infra/prisma/numeracao-prisma'
import { RegistroDeInutilizacoesPrisma } from '../infra/prisma/registro-de-inutilizacoes-prisma'
import { RegistroDeNotasPrisma } from '../infra/prisma/registro-de-notas-prisma'
import { EmissorEmMemoria, umaNota } from './em-memoria/emissor-em-memoria'
import { opcoesDeTeste } from './em-memoria/portas-em-memoria'
import { DiarioEmMemoria } from './em-memoria/registro-de-notas-em-memoria'

const ID = 'aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee'
const CNPJ = '11222333000181'
const SERIE = { cnpj: CNPJ, ambiente: 2, modelo: 55, serie: 1 }
let prisma: ClienteDoPrisma
let notas: RegistroDeNotasPrisma
let numeracao: NumeracaoPrisma
let faixas: RegistroDeInutilizacoesPrisma

beforeAll(() => {
  prisma = new ClienteDoPrisma({ DATABASE_URL: inject('urlDoBancoDeTeste') })
  notas = new RegistroDeNotasPrisma(prisma)
  numeracao = new NumeracaoPrisma(prisma)
  faixas = new RegistroDeInutilizacoesPrisma(prisma)
})
afterAll(async () => { await prisma.onModuleDestroy() })
beforeEach(async () => {
  await prisma.eventoDaNota.deleteMany({})
  await prisma.nota.deleteMany({})
  await prisma.inutilizacao.deleteMany({})
  await prisma.numeracao.deleteMany({})
})

const reservar = (ref: string, numeroInformado: number | null = null) =>
  notas.reservarNumeroECriar({ cnpjEmitente: CNPJ, modelo: 55, ambiente: 2, ref, serie: 1, idDaRequisicao: ID, numeroInformado })
const proximo = async () => (await numeracao.buscar(SERIE))?.proximoNumero

describe('reservarNumeroECriar (alocação atômica)', () => {
  it('4. 20 reservas simultâneas sem número (refs diferentes) → 20 números distintos e consecutivos; contador +20', async () => {
    await numeracao.semear(SERIE, 42)
    const resultados = await Promise.all(Array.from({ length: 20 }, (_v, i) => reservar(`andre-${String(i).padStart(4, '0')}`)))
    const numeros = resultados.map(r => (r.tipo === 'CRIADO' ? r.registro.numero : -1)).sort((a, b) => a - b)
    expect(numeros).toEqual(Array.from({ length: 20 }, (_v, i) => 42 + i))
    expect(await proximo()).toBe(62)
  })

  it('4. 20 EMISSÕES simultâneas sem número pelo caso de uso → a NotaBig recebe 20 números distintos e consecutivos', async () => {
    await numeracao.semear(SERIE, 100)
    const emissor = new EmissorEmMemoria()
    emissor.emitir = async p => { emissor.emissoes.push(p); return umaNota({ ref: p.pedido.ref as string, numero: p.pedido.numero as number }) }
    const diario = new DiarioEmMemoria()
    const emitir = new EmitirNota(emissor, notas, new ConfirmarNota(notas, diario), opcoesDeTeste(), diario)
    const pedido = (ref: string): PedidoDeNota => ({ ref, ambiente: 2, modelo: 55, serie: 1, emitente: { cnpj: CNPJ } })
    await Promise.all(Array.from({ length: 20 }, (_v, i) => emitir.executar({ idDaRequisicao: ID, requisicaoId: null, quem: 'adm-1', pedido: pedido(`andre-${i}`) })))
    expect(emissor.emissoes.map(e => e.pedido.numero as number).sort((a, b) => a - b)).toEqual(Array.from({ length: 20 }, (_v, i) => 100 + i))
    expect(await proximo()).toBe(120)
  })

  it('5. duas reservas simultâneas da MESMA ref nova → um registro, contador avança 1, a outra REF_EM_USO', async () => {
    await numeracao.semear(SERIE, 1)
    const [a, b] = await Promise.all([reservar('andre-0001'), reservar('andre-0001')])
    expect([a.tipo, b.tipo].sort()).toEqual(['CRIADO', 'REF_EM_USO'])
    expect(await prisma.nota.count()).toBe(1)
    expect(await proximo()).toBe(2) // a criação que falhou desfez TAMBÉM o avanço do contador
  })

  it('sem contador: número informado vale como está; sem número → NUMERACAO_NAO_INICIADA sem gravar', async () => {
    expect(await reservar('a', 7)).toMatchObject({ tipo: 'CRIADO', registro: { numero: 7 } })
    expect(await reservar('b')).toEqual({ tipo: 'NUMERACAO_NAO_INICIADA' })
    expect(await prisma.nota.count()).toBe(1)
  })

  it('número abaixo do próximo: livre (só RECUSADA) → usa; ocupado por nota ou por faixa → NUMERO_OCUPADO', async () => {
    await numeracao.semear(SERIE, 1)
    await numeracao.semear(SERIE, 30)
    const recusada = await reservar('recusada', 5)
    if (recusada.tipo !== 'CRIADO') throw new Error('inesperado')
    await notas.atualizar(recusada.registro.id, { situacao: 'RECUSADA' })
    expect(await reservar('reaproveita', 5)).toMatchObject({ tipo: 'CRIADO', registro: { numero: 5 } })
    expect(await reservar('outra', 5)).toEqual({ tipo: 'NUMERO_OCUPADO', numero: 5, refQueUsa: 'reaproveita' })
    await faixas.prepararFaixa({ cnpjEmitente: CNPJ, uf: 'CE', ambiente: 2, modelo: 55, serie: 1, ano: 2026, numeroInicial: 10, numeroFinal: 12, justificativa: 'x'.repeat(15), idDaRequisicao: ID })
    expect(await reservar('na-faixa', 11)).toEqual({ tipo: 'NUMERO_OCUPADO', numero: 11, refQueUsa: null })
    expect(await proximo()).toBe(30)
  })

  it('14. a inutilização que passa do próximo empurra o contador: a emissão seguinte pega numeroFinal + 1', async () => {
    await numeracao.semear(SERIE, 20)
    await faixas.prepararFaixa({ cnpjEmitente: CNPJ, uf: 'CE', ambiente: 2, modelo: 55, serie: 1, ano: 2026, numeroInicial: 20, numeroFinal: 25, justificativa: 'x'.repeat(15), idDaRequisicao: ID })
    expect(await reservar('depois')).toMatchObject({ tipo: 'CRIADO', registro: { numero: 26 } })
  })
})

describe('NumeracaoPrisma', () => {
  it('1. semear: CRIADO, AVANCADO, IGUAL, NAO_VOLTA; dois semear simultâneos na série nova → uma linha', async () => {
    const [a, b] = await Promise.all([numeracao.semear(SERIE, 10), numeracao.semear(SERIE, 10)])
    expect([a.tipo, b.tipo].sort()).toEqual(['CRIADO', 'IGUAL'])
    expect(await prisma.numeracao.count()).toBe(1)
    expect((await numeracao.semear(SERIE, 15)).tipo).toBe('AVANCADO')
    expect(await numeracao.semear(SERIE, 14)).toEqual({ tipo: 'NAO_VOLTA', atual: 15 })
    expect((await numeracao.buscar(SERIE))?.numeroInicial).toBe(10)
  })

  it('9. numerosParaInutilizar com notas e faixas de verdade (§6.1.5) e o limite', async () => {
    await numeracao.semear(SERIE, 1)
    await numeracao.semear(SERIE, 13)
    const criar = async (ref: string, numero: number, mudancas: Parameters<RegistroDeNotasPrisma['atualizar']>[1]) => {
      const r = await reservar(ref, numero)
      if (r.tipo !== 'CRIADO') throw new Error('inesperado')
      await notas.atualizar(r.registro.id, mudancas)
    }
    await criar('aut', 1, { situacao: 'AUTORIZADA' })
    await criar('rec', 3, { situacao: 'RECUSADA' })
    await criar('rej', 4, { situacao: 'REJEITADA', codigoSefaz: '225' })
    await criar('q539', 5, { situacao: 'REJEITADA', codigoSefaz: '539' })
    await criar('q206', 6, { situacao: 'REJEITADA', codigoSefaz: '206' })
    await faixas.prepararFaixa({ cnpjEmitente: CNPJ, uf: 'CE', ambiente: 2, modelo: 55, serie: 1, ano: 2026, numeroInicial: 8, numeroFinal: 9, justificativa: 'x'.repeat(15), idDaRequisicao: ID })
    const contador = (await numeracao.buscar(SERIE))!
    expect(await numeracao.numerosParaInutilizar(contador, 201)).toEqual([
      { numero: 2, situacao: 'SEM_REGISTRO', ref: null },
      { numero: 3, situacao: 'RECUSADA', ref: 'rec' },
      { numero: 4, situacao: 'REJEITADA', ref: 'rej' },
      { numero: 7, situacao: 'SEM_REGISTRO', ref: null },
      { numero: 10, situacao: 'SEM_REGISTRO', ref: null },
      { numero: 11, situacao: 'SEM_REGISTRO', ref: null },
      { numero: 12, situacao: 'SEM_REGISTRO', ref: null },
    ])
    expect(await numeracao.numerosParaInutilizar(contador, 2)).toHaveLength(2)
  })

  it('série com um salto enorme (PUT para 900 milhões) responde rápido e com o limite', async () => {
    await numeracao.semear(SERIE, 1)
    await numeracao.semear(SERIE, 900_000_000)
    const inicio = Date.now()
    const lista = await numeracao.numerosParaInutilizar((await numeracao.buscar(SERIE))!, 201)
    expect(lista).toHaveLength(201)
    expect(Date.now() - inicio).toBeLessThan(2000)
  })
})

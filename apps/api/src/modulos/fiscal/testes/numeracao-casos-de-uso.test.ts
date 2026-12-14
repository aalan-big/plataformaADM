// Testes de semear e consultar a numeração com portas em memória (fiscal FIS-07 §10.3 item 2; critérios 1 e 9).
import { describe, it, expect, beforeEach } from 'vitest'
import { ConsultarNumeracao } from '../aplicacao/numeracao/consultar-numeracao'
import { SemearNumeracao } from '../aplicacao/numeracao/semear-numeracao'
import { NumeracaoEmMemoria } from './em-memoria/numeracao-em-memoria'
import { opcoesDeTeste } from './em-memoria/portas-em-memoria'
import { RegistroDeInutilizacoesEmMemoria, umaFaixa } from './em-memoria/registro-de-inutilizacoes-em-memoria'
import { RegistroDeNotasEmMemoria, umRegistro } from './em-memoria/registro-de-notas-em-memoria'

const SERIE = { cnpj: '11222333000181', ambiente: 2, modelo: 55, serie: 1 }
let notas: RegistroDeNotasEmMemoria
let faixas: RegistroDeInutilizacoesEmMemoria
let numeracao: NumeracaoEmMemoria
beforeEach(() => {
  notas = new RegistroDeNotasEmMemoria()
  faixas = new RegistroDeInutilizacoesEmMemoria(notas.contadores)
  notas.faixas = faixas
  numeracao = new NumeracaoEmMemoria(notas, faixas)
})
const semear = (proximoNumero: number, mudar: Partial<typeof SERIE> = {}) =>
  new SemearNumeracao(numeracao, opcoesDeTeste()).executar({ ...SERIE, ...mudar, proximoNumero })
const consultar = () => new ConsultarNumeracao(numeracao).executar(SERIE)

describe('SemearNumeracao e ConsultarNumeracao', () => {
  it('1. série nova → criada (numeroInicial = proximo); maior → avança e os pulados aparecem; igual → 200; menor → 409 NUMERACAO_NAO_VOLTA', async () => {
    const criada = await semear(10)
    expect([criada.criadaAgora, criada.contador.numeroInicial, criada.contador.proximoNumero, criada.numerosParaInutilizar]).toEqual([true, 10, 10, []])
    const avancou = await semear(13)
    expect(avancou.criadaAgora).toBe(false)
    expect(avancou.numerosParaInutilizar).toEqual([10, 11, 12].map(numero => ({ numero, situacao: 'SEM_REGISTRO', ref: null })))
    expect((await semear(13)).criadaAgora).toBe(false)
    await expect(semear(12)).rejects.toMatchObject({
      codigo: 'NUMERACAO_NAO_VOLTA', tipo: 'CONFLITO',
      mensagem: 'O próximo número desta série já é 13. A numeração não volta para trás: números já dados podem ter virado nota. Para usar um número sem nota, informe-o no campo numero da emissão.',
    })
  })

  it('travas: modelo 65 e ambiente 1 → 409, sem criar contador', async () => {
    await expect(semear(1, { modelo: 65 })).rejects.toMatchObject({ codigo: 'MODELO_NAO_LIBERADO' })
    await expect(semear(1, { ambiente: 1 })).rejects.toMatchObject({ codigo: 'AMBIENTE_NAO_LIBERADO' })
    await expect(consultar()).rejects.toMatchObject({ codigo: 'NUMERACAO_NAO_INICIADA', tipo: 'NAO_ENCONTRADO' })
  })

  it('9. numerosParaInutilizar: inclui RECUSADA, REJEITADA comum e SEM_REGISTRO; exclui vivas, 539, 206 e faixas ENVIANDO/INUTILIZADA', async () => {
    await semear(1)
    await semear(13)
    notas.linhas.push(
      umRegistro({ ref: 'aut', numero: 1, situacao: 'AUTORIZADA' }),
      umRegistro({ ref: 'proc', numero: 2, situacao: 'PROCESSANDO' }),
      umRegistro({ ref: 'rec', numero: 3, situacao: 'RECUSADA' }),
      umRegistro({ ref: 'rej', numero: 4, situacao: 'REJEITADA', codigoSefaz: '225' }),
      umRegistro({ ref: 'q539', numero: 5, situacao: 'REJEITADA', codigoSefaz: '539' }),
      umRegistro({ ref: 'q206', numero: 6, situacao: 'REJEITADA', codigoSefaz: '206' }),
      umRegistro({ ref: 'rec-depois-rej', numero: 4, situacao: 'RECUSADA' }),
    )
    faixas.linhas.push(umaFaixa({ numeroInicial: 8, numeroFinal: 9, situacao: 'INUTILIZADA' }), umaFaixa({ numeroInicial: 10, numeroFinal: 10, situacao: 'ENVIANDO' }),
      umaFaixa({ numeroInicial: 11, numeroFinal: 11, situacao: 'RECUSADA' }))
    const situacao = await consultar()
    expect(situacao.numerosParaInutilizar).toEqual([
      { numero: 3, situacao: 'RECUSADA', ref: 'rec' },
      { numero: 4, situacao: 'REJEITADA', ref: 'rej' }, // a situação "mais forte" do número
      { numero: 7, situacao: 'SEM_REGISTRO', ref: null },
      { numero: 11, situacao: 'SEM_REGISTRO', ref: null }, // faixa RECUSADA não ocupa
      { numero: 12, situacao: 'SEM_REGISTRO', ref: null },
    ])
    expect(situacao.haMaisNumeros).toBe(false)
  })

  it('9. até 200 números; haMaisNumeros quando há mais', async () => {
    await semear(1)
    await semear(202)
    expect((await consultar()).numerosParaInutilizar).toHaveLength(200)
    expect((await consultar()).haMaisNumeros).toBe(true)
    // Exatamente 200 buracos (1 a 200): lista cheia e haMaisNumeros false.
    const exatos = new RegistroDeNotasEmMemoria()
    const f = new RegistroDeInutilizacoesEmMemoria(exatos.contadores)
    const n = new NumeracaoEmMemoria(exatos, f)
    await new SemearNumeracao(n, opcoesDeTeste()).executar({ ...SERIE, proximoNumero: 1 })
    const duzentos = await new SemearNumeracao(n, opcoesDeTeste()).executar({ ...SERIE, proximoNumero: 201 })
    expect([duzentos.numerosParaInutilizar.length, duzentos.haMaisNumeros]).toEqual([200, false])
  })
})

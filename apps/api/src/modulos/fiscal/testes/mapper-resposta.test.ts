// Testes do mapper de respostas 2xx da NotaBig: parte do /eu e conversão de nomes (fiscal FIS-01 §10.6).
import { describe, it, expect } from 'vitest'
import { ErroDoProvedor } from '../dominio/erros'
import { chavesEmCamelCase, lerConferencia, lerIdentidadeDoToken, lerNota } from '../infra/notabig/mapper-resposta'

const ID = '11111111-2222-4333-8444-555555555555'
// Um corpo do GET /eu como a NotaBig manda (nomes dela, em snake_case), com dados fictícios.
const corpoDoEu = {
  id: 7,
  nome: 'plataforma-exemplo',
  permissoes: ['nfe:emitir', 'certificados:gerir'],
  token_vence_em: '2027-03-11T12:00:00+00:00',
  campo_novo_da_notabig: 'qualquer coisa',
}

describe('lerIdentidadeDoToken', () => {
  it('1. corpo completo → IdentidadeDoToken nos nossos nomes; campo extra da NotaBig descartado', () => {
    expect(lerIdentidadeDoToken(200, corpoDoEu, ID)).toEqual({
      id: 7, nome: 'plataforma-exemplo', permissoes: ['nfe:emitir', 'certificados:gerir'], tokenVenceEm: '2027-03-11T12:00:00+00:00',
    })
  })

  it.each([
    ['sem permissoes', { ...corpoDoEu, permissoes: undefined }],
    ['permissoes que não é lista', { ...corpoDoEu, permissoes: 'nfe:emitir' }],
    ['token_vence_em sem fuso', { ...corpoDoEu, token_vence_em: '2027-03-11T12:00:00' }],
    ['corpo que não é objeto', 'ok'],
  ])('2. %s → INCERTO (resposta inesperada) com o status', (_caso, corpo) => {
    let erro: unknown
    try { lerIdentidadeDoToken(200, corpo, ID) } catch (e) { erro = e }
    expect(erro).toBeInstanceOf(ErroDoProvedor)
    expect((erro as ErroDoProvedor).desfecho).toBe('INCERTO')
    expect((erro as ErroDoProvedor).statusHttp).toBe(200)
  })
})

describe('chavesEmCamelCase', () => {
  it('3. troca as chaves snake_case por camelCase, recursivamente, sem mexer nos valores', () => {
    expect(chavesEmCamelCase({ valor_total: 1, itens: [{ codigo_produto: 'a_b' }], ja_camel: { aB_c: null } }))
      .toEqual({ valorTotal: 1, itens: [{ codigoProduto: 'a_b' }], jaCamel: { aBC: null } })
    expect(chavesEmCamelCase('texto_com_sublinhado')).toBe('texto_com_sublinhado')
    expect(chavesEmCamelCase([1, 'x_y'])).toEqual([1, 'x_y'])
  })
})

// ── Nota (fiscal FIS-04 §10.5 item 2 e 6) ─────────────────────────────────────────
describe('lerNota', () => {
  const nota = { ref: 'teste-0001', situacao: 'autorizada', codigo_sefaz: '100', motivo: 'Autorizado', chave: '3'.repeat(44), serie: 1, numero: 1, protocolo: '1352', modelo: 55, ja_existia: true }

  it('2. traduz os nomes e a situação; ausentes viram null; campo extra é descartado', () => {
    expect(lerNota(200, { ...nota, campo_extra: 'x' }, ID)).toEqual({
      ref: 'teste-0001', situacao: 'AUTORIZADA', codigoSefaz: '100', motivo: 'Autorizado', chave: '3'.repeat(44),
      serie: 1, numero: 1, protocolo: '1352', modelo: 55, jaExistia: true,
    })
    const minima = { ref: 'teste-0001', situacao: 'processando', serie: 1, numero: 1, modelo: 55 }
    expect(lerNota(202, minima, ID)).toEqual({
      ref: 'teste-0001', situacao: 'PROCESSANDO', codigoSefaz: null, motivo: null, chave: null, serie: 1, numero: 1, protocolo: null, modelo: 55, jaExistia: null,
    })
  })

  it.each([['sem situacao', { ...nota, situacao: undefined }], ['situação desconhecida', { ...nota, situacao: 'perdida' }]])(
    '6. %s → INCERTO (resposta inesperada)', (_caso, corpo) => {
      expect(() => lerNota(200, corpo, ID)).toThrow(expect.objectContaining({ desfecho: 'INCERTO', statusHttp: 200 }))
    })
})

// Uma conferência como a NotaBig manda (nomes dela, em snake_case), com dados fictícios.
// "itens" muda de um teste para o outro: lista (como a resposta real já veio) ou inteiro (como o OpenAPI diz).
const conferenciaDaNotabig = (itens: unknown) => ({
  confere: true, modelo: 55, chave: '3'.repeat(44), xml: '<NFe/>', itens, totais: { valor_nota: '10.00' },
})

describe('lerConferencia (itens como lista OU como número, DV-37)', () => {
  it('1. itens como LISTA → chaves em camelCase, como sempre', () => {
    expect(lerConferencia(200, conferenciaDaNotabig([{ numero_item: 1, valor_total: '10.00' }]), ID)).toEqual({
      confere: true, modelo: 55, chave: '3'.repeat(44), xml: '<NFe/>',
      itens: [{ numeroItem: 1, valorTotal: '10.00' }], totais: { valorNota: '10.00' },
    })
  })

  it('2. itens como NÚMERO (quantidade) → itens: [] e o resto da conferência intacto', () => {
    expect(lerConferencia(200, conferenciaDaNotabig(2), ID)).toEqual({
      confere: true, modelo: 55, chave: '3'.repeat(44), xml: '<NFe/>', itens: [], totais: { valorNota: '10.00' },
    })
  })

  it('3. itens ausente → itens: []; itens de outro tipo (texto) ou número quebrado → resposta inesperada', () => {
    const { itens: _semItens, ...semItens } = conferenciaDaNotabig(null)
    expect(lerConferencia(200, semItens, ID).itens).toEqual([])
    for (const estranho of ['dois itens', 1.5, null])
      expect(() => lerConferencia(200, conferenciaDaNotabig(estranho), ID), String(estranho)).toThrow(ErroDoProvedor)
  })
})

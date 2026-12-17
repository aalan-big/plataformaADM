// Testes da tradução do pedido da Focus para o da NotaBig (fiscal FIS-13 §10.B, casos 18 e 19).
import { describe, it, expect } from 'vitest'
import { traduzirPedido } from '../fiscal/traduzir-pedido'

const FICHA = { cnpj: '11222333000181', ambiente: 2 }
const payload = () => ({
  natureza_operacao: 'Venda', numero: 999, campo_que_a_plataforma_nao_conhece: { a: 1 },
  emitente: { cnpj: '11.222.333/0001-81', razao_social: 'X' }, items: [{ descricao: 'A' }],
})

describe('traduzirPedido', () => {
  it('18. ganha ambiente da ficha, modelo 55, série 1 e a ref; o CNPJ vem da ficha; o resto passa SEM alteração', () => {
    const pedido = traduzirPedido('venda-1', payload(), FICHA)
    expect(pedido).toMatchObject({
      ref: 'venda-1', ambiente: 2, modelo: 55, serie: 1, natureza_operacao: 'Venda',
      campo_que_a_plataforma_nao_conhece: { a: 1 }, items: [{ descricao: 'A' }], emitente: { cnpj: '11222333000181', razao_social: 'X' },
    })
  })

  it('17. o "numero" do ERP é descartado (a plataforma dá o próximo da série)', () => {
    expect(traduzirPedido('v', payload(), FICHA)).not.toHaveProperty('numero')
  })

  it('a série do ERP vale quando vier; série inválida cai para 1', () => {
    expect(traduzirPedido('v', { ...payload(), serie: 3 }, FICHA).serie).toBe(3)
    expect(traduzirPedido('v', { ...payload(), serie: '2' }, FICHA).serie).toBe(2)
    expect(traduzirPedido('v', { ...payload(), serie: 'abc' }, FICHA).serie).toBe(1)
  })

  it('o ambiente é SEMPRE o da ficha, mesmo que o ERP mande outro', () => {
    expect(traduzirPedido('v', { ...payload(), ambiente: 1 }, FICHA).ambiente).toBe(2)
  })

  it('sem emitente no payload, o emitente da ficha é preenchido', () => {
    const { emitente: _, ...semEmitente } = payload()
    expect(traduzirPedido('v', semEmitente, FICHA).emitente).toEqual({ cnpj: '11222333000181' })
  })

  it('19. CNPJ do emitente diferente da ficha é recusado (sem chamar nada)', () => {
    const outro = { ...payload(), emitente: { cnpj: '99888777000166' } }
    expect(() => traduzirPedido('v', outro, FICHA)).toThrowError(expect.objectContaining({ codigo: 'CNPJ_DIFERENTE_DA_LICENCA' }))
  })
})

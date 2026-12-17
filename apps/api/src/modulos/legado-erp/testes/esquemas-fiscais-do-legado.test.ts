// A cópia dos schemas do fiscal (fiscal/esquemas-do-legado.ts) responde IGUAL ao original do legado
// (packages/schemas/src/fiscal), em corpos válidos e inválidos. O original só pode ser importado aqui,
// no teste (o apps/api compilado não carrega o pacote). Se alguém mudar o schema no legado, este teste quebra.
// Exceção de propósito: a inutilização exige "uf" (FIS-13, Revisão 2); ela é testada à parte.
import { describe, it, expect } from 'vitest'
import * as original from '@startbig/schemas'
import * as copia from '../fiscal/esquemas-do-legado'

const corpos: Record<string, unknown[]> = {
  refNotaSchema: ['venda-1', ' venda-1 ', '', 'a'.repeat(51), 'venda com espaco', 'a/b', undefined, 5],
  chaveIdempotenciaSchema: ['12345678', '1234567', 'x'.repeat(200), 'x'.repeat(201), '  12345678  ', undefined],
  emitirNotaSchema: [
    { ref: 'v-1', payload: { items: [{ descricao: 'A' }], campo_novo: 1 } },
    { ref: 'v-1', payload: { items: [] } },
    { ref: 'v-1', payload: {} },
    { payload: { items: [{}] } },
    { ref: 'v 1', payload: { items: [{}] } },
    null,
  ],
  cancelarNotaSchema: [
    { ref: 'v-1', justificativa: 'Cancelamento por erro de digitacao' },
    { ref: 'v-1', justificativa: 'curta' },
    { ref: 'v-1', justificativa: '               x' },
    {},
  ],
  enviarCertificadoSchema: [
    { arquivo_base64: 'QUJD', senha: ' com espaco ' },
    { arquivo_base64: '', senha: '' },
    { arquivo_base64: 'x'.repeat(200_001), senha: 'x' },
    {},
  ],
  ativarEmissaoSchema: [
    { emitente: { cnpj: '11222333000181', razao_social: 'X', extra: 1 }, arquivo_base64: 'QUJD', senha: 's', email: 'a@b.c', nfse_login_prefeitura: 'l' },
    { emitente: {}, arquivo_base64: 'QUJD', senha: 's' },
    { emitente: { cnpj: ' ' }, arquivo_base64: 'QUJD', senha: 's' },
    { arquivo_base64: 'QUJD', senha: 's' },
    { emitente: { cnpj: '1' }, arquivo_base64: 'QUJD', senha: 's', email: 'x'.repeat(256) },
  ],
  cadastrarCscSchema: [
    { csc_id: '000001', csc_token: 'ABC' },
    { csc_id: '1234567', csc_token: 'ABC' },
    { csc_id: 'abc', csc_token: '' },
    { csc_id: '1', csc_token: 'x'.repeat(201) },
    {},
  ],
  cartaCorrecaoSchema: [
    { ref: 'v-1', correcao: 'Corrigindo o endereco do destinatario' },
    { ref: 'v-1', correcao: 'curta' },
    { ref: 'v-1', correcao: 'x'.repeat(1001) },
    { correcao: 'Corrigindo o endereco do destinatario' },
  ],
}

describe('esquemas do fiscal copiados para o legado-erp', () => {
  for (const [nome, lista] of Object.entries(corpos)) {
    it(`${nome} responde igual ao original (dados e problemas do Zod)`, () => {
      const daCopia = (copia as Record<string, { safeParse: (v: unknown) => any }>)[nome]!
      const doLegado = (original as unknown as Record<string, { safeParse: (v: unknown) => any }>)[nome]!
      for (const corpo of lista) {
        const a = daCopia.safeParse(corpo)
        const b = doLegado.safeParse(corpo)
        expect(a.success, JSON.stringify(corpo)).toBe(b.success)
        if (a.success && b.success) expect(a.data).toEqual(b.data)
        if (!a.success && !b.success) expect(a.error.issues).toEqual(b.error.issues)
      }
    })
  }

  describe('inutilizarSchema: igual ao original, MAIS a uf obrigatória', () => {
    const base = { serie: 1, numero_inicial: 20, numero_final: 25, justificativa: 'Numeros pulados por falha no sistema' }

    it('com uf válida, responde igual ao original (a uf passa adiante no objeto)', () => {
      for (const extra of [{}, { ano: 2026 }, { ano: '2025' }, { campo_novo: 1 }]) {
        const corpo = { ...base, ...extra, uf: 'CE' }
        const a = copia.inutilizarSchema.safeParse(corpo)
        const b = original.inutilizarSchema.safeParse(corpo)
        expect(a.success).toBe(true)
        expect(a.data).toEqual(b.data)
      }
    })

    it('com problemas nos outros campos, os problemas são os do original (e uf válida não acrescenta nada)', () => {
      for (const ruim of [{ ...base, numero_final: 10 }, { ...base, justificativa: 'curta' }, { ...base, serie: 1000 }, { ...base, numero_inicial: 0 }]) {
        const corpo = { ...ruim, uf: 'CE' }
        const a = copia.inutilizarSchema.safeParse(corpo)
        const b = original.inutilizarSchema.safeParse(corpo)
        expect(a.success).toBe(false)
        expect(a.error!.issues).toEqual(b.error!.issues)
      }
    })

    it('sem uf, com uf vazia ou que não é UF: 400 com a mensagem "A UF do emitente é obrigatória." no campo uf', () => {
      for (const uf of [undefined, '', 'ce', 'XX', 5, null]) {
        const r = copia.inutilizarSchema.safeParse({ ...base, ...(uf === undefined ? {} : { uf }) })
        expect(r.success).toBe(false)
        expect(r.error!.issues.map(p => ({ campo: p.path.join('.'), mensagem: p.message }))).toEqual([{ campo: 'uf', mensagem: 'A UF do emitente é obrigatória.' }])
      }
    })
  })
})

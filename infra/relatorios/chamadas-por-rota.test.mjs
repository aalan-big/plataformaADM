// Testes do relatório (PLAT-08 §10.2). Rodar: node --test infra/relatorios/chamadas-por-rota.test.mjs
import { describe, it } from 'node:test'
import assert from 'node:assert/strict'
import { resumir } from './chamadas-por-rota.mjs'

const linha = (rota, duracaoMs, extra = {}) =>
  JSON.stringify({ tipo: 'chamada', quando: '2026-12-01T10:00:00.000Z', metodo: 'GET', rota, status: 200, duracaoMs, erpVersao: null, ...extra })

describe('relatório de chamadas', () => {
  it('1. p50 e p95 por rota', () => {
    const linhas = [10, 20, 30, 40, 1000].map(d => linha('/erp/backup/status', d))
    const [rota] = resumir(linhas, {}).rotas
    assert.deepEqual(rota, { rota: 'GET /erp/backup/status', total: 5, erros5xx: 0, p50: 30, p95: 1000 })
  })

  it('2. ignora linhas que não são JSON ou não são "chamada"', () => {
    const linhas = ['texto solto do Nest', JSON.stringify({ tipo: 'outra' }), linha('/x', 5)]
    assert.equal(resumir(linhas, {}).rotas.length, 1)
  })

  it('3. --prefixo filtra as rotas; versões e 5xx são contados', () => {
    const linhas = [linha('/erp/a', 1, { erpVersao: '2.14.0' }), linha('/erp/a', 1, { status: 503 }), linha('/clientes', 1)]
    const { rotas, versoes } = resumir(linhas, { prefixo: '/erp' })
    assert.deepEqual(rotas.map(r => [r.rota, r.erros5xx]), [['GET /erp/a', 1]])
    assert.deepEqual(versoes, [{ chave: 'GET /erp/a | 2.14.0', total: 1 }, { chave: 'GET /erp/a | sem versão', total: 1 }])
  })
})

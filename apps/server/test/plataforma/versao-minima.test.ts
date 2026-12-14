/**
 * PLAT-09 — aviso de versão mínima: com ERP_VERSAO_MINIMA definida e o ERP mandando
 * uma versão menor, as rotas /erp/* e /licenca/* respondem 426 ERP_DESATUALIZADO.
 * Sem o cabeçalho (ERP antigo) ou sem mínimo configurado, nada muda.
 */
import { describe, it, before, after, beforeEach, afterEach } from 'node:test'
import assert from 'node:assert/strict'
import express from 'express'
import type { Server } from 'node:http'
import { lerVersao, versaoMenor, versaoMinima } from '../../src/core/middleware/versao-minima'

// App Express com o middleware montado como no main.ts e três rotas de exemplo.
const appExpress = express()
appExpress.use(['/erp', '/licenca'], versaoMinima)
appExpress.get('/erp/x', (_req, res) => { res.json({ ok: true }) })
appExpress.post('/licenca/conectar', (_req, res) => { res.json({ ok: true }) })
appExpress.get('/backups', (_req, res) => { res.json({ ok: true }) })

let servidor: Server
let url: string
const avisoOriginal = console.warn
let avisos: string[] = []

before(async () => {
  servidor = await new Promise<Server>(pronto => { const s = appExpress.listen(0, () => pronto(s)) })
  url = `http://127.0.0.1:${(servidor.address() as { port: number }).port}`
  console.warn = (texto: unknown) => { avisos.push(String(texto)) }
})
after(async () => {
  console.warn = avisoOriginal
  await new Promise(fechou => servidor.close(fechou))
})
beforeEach(() => { avisos = [] })
afterEach(() => { delete process.env.ERP_VERSAO_MINIMA })

async function chamar(caminho: string, versao?: string, metodo = 'GET') {
  const resposta = await fetch(url + caminho, { method: metodo, headers: versao ? { 'X-ERP-Versao': versao } : {} })
  return { status: resposta.status, corpo: await resposta.json() }
}

describe('versão mínima do ERP (PLAT-09)', () => {
  it('1. lerVersao e versaoMenor: os mesmos casos do sistema novo', () => {
    assert.deepEqual(lerVersao('2.14.0'), [2, 14, 0])
    for (const invalida of ['2.14', '', 'v2.14.0', undefined]) assert.equal(lerVersao(invalida), null)
    assert.equal(versaoMenor([2, 9, 0], [2, 14, 0]), true)
    assert.equal(versaoMenor([2, 14, 0], [2, 14, 0]), false)
    assert.equal(versaoMenor([3, 0, 0], [2, 99, 99]), false)
  })

  it('2. versão menor que a mínima numa rota /erp → 426 no formato do legado', async () => {
    process.env.ERP_VERSAO_MINIMA = '2.14.0'
    assert.deepEqual(await chamar('/erp/x?a=1', '2.9.0'), {
      status: 426,
      corpo: { statusCode: 426, path: '/erp/x?a=1', message: 'Atualize o StartBIG para continuar.', codigo: 'ERP_DESATUALIZADO' },
    })
  })

  it('3. versão igual ou maior passa', async () => {
    process.env.ERP_VERSAO_MINIMA = '2.14.0'
    assert.equal((await chamar('/erp/x', '2.14.0')).status, 200)
    assert.equal((await chamar('/erp/x', '3.0.0')).status, 200)
  })

  it('4. ERP antigo, sem o cabeçalho, passa', async () => {
    process.env.ERP_VERSAO_MINIMA = '2.14.0'
    assert.equal((await chamar('/erp/x')).status, 200)
  })

  it('5. mínima inválida: passa e avisa uma vez só', async () => {
    process.env.ERP_VERSAO_MINIMA = '2.14'
    assert.equal((await chamar('/erp/x', '1.0.0')).status, 200)
    assert.equal((await chamar('/erp/x', '1.0.0')).status, 200)
    assert.equal(avisos.filter(a => a.includes('ERP_VERSAO_MINIMA')).length, 1)
  })

  it('6. /licenca/* também é coberta; o painel (/backups) não', async () => {
    process.env.ERP_VERSAO_MINIMA = '2.14.0'
    assert.equal((await chamar('/licenca/conectar', '1.0.0', 'POST')).status, 426)
    assert.equal((await chamar('/backups', '1.0.0')).status, 200)
  })

  it('sem ERP_VERSAO_MINIMA, nada muda', async () => {
    assert.equal((await chamar('/erp/x', '0.0.1')).status, 200)
  })
})

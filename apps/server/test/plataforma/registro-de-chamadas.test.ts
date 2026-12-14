/**
 * PLAT-08 — o legado escreve UMA linha JSON por chamada (rota, status, tempo,
 * versão do ERP), sem corpo, query string, token ou cookie. Nenhuma resposta muda.
 */
import { describe, it, before, after, beforeEach } from 'node:test'
import assert from 'node:assert/strict'
import express from 'express'
import type { Server } from 'node:http'
import { registroDeChamadas } from '../../src/core/middleware/registro-de-chamadas'

// O middleware é do Express: o teste usa um app Express com uma rota no mesmo
// formato de uma rota real do painel (os testes do legado não compilam decorators).
const appExpress = express()
appExpress.use(registroDeChamadas) // como no main.ts
appExpress.get('/backups/:licencaId/eventos', (req, res) => {
  res.json({ licencaId: req.params.licencaId })
})

let servidor: Server
let url: string
let linhas: Record<string, unknown>[] = []
const logOriginal = console.log

before(async () => {
  // Porta 0 = o sistema escolhe uma livre.
  servidor = await new Promise<Server>(pronto => { const s = appExpress.listen(0, () => pronto(s)) })
  const endereco = servidor.address() as { port: number }
  url = `http://127.0.0.1:${endereco.port}`
  // Captura o que o middleware escreve (ele usa console.log, como o resto do legado).
  console.log = (texto: unknown) => {
    try { linhas.push(JSON.parse(String(texto))) } catch { /* ignora o que não é JSON */ }
  }
})

after(async () => {
  console.log = logOriginal
  await new Promise(fechou => servidor.close(fechou))
})

beforeEach(() => { linhas = [] })

// A linha é escrita quando a resposta termina; espera um pouco por ela.
async function chamadas() {
  for (let i = 0; i < 50 && !linhas.some(l => l.tipo === 'chamada'); i++) await new Promise(r => setTimeout(r, 10))
  return linhas.filter(l => l.tipo === 'chamada')
}

describe('registroDeChamadas (PLAT-08)', () => {
  it('1. grava a rota-padrão, sem o id do cliente', async () => {
    await fetch(`${url}/backups/abc-123/eventos`)
    const [linha] = await chamadas()
    assert.equal(linha.rota, '/backups/:licencaId/eventos')
    assert.equal(linha.metodo, 'GET')
    assert.equal(linha.status, 200)
    assert.equal(typeof linha.duracaoMs, 'number')
    assert.ok(!JSON.stringify(linha).includes('abc-123'))
  })

  it('2. grava a versão do ERP quando vem; null quando não vem', async () => {
    await fetch(`${url}/backups/x/eventos`, { headers: { 'X-ERP-Versao': '2.14.0' } })
    assert.equal((await chamadas())[0].erpVersao, '2.14.0')
    linhas = []
    await fetch(`${url}/backups/x/eventos`)
    assert.equal((await chamadas())[0].erpVersao, null)
  })

  it('3. nunca grava token, cookie nem query string', async () => {
    await fetch(`${url}/backups/x/eventos?chave=XYZ-SECRETA`, { headers: { Authorization: 'Bearer token-secreto', Cookie: 'token=token-secreto' } })
    const texto = JSON.stringify(await chamadas())
    assert.ok(!texto.includes('token-secreto'))
    assert.ok(!texto.includes('XYZ-SECRETA'))
  })

  it('4. rota inexistente: status 404 e só o primeiro pedaço do caminho', async () => {
    await fetch(`${url}/nao-existe/123/abc`)
    const [linha] = await chamadas()
    assert.equal(linha.status, 404)
    assert.equal(linha.rota, '/nao-existe/*')
  })

  it('a resposta não muda', async () => {
    const resposta = await fetch(`${url}/backups/abc/eventos`)
    assert.deepEqual(await resposta.json(), { licencaId: 'abc' })
  })
})

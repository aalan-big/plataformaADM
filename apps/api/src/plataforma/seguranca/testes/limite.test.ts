// Testes do limite de requisições (PLAT-04 §10.4). App próprio: a contagem é por IP.
import { describe, it, expect, beforeAll, afterAll } from 'vitest'
import type { INestApplication } from '@nestjs/common'
import { subirAppDeTeste, tokenDoErp } from './apoio'

let app: INestApplication
let url: string

beforeAll(async () => { ({ app, url } = await subirAppDeTeste()) })
afterAll(async () => { await app.close() })

// A contagem é por ROTA e por IP (é assim que o @nestjs/throttler conta, no legado também).
describe('limite de 100 requisições por minuto por rota e por IP', () => {
  it('1. a 101ª requisição recebe 429 LIMITE_EXCEDIDO', async () => {
    for (let i = 0; i < 100; i++) expect((await fetch(`${url}/v2/publica`)).status).toBe(200)
    const resposta = await fetch(`${url}/v2/publica`)
    expect(resposta.status).toBe(429)
    expect(await resposta.json()).toEqual({ erro: { codigo: 'LIMITE_EXCEDIDO', mensagem: 'Muitas requisições. Aguarde um minuto.', detalhes: null } })
  })

  it('2. numa rota antiga, o 429 sai no formato do legado', async () => {
    const chamarRotaAntiga = () => fetch(`${url}/erp/teste`, { method: 'POST', headers: { Authorization: `Bearer ${tokenDoErp()}` } })
    for (let i = 0; i < 100; i++) expect((await chamarRotaAntiga()).status).toBe(201)
    const resposta = await chamarRotaAntiga()
    expect(resposta.status).toBe(429)
    expect(await resposta.json()).toEqual({ statusCode: 429, path: '/erp/teste', message: 'ThrottlerException: Too Many Requests' })
  })

  it('3. atrás do nginx (conexão do próprio servidor), o IP vem do X-Forwarded-For', async () => {
    // Outro IP no X-Forwarded-For = outra contagem: esta passa mesmo com o IP local já no limite.
    const resposta = await fetch(`${url}/v2/publica`, { headers: { 'X-Forwarded-For': '203.0.113.10' } })
    expect(resposta.status).toBe(200)
  })
})

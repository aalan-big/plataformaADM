// Testes do guard global de segurança (PLAT-04 §10.2).
import { describe, it, expect, beforeAll, afterAll, afterEach } from 'vitest'
import jwt from 'jsonwebtoken'
import type { INestApplication } from '@nestjs/common'
import { SEGREDO_DO_ADMIN, configuracaoDeTeste, subirAppDeTeste, tokenDoAdmin, tokenDoErp, chaves } from './apoio'

let app: INestApplication
let url: string

beforeAll(async () => { ({ app, url } = await subirAppDeTeste()) })
afterAll(async () => { await app.close() })
afterEach(() => { configuracaoDeTeste.ERP_VERSAO_MINIMA = undefined })

async function chamar(caminho: string, cabecalhos: Record<string, string> = {}, metodo = 'GET') {
  const resposta = await fetch(url + caminho, { method: metodo, headers: cabecalhos })
  return { status: resposta.status, corpo: await resposta.json() }
}

describe('GuardaDeRotas', () => {
  it('1. rota pública passa sem token', async () => {
    expect((await chamar('/v2/publica')).status).toBe(200)
  })

  it('2. rota do admin: sem token 401, token certo 200 com req.admin, segredo errado 401', async () => {
    expect(await chamar('/v2/admin')).toEqual({ status: 401, corpo: { erro: { codigo: 'NAO_AUTENTICADO', mensagem: 'Token não fornecido.', detalhes: null } } })
    const certo = await chamar('/v2/admin', { Authorization: `Bearer ${tokenDoAdmin()}` })
    expect(certo).toMatchObject({ status: 200, corpo: { data: { userId: 'adm-1', role: 'ADMIN' } } })
    const errado = await chamar('/v2/admin', { Authorization: `Bearer ${tokenDoAdmin('outro-segredo-qualquer')}` })
    expect(errado.status).toBe(401)
    expect(errado.corpo.erro.mensagem).toBe('Token inválido ou expirado.')
  })

  it('2b. rota do admin: token válido sem papel ADMIN → 403 SEM_PERMISSAO; token inválido ou ausente segue 401', async () => {
    const semPapelDeAdmin = [
      ['papel CLIENTE', tokenDoAdmin(SEGREDO_DO_ADMIN, 'CLIENTE')],
      ['papel em minúsculas', tokenDoAdmin(SEGREDO_DO_ADMIN, 'admin')], // a comparação é exata: só "ADMIN"
      ['token sem papel', tokenDoAdmin(SEGREDO_DO_ADMIN, null)],
    ] as const
    for (const [descricao, token] of semPapelDeAdmin) {
      const resposta = await chamar('/v2/admin', { Authorization: `Bearer ${token}` })
      expect(resposta, descricao).toEqual({
        status: 403,
        corpo: { erro: { codigo: 'SEM_PERMISSAO', mensagem: 'Acesso negado: Você não possui permissão para acessar este recurso.', detalhes: null } },
      })
    }
    // O 401 continua o mesmo para quem nem provou quem é (a ordem importa: primeiro o token, depois o papel).
    expect((await chamar('/v2/admin')).status).toBe(401)
    expect((await chamar('/v2/admin', { Authorization: `Bearer ${tokenDoAdmin('outro-segredo-qualquer', 'CLIENTE')}` })).status).toBe(401)
  })

  it('2c. rota do admin no formato antigo: sem papel ADMIN → 403 com a mensagem do legado (e o código novo); com papel → 200', async () => {
    const cliente = await chamar('/erp/admin-legado', { Authorization: `Bearer ${tokenDoAdmin(SEGREDO_DO_ADMIN, 'CLIENTE')}` })
    expect(cliente).toEqual({
      status: 403,
      corpo: { statusCode: 403, path: '/erp/admin-legado', message: 'Acesso negado: Você não possui permissão para acessar este recurso.', codigo: 'SEM_PERMISSAO' },
    })
    expect((await chamar('/erp/admin-legado', { Authorization: `Bearer ${tokenDoAdmin()}` })).status).toBe(200)
  })

  it('3. rota do ERP no /v2: token + versão; sem versão 400; versão abaixo da mínima 426', async () => {
    expect((await chamar('/v2/erp/teste')).status).toBe(401)
    const comTudo = await chamar('/v2/erp/teste', { Authorization: `Bearer ${tokenDoErp()}`, 'X-ERP-Versao': '2.14.0' })
    expect(comTudo).toEqual({ status: 200, corpo: { data: { licencaId: 'lic-1', hwid: 'HWID-1' } } })
    const semVersao = await chamar('/v2/erp/teste', { Authorization: `Bearer ${tokenDoErp()}` })
    expect(semVersao).toMatchObject({ status: 400, corpo: { erro: { codigo: 'ERP_VERSAO_AUSENTE' } } })
    configuracaoDeTeste.ERP_VERSAO_MINIMA = '3.0.0'
    const velha = await chamar('/v2/erp/teste', { Authorization: `Bearer ${tokenDoErp()}`, 'X-ERP-Versao': '2.14.0' })
    expect(velha).toEqual({ status: 426, corpo: { erro: { codigo: 'ERP_DESATUALIZADO', mensagem: 'Atualize o StartBIG para continuar.', detalhes: null } } })
  })

  it('4. rota antiga do ERP: sem versão passa; token inválido sai no formato do legado', async () => {
    const semVersao = await chamar('/erp/teste', { Authorization: `Bearer ${tokenDoErp()}` }, 'POST')
    expect(semVersao).toEqual({ status: 201, corpo: { licencaId: 'lic-1', hwid: 'HWID-1' } })
    const invalido = await chamar('/erp/teste', { Authorization: 'Bearer nao-e-um-token' }, 'POST')
    expect(invalido).toEqual({ status: 401, corpo: { statusCode: 401, path: '/erp/teste', message: 'Token de licença inválido ou expirado.' } })
    const semToken = await chamar('/erp/teste', {}, 'POST')
    expect(semToken.corpo).toEqual({ statusCode: 401, path: '/erp/teste', message: 'Token de licença não fornecido.' })
    configuracaoDeTeste.ERP_VERSAO_MINIMA = '3.0.0'
    const velha = await chamar('/erp/teste', { Authorization: `Bearer ${tokenDoErp()}`, 'X-ERP-Versao': '2.14.0' }, 'POST')
    expect(velha).toEqual({ status: 426, corpo: { statusCode: 426, path: '/erp/teste', message: 'Atualize o StartBIG para continuar.', codigo: 'ERP_DESATUALIZADO' } })
  })

  it('5. ataque de troca de algoritmo: token HS256 assinado com a chave pública é recusado', async () => {
    const falsificado = jwt.sign({ licencaId: 'lic-1', hwid: 'HWID-1' }, chaves.publicKey, { algorithm: 'HS256' })
    expect((await chamar('/v2/erp/teste', { Authorization: `Bearer ${falsificado}`, 'X-ERP-Versao': '2.14.0' })).status).toBe(401)
  })

  it('6. token expirado é recusado', async () => {
    // exp no passado (há 60 segundos); assinado direto, sem expiresIn.
    const expirado = jwt.sign({ licencaId: 'lic-1', hwid: 'HWID-1', exp: Math.floor(Date.now() / 1000) - 60 }, chaves.privateKey, { algorithm: 'RS256' })
    expect((await chamar('/v2/erp/teste', { Authorization: `Bearer ${expirado}`, 'X-ERP-Versao': '2.14.0' })).status).toBe(401)
  })

  it('7. carimbo na classe vale para o método; o carimbo do método vence', async () => {
    expect((await chamar('/v2/misto/admin')).status).toBe(401)
    expect((await chamar('/v2/misto/publica')).status).toBe(200)
  })
})

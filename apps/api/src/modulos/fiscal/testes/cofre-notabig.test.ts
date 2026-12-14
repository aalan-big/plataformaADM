// Testes do adaptador CofreNotabig contra a NotaBig falsa (fiscal FIS-02 §10.5). Sem rede.
import { describe, it, expect, beforeAll, afterAll, beforeEach } from 'vitest'
import { Segredo } from '../aplicacao/portas/cofre-de-certificados'
import { ErroDoProvedor } from '../dominio/erros'
import { ClienteHttpNotabig } from '../infra/notabig/cliente-http'
import { CofreNotabig } from '../infra/notabig/cofre-notabig'
import { logCapturado } from './apoio/log-capturado'
import { subirNotabigFalsa, type NotabigFalsa } from './apoio/notabig-falsa'

const TOKEN = '1|nbk_token-de-mentira-para-teste'
const BASE64 = 'Q0VSVElGSUNBRE8tREUtTUVOVElSQQ==' // "CERTIFICADO-DE-MENTIRA" em base64
const SENHA = 'senha-de-mentira-123'
const contexto = { idDaRequisicao: '11111111-2222-4333-8444-555555555555', requisicaoId: 'req-1', quem: 'adm-1' }
const certificadoDaNotabig = {
  cnpj: '11222333000181', titular: 'EMPRESA EXEMPLO LTDA:11222333000181', numero_serie: '0a1b2c3d4e5f', impressao_digital: 'f'.repeat(64),
  valido_de: '2026-01-10T00:00:00-03:00', valido_ate: '2027-01-10T23:59:59-03:00', vence_em_dias: 29,
}
const nossoCertificado = {
  cnpj: '11222333000181', titular: 'EMPRESA EXEMPLO LTDA:11222333000181', numeroSerie: '0a1b2c3d4e5f', impressaoDigital: 'f'.repeat(64),
  validoDe: '2026-01-10T00:00:00-03:00', validoAte: '2027-01-10T23:59:59-03:00', venceEmDias: 29,
}

let falsa: NotabigFalsa
beforeAll(async () => { falsa = await subirNotabigFalsa() })
afterAll(async () => { await falsa.fechar() })
beforeEach(() => {
  falsa.pedidos.length = 0
  falsa.responder = () => ({ status: 200, corpo: certificadoDaNotabig })
})

function montar(tempoMaximoMs = 2000) {
  const log = logCapturado()
  const cliente = new ClienteHttpNotabig({ NOTABIG_URL_BASE: falsa.url, NOTABIG_TOKEN: TOKEN, NOTABIG_CHAVE_TESTE: 'chave-x', NOTABIG_TIMEOUT_MS: tempoMaximoMs }, log.logger)
  return { cofre: new CofreNotabig(cliente), log }
}
const envio = () => ({ ...contexto, cnpj: '11222333000181', certificado: new Segredo(BASE64), senha: new Segredo(SENHA) })

async function erroDe(promessa: Promise<unknown>): Promise<ErroDoProvedor> {
  const erro = await promessa.then(() => null, (e: unknown) => e)
  expect(erro).toBeInstanceOf(ErroDoProvedor)
  return erro as ErroDoProvedor
}

describe('CofreNotabig', () => {
  it('1. cadastrar: a NotaBig recebe cnpj, certificado e senha REVELADOS, com os cabeçalhos da FIS-01', async () => {
    expect(await montar().cofre.cadastrar(envio())).toEqual(nossoCertificado)
    const recebido = falsa.pedidos[0]
    expect([recebido?.metodo, recebido?.caminho]).toEqual(['POST', '/api/v1/certificados'])
    expect(JSON.parse(recebido?.corpo ?? '')).toEqual({ cnpj: '11222333000181', certificado: BASE64, senha: SENHA })
    expect(recebido?.cabecalhos.authorization).toBe(`Bearer ${TOKEN}`)
    expect(recebido?.cabecalhos['x-request-id']).toBe(contexto.idDaRequisicao)
  })

  it('2. buscarAtivo: GET /certificados/{cnpj}; 404 → null e log com possivelChaveDeTeste', async () => {
    const { cofre, log } = montar()
    expect(await cofre.buscarAtivo({ ...contexto, cnpj: '11222333000181' })).toEqual(nossoCertificado)
    expect(falsa.pedidos[0]?.caminho).toBe('/api/v1/certificados/11222333000181')
    falsa.responder = () => ({ status: 404, corpo: { message: 'não encontrado' } })
    expect(await cofre.buscarAtivo({ ...contexto, cnpj: '11222333000181' })).toBeNull()
    expect(log.linhas().at(-1)).toMatchObject({ status: 404, rota: '/certificados/{cnpj}', possivelChaveDeTeste: true, cnpj: '11**********81' })
  })

  it('3. 422 com errors, 401, 403, 429, 500 e tempo esgotado → desfechos certos; o 422 traz os campos', async () => {
    falsa.responder = () => ({ status: 422, corpo: { message: 'Senha do certificado incorreta.', errors: { senha: ['Senha incorreta'] } } })
    const recusa = await erroDe(montar().cofre.cadastrar(envio()))
    expect([recusa.desfecho, recusa.message, recusa.camposRecusados]).toEqual(['RECUSADO_ANTES_DA_SEFAZ', 'Senha do certificado incorreta.', [{ campo: 'senha', mensagem: 'Senha incorreta' }]])
    for (const [status, desfecho] of [[401, 'CREDENCIAL_RECUSADA'], [403, 'CREDENCIAL_RECUSADA'], [429, 'LIMITE_EXCEDIDO'], [500, 'INCERTO']] as const) {
      falsa.responder = () => ({ status, corpo: { message: 'x' } })
      expect((await erroDe(montar().cofre.cadastrar(envio()))).desfecho, String(status)).toBe(desfecho)
      expect((await erroDe(montar().cofre.buscarAtivo({ ...contexto, cnpj: '11222333000181' }))).desfecho, `GET ${status}`).toBe(desfecho)
    }
    falsa.responder = () => 'nao-responder'
    expect((await erroDe(montar(50).cofre.cadastrar(envio()))).desfecho).toBe('INCERTO')
  })

  it('4. 200 sem valido_ate → INCERTO (resposta inesperada)', async () => {
    falsa.responder = () => ({ status: 200, corpo: { ...certificadoDaNotabig, valido_ate: undefined } })
    const erro = await erroDe(montar().cofre.cadastrar(envio()))
    expect([erro.desfecho, erro.statusHttp]).toEqual(['INCERTO', 200])
  })

  it('5. 200 com certificado, senha e um campo novo na resposta → nenhum dos três chega ao CertificadoAtivo', async () => {
    falsa.responder = () => ({ status: 200, corpo: { ...certificadoDaNotabig, certificado: BASE64, senha: SENHA, campo_novo: 'x' } })
    expect(await montar().cofre.cadastrar(envio())).toEqual(nossoCertificado)
  })

  it('6. log: rota /certificados, CNPJ mascarado e validoAte no sucesso; sem base64, senha nem token', async () => {
    const { cofre, log } = montar()
    await cofre.cadastrar(envio())
    expect(log.linhas()[0]).toMatchObject({ rota: '/certificados', cnpj: '11**********81', validoAte: '2027-01-10T23:59:59-03:00', status: 200, quem: 'adm-1' })
    const texto = log.texto()
    for (const proibido of [BASE64, SENHA, TOKEN, '11222333000181']) expect(texto, proibido).not.toContain(proibido)
  })
})

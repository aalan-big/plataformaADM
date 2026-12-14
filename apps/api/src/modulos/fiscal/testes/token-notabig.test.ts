// Testes do adaptador do GET /eu contra a NotaBig falsa (fiscal FIS-01 §10.7 item 5; critérios 12 e 13).
// Junta o adaptador de verdade, o cliente HTTP de verdade e o caso de uso: só a NotaBig é falsa.
import { describe, it, expect, beforeAll, afterAll, beforeEach } from 'vitest'
import { ConsultarToken } from '../aplicacao/consultar-token'
import { ErroDeNegocio } from '../../../plataforma/erros/erro-de-negocio'
import { ClienteHttpNotabig } from '../infra/notabig/cliente-http'
import { TokenNotabig } from '../infra/notabig/token-notabig'
import { logCapturado } from './apoio/log-capturado'
import { subirNotabigFalsa, type NotabigFalsa } from './apoio/notabig-falsa'
import { opcoesDeTeste, RelogioParado } from './em-memoria/portas-em-memoria'

const TOKEN = '1|nbk_token-de-mentira-para-teste'
const contexto = { idDaRequisicao: 'aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee', requisicaoId: 'aaaaaaaabbbb4ccc8dddeeeeeeeeeeee', quem: 'adm-1' }
const corpoDoEu = { id: 1, nome: 'plataforma-exemplo', permissoes: ['nfe:emitir'], token_vence_em: '2027-03-11T12:00:00+00:00' }

let falsa: NotabigFalsa
beforeAll(async () => { falsa = await subirNotabigFalsa() })
afterAll(async () => { await falsa.fechar() })
beforeEach(() => { falsa.pedidos.length = 0 })

// O caso de uso completo, falando com a NotaBig falsa.
function montar(tempoMaximoMs = 2000) {
  const log = logCapturado()
  const cliente = new ClienteHttpNotabig(
    { NOTABIG_URL_BASE: falsa.url, NOTABIG_TOKEN: TOKEN, NOTABIG_CHAVE_TESTE: 'chave-de-mentira', NOTABIG_TIMEOUT_MS: tempoMaximoMs },
    log.logger,
  )
  const casoDeUso = new ConsultarToken(new TokenNotabig(cliente), new RelogioParado(), opcoesDeTeste())
  return { casoDeUso, log }
}

// Roda e devolve o erro de negócio (com o código e os detalhes que viram a resposta).
async function erroDe(promessa: Promise<unknown>) {
  const erro = await promessa.then(() => null, (e: unknown) => e)
  expect(erro).toBeInstanceOf(ErroDeNegocio)
  return { codigo: (erro as ErroDeNegocio).codigo, tipo: (erro as ErroDeNegocio).tipo, detalhes: (erro as ErroDeNegocio).detalhes }
}

describe('TokenNotabig + ConsultarToken (NotaBig falsa)', () => {
  it('200 → a identidade nos nossos nomes, com o aviso', async () => {
    falsa.responder = () => ({ status: 200, corpo: corpoDoEu })
    const resposta = await montar().casoDeUso.executar(contexto)
    expect(resposta).toEqual({ id: 1, nome: 'plataforma-exemplo', permissoes: ['nfe:emitir'], tokenVenceEm: '2027-03-11T12:00:00+00:00', aviso: null })
    expect(falsa.pedidos[0]?.caminho).toBe('/api/v1/eu')
  })

  it('12. 401 → 503 CREDENCIAL_RECUSADA; 404 → 503 CONFIGURACAO_INVALIDA; 429 → 429; tempo esgotado → 503 SEM_RESPOSTA', async () => {
    falsa.responder = () => ({ status: 401, corpo: { message: 'token inválido' } })
    expect(await erroDe(montar().casoDeUso.executar(contexto))).toEqual({ codigo: 'NOTABIG_CREDENCIAL_RECUSADA', tipo: 'INDISPONIVEL', detalhes: null })
    falsa.responder = () => ({ status: 404, corpo: { message: 'não encontrado' } })
    expect(await erroDe(montar().casoDeUso.executar(contexto))).toEqual({ codigo: 'NOTABIG_CONFIGURACAO_INVALIDA', tipo: 'INDISPONIVEL', detalhes: null })
    falsa.responder = () => ({ status: 429, corpo: { message: 'calma' }, cabecalhos: { 'Retry-After': '17' } })
    expect(await erroDe(montar().casoDeUso.executar(contexto))).toEqual({ codigo: 'NOTABIG_LIMITE_DE_PEDIDOS', tipo: 'LIMITE_EXCEDIDO', detalhes: null })
    falsa.responder = () => 'nao-responder'
    expect(await erroDe(montar(50).casoDeUso.executar(contexto))).toEqual({ codigo: 'NOTABIG_SEM_RESPOSTA', tipo: 'INDISPONIVEL', detalhes: null })
  })

  it('13. o X-Request-Id recebido pela NotaBig é o idNaNotabig da linha de log, ao lado do id da plataforma', async () => {
    falsa.responder = () => ({ status: 200, corpo: corpoDoEu })
    const { casoDeUso, log } = montar()
    await casoDeUso.executar(contexto)
    const linha = log.linhas().find(l => l.tipo === 'notabig')
    expect(falsa.pedidos[0]?.cabecalhos['x-request-id']).toBe(linha?.idNaNotabig)
    expect(linha).toMatchObject({ idNaNotabig: contexto.idDaRequisicao, requisicaoId: contexto.requisicaoId })
  })
})

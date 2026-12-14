// Testes de CONTRATO da inutilização com a NotaBig falsa (fiscal FIS-07 §10.4): o adaptador
// (EmissorNotabig.inutilizar), o cliente HTTP e os mappers. Corpos do OpenAPI de referência,
// com dados fictícios (apoio/exemplos-notabig.ts).
import { describe, it, expect, beforeAll, afterAll, beforeEach } from 'vitest'
import type { PedidoDeInutilizacao } from '../aplicacao/portas/emissor-fiscal'
import { ErroDoProvedor } from '../dominio/erros'
import { ClienteHttpNotabig } from '../infra/notabig/cliente-http'
import { EmissorNotabig } from '../infra/notabig/emissor-notabig'
import { lerInutilizacao } from '../infra/notabig/mapper-resposta'
import { CNPJ_FICTICIO, inutilizacao } from './apoio/exemplos-notabig'
import { logCapturado } from './apoio/log-capturado'
import { subirNotabigFalsa, type NotabigFalsa } from './apoio/notabig-falsa'

const ID = '11111111-2222-4333-8444-555555555555'
const contexto = { idDaRequisicao: ID, requisicaoId: 'req-1', quem: 'adm-1' }
const JUSTIFICATIVA = 'Numeros pulados por falha no sistema'
const pedido: PedidoDeInutilizacao = {
  cnpj: CNPJ_FICTICIO, uf: 'CE', ambiente: 2, modelo: 55, serie: 1, numeroInicial: 20, numeroFinal: 25, ano: 2026, justificativa: JUSTIFICATIVA,
}

let falsa: NotabigFalsa
beforeAll(async () => { falsa = await subirNotabigFalsa() })
afterAll(async () => { await falsa.fechar() })
beforeEach(() => {
  falsa.pedidos.length = 0
  falsa.responder = () => ({ status: 200, corpo: inutilizacao() })
})

function montar() {
  const log = logCapturado()
  const cliente = new ClienteHttpNotabig({ NOTABIG_URL_BASE: falsa.url, NOTABIG_TOKEN: '1|nbk_x', NOTABIG_CHAVE_TESTE: undefined, NOTABIG_TIMEOUT_MS: 2000 }, log.logger)
  return { emissor: new EmissorNotabig(cliente), log }
}
async function erroDe(promessa: Promise<unknown>): Promise<ErroDoProvedor> {
  const erro = await promessa.then(() => null, (e: unknown) => e)
  expect(erro).toBeInstanceOf(ErroDoProvedor)
  return erro as ErroDoProvedor
}

describe('EmissorNotabig.inutilizar (contrato)', () => {
  it('1. POST /nfe/inutilizacao com os nomes da NotaBig, modelo e ano sempre; a justificativa NÃO aparece no log', async () => {
    const { emissor, log } = montar()
    const resultado = await emissor.inutilizar({ ...contexto, pedido })
    const [recebido] = falsa.pedidos
    expect([recebido?.metodo, recebido?.caminho]).toEqual(['POST', '/api/v1/nfe/inutilizacao'])
    expect(JSON.parse(recebido?.corpo ?? '')).toEqual({
      cnpj: CNPJ_FICTICIO, uf: 'CE', ambiente: 2, modelo: 55, serie: 1, numero_inicial: 20, numero_final: 25, ano: 2026, justificativa: JUSTIFICATIVA,
    })
    // 2. lerInutilizacao com o exemplo do OpenAPI: nomes em camelCase.
    expect(resultado).toEqual({
      cnpj: CNPJ_FICTICIO, ambiente: 2, modelo: 55, serie: 1, ano: 2026, numeroInicial: 20, numeroFinal: 25,
      jaEstavaInutilizada: false, codigoSefaz: '102', motivo: 'Inutilizacao de numero homologado', protocolo: '323260000500001',
    })
    expect(log.linhas()[0]).toMatchObject({ rota: '/nfe/inutilizacao', cnpj: '11**********81', serie: 1, ano: 2026, numeroInicial: 20, numeroFinal: 25 })
    expect(log.texto()).not.toContain(JUSTIFICATIVA)
    expect(log.texto()).not.toContain(CNPJ_FICTICIO)
  })

  it('3. 422 com numeros_usados; 422 sefaz 563, 256 e 225 (código e motivo do próprio corpo); 422 sem camada com "certificado" e "produção"', async () => {
    const { emissor } = montar()
    falsa.responder = () => ({ status: 422, corpo: { message: 'Faixa com nota emitida', numeros_usados: [21, 23] } })
    const usados = await erroDe(emissor.inutilizar({ ...contexto, pedido }))
    expect([usados.desfecho, usados.extras.numerosUsados]).toEqual(['RECUSADO_ANTES_DA_SEFAZ', [21, 23]])
    for (const codigo of ['563', '256', '225']) {
      falsa.responder = () => ({ status: 422, corpo: { message: 'Rejeição', camada: 'sefaz', codigo_sefaz: codigo, motivo: `motivo ${codigo}` } })
      const sefaz = await erroDe(emissor.inutilizar({ ...contexto, pedido }))
      expect([sefaz.desfecho, sefaz.extras], codigo).toEqual(['RECUSADO_PELA_SEFAZ', { camada: 'sefaz', codigoSefaz: codigo, motivo: `motivo ${codigo}` }])
    }
    falsa.responder = () => ({ status: 422, corpo: { message: 'Emitente sem certificado ativo' } })
    expect((await erroDe(emissor.inutilizar({ ...contexto, pedido }))).extras.motivoLocal).toBe('EMITENTE_SEM_CERTIFICADO')
    falsa.responder = () => ({ status: 422, corpo: { message: 'Produção não liberada para este CNPJ' } })
    expect((await erroDe(emissor.inutilizar({ ...contexto, pedido }))).extras.motivoLocal).toBe('AMBIENTE_NAO_LIBERADO')
    falsa.responder = () => ({ status: 422, corpo: { message: 'dados inválidos', errors: { uf: ['UF inválida'] } } })
    const generico = await erroDe(emissor.inutilizar({ ...contexto, pedido }))
    expect([generico.extras.motivoLocal, generico.camposRecusados]).toEqual([undefined, [{ campo: 'uf', mensagem: 'UF inválida' }]])
  })

  it('4. uma chamada por pedido (sem retentativa), inclusive no 503', async () => {
    falsa.responder = () => ({ status: 503, corpo: { message: 'Sefaz não respondeu' } })
    const erro = await erroDe(montar().emissor.inutilizar({ ...contexto, pedido }))
    expect([erro.desfecho, falsa.pedidos.length]).toEqual(['INCERTO', 1])
  })

  it('lerInutilizacao: campos ausentes vêm do pedido; tipo errado → INCERTO', () => {
    expect(lerInutilizacao(200, {}, ID, pedido)).toMatchObject({ numeroInicial: 20, numeroFinal: 25, ano: 2026, jaEstavaInutilizada: false, protocolo: null })
    expect(() => lerInutilizacao(200, { numero_inicial: '20' }, ID, pedido)).toThrow(ErroDoProvedor)
  })
})

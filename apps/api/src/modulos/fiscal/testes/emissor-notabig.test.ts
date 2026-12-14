// Testes do adaptador EmissorNotabig contra a NotaBig falsa (fiscal FIS-03 §10.4: parte "conferir").
// Nenhuma chamada sai da máquina e nenhuma nota é emitida.
import { describe, it, expect, beforeAll, afterAll, beforeEach } from 'vitest'
import type { PedidoDeNota } from '../aplicacao/portas/emissor-fiscal'
import { ErroDoProvedor } from '../dominio/erros'
import { ClienteHttpNotabig } from '../infra/notabig/cliente-http'
import { EmissorNotabig } from '../infra/notabig/emissor-notabig'
import { logCapturado } from './apoio/log-capturado'
import { subirNotabigFalsa, type NotabigFalsa } from './apoio/notabig-falsa'

const contexto = { idDaRequisicao: '11111111-2222-4333-8444-555555555555', requisicaoId: 'req-1', quem: 'adm-1' }
// Um pedido fictício, com um campo inventado ("campo_futuro") que precisa chegar à NotaBig.
const pedido: PedidoDeNota = {
  ref: 'teste-0001', ambiente: 2, modelo: 55, numero: 1, serie: 1, campo_futuro: 'preservar',
  emitente: { cnpj: '11222333000181', razao_social: 'EMPRESA EXEMPLO LTDA' },
  destinatario: { cnpj: '99888777000166', nome: 'CLIENTE EXEMPLO LTDA' },
  items: [{ descricao: 'Produto exemplo', valor_total: '10.00' }],
}
const XML = '<NFe>xml-sem-assinatura-de-exemplo</NFe>'
const respostaOk = {
  confere: true, modelo: 55, chave: '3'.repeat(44), xml: XML,
  itens: [{ numero_item: 1, valor_total: '10.00' }], totais: { valor_produtos: '10.00', valor_nota: '10.00' },
}

let falsa: NotabigFalsa
beforeAll(async () => { falsa = await subirNotabigFalsa() })
afterAll(async () => { await falsa.fechar() })
beforeEach(() => {
  falsa.pedidos.length = 0
  falsa.responder = () => ({ status: 200, corpo: respostaOk })
})

function montar(tempoMaximoMs = 2000) {
  const log = logCapturado()
  const cliente = new ClienteHttpNotabig({ NOTABIG_URL_BASE: falsa.url, NOTABIG_TOKEN: '1|nbk_x', NOTABIG_CHAVE_TESTE: undefined, NOTABIG_TIMEOUT_MS: tempoMaximoMs }, log.logger)
  return { emissor: new EmissorNotabig(cliente), log }
}

async function erroDe(promessa: Promise<unknown>): Promise<ErroDoProvedor> {
  const erro = await promessa.then(() => null, (e: unknown) => e)
  expect(erro).toBeInstanceOf(ErroDoProvedor)
  return erro as ErroDoProvedor
}

describe('EmissorNotabig.conferir', () => {
  it('1. a NotaBig recebe o pedido INTEIRO, com o campo extra preservado, em POST /nfe/conferir', async () => {
    await montar().emissor.conferir({ ...contexto, pedido })
    expect(falsa.pedidos).toHaveLength(1)
    expect(falsa.pedidos[0]?.metodo).toBe('POST')
    expect(falsa.pedidos[0]?.caminho).toBe('/api/v1/nfe/conferir')
    expect(JSON.parse(falsa.pedidos[0]?.corpo ?? '')).toEqual(pedido)
  })

  it('2. 200 → Conferencia com as chaves em camelCase; 200 sem xml → INCERTO (resposta inesperada)', async () => {
    expect(await montar().emissor.conferir({ ...contexto, pedido })).toEqual({
      confere: true, modelo: 55, chave: '3'.repeat(44), xml: XML,
      itens: [{ numeroItem: 1, valorTotal: '10.00' }], totais: { valorProdutos: '10.00', valorNota: '10.00' },
    })
    falsa.responder = () => ({ status: 200, corpo: { ...respostaOk, xml: undefined } })
    const erro = await erroDe(montar().emissor.conferir({ ...contexto, pedido }))
    expect([erro.desfecho, erro.statusHttp]).toEqual(['INCERTO', 200])
  })

  it('2b. 200 fora do formato → INCERTO e UMA linha de erro no log com o campo e o problema (sem os valores)', async () => {
    // A NotaBig respondeu 200, mas com "modelo" em texto e sem "chave": hoje isso virava 503 sem pista nenhuma.
    falsa.responder = () => ({ status: 200, corpo: { ...respostaOk, modelo: '55', chave: undefined } })
    const { emissor, log } = montar()
    const erro = await erroDe(emissor.conferir({ ...contexto, pedido }))
    expect([erro.desfecho, erro.statusHttp]).toEqual(['INCERTO', 200])
    const linha = log.linhas().find(l => l.desfecho === 'INCERTO')
    expect(linha).toMatchObject({ tipo: 'notabig', rota: '/nfe/conferir', status: 200, level: 50, idNaNotabig: contexto.idDaRequisicao })
    // O motivo diz QUAL campo e O QUE veio (só o tipo): modelo veio texto, chave não veio.
    expect(linha?.motivo).toMatch(/modelo: esperado number, veio string/)
    expect(linha?.motivo).toMatch(/chave: esperado string, veio undefined/)
    // Nenhum valor da resposta vai para o log.
    expect(log.texto()).not.toContain(XML)
    expect(log.texto()).not.toContain('"55"')
  })

  it('3. 422 conta com errors e duas divergências → campos na ordem da §4.3', async () => {
    falsa.responder = () => ({
      status: 422,
      corpo: {
        message: 'A conta não fecha', camada: 'conta', errors: { 'items.0.ncm': ['NCM inválido'] },
        divergencias: [{ campo: 'items.0.valor_total', mensagem: 'Valor total do item diverge', esperado: '10.00', informado: '9.99' }, {}],
        totais: { valor_nota: '10.00' },
      },
    })
    const erro = await erroDe(montar().emissor.conferir({ ...contexto, pedido }))
    expect(erro.desfecho).toBe('RECUSADO_ANTES_DA_SEFAZ')
    expect(erro.extras).toEqual({ camada: 'conta' })
    expect(erro.camposRecusados).toEqual([
      { campo: 'items.0.ncm', mensagem: 'NCM inválido' },
      { campo: 'items.0.valor_total', mensagem: 'Valor total do item diverge (esperado: 10.00; informado: 9.99)' },
      { campo: 'nota', mensagem: 'Divergência na conta da nota.' },
    ])
  })

  it('4. 422 regras com problemas; 422 só com errors', async () => {
    falsa.responder = () => ({ status: 422, corpo: { message: 'x', camada: 'regras', problemas: [{ campo: 'emitente.inscricao_estadual', mensagem: 'IE inválida' }] } })
    const regras = await erroDe(montar().emissor.conferir({ ...contexto, pedido }))
    expect([regras.extras, regras.camposRecusados]).toEqual([{ camada: 'regras' }, [{ campo: 'emitente.inscricao_estadual', mensagem: 'IE inválida' }]])
    falsa.responder = () => ({ status: 422, corpo: { message: 'dados inválidos', errors: { serie: ['obrigatória'] } } })
    const soErrors = await erroDe(montar().emissor.conferir({ ...contexto, pedido }))
    expect([soErrors.extras, soErrors.camposRecusados]).toEqual([{ camada: null }, [{ campo: 'serie', mensagem: 'obrigatória' }]])
  })

  it('5. 401, 403, 404, 429, 500 e tempo esgotado → os desfechos comuns, uma chamada por pedido', async () => {
    const casos: [number, string][] = [[401, 'CREDENCIAL_RECUSADA'], [403, 'CREDENCIAL_RECUSADA'], [404, 'NAO_ENCONTRADO'], [429, 'LIMITE_EXCEDIDO'], [500, 'INCERTO']]
    for (const [status, desfecho] of casos) {
      falsa.responder = () => ({ status, corpo: { message: 'x' } })
      expect((await erroDe(montar().emissor.conferir({ ...contexto, pedido }))).desfecho, String(status)).toBe(desfecho)
    }
    falsa.responder = () => 'nao-responder'
    expect((await erroDe(montar(50).emissor.conferir({ ...contexto, pedido }))).desfecho).toBe('INCERTO')
    expect(falsa.pedidos).toHaveLength(casos.length + 1) // nenhuma repetição
  })

  it('6. log: rota /nfe/conferir, CNPJ mascarado, sem xml, sem items e sem destinatário', async () => {
    const { emissor, log } = montar()
    await emissor.conferir({ ...contexto, pedido })
    expect(log.linhas()[0]).toMatchObject({ rota: '/nfe/conferir', cnpj: '11**********81', ref: 'teste-0001', modelo: 55, ambiente: 2 })
    const texto = log.texto()
    for (const proibido of [XML, 'xml-sem-assinatura', 'Produto exemplo', 'CLIENTE EXEMPLO', '99888777000166', '11222333000181'])
      expect(texto, proibido).not.toContain(proibido)
  })
})

// ── emitir e consultar (fiscal FIS-04 §10.5) ─────────────────────────────────────
describe('EmissorNotabig.emitir e consultar', () => {
  const notaDaNotabig = { ref: 'teste-0001', situacao: 'autorizada', codigo_sefaz: '100', motivo: 'Autorizado o uso da NF-e', chave: '3'.repeat(44), serie: 1, numero: 1, protocolo: '135260000000001', modelo: 55, ja_existia: false }

  it('1. emitir: 200 → AUTORIZADA; 202 → PROCESSANDO; 201 (inesperado) → INCERTO; POST /nfe com o pedido inteiro', async () => {
    falsa.responder = () => ({ status: 200, corpo: notaDaNotabig })
    expect((await montar().emissor.emitir({ ...contexto, pedido })).situacao).toBe('AUTORIZADA')
    expect([falsa.pedidos[0]?.metodo, falsa.pedidos[0]?.caminho, JSON.parse(falsa.pedidos[0]?.corpo ?? '')]).toEqual(['POST', '/api/v1/nfe', pedido])
    falsa.responder = () => ({ status: 202, corpo: { ...notaDaNotabig, situacao: 'processando', protocolo: null } })
    expect(await montar().emissor.emitir({ ...contexto, pedido })).toMatchObject({ situacao: 'PROCESSANDO', protocolo: null })
    falsa.responder = () => ({ status: 201, corpo: notaDaNotabig })
    expect((await erroDe(montar().emissor.emitir({ ...contexto, pedido }))).desfecho).toBe('INCERTO')
  })

  it('3. consultar: GET /nfe/teste%2F0001?cnpj=11222333000181 para a ref teste/0001; 404 com possivelChaveDeTeste no log', async () => {
    falsa.responder = () => ({ status: 200, corpo: { ...notaDaNotabig, ref: 'teste/0001' } })
    const { emissor, log } = montar()
    expect((await emissor.consultar({ ...contexto, cnpj: '11222333000181', ref: 'teste/0001' })).ref).toBe('teste/0001')
    expect([falsa.pedidos[0]?.metodo, falsa.pedidos[0]?.caminho]).toEqual(['GET', '/api/v1/nfe/teste%2F0001?cnpj=11222333000181'])
    falsa.responder = () => ({ status: 404, corpo: { message: 'não encontrada' } })
    expect((await erroDe(emissor.consultar({ ...contexto, cnpj: '11222333000181', ref: 'teste-0001' }))).desfecho).toBe('NAO_ENCONTRADO')
    expect(log.linhas().at(-1)).toMatchObject({ rota: '/nfe/{ref}', possivelChaveDeTeste: true, cnpj: '11**********81' })
  })

  it('4. 422 sefaz rejeitada → RECUSADO_PELA_SEFAZ com a nota traduzida nos extras', async () => {
    falsa.responder = () => ({ status: 422, corpo: { message: 'Rejeitada', camada: 'sefaz', nota: { ...notaDaNotabig, situacao: 'rejeitada', codigo_sefaz: '539' } } })
    const erro = await erroDe(montar().emissor.emitir({ ...contexto, pedido }))
    expect([erro.desfecho, (erro.extras.nota as { situacao: string }).situacao]).toEqual(['RECUSADO_PELA_SEFAZ', 'REJEITADA'])
  })

  it('7. uma chamada por emissão, inclusive no tempo esgotado (sem retentativa); log com numero, serie e situacao, sem o corpo', async () => {
    falsa.responder = () => 'nao-responder'
    expect((await erroDe(montar(50).emissor.emitir({ ...contexto, pedido }))).desfecho).toBe('INCERTO')
    expect(falsa.pedidos).toHaveLength(1)
    falsa.responder = () => ({ status: 200, corpo: notaDaNotabig })
    const { emissor, log } = montar()
    await emissor.emitir({ ...contexto, pedido })
    expect(log.linhas().at(-1)).toMatchObject({ rota: '/nfe', cnpj: '11**********81', ref: 'teste-0001', numero: 1, serie: 1, situacao: 'autorizada' })
    for (const proibido of ['Produto exemplo', 'CLIENTE EXEMPLO', '99888777000166', '11222333000181']) expect(log.texto(), proibido).not.toContain(proibido)
  })
})

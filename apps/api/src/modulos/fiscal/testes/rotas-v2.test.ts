// Testes das rotas /v2 do fiscal (fiscal FIS-01 §10.7 item 6; critérios 1, 9, 10, 12, 13 e 14).
// Sobe o app de verdade (middleware de log, pipe, envelope, filtro de erros e guard global da
// plataforma + o FiscalModule) apontando para a NotaBig falsa. Roda sem banco e sem rede.
import { describe, it, expect, beforeAll, afterAll, beforeEach } from 'vitest'
import { Global, Module, type INestApplication, type MiddlewareConsumer, type NestModule } from '@nestjs/common'
import { Test } from '@nestjs/testing'
import { AGENDADOR } from '../../../plataforma/agendador/agendador'
import { CONFIGURACAO } from '../../../plataforma/config/configuracao'
import { HttpModule } from '../../../plataforma/http/http.module'
import { LOGGER } from '../../../plataforma/logs/logger'
import { RegistroDeRequisicaoMiddleware } from '../../../plataforma/logs/registro-de-requisicao.middleware'
import { conferirRotasNoBoot } from '../../../plataforma/seguranca/conferir-rotas-no-boot'
import { SegurancaModule } from '../../../plataforma/seguranca/seguranca.module'
import { SEGREDO_DO_ADMIN, configuracaoDeTeste, tokenDoAdmin, tokenDoErp } from '../../../plataforma/seguranca/testes/apoio'
import { ASSINATURAS_DAS_NOTAS, FICHA_FISCAL, FiscalModule, IDEMPOTENCIA_DO_ERP, LICENCAS_DO_FISCAL, NUMERACAO, REGISTRO_DE_EVENTOS, REGISTRO_DE_INUTILIZACOES, REGISTRO_DE_NOTAS, RELOGIO } from '../fiscal.module'
import { AssinaturasEmMemoria, FichaFiscalEmMemoria, IdempotenciaEmMemoria } from './em-memoria/ponte-em-memoria'
import { logCapturado } from './apoio/log-capturado'
import { subirNotabigFalsa, type NotabigFalsa } from './apoio/notabig-falsa'
import { LicencasDoFiscalEmMemoria } from './em-memoria/licencas-do-fiscal-em-memoria'
import { RelogioParado } from './em-memoria/portas-em-memoria'
import { RegistroDeEventosEmMemoria } from './em-memoria/registro-de-eventos-em-memoria'
import { NumeracaoEmMemoria } from './em-memoria/numeracao-em-memoria'
import { RegistroDeInutilizacoesEmMemoria } from './em-memoria/registro-de-inutilizacoes-em-memoria'
import { RegistroDeNotasEmMemoria } from './em-memoria/registro-de-notas-em-memoria'

// O registro das notas em memória (no lugar do banco), dividido por todos os apps de teste.
const registroDasRotas = new RegistroDeNotasEmMemoria()

// Segredos de mentira: o teste procura por eles no log e na resposta para garantir que NÃO aparecem.
const TOKEN_NOTABIG = '1|nbk_token-de-mentira-para-teste'
const CHAVE_TESTE = 'chave-de-teste-de-mentira'
const PERMISSOES = ['nfe:emitir', 'nfe:consultar', 'nfe:cancelar', 'nfe:corrigir', 'nfe:inutilizar', 'certificados:gerir']
const corpoDoEu = { id: 1, nome: 'plataforma-exemplo', permissoes: PERMISSOES, token_vence_em: '2026-12-24T12:00:00+00:00', extra_da_notabig: 'x' }

// Sobe um app de teste com a configuração dada (com ou sem a NotaBig).
async function subirApp(configFiscal: Record<string, unknown>) {
  const log = logCapturado()
  const config = {
    ...configuracaoDeTeste, NOTABIG_TIMEOUT_MS: 2000, FISCAL_AMBIENTES_LIBERADOS: [2], FISCAL_AVISO_VENCIMENTO_DIAS: 30,
    FISCAL_ANEXAR_REGISTRO: false, ...configFiscal,
  }

  // A base do app: configuração, logger capturado e o middleware que dá o id a cada requisição.
  @Global()
  @Module({
    providers: [
      { provide: CONFIGURACAO, useValue: config }, { provide: LOGGER, useValue: log.logger },
      // FIS-07: a tarefa de reconciliação pede o agendador no boot; aqui um falso, sem pg-boss.
      { provide: AGENDADOR, useValue: { registrar: async () => {}, remover: async () => {} } },
    ],
    exports: [CONFIGURACAO, LOGGER, AGENDADOR],
  })
  class BaseDeTeste implements NestModule {
    configure(consumidor: MiddlewareConsumer) { consumidor.apply(RegistroDeRequisicaoMiddleware).forRoutes('{*caminho}') }
  }

  const modulo = await Test.createTestingModule({ imports: [BaseDeTeste, HttpModule, SegurancaModule, FiscalModule] })
    // Relógio parado em 2026-12-12: o token de 2026-12-24 vence em 12 dias.
    .overrideProvider(RELOGIO).useValue(new RelogioParado(new Date('2026-12-12T12:00:00Z')))
    // Sem banco: o registro das notas (fiscal.nota) fica em memória.
    .overrideProvider(REGISTRO_DE_NOTAS).useValue(registroDasRotas)
    // FIS-05: o registro dos eventos também fica em memória (as rotas de eventos têm o próprio teste).
    .overrideProvider(REGISTRO_DE_EVENTOS).useValue(new RegistroDeEventosEmMemoria())
    // FIS-07: as faixas inutilizadas também em memória (a inutilização tem o próprio teste de rota).
    .overrideProvider(REGISTRO_DE_INUTILIZACOES).useValue(new RegistroDeInutilizacoesEmMemoria())
    .overrideProvider(NUMERACAO).useValue(new NumeracaoEmMemoria(registroDasRotas, new RegistroDeInutilizacoesEmMemoria()))
    // FIS-09: a leitura da licença (SQL do legado) em memória; estas rotas são do admin e não a usam.
    .overrideProvider(LICENCAS_DO_FISCAL).useValue(new LicencasDoFiscalEmMemoria())
    // FIS-13: as peças da ponte das rotas antigas em memória (estas rotas /v2 não as usam).
    .overrideProvider(IDEMPOTENCIA_DO_ERP).useValue(new IdempotenciaEmMemoria())
    .overrideProvider(ASSINATURAS_DAS_NOTAS).useValue(new AssinaturasEmMemoria())
    .overrideProvider(FICHA_FISCAL).useValue(new FichaFiscalEmMemoria())
    .compile()
  const app: INestApplication = modulo.createNestApplication({ logger: false })
  await app.init()
  conferirRotasNoBoot(app) // toda rota do fiscal declarou quem pode chamar (senão lança)
  await app.listen(0)
  return { app, url: await app.getUrl(), log }
}

let falsa: NotabigFalsa
let comNotabig: Awaited<ReturnType<typeof subirApp>>
let semNotabig: Awaited<ReturnType<typeof subirApp>>
let comProducao: Awaited<ReturnType<typeof subirApp>> // FISCAL_AMBIENTES_LIBERADOS=1,2

beforeAll(async () => {
  falsa = await subirNotabigFalsa()
  comNotabig = await subirApp({ NOTABIG_URL_BASE: falsa.url, NOTABIG_TOKEN: TOKEN_NOTABIG, NOTABIG_CHAVE_TESTE: CHAVE_TESTE })
  semNotabig = await subirApp({})
  comProducao = await subirApp({ NOTABIG_URL_BASE: falsa.url, NOTABIG_TOKEN: TOKEN_NOTABIG, FISCAL_AMBIENTES_LIBERADOS: [1, 2] })
})
afterAll(async () => {
  await comNotabig.app.close()
  await semNotabig.app.close()
  await comProducao.app.close()
  await falsa.fechar()
})
beforeEach(() => {
  falsa.pedidos.length = 0
  falsa.responder = () => ({ status: 200, corpo: corpoDoEu })
})

const doAdmin = () => ({ Authorization: `Bearer ${tokenDoAdmin()}` })

async function chamar(base: string, caminho: string, cabecalhos: Record<string, string> = {}, corpo?: unknown) {
  const resposta = await fetch(base + caminho, {
    method: corpo === undefined ? 'GET' : 'POST',
    headers: { 'Content-Type': 'application/json', ...cabecalhos },
    body: corpo === undefined ? undefined : JSON.stringify(corpo),
  })
  return { status: resposta.status, corpo: await resposta.json() }
}

describe('papel de administrador nas rotas do fiscal (DV-35)', () => {
  it('as 6 rotas respondem 403 SEM_PERMISSAO para um token válido sem papel ADMIN, sem chamar a NotaBig nem gravar nada', async () => {
    const deCliente = { Authorization: `Bearer ${tokenDoAdmin(SEGREDO_DO_ADMIN, 'CLIENTE')}` }
    const chamadas: [string, string, unknown?][] = [
      ['GET', '/v2/fiscal/eu'],
      ['POST', '/v2/fiscal/certificados', {}],
      ['GET', '/v2/fiscal/certificados/11222333000181'],
      ['POST', '/v2/fiscal/nfe/conferir', {}],
      ['POST', '/v2/fiscal/nfe', {}],
      ['GET', '/v2/fiscal/nfe/teste-0001?cnpj=11222333000181'],
    ]
    for (const [metodo, caminho, corpo] of chamadas) {
      const resposta = await fetch(comNotabig.url + caminho, {
        method: metodo, headers: { 'Content-Type': 'application/json', ...deCliente }, body: corpo === undefined ? undefined : JSON.stringify(corpo),
      })
      const json = await resposta.json()
      expect([resposta.status, json.erro.codigo], `${metodo} ${caminho}`).toEqual([403, 'SEM_PERMISSAO'])
    }
    expect([falsa.pedidos.length, registroDasRotas.linhas.length]).toEqual([0, 0])
  })
})

describe('GET /v2/fiscal/eu', () => {
  it('14. sem token → 401; token que não é do painel (outro segredo ou token do ERP) → 401', async () => {
    expect((await chamar(comNotabig.url, '/v2/fiscal/eu')).status).toBe(401)
    expect((await chamar(comNotabig.url, '/v2/fiscal/eu', { Authorization: `Bearer ${tokenDoAdmin('outro-segredo-qualquer')}` })).status).toBe(401)
    expect((await chamar(comNotabig.url, '/v2/fiscal/eu', { Authorization: `Bearer ${tokenDoErp()}` })).status).toBe(401)
    // Token válido do painel, mas de quem NÃO é administrador (papel CLIENTE ou token sem papel) → 403.
    // O guard confere o papel desde o ajuste A3 (DV-35 resolvida); antes qualquer token válido passava.
    for (const role of ['CLIENTE', null]) {
      const { status, corpo } = await chamar(comNotabig.url, '/v2/fiscal/eu', { Authorization: `Bearer ${tokenDoAdmin(SEGREDO_DO_ADMIN, role)}` })
      expect([status, corpo.erro.codigo, corpo.erro.detalhes], String(role)).toEqual([403, 'SEM_PERMISSAO', null])
    }
    expect(falsa.pedidos).toHaveLength(0) // a NotaBig nem foi chamada
  })

  it('9. admin → 200 com { data } só com os 5 campos, todas as permissões na ordem e o aviso de 12 dias', async () => {
    const { status, corpo } = await chamar(comNotabig.url, '/v2/fiscal/eu', doAdmin())
    expect(status).toBe(200)
    expect(corpo).toEqual({
      data: {
        id: 1, nome: 'plataforma-exemplo', permissoes: PERMISSOES, tokenVenceEm: '2026-12-24T12:00:00+00:00',
        aviso: 'O token da NotaBig vence em 12 dias. Providencie a troca.',
      },
    })
  })

  it('1. sem as variáveis da NotaBig → 503 NOTABIG_NAO_CONFIGURADA, sem chamar a NotaBig', async () => {
    const { status, corpo } = await chamar(semNotabig.url, '/v2/fiscal/eu', doAdmin())
    expect(status).toBe(503)
    expect(corpo).toEqual({
      erro: { codigo: 'NOTABIG_NAO_CONFIGURADA', mensagem: 'A integração com a NotaBig não está configurada nesta plataforma. Avise o suporte técnico.', detalhes: null },
    })
    expect(falsa.pedidos).toHaveLength(0)
  })

  it('12. 401 → 503; 404 → 503; 429 → 429 com os segundos; todos com detalhes null', async () => {
    const casos: [number, number, string, Record<string, string>?][] = [
      [401, 503, 'NOTABIG_CREDENCIAL_RECUSADA'],
      [404, 503, 'NOTABIG_CONFIGURACAO_INVALIDA'],
      [429, 429, 'NOTABIG_LIMITE_DE_PEDIDOS', { 'Retry-After': '17' }],
    ]
    for (const [daNotabig, nosso, codigo, cabecalhos] of casos) {
      falsa.responder = () => ({ status: daNotabig, corpo: { message: 'x' }, cabecalhos })
      const { status, corpo } = await chamar(comNotabig.url, '/v2/fiscal/eu', doAdmin())
      expect([status, corpo.erro.codigo, corpo.erro.detalhes], String(daNotabig)).toEqual([nosso, codigo, null])
    }
  })

  it('8. 200 com corpo que não é JSON, ou sem permissoes → 503 NOTABIG_RESPOSTA_INESPERADA', async () => {
    for (const corpo of ['ok', { ...corpoDoEu, permissoes: undefined }]) {
      falsa.responder = () => ({ status: 200, corpo })
      const resposta = await chamar(comNotabig.url, '/v2/fiscal/eu', doAdmin())
      expect([resposta.status, resposta.corpo.erro.codigo]).toEqual([503, 'NOTABIG_RESPOSTA_INESPERADA'])
    }
  })

  it('13. X-Request-Id de 32 hexadecimais na entrada → a NotaBig recebe o mesmo id com hífens, igual ao idNaNotabig do log', async () => {
    const id = '0123456789abcdef0123456789abcdef'
    const resposta = await fetch(comNotabig.url + '/v2/fiscal/eu', { headers: { ...doAdmin(), 'X-Request-Id': id } })
    expect(resposta.headers.get('x-request-id')).toBe(id) // a plataforma devolve o id original
    const recebido = falsa.pedidos[0]?.cabecalhos['x-request-id']
    expect(recebido).toBe('01234567-89ab-cdef-0123-456789abcdef')
    const linha = comNotabig.log.linhas().filter(l => l.tipo === 'notabig').at(-1)
    expect(linha).toMatchObject({ idNaNotabig: recebido, requisicaoId: id, quem: 'adm-1', rota: '/eu' })
  })

  it('10. nenhum valor de token nem de chave de teste aparece na resposta nem no log', async () => {
    const { corpo } = await chamar(comNotabig.url, '/v2/fiscal/eu', doAdmin())
    const textoDaResposta = JSON.stringify(corpo)
    const textoDoLog = comNotabig.log.texto()
    for (const segredo of [TOKEN_NOTABIG, CHAVE_TESTE, 'nbk_']) {
      expect(textoDaResposta, segredo).not.toContain(segredo)
      expect(textoDoLog, segredo).not.toContain(segredo)
    }
    // Nenhum campo em snake_case nem o campo extra da NotaBig na resposta.
    expect(Object.keys(corpo.data).some(chave => chave.includes('_'))).toBe(false)
  })
})

// ── POST /v2/fiscal/nfe/conferir (fiscal FIS-03 §10.5; critérios 1 a 9) ────────────

// O corpo do exemplo da FIS-03 §4.1 (fictício), com campos extras em vários níveis.
function umPedido(): Record<string, any> {
  return {
    ref: 'teste-0001', ambiente: 2, modelo: 55, numero: 1, serie: 1,
    natureza_operacao: 'Venda de mercadoria', consumidor_final: 1, presenca_comprador: 1, modalidade_frete: 9,
    campo_extra_no_topo: 'a',
    emitente: {
      cnpj: '11222333000181', razao_social: 'EMPRESA EXEMPLO LTDA', inscricao_estadual: '0012345678', codigo_regime_tributario: 1,
      endereco: { logradouro: 'Rua Exemplo', numero: '100', bairro: 'Centro', codigo_municipio: '3550308', uf: 'SP', cep: '01001000' },
      campo_extra_no_emitente: 'b',
    },
    destinatario: { cnpj: '99888777000166', nome: 'CLIENTE EXEMPLO LTDA' },
    items: [{ descricao: 'Produto exemplo', valor_total: '10.00', campo_extra_no_item: 'c' }],
    formas_pagamento: [{ meio: '01', valor: '10.00' }],
  }
}
const XML = '<NFe>xml-de-exemplo-sem-assinatura</NFe>'
const conferenciaDaNotabig = {
  confere: true, modelo: 55, chave: '3'.repeat(44), xml: XML,
  itens: [{ numero_item: 1, valor_total: '10.00' }], totais: { valor_produtos: '10.00', valor_nota: '10.00' },
}
const CONFERIR = '/v2/fiscal/nfe/conferir'

describe('POST /v2/fiscal/nfe/conferir', () => {
  beforeEach(() => { falsa.responder = () => ({ status: 200, corpo: conferenciaDaNotabig }) })

  it('200 da NotaBig fora do formato → 503 NOTABIG_RESPOSTA_INESPERADA e o log diz QUAL campo veio diferente', async () => {
    falsa.responder = () => ({ status: 200, corpo: { ...conferenciaDaNotabig, modelo: '55', xml: null } })
    const { status, corpo } = await chamar(comNotabig.url, CONFERIR, doAdmin(), umPedido())
    expect([status, corpo.erro.codigo, corpo.erro.detalhes]).toEqual([503, 'NOTABIG_RESPOSTA_INESPERADA', null])
    const linha = comNotabig.log.linhas().filter(l => l.rota === '/nfe/conferir' && l.desfecho === 'INCERTO').at(-1)
    expect(linha?.motivo).toBe('resposta fora do formato: modelo: esperado number, veio string; xml: esperado string, veio null')
  })

  it('1. corpo do exemplo → 200 com os 6 campos em camelCase (também dentro de itens e totais)', async () => {
    const { status, corpo } = await chamar(comNotabig.url, CONFERIR, doAdmin(), umPedido())
    expect(status).toBe(200)
    expect(corpo).toEqual({
      data: {
        confere: true, modelo: 55, chave: '3'.repeat(44), xml: XML,
        itens: [{ numeroItem: 1, valorTotal: '10.00' }], totais: { valorProdutos: '10.00', valorNota: '10.00' },
      },
    })
  })

  it('1b. a NotaBig manda "itens" como NÚMERO (como diz o OpenAPI dela) → 200 e itens: [] (DV-37), sem NOTABIG_RESPOSTA_INESPERADA', async () => {
    falsa.responder = () => ({ status: 200, corpo: { ...conferenciaDaNotabig, itens: 1 } })
    const { status, corpo } = await chamar(comNotabig.url, CONFERIR, doAdmin(), umPedido())
    expect(status).toBe(200)
    expect(corpo).toEqual({
      data: { confere: true, modelo: 55, chave: '3'.repeat(44), xml: XML, itens: [], totais: { valorProdutos: '10.00', valorNota: '10.00' } },
    })
  })

  it('5 (casos 10.5). campos extras no topo, no emitente e num item chegam à NotaBig sem alteração', async () => {
    await chamar(comNotabig.url, CONFERIR, doAdmin(), umPedido())
    expect(falsa.pedidos).toHaveLength(1)
    expect(JSON.parse(falsa.pedidos[0]?.corpo ?? '')).toEqual(umPedido())
  })

  it('4 (casos 10.5). sem ref → passa (opcional na conferência)', async () => {
    const pedido = umPedido()
    delete pedido.ref
    expect((await chamar(comNotabig.url, CONFERIR, doAdmin(), pedido)).status).toBe(200)
  })

  // Cada linha da tabela da §6.5 quebrada uma por vez → 422 com o campo e a mensagem certos.
  const quebras: [string, (p: Record<string, any>) => void, string, string][] = [
    ['ref vazia', p => { p.ref = '' }, 'ref', 'A ref deve ter de 1 a 60 caracteres.'],
    ['ref com 61', p => { p.ref = 'x'.repeat(61) }, 'ref', 'A ref deve ter de 1 a 60 caracteres.'],
    ['ambiente 3', p => { p.ambiente = 3 }, 'ambiente', 'O ambiente deve ser 1 (produção) ou 2 (homologação).'],
    ['sem ambiente', p => { delete p.ambiente }, 'ambiente', 'Campo obrigatório.'],
    ['modelo 99', p => { p.modelo = 99 }, 'modelo', 'O modelo deve ser 55 (NF-e) ou 65 (NFC-e).'],
    ['numero 1.5', p => { p.numero = 1.5 }, 'numero', 'O número da nota deve ser um inteiro positivo.'],
    ['serie 0', p => { p.serie = 0 }, 'serie', 'A série da nota deve ser um inteiro positivo.'],
    ['natureza vazia', p => { p.natureza_operacao = ' ' }, 'natureza_operacao', 'Campo obrigatório.'],
    ['sem consumidor_final', p => { delete p.consumidor_final }, 'consumidor_final', 'Campo obrigatório.'],
    ['presenca_comprador null', p => { p.presenca_comprador = null }, 'presenca_comprador', 'Campo obrigatório.'],
    ['sem modalidade_frete', p => { delete p.modalidade_frete }, 'modalidade_frete', 'Campo obrigatório.'],
    ['sem emitente', p => { delete p.emitente }, 'emitente', 'Campo obrigatório.'],
    ['CNPJ do emitente como número', p => { p.emitente.cnpj = 11222333000181 }, 'emitente.cnpj', 'O CNPJ deve ser enviado entre aspas.'],
    ['CNPJ do emitente com 13 dígitos', p => { p.emitente.cnpj = '1122233300018' }, 'emitente.cnpj', 'O CNPJ deve ter 14 dígitos.'],
    ['IE do emitente como número', p => { p.emitente.inscricao_estadual = 12345678 }, 'emitente.inscricao_estadual', 'A inscrição estadual deve ser enviada entre aspas.'],
    ['CEP do emitente como número', p => { p.emitente.endereco.cep = 1001000 }, 'emitente.endereco.cep', 'O CEP deve ser enviado entre aspas.'],
    ['número do endereço como número', p => { p.emitente.endereco.numero = 100 }, 'emitente.endereco.numero', 'O número do endereço deve ser enviado entre aspas.'],
    ['sem codigo_regime_tributario', p => { delete p.emitente.codigo_regime_tributario }, 'emitente.codigo_regime_tributario', 'Campo obrigatório.'],
    ['sem endereço do emitente', p => { delete p.emitente.endereco }, 'emitente.endereco', 'Campo obrigatório.'],
    ['NF-e sem destinatário', p => { delete p.destinatario }, 'destinatario', 'Campo obrigatório.'],
    ['CNPJ do destinatário como número', p => { p.destinatario.cnpj = 99888777000166 }, 'destinatario.cnpj', 'O CNPJ deve ser enviado entre aspas.'],
    ['CPF do destinatário como número', p => { p.destinatario = { cpf: 12345678909 } }, 'destinatario.cpf', 'O CPF deve ser enviado entre aspas.'],
    ['items vazio', p => { p.items = [] }, 'items', 'Informe ao menos um item.'],
    ['formas_pagamento vazio', p => { p.formas_pagamento = [] }, 'formas_pagamento', 'Informe ao menos uma forma de pagamento.'],
  ]
  it.each(quebras)('2/4/6. %s → 422 ENTRADA_INVALIDA no campo certo, sem chamar a NotaBig', async (_caso, quebrar, campo, mensagem) => {
    const pedido = umPedido()
    quebrar(pedido)
    const { status, corpo } = await chamar(comNotabig.url, CONFERIR, doAdmin(), pedido)
    expect(status).toBe(422)
    expect(corpo.erro.codigo).toBe('ENTRADA_INVALIDA')
    expect(corpo.erro.detalhes).toEqual([{ campo, mensagem }])
    expect(falsa.pedidos).toHaveLength(0)
  })

  it('3. sem emitente, sem items e com ambiente 3 → os TRÊS problemas na mesma resposta', async () => {
    const pedido = umPedido()
    delete pedido.emitente
    delete pedido.items
    pedido.ambiente = 3
    const { status, corpo } = await chamar(comNotabig.url, CONFERIR, doAdmin(), pedido)
    expect(status).toBe(422)
    expect(corpo.erro.detalhes).toEqual(expect.arrayContaining([
      { campo: 'emitente', mensagem: 'Campo obrigatório.' },
      { campo: 'items', mensagem: 'Campo obrigatório.' },
      { campo: 'ambiente', mensagem: 'O ambiente deve ser 1 (produção) ou 2 (homologação).' },
    ]))
    expect(corpo.erro.detalhes).toHaveLength(3)
    expect(falsa.pedidos).toHaveLength(0)

    // A regra do destinatário (NF-e) também aparece junto com os outros problemas.
    delete pedido.destinatario
    const comDestinatario = await chamar(comNotabig.url, CONFERIR, doAdmin(), pedido)
    expect(comDestinatario.corpo.erro.detalhes).toContainEqual({ campo: 'destinatario', mensagem: 'Campo obrigatório.' })
    expect(comDestinatario.corpo.erro.detalhes).toHaveLength(4)
  })

  it('5. modelo 65 → 409 MODELO_NAO_LIBERADO; ambiente 1 → 409 AMBIENTE_NAO_LIBERADO; sem chamar. Com 1,2 liberados, ambiente 1 chama', async () => {
    const modelo65 = await chamar(comNotabig.url, CONFERIR, doAdmin(), { ...umPedido(), modelo: 65 })
    expect([modelo65.status, modelo65.corpo.erro]).toEqual([409, { codigo: 'MODELO_NAO_LIBERADO', mensagem: 'Esta plataforma só emite NF-e (modelo 55) por enquanto.', detalhes: null }])
    const producao = await chamar(comNotabig.url, CONFERIR, doAdmin(), { ...umPedido(), ambiente: 1 })
    expect([producao.status, producao.corpo.erro]).toEqual([409, { codigo: 'AMBIENTE_NAO_LIBERADO', mensagem: 'Esta plataforma só emite em homologação (ambiente 2) por enquanto.', detalhes: null }])
    expect(falsa.pedidos).toHaveLength(0)
    expect((await chamar(comProducao.url, CONFERIR, doAdmin(), { ...umPedido(), ambiente: 1 })).status).toBe(200)
    expect(falsa.pedidos).toHaveLength(1)
  })

  it('2. recusa da NotaBig: conta, regras e só errors → os três códigos com a lista de campos', async () => {
    const casos: [Record<string, unknown>, string, unknown][] = [
      [{ message: 'x', camada: 'conta', divergencias: [{ campo: 'items.0.valor_total', mensagem: 'Valor diverge', esperado: '10.00', informado: '9.99' }] },
        'NOTA_RECUSADA_NA_CONTA', [{ campo: 'items.0.valor_total', mensagem: 'Valor diverge (esperado: 10.00; informado: 9.99)' }]],
      [{ message: 'x', camada: 'regras', problemas: [{ campo: 'emitente.inscricao_estadual', mensagem: 'IE inválida' }] },
        'NOTA_RECUSADA_NAS_REGRAS', [{ campo: 'emitente.inscricao_estadual', mensagem: 'IE inválida' }]],
      [{ message: 'dados inválidos', errors: { serie: ['obrigatória'] } }, 'NOTA_RECUSADA_NA_CONFERENCIA', [{ campo: 'serie', mensagem: 'obrigatória' }]],
    ]
    for (const [corpoDaNotabig, codigo, detalhes] of casos) {
      falsa.responder = () => ({ status: 422, corpo: corpoDaNotabig })
      const { status, corpo } = await chamar(comNotabig.url, CONFERIR, doAdmin(), umPedido())
      expect([status, corpo.erro.codigo, corpo.erro.detalhes], codigo).toEqual([422, codigo, detalhes])
    }
  })

  it('8. 401, 403 (nfe:emitir), 404, 429 e tempo esgotado → tabela comum com detalhes null, uma chamada por pedido', async () => {
    const casos: [number, number, string][] = [[401, 503, 'NOTABIG_CREDENCIAL_RECUSADA'], [403, 503, 'NOTABIG_SEM_PERMISSAO'], [404, 503, 'NOTABIG_CONFIGURACAO_INVALIDA'], [429, 429, 'NOTABIG_LIMITE_DE_PEDIDOS']]
    for (const [daNotabig, nosso, codigo] of casos) {
      falsa.responder = () => ({ status: daNotabig, corpo: { message: 'x' } })
      const { status, corpo } = await chamar(comNotabig.url, CONFERIR, doAdmin(), umPedido())
      expect([status, corpo.erro.codigo, corpo.erro.detalhes], String(daNotabig)).toEqual([nosso, codigo, null])
      if (daNotabig === 403) expect(corpo.erro.mensagem).toContain('nfe:emitir')
    }
    expect(falsa.pedidos).toHaveLength(casos.length)
  })

  it('9. sem token → 401; NotaBig não configurada → 503 NOTABIG_NAO_CONFIGURADA', async () => {
    expect((await chamar(comNotabig.url, CONFERIR, {}, umPedido())).status).toBe(401)
    const { status, corpo } = await chamar(semNotabig.url, CONFERIR, doAdmin(), umPedido())
    expect([status, corpo.erro.codigo, corpo.erro.detalhes]).toEqual([503, 'NOTABIG_NAO_CONFIGURADA', null])
  })

  it('7. o xml, o corpo da nota e o destinatário não aparecem no log; o CNPJ só mascarado', async () => {
    await chamar(comNotabig.url, CONFERIR, doAdmin(), umPedido())
    const texto = comNotabig.log.texto()
    for (const proibido of ['xml-de-exemplo-sem-assinatura', 'Produto exemplo', 'CLIENTE EXEMPLO', '99888777000166', '11222333000181', 'Venda de mercadoria'])
      expect(texto, proibido).not.toContain(proibido)
    expect(comNotabig.log.linhas().filter(l => l.rota === '/nfe/conferir').at(-1)).toMatchObject({ cnpj: '11**********81' })
  })
})

// ── POST /v2/fiscal/certificados e GET /v2/fiscal/certificados/{cnpj} (fiscal FIS-02 §10.6) ──

const CERTIFICADOS = '/v2/fiscal/certificados'
// Um .pfx "de mentira" do tamanho máximo (51.200 bytes) e um byte acima, em base64.
const PFX_NO_LIMITE = Buffer.alloc(51_200, 7).toString('base64')
const PFX_ACIMA = Buffer.alloc(51_201, 7).toString('base64')
const SENHA_DO_PFX = 'senha-de-mentira-do-pfx'
const certificadoNaNotabig = {
  cnpj: '11222333000181', titular: 'EMPRESA EXEMPLO LTDA', numero_serie: '0a1b2c3d4e5f', impressao_digital: 'f'.repeat(64),
  valido_de: '2026-01-10T00:00:00-03:00', valido_ate: '2027-01-10T23:59:59-03:00', vence_em_dias: 29,
}
const envioValido = () => ({ cnpj: '11222333000181', certificado: 'Q0VSVElGSUNBRE8=', senha: SENHA_DO_PFX })

describe('certificado A1', () => {
  beforeEach(() => { falsa.responder = () => ({ status: 200, corpo: certificadoNaNotabig }) })

  it('1. POST válido → 201 com os 8 campos em camelCase, sem certificado nem senha (mesmo se a NotaBig devolver); GET → 200', async () => {
    falsa.responder = () => ({ status: 200, corpo: { ...certificadoNaNotabig, certificado: 'Q0VSVElGSUNBRE8=', senha: SENHA_DO_PFX } })
    const enviado = await chamar(comNotabig.url, CERTIFICADOS, doAdmin(), envioValido())
    const esperado = {
      cnpj: '11222333000181', titular: 'EMPRESA EXEMPLO LTDA', numeroSerie: '0a1b2c3d4e5f', impressaoDigital: 'f'.repeat(64),
      validoDe: '2026-01-10T00:00:00-03:00', validoAte: '2027-01-10T23:59:59-03:00', venceEmDias: 29,
      aviso: 'O certificado vence em 29 dias. Providencie a renovação.',
    }
    expect([enviado.status, enviado.corpo]).toEqual([201, { data: esperado }])
    const consultado = await chamar(comNotabig.url, `${CERTIFICADOS}/11222333000181`, doAdmin())
    expect([consultado.status, consultado.corpo]).toEqual([200, { data: esperado }])
    expect(falsa.pedidos.map(p => `${p.metodo} ${p.caminho}`)).toEqual(['POST /api/v1/certificados', 'GET /api/v1/certificados/11222333000181'])
  })

  const invalidos: [string, Record<string, unknown>, string, string][] = [
    ['base64 inválido', { certificado: 'não é base64!' }, 'certificado', 'O certificado deve ser o arquivo .pfx em base64.'],
    ['certificado vazio', { certificado: '' }, 'certificado', 'O certificado deve ser o arquivo .pfx em base64.'],
    ['CNPJ de 13 dígitos', { cnpj: '1122233300018' }, 'cnpj', 'O CNPJ deve ter 14 dígitos e ser enviado entre aspas.'],
    ['CNPJ como número JSON', { cnpj: 11222333000181 }, 'cnpj', 'O CNPJ deve ter 14 dígitos e ser enviado entre aspas.'],
    ['arquivo de 51.201 bytes', { certificado: PFX_ACIMA }, 'certificado', 'O arquivo do certificado passa de 50 KB.'],
    ['senha vazia', { senha: '' }, 'senha', 'Informe a senha do certificado.'],
    ['senha com 257 caracteres', { senha: 's'.repeat(257) }, 'senha', 'Informe a senha do certificado.'],
  ]
  it.each(invalidos)('2. %s → 422 ENTRADA_INVALIDA no campo certo, sem chamar a NotaBig', async (_caso, mudar, campo, mensagem) => {
    const { status, corpo } = await chamar(comNotabig.url, CERTIFICADOS, doAdmin(), { ...envioValido(), ...mudar })
    expect([status, corpo.erro.codigo, corpo.erro.detalhes]).toEqual([422, 'ENTRADA_INVALIDA', [{ campo, mensagem }]])
    expect(falsa.pedidos).toHaveLength(0)
  })

  it('2/3 (casos 10.6). arquivo de exatamente 51.200 bytes (corpo de ~68,5 KB) passa pelo limite de corpo e pelo schema', async () => {
    const { status } = await chamar(comNotabig.url, CERTIFICADOS, doAdmin(), { ...envioValido(), certificado: PFX_NO_LIMITE })
    expect(status).toBe(201)
    expect(JSON.parse(falsa.pedidos[0]?.corpo ?? '').certificado).toBe(PFX_NO_LIMITE)
  })

  it('2. GET com CNPJ fora do formato → 422 no campo cnpj, sem chamar', async () => {
    const { status, corpo } = await chamar(comNotabig.url, `${CERTIFICADOS}/123`, doAdmin())
    expect([status, corpo.erro.detalhes]).toEqual([422, [{ campo: 'cnpj', mensagem: 'O CNPJ deve ter 14 dígitos e ser enviado entre aspas.' }]])
    expect(falsa.pedidos).toHaveLength(0)
  })

  it('3. erros da NotaBig nas duas rotas: 422 (só POST), 401, 403, 404, 429 e tempo esgotado', async () => {
    falsa.responder = () => ({ status: 422, corpo: { message: 'Senha do certificado incorreta.', errors: { senha: ['Senha incorreta'] } } })
    const recusa = await chamar(comNotabig.url, CERTIFICADOS, doAdmin(), envioValido())
    expect([recusa.status, recusa.corpo.erro]).toEqual([422, { codigo: 'CERTIFICADO_RECUSADO', mensagem: 'Senha do certificado incorreta.', detalhes: [{ campo: 'senha', mensagem: 'Senha incorreta' }] }])

    // [status da NotaBig, POST: status/código, GET: status/código]
    const casos: [number, [number, string], [number, string]][] = [
      [401, [503, 'NOTABIG_CREDENCIAL_RECUSADA'], [503, 'NOTABIG_CREDENCIAL_RECUSADA']],
      [403, [503, 'NOTABIG_SEM_PERMISSAO'], [503, 'NOTABIG_SEM_PERMISSAO']],
      [404, [503, 'NOTABIG_CONFIGURACAO_INVALIDA'], [404, 'CERTIFICADO_NAO_ENCONTRADO']],
      [429, [429, 'NOTABIG_LIMITE_DE_PEDIDOS'], [429, 'NOTABIG_LIMITE_DE_PEDIDOS']],
    ]
    for (const [daNotabig, noPost, noGet] of casos) {
      falsa.responder = () => ({ status: daNotabig, corpo: { message: 'x' } })
      const post = await chamar(comNotabig.url, CERTIFICADOS, doAdmin(), envioValido())
      expect([post.status, post.corpo.erro.codigo, post.corpo.erro.detalhes], `POST ${daNotabig}`).toEqual([...noPost, null])
      const get = await chamar(comNotabig.url, `${CERTIFICADOS}/11222333000181`, doAdmin())
      expect([get.status, get.corpo.erro.codigo, get.corpo.erro.detalhes], `GET ${daNotabig}`).toEqual([...noGet, null])
      if (daNotabig === 403) expect(post.corpo.erro.mensagem).toContain('certificados:gerir')
    }
  })

  it('3. tempo esgotado: o POST manda consultar antes de reenviar; o GET usa o texto padrão', async () => {
    const lento = await subirApp({ NOTABIG_URL_BASE: falsa.url, NOTABIG_TOKEN: TOKEN_NOTABIG, NOTABIG_TIMEOUT_MS: 50 })
    try {
      falsa.responder = () => 'nao-responder'
      const post = await chamar(lento.url, CERTIFICADOS, doAdmin(), envioValido())
      expect([post.status, post.corpo.erro]).toEqual([503, {
        codigo: 'NOTABIG_SEM_RESPOSTA', mensagem: 'Sem resposta da NotaBig. Antes de reenviar, consulte o certificado: ele pode ter sido cadastrado.', detalhes: null,
      }])
      const get = await chamar(lento.url, `${CERTIFICADOS}/11222333000181`, doAdmin())
      expect([get.status, get.corpo.erro.mensagem]).toEqual([503, 'Sem resposta da NotaBig. Tente de novo em instantes.'])
    } finally {
      await lento.app.close()
    }
  })

  it('5. GET sem certificado → 404 CERTIFICADO_NAO_ENCONTRADO com detalhes null; o log leva possivelChaveDeTeste', async () => {
    falsa.responder = () => ({ status: 404, corpo: { message: 'Certificado não encontrado' } })
    const { status, corpo } = await chamar(comNotabig.url, `${CERTIFICADOS}/11222333000181`, doAdmin())
    expect([status, corpo.erro]).toEqual([404, { codigo: 'CERTIFICADO_NAO_ENCONTRADO', mensagem: 'Não há certificado ativo para este CNPJ.', detalhes: null }])
    expect(comNotabig.log.linhas().filter(l => l.tipo === 'notabig').at(-1)).toMatchObject({ possivelChaveDeTeste: true, status: 404 })
  })

  it('7/8. NotaBig não configurada → 503 nas duas; sem token → 401 nas duas', async () => {
    for (const [caminho, corpo] of [[CERTIFICADOS, envioValido()], [`${CERTIFICADOS}/11222333000181`, undefined]] as const) {
      const naoConfigurada = await chamar(semNotabig.url, caminho, doAdmin(), corpo)
      expect([naoConfigurada.status, naoConfigurada.corpo.erro.codigo], caminho).toEqual([503, 'NOTABIG_NAO_CONFIGURADA'])
      expect((await chamar(comNotabig.url, caminho, {}, corpo)).status, caminho).toBe(401)
    }
  })

  it('4. o log não contém o base64, a senha, o token nem o CNPJ inteiro', async () => {
    await chamar(comNotabig.url, CERTIFICADOS, doAdmin(), { ...envioValido(), certificado: PFX_NO_LIMITE })
    const texto = comNotabig.log.texto()
    for (const proibido of [PFX_NO_LIMITE.slice(0, 40), 'Q0VSVElGSUNBRE8=', SENHA_DO_PFX, TOKEN_NOTABIG, '11222333000181'])
      expect(texto, proibido).not.toContain(proibido)
  })
})

// ── POST /v2/fiscal/nfe e GET /v2/fiscal/nfe/{ref}?cnpj= (fiscal FIS-04 §10.7) ────

const NFE = '/v2/fiscal/nfe'
const notaAutorizada = { ref: 'teste-0001', situacao: 'autorizada', codigo_sefaz: '100', motivo: 'Autorizado o uso da NF-e', chave: '3'.repeat(44), serie: 1, numero: 1, protocolo: '135260000000001', modelo: 55, ja_existia: false }

describe('emissão e consulta', () => {
  let comRegistro: Awaited<ReturnType<typeof subirApp>> // FISCAL_ANEXAR_REGISTRO=true
  beforeAll(async () => { comRegistro = await subirApp({ NOTABIG_URL_BASE: falsa.url, NOTABIG_TOKEN: TOKEN_NOTABIG, FISCAL_ANEXAR_REGISTRO: true }) })
  afterAll(async () => { await comRegistro.app.close() })
  beforeEach(() => {
    registroDasRotas.linhas.length = 0 // "tabela" vazia a cada teste
    falsa.responder = () => ({ status: 200, corpo: notaAutorizada })
  })

  it('1 (casos 10.7). ref nova → 201 com os campos em camelCase e registro null; a mesma ref de novo → 200, um registro só', async () => {
    const primeira = await chamar(comNotabig.url, NFE, doAdmin(), umPedido())
    expect(primeira.status).toBe(201)
    expect(primeira.corpo).toEqual({
      data: {
        ref: 'teste-0001', situacao: 'AUTORIZADA', codigoSefaz: '100', motivo: 'Autorizado o uso da NF-e', chave: '3'.repeat(44),
        serie: 1, numero: 1, protocolo: '135260000000001', modelo: 55, jaExistia: false, orientacao: null, registro: null,
      },
    })
    expect(registroDasRotas.linhas[0]).toMatchObject({ situacao: 'AUTORIZADA', chave: '3'.repeat(44), protocolo: '135260000000001' })
    falsa.responder = () => ({ status: 200, corpo: { ...notaAutorizada, ja_existia: true } })
    const segunda = await chamar(comNotabig.url, NFE, doAdmin(), umPedido())
    expect([segunda.status, segunda.corpo.data.jaExistia, registroDasRotas.linhas.length]).toEqual([200, true, 1])
  })

  it('1. com FISCAL_ANEXAR_REGISTRO=true o registro vem preenchido (datas em ISO 8601), sem campo snake_case', async () => {
    const { status, corpo } = await chamar(comRegistro.url, NFE, doAdmin(), umPedido())
    expect(status).toBe(201)
    expect(corpo.data.registro).toMatchObject({ cnpjEmitente: '11222333000181', modelo: 55, ambiente: 2, ref: 'teste-0001', situacao: 'AUTORIZADA', codigoSefaz: '100' })
    expect(corpo.data.registro.criadaEm).toMatch(/^\d{4}-\d{2}-\d{2}T/)
    const chaves = [...Object.keys(corpo.data), ...Object.keys(corpo.data.registro)]
    expect(chaves.filter(chave => chave.includes('_'))).toEqual([])
  })

  it('2. NotaBig 202 → 201 com PROCESSANDO, protocolo null e a orientação', async () => {
    falsa.responder = () => ({ status: 202, corpo: { ...notaAutorizada, situacao: 'processando', protocolo: null, chave: null, codigo_sefaz: null, motivo: null } })
    const { status, corpo } = await chamar(comNotabig.url, NFE, doAdmin(), umPedido())
    expect([status, corpo.data.situacao, corpo.data.protocolo]).toEqual([201, 'PROCESSANDO', null])
    expect(corpo.data.orientacao).toBe('A Sefaz ainda não respondeu. Consulte GET /v2/fiscal/nfe/teste-0001?cnpj=11222333000181 em alguns instantes.')
  })

  it('2 (casos 10.7). POST sem ref → 422 (obrigatória na emissão), sem chamar', async () => {
    const pedido = umPedido()
    delete pedido.ref
    const { status, corpo } = await chamar(comNotabig.url, NFE, doAdmin(), pedido)
    expect([status, corpo.erro.detalhes]).toEqual([422, [{ campo: 'ref', mensagem: 'Campo obrigatório.' }]])
    expect(falsa.pedidos).toHaveLength(0)
  })

  it('8. ambiente 1 ou modelo 65 → 409 sem chamar e sem criar registro', async () => {
    expect((await chamar(comNotabig.url, NFE, doAdmin(), { ...umPedido(), ambiente: 1 })).corpo.erro.codigo).toBe('AMBIENTE_NAO_LIBERADO')
    expect((await chamar(comNotabig.url, NFE, doAdmin(), { ...umPedido(), modelo: 65 })).corpo.erro.codigo).toBe('MODELO_NAO_LIBERADO')
    expect([falsa.pedidos.length, registroDasRotas.linhas.length]).toEqual([0, 0])
  })

  it('5b. Sefaz rejeita o número: 539 → 409 NUMERO_JA_USADO e 206 → 409 NUMERO_INUTILIZADO, registro REJEITADA, e a mesma ref com outro número é recusada', async () => {
    const casos = [{ codigoSefaz: '539', codigo: 'NUMERO_JA_USADO' }, { codigoSefaz: '206', codigo: 'NUMERO_INUTILIZADO' }]
    for (const { codigoSefaz, codigo } of casos) {
      registroDasRotas.linhas.length = 0
      falsa.responder = () => ({ status: 422, corpo: { message: 'Rejeitada', camada: 'sefaz', nota: { ...notaAutorizada, situacao: 'rejeitada', codigo_sefaz: codigoSefaz, motivo: 'Motivo da Sefaz', protocolo: null } } })
      const resposta = await chamar(comNotabig.url, NFE, doAdmin(), umPedido())
      expect([resposta.status, resposta.corpo.erro.codigo, resposta.corpo.erro.detalhes], codigoSefaz).toEqual([409, codigo, null])
      expect(resposta.corpo.erro.mensagem, codigoSefaz).toContain('uma ref nova e OUTRO número (ou sem o campo numero')
      expect(registroDasRotas.linhas[0]?.situacao, codigoSefaz).toBe('REJEITADA')
      // O que a mensagem manda fazer: a mesma ref com outro número é recusada pela plataforma.
      const mesmaRefOutroNumero = await chamar(comNotabig.url, NFE, doAdmin(), { ...umPedido(), numero: 99 })
      expect([mesmaRefOutroNumero.status, mesmaRefOutroNumero.corpo.erro.codigo], codigoSefaz).toEqual([409, 'REF_JA_USADA_COM_OUTRO_NUMERO'])
    }
  })

  it('5/6. rejeição (422) e denegação (409) da Sefaz, com detalhes null', async () => {
    falsa.responder = () => ({ status: 422, corpo: { message: 'Rejeitada', camada: 'sefaz', nota: { ...notaAutorizada, situacao: 'rejeitada', codigo_sefaz: '225', motivo: 'Falha no Schema XML', protocolo: null } } })
    const rejeitada = await chamar(comNotabig.url, NFE, doAdmin(), umPedido())
    expect([rejeitada.status, rejeitada.corpo.erro.codigo, rejeitada.corpo.erro.detalhes]).toEqual([422, 'NOTA_REJEITADA_PELA_SEFAZ', null])
    expect(rejeitada.corpo.erro.mensagem).toContain('código 225: Falha no Schema XML')
    // O reenvio com a mesma ref e o mesmo número volta a ser aceito: 200 e AUTORIZADA.
    falsa.responder = () => ({ status: 200, corpo: notaAutorizada })
    const reenvio = await chamar(comNotabig.url, NFE, doAdmin(), umPedido())
    expect([reenvio.status, registroDasRotas.linhas[0]?.situacao]).toEqual([200, 'AUTORIZADA'])

    registroDasRotas.linhas.length = 0
    falsa.responder = () => ({ status: 422, corpo: { message: 'Denegada', camada: 'sefaz', nota: { ...notaAutorizada, situacao: 'denegada', codigo_sefaz: '302', motivo: 'Irregularidade' } } })
    const denegada = await chamar(comNotabig.url, NFE, doAdmin(), umPedido())
    expect([denegada.status, denegada.corpo.erro.codigo, registroDasRotas.linhas[0]?.situacao]).toEqual([409, 'NOTA_DENEGADA_PELA_SEFAZ', 'DENEGADA'])
    // Nenhuma resposta posterior tira a nota de DENEGADA.
    falsa.responder = () => ({ status: 200, corpo: notaAutorizada })
    await chamar(comNotabig.url, NFE, doAdmin(), umPedido())
    expect(registroDasRotas.linhas[0]?.situacao).toBe('DENEGADA')
  })

  it('9/12. 409, 401 e 429 da NotaBig e os 422 por texto → códigos, status e situação do registro da tabela §4.3', async () => {
    const casos: [number, Record<string, unknown>, number, string, string | null][] = [
      [409, { message: 'em processamento' }, 409, 'REF_EM_PROCESSAMENTO', 'ENVIANDO'],
      [401, { message: 'x' }, 503, 'NOTABIG_CREDENCIAL_RECUSADA', 'RECUSADA'],
      [429, { message: 'x' }, 429, 'NOTABIG_LIMITE_DE_PEDIDOS', 'RECUSADA'],
      [422, { message: 'O número 1 da série 1 já foi usado.' }, 409, 'NUMERO_JA_USADO', 'RECUSADA'],
      [422, { message: 'CNPJ sem certificado ativo.' }, 409, 'EMITENTE_SEM_CERTIFICADO', 'RECUSADA'],
      [422, { message: 'Produção não liberada.' }, 409, 'AMBIENTE_NAO_LIBERADO', 'RECUSADA'],
      [422, { message: 'x', camada: 'conta', divergencias: [{ campo: 'items.0.valor_total', mensagem: 'diverge' }] }, 422, 'NOTA_RECUSADA_NA_CONTA', 'RECUSADA'],
    ]
    for (const [daNotabig, corpoDaNotabig, nosso, codigo, situacao] of casos) {
      registroDasRotas.linhas.length = 0
      falsa.responder = () => ({ status: daNotabig, corpo: corpoDaNotabig })
      const { status, corpo } = await chamar(comNotabig.url, NFE, doAdmin(), umPedido())
      expect([status, corpo.erro.codigo], codigo).toEqual([nosso, codigo])
      if (codigo !== 'NOTA_RECUSADA_NA_CONTA') expect(corpo.erro.detalhes, codigo).toBeNull()
      expect(registroDasRotas.linhas[0]?.situacao, codigo).toBe(situacao)
    }
  })

  it('7/3. tempo esgotado → continua ENVIANDO, 503 com a orientação; o reenvio atualiza o MESMO registro; sobre AUTORIZADA não rebaixa', async () => {
    const lento = await subirApp({ NOTABIG_URL_BASE: falsa.url, NOTABIG_TOKEN: TOKEN_NOTABIG, NOTABIG_TIMEOUT_MS: 50 })
    try {
      falsa.responder = () => 'nao-responder'
      const { status, corpo } = await chamar(lento.url, NFE, doAdmin(), umPedido())
      expect([status, corpo.erro.codigo]).toEqual([503, 'NOTABIG_SEM_RESPOSTA'])
      expect(corpo.erro.mensagem).toBe('A nota pode ter sido emitida. Repita com a mesma ref ou consulte GET /v2/fiscal/nfe/teste-0001?cnpj=11222333000181.')
      expect(registroDasRotas.linhas.map(l => l.situacao)).toEqual(['ENVIANDO'])
      const id = registroDasRotas.linhas[0]?.id
      falsa.responder = () => ({ status: 200, corpo: notaAutorizada })
      expect((await chamar(lento.url, NFE, doAdmin(), umPedido())).status).toBe(200)
      expect(registroDasRotas.linhas.map(l => [l.id, l.situacao])).toEqual([[id, 'AUTORIZADA']])
      falsa.responder = () => 'nao-responder'
      await chamar(lento.url, NFE, doAdmin(), umPedido())
      expect(registroDasRotas.linhas[0]?.situacao).toBe('AUTORIZADA')
    } finally {
      await lento.app.close()
    }
  })

  it('4. a mesma ref com outro número → 409 REF_JA_USADA_COM_OUTRO_NUMERO, sem chamar', async () => {
    await chamar(comNotabig.url, NFE, doAdmin(), umPedido())
    falsa.pedidos.length = 0
    const { status, corpo } = await chamar(comNotabig.url, NFE, doAdmin(), { ...umPedido(), numero: 2 })
    expect([status, corpo.erro.codigo, falsa.pedidos.length]).toEqual([409, 'REF_JA_USADA_COM_OUTRO_NUMERO', 0])
  })

  it('3/14 (casos 10.7). GET sem cnpj ou com CNPJ inválido → 422 sem chamar; com cnpj → 200 com jaExistia null', async () => {
    const semCnpj = await chamar(comNotabig.url, `${NFE}/teste-0001`, doAdmin())
    expect([semCnpj.status, semCnpj.corpo.erro.detalhes[0].campo]).toEqual([422, 'cnpj'])
    expect((await chamar(comNotabig.url, `${NFE}/teste-0001?cnpj=123`, doAdmin())).status).toBe(422)
    expect(falsa.pedidos).toHaveLength(0)
    falsa.responder = () => ({ status: 200, corpo: { ...notaAutorizada, ja_existia: undefined } })
    const { status, corpo } = await chamar(comNotabig.url, `${NFE}/teste-0001?cnpj=11222333000181`, doAdmin())
    expect([status, corpo.data.jaExistia, corpo.data.situacao]).toEqual([200, null, 'AUTORIZADA'])
    expect(falsa.pedidos[0]?.caminho).toBe('/api/v1/nfe/teste-0001?cnpj=11222333000181')
  })

  it('13. PROCESSANDO que virou AUTORIZADA: a consulta atualiza o registro', async () => {
    falsa.responder = () => ({ status: 202, corpo: { ...notaAutorizada, situacao: 'processando', protocolo: null } })
    await chamar(comRegistro.url, NFE, doAdmin(), umPedido())
    expect(registroDasRotas.linhas[0]?.situacao).toBe('PROCESSANDO')
    falsa.responder = () => ({ status: 200, corpo: notaAutorizada })
    const { status, corpo } = await chamar(comRegistro.url, `${NFE}/teste-0001?cnpj=11222333000181`, doAdmin())
    expect([status, corpo.data.registro.situacao, registroDasRotas.linhas[0]?.situacao]).toEqual([200, 'AUTORIZADA', 'AUTORIZADA'])
  })

  it('15. ref inexistente → 404 NOTA_NAO_ENCONTRADA com detalhes null; o registro não muda', async () => {
    falsa.responder = () => 'nao-responder'
    const lento = await subirApp({ NOTABIG_URL_BASE: falsa.url, NOTABIG_TOKEN: TOKEN_NOTABIG, NOTABIG_TIMEOUT_MS: 50 })
    try { await chamar(lento.url, NFE, doAdmin(), umPedido()) } finally { await lento.app.close() } // deixa um registro ENVIANDO
    falsa.responder = () => ({ status: 404, corpo: { message: 'Nota não encontrada' } })
    const { status, corpo } = await chamar(comNotabig.url, `${NFE}/teste-0001?cnpj=11222333000181`, doAdmin())
    expect([status, corpo.erro]).toEqual([404, { codigo: 'NOTA_NAO_ENCONTRADA', mensagem: 'Não há nota com esta ref para este CNPJ.', detalhes: null }])
    expect(registroDasRotas.linhas[0]?.situacao).toBe('ENVIANDO')
  })

  it('17. nota emitida fora desta plataforma → 200 com a nota e registro null (mesmo com anexar), nada criado', async () => {
    const { status, corpo } = await chamar(comRegistro.url, `${NFE}/teste-0001?cnpj=11222333000181`, doAdmin())
    expect([status, corpo.data.registro, registroDasRotas.linhas.length]).toEqual([200, null, 0])
  })

  it('4 (casos 10.7). sem token → 401 nas duas rotas; NotaBig não configurada → 503', async () => {
    expect((await chamar(comNotabig.url, NFE, {}, umPedido())).status).toBe(401)
    expect((await chamar(comNotabig.url, `${NFE}/teste-0001?cnpj=11222333000181`)).status).toBe(401)
    expect((await chamar(semNotabig.url, NFE, doAdmin(), umPedido())).corpo.erro.codigo).toBe('NOTABIG_NAO_CONFIGURADA')
    expect(registroDasRotas.linhas).toHaveLength(0)
  })

  it('10. nenhum log tem o token, a chave, o corpo da nota, o destinatário ou o CNPJ inteiro', async () => {
    await chamar(comNotabig.url, NFE, doAdmin(), umPedido())
    await chamar(comNotabig.url, `${NFE}/teste-0001?cnpj=11222333000181`, doAdmin())
    const texto = comNotabig.log.texto()
    for (const proibido of [TOKEN_NOTABIG, CHAVE_TESTE, 'Produto exemplo', 'CLIENTE EXEMPLO', '99888777000166', '11222333000181', 'Venda de mercadoria'])
      expect(texto, proibido).not.toContain(proibido)
  })
})

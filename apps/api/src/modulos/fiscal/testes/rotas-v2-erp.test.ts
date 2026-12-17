// Testes das 12 rotas /v2/erp/fiscal/* (fiscal FIS-09 §10, casos 18 a 27).
// Sobe o app de verdade (pipe, envelope, filtro de erros, guard global e o guard do fiscal) com o adaptador
// da NotaBig de verdade apontando para a NotaBig FALSA. A licença e a ficha vêm da porta em memória
// (sem PostgreSQL). Os tokens do ERP são RS256 de teste, assinados com a chave de teste da plataforma.
import { describe, it, expect, beforeAll, afterAll, beforeEach } from 'vitest'
import { tokenDoAdmin, tokenDoErp } from '../../../plataforma/seguranca/testes/apoio'
import { LICENCAS_DO_FISCAL, NUMERACAO, REGISTRO_DE_EVENTOS, REGISTRO_DE_INUTILIZACOES, REGISTRO_DE_NOTAS } from '../fiscal.module'
import { CHAVE_TESTE, TOKEN_NOTABIG, chamarJson, subirAppDoFiscal } from './apoio/app-do-fiscal'
import { CNPJ_FICTICIO, inutilizacao, notaAutorizada, notaCancelada, notaCorrigida } from './apoio/exemplos-notabig'
import { subirNotabigFalsa, type NotabigFalsa } from './apoio/notabig-falsa'
import { ContadoresEmMemoria } from './em-memoria/contadores-em-memoria'
import { LicencasDoFiscalEmMemoria, umaLicencaFiscal } from './em-memoria/licencas-do-fiscal-em-memoria'
import { NumeracaoEmMemoria } from './em-memoria/numeracao-em-memoria'
import { RegistroDeEventosEmMemoria } from './em-memoria/registro-de-eventos-em-memoria'
import { RegistroDeInutilizacoesEmMemoria } from './em-memoria/registro-de-inutilizacoes-em-memoria'
import { RegistroDeNotasEmMemoria, umRegistro } from './em-memoria/registro-de-notas-em-memoria'

// ── As licenças de teste (cada uma com um defeito, ou nenhum) ─────────────────────
const CNPJ_B = '99888777000166' // o CNPJ de OUTRA loja
const empresa = (cnpj: string, ambiente = 2) => ({ cnpj, ambiente, certificadoStatus: 'ATIVO', certificadoVenceEm: new Date('2027-03-01T00:00:00Z') })
const licencas = new LicencasDoFiscalEmMemoria(
  [
    umaLicencaFiscal({ id: 'lic-a', empresa: empresa(CNPJ_FICTICIO) }), //                              a loja A: tudo certo
    umaLicencaFiscal({ id: 'lic-b', empresa: empresa(CNPJ_B) }), //                                      a loja B: tudo certo, outro CNPJ
    umaLicencaFiscal({ id: 'lic-suspensa', status: 'SUSPENSA', empresa: empresa(CNPJ_FICTICIO) }),
    umaLicencaFiscal({ id: 'lic-vencida', venceEm: new Date('2026-12-01T00:00:00Z'), empresa: empresa(CNPJ_FICTICIO) }), // ATIVA, mas no passado
    umaLicencaFiscal({ id: 'lic-sem-modulo', modulos: [], empresa: empresa(CNPJ_FICTICIO) }),
    umaLicencaFiscal({ id: 'lic-sem-ficha', empresa: null }),
    umaLicencaFiscal({ id: 'lic-producao', empresa: empresa(CNPJ_FICTICIO, 1) }), //                     ficha em produção
    umaLicencaFiscal({ id: 'lic-revogada', empresa: empresa(CNPJ_FICTICIO) }),
  ],
  [{ licencaId: 'lic-revogada', hwid: 'HWID-VELHO' }],
)

// O registro das notas, as faixas e a numeração dividem os MESMOS contadores (como no banco).
const contadores = new ContadoresEmMemoria()
const faixas = new RegistroDeInutilizacoesEmMemoria(contadores)
const notas = new RegistroDeNotasEmMemoria(contadores, faixas)
const numeracao = new NumeracaoEmMemoria(notas, faixas)
const eventos = new RegistroDeEventosEmMemoria()
let falsa: NotabigFalsa
let comNotabig: Awaited<ReturnType<typeof subirAppDoFiscal>> // NotaBig ligada; versão mínima do ERP 2.10.0
let semNotabig: Awaited<ReturnType<typeof subirAppDoFiscal>> // sem NOTABIG_URL_BASE e NOTABIG_TOKEN
const trocas = (): [symbol, unknown][] => [
  [LICENCAS_DO_FISCAL, licencas], [REGISTRO_DE_NOTAS, notas], [REGISTRO_DE_EVENTOS, eventos], [REGISTRO_DE_INUTILIZACOES, faixas], [NUMERACAO, numeracao],
]

beforeAll(async () => {
  falsa = await subirNotabigFalsa()
  comNotabig = await subirAppDoFiscal({
    config: { NOTABIG_URL_BASE: falsa.url, NOTABIG_TOKEN: TOKEN_NOTABIG, NOTABIG_CHAVE_TESTE: CHAVE_TESTE, ERP_VERSAO_MINIMA: '2.10.0' },
    trocas: trocas(),
  })
  semNotabig = await subirAppDoFiscal({ config: { ERP_VERSAO_MINIMA: '2.10.0' }, trocas: trocas() })
})
afterAll(async () => {
  await comNotabig.app.close()
  await semNotabig.app.close()
  await falsa.fechar()
})
beforeEach(() => {
  falsa.pedidos.length = 0
  notas.linhas.length = 0
  eventos.linhas.length = 0
  falsa.responder = () => ({ status: 200, corpo: {} })
})

// Cabeçalhos de um ERP novo: o token da licença (e da máquina) + a versão.
const doErp = (licencaId = 'lic-a', hwid: string | null = 'HWID-1', versao: string | null = '2.14.0') => ({
  Authorization: `Bearer ${tokenDoErp({ licencaId, ...(hwid === null ? {} : { hwid }) })}`,
  ...(versao === null ? {} : { 'X-ERP-Versao': versao }),
})
const chamar = (metodo: 'GET' | 'POST', caminho: string, cabecalhos: Record<string, string>, corpo?: unknown, app = comNotabig) =>
  chamarJson(app.url + caminho, metodo, cabecalhos, corpo)
// Um GET de arquivo: status, cabeçalhos e os BYTES (sem converter para texto).
async function baixar(caminho: string, cabecalhos: Record<string, string> = doErp()) {
  const resposta = await fetch(comNotabig.url + caminho, { headers: cabecalhos })
  return { status: resposta.status, cabecalhos: resposta.headers, bytes: Buffer.from(await resposta.arrayBuffer()) }
}

// O corpo do exemplo da FIS-03 §4.1 (fictício), no CNPJ da loja A. Sem "numero": a plataforma aloca.
function umPedido(mudar: Record<string, unknown> = {}): Record<string, any> {
  return {
    ref: 'erp-0001', ambiente: 2, modelo: 55, serie: 1, natureza_operacao: 'Venda de mercadoria', consumidor_final: 1, presenca_comprador: 1, modalidade_frete: 9,
    emitente: {
      cnpj: CNPJ_FICTICIO, razao_social: 'EMPRESA EXEMPLO LTDA', inscricao_estadual: '0012345678', codigo_regime_tributario: 1,
      endereco: { logradouro: 'Rua Exemplo', numero: '100', bairro: 'Centro', codigo_municipio: '3550308', uf: 'SP', cep: '01001000' },
    },
    destinatario: { cnpj: CNPJ_B, nome: 'CLIENTE EXEMPLO LTDA' },
    items: [{ descricao: 'Produto exemplo', valor_total: '10.00' }],
    formas_pagamento: [{ meio: '01', valor: '10.00' }],
    ...mudar,
  }
}
const comEmitente = (cnpj: string, ambiente = 2) => umPedido({ ambiente, emitente: { ...umPedido().emitente, cnpj } })
const JUSTIFICATIVA = 'Venda cancelada pelo cliente antes da entrega'
const CORRECAO = 'Onde se lê Rua A, leia-se Rua B, número 100.'
const inutilizar = (mudar: Record<string, unknown> = {}) => ({
  cnpj: CNPJ_FICTICIO, uf: 'CE', ambiente: 2, serie: 1, numeroInicial: 20, numeroFinal: 25, ano: 2026, justificativa: 'Numeros pulados por falha no sistema', ...mudar,
})

// As 12 rotas: [método, caminho, corpo que o POST precisa mandar].
const ROTAS: [('GET' | 'POST'), string, unknown?][] = [
  ['GET', '/v2/erp/fiscal/config'],
  ['POST', '/v2/erp/fiscal/nfe/conferir', {}],
  ['POST', '/v2/erp/fiscal/nfe', {}],
  ['GET', '/v2/erp/fiscal/nfe/erp-0001'],
  ['POST', '/v2/erp/fiscal/nfe/erp-0001/cancelamento', {}],
  ['POST', '/v2/erp/fiscal/nfe/erp-0001/carta-correcao', {}],
  ['POST', '/v2/erp/fiscal/nfe/inutilizacao', {}],
  ['GET', '/v2/erp/fiscal/nfe/erp-0001/xml'],
  ['GET', '/v2/erp/fiscal/nfe/erp-0001/danfe'],
  ['GET', '/v2/erp/fiscal/nfe/erp-0001/cancelamento/xml'],
  ['GET', '/v2/erp/fiscal/nfe/erp-0001/carta-correcao/1/xml'],
  ['GET', '/v2/erp/fiscal/nfe/erp-0001/carta-correcao/1/pdf'],
]

describe('padrão do ERP nas 12 rotas', () => {
  it('18. sem token → 401; sem X-ERP-Versao → 400 ERP_VERSAO_AUSENTE; versão abaixo da mínima → 426 ERP_DESATUALIZADO', async () => {
    expect(ROTAS).toHaveLength(12)
    for (const [metodo, caminho, corpo] of ROTAS) {
      const semToken = await chamar(metodo, caminho, {}, corpo)
      expect(semToken.status, `${caminho} sem token`).toBe(401)

      const semVersao = await chamar(metodo, caminho, doErp('lic-a', 'HWID-1', null), corpo)
      expect([semVersao.status, semVersao.corpo.erro.codigo], `${caminho} sem versão`).toEqual([400, 'ERP_VERSAO_AUSENTE'])

      const antiga = await chamar(metodo, caminho, doErp('lic-a', 'HWID-1', '2.9.0'), corpo)
      expect([antiga.status, antiga.corpo.erro.codigo], `${caminho} versão antiga`).toEqual([426, 'ERP_DESATUALIZADO'])
    }
    expect(falsa.pedidos).toHaveLength(0) // nenhuma chamada à NotaBig
  })

  it('18b. token do painel (admin) não vale nas rotas do ERP → 401', async () => {
    const doAdmin = { Authorization: `Bearer ${tokenDoAdmin()}`, 'X-ERP-Versao': '2.14.0' }
    for (const [metodo, caminho, corpo] of ROTAS) expect((await chamar(metodo, caminho, doAdmin, corpo)).status, caminho).toBe(401)
  })
})

describe('direitos da licença (guard do fiscal)', () => {
  it('19. máquina revogada → 401 LICENCA_HWID_REVOGADO em TODAS as rotas, mesmo com o corpo inválido (o guard vem antes do pipe)', async () => {
    for (const [metodo, caminho, corpo] of ROTAS) {
      const { status, corpo: resposta } = await chamar(metodo, caminho, doErp('lic-revogada', 'HWID-VELHO'), corpo)
      expect([status, resposta.erro.codigo], caminho).toEqual([401, 'LICENCA_HWID_REVOGADO'])
    }
    // Outra máquina da MESMA licença não é a revogada: segue (aqui, até o erro do corpo vazio).
    expect((await chamar('POST', '/v2/erp/fiscal/nfe', doErp('lic-revogada', 'HWID-NOVO'), {})).status).toBe(422)
    expect(falsa.pedidos).toHaveLength(0)
  })

  it('20. licença suspensa, vencida, sem módulo, sem ficha e inexistente: o erro certo, antes do corpo e sem chamar a NotaBig', async () => {
    const casos: [string, number, string][] = [
      ['lic-suspensa', 403, 'LICENCA_SUSPENSA'],
      ['lic-vencida', 403, 'LICENCA_VENCIDA'],
      ['lic-sem-modulo', 403, 'MODULO_FISCAL_NAO_CONTRATADO'],
      ['lic-sem-ficha', 409, 'EMPRESA_FISCAL_NAO_CONFIGURADA'],
      ['nao-existe', 404, 'FISCAL_LICENCA_NAO_ENCONTRADA'],
    ]
    for (const [licencaId, statusEsperado, codigo] of casos) {
      // Todas as rotas menos a config (que tem o caso próprio abaixo); corpo vazio prova que o guard vem antes do pipe.
      for (const [metodo, caminho, corpo] of ROTAS.filter(r => !r[1].endsWith('/config'))) {
        const { status, corpo: resposta } = await chamar(metodo, caminho, doErp(licencaId), corpo)
        expect([status, resposta.erro.codigo], `${licencaId} ${caminho}`).toEqual([statusEsperado, codigo])
      }
    }
    expect(falsa.pedidos).toHaveLength(0)
  })

  it('20b. a config responde 200 sem o módulo e sem a ficha, com as pendências; suspensa e vencida continuam recusadas', async () => {
    const semModulo = await chamar('GET', '/v2/erp/fiscal/config', doErp('lic-sem-modulo'))
    expect([semModulo.status, semModulo.corpo.data]).toEqual([200, expect.objectContaining({ moduloNfe: false, pronto: false, pendencias: ['MODULO_NFE_AUSENTE'] })])
    const semFicha = await chamar('GET', '/v2/erp/fiscal/config', doErp('lic-sem-ficha'))
    expect([semFicha.status, semFicha.corpo.data]).toEqual([200, expect.objectContaining({ cnpj: null, ambiente: null, certificado: null, pendencias: ['EMPRESA_NAO_CONFIGURADA'] })])
    for (const [licencaId, codigo] of [['lic-suspensa', 'LICENCA_SUSPENSA'], ['lic-vencida', 'LICENCA_VENCIDA'], ['nao-existe', 'FISCAL_LICENCA_NAO_ENCONTRADA']] as const)
      expect((await chamar('GET', '/v2/erp/fiscal/config', doErp(licencaId))).corpo.erro.codigo, licencaId).toBe(codigo)
  })
})

describe('GET /v2/erp/fiscal/config', () => {
  it('13. loja pronta: 200 { data } com os campos combinados, sem chamar a NotaBig, e sem segredo nenhum', async () => {
    const { status, corpo } = await chamar('GET', '/v2/erp/fiscal/config', doErp())
    expect(status).toBe(200)
    expect(corpo).toEqual({
      data: {
        cnpj: '11.222.333/0001-81', ambiente: 2, ambienteLiberado: true, moduloNfe: true,
        certificado: { situacao: 'ATIVO', venceEm: '2027-03-01T00:00:00.000Z' }, pronto: true, pendencias: [],
      },
    })
    expect(falsa.pedidos).toHaveLength(0) // a rota é barata: nunca vai à NotaBig
    const texto = JSON.stringify(corpo)
    expect(texto).not.toContain(TOKEN_NOTABIG)
  })

  it('12/23. ficha em produção com só homologação liberada: ambienteLiberado falso e a pendência AMBIENTE_NAO_LIBERADO', async () => {
    const { corpo } = await chamar('GET', '/v2/erp/fiscal/config', doErp('lic-producao'))
    expect(corpo.data).toMatchObject({ ambiente: 1, ambienteLiberado: false, pronto: false, pendencias: ['AMBIENTE_NAO_LIBERADO'] })
  })

  it('funciona também sem a NotaBig configurada (nunca a usa)', async () => {
    expect((await chamar('GET', '/v2/erp/fiscal/config', doErp(), undefined, semNotabig)).status).toBe(200)
  })
})

describe('emissão, conferência e consulta', () => {
  // Semeia o contador da série da loja A pelo PAINEL (a numeração é só do admin).
  async function semearNumeracao(proximoNumero: number) {
    const admin = { Authorization: `Bearer ${tokenDoAdmin()}` }
    const r = await chamarJson(`${comNotabig.url}/v2/fiscal/numeracao/${CNPJ_FICTICIO}`, 'PUT', admin, { ambiente: 2, modelo: 55, serie: 1, proximoNumero })
    expect(r.status).toBe(201) // a primeira vez cria o contador da série (as outras, 200)
  }

  it('21. emissão feliz: 201 e depois 200 na repetição; a plataforma aloca o número (o "numero" do ERP é ignorado) e usa o CNPJ da ficha', async () => {
    await semearNumeracao(10)
    falsa.responder = () => ({ status: 200, corpo: { ...notaAutorizada({ ref: 'erp-0001', numero: 10 }), ja_existia: false } })
    const primeira = await chamar('POST', '/v2/erp/fiscal/nfe', doErp(), umPedido({ numero: 999 }))
    expect(primeira.status).toBe(201)
    expect(primeira.corpo.data).toMatchObject({ ref: 'erp-0001', situacao: 'AUTORIZADA', numero: 10, jaExistia: false })

    const enviado = JSON.parse(falsa.pedidos.at(-1)!.corpo)
    expect(enviado.numero).toBe(10) //                 o número do contador, não o 999 que o ERP mandou
    expect(enviado.emitente.cnpj).toBe(CNPJ_FICTICIO) // o CNPJ da ficha da licença
    expect(notas.linhas).toHaveLength(1)
    expect(notas.linhas[0]).toMatchObject({ cnpjEmitente: CNPJ_FICTICIO, ref: 'erp-0001', numero: 10 })

    falsa.responder = () => ({ status: 200, corpo: { ...notaAutorizada({ ref: 'erp-0001', numero: 10 }), ja_existia: true } })
    const repetida = await chamar('POST', '/v2/erp/fiscal/nfe', doErp(), umPedido())
    expect([repetida.status, repetida.corpo.data.jaExistia, notas.linhas.length]).toEqual([200, true, 1])
  })

  it('conferir: 200, o corpo vai para a NotaBig (numero é exigido na conferência, como no painel) e nada é gravado', async () => {
    falsa.responder = () => ({ status: 200, corpo: { confere: true, modelo: 55, chave: '3'.repeat(44), xml: '<NFe/>', itens: 1, totais: { valor_nota: '10.00' } } })
    const { status, corpo } = await chamar('POST', '/v2/erp/fiscal/nfe/conferir', doErp(), umPedido({ numero: 1 }))
    expect([status, corpo.data.confere]).toEqual([200, true])
    expect(falsa.pedidos).toHaveLength(1)
    expect(notas.linhas).toHaveLength(0)
  })

  it('consultar: usa o CNPJ da LICENÇA (nunca da URL) e devolve a nota', async () => {
    falsa.responder = () => ({ status: 200, corpo: notaAutorizada({ ref: 'erp-0001' }) })
    const { status, corpo } = await chamar('GET', '/v2/erp/fiscal/nfe/erp-0001', doErp())
    expect([status, corpo.data.situacao, corpo.data.jaExistia]).toEqual([200, 'AUTORIZADA', null])
    expect(falsa.pedidos[0]!.caminho).toContain(`cnpj=${CNPJ_FICTICIO}`)
  })

  it('22. corpo com o CNPJ de OUTRA empresa → 403 CNPJ_DIFERENTE_DA_LICENCA, sem chamar a NotaBig e sem repetir o CNPJ da ficha; ambiente diferente → 409', async () => {
    for (const caminho of ['/v2/erp/fiscal/nfe', '/v2/erp/fiscal/nfe/conferir']) {
      const outroCnpj = await chamar('POST', caminho, doErp(), { ...comEmitente(CNPJ_B), numero: 1 })
      expect([outroCnpj.status, outroCnpj.corpo.erro.codigo], caminho).toEqual([403, 'CNPJ_DIFERENTE_DA_LICENCA'])
      expect(JSON.stringify(outroCnpj.corpo)).not.toContain(CNPJ_FICTICIO) // o CNPJ da ficha não vaza na mensagem

      const outroAmbiente = await chamar('POST', caminho, doErp(), { ...comEmitente(CNPJ_FICTICIO, 1), numero: 1 })
      expect([outroAmbiente.status, outroAmbiente.corpo.erro.codigo], caminho).toEqual([409, 'AMBIENTE_DIFERENTE_DA_FICHA'])
    }
    expect(falsa.pedidos).toHaveLength(0)
    expect(notas.linhas).toHaveLength(0)
  })

  it('22b. inutilização com CNPJ de outra empresa → 403 e NADA vai à NotaBig (é irreversível); ambiente diferente → 409', async () => {
    const outroCnpj = await chamar('POST', '/v2/erp/fiscal/nfe/inutilizacao', doErp(), inutilizar({ cnpj: CNPJ_B }))
    expect([outroCnpj.status, outroCnpj.corpo.erro.codigo]).toEqual([403, 'CNPJ_DIFERENTE_DA_LICENCA'])
    const outroAmbiente = await chamar('POST', '/v2/erp/fiscal/nfe/inutilizacao', doErp(), inutilizar({ ambiente: 1 }))
    expect([outroAmbiente.status, outroAmbiente.corpo.erro.codigo]).toEqual([409, 'AMBIENTE_DIFERENTE_DA_FICHA'])
    expect(falsa.pedidos).toHaveLength(0)
  })

  it('23. ficha em produção com FISCAL_AMBIENTES_LIBERADOS=2 → 409 AMBIENTE_NAO_LIBERADO, sem chamar a NotaBig', async () => {
    const { status, corpo } = await chamar('POST', '/v2/erp/fiscal/nfe', doErp('lic-producao'), comEmitente(CNPJ_FICTICIO, 1))
    expect([status, corpo.erro.codigo]).toEqual([409, 'AMBIENTE_NAO_LIBERADO'])
    expect(falsa.pedidos).toHaveLength(0)
  })

  it('26. sem NOTABIG_* configurado → 503 NOTABIG_NAO_CONFIGURADA nas rotas que chamam a NotaBig', async () => {
    const chamadas: [('GET' | 'POST'), string, unknown?][] = [
      ['POST', '/v2/erp/fiscal/nfe/conferir', { ...umPedido(), numero: 1 }],
      ['POST', '/v2/erp/fiscal/nfe', umPedido()],
      ['GET', '/v2/erp/fiscal/nfe/erp-0001'],
      ['POST', '/v2/erp/fiscal/nfe/erp-0001/cancelamento', { justificativa: JUSTIFICATIVA }],
      ['POST', '/v2/erp/fiscal/nfe/erp-0001/carta-correcao', { correcao: CORRECAO }],
      ['POST', '/v2/erp/fiscal/nfe/inutilizacao', inutilizar()],
      ['GET', '/v2/erp/fiscal/nfe/erp-0001/xml'],
    ]
    for (const [metodo, caminho, corpo] of chamadas) {
      const resposta = await chamarJson(semNotabig.url + caminho, metodo, doErp(), corpo)
      expect([resposta.status, resposta.corpo.erro.codigo], caminho).toEqual([503, 'NOTABIG_NAO_CONFIGURADA'])
    }
  })
})

describe('cancelamento, carta de correção e inutilização', () => {
  it('cancelamento → 200 sem "cnpj" no corpo (é o da licença); a justificativa chega à NotaBig com o CNPJ da ficha', async () => {
    notas.linhas.push(umRegistro({ ref: 'andre-0001', situacao: 'AUTORIZADA', protocolo: '323260000000001' }))
    falsa.responder = () => ({ status: 200, corpo: notaCancelada() })
    const { status, corpo } = await chamar('POST', '/v2/erp/fiscal/nfe/andre-0001/cancelamento', doErp(), { justificativa: JUSTIFICATIVA })
    expect(status).toBe(200)
    expect(corpo.data).toMatchObject({ ref: 'andre-0001', situacao: 'CANCELADA', jaEstavaCancelada: false, cancelamento: { codigoSefaz: '135' } })
    expect(JSON.parse(falsa.pedidos[0]!.corpo)).toEqual({ justificativa: JUSTIFICATIVA, cnpj: CNPJ_FICTICIO })
    expect(corpo.data.evento?.hashDoTexto).toBeUndefined()
  })

  it('cancelamento com a justificativa curta → 422 no campo certo (o pipe valida)', async () => {
    const { status, corpo } = await chamar('POST', '/v2/erp/fiscal/nfe/andre-0001/cancelamento', doErp(), { justificativa: 'curta' })
    expect([status, corpo.erro.codigo, corpo.erro.detalhes[0].campo]).toEqual([422, 'ENTRADA_INVALIDA', 'justificativa'])
    expect(falsa.pedidos).toHaveLength(0)
  })

  it('carta de correção → 200 com a sequência', async () => {
    notas.linhas.push(umRegistro({ ref: 'andre-0001', situacao: 'AUTORIZADA', protocolo: '323260000000001' }))
    falsa.responder = () => ({ status: 200, corpo: notaCorrigida({ sequencia: 1 }) })
    const { status, corpo } = await chamar('POST', '/v2/erp/fiscal/nfe/andre-0001/carta-correcao', doErp(), { correcao: CORRECAO })
    expect([status, corpo.data.cartaDeCorrecao.sequencia]).toEqual([200, 1])
  })

  it('inutilização: 201 na primeira; o CNPJ enviado à NotaBig é o da ficha', async () => {
    falsa.responder = () => ({ status: 200, corpo: inutilizacao() })
    const { status, corpo } = await chamar('POST', '/v2/erp/fiscal/nfe/inutilizacao', doErp(), inutilizar())
    expect([status, corpo.data.numeroInicial, corpo.data.cnpjEmitente]).toEqual([201, 20, CNPJ_FICTICIO])
    expect(JSON.parse(falsa.pedidos[0]!.corpo)).toMatchObject({ cnpj: CNPJ_FICTICIO, numero_inicial: 20, numero_final: 25 })
  })

  it('24. a loja A não cancela nem corrige a nota da loja B: a NotaBig é perguntada pelo CNPJ de A, onde a ref não existe → 404', async () => {
    // O registro da loja B existe, mas a loja A procura pelo CNPJ DELA: o registro de B nem é lido.
    notas.linhas.push(umRegistro({ cnpjEmitente: CNPJ_B, ref: 'ref-da-loja-b', situacao: 'AUTORIZADA' }))
    // A NotaBig (a de verdade também) só acha a ref no CNPJ certo: perguntada pelo CNPJ de A, responde 404.
    falsa.responder = pedido => JSON.parse(pedido.corpo || '{}').cnpj === CNPJ_B
      ? { status: 200, corpo: notaCancelada({ ref: 'ref-da-loja-b' }) }
      : { status: 404, corpo: { message: 'Nota não encontrada' } }
    const cancelar = await chamar('POST', '/v2/erp/fiscal/nfe/ref-da-loja-b/cancelamento', doErp('lic-a'), { justificativa: JUSTIFICATIVA })
    const corrigir = await chamar('POST', '/v2/erp/fiscal/nfe/ref-da-loja-b/carta-correcao', doErp('lic-a'), { correcao: CORRECAO })
    expect([cancelar.status, cancelar.corpo.erro.codigo]).toEqual([404, 'NOTA_NAO_ENCONTRADA'])
    expect([corrigir.status, corrigir.corpo.erro.codigo]).toEqual([404, 'NOTA_NAO_ENCONTRADA'])
    // Toda pergunta à NotaBig foi com o CNPJ da licença A (o corpo nem teve onde dizer outro).
    expect(falsa.pedidos.map(p => JSON.parse(p.corpo).cnpj)).toEqual([CNPJ_FICTICIO, CNPJ_FICTICIO])
    // A nota da loja B continua intacta.
    expect(notas.linhas.find(l => l.cnpjEmitente === CNPJ_B)).toMatchObject({ ref: 'ref-da-loja-b', situacao: 'AUTORIZADA' })
  })

  it('24b. a loja A não consulta nem baixa a nota da loja B: a NotaBig é perguntada pelo CNPJ de A, onde a ref não existe → 404', async () => {
    // A NotaBig só conhece a ref da loja B: perguntada por outro CNPJ, responde 404 (como a de verdade).
    falsa.responder = pedido => pedido.caminho.includes(`cnpj=${CNPJ_B}`)
      ? { status: 200, corpo: notaAutorizada({ ref: 'ref-da-loja-b' }) }
      : { status: 404, corpo: { message: 'Nota não encontrada' } }
    for (const caminho of ['/v2/erp/fiscal/nfe/ref-da-loja-b', '/v2/erp/fiscal/nfe/ref-da-loja-b/xml', '/v2/erp/fiscal/nfe/ref-da-loja-b/danfe']) {
      const delaA = await baixar(caminho, doErp('lic-a'))
      expect([delaA.status, JSON.parse(delaA.bytes.toString()).erro.codigo], caminho).toEqual([404, 'NOTA_NAO_ENCONTRADA'])
    }
    // A própria loja B enxerga (a mesma ref, o CNPJ dela).
    expect((await baixar('/v2/erp/fiscal/nfe/ref-da-loja-b', doErp('lic-b'))).status).toBe(200)
    expect(falsa.pedidos.slice(0, 3).every(p => p.caminho.includes(`cnpj=${CNPJ_FICTICIO}`))).toBe(true) // A sempre perguntou como A
  })
})

describe('arquivos', () => {
  const XML = Buffer.from('<?xml version="1.0"?><nfeProc versao="4.00"><NFe>conteudo-ficticio</NFe></nfeProc>', 'utf8')
  // "PDF" com todos os 256 valores de byte e sequências que não são UTF-8 válido.
  const PDF = Buffer.concat([Buffer.from('%PDF-1.7\n'), Buffer.from(Array.from({ length: 256 }, (_v, i) => i)), Buffer.from([0xc3, 0x28, 0xff])])

  it('25. XML e DANFE (e os arquivos dos eventos): bytes iguais aos da NotaBig, sem envelope, com o tipo certo e o CNPJ da licença', async () => {
    const rotas: [string, string, Buffer, string][] = [
      ['/v2/erp/fiscal/nfe/erp-0001/xml', 'application/xml', XML, 'application/xml; charset=utf-8'],
      ['/v2/erp/fiscal/nfe/erp-0001/danfe', 'application/pdf', PDF, 'application/pdf'],
      ['/v2/erp/fiscal/nfe/erp-0001/cancelamento/xml', 'application/xml', XML, 'application/xml; charset=utf-8'],
      ['/v2/erp/fiscal/nfe/erp-0001/carta-correcao/2/xml', 'application/xml', XML, 'application/xml; charset=utf-8'],
      ['/v2/erp/fiscal/nfe/erp-0001/carta-correcao/2/pdf', 'application/pdf', PDF, 'application/pdf'],
    ]
    for (const [caminho, tipoDaNotabig, bytes, tipoEsperado] of rotas) {
      falsa.responder = () => ({ status: 200, corpo: bytes, cabecalhos: { 'Content-Type': tipoDaNotabig } })
      const r = await baixar(caminho)
      expect(r.status, caminho).toBe(200)
      expect(Buffer.compare(r.bytes, bytes), caminho).toBe(0) // byte a byte igual
      expect(r.cabecalhos.get('content-type'), caminho).toBe(tipoEsperado)
      expect(r.cabecalhos.get('cache-control')).toBe('no-store')
    }
    expect(falsa.pedidos.every(p => p.caminho.includes(`cnpj=${CNPJ_FICTICIO}`))).toBe(true)
  })

  it('25b. sequência da carta inválida (0, 21, texto) → 422 ENTRADA_INVALIDA, sem chamar a NotaBig', async () => {
    for (const sequencia of ['0', '21', 'abc']) {
      const r = await baixar(`/v2/erp/fiscal/nfe/erp-0001/carta-correcao/${sequencia}/xml`)
      expect([r.status, JSON.parse(r.bytes.toString()).erro.codigo], sequencia).toEqual([422, 'ENTRADA_INVALIDA'])
    }
    expect(falsa.pedidos).toHaveLength(0)
  })
})

describe('segredos', () => {
  it('27. o token da NotaBig e a chave de teste NÃO aparecem em nenhuma resposta nem no log (sucesso e erro)', async () => {
    falsa.responder = () => ({ status: 200, corpo: { ...notaAutorizada({ ref: 'erp-0001' }), ja_existia: false } })
    const respostas = [
      await chamar('GET', '/v2/erp/fiscal/config', doErp()),
      await chamar('GET', '/v2/erp/fiscal/nfe/erp-0001', doErp()),
      await chamar('POST', '/v2/erp/fiscal/nfe', doErp(), comEmitente(CNPJ_B)), //                  erro 403
      await chamar('GET', '/v2/erp/fiscal/nfe/erp-0001', doErp('lic-revogada', 'HWID-VELHO')), //    erro 401
    ]
    const tudo = JSON.stringify(respostas) + comNotabig.log.texto()
    expect(tudo).not.toContain(TOKEN_NOTABIG)
    expect(tudo).not.toContain(CHAVE_TESTE)
    expect(tudo).not.toContain('nbk_') // nenhum pedaço do token da NotaBig
  })
})

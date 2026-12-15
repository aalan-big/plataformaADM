// Testes das rotas da FIS-07: inutilização (parte b) e numeração (parte a) — §10.5; critérios 17, 26 e 28.
// App de verdade + adaptador de verdade apontando para a NotaBig falsa; registros em memória.
import { describe, it, expect, beforeAll, afterAll, beforeEach } from 'vitest'
import { SEGREDO_DO_ADMIN, tokenDoAdmin } from '../../../plataforma/seguranca/testes/apoio'
import { NUMERACAO, REGISTRO_DE_INUTILIZACOES, REGISTRO_DE_NOTAS } from '../fiscal.module'
import { CHAVE_TESTE, TOKEN_NOTABIG, chamarJson, doAdmin, subirAppDoFiscal } from './apoio/app-do-fiscal'
import { CNPJ_FICTICIO, inutilizacao } from './apoio/exemplos-notabig'
import { subirNotabigFalsa, type NotabigFalsa } from './apoio/notabig-falsa'
import { ContadoresEmMemoria } from './em-memoria/contadores-em-memoria'
import { NumeracaoEmMemoria } from './em-memoria/numeracao-em-memoria'
import { RegistroDeInutilizacoesEmMemoria } from './em-memoria/registro-de-inutilizacoes-em-memoria'
import { RegistroDeNotasEmMemoria } from './em-memoria/registro-de-notas-em-memoria'

const JUSTIFICATIVA = 'Numeros pulados por falha no sistema'
const INUTILIZAR = '/v2/fiscal/nfe/inutilizacao'
const contadores = new ContadoresEmMemoria()
const faixas = new RegistroDeInutilizacoesEmMemoria(contadores)
// O registro das notas, as faixas e a numeração dividem os MESMOS contadores e faixas (como no banco).
const notas = new RegistroDeNotasEmMemoria(contadores, faixas)
const numeracao = new NumeracaoEmMemoria(notas, faixas)
let falsa: NotabigFalsa
let app: Awaited<ReturnType<typeof subirAppDoFiscal>>
beforeAll(async () => {
  falsa = await subirNotabigFalsa()
  app = await subirAppDoFiscal({
    config: { NOTABIG_URL_BASE: falsa.url, NOTABIG_TOKEN: TOKEN_NOTABIG, NOTABIG_CHAVE_TESTE: CHAVE_TESTE },
    trocas: [[REGISTRO_DE_NOTAS, notas], [REGISTRO_DE_INUTILIZACOES, faixas], [NUMERACAO, numeracao]],
  })
})
afterAll(async () => {
  await app.app.close()
  await falsa.fechar()
})
beforeEach(() => {
  falsa.pedidos.length = 0
  faixas.linhas.length = 0
  notas.linhas.length = 0
  falsa.responder = () => ({ status: 200, corpo: inutilizacao() })
})

const corpo = (mudar: Record<string, unknown> = {}) => ({
  cnpj: CNPJ_FICTICIO, uf: 'CE', ambiente: 2, serie: 1, numeroInicial: 20, numeroFinal: 25, ano: 2026, justificativa: JUSTIFICATIVA, ...mudar,
})

describe('POST /v2/fiscal/nfe/inutilizacao', () => {
  it('1. 201 na primeira, 200 na repetição; envelope { data } em camelCase sem a justificativa; modelo padrão 55', async () => {
    const primeira = await chamarJson(app.url + INUTILIZAR, 'POST', doAdmin(), corpo())
    expect(primeira.status).toBe(201)
    expect(primeira.corpo).toEqual({
      data: {
        cnpjEmitente: CNPJ_FICTICIO, ambiente: 2, modelo: 55, serie: 1, ano: 2026, numeroInicial: 20, numeroFinal: 25,
        jaEstavaInutilizada: false, codigoSefaz: '102', motivo: 'Inutilizacao de numero homologado', protocolo: '323260000500001', registro: null,
      },
    })
    expect(JSON.parse(falsa.pedidos[0]?.corpo ?? '')).toMatchObject({ modelo: 55, ano: 2026, numero_inicial: 20, numero_final: 25 })
    falsa.responder = () => ({ status: 200, corpo: inutilizacao({ ja_estava_inutilizada: true }) })
    const segunda = await chamarJson(app.url + INUTILIZAR, 'POST', doAdmin(), corpo())
    expect([segunda.status, segunda.corpo.data.jaEstavaInutilizada]).toEqual([200, true])
    expect(faixas.linhas).toHaveLength(1)
  })

  it('17. validação: uf XX, série 890, fim < início, faixa de 1001, ano 2005 e do ano que vem, justificativa de 14 → 422 com TODOS os campos, sem chamar', async () => {
    const casos: [Record<string, unknown>, string[]][] = [
      [{ uf: 'XX', serie: 890, numeroInicial: 30, numeroFinal: 20, ano: 2005, justificativa: 'a'.repeat(14) }, ['ano', 'justificativa', 'numeroFinal', 'serie', 'uf']],
      [{ numeroInicial: 1, numeroFinal: 1001 }, ['numeroFinal']],
      [{ ano: new Date().getUTCFullYear() + 2 }, ['ano']],
      [{ uf: 'ce', cnpj: 11222333000181 }, ['cnpj', 'uf']],
      [{ numeroInicial: 0 }, ['numeroInicial']],
    ]
    for (const [mudar, campos] of casos) {
      const { status, corpo: resposta } = await chamarJson(app.url + INUTILIZAR, 'POST', doAdmin(), corpo(mudar))
      expect([status, resposta.erro.codigo], JSON.stringify(mudar)).toEqual([422, 'ENTRADA_INVALIDA'])
      expect([...new Set(resposta.erro.detalhes.map((d: { campo: string }) => d.campo))].sort(), JSON.stringify(mudar)).toEqual(campos)
    }
    // Série 0 (o contrato aceita: DV-54), faixa de exatamente 1000 números e sem o ano passam.
    expect((await chamarJson(app.url + INUTILIZAR, 'POST', doAdmin(), corpo({ serie: 0, numeroInicial: 1, numeroFinal: 1000, ano: undefined }))).status).toBe(201)
    expect(falsa.pedidos).toHaveLength(1)
  })

  it('erros no formato { erro } (409, 422, 503)', async () => {
    const casos: [unknown, number, string][] = [
      [{ status: 422, corpo: { message: 'Faixa com nota emitida', numeros_usados: [21] } }, 409, 'FAIXA_COM_NOTA_EMITIDA'],
      [{ status: 422, corpo: { message: 'x', camada: 'sefaz', codigo_sefaz: '256', motivo: 'em parte' } }, 409, 'FAIXA_JA_INUTILIZADA_EM_PARTE'],
      [{ status: 422, corpo: { message: 'x', camada: 'sefaz', codigo_sefaz: '225', motivo: 'schema' } }, 422, 'INUTILIZACAO_RECUSADA_PELA_SEFAZ'],
      [{ status: 403, corpo: { message: 'x' } }, 503, 'NOTABIG_SEM_PERMISSAO'],
      [{ status: 503, corpo: { message: 'Sefaz não respondeu' } }, 503, 'NOTABIG_SEM_RESPOSTA'],
    ]
    for (const [resposta, status, codigo] of casos) {
      faixas.linhas.length = 0
      falsa.responder = () => resposta as never
      const resultado = await chamarJson(app.url + INUTILIZAR, 'POST', doAdmin(), corpo())
      expect([resultado.status, resultado.corpo.erro.codigo, resultado.corpo.erro.detalhes], codigo).toEqual([status, codigo, null])
    }
    // 563 depois de um 503: 200 com jaEstavaInutilizada (a faixa está inutilizada de fato).
    falsa.responder = () => ({ status: 422, corpo: { message: 'x', camada: 'sefaz', codigo_sefaz: '563', motivo: 'já existe' } })
    const ja = await chamarJson(app.url + INUTILIZAR, 'POST', doAdmin(), corpo())
    expect([ja.status, ja.corpo.data.jaEstavaInutilizada, ja.corpo.data.protocolo]).toEqual([200, true, null])
  })

  it('26. sem token → 401; não admin → 403; nada chega à NotaBig', async () => {
    expect((await chamarJson(app.url + INUTILIZAR, 'POST', {}, corpo())).status).toBe(401)
    const naoAdmin = await chamarJson(app.url + INUTILIZAR, 'POST', { Authorization: `Bearer ${tokenDoAdmin(SEGREDO_DO_ADMIN, 'CLIENTE')}` }, corpo())
    expect([naoAdmin.status, naoAdmin.corpo.erro.codigo]).toEqual([403, 'SEM_PERMISSAO'])
    expect(falsa.pedidos).toHaveLength(0)
  })

  it('o log não tem a justificativa, o token, a chave nem o CNPJ inteiro', async () => {
    await chamarJson(app.url + INUTILIZAR, 'POST', doAdmin(), corpo())
    for (const proibido of [JUSTIFICATIVA, TOKEN_NOTABIG, CHAVE_TESTE, CNPJ_FICTICIO]) expect(app.log.texto(), proibido).not.toContain(proibido)
  })
})

// ── Parte a: numeração ──

// Um contador novo por teste: os testes da numeração usam séries diferentes para não se misturarem.
const NUMERACAO_URL = `/v2/fiscal/numeracao/${CNPJ_FICTICIO}`
const consulta = (serie: number) => `${NUMERACAO_URL}?ambiente=2&modelo=55&serie=${serie}`

// Um pedido de NF-e válido (dados fictícios), SEM o campo numero.
function notaSemNumero(ref: string, serie: number): Record<string, unknown> {
  return {
    ref, ambiente: 2, modelo: 55, serie,
    natureza_operacao: 'Venda de mercadoria', consumidor_final: 1, presenca_comprador: 1, modalidade_frete: 9,
    emitente: {
      cnpj: CNPJ_FICTICIO, razao_social: 'Empresa Teste Ltda', inscricao_estadual: '0012345678', codigo_regime_tributario: 4,
      endereco: { logradouro: 'Rua Exemplo', numero: '100', bairro: 'Centro', codigo_municipio: '2304400', uf: 'CE', cep: '60000000' },
    },
    destinatario: { cnpj: '99888777000166', nome: 'CLIENTE EXEMPLO LTDA' },
    items: [{ descricao: 'Produto exemplo', valor_total: '10.00' }],
    formas_pagamento: [{ meio: '01', valor: '10.00' }],
  }
}

describe('GET e PUT /v2/fiscal/numeracao/{cnpj}', () => {
  it('1. GET sem contador → 404 NUMERACAO_NAO_INICIADA; PUT cria → 201; PUT maior → 200 com os pulados; PUT menor → 409', async () => {
    const naoIniciada = await chamarJson(app.url + consulta(5), 'GET', doAdmin())
    expect([naoIniciada.status, naoIniciada.corpo.erro.codigo]).toEqual([404, 'NUMERACAO_NAO_INICIADA'])
    const criada = await chamarJson(app.url + NUMERACAO_URL, 'PUT', doAdmin(), { ambiente: 2, modelo: 55, serie: 5, proximoNumero: 10 })
    expect(criada.status).toBe(201)
    expect(criada.corpo.data).toMatchObject({ cnpjEmitente: CNPJ_FICTICIO, serie: 5, numeroInicial: 10, proximoNumero: 10, numerosParaInutilizar: [], haMaisNumeros: false })
    const avancou = await chamarJson(app.url + NUMERACAO_URL, 'PUT', doAdmin(), { ambiente: 2, modelo: 55, serie: 5, proximoNumero: 12 })
    expect([avancou.status, avancou.corpo.data.numerosParaInutilizar]).toEqual([200, [{ numero: 10, situacao: 'SEM_REGISTRO', ref: null }, { numero: 11, situacao: 'SEM_REGISTRO', ref: null }]])
    const lida = await chamarJson(app.url + consulta(5), 'GET', doAdmin())
    expect([lida.status, lida.corpo.data.proximoNumero]).toEqual([200, 12])
    const voltou = await chamarJson(app.url + NUMERACAO_URL, 'PUT', doAdmin(), { ambiente: 2, modelo: 55, serie: 5, proximoNumero: 11 })
    expect([voltou.status, voltou.corpo.erro.codigo]).toEqual([409, 'NUMERACAO_NAO_VOLTA'])
    expect(falsa.pedidos).toHaveLength(0) // a numeração não chama a NotaBig
  })

  it('PUT com modelo 65 ou ambiente 1 → 409; entrada inválida → 422', async () => {
    expect((await chamarJson(app.url + NUMERACAO_URL, 'PUT', doAdmin(), { ambiente: 2, modelo: 65, serie: 6, proximoNumero: 1 })).corpo.erro.codigo).toBe('MODELO_NAO_LIBERADO')
    expect((await chamarJson(app.url + NUMERACAO_URL, 'PUT', doAdmin(), { ambiente: 1, modelo: 55, serie: 6, proximoNumero: 1 })).corpo.erro.codigo).toBe('AMBIENTE_NAO_LIBERADO')
    const invalido = await chamarJson(app.url + NUMERACAO_URL, 'PUT', doAdmin(), { ambiente: 3, modelo: 55, serie: 0, proximoNumero: 0 })
    expect([invalido.status, invalido.corpo.erro.detalhes.map((d: { campo: string }) => d.campo).sort()]).toEqual([422, ['ambiente', 'proximoNumero', 'serie']])
    const consultaInvalida = await chamarJson(app.url + `${NUMERACAO_URL}?ambiente=2&modelo=55&serie=abc`, 'GET', doAdmin())
    expect(consultaInvalida.status).toBe(422)
    expect((await chamarJson(app.url + '/v2/fiscal/numeracao/123?ambiente=2&modelo=55&serie=1', 'GET', doAdmin())).status).toBe(422)
  })

  it('2. emissão SEM numero usa o contador (201); a NotaBig recebe o número alocado', async () => {
    await chamarJson(app.url + NUMERACAO_URL, 'PUT', doAdmin(), { ambiente: 2, modelo: 55, serie: 7, proximoNumero: 42 })
    falsa.responder = pedido => {
      const corpoRecebido = JSON.parse(pedido.corpo)
      return { status: 200, corpo: { ref: corpoRecebido.ref, situacao: 'autorizada', codigo_sefaz: '100', motivo: 'Autorizado o uso da NF-e', chave: '3'.repeat(44), serie: 7, numero: corpoRecebido.numero, protocolo: '1', modelo: 55 } }
    }
    const emitida = await chamarJson(app.url + '/v2/fiscal/nfe', 'POST', doAdmin(), notaSemNumero('andre-0042', 7))
    expect([emitida.status, emitida.corpo.data.numero]).toEqual([201, 42])
    expect(JSON.parse(falsa.pedidos[0]?.corpo ?? '').numero).toBe(42)
    expect((await chamarJson(app.url + consulta(7), 'GET', doAdmin())).corpo.data.proximoNumero).toBe(43)
  })

  it('3. emissão sem numero numa série sem contador → 409 NUMERACAO_NAO_INICIADA; conferência sem numero → 422 (DV-54)', async () => {
    const semContador = await chamarJson(app.url + '/v2/fiscal/nfe', 'POST', doAdmin(), notaSemNumero('andre-sem', 8))
    expect([semContador.status, semContador.corpo.erro.codigo]).toEqual([409, 'NUMERACAO_NAO_INICIADA'])
    const conferencia = await chamarJson(app.url + '/v2/fiscal/nfe/conferir', 'POST', doAdmin(), notaSemNumero('andre-conf', 8))
    expect([conferencia.status, conferencia.corpo.erro.detalhes.map((d: { campo: string }) => d.campo)]).toEqual([422, ['numero']])
    expect(falsa.pedidos).toHaveLength(0)
  })

  it('26. GET e PUT: sem token → 401; não admin → 403', async () => {
    const naoAdmin = { Authorization: `Bearer ${tokenDoAdmin(SEGREDO_DO_ADMIN, 'CLIENTE')}` }
    expect((await chamarJson(app.url + consulta(1), 'GET')).status).toBe(401)
    expect((await chamarJson(app.url + NUMERACAO_URL, 'PUT', {}, { ambiente: 2, modelo: 55, serie: 1, proximoNumero: 1 })).status).toBe(401)
    expect((await chamarJson(app.url + consulta(1), 'GET', naoAdmin)).status).toBe(403)
    expect((await chamarJson(app.url + NUMERACAO_URL, 'PUT', naoAdmin, { ambiente: 2, modelo: 55, serie: 1, proximoNumero: 1 })).status).toBe(403)
  })
})

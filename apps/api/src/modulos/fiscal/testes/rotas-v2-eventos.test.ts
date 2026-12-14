// Testes das rotas dos EVENTOS da nota (fiscal FIS-05 §10.6; critérios 15, 17, 18, 19 e 21).
// App de verdade (pipe, envelope, filtro de erros e guard da plataforma) + adaptador de verdade
// apontando para a NotaBig falsa; os registros (nota e eventos) ficam em memória.
import { describe, it, expect, beforeAll, afterAll, beforeEach } from 'vitest'
import { SEGREDO_DO_ADMIN, tokenDoAdmin } from '../../../plataforma/seguranca/testes/apoio'
import { REGISTRO_DE_EVENTOS, REGISTRO_DE_NOTAS } from '../fiscal.module'
import { CHAVE_TESTE, TOKEN_NOTABIG, chamarJson, doAdmin, subirAppDoFiscal } from './apoio/app-do-fiscal'
import { CNPJ_FICTICIO, notaCancelada, notaCorrigida, recusaDaSefaz } from './apoio/exemplos-notabig'
import { subirNotabigFalsa, type NotabigFalsa } from './apoio/notabig-falsa'
import { RegistroDeEventosEmMemoria } from './em-memoria/registro-de-eventos-em-memoria'
import { RegistroDeNotasEmMemoria, umRegistro } from './em-memoria/registro-de-notas-em-memoria'

const JUSTIFICATIVA = 'Venda cancelada pelo cliente antes da entrega'
const CORRECAO = 'Onde se lê Rua A, leia-se Rua B, número 100.'
const CANCELAR = '/v2/fiscal/nfe/andre-0001/cancelamento'
const CORRIGIR = '/v2/fiscal/nfe/andre-0001/carta-correcao'

const notas = new RegistroDeNotasEmMemoria()
const eventos = new RegistroDeEventosEmMemoria()
let falsa: NotabigFalsa
let app: Awaited<ReturnType<typeof subirAppDoFiscal>>
beforeAll(async () => {
  falsa = await subirNotabigFalsa()
  app = await subirAppDoFiscal({
    config: { NOTABIG_URL_BASE: falsa.url, NOTABIG_TOKEN: TOKEN_NOTABIG, NOTABIG_CHAVE_TESTE: CHAVE_TESTE, FISCAL_ANEXAR_REGISTRO: true },
    trocas: [[REGISTRO_DE_NOTAS, notas], [REGISTRO_DE_EVENTOS, eventos]],
  })
})
afterAll(async () => {
  await app.app.close()
  await falsa.fechar()
})
beforeEach(() => {
  falsa.pedidos.length = 0
  notas.linhas.length = 0
  eventos.linhas.length = 0
})

// Nenhuma chave em snake_case (com "_") em nenhum nível da resposta.
function chavesEmSnakeCase(valor: unknown): string[] {
  if (Array.isArray(valor)) return valor.flatMap(chavesEmSnakeCase)
  if (typeof valor === 'object' && valor !== null)
    return Object.entries(valor).flatMap(([chave, dentro]) => [...(chave.includes('_') ? [chave] : []), ...chavesEmSnakeCase(dentro)])
  return []
}

describe('POST /v2/fiscal/nfe/{ref}/cancelamento e /carta-correcao', () => {
  it('1. cancelamento → 200 com { data } em camelCase, os dados do EVENTO em "cancelamento" e o registro do evento sem o hash', async () => {
    notas.linhas.push(umRegistro({ ref: 'andre-0001', situacao: 'AUTORIZADA', protocolo: '323260000000001' }))
    falsa.responder = () => ({ status: 200, corpo: notaCancelada() })
    const { status, corpo } = await chamarJson(app.url + CANCELAR, 'POST', doAdmin(), { cnpj: CNPJ_FICTICIO, justificativa: `  ${JUSTIFICATIVA}  ` })
    expect(status).toBe(200)
    expect(Object.keys(corpo.data)).toEqual([
      'ref', 'situacao', 'codigoSefaz', 'motivo', 'chave', 'serie', 'numero', 'protocolo', 'modelo', 'jaEstavaCancelada', 'cancelamento', 'registro', 'evento',
    ])
    expect(corpo.data).toMatchObject({
      ref: 'andre-0001', situacao: 'CANCELADA', codigoSefaz: '100', protocolo: '323260000000001', jaEstavaCancelada: false,
      cancelamento: { codigoSefaz: '135', motivo: 'Evento registrado e vinculado a NF-e', protocolo: '323260000000002' },
      registro: { situacao: 'CANCELADA' },
      evento: { tipo: 'CANCELAMENTO', ordem: 1, situacao: 'REGISTRADO', sequencia: null },
    })
    expect(corpo.data.evento.hashDoTexto).toBeUndefined()
    expect(chavesEmSnakeCase(corpo)).toEqual([])
    // A justificativa chega à NotaBig SEM os espaços das pontas (o pipe já tirou).
    expect(JSON.parse(falsa.pedidos[0]?.corpo ?? '')).toEqual({ justificativa: JUSTIFICATIVA, cnpj: CNPJ_FICTICIO })
  })

  it('2. carta → 200 com cartaDeCorrecao (sequência quando vem)', async () => {
    falsa.responder = () => ({ status: 200, corpo: notaCorrigida({ sequencia: 1 }) })
    const { status, corpo } = await chamarJson(app.url + CORRIGIR, 'POST', doAdmin(), { cnpj: CNPJ_FICTICIO, correcao: CORRECAO })
    expect(status).toBe(200)
    expect(corpo.data).toMatchObject({
      situacao: 'AUTORIZADA', cartaDeCorrecao: { sequencia: 1, codigoSefaz: '135', protocolo: '323260000000003' },
      registro: null, evento: { tipo: 'CARTA_DE_CORRECAO', ordem: 1, sequencia: 1, situacao: 'REGISTRADO' },
    })
    expect(chavesEmSnakeCase(corpo)).toEqual([])
  })

  it('15/3. corpo inválido → 422 ENTRADA_INVALIDA com TODOS os campos, sem gravar nem chamar; espaços nas pontas não contam', async () => {
    const casos: [string, unknown, string[]][] = [
      [CANCELAR, { cnpj: '1122233300018', justificativa: 'a'.repeat(14) }, ['cnpj', 'justificativa']],
      [CANCELAR, { justificativa: 'a'.repeat(256) }, ['cnpj', 'justificativa']],
      [CANCELAR, { cnpj: CNPJ_FICTICIO, justificativa: `   ${'a'.repeat(14)}   ` }, ['justificativa']],
      [CORRIGIR, { cnpj: CNPJ_FICTICIO, correcao: 'a'.repeat(14) }, ['correcao']],
      [CORRIGIR, { cnpj: 123, correcao: 'a'.repeat(1001) }, ['cnpj', 'correcao']],
      [`/v2/fiscal/nfe/${'r'.repeat(61)}/cancelamento`, { cnpj: CNPJ_FICTICIO, justificativa: JUSTIFICATIVA }, ['ref']],
    ]
    for (const [caminho, corpoDoPedido, campos] of casos) {
      const { status, corpo } = await chamarJson(app.url + caminho, 'POST', doAdmin(), corpoDoPedido)
      expect([status, corpo.erro.codigo], JSON.stringify(corpoDoPedido)).toEqual([422, 'ENTRADA_INVALIDA'])
      expect(corpo.erro.detalhes.map((d: { campo: string }) => d.campo).sort(), JSON.stringify(corpoDoPedido)).toEqual(campos)
    }
    // Exatamente nos limites (15 e 255; 15 e 1000) passa.
    falsa.responder = () => ({ status: 200, corpo: notaCancelada() })
    expect((await chamarJson(app.url + CANCELAR, 'POST', doAdmin(), { cnpj: CNPJ_FICTICIO, justificativa: 'a'.repeat(255) })).status).toBe(200)
    expect(falsa.pedidos).toHaveLength(1)
    expect(eventos.linhas).toHaveLength(1)
  })

  it('19/4. sem token → 401; token sem papel ADMIN → 403 SEM_PERMISSAO, nas duas rotas, sem chamar', async () => {
    for (const caminho of [CANCELAR, CORRIGIR]) {
      expect((await chamarJson(app.url + caminho, 'POST', {}, { cnpj: CNPJ_FICTICIO, justificativa: JUSTIFICATIVA, correcao: CORRECAO })).status).toBe(401)
      const naoAdmin = await chamarJson(app.url + caminho, 'POST', { Authorization: `Bearer ${tokenDoAdmin(SEGREDO_DO_ADMIN, 'CLIENTE')}` }, {})
      expect([naoAdmin.status, naoAdmin.corpo.erro.codigo]).toEqual([403, 'SEM_PERMISSAO'])
    }
    expect(falsa.pedidos).toHaveLength(0)
  })

  it('5/17. 409 e 503 no formato { erro: { codigo, mensagem, detalhes } }; nenhum 501 sai da plataforma', async () => {
    const casos: [string, unknown, number, string][] = [
      [CANCELAR, { status: 501, corpo: { message: 'fora do prazo' } }, 409, 'PRAZO_DE_CANCELAMENTO_ENCERRADO'],
      [CANCELAR, { status: 422, corpo: recusaDaSefaz('501', 'Prazo de Cancelamento superior ao previsto') }, 409, 'PRAZO_DE_CANCELAMENTO_ENCERRADO'],
      [CANCELAR, { status: 422, corpo: recusaDaSefaz('221', 'Rejeição de teste') }, 422, 'CANCELAMENTO_RECUSADO_PELA_SEFAZ'],
      [CANCELAR, { status: 422, corpo: { message: 'Nota não autorizada' } }, 409, 'NOTA_NAO_AUTORIZADA'],
      [CANCELAR, { status: 404, corpo: { message: 'Não encontrado' } }, 404, 'NOTA_NAO_ENCONTRADA'],
      [CANCELAR, { status: 401, corpo: { message: 'x' } }, 503, 'NOTABIG_CREDENCIAL_RECUSADA'],
      [CANCELAR, { status: 403, corpo: { message: 'x' } }, 503, 'NOTABIG_SEM_PERMISSAO'],
      [CANCELAR, { status: 409, corpo: { message: 'mais de um CNPJ' } }, 503, 'NOTABIG_RESPOSTA_INESPERADA'],
      [CANCELAR, { status: 429, corpo: { message: 'calma' }, cabecalhos: { 'Retry-After': '9' } }, 429, 'NOTABIG_LIMITE_DE_PEDIDOS'],
      [CANCELAR, { status: 503, corpo: { message: 'Sefaz não respondeu' } }, 503, 'NOTABIG_SEM_RESPOSTA'],
      [CANCELAR, { status: 200, corpo: { inesperado: true } }, 503, 'NOTABIG_RESPOSTA_INESPERADA'],
      [CORRIGIR, { status: 422, corpo: recusaDaSefaz('784', 'NFC-e não permite CC-e') }, 409, 'CARTA_NAO_PERMITIDA_NO_CUPOM'],
      [CORRIGIR, { status: 422, corpo: { message: 'Esta nota já tem 20 cartas de correção' } }, 409, 'LIMITE_DE_CARTAS_ATINGIDO'],
      [CORRIGIR, { status: 422, corpo: recusaDaSefaz('594', 'Rejeição de teste') }, 422, 'CARTA_RECUSADA_PELA_SEFAZ'],
      [CORRIGIR, { status: 403, corpo: { message: 'x' } }, 503, 'NOTABIG_SEM_PERMISSAO'],
    ]
    for (const [caminho, resposta, status, codigo] of casos) {
      eventos.linhas.length = 0
      falsa.responder = () => resposta as never
      const corpoDoPedido = caminho === CANCELAR ? { cnpj: CNPJ_FICTICIO, justificativa: JUSTIFICATIVA } : { cnpj: CNPJ_FICTICIO, correcao: CORRECAO }
      const resultado = await chamarJson(app.url + caminho, 'POST', doAdmin(), corpoDoPedido)
      expect([resultado.status, resultado.corpo.erro.codigo, resultado.corpo.erro.detalhes], `${caminho} → ${codigo}`).toEqual([status, codigo, null])
      expect(Object.keys(resultado.corpo.erro)).toEqual(['codigo', 'mensagem', 'detalhes'])
    }
    const semPermissao = await chamarJson(app.url + CORRIGIR, 'POST', doAdmin(), { cnpj: CNPJ_FICTICIO, correcao: CORRECAO })
    expect(semPermissao.corpo.erro.mensagem).toContain('nfe:corrigir')
  })

  it('18/6. varredura do log: nem a justificativa nem a correção, nem token, chave de teste ou CNPJ inteiro', async () => {
    falsa.responder = () => ({ status: 200, corpo: notaCancelada() })
    await chamarJson(app.url + CANCELAR, 'POST', doAdmin(), { cnpj: CNPJ_FICTICIO, justificativa: JUSTIFICATIVA })
    falsa.responder = () => ({ status: 503, corpo: { message: 'Sefaz não respondeu' } })
    await chamarJson(app.url + CORRIGIR, 'POST', doAdmin(), { cnpj: CNPJ_FICTICIO, correcao: CORRECAO })
    const texto = app.log.texto()
    for (const proibido of [JUSTIFICATIVA, 'Venda cancelada', CORRECAO, 'Rua A', TOKEN_NOTABIG, CHAVE_TESTE, CNPJ_FICTICIO])
      expect(texto, proibido).not.toContain(proibido)
  })
})

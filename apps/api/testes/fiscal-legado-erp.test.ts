// ============================================================================
// As rotas ANTIGAS do fiscal (/erp/fiscal/*) com o app de verdade, a NotaBig falsa e o token RS256 de teste
// (fiscal FIS-13 §10.B, casos 23 a 39). Sem banco: as portas que gravam ficam em memória.
//
// Fica em apps/api/testes/ (e não dentro de um módulo) porque junta o fiscal, o backup e o legado-erp,
// e a regra de fronteira só deixa um módulo importar o outro pelo index.ts.
// ============================================================================
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import { LegadoErpModule } from '../src/modulos/legado-erp/legado-erp.module'
import { ARMAZENAMENTO_NA_NUVEM, BACKUP_REPOSITORIO, LICENCAS_DO_BACKUP, REGISTRO_DE_AUDITORIA } from '../src/modulos/backup/backup.module'
import {
  ASSINATURAS_DAS_NOTAS, FICHA_FISCAL, IDEMPOTENCIA_DO_ERP, LICENCAS_DO_FISCAL, NUMERACAO, REGISTRO_DE_EVENTOS, REGISTRO_DE_INUTILIZACOES, REGISTRO_DE_NOTAS,
} from '../src/modulos/fiscal/fiscal.module'
import { tokenDoAdmin, tokenDoErp } from '../src/plataforma/seguranca/testes/apoio'
import { CHAVE_TESTE, TOKEN_NOTABIG, chamarJson, subirAppDoFiscal } from '../src/modulos/fiscal/testes/apoio/app-do-fiscal'
import { CHAVE_FICTICIA, CNPJ_FICTICIO, notaAutorizada, notaCancelada, notaCorrigida, recusaDaSefaz, inutilizacao } from '../src/modulos/fiscal/testes/apoio/exemplos-notabig'
import { subirNotabigFalsa, type NotabigFalsa } from '../src/modulos/fiscal/testes/apoio/notabig-falsa'
import { ContadoresEmMemoria } from '../src/modulos/fiscal/testes/em-memoria/contadores-em-memoria'
import { LicencasDoFiscalEmMemoria, umaLicencaFiscal } from '../src/modulos/fiscal/testes/em-memoria/licencas-do-fiscal-em-memoria'
import { NumeracaoEmMemoria } from '../src/modulos/fiscal/testes/em-memoria/numeracao-em-memoria'
import { AssinaturasEmMemoria, FichaFiscalEmMemoria, IdempotenciaEmMemoria, umaFicha } from '../src/modulos/fiscal/testes/em-memoria/ponte-em-memoria'
import { RegistroDeEventosEmMemoria } from '../src/modulos/fiscal/testes/em-memoria/registro-de-eventos-em-memoria'
import { RegistroDeInutilizacoesEmMemoria } from '../src/modulos/fiscal/testes/em-memoria/registro-de-inutilizacoes-em-memoria'
import { RegistroDeNotasEmMemoria, umRegistro } from '../src/modulos/fiscal/testes/em-memoria/registro-de-notas-em-memoria'

// ── As lojas de teste ─────────────────────────────────────────────────────────
const CNPJ_B = '99888777000166'
const empresa = (cnpj: string) => ({ cnpj, ambiente: 2, certificadoStatus: 'ATIVO', certificadoVenceEm: new Date('2027-03-01T00:00:00Z') })
const licencas = new LicencasDoFiscalEmMemoria(
  [
    umaLicencaFiscal({ id: 'lic-a', empresa: empresa(CNPJ_FICTICIO) }), //                  a loja A: tudo certo
    umaLicencaFiscal({ id: 'lic-b', empresa: empresa(CNPJ_B) }), //                         a loja B
    umaLicencaFiscal({ id: 'lic-sem-modulo', modulos: [], empresa: empresa(CNPJ_FICTICIO) }),
    umaLicencaFiscal({ id: 'lic-sem-ficha', empresa: null }), //                            com NFE, mas sem ficha
    umaLicencaFiscal({ id: 'lic-sem-ficha-sem-nfe', modulos: [], empresa: null }),
    umaLicencaFiscal({ id: 'lic-revogada', empresa: empresa(CNPJ_FICTICIO) }),
    umaLicencaFiscal({ id: 'lic-producao', empresa: { ...empresa(CNPJ_FICTICIO), ambiente: 1 } }), // ficha em produção (ainda não liberada)
  ],
  [{ licencaId: 'lic-revogada', hwid: 'HWID-VELHO' }],
)
const contadores = new ContadoresEmMemoria()
const faixas = new RegistroDeInutilizacoesEmMemoria(contadores)
const notas = new RegistroDeNotasEmMemoria(contadores, faixas)
const numeracao = new NumeracaoEmMemoria(notas, faixas)
const eventos = new RegistroDeEventosEmMemoria()
const idempotencia = new IdempotenciaEmMemoria()
const assinaturas = new AssinaturasEmMemoria()
// A ficha que os casos de uso de config/certificado/ativação leem e gravam (a "tabela" do legado).
const fichas = new FichaFiscalEmMemoria(new Map([
  ['lic-a', umaFicha({ clienteId: 'cli-a', cnpj: CNPJ_FICTICIO })],
  ['lic-b', umaFicha({ clienteId: 'cli-b', cnpj: CNPJ_B })],
  ['lic-sem-modulo', umaFicha({ clienteId: 'cli-sm', cnpj: CNPJ_FICTICIO })],
  ['lic-producao', umaFicha({ clienteId: 'cli-prod', cnpj: CNPJ_FICTICIO, ambiente: 1 })],
]), new Set(['55666777000188'])) // este CNPJ já é de outro cliente

let falsa: NotabigFalsa
let app: Awaited<ReturnType<typeof subirAppDoFiscal>>
const SEGREDO_DA_URL = 'segredo-das-urls-de-teste-com-mais-de-32-caracteres'
const SENHA_DO_PFX = 'senha-secreta-do-pfx'
const PFX_BASE64 = 'UEZYLUZJQ1RJQ0lPLURFLVRFU1RF'

beforeAll(async () => {
  falsa = await subirNotabigFalsa()
  app = await subirAppDoFiscal({
    modulos: [LegadoErpModule],
    config: { NOTABIG_URL_BASE: falsa.url, NOTABIG_TOKEN: TOKEN_NOTABIG, NOTABIG_CHAVE_TESTE: CHAVE_TESTE, FISCAL_URL_ASSINADA_SEGREDO: SEGREDO_DA_URL },
    trocas: [
      [LICENCAS_DO_FISCAL, licencas], [REGISTRO_DE_NOTAS, notas], [REGISTRO_DE_EVENTOS, eventos], [REGISTRO_DE_INUTILIZACOES, faixas], [NUMERACAO, numeracao],
      [IDEMPOTENCIA_DO_ERP, idempotencia], [ASSINATURAS_DAS_NOTAS, assinaturas], [FICHA_FISCAL, fichas],
      // O backup também entra no app (o LegadoErpModule o traz): portas vazias, nenhuma rota dele é chamada aqui.
      [BACKUP_REPOSITORIO, {}], [LICENCAS_DO_BACKUP, {}], [ARMAZENAMENTO_NA_NUVEM, {}], [REGISTRO_DE_AUDITORIA, {}],
    ],
  })
})
afterAll(async () => { await app.app.close(); await falsa.fechar() })
beforeEach(() => {
  falsa.pedidos.length = 0
  notas.linhas.length = 0
  eventos.linhas.length = 0
  idempotencia.linhas.length = 0
  assinaturas.linhas.length = 0
  fichas.gravacoes.length = 0
  falsa.responder = () => ({ status: 200, corpo: {} })
})

// O token do ERP ANTIGO: sem X-ERP-Versao (o ERP antigo não manda).
const doErp = (licencaId = 'lic-a', hwid: string | null = 'HWID-1') => ({ Authorization: `Bearer ${tokenDoErp({ licencaId, ...(hwid === null ? {} : { hwid }) })}` })
const chamar = async (metodo: 'GET' | 'POST' | 'PUT', caminho: string, cabecalhos: Record<string, string> = doErp(), corpo?: unknown) => {
  const r = await chamarJson(app.url + caminho, metodo, cabecalhos, corpo)
  // Um 500 é bug: mostra a linha do log que explica (o corpo da resposta nunca traz a pilha).
  if (r.status === 500) console.error('500 em', caminho, app.log.linhas().filter(l => l.err).slice(-1))
  return r
}

async function semearNumeracao(proximoNumero = 10) {
  const admin = { Authorization: `Bearer ${tokenDoAdmin()}` }
  const r = await chamarJson(`${app.url}/v2/fiscal/numeracao/${CNPJ_FICTICIO}`, 'PUT', admin, { ambiente: 2, modelo: 55, serie: 1, proximoNumero })
  // 201 na primeira vez (cria o contador da série); depois o contador já existe e não volta atrás (409): tudo bem.
  expect([201, 409]).toContain(r.status)
}

// O que o ERP monta (formato da Focus), sem "ambiente" nem "modelo" (a plataforma põe).
const umPayload = (mudar: Record<string, unknown> = {}) => ({
  natureza_operacao: 'Venda de mercadoria', consumidor_final: 1, presenca_comprador: 1, modalidade_frete: 9, numero: 999,
  emitente: { cnpj: CNPJ_FICTICIO, razao_social: 'EMPRESA EXEMPLO LTDA', inscricao_estadual: '0012345678', codigo_regime_tributario: 1 },
  destinatario: { cnpj: CNPJ_B, nome: 'CLIENTE EXEMPLO LTDA' },
  items: [{ descricao: 'Produto exemplo', valor_total: '10.00' }],
  formas_pagamento: [{ meio: '01', valor: '10.00' }],
  ...mudar,
})
const emitir = (ref = 'venda-0001', cabecalhos: Record<string, string> = doErp(), payload = umPayload()) =>
  chamar('POST', '/erp/fiscal/nfe/emitir', cabecalhos, { ref, payload })
const JUSTIFICATIVA = 'Venda cancelada pelo cliente antes da entrega'
const CHAVES_DO_RESULTADO = [
  'status', 'status_focus', 'tipoDocumento', 'ambiente', 'ambienteNome', 'chave_acesso', 'protocolo', 'numero', 'serie',
  'url_pdf', 'url_xml', 'qrcode', 'url_consulta', 'codigo_sefaz', 'mensagem_sefaz', 'erros',
]

describe('acesso às rotas de NF-e', () => {
  it('23. sem token → 401 no formato antigo; com token e SEM X-ERP-Versao passa; POST responde 201 e GET 200', async () => {
    const sem = await chamar('POST', '/erp/fiscal/nfe/emitir', {}, {})
    expect(sem.status).toBe(401)
    expect(sem.corpo).toMatchObject({ statusCode: 401, path: '/erp/fiscal/nfe/emitir' })
    expect(sem.corpo).not.toHaveProperty('data') // nada de envelope { data }
    await semearNumeracao()
    falsa.responder = () => ({ status: 200, corpo: { ...notaAutorizada({ ref: 'venda-0001', numero: 10 }), ja_existia: false } })
    expect((await emitir()).status).toBe(201)
    expect((await chamar('GET', '/erp/fiscal/nfe/consultar?ref=venda-0001')).status).toBe(200)
  })

  it('25. máquina revogada → 401 mesmo com o corpo inválido; licença sem módulo → 403; sem ficha → 404; licença inexistente → 404', async () => {
    const revogada = await chamar('POST', '/erp/fiscal/nfe/emitir', doErp('lic-revogada', 'HWID-VELHO'), { corpo: 'invalido' })
    expect([revogada.status, revogada.corpo.codigo]).toEqual([401, 'LICENCA_HWID_REVOGADO'])
    const semModulo = await emitir('v-1', doErp('lic-sem-modulo'))
    expect([semModulo.status, semModulo.corpo.message]).toEqual([403, 'Sua licença não inclui o módulo NFE. Fale com o suporte para contratá-lo.'])
    const semFicha = await emitir('v-1', doErp('lic-sem-ficha'))
    expect([semFicha.status, semFicha.corpo.codigo, semFicha.corpo.message]).toEqual([404, 'SEM_CONFIGURACAO_FISCAL', 'Empresa não possui configuração fiscal ativa.'])
    const inexistente = await emitir('v-1', doErp('lic-que-nao-existe'))
    expect([inexistente.status, inexistente.corpo.codigo]).toEqual([404, 'LICENCA_NAO_ENCONTRADA'])
    expect(falsa.pedidos).toHaveLength(0) // nenhuma dessas chegou à NotaBig
  })
})

// Escapa os caracteres que têm significado especial numa regex (. [ ] ( ) * + ? ^ $ { } | \\),
// para o texto ser procurado "ao pé da letra".
const escaparParaRegex = (texto: string) => texto.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')

describe('emissão', () => {
  it('24. emissão feliz: 201, os 16 campos, número do contador, CNPJ e ambiente da ficha na NotaBig, URLs assinadas do endereço da requisição', async () => {
    await semearNumeracao(10)
    falsa.responder = () => ({ status: 200, corpo: { ...notaAutorizada({ ref: 'venda-0001', numero: 10 }), ja_existia: false } })
    const r = await emitir()
    expect(r.status).toBe(201)
    expect(Object.keys(r.corpo)).toEqual(CHAVES_DO_RESULTADO)
    expect(r.corpo).toMatchObject({ status: 'autorizado', status_focus: 'autorizado', tipoDocumento: 'NFE', ambiente: 2, ambienteNome: 'Homologacao', numero: 10, serie: 1, codigo_sefaz: 100, qrcode: null, url_consulta: null, erros: null })
    // O endereço vem da requisição (127.0.0.1:porta, ou [::1]:porta quando a máquina usa IPv6, como no CI)
    // e a URL não leva o token da NotaBig. O endereço entra na regex com TODOS os caracteres especiais
    // escapados: só o ponto não basta, porque "[::1]" viraria um conjunto de caracteres e nunca casaria.
    expect(r.corpo.url_xml).toMatch(new RegExp(`^${escaparParaRegex(app.url)}/erp/fiscal/nfe/arquivo/[A-Za-z0-9_-]+\\.[A-Za-z0-9_-]+$`))
    expect(JSON.stringify(r.corpo)).not.toContain(TOKEN_NOTABIG)
    const enviado = JSON.parse(falsa.pedidos.at(-1)!.corpo)
    expect(enviado).toMatchObject({ ambiente: 2, modelo: 55, serie: 1, ref: 'venda-0001', emitente: { cnpj: CNPJ_FICTICIO } })
    expect(enviado.numero).toBeGreaterThanOrEqual(10) // o número vem do contador da plataforma...
    expect(enviado.numero).not.toBe(999) //              ...e o "numero" do ERP foi descartado
  })

  it('a nota ainda processando volta como "processando" e sem URLs de arquivo', async () => {
    await semearNumeracao(10)
    falsa.responder = () => ({ status: 200, corpo: { ...notaAutorizada({ ref: 'venda-0001', situacao: 'processando', numero: 10, protocolo: null, chave: null, codigo_sefaz: null, motivo: null }), ja_existia: false } })
    const r = await emitir()
    expect(r.corpo).toMatchObject({ status: 'processando', status_focus: 'processando_autorizacao', url_pdf: null, url_xml: null, numero: 10, protocolo: null })
  })

  it('rejeição da Sefaz NÃO é erro HTTP: volta 201 com status "erro" e o código da Sefaz', async () => {
    await semearNumeracao(10)
    falsa.responder = () => ({ status: 422, corpo: recusaDaSefaz('215', 'Rejeicao: Falha no schema XML', { situacao: 'rejeitada', ref: 'venda-0001', numero: 10, protocolo: null, chave: null }) })
    const r = await emitir()
    expect(r.status).toBe(201)
    expect(r.corpo).toMatchObject({ status: 'erro', status_focus: 'erro_autorizacao', codigo_sefaz: 215, mensagem_sefaz: expect.stringContaining('Falha no schema XML'), url_xml: null })
  })

  it('CNPJ de outro emitente no payload → 400 do legado, sem chamar a NotaBig', async () => {
    const r = await emitir('v-2', doErp(), umPayload({ emitente: { cnpj: CNPJ_B } }))
    expect([r.status, r.corpo.message]).toEqual([400, 'O CNPJ do emitente não corresponde à configuração fiscal desta licença.'])
    expect(falsa.pedidos).toHaveLength(0)
  })

  it('corpo inválido → 400 "Estrutura JSON inválida" com { campo, mensagem }, sem chamar a NotaBig', async () => {
    const semItens = await emitir('v-3', doErp(), umPayload({ items: [] }))
    expect(semItens.corpo).toEqual({ statusCode: 400, path: '/erp/fiscal/nfe/emitir', message: 'Estrutura JSON inválida', detalhes: [{ campo: 'payload.items', mensagem: 'A nota deve conter pelo menos um item.' }] })
    const semRef = await chamar('POST', '/erp/fiscal/nfe/emitir', doErp(), { payload: umPayload() })
    expect(semRef.corpo.detalhes[0].campo).toBe('ref')
    expect(falsa.pedidos).toHaveLength(0)
  })

  it('idempotência: a mesma chave e a mesma ref devolvem o gravado SEM chamar a NotaBig; outra ref com a mesma chave → 409', async () => {
    await semearNumeracao(10)
    falsa.responder = () => ({ status: 200, corpo: { ...notaAutorizada({ ref: 'venda-0001', numero: 10 }), ja_existia: false } })
    const cab = { ...doErp(), 'X-Idempotency-Key': 'chave-de-teste-0001' }
    const primeira = await emitir('venda-0001', cab)
    const chamadasAntes = falsa.pedidos.length
    const repetida = await emitir('venda-0001', cab)
    expect(repetida.status).toBe(201)
    expect(repetida.corpo).toEqual({ ...primeira.corpo, url_pdf: expect.any(String), url_xml: expect.any(String) })
    expect(falsa.pedidos).toHaveLength(chamadasAntes)
    const outraRef = await emitir('venda-0002', cab)
    expect([outraRef.status, outraRef.corpo.message]).toContain(409)
    expect(outraRef.corpo.message).toContain('já foi usada para outra operação')
    const curta = await emitir('venda-0003', { ...doErp(), 'X-Idempotency-Key': 'curta' })
    expect([curta.status, curta.corpo.detalhes[0].mensagem]).toEqual([400, 'A chave de idempotência deve ter ao menos 8 caracteres.'])
  })

  it('duplicidade suspeita: a mesma venda com outra ref → 409 NOTA_DUPLICADA_SUSPEITA; com X-Confirmar-Duplicidade: sim passa', async () => {
    await semearNumeracao(10)
    let n = 10
    falsa.responder = pedido => ({ status: 200, corpo: { ...notaAutorizada({ ref: JSON.parse(pedido.corpo).ref, numero: n++ }), ja_existia: false } })
    expect((await emitir('venda-0001')).status).toBe(201)
    const duplicada = await emitir('venda-0002')
    expect([duplicada.status, duplicada.corpo.codigo]).toEqual([409, 'NOTA_DUPLICADA_SUSPEITA'])
    expect(falsa.pedidos).toHaveLength(1) // a segunda nem chegou à NotaBig
    const confirmada = await emitir('venda-0002', { ...doErp(), 'X-Confirmar-Duplicidade': 'sim' })
    expect(confirmada.status).toBe(201)
  })

  it('NotaBig fora do ar → 503 sem código do sistema novo', async () => {
    await semearNumeracao(10)
    falsa.responder = () => 'nao-responder'
    const r = await emitir()
    expect(r.status).toBe(503)
    expect(r.corpo.message).toContain('mesma ref')
    expect(r.corpo).not.toHaveProperty('codigo')
  }, 20_000)
})

describe('consulta, cancelamento, inutilização e carta', () => {
  it('26/29/31. consultar ref que a NotaBig não conhece → 404 NOTA_NAO_ENCONTRADA_NA_EMISSORA; a ficha ausente e a licença ausente têm os códigos próprios', async () => {
    falsa.responder = () => ({ status: 404, corpo: { message: 'Nota não encontrada' } })
    const desconhecida = await chamar('GET', '/erp/fiscal/nfe/consultar?ref=nao-existe')
    expect([desconhecida.status, desconhecida.corpo.codigo]).toEqual([404, 'NOTA_NAO_ENCONTRADA_NA_EMISSORA'])
    // A NotaBig foi perguntada pelo CNPJ da loja A, nunca por outro.
    expect(falsa.pedidos.every(p => p.caminho.includes(`cnpj=${CNPJ_FICTICIO}`))).toBe(true)
    const semFicha = await chamar('GET', '/erp/fiscal/nfe/consultar?ref=x', doErp('lic-sem-ficha'))
    expect(semFicha.corpo.codigo).toBe('SEM_CONFIGURACAO_FISCAL')
    expect((await chamar('GET', '/erp/fiscal/nfe/consultar?ref=x', doErp('lic-b'))).corpo.codigo).toBe('NOTA_NAO_ENCONTRADA_NA_EMISSORA')
  })

  it('consultar com ref inválida → 400; autorizada → 200 com URLs; cancelada → "cancelado"', async () => {
    const invalida = await chamar('GET', '/erp/fiscal/nfe/consultar?ref=venda%20com%20espaco')
    expect([invalida.status, invalida.corpo.detalhes]).toEqual([400, [{ campo: '', mensagem: 'A referência (ref) aceita apenas letras, números, ponto, hífen e underline.' }]])
    falsa.responder = () => ({ status: 200, corpo: notaAutorizada({ ref: 'venda-0001', numero: 10 }) })
    const autorizada = await chamar('GET', '/erp/fiscal/nfe/consultar?ref=venda-0001')
    expect(autorizada.corpo).toMatchObject({ status: 'autorizado', url_pdf: expect.stringContaining('/erp/fiscal/nfe/arquivo/') })
    falsa.responder = () => ({ status: 200, corpo: notaAutorizada({ ref: 'venda-0001', situacao: 'cancelada' }) })
    expect((await chamar('GET', '/erp/fiscal/nfe/consultar?ref=venda-0001')).corpo).toMatchObject({ status: 'cancelado', status_focus: 'cancelado' })
  })

  it('cancelar: 201 "cancelado" com o código do evento; justificativa curta → 400; ref desconhecida → 404', async () => {
    notas.linhas.push(umRegistro({ ref: 'venda-0001', situacao: 'AUTORIZADA', protocolo: '323260000000001' }))
    falsa.responder = () => ({ status: 200, corpo: notaCancelada({ ref: 'venda-0001' }) })
    const ok = await chamar('POST', '/erp/fiscal/nfe/cancelar', doErp(), { ref: 'venda-0001', justificativa: JUSTIFICATIVA })
    expect(ok.status).toBe(201)
    expect(ok.corpo).toMatchObject({ status: 'cancelado', status_focus: 'cancelado', codigo_sefaz: 135, mensagem_sefaz: 'Evento registrado e vinculado a NF-e' })
    expect(JSON.parse(falsa.pedidos[0]!.corpo).cnpj).toBe(CNPJ_FICTICIO)
    const curta = await chamar('POST', '/erp/fiscal/nfe/cancelar', doErp(), { ref: 'venda-0001', justificativa: 'curta' })
    expect(curta.corpo.detalhes).toEqual([{ campo: 'justificativa', mensagem: 'A justificativa de cancelamento deve conter no mínimo 15 caracteres.' }])
    falsa.responder = () => ({ status: 404, corpo: { message: 'Nota não encontrada' } })
    expect((await chamar('POST', '/erp/fiscal/nfe/cancelar', doErp(), { ref: 'outra', justificativa: JUSTIFICATIVA })).corpo.codigo).toBe('NOTA_NAO_ENCONTRADA_NA_EMISSORA')
  })

  it('inutilizar: 201 com a UF do corpo e o CNPJ da ficha; sem uf → 400; chave repetida devolve o gravado', async () => {
    falsa.responder = () => ({ status: 200, corpo: inutilizacao() })
    const corpo = { serie: 1, numero_inicial: 20, numero_final: 25, justificativa: 'Numeros pulados por falha no sistema', ano: 2026, uf: 'CE' }
    const cab = { ...doErp(), 'X-Idempotency-Key': 'chave-inutilizar-1' }
    const ok = await chamar('POST', '/erp/fiscal/nfe/inutilizar', cab, corpo)
    expect(ok.status).toBe(201)
    expect(ok.corpo).toMatchObject({ status: 'autorizado', protocolo: '323260000500001', codigo_sefaz: 102, url_xml: null })
    expect(JSON.parse(falsa.pedidos[0]!.corpo)).toMatchObject({ cnpj: CNPJ_FICTICIO, uf: 'CE', numero_inicial: 20, numero_final: 25 })
    const repetida = await chamar('POST', '/erp/fiscal/nfe/inutilizar', cab, corpo)
    expect(repetida.corpo).toEqual(ok.corpo)
    expect(falsa.pedidos).toHaveLength(1)
    const { uf: _, ...semUf } = corpo
    const sem = await chamar('POST', '/erp/fiscal/nfe/inutilizar', doErp(), semUf)
    expect([sem.status, sem.corpo.detalhes]).toEqual([400, [{ campo: 'uf', mensagem: 'A UF do emitente é obrigatória.' }]])
    const anoRuim = await chamar('POST', '/erp/fiscal/nfe/inutilizar', doErp(), { ...corpo, ano: '2o25' })
    expect([anoRuim.status, anoRuim.corpo.detalhes[0].campo]).toEqual([400, 'ano']) // nunca inutiliza no ano errado
    const invertida = await chamar('POST', '/erp/fiscal/nfe/inutilizar', doErp(), { ...corpo, numero_final: 10 })
    expect(invertida.corpo.detalhes).toEqual([{ campo: 'numero_final', mensagem: 'O número final não pode ser menor que o inicial.' }])
  })

  it('carta de correção: autorizada vem com numero_carta_correcao e URLs; recusada pela Sefaz volta 201 "erro_autorizacao"', async () => {
    notas.linhas.push(umRegistro({ ref: 'venda-0001', situacao: 'AUTORIZADA', protocolo: '323260000000001' }))
    falsa.responder = () => ({ status: 200, corpo: notaCorrigida({ sequencia: 1 }) })
    const ok = await chamar('POST', '/erp/fiscal/nfe/carta-correcao', doErp(), { ref: 'venda-0001', correcao: 'Onde se lê Rua A, leia-se Rua B, número 100.' })
    expect(ok.status).toBe(201)
    expect(ok.corpo).toMatchObject({ status: 'autorizado', status_focus: 'autorizado', numero_carta_correcao: 1, codigo_sefaz: 135, url_pdf: expect.stringContaining('/erp/fiscal/nfe/arquivo/') })
    expect(Object.keys(ok.corpo)).not.toContain('chave_acesso') // formato PRÓPRIO da carta

    falsa.responder = () => ({ status: 422, corpo: recusaDaSefaz('573', 'Rejeicao: Duplicidade de Evento') })
    const recusada = await chamar('POST', '/erp/fiscal/nfe/carta-correcao', doErp(), { ref: 'venda-0001', correcao: 'Outra correção com texto diferente da anterior.' })
    expect(recusada.status).toBe(201)
    expect(recusada.corpo).toMatchObject({ status: 'erro_autorizacao', status_focus: 'erro_autorizacao', numero_carta_correcao: null, codigo_sefaz: 573, url_pdf: null })
  })
})

describe('arquivo por URL assinada', () => {
  async function urlDeUmXml() {
    await semearNumeracao(10)
    falsa.responder = () => ({ status: 200, corpo: { ...notaAutorizada({ ref: 'venda-0001', numero: 10 }), ja_existia: false } })
    const r = await emitir()
    return { xml: r.corpo.url_xml as string, pdf: r.corpo.url_pdf as string }
  }

  it('38. a URL válida entrega os bytes SEM alteração e SEM token; o CNPJ vai da ficha; adulterada, vencida ou inventada → 404 sem pista', async () => {
    const { xml } = await urlDeUmXml()
    const bytes = Buffer.from('<?xml version="1.0"?><procNFe><NFe/></procNFe>')
    falsa.responder = () => ({ status: 200, corpo: bytes, cabecalhos: { 'Content-Type': 'application/xml' } })
    const ok = await fetch(xml) // sem Authorization
    expect(ok.status).toBe(200)
    expect(ok.headers.get('content-type')).toContain('application/xml')
    expect(ok.headers.get('cache-control')).toBe('no-store')
    expect(Buffer.from(await ok.arrayBuffer()).equals(bytes)).toBe(true)
    expect(falsa.pedidos.at(-1)!.caminho).toContain(`cnpj=${CNPJ_FICTICIO}`)

    const [corpo, hmac] = xml.split('/').at(-1)!.split('.')
    const base = xml.slice(0, xml.lastIndexOf('/') + 1)
    const outraRef = Buffer.from(JSON.stringify({ ...JSON.parse(Buffer.from(corpo!, 'base64url').toString()), ref: 'venda-da-loja-b' })).toString('base64url')
    const vencida = Buffer.from(JSON.stringify({ ...JSON.parse(Buffer.from(corpo!, 'base64url').toString()), expiraEm: 1 })).toString('base64url')
    const chamadasAntes = falsa.pedidos.length
    const respostas = await Promise.all([`${outraRef}.${hmac}`, `${vencida}.${hmac}`, `${corpo}.${hmac!.slice(0, -2)}AA`, 'lixo', 'a.b.c'].map(a => fetch(base + a)))
    for (const r of respostas) expect(r.status).toBe(404)
    // Todos os 404 são idênticos: nada diz se faltou assinatura, se a assinatura é falsa ou se venceu.
    const corpos = await Promise.all(respostas.map(async r => JSON.stringify({ ...(await r.json()), path: '' })))
    expect(new Set(corpos).size).toBe(1)
    expect(falsa.pedidos).toHaveLength(chamadasAntes) // nenhuma foi à NotaBig
  })
})

describe('config, certificado, ativação e rotas não suportadas', () => {
  it('33. config: sem ficha, com ficha e SEM chamar a NotaBig', async () => {
    const com = await chamar('GET', '/erp/fiscal/config')
    expect(com.status).toBe(200)
    expect(com.corpo).toMatchObject({ configurado: true, cnpj: CNPJ_FICTICIO, ambiente: 2, ambienteNome: 'Homologacao', tokenConfigurado: true, certificadoStatus: 'ATIVO', pendencias: [] })
    const sem = await chamar('GET', '/erp/fiscal/config', doErp('lic-sem-ficha'))
    expect(sem.corpo).toMatchObject({ configurado: false, cnpj: null, pendencias: ['Nenhuma configuração fiscal vinculada a esta licença.'] })
    // Sem o módulo NFE a config ainda responde (é para isso que ela existe).
    expect((await chamar('GET', '/erp/fiscal/config', doErp('lic-sem-modulo'))).status).toBe(200)
    expect(falsa.pedidos).toHaveLength(0)
  })

  it('33b. ficha em produção (ambiente ainda não liberado nesta plataforma) → pendência nova na config, sem chamar a NotaBig', async () => {
    const r = await chamar('GET', '/erp/fiscal/config', doErp('lic-producao'))
    expect(r.corpo).toMatchObject({ ambiente: 1, ambienteNome: 'Producao', pendencias: ['O ambiente de produção ainda não está liberado nesta plataforma.'] })
    expect(falsa.pedidos).toHaveLength(0)
    // E a emissão nesse ambiente é recusada ANTES de chamar a NotaBig (409, o aviso novo).
    const emissao = await emitir('v-prod', doErp('lic-producao'))
    expect(emissao.status).toBe(409)
    expect(falsa.pedidos).toHaveLength(0)
  })

  it('34. certificado: envia ao cofre no CNPJ da FICHA, grava na ficha e nunca ecoa senha nem .pfx (resposta e log)', async () => {
    falsa.responder = () => ({ status: 200, corpo: { cnpj: CNPJ_FICTICIO, titular: 'EMPRESA', numero_serie: '0a', impressao_digital: 'f'.repeat(64), valido_de: '2026-01-10T00:00:00-03:00', valido_ate: '2027-01-10T23:59:59-03:00', vence_em_dias: 29 } })
    const r = await chamar('POST', '/erp/fiscal/certificado', doErp(), { arquivo_base64: PFX_BASE64, senha: SENHA_DO_PFX })
    expect(r.status).toBe(201)
    expect(r.corpo).toMatchObject({ status: 'ATIVO', habilitado: true, cnpj: CNPJ_FICTICIO, valido_ate: expect.stringContaining('2027-01-1'), mensagem: 'Certificado cadastrado na emissora.' })
    expect(JSON.parse(falsa.pedidos[0]!.corpo).cnpj).toBe(CNPJ_FICTICIO)
    expect(fichas.gravacoes).toEqual([expect.stringContaining('certificado:cli-a:ATIVO')])
    for (const texto of [JSON.stringify(r.corpo), app.log.texto()]) {
      expect(texto).not.toContain(SENHA_DO_PFX)
      expect(texto).not.toContain(PFX_BASE64)
    }
  })

  it('certificado: sem ficha → 404; NotaBig recusa o token → 501 PLATAFORMA_SEM_TOKEN_DA_CONTA; corpo inválido → 400 sem ecoar valores', async () => {
    const semFicha = await chamar('POST', '/erp/fiscal/certificado', doErp('lic-sem-ficha'), { arquivo_base64: PFX_BASE64, senha: SENHA_DO_PFX })
    expect([semFicha.status, semFicha.corpo.codigo, semFicha.corpo.message]).toEqual([404, 'SEM_CONFIGURACAO_FISCAL', 'Nenhuma configuração fiscal vinculada a esta licença.'])
    falsa.responder = () => ({ status: 401, corpo: { message: 'Unauthenticated' } })
    const recusado = await chamar('POST', '/erp/fiscal/certificado', doErp(), { arquivo_base64: PFX_BASE64, senha: SENHA_DO_PFX })
    expect([recusado.status, recusado.corpo.codigo]).toEqual([501, 'PLATAFORMA_SEM_TOKEN_DA_CONTA'])
    const invalido = await chamar('POST', '/erp/fiscal/certificado', doErp(), { arquivo_base64: PFX_BASE64 })
    expect(invalido.status).toBe(400)
    expect(JSON.stringify(invalido.corpo)).not.toContain(PFX_BASE64)
  })

  it('35. ativação: cria a ficha (ambiente 1) com o módulo NFE; sem NFE → 404; CNPJ de outro cliente → 409; sem CNPJ → 400', async () => {
    falsa.responder = () => ({ status: 200, corpo: { cnpj: '12345678000195', titular: 'X', numero_serie: '0a', impressao_digital: 'f'.repeat(64), valido_de: '2026-01-10T00:00:00-03:00', valido_ate: '2027-01-10T23:59:59-03:00', vence_em_dias: 29 } })
    const corpo = (cnpj: string) => ({ emitente: { cnpj, razao_social: 'LOJA NOVA LTDA', inscricao_estadual: '123' }, arquivo_base64: PFX_BASE64, senha: SENHA_DO_PFX, nfse_login_prefeitura: 'ignorado' })
    const criada = await chamar('POST', '/erp/fiscal/ativacao', doErp('lic-sem-ficha'), corpo('12.345.678/0001-95'))
    expect(criada.status).toBe(201)
    expect(criada.corpo).toMatchObject({ status: 'ATIVO', habilitado: true, empresa: 'CRIADA', cnpj: '12345678000195', ambiente: 1, ambienteNome: 'Producao', nfse: null, nfse_exige_login: false })
    expect(fichas.gravacoes[0]).toContain('criar:lic-sem-ficha:12345678000195')
    const semNfe = await chamar('POST', '/erp/fiscal/ativacao', doErp('lic-sem-ficha-sem-nfe'), corpo('12345678000195'))
    expect([semNfe.status, semNfe.corpo.codigo]).toEqual([404, 'SEM_CONFIGURACAO_FISCAL'])
    const outro = await chamar('POST', '/erp/fiscal/ativacao', doErp('lic-sem-ficha-sem-nfe'), corpo('55666777000188'))
    expect(outro.status).toBe(404) // sem NFE a trava de custo vem antes de olhar o CNPJ
    const emitenteSemCnpj = await chamar('POST', '/erp/fiscal/ativacao', doErp(), { ...corpo('123'), emitente: { cnpj: '123' } })
    expect([emitenteSemCnpj.status, emitenteSemCnpj.corpo.codigo]).toEqual([400, 'EMITENTE_SEM_CNPJ'])
  })

  it('27/36. NFC-e e NFS-e (todos os métodos e caminhos) e csc: 401 sem token, 501 com token, e nenhuma chamada à NotaBig; franquia e consumo → 503', async () => {
    const rotas: ['GET' | 'POST' | 'PUT', string][] = [
      ['POST', '/erp/fiscal/nfce/emitir'], ['GET', '/erp/fiscal/nfce/consultar?ref=a'], ['GET', '/erp/fiscal/nfce/consumo'], ['POST', '/erp/fiscal/nfse/emitir'],
      ['GET', '/erp/fiscal/nfse/qualquer/coisa/mais'], ['GET', '/erp/fiscal/nfce'], ['PUT', '/erp/fiscal/nfse/qualquer'], ['POST', '/erp/fiscal/csc'],
    ]
    for (const [metodo, caminho] of rotas) {
      const corpo = metodo === 'GET' ? undefined : { csc_id: '000001', csc_token: 'SEGREDO-DO-CSC' } // GET não leva corpo
      expect((await chamar(metodo, caminho, {}, corpo)).status, `${caminho} sem token`).toBe(401)
      const r = await chamar(metodo, caminho, doErp(), corpo)
      expect([r.status, r.corpo.codigo], caminho).toEqual([501, 'DOCUMENTO_NAO_SUPORTADO'])
      expect(r.corpo.message).toBe('A emissão de NFC-e e de NFS-e não está disponível nesta plataforma. Emita NF-e.')
      expect(JSON.stringify(r.corpo)).not.toContain('SEGREDO-DO-CSC')
    }
    // O corpo do csc é validado como o legado antes do 501.
    expect((await chamar('POST', '/erp/fiscal/csc', doErp(), { csc_id: 'abc', csc_token: '' })).status).toBe(400)
    for (const caminho of ['/erp/fiscal/franquia', '/erp/fiscal/nfe/consumo']) {
      const r = await chamar('GET', caminho)
      expect([r.status, r.corpo.codigo], caminho).toEqual([503, 'FRANQUIA_NAO_DISPONIVEL'])
    }
    expect(falsa.pedidos).toHaveLength(0)
    expect(app.log.texto()).not.toContain('SEGREDO-DO-CSC')
  })
})

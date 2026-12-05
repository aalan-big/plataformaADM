/**
 * Emissão pelo NotaBig: cada linha da tabela 6.2 do plano
 * (NotaBig, docs/PLATAFORMA-TROCA-DA-FOCUS.md) e os eventos. O ERP tem de
 * receber o mesmo `ResultadoNota` e os mesmos erros de hoje.
 */
import { describe, it } from 'node:test'
import assert from 'node:assert/strict'
import { HttpException } from '@nestjs/common'
import { tabelas } from '../apoio/prisma-falso'
import { prepararCenario, ehHttp, LICENCA, CNPJ } from '../apoio/cenario-fiscal'

const NOTABIG = { emissorNfe: 'NOTABIG', emissorNfce: 'NOTABIG', ambiente: 2 }
const payload = (extra: Record<string, unknown> = {}) => ({ emitente: { cnpj: CNPJ, uf: 'SP' }, items: [], ...extra })

const AUTORIZADA = {
  ref: 'venda-1', situacao: 'autorizada', codigo_sefaz: '100', motivo: 'Autorizado o uso da NF-e',
  chave: '35261258348941000109550010000000011000000001', serie: 1, numero: 1,
  protocolo: '135260000000001', modelo: 55, ja_existia: false,
}

const corpoDe = (e: unknown) => (e as HttpException).getResponse() as any

describe('NotaBig — emitir', () => {
  it('200 autorizada: ResultadoNota com status_focus da Focus, URLs da plataforma e conta na cota', async () => {
    const { emissao, notabig, focus } = prepararCenario(NOTABIG)
    notabig.quando('emitir', { status: 200, corpo: AUTORIZADA })
    const r = await emissao.emitir(LICENCA, 'venda-1', payload())

    assert.equal(r.status, 'autorizado')
    assert.equal(r.status_focus, 'autorizado')
    assert.equal(r.codigo_sefaz, 100)
    assert.equal(r.mensagem_sefaz, 'Autorizado o uso da NF-e')
    assert.equal(r.chave_acesso, AUTORIZADA.chave)
    assert.equal(r.protocolo, '135260000000001')
    assert.equal(r.numero, 1)
    assert.equal(r.url_pdf, 'https://api.startbig.com.br/erp/fiscal/nfe/arquivo/danfe?ref=venda-1')
    assert.equal(r.url_xml, 'https://api.startbig.com.br/erp/fiscal/nfe/arquivo/xml?ref=venda-1')
    assert.equal(tabelas.consumoFiscal[0].emitidas, 1)
    assert.equal(tabelas.emissaoLog[0].resultado, 'autorizado')
    // Nada vai à Focus: nem a consulta prévia.
    assert.equal(focus.chamadas.length, 0)
  })

  it('manda o corpo como o ERP montou (sem traduzir), com ref, modelo e ambiente', async () => {
    const { emissao, notabig } = prepararCenario(NOTABIG)
    notabig.quando('emitir', { status: 200, corpo: AUTORIZADA })
    await emissao.emitir(LICENCA, 'venda-1', payload())
    const corpo = notabig.chamadasDe('emitir')[0].args[0]
    assert.equal(corpo.ref, 'venda-1')
    assert.equal(corpo.modelo, 55)
    assert.equal(corpo.ambiente, 2)
    assert.equal(corpo.emitente.cnpj, CNPJ)
    assert.equal(corpo.cnpj_emitente, undefined)
  })

  it('guarda a UF do emitente na ficha (para a inutilização)', async () => {
    const { emissao, notabig, ficha } = prepararCenario(NOTABIG)
    notabig.quando('emitir', { status: 200, corpo: AUTORIZADA })
    await emissao.emitir(LICENCA, 'venda-1', payload())
    await new Promise(r => setImmediate(r))
    assert.equal(ficha().uf, 'SP')
  })

  it('modelo do ERP diferente da rota: 400 e nada enviado', async () => {
    const { emissao, notabig } = prepararCenario(NOTABIG)
    await assert.rejects(emissao.emitir(LICENCA, 'venda-1', payload({ modelo: 65 })), ehHttp(400))
    assert.equal(notabig.chamadas.length, 0)
  })

  it('cupom: modelo 65, QR Code e URLs de nfce', async () => {
    const { emissao, notabig } = prepararCenario(NOTABIG)
    notabig.quando('emitir', { status: 200, corpo: { ...AUTORIZADA, ref: 'cupom-1', modelo: 65, qrcode: 'http://qr', url_consulta: 'www.sefaz' } })
    const r = await emissao.emitir(LICENCA, 'cupom-1', payload(), 'NFCE')
    assert.equal(notabig.chamadasDe('emitir')[0].args[0].modelo, 65)
    assert.equal(r.qrcode, 'http://qr')
    assert.equal(r.url_consulta, 'www.sefaz')
    assert.match(r.url_pdf ?? '', /\/erp\/fiscal\/nfce\/arquivo\/danfe\?ref=cupom-1$/)
  })

  it('200 com ja_existia: devolve a nota e NÃO conta de novo', async () => {
    const { emissao, notabig } = prepararCenario(NOTABIG)
    notabig.quando('emitir', { status: 200, corpo: { ...AUTORIZADA, ja_existia: true } })
    const r = await emissao.emitir(LICENCA, 'venda-1', payload())
    assert.equal(r.status, 'autorizado')
    assert.equal(tabelas.consumoFiscal.length, 0)
    assert.equal(tabelas.emissaoLog.length, 0)
  })

  it('202 processando: processando_autorizacao, sem código, conta na cota', async () => {
    const { emissao, notabig } = prepararCenario(NOTABIG)
    notabig.quando('emitir', { status: 202, corpo: { ...AUTORIZADA, situacao: 'processando', codigo_sefaz: null, protocolo: null } })
    const r = await emissao.emitir(LICENCA, 'venda-1', payload())
    assert.equal(r.status, 'processando')
    assert.equal(r.status_focus, 'processando_autorizacao')
    assert.equal(r.codigo_sefaz, null)
    assert.equal(r.url_pdf, null)
    assert.equal(tabelas.consumoFiscal[0].emitidas, 1)
  })

  it('422 camada sefaz (rejeitada): ResultadoNota de erro com cStat e motivo, sem contar', async () => {
    const { emissao, notabig } = prepararCenario(NOTABIG)
    notabig.quando('emitir', { status: 422, corpo: { ...AUTORIZADA, message: 'A Sefaz rejeitou', camada: 'sefaz', situacao: 'rejeitada', codigo_sefaz: '539', motivo: 'Rejeicao: Duplicidade', protocolo: null } })
    const r = await emissao.emitir(LICENCA, 'venda-1', payload())
    assert.equal(r.status, 'erro')
    assert.equal(r.status_focus, 'erro_autorizacao')
    assert.equal(r.codigo_sefaz, 539)
    assert.equal(r.mensagem_sefaz, 'Rejeicao: Duplicidade')
    assert.equal(r.url_pdf, null)
    assert.equal(tabelas.consumoFiscal.length, 0)
    assert.equal(tabelas.emissaoLog[0].codigoSefaz, 539)
  })

  it('422 camada sefaz (denegada): status_focus denegado', async () => {
    const { emissao, notabig } = prepararCenario(NOTABIG)
    notabig.quando('emitir', { status: 422, corpo: { ...AUTORIZADA, camada: 'sefaz', situacao: 'denegada', codigo_sefaz: '302' } })
    const r = await emissao.emitir(LICENCA, 'venda-1', payload())
    assert.equal(r.status, 'erro')
    assert.equal(r.status_focus, 'denegado')
  })

  it('422 camada conta: recusa com a message e as divergências em detalhes, sem contar', async () => {
    const { emissao, notabig } = prepararCenario(NOTABIG)
    const divergencias = [{ item: 1, campo: 'icms_valor', erp: '18.01', notabig: '18.00' }]
    notabig.quando('emitir', { status: 422, corpo: { message: 'A conta do ERP não confere', confere: false, camada: 'conta', divergencias } })
    const erro = await emissao.emitir(LICENCA, 'venda-1', payload()).catch(e => e)
    assert.ok(ehHttp(422, 'NOTA_RECUSADA_NA_CONFERENCIA_CONTA')(erro))
    assert.equal(corpoDe(erro).message, 'A conta do ERP não confere')
    assert.deepEqual(corpoDe(erro).detalhes, divergencias)
    assert.equal(tabelas.consumoFiscal.length, 0)
  })

  it('422 camada regras: recusa com os problemas em detalhes', async () => {
    const { emissao, notabig } = prepararCenario(NOTABIG)
    const problemas = [{ item: null, codigo_sefaz: '865', mensagem: 'Pagamentos menores que o total', como_corrigir: 'Confira' }]
    notabig.quando('emitir', { status: 422, corpo: { message: 'Não passaria na Sefaz', confere: false, camada: 'regras', problemas } })
    const erro = await emissao.emitir(LICENCA, 'venda-1', payload()).catch(e => e)
    assert.ok(ehHttp(422, 'NOTA_RECUSADA_NA_CONFERENCIA_REGRAS')(erro))
    assert.deepEqual(corpoDe(erro).detalhes, problemas)
  })

  it('422 só com message: recusa com a message do NotaBig', async () => {
    const { emissao, notabig } = prepararCenario(NOTABIG)
    notabig.quando('emitir', { status: 422, corpo: { message: 'Item 2: CST 51 do ICMS (diferimento) ainda não é calculado pelo NotaBig.' } })
    const erro = await emissao.emitir(LICENCA, 'venda-1', payload()).catch(e => e)
    assert.ok(ehHttp(422, 'NOTA_RECUSADA_PELO_EMISSOR')(erro))
    assert.match(corpoDe(erro).message, /CST 51/)
  })

  it('409 (a mesma ref sendo emitida agora): 503 para tentar de novo', async () => {
    const { emissao, notabig } = prepararCenario(NOTABIG)
    notabig.quando('emitir', { status: 409, corpo: { message: 'em andamento' } })
    await assert.rejects(emissao.emitir(LICENCA, 'venda-1', payload()), ehHttp(503, 'NOTA_EM_PROCESSAMENTO'))
  })

  it('429: 503 com o tempo de espera', async () => {
    const { emissao, notabig } = prepararCenario(NOTABIG)
    notabig.quando('emitir', { status: 429, corpo: { message: 'Muitos pedidos' }, retryAfter: '42' })
    const erro = await emissao.emitir(LICENCA, 'venda-1', payload()).catch(e => e)
    assert.ok(ehHttp(503, 'EMISSOR_LIMITE_POR_MINUTO')(erro))
    assert.match(corpoDe(erro).message, /42 segundo/)
  })

  it('401/403: erro nosso, 503 sem culpar a loja', async () => {
    const { emissao, notabig } = prepararCenario(NOTABIG)
    notabig.quando('emitir', { status: 401, corpo: { message: 'token vencido' } })
    const erro = await emissao.emitir(LICENCA, 'venda-1', payload()).catch(e => e)
    assert.ok(ehHttp(503, 'EMISSOR_INDISPONIVEL')(erro))
    assert.match(corpoDe(erro).message, /não da loja/)
  })

  it('5xx: 502 dizendo para consultar pela mesma ref (nunca "não saiu")', async () => {
    const { emissao, notabig } = prepararCenario(NOTABIG)
    notabig.quando('emitir', { status: 500, corpo: null })
    const erro = await emissao.emitir(LICENCA, 'venda-1', payload()).catch(e => e)
    assert.ok(ehHttp(502, 'EMISSOR_FALHOU')(erro))
    assert.match(corpoDe(erro).message, /mesma referência/)
    assert.equal(tabelas.consumoFiscal.length, 0)
  })

  it('sem token da Focus na ficha: empresa no NotaBig emite mesmo assim', async () => {
    const { emissao, notabig } = prepararCenario({ ...NOTABIG, focusEmpresaToken: null })
    notabig.quando('emitir', { status: 200, corpo: AUTORIZADA })
    const r = await emissao.emitir(LICENCA, 'venda-1', payload())
    assert.equal(r.status, 'autorizado')
  })

  it('NF-e no NotaBig e NFC-e na Focus: o cupom continua na Focus', async () => {
    const { emissao, notabig, focus } = prepararCenario({ emissorNfe: 'NOTABIG', emissorNfce: 'FOCUS', focusEmpresaToken: 'tp' })
    focus.quando('consultar', new HttpException({ codigo: 'nao_encontrado' }, 404)).quando('emitir', { status: 'autorizado', status_sefaz: '100' })
    const r = await emissao.emitir(LICENCA, 'cupom-1', payload(), 'NFCE')
    assert.equal(r.status, 'autorizado')
    assert.equal(notabig.chamadas.length, 0)
    assert.equal(focus.chamadasDe('emitir').length, 1)
  })
})

describe('NotaBig — consultar', () => {
  it('200: a nota traduzida, perguntando com o CNPJ da ficha', async () => {
    const { emissao, notabig } = prepararCenario(NOTABIG)
    notabig.quando('consultar', { status: 200, corpo: AUTORIZADA })
    const r = await emissao.consultar(LICENCA, 'venda-1')
    assert.equal(r.status, 'autorizado')
    assert.deepEqual(notabig.chamadasDe('consultar')[0].args.slice(0, 2), ['venda-1', CNPJ])
  })

  it('404: NOTA_NAO_ENCONTRADA_NA_EMISSORA, o mesmo código da Focus', async () => {
    const { emissao, notabig } = prepararCenario(NOTABIG)
    notabig.quando('consultar', { status: 404, corpo: { message: 'Nota não encontrada.' } })
    await assert.rejects(emissao.consultar(LICENCA, 'venda-1'), ehHttp(404, 'NOTA_NAO_ENCONTRADA_NA_EMISSORA'))
  })
})

describe('NotaBig — cancelar', () => {
  it('200: cancelado com o código e o motivo do evento (135) e o protocolo da autorização', async () => {
    const { emissao, notabig } = prepararCenario(NOTABIG)
    notabig.quando('cancelar', { status: 200, corpo: {
      ...AUTORIZADA, situacao: 'cancelada',
      cancelamento: { codigo_sefaz: '135', motivo: 'Evento registrado', protocolo: '135260000300001' },
    } })
    const r = await emissao.cancelar(LICENCA, 'venda-1', 'Venda cancelada pelo cliente')
    assert.equal(r.status, 'cancelado')
    assert.equal(r.codigo_sefaz, 135)
    assert.equal(r.mensagem_sefaz, 'Evento registrado')
    assert.equal(r.protocolo, '135260000000001')
    assert.deepEqual(notabig.chamadasDe('cancelar')[0].args.slice(0, 3), ['venda-1', CNPJ, 'Venda cancelada pelo cliente'])
    assert.equal(tabelas.consumoFiscal[0].canceladas, 1)
  })

  it('422 camada sefaz: erro_cancelamento com o cStat da recusa', async () => {
    const { emissao, notabig } = prepararCenario(NOTABIG)
    notabig.quando('cancelar', { status: 422, corpo: { ...AUTORIZADA, camada: 'sefaz', codigo_sefaz: '501', motivo: 'Prazo de cancelamento superior' } })
    const r = await emissao.cancelar(LICENCA, 'venda-1', 'Venda cancelada pelo cliente')
    assert.equal(r.status, 'erro')
    assert.equal(r.status_focus, 'erro_cancelamento')
    assert.equal(r.codigo_sefaz, 501)
  })

  it('503 (Sefaz sem resposta): 503 dizendo para repetir o mesmo pedido', async () => {
    const { emissao, notabig } = prepararCenario(NOTABIG)
    notabig.quando('cancelar', { status: 503, corpo: { message: 'A Sefaz não respondeu.' } })
    await assert.rejects(emissao.cancelar(LICENCA, 'venda-1', 'Venda cancelada pelo cliente'), ehHttp(503, 'SEFAZ_SEM_RESPOSTA'))
  })
})

describe('NotaBig — carta de correção', () => {
  it('200: número da carta = sequência, sem arquivos ainda', async () => {
    const { emissao, notabig } = prepararCenario(NOTABIG)
    notabig.quando('cartaCorrecao', { status: 200, corpo: { ...AUTORIZADA, carta_correcao: { sequencia: 2, codigo_sefaz: '135', motivo: 'Evento registrado', protocolo: '135260000400001' } } })
    const r = await emissao.cartaCorrecao(LICENCA, 'venda-1', 'Onde se lê Rua A, leia-se Rua B.')
    assert.equal(r.status, 'autorizado')
    assert.equal(r.numero_carta_correcao, 2)
    assert.equal(r.protocolo, '135260000400001')
    assert.equal(r.codigo_sefaz, 135)
    assert.equal(r.url_pdf, null)
  })

  it('422 camada sefaz: erro_autorizacao com o cStat', async () => {
    const { emissao, notabig } = prepararCenario(NOTABIG)
    notabig.quando('cartaCorrecao', { status: 422, corpo: { camada: 'sefaz', codigo_sefaz: '573', motivo: 'Duplicidade de evento' } })
    const r = await emissao.cartaCorrecao(LICENCA, 'venda-1', 'Onde se lê Rua A, leia-se Rua B.')
    assert.equal(r.status, 'erro_autorizacao')
    assert.equal(r.codigo_sefaz, 573)
  })
})

describe('NotaBig — inutilizar', () => {
  const faixa = { serie: 1, numero_inicial: 20, numero_final: 25, justificativa: 'Numeros pulados por falha' }

  it('sem UF na ficha: 422 antes de ir ao NotaBig', async () => {
    const { emissao, notabig } = prepararCenario(NOTABIG)
    await assert.rejects(emissao.inutilizar(LICENCA, faixa), ehHttp(422, 'UF_DO_EMITENTE_DESCONHECIDA'))
    assert.equal(notabig.chamadas.length, 0)
  })

  it('200: protocolo e cStat 102; CNPJ e UF da ficha, modelo da rota', async () => {
    const { emissao, notabig } = prepararCenario({ ...NOTABIG, uf: 'CE' })
    notabig.quando('inutilizar', { status: 200, corpo: { serie: 1, codigo_sefaz: '102', motivo: 'Inutilizacao homologada', protocolo: '323260000500001' } })
    const r = await emissao.inutilizar(LICENCA, { ...faixa, cnpj: '99999999000199' } as any, 'NFCE')
    assert.equal(r.status, 'autorizado')
    assert.equal(r.codigo_sefaz, 102)
    assert.equal(r.protocolo, '323260000500001')
    const corpo = notabig.chamadasDe('inutilizar')[0].args[0]
    assert.equal(corpo.cnpj, CNPJ)
    assert.equal(corpo.uf, 'CE')
    assert.equal(corpo.modelo, 65)
    assert.equal(corpo.ambiente, 2)
  })

  it('422 com numeros_usados: NUMERACAO_JA_USADA com a lista', async () => {
    const { emissao, notabig } = prepararCenario({ ...NOTABIG, uf: 'CE' })
    notabig.quando('inutilizar', { status: 422, corpo: { message: 'A faixa tem notas emitidas', numeros_usados: [21] } })
    const erro = await emissao.inutilizar(LICENCA, faixa).catch(e => e)
    assert.ok(ehHttp(422, 'NUMERACAO_JA_USADA')(erro))
    assert.deepEqual(corpoDe(erro).detalhes, [21])
  })
})

describe('NotaBig — arquivos', () => {
  it('repassa os bytes do NotaBig', async () => {
    const { emissao, notabig } = prepararCenario(NOTABIG)
    notabig.quando('baixarArquivo', { ok: true, bytes: Buffer.from('%PDF'), contentType: 'application/pdf', nomeArquivo: 'danfe-venda-1.pdf' })
    const r = await emissao.baixarArquivo(LICENCA, 'venda-1', 'danfe')
    assert.equal(r.bytes.toString(), '%PDF')
    assert.deepEqual(notabig.chamadasDe('baixarArquivo')[0].args.slice(0, 3), ['venda-1', CNPJ, 'danfe'])
  })

  it('409 (nota sem XML autorizado): NOTA_SEM_ARQUIVO', async () => {
    const { emissao, notabig } = prepararCenario(NOTABIG)
    notabig.quando('baixarArquivo', { ok: false, status: 409, corpo: { message: 'sem xml' } })
    await assert.rejects(emissao.baixarArquivo(LICENCA, 'venda-1', 'xml'), ehHttp(409, 'NOTA_SEM_ARQUIVO'))
  })
})

describe('NotaBig — certificado e /config', () => {
  it('empresa no NotaBig: o A1 vai para o cofre dele e a Focus fora do ar não derruba', async () => {
    const { onboarding, notabig, ficha } = prepararCenario(NOTABIG)
    notabig.quando('enviarCertificado', { status: 201, corpo: { valido_ate: '2027-11-30T12:00:00+00:00', vence_em_dias: 360 } })
    const r = await onboarding.enviarCertificado(LICENCA, 'cGZ4', 'senha')
    assert.equal(r.status, 'ATIVO')
    assert.equal(r.valido_ate, '2027-11-30T12:00:00.000Z')
    assert.deepEqual(notabig.chamadasDe('enviarCertificado')[0].args.slice(0, 3), [CNPJ, 'cGZ4', 'senha'])
    assert.equal(ficha().certificadoStatus, 'ATIVO')
  })

  it('recusa do NotaBig (senha errada) chega à loja como 422', async () => {
    const { onboarding, notabig, focus } = prepararCenario(NOTABIG)
    notabig.quando('enviarCertificado', { status: 422, corpo: { message: 'A senha do certificado está errada.' } })
    const erro = await onboarding.enviarCertificado(LICENCA, 'cGZ4', 'x').catch(e => e)
    assert.ok(ehHttp(422, 'EMISSORA_RECUSOU')(erro))
    assert.match(corpoDe(erro).mensagem, /senha do certificado está errada/)
    assert.equal(focus.chamadas.length, 0)
  })

  it('/config de empresa no NotaBig não cobra token da Focus nem CSC', async () => {
    const { onboarding } = prepararCenario({ ...NOTABIG, focusEmpresaToken: null, certificadoStatus: 'ATIVO' })
    const c = await onboarding.configFiscal(LICENCA)
    assert.deepEqual(c.pendencias, [])
    assert.equal(c.tokenConfigurado, true)
    assert.equal(c.cscConfigurado, true)
  })
})

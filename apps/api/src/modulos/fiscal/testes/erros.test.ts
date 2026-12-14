// Testes da tradução comum dos erros da NotaBig (fiscal FIS-01 §10.2).
// Domínio puro: cada teste monta um ErroDoProvedor "à mão" e confere o ErroDeNegocio que sai.
import { describe, it, expect } from 'vitest'
import { ErroDeNegocio } from '../../../plataforma/erros/erro-de-negocio'
import {
  arquivoCorrompidoNaNotabig, cancelamentoNaoEncontrado, cartaAnteriorSemResposta, cartaNaoEncontrada, ErroDoProvedor, eventoEmProcessamento,
  eventoRecusadoPelaNotabig, eventoSemComprovante, limiteDeCartasAtingido, notaNaoAutorizada, notaSemArquivoAutorizado, prazoDeCancelamentoEncerrado,
  traduzirErroDoProvedor, traduzirRecusaDoEvento, traduzirRejeicaoDaSefaz, type ComoTraduzir, type DesfechoDoErro,
} from '../dominio/erros'

// Como uma rota "sem recurso" (ex.: /eu ou um POST) pede a tradução.
const semRecurso: ComoTraduzir = { quando404: 'CONFIGURACAO_INVALIDA', permissao: 'certificados:gerir' }

// Atalho: um erro do provedor com o desfecho, o status e os segundos de espera escolhidos.
function erro(desfecho: DesfechoDoErro, statusHttp: number | null, segundos: number | null = null) {
  return new ErroDoProvedor(desfecho, 'mensagem da NotaBig', statusHttp, [], {}, null, segundos)
}

// O formato que o filtro da plataforma vai usar: código, tipo (vira o status), mensagem e detalhes.
function resumo(e: ErroDeNegocio) {
  return { codigo: e.codigo, tipo: e.tipo, mensagem: e.mensagem, detalhes: e.detalhes }
}

describe('traduzirErroDoProvedor (tabela 4.2 da FIS-01)', () => {
  it('401 → 503 NOTABIG_CREDENCIAL_RECUSADA', () => {
    expect(resumo(traduzirErroDoProvedor(erro('CREDENCIAL_RECUSADA', 401), semRecurso))).toEqual({
      codigo: 'NOTABIG_CREDENCIAL_RECUSADA', tipo: 'INDISPONIVEL',
      mensagem: 'A plataforma não conseguiu se autenticar na NotaBig. Avise o suporte técnico.', detalhes: null,
    })
  })

  it('403 → 503 NOTABIG_SEM_PERMISSAO com a permissão da rota na mensagem', () => {
    expect(resumo(traduzirErroDoProvedor(erro('CREDENCIAL_RECUSADA', 403), semRecurso))).toEqual({
      codigo: 'NOTABIG_SEM_PERMISSAO', tipo: 'INDISPONIVEL',
      mensagem: 'O token da plataforma não tem a permissão certificados:gerir na NotaBig. Avise o suporte técnico.', detalhes: null,
    })
  })

  it('404 numa rota sem recurso → 503 NOTABIG_CONFIGURACAO_INVALIDA', () => {
    expect(resumo(traduzirErroDoProvedor(erro('NAO_ENCONTRADO', 404), semRecurso))).toEqual({
      codigo: 'NOTABIG_CONFIGURACAO_INVALIDA', tipo: 'INDISPONIVEL',
      mensagem: 'A plataforma está sem acesso ao ambiente de teste da NotaBig.', detalhes: null,
    })
  })

  it('404 numa rota com recurso → o erro que a rota deu', () => {
    const naoAchou = new ErroDeNegocio('CERTIFICADO_NAO_ENCONTRADO', 'Não achei.', 'NAO_ENCONTRADO')
    expect(traduzirErroDoProvedor(erro('NAO_ENCONTRADO', 404), { quando404: naoAchou, permissao: 'x' })).toBe(naoAchou)
  })

  it('429 com e sem Retry-After → 429 NOTABIG_LIMITE_DE_PEDIDOS', () => {
    expect(resumo(traduzirErroDoProvedor(erro('LIMITE_EXCEDIDO', 429, 17), semRecurso))).toEqual({
      codigo: 'NOTABIG_LIMITE_DE_PEDIDOS', tipo: 'LIMITE_EXCEDIDO',
      mensagem: 'Muitos pedidos à NotaBig. Tente de novo em 17 segundos.', detalhes: null,
    })
    expect(traduzirErroDoProvedor(erro('LIMITE_EXCEDIDO', 429), semRecurso).mensagem)
      .toBe('Muitos pedidos à NotaBig. Tente de novo em instantes.')
  })

  it('INCERTO sem status (tempo esgotado, rede) e com 503 → NOTABIG_SEM_RESPOSTA; com 200 → NOTABIG_RESPOSTA_INESPERADA', () => {
    for (const status of [null, 503]) {
      expect(resumo(traduzirErroDoProvedor(erro('INCERTO', status), semRecurso)), String(status)).toEqual({
        codigo: 'NOTABIG_SEM_RESPOSTA', tipo: 'INDISPONIVEL', mensagem: 'Sem resposta da NotaBig. Tente de novo em instantes.', detalhes: null,
      })
    }
    expect(resumo(traduzirErroDoProvedor(erro('INCERTO', 200), semRecurso))).toEqual({
      codigo: 'NOTABIG_RESPOSTA_INESPERADA', tipo: 'INDISPONIVEL',
      mensagem: 'A NotaBig respondeu num formato inesperado. Avise o suporte técnico.', detalhes: null,
    })
  })

  it('INCERTO com mensagem própria da rota (rotas que gravam trocam o texto)', () => {
    const traduzido = traduzirErroDoProvedor(erro('INCERTO', null), { ...semRecurso, mensagemSemResposta: 'Outro texto.' })
    expect(traduzido.mensagem).toBe('Outro texto.')
  })

  it('2. desfecho de recusa sem tradução da rota → lança (é bug)', () => {
    expect(() => traduzirErroDoProvedor(erro('RECUSADO_ANTES_DA_SEFAZ', 422), semRecurso)).toThrow(/sem tradução/)
  })
})

describe('traduzirRejeicaoDaSefaz (tabela de códigos que queimam o número)', () => {
  it('código fora da tabela (ou sem código) → 422 NOTA_REJEITADA_PELA_SEFAZ, a rejeição comum', () => {
    for (const codigoSefaz of ['225', null, '', 'constructor']) {
      expect(resumo(traduzirRejeicaoDaSefaz({ codigoSefaz, motivo: 'Algum motivo' })).codigo, String(codigoSefaz)).toBe('NOTA_REJEITADA_PELA_SEFAZ')
    }
    expect(traduzirRejeicaoDaSefaz({ codigoSefaz: '225', motivo: 'Algum motivo' }).tipo).toBe('ENTRADA_INVALIDA')
  })

  it('539 → 409 NUMERO_JA_USADO e 206 → 409 NUMERO_INUTILIZADO (mensagem completa)', () => {
    expect(resumo(traduzirRejeicaoDaSefaz({ codigoSefaz: '539', motivo: 'Duplicidade de NF-e, com diferença na Chave de Acesso' }))).toEqual({
      codigo: 'NUMERO_JA_USADO', tipo: 'CONFLITO', detalhes: null,
      mensagem: 'A Sefaz rejeitou o número desta nota (código 539: Duplicidade de NF-e, com diferença na Chave de Acesso): '
        + 'este número já foi usado em outra nota, com outra chave de acesso. '
        + 'Envie a nota com uma ref nova e OUTRO número (ou sem o campo numero, para a plataforma escolher o próximo); a plataforma recusa a mesma ref com outro número: REF_JA_USADA_COM_OUTRO_NUMERO. '
        + 'A nota anterior ficou registrada como rejeitada.',
    })
    expect(resumo(traduzirRejeicaoDaSefaz({ codigoSefaz: '206', motivo: 'NF-e já está inutilizada na Base de Dados da SEFAZ' }))).toEqual({
      codigo: 'NUMERO_INUTILIZADO', tipo: 'CONFLITO', detalhes: null,
      mensagem: 'A Sefaz rejeitou o número desta nota (código 206: NF-e já está inutilizada na Base de Dados da SEFAZ): '
        + 'este número já foi inutilizado na Sefaz (declarado como não usado) e não pode mais ser usado. '
        + 'Envie a nota com uma ref nova e OUTRO número (ou sem o campo numero, para a plataforma escolher o próximo); a plataforma recusa a mesma ref com outro número: REF_JA_USADA_COM_OUTRO_NUMERO. '
        + 'A nota anterior ficou registrada como rejeitada.',
    })
  })

  it('o código vem com espaços → ainda reconhece', () => {
    expect(traduzirRejeicaoDaSefaz({ codigoSefaz: ' 539 ', motivo: null }).codigo).toBe('NUMERO_JA_USADO')
  })
})

// ── Eventos da nota (fiscal FIS-05 §10.4 item 10) ──
describe('traduzirRecusaDoEvento (tabela REJEICOES_DE_EVENTO)', () => {
  const sefaz = (codigoSefaz: string | null, motivo: string | null = 'motivo da Sefaz') => ({ codigoSefaz, motivo })

  it('501 no cancelamento → 409 PRAZO_DE_CANCELAMENTO_ENCERRADO com o código e o motivo na mensagem', () => {
    expect(resumo(traduzirRecusaDoEvento('CANCELAMENTO', sefaz('501', 'Prazo de cancelamento superior ao previsto')))).toEqual({
      codigo: 'PRAZO_DE_CANCELAMENTO_ENCERRADO', tipo: 'CONFLITO', detalhes: null,
      mensagem: 'A Sefaz recusou o cancelamento: o prazo para cancelar esta nota acabou (código 501: Prazo de cancelamento superior ao previsto). A nota continua autorizada.',
    })
  })

  it('501 na carta → 422 comum (a regra é só do cancelamento); 784 na carta → 409 CARTA_NAO_PERMITIDA_NO_CUPOM', () => {
    expect(resumo(traduzirRecusaDoEvento('CARTA_DE_CORRECAO', sefaz('501')))).toEqual({
      codigo: 'CARTA_RECUSADA_PELA_SEFAZ', tipo: 'ENTRADA_INVALIDA', detalhes: null,
      mensagem: 'A Sefaz recusou a carta de correção (código 501: motivo da Sefaz). Corrija o texto e envie de novo.',
    })
    expect(resumo(traduzirRecusaDoEvento('CARTA_DE_CORRECAO', sefaz('784')))).toEqual({
      codigo: 'CARTA_NAO_PERMITIDA_NO_CUPOM', tipo: 'CONFLITO', detalhes: null,
      mensagem: 'A carta de correção só vale para NF-e (modelo 55). Para corrigir um cupom (NFC-e), cancele e emita outro.',
    })
    // 784 num cancelamento não é cupom: recusa comum.
    expect(traduzirRecusaDoEvento('CANCELAMENTO', sefaz('784')).codigo).toBe('CANCELAMENTO_RECUSADO_PELA_SEFAZ')
  })

  it('outro código → 422 CANCELAMENTO_RECUSADO_PELA_SEFAZ com a mensagem exata; sem código nem motivo → "não informado"', () => {
    expect(resumo(traduzirRecusaDoEvento('CANCELAMENTO', sefaz('221', 'Rejeição de teste')))).toEqual({
      codigo: 'CANCELAMENTO_RECUSADO_PELA_SEFAZ', tipo: 'ENTRADA_INVALIDA', detalhes: null,
      mensagem: 'A Sefaz recusou o cancelamento (código 221: Rejeição de teste). A nota continua autorizada.',
    })
    expect(traduzirRecusaDoEvento('CANCELAMENTO', sefaz(null, null)).message).toBe(
      'A Sefaz recusou o cancelamento (código não informado: sem motivo informado). A nota continua autorizada.')
  })

  it('Object.hasOwn: "constructor" e "toString" não acham nada herdado; código com espaços ainda reconhece', () => {
    expect(traduzirRecusaDoEvento('CANCELAMENTO', sefaz('constructor')).codigo).toBe('CANCELAMENTO_RECUSADO_PELA_SEFAZ')
    expect(traduzirRecusaDoEvento('CARTA_DE_CORRECAO', sefaz('toString')).codigo).toBe('CARTA_RECUSADA_PELA_SEFAZ')
    expect(traduzirRecusaDoEvento('CANCELAMENTO', sefaz(' 501 ')).codigo).toBe('PRAZO_DE_CANCELAMENTO_ENCERRADO')
  })

  it('HTTP 501 (sem código da Sefaz) → mensagem curta; demais mensagens exatas da §4.3', () => {
    expect(prazoDeCancelamentoEncerrado(null).message).toBe('A Sefaz recusou o cancelamento: o prazo para cancelar esta nota acabou. A nota continua autorizada.')
    expect(resumo(limiteDeCartasAtingido())).toEqual({ codigo: 'LIMITE_DE_CARTAS_ATINGIDO', tipo: 'CONFLITO', detalhes: null, mensagem: 'Esta nota já tem 20 cartas de correção, o limite da Sefaz.' })
    expect(notaNaoAutorizada('andre/1', '11222333000181').message).toBe(
      'Só dá para cancelar ou corrigir uma nota autorizada. Consulte a situação em GET /v2/fiscal/nfe/andre%2F1?cnpj=11222333000181.')
    expect(cartaAnteriorSemResposta()).toMatchObject({ codigo: 'CARTA_ANTERIOR_SEM_RESPOSTA', tipo: 'CONFLITO' })
    expect(eventoEmProcessamento()).toMatchObject({ codigo: 'EVENTO_EM_PROCESSAMENTO', tipo: 'CONFLITO' })
    const recusa = eventoRecusadoPelaNotabig(new ErroDoProvedor('RECUSADO_ANTES_DA_SEFAZ', 'texto da NotaBig', 422, [{ campo: 'correcao', mensagem: 'curta' }]))
    expect(resumo(recusa)).toEqual({ codigo: 'EVENTO_RECUSADO_PELA_NOTABIG', tipo: 'ENTRADA_INVALIDA', mensagem: 'A NotaBig recusou o pedido: texto da NotaBig', detalhes: [{ campo: 'correcao', mensagem: 'curta' }] })
  })
})

// ── Arquivos da nota (fiscal FIS-06 §4.3) ──
describe('erros dos arquivos', () => {
  it('códigos, tipos e mensagens', () => {
    expect(resumo(notaSemArquivoAutorizado('andre-0001', '11222333000181'))).toEqual({
      codigo: 'NOTA_SEM_ARQUIVO_AUTORIZADO', tipo: 'CONFLITO', detalhes: null,
      mensagem: 'Esta nota ainda não tem XML autorizado (ela está processando, foi rejeitada ou denegada). Consulte a situação em GET /v2/fiscal/nfe/andre-0001?cnpj=11222333000181.',
    })
    expect(cancelamentoNaoEncontrado()).toMatchObject({ codigo: 'CANCELAMENTO_NAO_ENCONTRADO', tipo: 'NAO_ENCONTRADO' })
    expect(cartaNaoEncontrada(7).message).toBe('Esta nota não existe ou não tem a carta de correção de sequência 7.')
    expect(eventoSemComprovante()).toMatchObject({ codigo: 'EVENTO_SEM_COMPROVANTE', tipo: 'CONFLITO' })
    expect(arquivoCorrompidoNaNotabig()).toMatchObject({ codigo: 'NOTABIG_ARQUIVO_CORROMPIDO', tipo: 'INDISPONIVEL' })
  })
})

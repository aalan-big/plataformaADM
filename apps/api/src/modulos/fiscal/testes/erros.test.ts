// Testes da tradução comum dos erros da NotaBig (fiscal FIS-01 §10.2).
// Domínio puro: cada teste monta um ErroDoProvedor "à mão" e confere o ErroDeNegocio que sai.
import { describe, it, expect } from 'vitest'
import { ErroDeNegocio } from '../../../plataforma/erros/erro-de-negocio'
import { ErroDoProvedor, traduzirErroDoProvedor, traduzirRejeicaoDaSefaz, type ComoTraduzir, type DesfechoDoErro } from '../dominio/erros'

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
        + 'Envie a nota com OUTRO número e uma ref nova (a plataforma recusa a mesma ref com outro número: REF_JA_USADA_COM_OUTRO_NUMERO). '
        + 'A nota anterior ficou registrada como rejeitada.',
    })
    expect(resumo(traduzirRejeicaoDaSefaz({ codigoSefaz: '206', motivo: 'NF-e já está inutilizada na Base de Dados da SEFAZ' }))).toEqual({
      codigo: 'NUMERO_INUTILIZADO', tipo: 'CONFLITO', detalhes: null,
      mensagem: 'A Sefaz rejeitou o número desta nota (código 206: NF-e já está inutilizada na Base de Dados da SEFAZ): '
        + 'este número já foi inutilizado na Sefaz (declarado como não usado) e não pode mais ser usado. '
        + 'Envie a nota com OUTRO número e uma ref nova (a plataforma recusa a mesma ref com outro número: REF_JA_USADA_COM_OUTRO_NUMERO). '
        + 'A nota anterior ficou registrada como rejeitada.',
    })
  })

  it('o código vem com espaços → ainda reconhece', () => {
    expect(traduzirRejeicaoDaSefaz({ codigoSefaz: ' 539 ', motivo: null }).codigo).toBe('NUMERO_JA_USADO')
  })
})

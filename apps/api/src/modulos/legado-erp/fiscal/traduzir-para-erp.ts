// ============================================================================
// Traduz o que o sistema novo devolve para o FORMATO ANTIGO que o ERP lê (fiscal FIS-13 §4.2, §4.3, §4.4).
// Funções PURAS: recebem os resultados neutros (nossos nomes) e devolvem o JSON do legado.
//
// O formato exato vem das gravações do legado (testes/contrato/fiscal/*.json), não de suposição.
// ============================================================================
import type { ErroDeNegocio } from '../../../plataforma/erros/erro-de-negocio'
import { statusPorTipo } from '../../../plataforma/http/status-por-tipo'
import type {
  AtivacaoDoErp, CartaDoErp, CertificadoEnviado, ConfigParaOErpAntigo, InutilizacaoDoErp, NotaDoErp, ResultadoDoCancelamento,
} from '../../fiscal'
import { daNotabig } from '../../fiscal'

// ── Resposta de nota ──────────────────────────────────────────────────────────

// Os 16 campos que o ERP lê. TODOS sempre presentes (inclusive null).
export type ResultadoNota = {
  status: 'autorizado' | 'processando' | 'cancelado' | 'erro'
  status_focus: string
  tipoDocumento: 'NFE'
  ambiente: number
  ambienteNome: string
  chave_acesso: string | null
  protocolo: string | null
  numero: number | null
  serie: number | null
  url_pdf: string | null
  url_xml: string | null
  qrcode: null
  url_consulta: null
  codigo_sefaz: number | null
  mensagem_sefaz: string | null
  erros: null
}

// As URLs assinadas dos arquivos; quem monta é o controller (ele conhece o endereço da requisição).
export type UrlsDaNota = { pdf: string | null; xml: string | null }

// 1 = produção, 2 = homologação; sem acento, como o legado.
export const nomeDoAmbiente = (ambiente: number): string => (ambiente === 1 ? 'Producao' : 'Homologacao')

// "135" → 135; texto que não é número → null.
const comoNumero = (texto: string | null): number | null => {
  if (texto === null || texto.trim() === '') return null
  const numero = Number(texto)
  return Number.isFinite(numero) ? numero : null
}

// Situação nossa → o que o ERP lê em "status" (4 valores) e em "status_focus" (nomes da Focus; decisão D-6).
const SITUACOES: Record<NotaDoErp['situacao'], { status: ResultadoNota['status']; statusFocus: string }> = {
  AUTORIZADA: { status: 'autorizado', statusFocus: 'autorizado' },
  PROCESSANDO: { status: 'processando', statusFocus: 'processando_autorizacao' },
  CANCELADA: { status: 'cancelado', statusFocus: 'cancelado' },
  REJEITADA: { status: 'erro', statusFocus: 'erro_autorizacao' },
  DENEGADA: { status: 'erro', statusFocus: 'denegado' },
}

// Só a nota autorizada ou cancelada tem XML e DANFE para baixar (§4.2).
export const temArquivos = (situacao: NotaDoErp['situacao']): boolean => situacao === 'AUTORIZADA' || situacao === 'CANCELADA'

export function paraResultadoNota(nota: NotaDoErp, urls: UrlsDaNota): ResultadoNota {
  const { status, statusFocus } = SITUACOES[nota.situacao]
  return {
    status, status_focus: statusFocus, tipoDocumento: 'NFE', ambiente: nota.ambiente, ambienteNome: nomeDoAmbiente(nota.ambiente),
    chave_acesso: nota.chave, protocolo: nota.protocolo, numero: nota.numero, serie: nota.serie,
    url_pdf: urls.pdf, url_xml: urls.xml, qrcode: null, url_consulta: null,
    codigo_sefaz: comoNumero(nota.codigoSefaz), mensagem_sefaz: nota.motivo, erros: null,
  }
}

// O cancelamento devolve a nota (dados da autorização) + o evento: o ERP lê "cancelado" com o código do EVENTO.
export function notaDoCancelamento(resultado: ResultadoDoCancelamento, ambiente: number): NotaDoErp {
  return {
    ...daNotabig(resultado.nota, ambiente),
    situacao: 'CANCELADA',
    codigoSefaz: resultado.cancelamento.codigoSefaz,
    motivo: resultado.cancelamento.motivo,
  }
}

// A faixa inutilizada volta no mesmo molde da nota: sem chave, sem número, sem arquivo (url_xml null).
export function paraResultadoDaInutilizacao(i: InutilizacaoDoErp): ResultadoNota {
  return {
    status: 'autorizado', status_focus: 'autorizado', tipoDocumento: 'NFE', ambiente: i.ambiente, ambienteNome: nomeDoAmbiente(i.ambiente),
    chave_acesso: null, protocolo: i.protocolo, numero: null, serie: null, url_pdf: null, url_xml: null, qrcode: null, url_consulta: null,
    codigo_sefaz: comoNumero(i.codigoSefaz), mensagem_sefaz: i.motivo, erros: null,
  }
}

// A carta tem formato PRÓPRIO no legado (não é o ResultadoNota).
export type RespostaDaCarta = {
  status: 'autorizado' | 'erro_autorizacao'
  status_focus: 'autorizado' | 'erro_autorizacao'
  tipoDocumento: 'NFE'
  ambiente: number
  ambienteNome: string
  numero_carta_correcao: number | null
  protocolo: string | null
  url_pdf: string | null
  url_xml: string | null
  codigo_sefaz: number | null
  mensagem_sefaz: string | null
}

export function paraRespostaDaCarta(carta: CartaDoErp, urls: UrlsDaNota): RespostaDaCarta {
  const situacao = carta.situacao === 'AUTORIZADA' ? 'autorizado' : 'erro_autorizacao'
  return {
    status: situacao, status_focus: situacao, tipoDocumento: 'NFE', ambiente: carta.ambiente, ambienteNome: nomeDoAmbiente(carta.ambiente),
    numero_carta_correcao: carta.sequencia, protocolo: carta.protocolo, url_pdf: urls.pdf, url_xml: urls.xml,
    codigo_sefaz: comoNumero(carta.codigoSefaz), mensagem_sefaz: carta.motivo,
  }
}

// ── Configuração, certificado e ativação ──────────────────────────────────────

export function paraRespostaDaConfig(config: ConfigParaOErpAntigo) {
  const { ficha } = config
  if (!ficha) {
    return {
      configurado: false, cnpj: null, razaoSocial: null, inscricaoEstadual: null, ambiente: null, ambienteNome: null,
      tokenConfigurado: false, cscConfigurado: false, certificadoStatus: null, certificadoVencimento: null,
      pendencias: ['Nenhuma configuração fiscal vinculada a esta licença.'],
    }
  }
  // As pendências seguem o legado (sem a do CSC: NFC-e acabou) e ganham as duas novas da plataforma.
  const pendencias: string[] = []
  if (ficha.certificadoStatus === 'VENCIDO') pendencias.push('Certificado digital vencido.')
  if (ficha.certificadoStatus === 'AUSENTE') pendencias.push('Certificado digital não informado.')
  if (!config.notabigConfigurada) pendencias.push('A emissão pela NotaBig não está configurada nesta plataforma.')
  if (!config.ambienteLiberado) pendencias.push('O ambiente de produção ainda não está liberado nesta plataforma.')
  return {
    configurado: true, cnpj: ficha.cnpj, razaoSocial: ficha.razaoSocial, inscricaoEstadual: ficha.inscricaoEstadual,
    ambiente: ficha.ambiente, ambienteNome: nomeDoAmbiente(ficha.ambiente),
    tokenConfigurado: config.notabigConfigurada, // "tem conta na emissora": aqui, a NotaBig está ligada
    cscConfigurado: ficha.cscConfigurado, certificadoStatus: ficha.certificadoStatus,
    certificadoVencimento: ficha.certificadoVenceEm ? ficha.certificadoVenceEm.toISOString() : null,
    pendencias,
  }
}

export const paraRespostaDoCertificado = (c: CertificadoEnviado) => ({
  status: 'ATIVO', habilitado: true, cnpj: c.cnpj, valido_ate: c.validoAte ? c.validoAte.toISOString() : null,
  mensagem: 'Certificado cadastrado na emissora.',
})

export const paraRespostaDaAtivacao = (a: AtivacaoDoErp) => ({
  status: 'ATIVO', habilitado: true, empresa: a.acao, cnpj: a.cnpj, valido_ate: a.validoAte ? a.validoAte.toISOString() : null,
  ambiente: a.ambiente, ambienteNome: nomeDoAmbiente(a.ambiente), tokenConfigurado: true, cscConfigurado: a.cscConfigurado,
  nfse: null, nfse_exige_login: false,
  mensagem: a.acao === 'CRIADA'
    ? 'Empresa cadastrada na emissora e certificado enviado. A emissão está ativa.'
    : 'Cadastro da empresa atualizado na emissora e certificado enviado. A emissão está ativa.',
})

// ── Erros ─────────────────────────────────────────────────────────────────────

// O erro no formato antigo: status + corpo { statusCode, path, message, codigo? }.
export type ErroAntigo = { status: number; corpo: Record<string, unknown>; lacuna: string | null }

// De onde o erro veio: algumas mensagens do legado mudam conforme a rota.
export type ContextoDoErro = { grupo: 'nota' | 'config'; operacao: 'emitir' | 'consultar' | 'cancelar' | 'carta' | 'inutilizar' | 'certificado' | 'ativacao' | 'arquivo' }

const erro = (status: number, caminho: string, message: string, codigo?: string, lacuna: string | null = null): ErroAntigo => ({
  status, lacuna, corpo: { statusCode: status, path: caminho, message, ...(codigo ? { codigo } : {}) },
})

// Os "campos recusados" que a NotaBig apontou (detalhes), em frase única: o legado devolvia a mensagem da Focus.
function mensagemDaRecusa(e: ErroDeNegocio): string {
  if (Array.isArray(e.detalhes)) {
    const frases = (e.detalhes as Array<{ mensagem?: unknown }>).map(d => d?.mensagem).filter((m): m is string => typeof m === 'string' && m !== '')
    if (frases.length > 0) return frases.join('; ')
  }
  return e.mensagem
}

export function paraErroAntigo(e: ErroDeNegocio, caminho: string, contexto: ContextoDoErro): ErroAntigo {
  switch (e.codigo) {
    // ── Direitos e licença ──
    case 'LICENCA_HWID_REVOGADO': return erro(401, caminho, e.mensagem, 'LICENCA_HWID_REVOGADO')
    case 'MODULO_FISCAL_NAO_CONTRATADO': return erro(403, caminho, e.mensagem)
    case 'LICENCA_VENCIDA': return erro(403, caminho, e.mensagem)
    case 'FISCAL_LICENCA_NAO_ENCONTRADA': return erro(404, caminho, 'Licença não encontrada no servidor.', 'LICENCA_NAO_ENCONTRADA')
    case 'EMPRESA_FISCAL_NAO_CONFIGURADA':
      return erro(404, caminho, contexto.grupo === 'config' ? 'Nenhuma configuração fiscal vinculada a esta licença.' : 'Empresa não possui configuração fiscal ativa.', 'SEM_CONFIGURACAO_FISCAL')
    case 'CNPJ_DIFERENTE_DA_LICENCA': return erro(400, caminho, 'O CNPJ do emitente não corresponde à configuração fiscal desta licença.')
    case 'AMBIENTE_NAO_LIBERADO': return erro(409, caminho, e.mensagem)
    // ── Idempotência e duplicidade ──
    case 'CHAVE_DE_IDEMPOTENCIA_JA_USADA': return erro(409, caminho, e.mensagem)
    case 'NOTA_DUPLICADA_SUSPEITA': return erro(409, caminho, e.mensagem, 'NOTA_DUPLICADA_SUSPEITA')
    // ── Download por URL assinada: "não há arquivo" é sempre o mesmo 404, sem pista e sem o código da nota (§6.6) ──
    case 'NOTA_SEM_ARQUIVO_AUTORIZADO':
    case 'CANCELAMENTO_NAO_ENCONTRADO':
    case 'CARTA_NAO_ENCONTRADA':
    case 'EVENTO_SEM_COMPROVANTE':
      return erro(404, caminho, 'Arquivo não encontrado.')
    // ── Nota inexistente: o ÚNICO motivo para este código (§4.4) ──
    case 'NOTA_NAO_ENCONTRADA':
      if (contexto.operacao === 'arquivo') return erro(404, caminho, 'Arquivo não encontrado.')
      return erro(404, caminho, 'Nota fiscal nao encontrada', 'NOTA_NAO_ENCONTRADA_NA_EMISSORA')
    // ── Recusas antes da Sefaz: o legado repassava o erro de validação da Focus ──
    case 'NOTA_RECUSADA_NA_CONTA':
    case 'NOTA_RECUSADA_NAS_REGRAS':
    case 'NOTA_RECUSADA_NA_CONFERENCIA':
    case 'EVENTO_RECUSADO_PELA_NOTABIG':
    case 'INUTILIZACAO_RECUSADA_PELA_NOTABIG':
      return erro(422, caminho, mensagemDaRecusa(e), 'requisicao_invalida')
    // ── Recusas da Sefaz que chegam como erro (a emissão as devolve como nota; aqui são evento e faixa) ──
    case 'NOTA_REJEITADA_PELA_SEFAZ':
    case 'NUMERO_JA_USADO':
    case 'NUMERO_INUTILIZADO':
    case 'NOTA_DENEGADA_PELA_SEFAZ':
    case 'CANCELAMENTO_RECUSADO_PELA_SEFAZ':
    case 'PRAZO_DE_CANCELAMENTO_ENCERRADO':
    case 'CARTA_RECUSADA_PELA_SEFAZ':
    case 'INUTILIZACAO_RECUSADA_PELA_SEFAZ':
      return erro(422, caminho, e.mensagem, 'requisicao_invalida')
    case 'NOTA_NAO_AUTORIZADA': return erro(422, caminho, 'Nota fiscal nao autorizada', 'requisicao_invalida')
    // ── Certificado e ativação ──
    case 'CERTIFICADO_RECUSADO': return erro(422, caminho, mensagemDaRecusa(e), 'requisicao_invalida')
    case 'CNPJ_DE_OUTRO_CLIENTE': return erro(409, caminho, e.mensagem, 'CNPJ_DE_OUTRO_CLIENTE')
    case 'CNPJ_DIVERGENTE': return erro(422, caminho, e.mensagem, 'CNPJ_DIVERGENTE')
    case 'EMISSORA_RECUSOU': return erro(422, caminho, e.mensagem, 'EMISSORA_RECUSOU')
    // ── A NotaBig fora do ar ou mal configurada ──
    case 'NOTABIG_CREDENCIAL_RECUSADA':
    case 'NOTABIG_SEM_PERMISSAO':
      // No envio de certificado e na ativação o ERP já recebia 501 PLATAFORMA_SEM_TOKEN_DA_CONTA do legado.
      if (contexto.operacao === 'certificado' || contexto.operacao === 'ativacao')
        return erro(501, caminho, contexto.operacao === 'certificado' ? 'O envio de certificado ainda não está habilitado nesta plataforma.' : 'A ativação da emissão ainda não está habilitada nesta plataforma.', 'PLATAFORMA_SEM_TOKEN_DA_CONTA')
      return erro(503, caminho, SEM_RESPOSTA)
    case 'NOTABIG_NAO_CONFIGURADA': return erro(503, caminho, 'A emissão pela NotaBig não está configurada nesta plataforma.')
    case 'URL_ASSINADA_NAO_CONFIGURADA': return erro(503, caminho, SEM_RESPOSTA)
    case 'NOTABIG_LIMITE_DE_PEDIDOS': return erro(429, caminho, e.mensagem)
    case 'NOTABIG_SEM_RESPOSTA':
    case 'NOTABIG_RESPOSTA_INESPERADA':
    case 'NOTABIG_CONFIGURACAO_INVALIDA':
    case 'NOTABIG_ARQUIVO_CORROMPIDO':
    case 'EMITENTE_SEM_CERTIFICADO':
      return erro(503, caminho, contexto.operacao === 'emitir' ? SEM_RESPOSTA_NA_EMISSAO : SEM_RESPOSTA)
  }
  // Licença suspensa, cancelada etc. (LICENCA_<STATUS>): 403 com o texto do status, como o módulo.
  if (e.codigo.startsWith('LICENCA_')) return erro(403, caminho, e.mensagem)
  // Estados de negócio que o ERP lê pela MENSAGEM (não existiam na Focus, então não têm "codigo" antigo):
  // viram o status do tipo (409, 404...) sem código, e NÃO são lacuna.
  if (ESTADOS_SEM_CODIGO_ANTIGO.has(e.codigo)) return erro(statusPorTipo[e.tipo], caminho, e.mensagem)
  // Sem tradução: NUNCA vaza o código do sistema novo. Vira o status do tipo, sem "codigo", e é registrado como lacuna.
  return erro(statusPorTipo[e.tipo], caminho, e.mensagem, undefined, e.codigo)
}

// Códigos do sistema novo que têm mensagem própria e nenhum equivalente no legado: o ERP recebe só o status e o texto.
export const ESTADOS_SEM_CODIGO_ANTIGO: ReadonlySet<string> = new Set([
  'REF_EM_PROCESSAMENTO', 'REF_JA_USADA_COM_OUTRO_NUMERO', 'NUMERACAO_NAO_INICIADA', 'NUMERACAO_ESGOTADA', 'NUMERACAO_NAO_VOLTA',
  'MODELO_NAO_LIBERADO', 'AMBIENTE_DIFERENTE_DA_FICHA', 'FAIXA_COM_NOTA_EMITIDA', 'FAIXA_JA_INUTILIZADA_EM_PARTE', 'INUTILIZACAO_EM_PROCESSAMENTO',
  'EVENTO_EM_PROCESSAMENTO', 'CARTA_ANTERIOR_SEM_RESPOSTA', 'CARTA_NAO_PERMITIDA_NO_CUPOM', 'LIMITE_DE_CARTAS_ATINGIDO',
  'CERTIFICADO_NAO_ENCONTRADO', 'ENTRADA_INVALIDA',
])

const SEM_RESPOSTA = 'A emissora não respondeu agora. Tente novamente em instantes.'
const SEM_RESPOSTA_NA_EMISSAO = 'A emissora não respondeu agora. Tente novamente em instantes com a mesma ref: a nota não será emitida duas vezes.'

// Rotas que o sistema novo não atende (a mensagem e o código são os da spec §4.1).
export const erroDocumentoNaoSuportado = (caminho: string): ErroAntigo =>
  erro(501, caminho, 'A emissão de NFC-e e de NFS-e não está disponível nesta plataforma. Emita NF-e.', 'DOCUMENTO_NAO_SUPORTADO')

// Até a FIS-10 (franquia e cota) estar pronta.
export const erroFranquiaIndisponivel = (caminho: string): ErroAntigo =>
  erro(503, caminho, 'A consulta de franquia ainda não está disponível nesta plataforma.', 'FRANQUIA_NAO_DISPONIVEL')

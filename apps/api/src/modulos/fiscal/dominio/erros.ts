// ============================================================================
// Erros do fiscal (fiscal FIS-01 §6.3; FIS-02 a FIS-04 acrescentam os códigos
// de cada rota).
//
// O domínio não fala HTTP. Ele descreve O QUE ACONTECEU com a chamada à
// NotaBig (o "desfecho") e traduz isso para um ErroDeNegocio, que a
// plataforma converte em status HTTP (plataforma/http/status-por-tipo.ts).
// ============================================================================
import { ErroDeNegocio } from '../../../plataforma/erros/erro-de-negocio'

// O que aconteceu com a chamada à NotaBig. Na FIS-04 esta diferença decide se o
// registro da nota fica 'ENVIANDO' (a nota PODE existir lá) ou vira 'RECUSADA' (não existe).
export type DesfechoDoErro =
  | 'RECUSADO_ANTES_DA_SEFAZ' // 422 com camada conta/regras ou campo faltando: nada foi à Sefaz
  | 'RECUSADO_PELA_SEFAZ' //     422 com camada sefaz: rejeitada ou denegada (a nota vem junto)
  | 'EM_ANDAMENTO' //            409: a mesma ref está sendo emitida agora
  | 'INCERTO' //                 tempo esgotado, rede, 5xx ou resposta estranha: PODE ter dado certo lá
  | 'CREDENCIAL_RECUSADA' //     401 ou 403: problema NOSSO (token ou permissão)
  | 'LIMITE_EXCEDIDO' //         429 (com Retry-After)
  | 'NAO_ENCONTRADO' //          404: quem chamou decide se é "não existe" ou "chave de teste errada"

// Um campo que a NotaBig apontou, já no formato da api-contract §5 ({ campo, mensagem }).
export type CampoRecusado = { campo: string; mensagem: string }

// Erro que a infra da NotaBig lança. NUNCA sai do módulo: o caso de uso sempre o
// traduz (com traduzirErroDoProvedor ou com a função da spec da rota) antes do controller.
export class ErroDoProvedor extends Error {
  constructor(
    readonly desfecho: DesfechoDoErro,
    mensagem: string, //                                o texto da NotaBig ("message"), sem alterar
    readonly statusHttp: number | null, //              o status que a NotaBig devolveu (null = nem respondeu)
    readonly camposRecusados: CampoRecusado[] = [], //  errors/divergências/problemas já traduzidos
    readonly extras: Record<string, unknown> = {}, //   o que a spec da rota precisa (camada, nota...)
    readonly idDaRequisicao: string | null = null, //   o X-Request-Id enviado, para o log
    readonly segundosParaEsperar: number | null = null, // Retry-After do 429
  ) {
    super(mensagem)
    this.name = 'ErroDoProvedor'
  }
}

// O que o caso de uso informa para a tradução: o que um 404 significa NESTA rota,
// qual permissão a rota exige (vai na mensagem do 403) e o texto do "sem resposta".
export interface ComoTraduzir {
  quando404: 'CONFIGURACAO_INVALIDA' | ErroDeNegocio // rota sem recurso → configuração; com recurso → o erro dado
  permissao: string //                                  ex.: 'certificados:gerir'
  mensagemSemResposta?: string //                       padrão: "Sem resposta da NotaBig. Tente de novo em instantes."
}

// Traduz os desfechos COMUNS (tabela 4.2 da FIS-01). Todos com detalhes = null (api-contract §5).
// Os desfechos de recusa (RECUSADO_*, EM_ANDAMENTO) são traduzidos pela spec de cada rota.
export function traduzirErroDoProvedor(erro: ErroDoProvedor, como: ComoTraduzir): ErroDeNegocio {
  switch (erro.desfecho) {
    case 'CREDENCIAL_RECUSADA':
      // 403 = o token existe, mas não tem a permissão desta rota; 401 = o token foi recusado.
      return erro.statusHttp === 403
        ? new ErroDeNegocio('NOTABIG_SEM_PERMISSAO',
            `O token da plataforma não tem a permissão ${como.permissao} na NotaBig. Avise o suporte técnico.`, 'INDISPONIVEL')
        : new ErroDeNegocio('NOTABIG_CREDENCIAL_RECUSADA',
            'A plataforma não conseguiu se autenticar na NotaBig. Avise o suporte técnico.', 'INDISPONIVEL')
    case 'NAO_ENCONTRADO':
      return como.quando404 === 'CONFIGURACAO_INVALIDA'
        ? new ErroDeNegocio('NOTABIG_CONFIGURACAO_INVALIDA', 'A plataforma está sem acesso ao ambiente de teste da NotaBig.', 'INDISPONIVEL')
        : como.quando404
    case 'LIMITE_EXCEDIDO': {
      // Sem o cabeçalho Retry-After, não sabemos quanto esperar: "em instantes".
      const segundos = erro.segundosParaEsperar
      return new ErroDeNegocio('NOTABIG_LIMITE_DE_PEDIDOS',
        segundos === null ? 'Muitos pedidos à NotaBig. Tente de novo em instantes.' : `Muitos pedidos à NotaBig. Tente de novo em ${segundos} segundos.`,
        'LIMITE_EXCEDIDO')
    }
    case 'INCERTO':
      // "Resposta estranha" (veio 2xx, mas fora do formato) tem código próprio; o resto é "sem resposta".
      return erro.statusHttp !== null && erro.statusHttp < 300
        ? respostaInesperadaDaNotabig()
        : new ErroDeNegocio('NOTABIG_SEM_RESPOSTA', como.mensagemSemResposta ?? 'Sem resposta da NotaBig. Tente de novo em instantes.', 'INDISPONIVEL')
    default:
      // Um desfecho de recusa chegou aqui: a spec da rota esqueceu de tratar. É bug: vira 500 no filtro.
      throw new Error(`desfecho ${erro.desfecho} sem tradução nesta rota`)
  }
}

// 503: a NotaBig respondeu algo que esta rota não espera (formato estranho, ou um desfecho
// que não deveria acontecer aqui). Problema para o suporte técnico olhar.
export function respostaInesperadaDaNotabig(): ErroDeNegocio {
  return new ErroDeNegocio('NOTABIG_RESPOSTA_INESPERADA', 'A NotaBig respondeu num formato inesperado. Avise o suporte técnico.', 'INDISPONIVEL')
}

// ── Conferência e emissão (fiscal FIS-03 §4.2) ─────────────────────────────────

// 409: o valor é válido, só não está liberado nesta fase (regra de negócio, api-contract §5).
export function modeloNaoLiberado(): ErroDeNegocio {
  return new ErroDeNegocio('MODELO_NAO_LIBERADO', 'Esta plataforma só emite NF-e (modelo 55) por enquanto.', 'CONFLITO')
}

export function ambienteNaoLiberado(): ErroDeNegocio {
  return new ErroDeNegocio('AMBIENTE_NAO_LIBERADO', 'Esta plataforma só emite em homologação (ambiente 2) por enquanto.', 'CONFLITO')
}

// A NotaBig recusou a nota ANTES da Sefaz (422). A "camada" (que a infra guardou nos extras)
// escolhe o código; a lista de campos vai em "detalhes" (null quando a NotaBig não apontou nenhum).
export function notaRecusadaNaConferencia(erro: ErroDoProvedor): ErroDeNegocio {
  const detalhes = erro.camposRecusados.length > 0 ? erro.camposRecusados : null
  const camada = erro.extras.camada
  if (camada === 'conta')
    return new ErroDeNegocio('NOTA_RECUSADA_NA_CONTA', 'A conta da nota não confere com a da NotaBig.', 'ENTRADA_INVALIDA', detalhes)
  if (camada === 'regras')
    return new ErroDeNegocio('NOTA_RECUSADA_NAS_REGRAS', 'A nota não passou nas regras da Sefaz conferidas pela NotaBig.', 'ENTRADA_INVALIDA', detalhes)
  // Sem camada: a mensagem leva o texto da NotaBig (ex.: "dados inválidos").
  return new ErroDeNegocio('NOTA_RECUSADA_NA_CONFERENCIA', `A NotaBig recusou a nota: ${erro.message}`, 'ENTRADA_INVALIDA', detalhes)
}

// ── Certificado (fiscal FIS-02 §4.3) ─────────────────────────────────────────────

// A NotaBig recusou o certificado (senha errada, não é .pfx, CNPJ diferente, vencido, já
// cadastrado...). A mensagem é o TEXTO DA NOTABIG, sem tradução: ela ainda não manda um
// código por causa (N1). Os "errors" dela viram a lista de campos.
export function certificadoRecusado(erro: ErroDoProvedor): ErroDeNegocio {
  const detalhes = erro.camposRecusados.length > 0 ? erro.camposRecusados : null
  return new ErroDeNegocio('CERTIFICADO_RECUSADO', erro.message, 'ENTRADA_INVALIDA', detalhes)
}

export function certificadoNaoEncontrado(): ErroDeNegocio {
  return new ErroDeNegocio('CERTIFICADO_NAO_ENCONTRADO', 'Não há certificado ativo para este CNPJ.', 'NAO_ENCONTRADO')
}

// A mesma mensagem do schema da rota (FIS-02 §4.1), para quando o caso de uso confere o CNPJ de novo.
export const MENSAGEM_DO_CNPJ = 'O CNPJ deve ter 14 dígitos e ser enviado entre aspas.'

// 422 no formato do pipe Zod da plataforma (ENTRADA_INVALIDA com a lista de campos).
export function cnpjInvalido(): ErroDeNegocio {
  return new ErroDeNegocio('ENTRADA_INVALIDA', 'Alguns campos estão inválidos.', 'ENTRADA_INVALIDA', [{ campo: 'cnpj', mensagem: MENSAGEM_DO_CNPJ }])
}

// ── Emissão e consulta (fiscal FIS-04 §4.3) ──────────────────────────────────────
// 409 (CONFLITO) = o pedido está bem formado, mas o ESTADO impede; 422 = dados da nota recusados.

// O que a mensagem da Sefaz precisa: o código e o motivo (podem não vir).
type RespostaDaSefaz = { codigoSefaz: string | null; motivo: string | null }
const daSefaz = (nota: RespostaDaSefaz) => `código ${nota.codigoSefaz ?? 'não informado'}: ${nota.motivo ?? 'sem motivo informado'}`

// 422: corrigindo os dados e reenviando com a MESMA ref e o MESMO número, a nota pode ser autorizada.
export function notaRejeitadaPelaSefaz(nota: RespostaDaSefaz): ErroDeNegocio {
  return new ErroDeNegocio('NOTA_REJEITADA_PELA_SEFAZ',
    `A Sefaz rejeitou a nota (${daSefaz(nota)}). Corrija os dados e envie de novo com a mesma ref e o mesmo número.`, 'ENTRADA_INVALIDA')
}

// ── Rejeições da Sefaz que "queimam" o número (ajuste A2 de 2026-12-13) ───────────
// Na rejeição comum, corrigir os dados e reenviar com a MESMA ref e o MESMO número funciona.
// Em alguns códigos da Sefaz isso é mentira: o NÚMERO em si não pode mais ser usado. Esta
// tabela é o ÚNICO lugar que sabe quais são. Para tratar um código novo, acrescente uma
// linha (a chave é o código da Sefaz, em texto) e o teste dela; nada mais precisa mudar.
//   codigo     → o código de erro que a plataforma devolve (sempre 409: o estado impede, não os dados)
//   explicacao → por que o número não serve mais, em português simples
const REJEICOES_COM_NUMERO_QUEIMADO: Record<string, { codigo: 'NUMERO_JA_USADO' | 'NUMERO_INUTILIZADO'; explicacao: string }> = {
  '539': {
    codigo: 'NUMERO_JA_USADO',
    explicacao: 'este número já foi usado em outra nota, com outra chave de acesso',
  },
  '206': {
    codigo: 'NUMERO_INUTILIZADO',
    explicacao: 'este número já foi inutilizado na Sefaz (declarado como não usado) e não pode mais ser usado',
  },
  // Ponto em aberto (CHANGELOG, 2026-12-13): o código 204 (duplicidade com a MESMA chave) pode
  // pedir o mesmo tratamento. Não incluído de propósito: falta ver como a NotaBig o devolve.
}

// 409: a Sefaz rejeitou o NÚMERO da nota. A mensagem manda usar OUTRO número e uma ref NOVA
// (a plataforma recusa a mesma ref com outro número: REF_JA_USADA_COM_OUTRO_NUMERO) e avisa
// que a nota anterior ficou registrada como rejeitada (o registro continua REJEITADA).
function numeroQueimadoPelaSefaz(
  regra: { codigo: 'NUMERO_JA_USADO' | 'NUMERO_INUTILIZADO'; explicacao: string },
  nota: RespostaDaSefaz,
): ErroDeNegocio {
  return new ErroDeNegocio(regra.codigo,
    `A Sefaz rejeitou o número desta nota (${daSefaz(nota)}): ${regra.explicacao}. `
    + 'Envie a nota com OUTRO número e uma ref nova (a plataforma recusa a mesma ref com outro número: REF_JA_USADA_COM_OUTRO_NUMERO). '
    + 'A nota anterior ficou registrada como rejeitada.', 'CONFLITO')
}

// Porta de entrada da tradução de uma rejeição da Sefaz: se o código está na tabela acima, o
// número está queimado (409); senão é a rejeição comum (422), que se corrige com a mesma ref.
export function traduzirRejeicaoDaSefaz(nota: RespostaDaSefaz): ErroDeNegocio {
  const codigo = (nota.codigoSefaz ?? '').trim()
  // hasOwn: só vale uma linha da tabela (um texto como "constructor" não pode achar nada herdado do objeto).
  const regra = Object.hasOwn(REJEICOES_COM_NUMERO_QUEIMADO, codigo) ? REJEICOES_COM_NUMERO_QUEIMADO[codigo] : undefined
  return regra ? numeroQueimadoPelaSefaz(regra, nota) : notaRejeitadaPelaSefaz(nota)
}

// 409: nota denegada não volta; o número fica gasto.
export function notaDenegadaPelaSefaz(nota: RespostaDaSefaz): ErroDeNegocio {
  return new ErroDeNegocio('NOTA_DENEGADA_PELA_SEFAZ',
    `A Sefaz denegou a nota (${daSefaz(nota)}). Este número não pode ser usado de novo.`, 'CONFLITO')
}

// 409 com o texto da NotaBig (ela não manda código por causa: N1).
export function numeroJaUsado(mensagemDaNotabig: string): ErroDeNegocio {
  return new ErroDeNegocio('NUMERO_JA_USADO', mensagemDaNotabig, 'CONFLITO')
}

export function emitenteSemCertificado(): ErroDeNegocio {
  return new ErroDeNegocio('EMITENTE_SEM_CERTIFICADO',
    'O CNPJ emitente não tem certificado ativo na NotaBig. Envie o certificado (POST /v2/fiscal/certificados) e tente de novo.', 'CONFLITO')
}

// A própria NotaBig recusou o ambiente (ex.: produção ainda não liberada para o CNPJ): o texto é o dela.
export function ambienteNaoLiberadoPelaNotabig(mensagemDaNotabig: string): ErroDeNegocio {
  return new ErroDeNegocio('AMBIENTE_NAO_LIBERADO', mensagemDaNotabig, 'CONFLITO')
}

// 409: a mesma ref está sendo emitida agora (na NotaBig ou por outra chamada nossa).
export function refEmProcessamento(): ErroDeNegocio {
  return new ErroDeNegocio('REF_EM_PROCESSAMENTO', 'Esta nota está sendo emitida agora. Repita em alguns segundos.', 'CONFLITO')
}

// 409: a ref já existe no nosso registro com outros valores (a ref é a identidade da nota).
export function refJaUsadaComOutroNumero(registro: { ref: string; numero: number; serie: number; modelo: number; ambiente: number }): ErroDeNegocio {
  return new ErroDeNegocio('REF_JA_USADA_COM_OUTRO_NUMERO',
    `A ref ${registro.ref} já foi usada com o número ${registro.numero}, série ${registro.serie}, modelo ${registro.modelo}, ambiente ${registro.ambiente}. Use outra ref ou os mesmos valores.`,
    'CONFLITO')
}

export function notaNaoEncontrada(): ErroDeNegocio {
  return new ErroDeNegocio('NOTA_NAO_ENCONTRADA', 'Não há nota com esta ref para este CNPJ.', 'NAO_ENCONTRADO')
}

// ── Arquivos da nota: XML e PDF (fiscal FIS-06 §4.3) ─────────────────────────────

// Onde o admin consulta a situação da nota (a ref vai codificada porque fica no caminho da URL).
const consultaDaNota = (ref: string, cnpj: string) => `GET /v2/fiscal/nfe/${encodeURIComponent(ref)}?cnpj=${cnpj}`

// 409: a NotaBig não tem o XML autorizado desta nota (ela está processando, foi rejeitada ou denegada).
export function notaSemArquivoAutorizado(ref: string, cnpj: string): ErroDeNegocio {
  return new ErroDeNegocio('NOTA_SEM_ARQUIVO_AUTORIZADO',
    'Esta nota ainda não tem XML autorizado (ela está processando, foi rejeitada ou denegada). '
    + `Consulte a situação em ${consultaDaNota(ref, cnpj)}.`, 'CONFLITO')
}

// 409: o evento existe, mas a Sefaz não devolveu o comprovante dele (sem comprovante, não há arquivo).
export function eventoSemComprovante(): ErroDeNegocio {
  return new ErroDeNegocio('EVENTO_SEM_COMPROVANTE',
    'A Sefaz não devolveu o comprovante deste evento, então o arquivo não existe. Avise o suporte técnico.', 'CONFLITO')
}

// 404 do XML do cancelamento: a nota não existe ou não foi cancelada.
export function cancelamentoNaoEncontrado(): ErroDeNegocio {
  return new ErroDeNegocio('CANCELAMENTO_NAO_ENCONTRADO', 'Esta nota não existe ou não foi cancelada.', 'NAO_ENCONTRADO')
}

// 404 dos arquivos da carta: a nota não existe ou não tem a carta com esta sequência.
export function cartaNaoEncontrada(sequencia: number): ErroDeNegocio {
  return new ErroDeNegocio('CARTA_NAO_ENCONTRADA',
    `Esta nota não existe ou não tem a carta de correção de sequência ${sequencia}.`, 'NAO_ENCONTRADO')
}

// 503 com código próprio (D-7): o arquivo guardado na NotaBig falhou na conferência de integridade
// (sha256). "Tente de novo" não resolve; o caso precisa chegar ao suporte da NotaBig.
export function arquivoCorrompidoNaNotabig(): ErroDeNegocio {
  return new ErroDeNegocio('NOTABIG_ARQUIVO_CORROMPIDO',
    'O arquivo guardado na NotaBig não passou na conferência de integridade. Avise o suporte técnico; repetir o pedido não resolve.',
    'INDISPONIVEL')
}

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

// Nome de cada ambiente, para as mensagens (1 = nota de verdade, 2 = teste).
const NOME_DO_AMBIENTE: Record<number, string> = { 1: 'produção', 2: 'homologação' }

// 409 do ambiente não liberado. Sem argumentos (ou com só a homologação liberada) a frase é a de
// sempre; com outra lista (ex.: só produção, FIS-11) a frase diz o que está liberado. O código não muda.
export function ambienteNaoLiberado(pedido?: number, liberados?: readonly number[]): ErroDeNegocio {
  const soHomologacao = liberados === undefined || (liberados.length === 1 && liberados[0] === 2)
  const mensagem = soHomologacao || pedido === undefined
    ? 'Esta plataforma só emite em homologação (ambiente 2) por enquanto.'
    // Ex.: "Esta plataforma não emite no ambiente 2 (homologação) agora. Ambientes liberados: 1 (produção)."
    : `Esta plataforma não emite no ambiente ${pedido} (${NOME_DO_AMBIENTE[pedido] ?? 'desconhecido'}) agora. Ambientes liberados: ${liberados!.map(a => `${a} (${NOME_DO_AMBIENTE[a]})`).join(', ')}.`
  return new ErroDeNegocio('AMBIENTE_NAO_LIBERADO', mensagem, 'CONFLITO')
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

// Os códigos da tabela acima (FIS-07 §6.1.5: um número rejeitado com eles está queimado, não é buraco).
export const CODIGOS_QUE_QUEIMAM_O_NUMERO: readonly string[] = Object.keys(REJEICOES_COM_NUMERO_QUEIMADO)

// 409: a Sefaz rejeitou o NÚMERO da nota. A mensagem manda usar OUTRO número e uma ref NOVA
// (a plataforma recusa a mesma ref com outro número: REF_JA_USADA_COM_OUTRO_NUMERO) e avisa
// que a nota anterior ficou registrada como rejeitada (o registro continua REJEITADA).
function numeroQueimadoPelaSefaz(
  regra: { codigo: 'NUMERO_JA_USADO' | 'NUMERO_INUTILIZADO'; explicacao: string },
  nota: RespostaDaSefaz,
): ErroDeNegocio {
  return new ErroDeNegocio(regra.codigo,
    `A Sefaz rejeitou o número desta nota (${daSefaz(nota)}): ${regra.explicacao}. `
    // FIS-07 §8: com a numeração da plataforma, a nota também pode ir SEM o campo numero.
    + 'Envie a nota com uma ref nova e OUTRO número (ou sem o campo numero, para a plataforma escolher o próximo); '
    + 'a plataforma recusa a mesma ref com outro número: REF_JA_USADA_COM_OUTRO_NUMERO. '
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

// ── Eventos da nota: cancelamento e carta de correção (fiscal FIS-05 §4.3) ───────
// 409 (CONFLITO) quando o ESTADO da nota impede; 422 quando a recusa se resolve mudando o texto.

// O tipo do evento, repetido aqui (o domínio de erros não importa o de eventos, para não criar ciclo).
type TipoDoEvento = 'CANCELAMENTO' | 'CARTA_DE_CORRECAO'

// 409: o prazo de cancelamento acabou (a Sefaz recusou com o código 501, ou a NotaBig respondeu
// o status HTTP 501). A plataforma NUNCA responde 501 (D-7): o legado usa o 501 para outro assunto.
// "sefaz" null = veio o HTTP 501 (sem código nem motivo da Sefaz).
export function prazoDeCancelamentoEncerrado(sefaz: RespostaDaSefaz | null): ErroDeNegocio {
  const detalhe = sefaz === null ? '' : ` (código 501: ${sefaz.motivo ?? 'sem motivo informado'})`
  return new ErroDeNegocio('PRAZO_DE_CANCELAMENTO_ENCERRADO',
    `A Sefaz recusou o cancelamento: o prazo para cancelar esta nota acabou${detalhe}. A nota continua autorizada.`, 'CONFLITO')
}

// 422: a Sefaz recusou o cancelamento por outro motivo.
export function cancelamentoRecusadoPelaSefaz(sefaz: RespostaDaSefaz): ErroDeNegocio {
  return new ErroDeNegocio('CANCELAMENTO_RECUSADO_PELA_SEFAZ',
    `A Sefaz recusou o cancelamento (${daSefaz(sefaz)}). A nota continua autorizada.`, 'ENTRADA_INVALIDA')
}

// 422: a Sefaz recusou a carta (a sequência não é gasta, diz o OpenAPI da NotaBig).
export function cartaRecusadaPelaSefaz(sefaz: RespostaDaSefaz): ErroDeNegocio {
  return new ErroDeNegocio('CARTA_RECUSADA_PELA_SEFAZ',
    `A Sefaz recusou a carta de correção (${daSefaz(sefaz)}). Corrija o texto e envie de novo.`, 'ENTRADA_INVALIDA')
}

// 409: o cupom (NFC-e, modelo 65) não aceita carta de correção (código 784 da Sefaz).
export function cartaNaoPermitidaNoCupom(): ErroDeNegocio {
  return new ErroDeNegocio('CARTA_NAO_PERMITIDA_NO_CUPOM',
    'A carta de correção só vale para NF-e (modelo 55). Para corrigir um cupom (NFC-e), cancele e emita outro.', 'CONFLITO')
}

// 409: a Sefaz aceita no máximo 20 cartas por nota.
export function limiteDeCartasAtingido(): ErroDeNegocio {
  return new ErroDeNegocio('LIMITE_DE_CARTAS_ATINGIDO', 'Esta nota já tem 20 cartas de correção, o limite da Sefaz.', 'CONFLITO')
}

// 409: a carta anterior ficou sem resposta confiável e esta tem OUTRO texto (FIS-05 D-4).
// Mandar as duas "no escuro" deixaria incerto qual carta ficou valendo.
export function cartaAnteriorSemResposta(): ErroDeNegocio {
  return new ErroDeNegocio('CARTA_ANTERIOR_SEM_RESPOSTA',
    'A carta de correção anterior desta nota ficou sem resposta confiável da NotaBig. Repita o pedido com o MESMO texto da carta '
    + 'anterior para confirmar o resultado; depois, envie a nova carta com todas as correções (a carta mais recente substitui as anteriores).',
    'CONFLITO')
}

// 409: só nota autorizada pode ser cancelada ou corrigida.
export function notaNaoAutorizada(ref: string, cnpj: string): ErroDeNegocio {
  return new ErroDeNegocio('NOTA_NAO_AUTORIZADA',
    `Só dá para cancelar ou corrigir uma nota autorizada. Consulte a situação em ${consultaDaNota(ref, cnpj)}.`, 'CONFLITO')
}

// 422: a NotaBig recusou o pedido por um motivo que a plataforma não reconhece pelo texto.
// A mensagem leva o texto dela, e os "errors" (se vierem) vão em detalhes.
export function eventoRecusadoPelaNotabig(erro: ErroDoProvedor): ErroDeNegocio {
  const detalhes = erro.camposRecusados.length > 0 ? erro.camposRecusados : null
  return new ErroDeNegocio('EVENTO_RECUSADO_PELA_NOTABIG', `A NotaBig recusou o pedido: ${erro.message}`, 'ENTRADA_INVALIDA', detalhes)
}

// 409: outra chamada criou o mesmo evento neste instante (unicidade no banco); esta não chamou a NotaBig.
export function eventoEmProcessamento(): ErroDeNegocio {
  return new ErroDeNegocio('EVENTO_EM_PROCESSAMENTO',
    'Outro pedido deste evento para esta nota está sendo processado agora. Repita em alguns segundos.', 'CONFLITO')
}

// Códigos da Sefaz que, num EVENTO, têm tradução própria. Para tratar um código novo,
// acrescente uma linha e o teste dela. O resto vira a recusa comum do evento (422).
const REJEICOES_DE_EVENTO: Record<string, { tipo: TipoDoEvento; traduzir: (sefaz: RespostaDaSefaz) => ErroDeNegocio }> = {
  '501': { tipo: 'CANCELAMENTO', traduzir: sefaz => prazoDeCancelamentoEncerrado(sefaz) }, // cancelamento fora do prazo
  '784': { tipo: 'CARTA_DE_CORRECAO', traduzir: () => cartaNaoPermitidaNoCupom() }, //          NFC-e não aceita carta
}

// Porta de entrada da recusa da Sefaz num evento: 409 quando a tabela conhece o código
// (e ele vale para este tipo de evento); 422 comum nos outros casos.
export function traduzirRecusaDoEvento(tipo: TipoDoEvento, sefaz: RespostaDaSefaz): ErroDeNegocio {
  const codigo = (sefaz.codigoSefaz ?? '').trim()
  // hasOwn: só vale uma linha da tabela (um texto como "constructor" não acha nada herdado do objeto).
  const regra = Object.hasOwn(REJEICOES_DE_EVENTO, codigo) ? REJEICOES_DE_EVENTO[codigo] : undefined
  if (regra && regra.tipo === tipo) return regra.traduzir(sefaz)
  return tipo === 'CANCELAMENTO' ? cancelamentoRecusadoPelaSefaz(sefaz) : cartaRecusadaPelaSefaz(sefaz)
}

// ── Inutilização de números (fiscal FIS-07 §4.5, parte b) ─────────────────────────

// Uma lista de números para a mensagem: até 20, e "e mais N" no fim.
function listaDeNumeros(numeros: readonly number[]): string {
  const primeiros = numeros.slice(0, 20).join(', ')
  return numeros.length > 20 ? `${primeiros} e mais ${numeros.length - 20}` : primeiros
}

// 409: números da faixa que já viraram nota (ou podem ter virado). A lista vai na MENSAGEM (e não
// em "detalhes", que é só para campos: api-contract §5, DV-52).
export function faixaComNotaEmitida(numeros: readonly number[]): ErroDeNegocio {
  return new ErroDeNegocio('FAIXA_COM_NOTA_EMITIDA',
    `Os números ${listaDeNumeros(numeros)} desta faixa já viraram nota (ou podem ter virado) e não podem ser inutilizados. `
    + 'Peça a inutilização sem esses números.', 'CONFLITO')
}

// 409: há um pedido nosso desta série que cruza a faixa e ainda não terminou (ou uma corrida).
export function inutilizacaoEmProcessamento(): ErroDeNegocio {
  return new ErroDeNegocio('INUTILIZACAO_EM_PROCESSAMENTO',
    'Há um pedido de inutilização desta série que cruza esta faixa e ainda não terminou. Repita aquele pedido (mesma faixa) antes.', 'CONFLITO')
}

// 409: parte da faixa já foi inutilizada. Local (com os números) ou dito pela Sefaz (código 256).
export function faixaJaInutilizadaEmParte(origem: { inicio: number; fim: number } | RespostaDaSefaz): ErroDeNegocio {
  const mensagem = 'inicio' in origem
    ? `Os números ${origem.inicio} a ${origem.fim} desta série já foram inutilizados. Peça só os números que faltam.`
    : `A Sefaz diz que uma parte desta faixa já está inutilizada (código 256: ${origem.motivo ?? 'sem motivo informado'}). Peça só os números que faltam.`
  return new ErroDeNegocio('FAIXA_JA_INUTILIZADA_EM_PARTE', mensagem, 'CONFLITO')
}

// 422: a Sefaz recusou a inutilização por outro motivo.
export function inutilizacaoRecusadaPelaSefaz(sefaz: RespostaDaSefaz): ErroDeNegocio {
  return new ErroDeNegocio('INUTILIZACAO_RECUSADA_PELA_SEFAZ', `A Sefaz recusou a inutilização (${daSefaz(sefaz)}).`, 'ENTRADA_INVALIDA')
}

// 422: a NotaBig recusou por um motivo que a plataforma não reconhece pelo texto ("errors" em detalhes).
export function inutilizacaoRecusadaPelaNotabig(erro: ErroDoProvedor): ErroDeNegocio {
  const detalhes = erro.camposRecusados.length > 0 ? erro.camposRecusados : null
  return new ErroDeNegocio('INUTILIZACAO_RECUSADA_PELA_NOTABIG', `A NotaBig recusou a inutilização: ${erro.message}`, 'ENTRADA_INVALIDA', detalhes)
}

// 422 no formato do pipe para o "ano" acima do atual (o caso de uso confere com o relógio).
export function anoInvalido(mensagem: string): ErroDeNegocio {
  return new ErroDeNegocio('ENTRADA_INVALIDA', 'Alguns campos estão inválidos.', 'ENTRADA_INVALIDA', [{ campo: 'ano', mensagem }])
}

// Códigos da Sefaz que, na INUTILIZAÇÃO, têm tradução própria (premissa DV-53, D-10). Para tratar
// um código novo, acrescente uma linha e o teste dela.
//   JA_INUTILIZADA → a faixa está inutilizada de fato: é SUCESSO (200, jaEstavaInutilizada: true)
//   EM_PARTE       → uma parte já estava: 409 FAIXA_JA_INUTILIZADA_EM_PARTE
const REJEICOES_DA_INUTILIZACAO: Record<string, 'JA_INUTILIZADA' | 'EM_PARTE'> = {
  '563': 'JA_INUTILIZADA', // já existe pedido de inutilização com a mesma faixa
  '206': 'JA_INUTILIZADA', // NF-e já está inutilizada na base da Sefaz
  '256': 'EM_PARTE', //       uma parte da faixa já está inutilizada
}

// O que fazer com a recusa da Sefaz numa inutilização: "JA_INUTILIZADA" (sucesso) ou o erro a lançar.
export function traduzirRecusaDaInutilizacao(sefaz: RespostaDaSefaz): 'JA_INUTILIZADA' | ErroDeNegocio {
  const codigo = (sefaz.codigoSefaz ?? '').trim()
  const regra = Object.hasOwn(REJEICOES_DA_INUTILIZACAO, codigo) ? REJEICOES_DA_INUTILIZACAO[codigo] : undefined
  if (regra === 'JA_INUTILIZADA') return 'JA_INUTILIZADA'
  if (regra === 'EM_PARTE') return faixaJaInutilizadaEmParte(sefaz)
  return inutilizacaoRecusadaPelaSefaz(sefaz)
}

// ── Numeração (fiscal FIS-07 §4.5, parte a) ───────────────────────────────────────

// A série que a mensagem descreve.
type SerieDoErro = { cnpj: string; ambiente: number; modelo: number; serie: number }

// 409 na emissão (sem número e sem contador) e 404 no GET da numeração: o contador não foi semeado.
export function numeracaoNaoIniciada(s: SerieDoErro, tipo: 'CONFLITO' | 'NAO_ENCONTRADO'): ErroDeNegocio {
  return new ErroDeNegocio('NUMERACAO_NAO_INICIADA',
    `A numeração da série ${s.serie} (modelo ${s.modelo}, ambiente ${s.ambiente}) deste CNPJ ainda não foi iniciada. `
    + `Defina o próximo número com PUT /v2/fiscal/numeracao/${s.cnpj} ou informe o campo numero.`, tipo)
}

// 409: o número informado (abaixo do próximo) já foi dado a outra nota ou está numa faixa inutilizada.
// O código já existia (a rejeição 539 da Sefaz); esta mensagem é a da conferência LOCAL.
export function numeroOcupado(numero: number, serie: number, refQueUsa: string | null): ErroDeNegocio {
  const quem = refQueUsa === null ? 'já foi dado a outra nota ou está numa faixa inutilizada' : `já foi dado a outra nota (ref ${refQueUsa}) ou está numa faixa inutilizada`
  return new ErroDeNegocio('NUMERO_JA_USADO',
    `O número ${numero} da série ${serie} ${quem}. Envie sem o campo numero para usar o próximo.`, 'CONFLITO')
}

// 409: o contador passou do último número que a Sefaz aceita.
export function numeracaoEsgotada(serie: number): ErroDeNegocio {
  return new ErroDeNegocio('NUMERACAO_ESGOTADA', `A série ${serie} chegou ao último número permitido. Use outra série.`, 'CONFLITO')
}

// 409: o PUT tentou voltar o contador.
export function numeracaoNaoVolta(atual: number): ErroDeNegocio {
  return new ErroDeNegocio('NUMERACAO_NAO_VOLTA',
    `O próximo número desta série já é ${atual}. A numeração não volta para trás: números já dados podem ter virado nota. `
    + 'Para usar um número sem nota, informe-o no campo numero da emissão.', 'CONFLITO')
}

// ── Interface do ERP: licença e emitente (fiscal FIS-09 §4.3) ───────────────────────

// 401: a máquina do token foi revogada (servidor antigo depois de uma troca). Mesmo código e
// mesmo texto do backup: o ERP trata os dois do mesmo jeito (a regra é copiada, ver D-6).
export function maquinaRevogadaNoToken(): ErroDeNegocio {
  return new ErroDeNegocio('LICENCA_HWID_REVOGADO', 'Esta máquina não é mais o servidor desta licença.', 'NAO_AUTENTICADO')
}

// 404: o token trouxe uma licença que não existe na base.
export function licencaFiscalNaoEncontrada(): ErroDeNegocio {
  return new ErroDeNegocio('FISCAL_LICENCA_NAO_ENCONTRADA', 'Licença não encontrada.', 'NAO_ENCONTRADO')
}

// 403: o corpo falou de outro CNPJ que não o da licença. A mensagem NÃO repete o CNPJ da ficha:
// quem errou (ou tentou) não descobre o CNPJ de uma empresa por aqui.
export function cnpjDiferenteDaLicenca(): ErroDeNegocio {
  return new ErroDeNegocio('CNPJ_DIFERENTE_DA_LICENCA', 'O CNPJ informado não é o da empresa cadastrada nesta licença.', 'PROIBIDO')
}

// 409: o corpo pediu um ambiente que não é o da ficha da empresa (ex.: produção numa ficha de homologação).
export function ambienteDiferenteDaFicha(): ErroDeNegocio {
  return new ErroDeNegocio('AMBIENTE_DIFERENTE_DA_FICHA', 'O ambiente informado não é o ambiente cadastrado para a empresa desta licença.', 'CONFLITO')
}

// ── Ponte das rotas antigas do ERP (fiscal FIS-13) ────────────────────────────────

// 409: a chave de idempotência do ERP já foi usada para OUTRA operação (ou outra ref). Repetir a chave
// devolveria o resultado da operação errada. O texto é o do legado (o ERP o mostra).
export function chaveDeIdempotenciaJaUsada(): ErroDeNegocio {
  return new ErroDeNegocio('CHAVE_DE_IDEMPOTENCIA_JA_USADA',
    'Esta chave de idempotência já foi usada para outra operação. Gere uma chave nova — repetir a anterior devolveria o resultado da operação errada.', 'CONFLITO')
}

// 409: a mesma venda (mesmo conteúdo) já virou nota há pouco, com outra ref. "refAnterior" vai em detalhes.
export function notaDuplicadaSuspeita(refAnterior: string, minutos: number): ErroDeNegocio {
  return new ErroDeNegocio('NOTA_DUPLICADA_SUSPEITA',
    `Esta nota é igual à ref "${refAnterior}", autorizada há ${minutos} min. Nada foi emitido. Se for mesmo uma venda nova, confirme e envie de novo.`,
    'CONFLITO', { refAnterior })
}

// 409: o CNPJ já está ligado a OUTRO cliente (ativação).
export function cnpjDeOutroCliente(): ErroDeNegocio {
  return new ErroDeNegocio('CNPJ_DE_OUTRO_CLIENTE', 'Este CNPJ já está configurado para outro cliente. Fale com o suporte StartBig.', 'CONFLITO')
}

// 422: a ficha da licença é de um CNPJ e o ERP mandou outro (ativação).
export function cnpjDivergenteNaAtivacao(): ErroDeNegocio {
  return new ErroDeNegocio('CNPJ_DIVERGENTE',
    'O CNPJ em Dados da Empresa é diferente do cadastrado para esta licença. Fale com o suporte StartBig.', 'ENTRADA_INVALIDA')
}

// 422: a emissora (NotaBig) recusou o certificado enviado na ativação. A mensagem é o texto dela.
export function emissoraRecusou(motivo: string): ErroDeNegocio {
  return new ErroDeNegocio('EMISSORA_RECUSOU', `A emissora recusou o cadastro${motivo ? `: ${motivo}` : '.'}`, 'ENTRADA_INVALIDA')
}

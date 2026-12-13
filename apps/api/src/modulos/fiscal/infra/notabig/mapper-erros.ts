// ============================================================================
// Tradução das respostas de ERRO (4xx) da NotaBig para o ErroDoProvedor do
// domínio (fiscal FIS-01 §6.5; FIS-03 e FIS-04 acrescentam a leitura do 422).
//
// Único lugar que lê os campos de erro da NotaBig ("message", "errors"...).
// Nunca copia o corpo inteiro para o erro: só a mensagem, os campos recusados
// e os "extras" que cada spec pede. Assim nenhum dado do pedido (certificado,
// senha, destinatário) vaza para o log ou para a resposta por engano.
// ============================================================================
import { ErroDoProvedor, type CampoRecusado, type DesfechoDoErro } from '../../dominio/erros'
import type { RespostaDaNotabig } from './cliente-http'
import { lerNota } from './mapper-resposta'

// Classificação PELO STATUS HTTP (tabela da §6.5). O 422 é refinado pelas specs seguintes
// (pela "camada" e pelo texto); nesta parte comum ele é uma recusa antes da Sefaz (D-10).
export function desfechoPeloStatus(status: number): DesfechoDoErro {
  if (status === 401 || status === 403) return 'CREDENCIAL_RECUSADA'
  if (status === 404) return 'NAO_ENCONTRADO'
  if (status === 409) return 'EM_ANDAMENTO'
  if (status === 422) return 'RECUSADO_ANTES_DA_SEFAZ'
  if (status === 429) return 'LIMITE_EXCEDIDO'
  // Outro 4xx (400, 405, 413...) não deveria acontecer: tratamos como "não sabemos o que houve".
  return 'INCERTO'
}

// "É um objeto comum?" (e não texto, número, lista ou null). Ajuda a ler o corpo com segurança.
function ehObjeto(valor: unknown): valor is Record<string, unknown> {
  return typeof valor === 'object' && valor !== null && !Array.isArray(valor)
}

// O texto de "message" do corpo, ou "sem mensagem" quando não há um texto lá.
export function mensagemDoCorpo(corpo: unknown): string {
  return ehObjeto(corpo) && typeof corpo.message === 'string' ? corpo.message : 'sem mensagem'
}

// "errors" da NotaBig ({ "<campo>": ["mensagem 1", "mensagem 2"] }) → um item por mensagem,
// na ordem recebida. O campo fica com o caminho da NotaBig (ex.: items.0.ncm), que é o
// mesmo caminho do corpo que o admin enviou.
export function camposDeErrors(corpo: unknown): CampoRecusado[] {
  if (!ehObjeto(corpo) || !ehObjeto(corpo.errors)) return []
  const campos: CampoRecusado[] = []
  for (const [campo, mensagens] of Object.entries(corpo.errors)) {
    // Aceita tanto a lista de mensagens quanto uma mensagem solta; ignora o que não é texto.
    for (const mensagem of Array.isArray(mensagens) ? mensagens : [mensagens])
      if (typeof mensagem === 'string') campos.push({ campo, mensagem })
  }
  return campos
}

// O primeiro valor que for texto entre as chaves dadas (ex.: campo, caminho ou path).
function primeiroTexto(item: Record<string, unknown>, chaves: string[]): string | null {
  for (const chave of chaves) if (typeof item[chave] === 'string' && item[chave] !== '') return item[chave] as string
  return null
}

// Um item de "divergencias" (camada conta) ou "problemas" (camada regras) → { campo, mensagem }
// (fiscal FIS-03 §4.3). O formato interno desses itens NÃO está no plano 09: esta regra é
// premissa (DV-34), a conferir no OpenAPI da NotaBig e no teste real. Se mudar, muda só aqui.
function campoDoItem(item: unknown, mensagemPadrao: string): CampoRecusado {
  const objeto = ehObjeto(item) ? item : {}
  const campo = primeiroTexto(objeto, ['campo', 'caminho', 'path']) ?? 'nota'
  let mensagem = primeiroTexto(objeto, ['mensagem', 'message', 'descricao', 'motivo']) ?? mensagemPadrao
  // Valor que a NotaBig calculou × o que veio na nota, quando ela manda os dois.
  const esperado = objeto.esperado ?? objeto.calculado
  if (esperado !== undefined && objeto.informado !== undefined)
    mensagem += ` (esperado: ${String(esperado)}; informado: ${String(objeto.informado)})`
  return { campo, mensagem }
}

// Os itens de uma lista do corpo (divergencias ou problemas), cada um pela regra acima.
function camposDaLista(corpo: Record<string, unknown>, chave: string, mensagemPadrao: string): CampoRecusado[] {
  const lista = corpo[chave]
  return Array.isArray(lista) ? lista.map(item => campoDoItem(item, mensagemPadrao)) : []
}

// O 422 da NotaBig, classificado pela "camada" (fiscal FIS-03 §6.4):
// - conta: a conta da nota não fecha (refeita centavo a centavo);
// - regras: o XML não passou nas regras da Sefaz conferidas antes;
// - sefaz: a Sefaz rejeitou ou denegou (a FIS-04 trata);
// - sem camada: campo faltando ou inválido ("errors").
function erroDo422(resposta: RespostaDaNotabig, idDaRequisicao: string): ErroDoProvedor {
  const corpo = ehObjeto(resposta.corpo) ? resposta.corpo : {}
  const mensagem = mensagemDoCorpo(corpo)
  const errors = camposDeErrors(corpo)
  const novo = (desfecho: DesfechoDoErro, campos: CampoRecusado[], extras: Record<string, unknown>) =>
    new ErroDoProvedor(desfecho, mensagem, resposta.status, campos, extras, idDaRequisicao, resposta.segundosParaEsperar)

  if (corpo.camada === 'conta')
    return novo('RECUSADO_ANTES_DA_SEFAZ', [...errors, ...camposDaLista(corpo, 'divergencias', 'Divergência na conta da nota.')], { camada: 'conta' })
  if (corpo.camada === 'regras')
    return novo('RECUSADO_ANTES_DA_SEFAZ', [...errors, ...camposDaLista(corpo, 'problemas', 'Problema nas regras da Sefaz.')], { camada: 'regras' })
  if (corpo.camada === 'sefaz') {
    // A Sefaz rejeitou ou denegou: a nota vem junto. Premissa (DV-26/36): ela vem no campo
    // "nota" do corpo ou nos próprios campos do corpo. Sem nota legível → resposta inesperada.
    try {
      const nota = lerNota(resposta.status, ehObjeto(corpo.nota) ? corpo.nota : corpo, idDaRequisicao)
      return novo('RECUSADO_PELA_SEFAZ', [], { camada: 'sefaz', nota })
    } catch (erro) {
      if (erro instanceof ErroDoProvedor) return erro
      throw erro
    }
  }
  return novo('RECUSADO_ANTES_DA_SEFAZ', errors, { camada: null, ...motivoLocalPeloTexto(mensagem) })
}

// Tira acentos e maiúsculas: "Número já USADO" → "numero ja usado". "NFD" separa a letra
// do acento, e a expressão remove os acentos soltos.
function semAcento(texto: string): string {
  return texto.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()
}

// Os 422 "sem camada" que a emissão (FIS-04 §6.7) reconhece PELO TEXTO, porque a NotaBig ainda
// não manda um código por causa (N1). Os fragmentos são PREMISSA (DV-26): as frases exatas não
// estão no repositório. Se mudarem, ajuste SÓ esta tabela. Texto desconhecido não ganha motivoLocal
// e vira a recusa genérica (nada se perde: a mensagem da NotaBig vai junto).
const FRAGMENTOS: { todos: string[]; motivoLocal: string }[] = [
  { todos: ['numero', 'usad'], motivoLocal: 'NUMERO_JA_USADO' },
  { todos: ['certificado'], motivoLocal: 'EMITENTE_SEM_CERTIFICADO' },
  { todos: ['producao'], motivoLocal: 'AMBIENTE_NAO_LIBERADO' },
]

function motivoLocalPeloTexto(mensagem: string): { motivoLocal?: string } {
  const texto = semAcento(mensagem)
  const achado = FRAGMENTOS.find(fragmento => fragmento.todos.every(pedaco => texto.includes(pedaco)))
  return achado ? { motivoLocal: achado.motivoLocal } : {}
}

// Monta o ErroDoProvedor de uma resposta 4xx. O 422 é lido pela camada; o resto, pelo status.
export function erroDaNotabig(resposta: RespostaDaNotabig, idDaRequisicao: string): ErroDoProvedor {
  if (resposta.status === 422) return erroDo422(resposta, idDaRequisicao)
  return new ErroDoProvedor(
    desfechoPeloStatus(resposta.status),
    mensagemDoCorpo(resposta.corpo),
    resposta.status,
    camposDeErrors(resposta.corpo),
    {}, // fora do 422 não há extras
    idDaRequisicao,
    resposta.segundosParaEsperar,
  )
}

// O texto fala de "sha256"? (fiscal FIS-06 §6.5, premissa DV-46). É assim que reconhecemos o 500
// "XML guardado não confere com o sha256": a NotaBig ainda não manda um código para isso (N15).
// Sem acento e sem maiúsculas, e o hífen não importa ("SHA-256" também vale).
export function contemSha256(mensagem: string): boolean {
  return semAcento(mensagem).replace(/-/g, '').includes('sha256')
}

// ============================================================================
// Leitura das respostas 2xx da NotaBig (fiscal FIS-01 §6.6; FIS-02 a FIS-04
// acrescentam as suas).
//
// Confere com Zod o corpo que chegou, AINDA com os nomes da NotaBig
// (snake_case), e devolve o tipo da porta com os NOSSOS nomes (camelCase, PT-BR,
// regra api-contract §4). É o único lugar que conhece os nomes de resposta da
// NotaBig: se ela mudar um nome, só este arquivo muda.
// ============================================================================
import { z } from 'zod'
import { ErroDoProvedor } from '../../dominio/erros'
import type { IdentidadeDoToken } from '../../aplicacao/portas/consulta-do-token'
import type { CertificadoAtivo } from '../../aplicacao/portas/cofre-de-certificados'
import type { Conferencia, EventoDoProvedor, NotaCancelada, NotaCorrigida, NotaDoProvedor } from '../../aplicacao/portas/emissor-fiscal'

// O formato mínimo que esperamos do GET /eu, nos nomes DA NOTABIG.
// "looseObject" aceita campos novos da NotaBig sem falhar; eles só não chegam à nossa resposta.
const respostaDoEu = z.looseObject({
  id: z.number().int(),
  nome: z.string(),
  permissoes: z.array(z.string()), //                  TODAS, na ordem da NotaBig
  token_vence_em: z.iso.datetime({ offset: true }), // data e hora ISO 8601 COM fuso
})

// Resposta fora do formato → INCERTO, que vira 503 NOTABIG_RESPOSTA_INESPERADA.
// A mensagem leva só os CAMINHOS dos campos que falharam, nunca os valores recebidos.
export function respostaForaDoFormato(erro: z.ZodError, status: number, id: string): ErroDoProvedor {
  const caminhos = erro.issues.map(problema => problema.path.join('.') || '(corpo)')
  return new ErroDoProvedor('INCERTO', `resposta fora do formato: ${[...new Set(caminhos)].join(', ')}`, status, [], {}, id)
}

// GET /eu: lê a resposta da NotaBig e devolve no NOSSO formato.
export function lerIdentidadeDoToken(status: number, corpo: unknown, id: string): IdentidadeDoToken {
  const lido = respostaDoEu.safeParse(corpo)
  if (!lido.success) throw respostaForaDoFormato(lido.error, status, id)
  // Tradução campo a campo: snake_case da NotaBig → camelCase nosso. Campo extra fica de fora.
  return { id: lido.data.id, nome: lido.data.nome, permissoes: lido.data.permissoes, tokenVenceEm: lido.data.token_vence_em }
}

// "valor_total" → "valorTotal": cada "_x" vira "X".
function paraCamelCase(chave: string): string {
  return chave.replace(/_([a-zA-Z0-9])/g, (_trecho, letra: string) => letra.toUpperCase())
}

// Conversão GENÉRICA, para as estruturas que a NotaBig devolve sem formato fechado
// (ex.: os "itens" e "totais" da conferência, FIS-03). Troca recursivamente as CHAVES
// dos objetos; os VALORES (textos, números) não mudam.
export function chavesEmCamelCase(valor: unknown): unknown {
  if (Array.isArray(valor)) return valor.map(chavesEmCamelCase)
  if (typeof valor === 'object' && valor !== null)
    return Object.fromEntries(Object.entries(valor).map(([chave, dentro]) => [paraCamelCase(chave), chavesEmCamelCase(dentro)]))
  return valor
}

// ── Conferência (fiscal FIS-03 §6.4) ─────────────────────────────────────────────

// O mínimo que esperamos da conferência, nos nomes da NotaBig.
const respostaDaConferencia = z.looseObject({
  confere: z.boolean(),
  modelo: z.number().int(),
  chave: z.string(),
  xml: z.string(),
  // "itens": o OpenAPI oficial da NotaBig diz que é um INTEIRO (quantidade de itens), mas a resposta
  // real já veio como LISTA. Aceitamos os dois formatos (DV-37); ausente vira lista vazia.
  itens: z.union([z.array(z.unknown()), z.number().int()]).default([]),
  totais: z.record(z.string(), z.unknown()).default({}), //  ausente vira objeto vazio
})

// POST /nfe/conferir: lê a resposta e devolve no NOSSO formato.
export function lerConferencia(status: number, corpo: unknown, id: string): Conferencia {
  const lido = respostaDaConferencia.safeParse(corpo)
  if (!lido.success) throw respostaForaDoFormato(lido.error, status, id)
  const c = lido.data
  // "itens" e "totais" não têm formato fechado: só as CHAVES viram camelCase (FIS-01 §6.6).
  // Se a NotaBig mandou "itens" como número (só a quantidade), não há itens para repassar:
  // a resposta da plataforma continua tendo "itens" como lista, então devolvemos lista vazia (DV-37).
  return {
    confere: c.confere, modelo: c.modelo, chave: c.chave, xml: c.xml,
    itens: Array.isArray(c.itens) ? (chavesEmCamelCase(c.itens) as unknown[]) : [],
    totais: chavesEmCamelCase(c.totais) as Record<string, unknown>,
  }
}

// ── Certificado (fiscal FIS-02 §6.5) ─────────────────────────────────────────────

// O formato mínimo do certificado que a NotaBig devolve, nos nomes DELA.
const respostaDoCertificado = z.looseObject({
  cnpj: z.string(),
  titular: z.string(),
  numero_serie: z.string(),
  impressao_digital: z.string(),
  valido_de: z.iso.datetime({ offset: true }),
  valido_ate: z.iso.datetime({ offset: true }),
  vence_em_dias: z.number().int(),
})

// Tradução campo a campo. Só estes 7 campos saem daqui: se a NotaBig um dia devolver
// "certificado" ou "senha" por engano, eles ficam para trás.
export function lerCertificado(status: number, corpo: unknown, id: string): CertificadoAtivo {
  const lido = respostaDoCertificado.safeParse(corpo)
  if (!lido.success) throw respostaForaDoFormato(lido.error, status, id)
  const c = lido.data
  return {
    cnpj: c.cnpj, titular: c.titular, numeroSerie: c.numero_serie, impressaoDigital: c.impressao_digital,
    validoDe: c.valido_de, validoAte: c.valido_ate, venceEmDias: c.vence_em_dias,
  }
}

// ── Nota (fiscal FIS-04 §6.7) ────────────────────────────────────────────────────

// Situações DA NOTABIG (minúsculas) → as nossas (MAIÚSCULAS, padrão dos enums do projeto).
const SITUACOES = {
  processando: 'PROCESSANDO', autorizada: 'AUTORIZADA', rejeitada: 'REJEITADA', denegada: 'DENEGADA', cancelada: 'CANCELADA',
} as const

// O mínimo que esperamos da nota, nos nomes DA NOTABIG. Situação desconhecida = resposta inesperada.
const respostaDaNota = z.looseObject({
  ref: z.string(),
  situacao: z.enum(['processando', 'autorizada', 'rejeitada', 'denegada', 'cancelada']),
  codigo_sefaz: z.string().nullable().optional(),
  motivo: z.string().nullable().optional(),
  chave: z.string().nullable().optional(),
  serie: z.number().int(),
  numero: z.number().int(),
  protocolo: z.string().nullable().optional(),
  modelo: z.number().int(),
  ja_existia: z.boolean().optional(),
})

// Lê a nota e devolve no NOSSO formato: ausente vira null (api-contract §4); situação em MAIÚSCULAS.
export function lerNota(status: number, corpo: unknown, id: string): NotaDoProvedor {
  const lido = respostaDaNota.safeParse(corpo)
  if (!lido.success) throw respostaForaDoFormato(lido.error, status, id)
  const n = lido.data
  return {
    ref: n.ref, situacao: SITUACOES[n.situacao], codigoSefaz: n.codigo_sefaz ?? null, motivo: n.motivo ?? null,
    chave: n.chave ?? null, serie: n.serie, numero: n.numero, protocolo: n.protocolo ?? null, modelo: n.modelo,
    jaExistia: n.ja_existia ?? null,
  }
}

// ── Eventos da nota (fiscal FIS-05 §6.6) ─────────────────────────────────────────

// O "Evento" da NotaBig. Todos os campos podem faltar (o OpenAPI não marca nenhum como obrigatório).
const respostaDoEvento = z.looseObject({
  // Premissa DV-41: o schema Evento NÃO lista a sequência; lemos "sequencia" se a NotaBig mandar.
  // Se ela usar outro nome, muda SÓ esta linha (pergunta N12).
  sequencia: z.number().int().min(1).max(20).optional(),
  codigo_sefaz: z.string().nullable().optional(),
  motivo: z.string().nullable().optional(),
  protocolo: z.string().nullable().optional(),
})

// Ausente vira null (api-contract §4). A "justificativa" que a NotaBig devolve é ignorada de
// propósito: o admin acabou de mandá-la e ela pode ter dados de pessoas.
function lerEvento(evento: z.infer<typeof respostaDoEvento> | undefined): EventoDoProvedor {
  return {
    sequencia: evento?.sequencia ?? null,
    codigoSefaz: evento?.codigo_sefaz ?? null,
    motivo: evento?.motivo ?? null,
    protocolo: evento?.protocolo ?? null,
  }
}

// O que vem além da Nota em cada resposta de evento.
const extrasDoCancelamento = z.looseObject({ ja_estava_cancelada: z.boolean().optional(), cancelamento: respostaDoEvento.optional() })
const extrasDaCarta = z.looseObject({ carta_correcao: respostaDoEvento.optional() })

// 200 do cancelamento: a Nota (campos DA AUTORIZAÇÃO) + ja_estava_cancelada + cancelamento.
export function lerNotaCancelada(status: number, corpo: unknown, id: string): NotaCancelada {
  const nota = lerNota(status, corpo, id) // reaproveita a leitura da FIS-04 (lança INCERTO se fora do formato)
  const extra = extrasDoCancelamento.safeParse(corpo)
  if (!extra.success) throw respostaForaDoFormato(extra.error, status, id)
  return { nota, jaEstavaCancelada: extra.data.ja_estava_cancelada ?? false, cancelamento: lerEvento(extra.data.cancelamento) }
}

// 200 da carta: a Nota + carta_correcao.
export function lerNotaCorrigida(status: number, corpo: unknown, id: string): NotaCorrigida {
  const nota = lerNota(status, corpo, id)
  const extra = extrasDaCarta.safeParse(corpo)
  if (!extra.success) throw respostaForaDoFormato(extra.error, status, id)
  return { nota, carta: lerEvento(extra.data.carta_correcao) }
}

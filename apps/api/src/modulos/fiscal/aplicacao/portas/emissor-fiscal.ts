// ============================================================================
// Porta: o emissor fiscal (fiscal FIS-03 §6.2: conferir; FIS-04 §6.3: emitir e
// consultar; FIS-05 §6.3: cancelar e corrigir). É a ÚNICA porta de saída para a
// NotaBig na emissão e nos eventos da nota.
// ============================================================================
import type { Ambiente } from '../../dominio/ambiente'
import type { Modelo } from '../../dominio/tipo-documento'
import type { Contexto } from './consulta-do-token'

// O pedido de nota como a NotaBig recebe (entrada no formato DELA: snake_case).
// Só tipamos o que a plataforma confere; o resto passa adiante sem mexer.
// "[campo: string]: unknown" = "pode ter outros campos, de qualquer tipo".
export type PedidoDeNota = {
  ref?: string //  obrigatória na emissão, opcional na conferência
  ambiente: Ambiente
  modelo: Modelo
  numero?: number // FIS-07: opcional na EMISSÃO (sem ele, a plataforma aloca); obrigatório na conferência
  serie: number
  emitente: { cnpj: string; [campo: string]: unknown }
  [campo: string]: unknown
}

// O resultado da conferência, já nos NOSSOS nomes (a infra traduz).
export type Conferencia = {
  confere: boolean
  modelo: number
  chave: string //                   muda a cada chamada
  xml: string //                     nota SEM assinatura; nunca vai para o log
  itens: unknown[] //                estrutura da NotaBig com as chaves em camelCase
  totais: Record<string, unknown> // idem
}

// As situações que a NotaBig devolve, já nos NOSSOS nomes (maiúsculas; a infra traduz).
export type SituacaoNaNotabig = 'PROCESSANDO' | 'AUTORIZADA' | 'REJEITADA' | 'DENEGADA' | 'CANCELADA'

// A nota como a NotaBig descreve, já nos NOSSOS nomes (camelCase).
export type NotaDoProvedor = {
  ref: string
  situacao: SituacaoNaNotabig
  codigoSefaz: string | null
  motivo: string | null
  chave: string | null
  serie: number
  numero: number
  protocolo: string | null // nulo enquanto PROCESSANDO
  modelo: number
  jaExistia: boolean | null // só a emissão traz; é informação, não decide nada nosso
}

// ── Eventos da nota (FIS-05 §6.3) ──

// O evento como a NotaBig descreve, nos NOSSOS nomes (a infra traduz).
export type EventoDoProvedor = {
  sequencia: number | null //   só na carta, e só se a NotaBig mandar (DV-41)
  codigoSefaz: string | null
  motivo: string | null
  protocolo: string | null //   protocolo do EVENTO (não o da autorização)
}

// 200 do cancelamento: a nota (com codigoSefaz/motivo/protocolo DA AUTORIZAÇÃO) + o evento.
export type NotaCancelada = { nota: NotaDoProvedor; jaEstavaCancelada: boolean; cancelamento: EventoDoProvedor }
// 200 da carta: a nota + a carta.
export type NotaCorrigida = { nota: NotaDoProvedor; carta: EventoDoProvedor }

// ── Inutilização (FIS-07 §6.2.3) ──

// O pedido de inutilização nos NOSSOS nomes (a infra traduz para os da NotaBig: numero_inicial...).
export type PedidoDeInutilizacao = {
  cnpj: string
  uf: string
  ambiente: Ambiente
  modelo: Modelo
  serie: number
  numeroInicial: number
  numeroFinal: number
  ano: number //             sempre enviado (o caso de uso preenche o ano atual de São Paulo)
  justificativa: string //   vai só no corpo do pedido; nunca no log
}

// A inutilização como a NotaBig descreve, nos NOSSOS nomes.
export type InutilizacaoDoProvedor = {
  cnpj: string
  ambiente: number
  modelo: number
  serie: number
  ano: number
  numeroInicial: number
  numeroFinal: number
  jaEstavaInutilizada: boolean
  codigoSefaz: string | null
  motivo: string | null
  protocolo: string | null
}

export interface EmissorFiscal {
  // Não grava, não reserva número, não vai à Sefaz. Lança ErroDoProvedor se a NotaBig recusar.
  conferir(pedido: Contexto & { pedido: PedidoDeNota }): Promise<Conferencia>
  // Emite. Devolve a nota tanto no 200 (autorizada) quanto no 202 (processando) da NotaBig:
  // a diferença fica na "situacao", não no status HTTP.
  emitir(pedido: Contexto & { pedido: PedidoDeNota }): Promise<NotaDoProvedor>
  // Consulta como a nota está (a NotaBig não fala com a Sefaz aqui). O cnpj é obrigatório:
  // evita o 409 "a ref existe em mais de um CNPJ".
  consultar(pedido: Contexto & { cnpj: string; ref: string }): Promise<NotaDoProvedor>
  // Os dois MANDAM SEMPRE o cnpj no corpo (FIS-05 D-1). Lançam ErroDoProvedor quando a NotaBig
  // não devolve 200. O texto (justificativa ou correção) vai SÓ no corpo do pedido: nunca no log.
  cancelar(pedido: Contexto & { cnpj: string; ref: string; justificativa: string }): Promise<NotaCancelada>
  corrigir(pedido: Contexto & { cnpj: string; ref: string; correcao: string }): Promise<NotaCorrigida>
  // FIS-07: inutiliza uma faixa. Lança ErroDoProvedor quando a NotaBig não devolve 200.
  inutilizar(pedido: Contexto & { pedido: PedidoDeInutilizacao }): Promise<InutilizacaoDoProvedor>
}

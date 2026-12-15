// ============================================================================
// Numeração das notas (fiscal FIS-07 parte a, §6.1.2). Regras puras: quem trava
// a linha do contador e grava é a infra; aqui só se DECIDE o número.
//
// Premissa U2 (decisão do usuário, 2026-12-13): a PLATAFORMA aloca o número.
// Cada série (CNPJ, ambiente, modelo, série) tem um contador semeado à mão (D-2).
// ============================================================================
import type { Faixa } from './inutilizacao'

export const NUMERO_MAXIMO = 999_999_999 // o maior número de nota que a Sefaz aceita

// O contador da série, como a infra leu (já travado com FOR UPDATE).
export type Contador = { numeroInicial: number; proximoNumero: number }

// O que a decisão precisa saber sobre um número informado ABAIXO do próximo.
// (A infra pergunta ao banco e entrega a resposta pronta: a regra fica aqui, a consulta lá.)
export type SituacaoDoNumero = { livre: true } | { livre: false; refQueUsa: string | null }

// O resultado: o número a usar e o novo "próximo" do contador (null = não mexer no contador).
export type DecisaoDoNumero =
  | { tipo: 'USAR'; numero: number; novoProximo: number | null; pulados: number }
  | { tipo: 'NUMERACAO_NAO_INICIADA' }
  | { tipo: 'NUMERACAO_ESGOTADA' }
  | { tipo: 'NUMERO_OCUPADO'; numero: number; refQueUsa: string | null }

// A tabela §4.1 da FIS-07 numa função.
export function decidirNumero(contador: Contador | null, informado: number | null, situacao: SituacaoDoNumero | null): DecisaoDoNumero {
  // Sem contador: só dá para seguir com o número informado (comportamento da FIS-04: a NotaBig garante).
  if (contador === null)
    return informado === null ? { tipo: 'NUMERACAO_NAO_INICIADA' } : { tipo: 'USAR', numero: informado, novoProximo: null, pulados: 0 }

  // Sem número informado: o próximo da série.
  if (informado === null) {
    if (contador.proximoNumero > NUMERO_MAXIMO) return { tipo: 'NUMERACAO_ESGOTADA' }
    return { tipo: 'USAR', numero: contador.proximoNumero, novoProximo: contador.proximoNumero + 1, pulados: 0 }
  }

  // Informado no próximo ou depois: aceita e o contador pula para depois dele (os do meio viram buraco).
  if (informado >= contador.proximoNumero)
    return { tipo: 'USAR', numero: informado, novoProximo: informado + 1, pulados: informado - contador.proximoNumero }

  // Informado ANTES do próximo: só se o número estiver livre (reaproveitar um buraco, D-4).
  if (situacao?.livre) return { tipo: 'USAR', numero: informado, novoProximo: null, pulados: 0 }
  return { tipo: 'NUMERO_OCUPADO', numero: informado, refQueUsa: situacao?.livre === false ? situacao.refQueUsa : null }
}

// Os números de numeroInicial a proximoNumero - 1 que NÃO estão "ocupados" (§6.1.5), em ordem
// crescente, no máximo "limite". "ocupados" são faixas (uma nota viva é a faixa [n, n]; uma
// inutilização, a faixa dela). Anda pelos buracos entre as faixas ordenadas: o trabalho depende
// do número de faixas e do limite, NÃO do tamanho da série (uma série com milhões de números
// pulados não trava a consulta).
export function numerosSemNota(contador: Contador, ocupados: readonly Faixa[], limite: number): number[] {
  const fim = contador.proximoNumero - 1
  const ordenados = [...ocupados].sort((a, b) => a.inicio - b.inicio)
  const livres: number[] = []
  let cursor = contador.numeroInicial
  for (const faixa of ordenados) {
    // Os números antes desta faixa (e depois do cursor) estão livres.
    while (cursor < faixa.inicio && cursor <= fim && livres.length < limite) livres.push(cursor++)
    if (livres.length >= limite || cursor > fim) return livres
    cursor = Math.max(cursor, faixa.fim + 1) // pula a faixa ocupada
  }
  while (cursor <= fim && livres.length < limite) livres.push(cursor++)
  return livres
}

// ============================================================================
// Inutilização de números (fiscal FIS-07 parte b, §6.2.1). Regras puras.
//
// "Inutilizar" é declarar à Sefaz que uma faixa de números de uma série NÃO
// será usada. É IRREVERSÍVEL e a lei manda fazer para todo número pulado
// (até o dia 10 do mês seguinte). A plataforma lista os buracos (parte a);
// quem decide inutilizar é o admin.
// ============================================================================

// As 27 UFs (a NotaBig confere a UF contra o certificado; aqui só barramos texto que não é UF).
export const UFS = ['AC', 'AL', 'AM', 'AP', 'BA', 'CE', 'DF', 'ES', 'GO', 'MA', 'MG', 'MS', 'MT', 'PA', 'PB', 'PE',
  'PI', 'PR', 'RJ', 'RN', 'RO', 'RR', 'RS', 'SC', 'SE', 'SP', 'TO'] as const

export const MAXIMO_DE_NUMEROS_POR_FAIXA = 1000 // trava contra erro de digitação (D-8); não é regra da Sefaz
export const PRIMEIRO_ANO = 2006 //                o OpenAPI da NotaBig: "2006 até o atual"
export const SERIE_MAXIMA = 889 //                 o contrato aceita a série de 0 a 889 (DV-54)
export const NUMERO_MAXIMO_DA_FAIXA = 999_999_999 // o maior número de nota que a Sefaz aceita

export type SituacaoDaInutilizacao = 'ENVIANDO' | 'INUTILIZADA' | 'RECUSADA'

// Situações de NOTA em que o número já virou (ou pode ter virado) nota: não pode ser inutilizado.
export const SITUACOES_DE_NOTA_VIVA = ['ENVIANDO', 'PROCESSANDO', 'AUTORIZADA', 'CANCELADA', 'DENEGADA'] as const

// Uma faixa de números, com início ≤ fim.
export type Faixa = { inicio: number; fim: number }

// As duas faixas têm algum número em comum? (encostadas, como 1–5 e 6–10, não têm)
export function faixasSeCruzam(a: Faixa, b: Faixa): boolean {
  return a.inicio <= b.fim && b.inicio <= a.fim
}

// Os números em comum de duas faixas que se cruzam (para a mensagem do erro).
export function cruzamento(a: Faixa, b: Faixa): Faixa {
  return { inicio: Math.max(a.inicio, b.inicio), fim: Math.min(a.fim, b.fim) }
}

// Antes de chamar: igual à nota, INUTILIZADA não volta para ENVIANDO (null = não mexer no registro).
export function situacaoAntesDeInutilizar(atual: SituacaoDaInutilizacao | null): 'ENVIANDO' | null {
  if (atual === null) return 'ENVIANDO'
  return atual === 'INUTILIZADA' ? null : 'ENVIANDO'
}

// Depois da resposta: o registro só anda para frente. INUTILIZADA é o fim.
const PERMITIDAS: Record<SituacaoDaInutilizacao, ReadonlySet<SituacaoDaInutilizacao>> = {
  ENVIANDO: new Set(['INUTILIZADA', 'RECUSADA']),
  RECUSADA: new Set(['ENVIANDO', 'INUTILIZADA', 'RECUSADA']),
  INUTILIZADA: new Set(['INUTILIZADA']),
}

export function inutilizacaoPodeIrPara(de: SituacaoDaInutilizacao, para: SituacaoDaInutilizacao): boolean {
  return PERMITIDAS[de].has(para)
}

// O ano de hoje no fuso de São Paulo (o padrão do campo "ano"). Às 23:30 de 31/12 em Brasília já
// é 01/01 em UTC: por isso o ano sai do fuso de São Paulo, e não do relógio em UTC.
// "Intl.DateTimeFormat" é do próprio JavaScript (não é import): formata a data num fuso dado.
export function anoAtualEmSaoPaulo(agora: Date): number {
  return Number(new Intl.DateTimeFormat('en-US', { timeZone: 'America/Sao_Paulo', year: 'numeric' }).format(agora))
}

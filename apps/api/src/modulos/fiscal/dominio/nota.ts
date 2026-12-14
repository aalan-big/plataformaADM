// ============================================================================
// As situações do NOSSO registro de uma nota e as transições permitidas
// (fiscal FIS-04 §6.1, decisão E2: "registrar antes, confirmar depois").
//
// O registro grava ENVIANDO ANTES de chamar a NotaBig: se a resposta se perder,
// ele mostra que a nota PODE existir lá. Depois, cada resposta da NotaBig só
// move o registro para frente: nunca para trás (lacuna DV-13 do plano 09).
// ============================================================================

// As situações da NotaBig (em maiúsculas, padrão dos enums do projeto) + duas locais:
// ENVIANDO (gravado antes da chamada) e RECUSADA (a NotaBig recusou antes da Sefaz).
export type SituacaoDoRegistro =
  | 'ENVIANDO' | 'PROCESSANDO' | 'AUTORIZADA' | 'REJEITADA' | 'DENEGADA' | 'CANCELADA' | 'RECUSADA'

// Situações em que emitir de novo é um envio NOVO de verdade (vale regravar ENVIANDO):
// reenvio depois de uma falha, de uma recusa ou de uma correção da rejeição.
const PODE_REENVIAR: ReadonlySet<SituacaoDoRegistro> = new Set(['ENVIANDO', 'RECUSADA', 'REJEITADA'])

// O que gravar antes de chamar a NotaBig. null = não mexer no registro.
export function situacaoAntesDeEnviar(atual: SituacaoDoRegistro | null): 'ENVIANDO' | null {
  if (atual === null) return 'ENVIANDO' //               nota nova
  return PODE_REENVIAR.has(atual) ? 'ENVIANDO' : null // AUTORIZADA e cia.: a NotaBig devolve a mesma nota; não rebaixa
}

// A tabela de transições da §6.1 como um mapa "de → para permitidos".
// ENVIANDO nunca é destino de uma resposta: ele só é gravado antes do envio.
const PERMITIDAS: Record<SituacaoDoRegistro, ReadonlySet<SituacaoDoRegistro>> = {
  ENVIANDO: new Set(['PROCESSANDO', 'AUTORIZADA', 'REJEITADA', 'DENEGADA', 'CANCELADA', 'RECUSADA']),
  PROCESSANDO: new Set(['PROCESSANDO', 'AUTORIZADA', 'REJEITADA', 'DENEGADA', 'CANCELADA']), // erro alheio à nota não a estraga
  AUTORIZADA: new Set(['AUTORIZADA', 'CANCELADA']), //                                          autorizada só pode ser cancelada
  REJEITADA: new Set(['PROCESSANDO', 'AUTORIZADA', 'REJEITADA', 'DENEGADA']),
  DENEGADA: new Set(['DENEGADA']), //                                                           fim
  CANCELADA: new Set(['CANCELADA']), //                                                         fim
  RECUSADA: new Set(['PROCESSANDO', 'AUTORIZADA', 'REJEITADA', 'DENEGADA', 'RECUSADA']),
}

// "O registro pode passar de <de> para <para>?" Transição negada não é erro: o registro
// só fica como está (a NotaBig é a fonte da verdade da nota; nós só não andamos para trás).
export function podeIrPara(de: SituacaoDoRegistro, para: SituacaoDoRegistro): boolean {
  return PERMITIDAS[de].has(para)
}

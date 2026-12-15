// ============================================================================
// A "ref" da nota (fiscal FIS-03 §6.1).
//
// A ref é o NOSSO identificador da nota na NotaBig: única por CNPJ. Repetir a
// mesma ref devolve a mesma nota (idempotência), sem ir de novo à Sefaz.
// Obrigatória na emissão (FIS-04), opcional na conferência.
// ============================================================================

export const TAMANHO_MAXIMO_DA_REF = 60

// "ref is string" avisa ao TypeScript: quando a função devolve true, a ref é um texto.
export function ehReferenciaValida(ref: unknown): ref is string {
  return typeof ref === 'string' && ref.length >= 1 && ref.length <= TAMANHO_MAXIMO_DA_REF
}

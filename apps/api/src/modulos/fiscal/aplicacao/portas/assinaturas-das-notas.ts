// ============================================================================
// Porta: assinaturas das notas já aceitas, para barrar a mesma venda em dobro (fiscal FIS-13 §6.4).
// Implementação: infra/prisma/assinaturas-das-notas-prisma.ts (tabela fiscal.assinatura_da_nota).
// ============================================================================

export type AssinaturaDaNota = { licencaId: string; assinatura: string; ref: string; ambiente: number; criadaEm: Date }

export interface AssinaturasDasNotas {
  // Uma nota aceita com esta assinatura, nesta licença e ambiente, com ref DIFERENTE e criada depois de "desde".
  buscarRecente(filtro: { licencaId: string; assinatura: string; ambiente: number; refDiferenteDe: string; desde: Date }): Promise<AssinaturaDaNota | null>
  gravar(assinatura: AssinaturaDaNota): Promise<void>
}

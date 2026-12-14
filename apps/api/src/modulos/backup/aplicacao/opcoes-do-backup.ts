// ============================================================================
// Opções do backup que vêm da configuração (BACKUP_LIMITE_DIARIO, padrão 4).
// O módulo Nest monta este objeto e entrega aos casos de uso (SPEC-03).
// ============================================================================

export interface OpcoesDoBackup {
  // Quantos envios por dia cada licença pode pedir (teto contra loop com bug).
  limiteDiario: number
}

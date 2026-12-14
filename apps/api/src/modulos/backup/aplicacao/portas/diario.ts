// ============================================================================
// Porta: o "diário" das tarefas agendadas (log). Implementada com pino na SPEC-04.
//
// As tarefas de limpeza rodam de madrugada, sem ninguém olhando: o diário é
// como alguém fica sabendo do que foi apagado, do que ficou e do que deu errado.
// ============================================================================

export interface Diario {
  info(mensagem: string): void
  aviso(mensagem: string): void
  erro(mensagem: string): void
}

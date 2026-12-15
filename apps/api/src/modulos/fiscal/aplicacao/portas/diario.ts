// ============================================================================
// Porta: o "diário" do fiscal (fiscal FIS-04 §6.10, decisão D-11). Implementada
// com o pino em infra/diario-pino.ts (mesmo padrão do backup).
//
// A camada "aplicacao" não pode importar o logger (regra de fronteira): é por
// aqui que os casos de uso avisam o suporte de algo que precisa ser conferido
// (uma transição recusada, uma nota que ficou ENVIANDO sem resposta).
// Os "dados" nunca levam CNPJ inteiro, corpo da nota nem segredo.
// ============================================================================

export interface Diario {
  // FIS-07: a linha de resumo da tarefa de reconciliação (só contagens) e as notas que ela mudou.
  info(mensagem: string, dados?: Record<string, unknown>): void
  aviso(mensagem: string, dados?: Record<string, unknown>): void
  erro(mensagem: string, dados?: Record<string, unknown>): void
}

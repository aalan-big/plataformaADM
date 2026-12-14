// ============================================================================
// Porta: a "segunda trava" do ERP, o cabeçalho X-Idempotency-Key (fiscal FIS-13 §5.1).
// A implementação (infra/prisma/idempotencia-do-erp-prisma.ts) usa a tabela fiscal.idempotencia_do_erp.
// ============================================================================

export type OperacaoIdempotente = 'EMISSAO' | 'INUTILIZACAO'

export type RespostaGravada = {
  licencaId: string
  chave: string
  operacao: OperacaoIdempotente
  ref: string //        a ref da nota, ou a faixa ("s1-20-25") na inutilização
  resultado: unknown // o resultado NEUTRO (nossos nomes); o adaptador do ERP o traduz ao ler
}

export interface IdempotenciaDoErp {
  buscar(licencaId: string, chave: string): Promise<RespostaGravada | null>
  // Grava. Se a chave já existe (outra chamada gravou agora), não troca nada e devolve o que já estava.
  gravar(resposta: RespostaGravada): Promise<RespostaGravada>
}

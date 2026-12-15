// ============================================================================
// Ambiente fiscal (fiscal FIS-03 §6.1): 1 = produção (nota de verdade),
// 2 = homologação (teste). Vai em CADA pedido à NotaBig.
// ============================================================================
import { ambienteNaoLiberado } from './erros'

export type Ambiente = 1 | 2

// Os liberados vêm da configuração (FISCAL_AMBIENTES_LIBERADOS, padrão só 2).
// Segurança dupla: o servidor de teste da NotaBig já trava a produção; nós travamos antes de chamar.
export function exigirAmbienteLiberado(ambiente: Ambiente, liberados: readonly Ambiente[]): void {
  // Passa o pedido e a lista para a mensagem dizer o que está liberado (FIS-11).
  if (!liberados.includes(ambiente)) throw ambienteNaoLiberado(ambiente, liberados)
}

// ============================================================================
// A porta Diario escrevendo no log da API (pino, uma linha JSON por evento).
// É por aqui que o "pm2 logs" mostra o que as tarefas do backup fizeram.
// ============================================================================
import type { Logger } from 'pino'
import type { Diario } from '../aplicacao/portas/diario'

export class DiarioPino implements Diario {
  // "child" cria um logger que carimba toda linha com { modulo: 'backup' } (fácil de filtrar).
  private readonly logger: Logger

  constructor(logger: Logger) {
    this.logger = logger.child({ modulo: 'backup' })
  }

  info(mensagem: string) { this.logger.info(mensagem) }
  aviso(mensagem: string) { this.logger.warn(mensagem) }
  erro(mensagem: string) { this.logger.error(mensagem) }
}

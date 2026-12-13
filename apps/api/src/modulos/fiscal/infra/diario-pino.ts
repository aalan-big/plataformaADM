// ============================================================================
// A porta Diario do fiscal escrevendo no log da API (pino, uma linha JSON por
// evento). É por aqui que o "pm2 logs" mostra os avisos da emissão.
// ============================================================================
import type { Logger } from 'pino'
import type { Diario } from '../aplicacao/portas/diario'

export class DiarioPino implements Diario {
  // "child" cria um logger que carimba toda linha com { modulo: 'fiscal' } (fácil de filtrar).
  private readonly logger: Logger

  constructor(logger: Logger) {
    this.logger = logger.child({ modulo: 'fiscal' })
  }

  info(mensagem: string, dados: Record<string, unknown> = {}) { this.logger.info(dados, mensagem) }
  aviso(mensagem: string, dados: Record<string, unknown> = {}) { this.logger.warn(dados, mensagem) }
  erro(mensagem: string, dados: Record<string, unknown> = {}) { this.logger.error(dados, mensagem) }
}

// ============================================================================
// Logger do sistema novo: pino, escrevendo uma linha JSON por evento (acordo D-05).
// JSON porque dá para filtrar e somar com ferramentas (ex.: o relatório da PLAT-08),
// em vez de procurar texto solto no meio do log.
// ============================================================================
import { LoggerService } from '@nestjs/common'
import pino, { type DestinationStream, type Logger } from 'pino'
import type { Configuracao } from '../config/configuracao'

// Nome pelo qual os outros arquivos pedem o logger ao Nest.
export const LOGGER = Symbol('Logger')

// Cria o logger. O "destino" só é passado nos testes (para ler o que foi escrito);
// em produção as linhas vão para a saída padrão, que o PM2 grava em arquivo.
export function criarLogger(config: Pick<Configuracao, 'LOG_NIVEL'>, destino?: DestinationStream): Logger {
  const opcoes: pino.LoggerOptions = {
    level: config.LOG_NIVEL,
    base: { servico: 'api-nova' },          // toda linha diz de qual processo veio
    timestamp: pino.stdTimeFunctions.isoTime, // data legível: "2026-12-01T10:00:00.000Z"
    // Segurança extra: se alguém registrar os cabeçalhos por engano, estes saem apagados.
    redact: ['req.headers.authorization', 'req.headers.cookie', 'headers.authorization', 'headers.cookie'],
  }
  return destino ? pino(opcoes, destino) : pino(opcoes)
}

// O Nest tem o próprio jeito de escrever log (mensagens de boot, de erro...).
// Esta classe repassa tudo para o pino, para TODO o log sair em JSON.
export class LoggerDoNest implements LoggerService {
  constructor(private readonly logger: Logger) {}

  // O Nest manda o "contexto" (ex.: "RoutesResolver") como último parâmetro.
  private contexto(extras: unknown[]): string | undefined {
    const ultimo = extras[extras.length - 1]
    return typeof ultimo === 'string' ? ultimo : undefined
  }

  log(mensagem: unknown, ...extras: unknown[]) {
    this.logger.info({ contexto: this.contexto(extras) }, String(mensagem))
  }

  error(mensagem: unknown, ...extras: unknown[]) {
    // No erro, o Nest manda a pilha (stack) antes do contexto.
    const pilha = typeof extras[0] === 'string' && extras.length > 1 ? extras[0] : undefined
    this.logger.error({ contexto: this.contexto(extras), pilha }, String(mensagem))
  }

  warn(mensagem: unknown, ...extras: unknown[]) {
    this.logger.warn({ contexto: this.contexto(extras) }, String(mensagem))
  }

  debug(mensagem: unknown, ...extras: unknown[]) {
    this.logger.debug({ contexto: this.contexto(extras) }, String(mensagem))
  }

  verbose(mensagem: unknown, ...extras: unknown[]) {
    this.logger.trace({ contexto: this.contexto(extras) }, String(mensagem))
  }
}

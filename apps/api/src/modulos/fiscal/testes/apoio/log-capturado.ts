// Um logger pino que guarda as linhas em memória, para o teste ler o que foi escrito
// (e conferir, por exemplo, que nenhum token ou CNPJ inteiro apareceu no log).
import { Writable } from 'node:stream'
import type { Logger } from 'pino'
import { criarLogger } from '../../../../plataforma/logs/logger'

export function logCapturado(): { logger: Logger; linhas: () => Record<string, unknown>[]; texto: () => string } {
  const partes: string[] = []
  // Um "Writable" é um destino de escrita: cada linha JSON do pino chega aqui.
  const destino = new Writable({ write(pedaco, _codificacao, fim) { partes.push(String(pedaco)); fim() } })
  const logger = criarLogger({ LOG_NIVEL: 'debug' }, destino)
  return {
    logger,
    texto: () => partes.join(''),
    linhas: () => partes.join('').split('\n').filter(Boolean).map(linha => JSON.parse(linha) as Record<string, unknown>),
  }
}

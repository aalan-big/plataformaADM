// ============================================================================
// Uma linha de log por requisição (acordo D-05).
//
// Um "middleware" roda antes da rota, em toda requisição. Este anota a hora de
// início e, quando a resposta termina, escreve UMA linha com o resumo: método,
// rota, status, tempo, licença e versão do ERP. É dessas linhas que saem os
// indicadores da migração (erros e tempo por rota, chamadas por versão do ERP).
//
// Nunca entram no log: corpo da requisição, query string, Authorization e Cookie.
// ============================================================================
import { Inject, Injectable, NestMiddleware } from '@nestjs/common'
import type { NextFunction, Request, Response } from 'express'
import type { Logger } from 'pino'
import { randomUUID } from 'node:crypto'
import { LOGGER } from './logger'

@Injectable()
export class RegistroDeRequisicaoMiddleware implements NestMiddleware {
  // @Inject(LOGGER): pede ao Nest o logger registrado com esse nome.
  constructor(@Inject(LOGGER) private readonly logger: Logger) {}

  use(req: Request, res: Response, proximo: NextFunction) {
    // Relógio de alta precisão (nanossegundos): mede a duração sem ser afetado por ajuste de hora.
    const inicio = process.hrtime.bigint()

    // Reaproveita o id que o nginx mandar; senão cria um. Ele volta no cabeçalho da
    // resposta para o suporte achar esta linha a partir de uma reclamação.
    const requisicaoId = req.header('x-request-id') ?? randomUUID()
    res.setHeader('x-request-id', requisicaoId)
    req.requisicaoId = requisicaoId

    // 'finish' = a resposta acabou de ser enviada. Só então sabemos o status e o tempo.
    res.on('finish', () => {
      const duracaoMs = Number(process.hrtime.bigint() - inicio) / 1e6
      this.logger.info({
        tipo: 'chamada',
        requisicaoId,
        metodo: req.method,
        // req.route existe quando o Express achou a rota: dá o PADRÃO (/v2/backups/:licencaId),
        // sem o id do cliente. Sem rota (404), fica o caminho sem a query string.
        rota: (req.route as { path?: string } | undefined)?.path ?? req.path,
        status: res.statusCode,
        duracaoMs: Math.round(duracaoMs),
        licencaId: req.erp?.licencaId ?? null, // preenchido pelo guard do ERP (PLAT-04)
        erpVersao: req.header('x-erp-versao') ?? null,
      })
    })

    proximo() // segue para a rota
  }
}

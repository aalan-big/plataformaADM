/**
 * ============================================================================
 * NOME DO ARQUIVO: registro-de-chamadas.ts
 * MÓDULO: CORE/MIDDLEWARE
 * ============================================================================
 * O QUE ESTE ARQUIVO FAZ:
 * Escreve UMA linha JSON no log para cada chamada que a API responde: método,
 * rota, status, tempo e a versão do ERP (cabeçalho X-ERP-Versao). É um
 * pré-requisito da fase 0 do Plano de Refatoração (PLAT-08):
 * - saber quem chama cada rota antiga, e com que versão do ERP (Portão A, risco R4);
 * - medir erros e tempo de resposta por rota antes de cada virada (risco R8).
 *
 * Um "middleware" roda antes da rota, em toda requisição. Este NÃO muda nenhuma
 * resposta: só observa e anota quando a resposta termina.
 *
 * Nunca entram no log: corpo, query string, Authorization, Cookie.
 * Usa console.log, como o resto do legado (o legado é congelado: nada de pino aqui).
 * ============================================================================
 */
import { randomUUID } from 'node:crypto'
import type { NextFunction, Request, Response } from 'express'

export function registroDeChamadas(req: Request, res: Response, proximo: NextFunction) {
  // Relógio de alta precisão: mede a duração sem ser afetado por ajuste de hora.
  const inicio = process.hrtime.bigint()

  // 'finish' = a resposta acabou de ser enviada. Só então sabemos o status e o tempo.
  res.on('finish', () => {
    // req.route existe quando a rota foi encontrada: dá o PADRÃO (/backups/:licencaId/eventos),
    // sem o id do cliente. Sem rota (404), registra só o primeiro pedaço do caminho.
    const padrao = (req.route as { path?: string } | undefined)?.path
    const rota = padrao ? (req.baseUrl ?? '') + padrao : `/${req.path.split('/')[1] ?? ''}/*`

    const linha = {
      tipo: 'chamada',
      quando: new Date().toISOString(),
      metodo: req.method,
      rota,
      status: res.statusCode,
      duracaoMs: Math.round(Number(process.hrtime.bigint() - inicio) / 1e6),
      erpVersao: req.header('x-erp-versao') ?? null,
      requisicaoId: req.header('x-request-id') ?? randomUUID(),
    }
    console.log(JSON.stringify(linha))
  })

  proximo() // segue para a rota
}

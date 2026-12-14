/**
 * ============================================================================
 * NOME DO ARQUIVO: versao-minima.ts
 * MÓDULO: CORE/MIDDLEWARE
 * ============================================================================
 * O QUE ESTE ARQUIVO FAZ:
 * Dá à API um jeito de dizer ao ERP "atualize para continuar" (PLAT-09, pré-requisito
 * da fase 0 do Plano de Refatoração). Sem isso, as rotas antigas nunca poderiam ser
 * desligadas.
 *
 * Só recusa quando as TRÊS coisas valem:
 * 1. ERP_VERSAO_MINIMA está definida (ex.: 2.14.0);
 * 2. o ERP mandou o cabeçalho X-ERP-Versao num formato válido;
 * 3. essa versão é menor que a mínima.
 * Em qualquer outro caso a rota responde exatamente como antes. O ERP antigo, que não
 * manda o cabeçalho, nunca é afetado.
 *
 * As funções lerVersao e versaoMenor são cópia das do sistema novo
 * (apps/api/src/plataforma/seguranca/versao-do-erp.ts): o legado não importa o apps/api.
 * ============================================================================
 */
import type { NextFunction, Request, Response } from 'express'

type Versao = [number, number, number]

/** "2.14.0" → [2, 14, 0]. Qualquer outro formato ("2.14", vazio...) vira null (= "não sei a versão"). */
export function lerVersao(texto: string | undefined): Versao | null {
  const partes = /^(\d+)\.(\d+)\.(\d+)$/.exec(texto?.trim() ?? '')
  return partes ? [Number(partes[1]), Number(partes[2]), Number(partes[3])] : null
}

/** Compara número a número: 2.9.0 é MENOR que 2.14.0 (comparando como texto daria o contrário). */
export function versaoMenor(a: Versao, b: Versao): boolean {
  for (let i = 0; i < 3; i++) if (a[i] !== b[i]) return a[i] < b[i]
  return false
}

// Para avisar UMA vez (e não a cada chamada) que a ERP_VERSAO_MINIMA está num formato errado.
let avisoDeFormatoDado = false

export function versaoMinima(req: Request, res: Response, proximo: NextFunction) {
  // Lida a cada chamada: mudar o .env e reiniciar o processo basta para ligar ou mudar o mínimo.
  const configurada = process.env.ERP_VERSAO_MINIMA
  const minima = lerVersao(configurada)

  // Configurada mas inválida: trata como "sem mínimo" (não bloqueia lojas por erro de
  // digitação) e avisa no log uma vez.
  if (configurada && !minima && !avisoDeFormatoDado) {
    avisoDeFormatoDado = true
    console.warn(`[versão mínima] ERP_VERSAO_MINIMA="${configurada}" não está no formato 2.14.0: aviso de versão DESLIGADO.`)
  }

  const doErp = lerVersao(req.header('x-erp-versao'))

  // Sem mínimo, ou ERP que não informa a versão (o antigo): segue normal.
  if (!minima || !doErp || !versaoMenor(doErp, minima)) return proximo()

  // Mesmo formato do filtro de erro do legado (http-exception.filter.ts), para o ERP ler igual.
  // originalUrl: o caminho completo, como o filtro do legado põe em "path".
  res.status(426).json({
    statusCode: 426,
    path: req.originalUrl,
    message: 'Atualize o StartBIG para continuar.',
    codigo: 'ERP_DESATUALIZADO',
  })
}

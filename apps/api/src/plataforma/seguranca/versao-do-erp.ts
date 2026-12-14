// ============================================================================
// Cabeçalho X-ERP-Versao (acordo da plataforma D-15; regra api-contract §6).
// ============================================================================
import type { Request } from 'express'
import { ErroDeNegocio } from '../erros/erro-de-negocio'

type Versao = [number, number, number]

// "2.14.0" → [2, 14, 0]. Qualquer outro formato ("2.14", "v2.14.0", vazio) vira null.
export function lerVersao(texto: string | undefined): Versao | null {
  const partes = /^(\d+)\.(\d+)\.(\d+)$/.exec(texto?.trim() ?? '')
  return partes ? [Number(partes[1]), Number(partes[2]), Number(partes[3])] : null
}

// Compara número a número: 2.9.0 é MENOR que 2.14.0 (comparando como texto daria o contrário).
export function versaoMenor(a: Versao, b: Versao): boolean {
  for (let i = 0; i < 3; i++) if (a[i] !== b[i]) return a[i]! < b[i]!
  return false
}

// Confere o cabeçalho. "obrigatoria" vale para o /v2/erp; as rotas antigas aceitam sem.
export function conferirVersaoDoErp(req: Request, minimaConfigurada: string | undefined, opcoes: { obrigatoria: boolean }) {
  const doErp = lerVersao(req.header('x-erp-versao'))

  if (!doErp) {
    if (opcoes.obrigatoria)
      throw new ErroDeNegocio('ERP_VERSAO_AUSENTE', 'Envie o cabeçalho X-ERP-Versao.', 'REQUISICAO_INVALIDA')
    return // rota antiga sem cabeçalho: o ERP antigo segue funcionando
  }

  const minima = lerVersao(minimaConfigurada)
  if (minima && versaoMenor(doErp, minima))
    throw new ErroDeNegocio('ERP_DESATUALIZADO', 'Atualize o StartBIG para continuar.', 'ERP_DESATUALIZADO')
}

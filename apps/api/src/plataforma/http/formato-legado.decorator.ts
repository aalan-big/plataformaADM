// ============================================================================
// Formato antigo de resposta, para o módulo legado-erp (acordo da plataforma D-11).
//
// As rotas antigas do ERP e do painel precisam responder EXATAMENTE como o
// legado: sem o envelope { data } e com o erro no formato
// { statusCode, path, message, codigo?, detalhes? }.
// ============================================================================
import { SetMetadata, type ExecutionContext } from '@nestjs/common'
import type { Reflector } from '@nestjs/core'

// Nome do "carimbo" que o decorator grava na rota.
export const FORMATO_LEGADO = 'formatoLegado'

// Use num controller inteiro ou num método: @FormatoLegado()
export const FormatoLegado = () => SetMetadata(FORMATO_LEGADO, true)

// Para o caso raro em que o legado-erp precisa de um status ou corpo que a tabela
// de status não dá (ex.: validação 400 BACKUP_DADOS_INVALIDOS com os problemas em inglês).
// O filtro de erros devolve status e corpo exatamente como vierem aqui.
export class ErroNoFormatoLegado extends Error {
  constructor(
    readonly status: number,
    readonly corpo: Record<string, unknown>,
  ) {
    super(String(corpo.message ?? 'erro'))
    this.name = 'ErroNoFormatoLegado'
  }
}

// A rota em execução está marcada com @FormatoLegado() (no método ou na classe)?
export function ehFormatoLegado(reflector: Reflector, contexto: ExecutionContext): boolean {
  return reflector.getAllAndOverride<boolean>(FORMATO_LEGADO, [contexto.getHandler(), contexto.getClass()]) === true
}

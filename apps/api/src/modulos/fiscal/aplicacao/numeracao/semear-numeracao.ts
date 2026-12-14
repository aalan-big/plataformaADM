// ============================================================================
// Caso de uso: semear ou avançar o contador de uma série — PUT /v2/fiscal/numeracao/{cnpj}
// (fiscal FIS-07 §4.3, decisão D-2: a semente é MANUAL, por série).
//
// Por que manual: um CNPJ que já emitiu notas em outro sistema (a Focus, no legado)
// tem números usados que a plataforma não conhece. Começar em 1 queimaria números
// com a rejeição 539. O admin informa de onde começar. Avançar o contador PULA
// números, que passam a aparecer na lista para inutilizar (a lei manda inutilizar).
// ============================================================================
import { exigirAmbienteLiberado, type Ambiente } from '../../dominio/ambiente'
import { numeracaoNaoVolta } from '../../dominio/erros'
import { exigirModeloLiberado, type Modelo } from '../../dominio/tipo-documento'
import type { OpcoesDoFiscal } from '../opcoes-do-fiscal'
import type { Numeracao } from '../portas/numeracao'
import type { Serie } from '../portas/registro-de-notas'
import { situacaoDaNumeracao, type SituacaoDaNumeracao } from './consultar-numeracao'

export class SemearNumeracao {
  constructor(
    private readonly numeracao: Numeracao,
    private readonly opcoes: OpcoesDoFiscal,
  ) {}

  async executar(entrada: Serie & { proximoNumero: number }): Promise<SituacaoDaNumeracao & { criadaAgora: boolean }> {
    const { proximoNumero, ...serie } = entrada
    // As mesmas travas da emissão (409): só o modelo e o ambiente liberados nesta fase.
    exigirModeloLiberado(serie.modelo as Modelo)
    exigirAmbienteLiberado(serie.ambiente as Ambiente, this.opcoes.ambientesLiberados)

    const resultado = await this.numeracao.semear(serie, proximoNumero)
    if (resultado.tipo === 'NAO_VOLTA') throw numeracaoNaoVolta(resultado.atual)
    return { ...(await situacaoDaNumeracao(this.numeracao, resultado.contador)), criadaAgora: resultado.tipo === 'CRIADO' }
  }
}

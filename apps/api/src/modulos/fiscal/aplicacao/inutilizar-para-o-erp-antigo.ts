// ============================================================================
// Caso de uso: inutilizar uma faixa para o ERP que chama a rota ANTIGA (fiscal FIS-13 §6.4).
// Idempotência por X-Idempotency-Key (a faixa faz o papel da ref) + InutilizarNumeros (FIS-07).
// O CNPJ e o ambiente são os da ficha (nunca do corpo); a UF vem do corpo (decisão do usuário).
// ============================================================================
import { chaveDeIdempotenciaJaUsada } from '../dominio/erros'
import type { InutilizarNumeros } from './inutilizar-numeros'
import type { Contexto } from './portas/consulta-do-token'
import type { IdempotenciaDoErp } from './portas/idempotencia-do-erp'

export type InutilizacaoDoErp = {
  ambiente: number
  serie: number
  ano: number
  numeroInicial: number
  numeroFinal: number
  codigoSefaz: string | null
  motivo: string | null
  protocolo: string | null
}

export type EntradaDaInutilizacaoAntiga = Contexto & {
  licencaId: string
  cnpj: string
  ambiente: number
  uf: string
  serie: number
  numeroInicial: number
  numeroFinal: number
  ano: number | null
  justificativa: string
  chaveDeIdempotencia?: string
}

export class InutilizarParaOErpAntigo {
  constructor(private readonly inutilizar: InutilizarNumeros, private readonly idempotencia: IdempotenciaDoErp) {}

  async executar(entrada: EntradaDaInutilizacaoAntiga): Promise<InutilizacaoDoErp> {
    // O legado identifica a faixa assim (e o ano, quando vem).
    const faixa = `s${entrada.serie}-${entrada.numeroInicial}-${entrada.numeroFinal}${entrada.ano ? `-${entrada.ano}` : ''}`
    const chave = entrada.chaveDeIdempotencia

    if (chave) {
      const gravada = await this.idempotencia.buscar(entrada.licencaId, chave)
      if (gravada) {
        if (gravada.operacao !== 'INUTILIZACAO' || gravada.ref !== faixa) throw chaveDeIdempotenciaJaUsada()
        return gravada.resultado as InutilizacaoDoErp
      }
    }

    const resultado = await this.inutilizar.executar({
      idDaRequisicao: entrada.idDaRequisicao, requisicaoId: entrada.requisicaoId, quem: entrada.quem,
      pedido: {
        cnpj: entrada.cnpj, uf: entrada.uf, ambiente: entrada.ambiente as 1 | 2, modelo: 55, serie: entrada.serie,
        numeroInicial: entrada.numeroInicial, numeroFinal: entrada.numeroFinal, ano: entrada.ano, justificativa: entrada.justificativa,
      },
    })
    const i = resultado.inutilizacao
    const neutro: InutilizacaoDoErp = {
      ambiente: i.ambiente, serie: i.serie, ano: i.ano, numeroInicial: i.numeroInicial, numeroFinal: i.numeroFinal,
      codigoSefaz: i.codigoSefaz, motivo: i.motivo, protocolo: i.protocolo,
    }
    if (!chave) return neutro
    const vencedora = await this.idempotencia.gravar({ licencaId: entrada.licencaId, chave, operacao: 'INUTILIZACAO', ref: faixa, resultado: neutro })
    if (vencedora.operacao !== 'INUTILIZACAO' || vencedora.ref !== faixa) throw chaveDeIdempotenciaJaUsada()
    return vencedora.resultado as InutilizacaoDoErp
  }
}

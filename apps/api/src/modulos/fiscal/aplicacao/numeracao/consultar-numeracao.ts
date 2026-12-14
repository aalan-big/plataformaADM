// ============================================================================
// Caso de uso: consultar a numeração de uma série — GET /v2/fiscal/numeracao/{cnpj}
// (fiscal FIS-07 §4.2). Não chama a NotaBig: só o nosso contador e os buracos.
// ============================================================================
import { numeracaoNaoIniciada } from '../../dominio/erros'
import type { ContadorDaSerie, Numeracao, NumeroParaInutilizar } from '../portas/numeracao'
import type { Serie } from '../portas/registro-de-notas'

// Até quantos números a resposta lista (o resto fica indicado por "haMaisNumeros").
export const LIMITE_DA_LISTA = 200

export type SituacaoDaNumeracao = {
  contador: ContadorDaSerie
  numerosParaInutilizar: NumeroParaInutilizar[]
  haMaisNumeros: boolean
}

// Monta a resposta do GET e do PUT: o contador + até 200 números sem nota (pede 201 para saber se há mais).
export async function situacaoDaNumeracao(numeracao: Numeracao, contador: ContadorDaSerie): Promise<SituacaoDaNumeracao> {
  const numeros = await numeracao.numerosParaInutilizar(contador, LIMITE_DA_LISTA + 1)
  return { contador, numerosParaInutilizar: numeros.slice(0, LIMITE_DA_LISTA), haMaisNumeros: numeros.length > LIMITE_DA_LISTA }
}

export class ConsultarNumeracao {
  constructor(private readonly numeracao: Numeracao) {}

  async executar(serie: Serie): Promise<SituacaoDaNumeracao> {
    const contador = await this.numeracao.buscar(serie)
    if (contador === null) throw numeracaoNaoIniciada(serie, 'NAO_ENCONTRADO') // 404
    return situacaoDaNumeracao(this.numeracao, contador)
  }
}

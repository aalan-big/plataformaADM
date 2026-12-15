// ============================================================================
// Caso de uso: a carta de correção como a rota antiga do ERP a usa (fiscal FIS-13 §4.2 e §10.A.8).
//
// Por que existe: o legado devolvia a carta REJEITADA pela Sefaz como uma resposta normal
// (201 com status "erro_autorizacao" e o código da Sefaz), e o ERP lê essa resposta. O CorrigirNota
// do sistema novo, nesse caso, LANÇA o erro CARTA_RECUSADA_PELA_SEFAZ. Este caso de uso chama o
// CorrigirNota e, quando a Sefaz recusou, lê no nosso registro de eventos o código e o motivo da
// recusa para devolver a carta como "rejeitada" em vez de lançar. Os demais erros sobem como estão.
// ============================================================================
import { ErroDeNegocio } from '../../../plataforma/erros/erro-de-negocio'
import type { CorrigirNota } from './corrigir-nota'
import type { Contexto } from './portas/consulta-do-token'
import type { RegistroDeEventos } from './portas/registro-de-eventos'

// A carta nos NOSSOS nomes; o adaptador do ERP a traduz para o formato antigo.
export type CartaDoErp = {
  ref: string
  situacao: 'AUTORIZADA' | 'REJEITADA'
  sequencia: number | null //   a da Sefaz, quando a NotaBig informa (null na rejeição)
  protocolo: string | null //   protocolo da carta (null na rejeição)
  codigoSefaz: string | null
  motivo: string | null
  ambiente: number
}

export class CorrigirParaOErpAntigo {
  constructor(private readonly corrigir: CorrigirNota, private readonly eventos: RegistroDeEventos) {}

  async executar(entrada: Contexto & { cnpj: string; ambiente: number; ref: string; correcao: string }): Promise<CartaDoErp> {
    const { cnpj, ambiente, ref } = entrada
    try {
      const resultado = await this.corrigir.executar(entrada)
      return {
        ref, situacao: 'AUTORIZADA', sequencia: resultado.carta.sequencia, protocolo: resultado.carta.protocolo,
        codigoSefaz: resultado.carta.codigoSefaz, motivo: resultado.carta.motivo, ambiente,
      }
    } catch (erro) {
      // Só a recusa DA SEFAZ vira resposta; qualquer outro erro continua sendo erro.
      if (!(erro instanceof ErroDeNegocio) || erro.codigo !== 'CARTA_RECUSADA_PELA_SEFAZ') throw erro
      // O CorrigirNota gravou a recusa na carta mais recente (a primeira da lista).
      const [ultima] = await this.eventos.listarCartas({ cnpj, ref })
      return {
        ref, situacao: 'REJEITADA', sequencia: null, protocolo: null,
        codigoSefaz: ultima?.codigoSefaz ?? null, motivo: ultima?.motivo ?? null, ambiente,
      }
    }
  }
}

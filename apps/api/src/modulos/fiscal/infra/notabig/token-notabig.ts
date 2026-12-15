// ============================================================================
// A porta ConsultaDoToken falando com a NotaBig de verdade: GET /eu
// (fiscal FIS-01 §6.7). Só junta as peças: o cliente HTTP faz o pedido, o
// mapper-erros traduz os 4xx e o mapper-resposta confere e renomeia o 2xx.
// ============================================================================
import type { ConsultaDoToken, Contexto, IdentidadeDoToken } from '../../aplicacao/portas/consulta-do-token'
import type { ClienteHttpNotabig, PedidoParaANotabig } from './cliente-http'
import { erroDaNotabig } from './mapper-erros'
import { lerIdentidadeDoToken } from './mapper-resposta'

export class TokenNotabig implements ConsultaDoToken {
  constructor(private readonly cliente: ClienteHttpNotabig) {}

  async buscar(contexto: Contexto): Promise<IdentidadeDoToken> {
    // O pedido com nome: o mesmo objeto vai para o "lerResposta" (diagnóstico no log).
    const pedidoHttp: PedidoParaANotabig = {
      metodo: 'GET',
      caminho: '/eu',
      rotaParaOLog: '/eu',
      idDaRequisicao: contexto.idDaRequisicao,
      requisicaoId: contexto.requisicaoId,
      quem: contexto.quem,
    }
    const resposta = await this.cliente.enviar(pedidoHttp)
    // 4xx: vira ErroDoProvedor (o caso de uso traduz para o nosso código de erro).
    if (resposta.status >= 300) throw erroDaNotabig(resposta, contexto.idDaRequisicao)
    return this.cliente.lerResposta(pedidoHttp, resposta, () => lerIdentidadeDoToken(resposta.status, resposta.corpo, contexto.idDaRequisicao))
  }
}

// ============================================================================
// A porta CofreDeCertificados falando com a NotaBig de verdade (fiscal FIS-02 §6.5).
//
// O certificado e a senha só são REVELADOS aqui, na hora de montar o corpo do
// pedido. O log da chamada leva o CNPJ (mascarado pelo cliente) e, no sucesso,
// a validade: é a trilha de auditoria (quem, quando, CNPJ, resultado).
// ============================================================================
import type { Contexto } from '../../aplicacao/portas/consulta-do-token'
import type { CertificadoAtivo, CofreDeCertificados, Segredo } from '../../aplicacao/portas/cofre-de-certificados'
import type { ClienteHttpNotabig, PedidoParaANotabig } from './cliente-http'
import { erroDaNotabig } from './mapper-erros'
import { lerCertificado } from './mapper-resposta'

// Do corpo 2xx, só a validade vai para o log (nunca o resto).
function validadeParaOLog(corpo: unknown): Record<string, unknown> {
  const validoAte = typeof corpo === 'object' && corpo !== null ? (corpo as Record<string, unknown>).valido_ate : undefined
  return typeof validoAte === 'string' ? { validoAte } : {}
}

export class CofreNotabig implements CofreDeCertificados {
  constructor(private readonly cliente: ClienteHttpNotabig) {}

  async cadastrar({ cnpj, certificado, senha, ...contexto }: Contexto & { cnpj: string; certificado: Segredo; senha: Segredo }): Promise<CertificadoAtivo> {
    // O pedido com nome: o mesmo objeto vai para o "lerResposta" (diagnóstico no log).
    const pedidoHttp: PedidoParaANotabig = {
      metodo: 'POST',
      caminho: '/certificados',
      rotaParaOLog: '/certificados',
      // O ÚNICO lugar onde os segredos viram texto: dentro do corpo que vai para a NotaBig.
      corpo: { cnpj, certificado: certificado.revelar(), senha: senha.revelar() },
      ...contexto,
      extrasDoLog: { cnpj },
      extrasDaResposta: (status, corpo) => (status < 300 ? validadeParaOLog(corpo) : {}),
    }
    const resposta = await this.cliente.enviar(pedidoHttp)
    if (resposta.status >= 300) throw erroDaNotabig(resposta, contexto.idDaRequisicao)
    return this.cliente.lerResposta(pedidoHttp, resposta, () => lerCertificado(resposta.status, resposta.corpo, contexto.idDaRequisicao))
  }

  async buscarAtivo({ cnpj, ...contexto }: Contexto & { cnpj: string }): Promise<CertificadoAtivo | null> {
    // O pedido com nome: o mesmo objeto vai para o "lerResposta" (diagnóstico no log).
    const pedidoHttp: PedidoParaANotabig = {
      metodo: 'GET',
      caminho: `/certificados/${encodeURIComponent(cnpj)}`, // o CNPJ vai no caminho, codificado
      rotaParaOLog: '/certificados/{cnpj}', //                    no log, só o padrão da rota
      ...contexto,
      extrasDoLog: { cnpj },
      // 404: ou não há certificado ativo, ou a chave de teste está errada (FIS-02 §4.3). A dica vai
      // só para o log (a resposta fica limpa); o suporte confere com o GET /v2/fiscal/eu.
      extrasDaResposta: (status, corpo) => (status === 404 ? { possivelChaveDeTeste: true } : status < 300 ? validadeParaOLog(corpo) : {}),
    }
    const resposta = await this.cliente.enviar(pedidoHttp)
    if (resposta.status === 404) return null
    if (resposta.status >= 300) throw erroDaNotabig(resposta, contexto.idDaRequisicao)
    return this.cliente.lerResposta(pedidoHttp, resposta, () => lerCertificado(resposta.status, resposta.corpo, contexto.idDaRequisicao))
  }
}

// ============================================================================
// A porta EmissorFiscal falando com a NotaBig de verdade (fiscal FIS-03 §6.4:
// conferir; FIS-04 §6.7: emitir e consultar). Nenhum método repete o pedido.
//
// O pedido vai INTEIRO (inclusive campos que a plataforma não conhece). No log
// entram só o CNPJ (mascarado pelo cliente), a ref, o modelo e o ambiente:
// nunca o corpo, o XML nem os dados do destinatário.
// ============================================================================
import type { Contexto } from '../../aplicacao/portas/consulta-do-token'
import type { Conferencia, EmissorFiscal, NotaDoProvedor, PedidoDeNota } from '../../aplicacao/portas/emissor-fiscal'
import { ErroDoProvedor } from '../../dominio/erros'
import type { ClienteHttpNotabig } from './cliente-http'
import { erroDaNotabig } from './mapper-erros'
import { lerConferencia, lerNota } from './mapper-resposta'

// O que vai no log de toda chamada de nota (sem dado sensível).
function extrasDaNota(pedido: PedidoDeNota) {
  return { cnpj: pedido.emitente.cnpj, ref: pedido.ref ?? null, modelo: pedido.modelo, ambiente: pedido.ambiente }
}

export class EmissorNotabig implements EmissorFiscal {
  constructor(private readonly cliente: ClienteHttpNotabig) {}

  async conferir({ pedido, ...contexto }: Contexto & { pedido: PedidoDeNota }): Promise<Conferencia> {
    const resposta = await this.cliente.enviar({
      metodo: 'POST',
      caminho: '/nfe/conferir',
      rotaParaOLog: '/nfe/conferir',
      corpo: pedido,
      ...contexto, // idDaRequisicao, requisicaoId e quem
      extrasDoLog: extrasDaNota(pedido),
    })
    if (resposta.status >= 300) throw erroDaNotabig(resposta, contexto.idDaRequisicao)
    return lerConferencia(resposta.status, resposta.corpo, contexto.idDaRequisicao)
  }

  async emitir({ pedido, ...contexto }: Contexto & { pedido: PedidoDeNota }): Promise<NotaDoProvedor> {
    const resposta = await this.cliente.enviar({
      metodo: 'POST',
      caminho: '/nfe',
      rotaParaOLog: '/nfe',
      corpo: pedido, //                     o pedido INTEIRO, como veio
      ...contexto,
      extrasDoLog: { ...extrasDaNota(pedido), numero: pedido.numero, serie: pedido.serie },
      extrasDaResposta: (_status, corpo) => situacaoParaOLog(corpo),
    })
    if (resposta.status >= 300) throw erroDaNotabig(resposta, contexto.idDaRequisicao)
    // 200 = autorizada; 202 = processando (a Sefaz não respondeu a tempo). Outro 2xx não é esperado.
    if (resposta.status !== 200 && resposta.status !== 202)
      throw new ErroDoProvedor('INCERTO', `status ${resposta.status} inesperado na emissão`, resposta.status, [], {}, contexto.idDaRequisicao)
    return lerNota(resposta.status, resposta.corpo, contexto.idDaRequisicao)
  }

  async consultar({ cnpj, ref, ...contexto }: Contexto & { cnpj: string; ref: string }): Promise<NotaDoProvedor> {
    const resposta = await this.cliente.enviar({
      metodo: 'GET',
      // A ref vai no caminho (codificada: "teste/0001" vira "teste%2F0001") e o CNPJ na query.
      caminho: `/nfe/${encodeURIComponent(ref)}?cnpj=${encodeURIComponent(cnpj)}`,
      rotaParaOLog: '/nfe/{ref}',
      ...contexto,
      extrasDoLog: { cnpj, ref },
      // 404: a nota não existe ou a chave de teste está errada (DV-22). A dica vai só para o log.
      extrasDaResposta: (status, corpo) => (status === 404 ? { possivelChaveDeTeste: true } : situacaoParaOLog(corpo)),
    })
    if (resposta.status >= 300) throw erroDaNotabig(resposta, contexto.idDaRequisicao)
    return lerNota(resposta.status, resposta.corpo, contexto.idDaRequisicao)
  }
}

// Do corpo da resposta, só a situação vai para o log (nunca a nota).
function situacaoParaOLog(corpo: unknown): Record<string, unknown> {
  const situacao = typeof corpo === 'object' && corpo !== null ? (corpo as Record<string, unknown>).situacao : undefined
  return typeof situacao === 'string' ? { situacao } : {}
}

// ============================================================================
// A porta EmissorFiscal falando com a NotaBig de verdade (fiscal FIS-03 §6.4:
// conferir; FIS-04 §6.7: emitir e consultar; FIS-05 §6.6: cancelar e corrigir).
// Nenhum método repete o pedido.
//
// O pedido vai INTEIRO (inclusive campos que a plataforma não conhece). No log
// entram só o CNPJ (mascarado pelo cliente), a ref, o modelo e o ambiente:
// nunca o corpo, o XML nem os dados do destinatário.
// ============================================================================
import type { Contexto } from '../../aplicacao/portas/consulta-do-token'
import type {
  Conferencia, EmissorFiscal, InutilizacaoDoProvedor, NotaCancelada, NotaCorrigida, NotaDoProvedor, PedidoDeInutilizacao, PedidoDeNota,
} from '../../aplicacao/portas/emissor-fiscal'
import { ErroDoProvedor } from '../../dominio/erros'
import type { ClienteHttpNotabig, PedidoParaANotabig } from './cliente-http'
import { erroDaNotabig } from './mapper-erros'
import { lerConferencia, lerInutilizacao, lerNota, lerNotaCancelada, lerNotaCorrigida } from './mapper-resposta'

// O que vai no log de toda chamada de nota (sem dado sensível).
function extrasDaNota(pedido: PedidoDeNota) {
  return { cnpj: pedido.emitente.cnpj, ref: pedido.ref ?? null, modelo: pedido.modelo, ambiente: pedido.ambiente }
}

export class EmissorNotabig implements EmissorFiscal {
  constructor(private readonly cliente: ClienteHttpNotabig) {}

  async conferir({ pedido, ...contexto }: Contexto & { pedido: PedidoDeNota }): Promise<Conferencia> {
    // O pedido com nome: o mesmo objeto vai para o "lerResposta" (diagnóstico no log).
    const pedidoHttp: PedidoParaANotabig = {
      metodo: 'POST',
      caminho: '/nfe/conferir',
      rotaParaOLog: '/nfe/conferir',
      corpo: pedido,
      ...contexto, // idDaRequisicao, requisicaoId e quem
      extrasDoLog: extrasDaNota(pedido),
    }
    const resposta = await this.cliente.enviar(pedidoHttp)
    if (resposta.status >= 300) throw erroDaNotabig(resposta, contexto.idDaRequisicao)
    return this.cliente.lerResposta(pedidoHttp, resposta, () => lerConferencia(resposta.status, resposta.corpo, contexto.idDaRequisicao))
  }

  async emitir({ pedido, ...contexto }: Contexto & { pedido: PedidoDeNota }): Promise<NotaDoProvedor> {
    // O pedido com nome: o mesmo objeto vai para o "lerResposta" (diagnóstico no log).
    const pedidoHttp: PedidoParaANotabig = {
      metodo: 'POST',
      caminho: '/nfe',
      rotaParaOLog: '/nfe',
      corpo: pedido, //                     o pedido INTEIRO, como veio
      ...contexto,
      extrasDoLog: { ...extrasDaNota(pedido), numero: pedido.numero, serie: pedido.serie },
      extrasDaResposta: (_status, corpo) => situacaoParaOLog(corpo),
    }
    const resposta = await this.cliente.enviar(pedidoHttp)
    if (resposta.status >= 300) throw erroDaNotabig(resposta, contexto.idDaRequisicao)
    // 200 = autorizada; 202 = processando (a Sefaz não respondeu a tempo). Outro 2xx não é esperado.
    if (resposta.status !== 200 && resposta.status !== 202)
      throw new ErroDoProvedor('INCERTO', `status ${resposta.status} inesperado na emissão`, resposta.status, [], {}, contexto.idDaRequisicao)
    return this.cliente.lerResposta(pedidoHttp, resposta, () => lerNota(resposta.status, resposta.corpo, contexto.idDaRequisicao))
  }

  async consultar({ cnpj, ref, ...contexto }: Contexto & { cnpj: string; ref: string }): Promise<NotaDoProvedor> {
    // O pedido com nome: o mesmo objeto vai para o "lerResposta" (diagnóstico no log).
    const pedidoHttp: PedidoParaANotabig = {
      metodo: 'GET',
      // A ref vai no caminho (codificada: "teste/0001" vira "teste%2F0001") e o CNPJ na query.
      caminho: `/nfe/${encodeURIComponent(ref)}?cnpj=${encodeURIComponent(cnpj)}`,
      rotaParaOLog: '/nfe/{ref}',
      ...contexto,
      extrasDoLog: { cnpj, ref },
      // 404: a nota não existe ou a chave de teste está errada (DV-22). A dica vai só para o log.
      extrasDaResposta: (status, corpo) => (status === 404 ? { possivelChaveDeTeste: true } : situacaoParaOLog(corpo)),
    }
    const resposta = await this.cliente.enviar(pedidoHttp)
    if (resposta.status >= 300) throw erroDaNotabig(resposta, contexto.idDaRequisicao)
    return this.cliente.lerResposta(pedidoHttp, resposta, () => lerNota(resposta.status, resposta.corpo, contexto.idDaRequisicao))
  }

  // Cancela a nota autorizada (FIS-05 §6.6). Pedir de novo devolve o mesmo cancelamento.
  async cancelar({ cnpj, ref, justificativa, ...contexto }: Contexto & { cnpj: string; ref: string; justificativa: string }): Promise<NotaCancelada> {
    // O pedido com nome: o mesmo objeto vai para o "lerResposta" (diagnóstico no log).
    const pedidoHttp: PedidoParaANotabig = {
      metodo: 'POST',
      caminho: `/nfe/${encodeURIComponent(ref)}/cancelamento`,
      rotaParaOLog: '/nfe/{ref}/cancelamento',
      // O cnpj vai SEMPRE no corpo (D-1): evita o 409 "a ref existe em mais de um CNPJ".
      // A justificativa vai só aqui, no corpo; nunca no log.
      corpo: { justificativa, cnpj },
      ...contexto,
      extrasDoLog: { cnpj, ref },
      extrasDaResposta: (status, corpo) => (status === 404 ? { possivelChaveDeTeste: true } : situacaoParaOLog(corpo)),
      // "Fora do prazo → 501, repassado": uma resposta definitiva que o adaptador quer ler (D-7, D-8).
      statusDevolvidos: [501],
    }
    const resposta = await this.cliente.enviar(pedidoHttp)
    if (resposta.status >= 300) throw erroDaNotabig(resposta, contexto.idDaRequisicao, { evento: true })
    // Só o 200 é sucesso; outro 2xx é resposta inesperada.
    if (resposta.status !== 200) throw new ErroDoProvedor('INCERTO', `status ${resposta.status} inesperado no cancelamento`, resposta.status, [], {}, contexto.idDaRequisicao)
    return this.cliente.lerResposta(pedidoHttp, resposta, () => lerNotaCancelada(resposta.status, resposta.corpo, contexto.idDaRequisicao))
  }

  // Carta de correção (só NF-e). A NotaBig NÃO é idempotente aqui: cada pedido aceito gasta uma sequência.
  async corrigir({ cnpj, ref, correcao, ...contexto }: Contexto & { cnpj: string; ref: string; correcao: string }): Promise<NotaCorrigida> {
    // O pedido com nome: o mesmo objeto vai para o "lerResposta" (diagnóstico no log).
    const pedidoHttp: PedidoParaANotabig = {
      metodo: 'POST',
      caminho: `/nfe/${encodeURIComponent(ref)}/carta-correcao`,
      rotaParaOLog: '/nfe/{ref}/carta-correcao',
      corpo: { correcao, cnpj }, // a correção vai só no corpo; nunca no log
      ...contexto,
      extrasDoLog: { cnpj, ref },
      // No log: a situação e, se vier, a sequência da carta (número, sem texto).
      extrasDaResposta: (status, corpo) => (status === 404 ? { possivelChaveDeTeste: true } : { ...situacaoParaOLog(corpo), ...sequenciaParaOLog(corpo) }),
    }
    const resposta = await this.cliente.enviar(pedidoHttp)
    if (resposta.status >= 300) throw erroDaNotabig(resposta, contexto.idDaRequisicao, { evento: true })
    if (resposta.status !== 200) throw new ErroDoProvedor('INCERTO', `status ${resposta.status} inesperado na carta de correção`, resposta.status, [], {}, contexto.idDaRequisicao)
    return this.cliente.lerResposta(pedidoHttp, resposta, () => lerNotaCorrigida(resposta.status, resposta.corpo, contexto.idDaRequisicao))
  }

  // Inutiliza uma faixa (FIS-07 §6.2.3). O corpo vai com os nomes DA NotaBig; "modelo" e "ano" sempre.
  async inutilizar({ pedido, ...contexto }: Contexto & { pedido: PedidoDeInutilizacao }): Promise<InutilizacaoDoProvedor> {
    // O pedido com nome: o mesmo objeto vai para o "lerResposta" (diagnóstico no log).
    const pedidoHttp: PedidoParaANotabig = {
      metodo: 'POST',
      caminho: '/nfe/inutilizacao',
      rotaParaOLog: '/nfe/inutilizacao',
      corpo: {
        cnpj: pedido.cnpj, uf: pedido.uf, ambiente: pedido.ambiente, modelo: pedido.modelo, serie: pedido.serie,
        numero_inicial: pedido.numeroInicial, numero_final: pedido.numeroFinal, ano: pedido.ano,
        justificativa: pedido.justificativa, // só no corpo; nunca no log
      },
      ...contexto,
      extrasDoLog: {
        cnpj: pedido.cnpj, ambiente: pedido.ambiente, modelo: pedido.modelo, serie: pedido.serie, ano: pedido.ano,
        numeroInicial: pedido.numeroInicial, numeroFinal: pedido.numeroFinal,
      },
    }
    const resposta = await this.cliente.enviar(pedidoHttp)
    if (resposta.status >= 300) throw erroDaNotabig(resposta, contexto.idDaRequisicao, { inutilizacao: true })
    if (resposta.status !== 200) throw new ErroDoProvedor('INCERTO', `status ${resposta.status} inesperado na inutilização`, resposta.status, [], {}, contexto.idDaRequisicao)
    return this.cliente.lerResposta(pedidoHttp, resposta, () => lerInutilizacao(resposta.status, resposta.corpo, contexto.idDaRequisicao, pedido))
  }
}

// Do corpo da carta, só a sequência vai para o log (quando é um número).
function sequenciaParaOLog(corpo: unknown): Record<string, unknown> {
  const carta = typeof corpo === 'object' && corpo !== null ? (corpo as Record<string, unknown>).carta_correcao : undefined
  const sequencia = typeof carta === 'object' && carta !== null ? (carta as Record<string, unknown>).sequencia : undefined
  return typeof sequencia === 'number' ? { sequencia } : {}
}

// Do corpo da resposta, só a situação vai para o log (nunca a nota).
function situacaoParaOLog(corpo: unknown): Record<string, unknown> {
  const situacao = typeof corpo === 'object' && corpo !== null ? (corpo as Record<string, unknown>).situacao : undefined
  return typeof situacao === 'string' ? { situacao } : {}
}

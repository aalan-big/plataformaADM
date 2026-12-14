// ============================================================================
// EmissorFiscal em memória (fiscal FIS-03): guarda os pedidos recebidos e
// devolve o resultado (ou o erro) que o teste escolher. Sem rede.
// ============================================================================
import type { Contexto } from '../../aplicacao/portas/consulta-do-token'
import type {
  Conferencia, EmissorFiscal, EventoDoProvedor, InutilizacaoDoProvedor, NotaCancelada, NotaCorrigida, NotaDoProvedor, PedidoDeInutilizacao, PedidoDeNota,
} from '../../aplicacao/portas/emissor-fiscal'

// Uma conferência de exemplo, já nos nossos nomes (dados fictícios).
export function umaConferencia(mudar: Partial<Conferencia> = {}): Conferencia {
  return {
    confere: true, modelo: 55, chave: '3'.repeat(44), xml: '<NFe>exemplo-sem-assinatura</NFe>',
    itens: [{ numeroItem: 1, valorTotal: '10.00' }], totais: { valorProdutos: '10.00', valorNota: '10.00' }, ...mudar,
  }
}

// Uma nota de exemplo como a NotaBig devolveria, já nos nossos nomes.
export function umaNota(mudar: Partial<NotaDoProvedor> = {}): NotaDoProvedor {
  return {
    ref: 'teste-0001', situacao: 'AUTORIZADA', codigoSefaz: '100', motivo: 'Autorizado o uso da NF-e', chave: '3'.repeat(44),
    serie: 1, numero: 1, protocolo: '135260000000001', modelo: 55, jaExistia: false, ...mudar,
  }
}

export class EmissorEmMemoria implements EmissorFiscal {
  conferencias: (Contexto & { pedido: PedidoDeNota })[] = [] // cada chamada a conferir, em ordem
  resultadoDaConferencia: Conferencia = umaConferencia()
  erroDaConferencia: Error | null = null

  async conferir(pedido: Contexto & { pedido: PedidoDeNota }): Promise<Conferencia> {
    this.conferencias.push(pedido)
    if (this.erroDaConferencia) throw this.erroDaConferencia
    return this.resultadoDaConferencia
  }

  // ── Emissão e consulta (FIS-04) ──
  emissoes: (Contexto & { pedido: PedidoDeNota })[] = []
  consultas: (Contexto & { cnpj: string; ref: string })[] = []
  notaDaEmissao: NotaDoProvedor = umaNota()
  erroDaEmissao: Error | null = null
  notaDaConsulta: NotaDoProvedor = umaNota({ jaExistia: null })
  erroDaConsulta: Error | null = null

  async emitir(pedido: Contexto & { pedido: PedidoDeNota }): Promise<NotaDoProvedor> {
    this.emissoes.push(pedido)
    if (this.erroDaEmissao) throw this.erroDaEmissao
    return this.notaDaEmissao
  }

  async consultar(pedido: Contexto & { cnpj: string; ref: string }): Promise<NotaDoProvedor> {
    this.consultas.push(pedido)
    if (this.erroDaConsulta) throw this.erroDaConsulta
    return this.notaDaConsulta
  }

  // ── Eventos da nota (FIS-05) ──
  cancelamentos: (Contexto & { cnpj: string; ref: string; justificativa: string })[] = []
  cartas: (Contexto & { cnpj: string; ref: string; correcao: string })[] = []
  respostaDoCancelamento: NotaCancelada = {
    nota: umaNota({ situacao: 'CANCELADA', jaExistia: null }), jaEstavaCancelada: false, cancelamento: umEvento(),
  }
  erroDoCancelamento: Error | null = null
  respostaDaCarta: NotaCorrigida = { nota: umaNota({ jaExistia: null }), carta: umEvento({ sequencia: 1 }) }
  erroDaCarta: Error | null = null

  async cancelar(pedido: Contexto & { cnpj: string; ref: string; justificativa: string }): Promise<NotaCancelada> {
    this.cancelamentos.push(pedido)
    if (this.erroDoCancelamento) throw this.erroDoCancelamento
    return this.respostaDoCancelamento
  }

  async corrigir(pedido: Contexto & { cnpj: string; ref: string; correcao: string }): Promise<NotaCorrigida> {
    this.cartas.push(pedido)
    if (this.erroDaCarta) throw this.erroDaCarta
    return this.respostaDaCarta
  }

  // ── Inutilização (FIS-07) ──
  inutilizacoes: (Contexto & { pedido: PedidoDeInutilizacao })[] = []
  erroDaInutilizacao: Error | null = null
  respostaDaInutilizacao: Partial<InutilizacaoDoProvedor> = { codigoSefaz: '102', motivo: 'Inutilizacao de numero homologado', protocolo: '323260000500001' }

  // Devolve a faixa PEDIDA com o código, o motivo e o protocolo escolhidos pelo teste.
  async inutilizar(pedido: Contexto & { pedido: PedidoDeInutilizacao }): Promise<InutilizacaoDoProvedor> {
    this.inutilizacoes.push(pedido)
    if (this.erroDaInutilizacao) throw this.erroDaInutilizacao
    const p = pedido.pedido
    return {
      cnpj: p.cnpj, ambiente: p.ambiente, modelo: p.modelo, serie: p.serie, ano: p.ano, numeroInicial: p.numeroInicial, numeroFinal: p.numeroFinal,
      jaEstavaInutilizada: false, codigoSefaz: null, motivo: null, protocolo: null, ...this.respostaDaInutilizacao,
    }
  }
}

// Um evento registrado de exemplo (dados fictícios), já nos nossos nomes.
export function umEvento(mudar: Partial<EventoDoProvedor> = {}): EventoDoProvedor {
  return { sequencia: null, codigoSefaz: '135', motivo: 'Evento registrado e vinculado a NF-e', protocolo: '135260000000099', ...mudar }
}

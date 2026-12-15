// ============================================================================
// Caso de uso: conferir uma NF-e na NotaBig SEM emitir — POST /v2/fiscal/nfe/conferir
// (fiscal FIS-03 §6.3).
//
// A NotaBig refaz a conta centavo a centavo (camada "conta") e confere as
// regras da Sefaz que dá para checar antes (camada "regras"). Nada é gravado,
// nenhum número é reservado e a Sefaz não é chamada.
// ============================================================================
import { exigirAmbienteLiberado } from '../dominio/ambiente'
import {
  ErroDoProvedor, notaRecusadaNaConferencia, respostaInesperadaDaNotabig, traduzirErroDoProvedor,
} from '../dominio/erros'
import { exigirModeloLiberado } from '../dominio/tipo-documento'
import { exigirNotabigConfigurada, type OpcoesDoFiscal } from './opcoes-do-fiscal'
import type { Contexto } from './portas/consulta-do-token'
import type { Conferencia, EmissorFiscal, PedidoDeNota } from './portas/emissor-fiscal'

export class ConferirNota {
  constructor(
    private readonly emissor: EmissorFiscal,
    private readonly opcoes: OpcoesDoFiscal,
  ) {}

  async executar(entrada: Contexto & { pedido: PedidoDeNota }): Promise<Conferencia> {
    // As travas, NESTA ordem, todas antes de chamar a NotaBig:
    exigirNotabigConfigurada(this.opcoes) //                                        1. sem configuração → 503
    exigirModeloLiberado(entrada.pedido.modelo) //                                   2. NFC-e ainda não → 409
    exigirAmbienteLiberado(entrada.pedido.ambiente, this.opcoes.ambientesLiberados) // 3. só homologação → 409 (D-1)

    try {
      return await this.emissor.conferir(entrada)
    } catch (erro) {
      if (!(erro instanceof ErroDoProvedor)) throw erro // bug: vira 500 no filtro da plataforma
      // A recusa da conferência (camada conta, regras ou sem camada) → 422 com a lista de campos.
      if (erro.desfecho === 'RECUSADO_ANTES_DA_SEFAZ') throw notaRecusadaNaConferencia(erro)
      // A conferência não vai à Sefaz nem fica "em andamento": se isso vier, a resposta é estranha.
      if (erro.desfecho === 'RECUSADO_PELA_SEFAZ' || erro.desfecho === 'EM_ANDAMENTO') throw respostaInesperadaDaNotabig()
      // O resto é a tabela comum. Um POST não procura recurso: 404 = configuração errada.
      throw traduzirErroDoProvedor(erro, { quando404: 'CONFIGURACAO_INVALIDA', permissao: 'nfe:emitir' })
    }
  }
}

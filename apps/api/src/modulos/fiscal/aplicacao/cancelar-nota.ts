// ============================================================================
// Caso de uso: cancelar uma NF-e autorizada — POST /v2/fiscal/nfe/{ref}/cancelamento
// (fiscal FIS-05 §6.4). Mesmo cuidado da emissão ("registrar antes, confirmar depois"):
//
// 1. Grava o NOSSO registro do evento em ENVIANDO ANTES de chamar a NotaBig
//    (cada gravação é atômica; nenhuma transação fica aberta durante o HTTP).
// 2. Chama a NotaBig (sem retentativa). Pedir de novo devolve o mesmo
//    cancelamento: repetir é seguro.
// 3. Sucesso: evento REGISTRADO e a nota passa a CANCELADA (pelo ConfirmarNota).
//    Erro: só o evento muda; a nota NÃO (D-5).
// ============================================================================
import {
  emitenteSemCertificado, ErroDoProvedor, eventoEmProcessamento, eventoRecusadoPelaNotabig, notaNaoAutorizada, notaNaoEncontrada,
  prazoDeCancelamentoEncerrado, respostaInesperadaDaNotabig, traduzirErroDoProvedor, traduzirRecusaDoEvento,
} from '../dominio/erros'
import { situacaoAntesDeEnviarOEvento } from '../dominio/evento'
import type { ErroDeNegocio } from '../../../plataforma/erros/erro-de-negocio'
import type { ConfirmarNota } from './confirmar-nota'
import { hashDoTexto } from './hash-do-texto'
import { exigirNotabigConfigurada, type OpcoesDoFiscal } from './opcoes-do-fiscal'
import type { Contexto } from './portas/consulta-do-token'
import type { EmissorFiscal, EventoDoProvedor, NotaCancelada, NotaDoProvedor } from './portas/emissor-fiscal'
import type { RegistroDeEventos, RegistroDoEvento } from './portas/registro-de-eventos'
import type { RegistroDaNota, RegistroDeNotas } from './portas/registro-de-notas'
import type { ResultadoDoEvento } from './resultado-do-evento'

// O que o cancelamento devolve ao controller.
export type ResultadoDoCancelamento = {
  nota: NotaDoProvedor //               campos DA AUTORIZAÇÃO (é o que a NotaBig devolve fora do "cancelamento")
  jaEstavaCancelada: boolean
  cancelamento: EventoDoProvedor //     código, motivo e protocolo DO EVENTO
  registro: RegistroDaNota | null //    só com FISCAL_ANEXAR_REGISTRO=true (e se a nota tem registro nosso)
  evento: RegistroDoEvento | null //    só com FISCAL_ANEXAR_REGISTRO=true
}

export class CancelarNota {
  constructor(
    private readonly emissor: EmissorFiscal,
    private readonly registros: RegistroDeNotas,
    private readonly eventos: RegistroDeEventos,
    private readonly confirmar: ConfirmarNota,
    private readonly resultado: ResultadoDoEvento,
    private readonly opcoes: OpcoesDoFiscal,
  ) {}

  async executar(entrada: Contexto & { cnpj: string; ref: string; justificativa: string }): Promise<ResultadoDoCancelamento> {
    const { cnpj, ref, idDaRequisicao } = entrada
    exigirNotabigConfigurada(this.opcoes) // sem configuração → 503, sem gravar nem chamar

    // O registro da nota pode não existir: a nota pode ter sido emitida fora desta plataforma (D-2).
    const nota = await this.registros.buscar({ cnpj, ref })
    const hash = hashDoTexto(entrada.justificativa) // só o hash vai para o banco (D-3)

    // Gravação ANTES da chamada. O cancelamento de uma nota é UMA linha (ordem 1).
    let evento = await this.eventos.buscarCancelamento({ cnpj, ref })
    if (evento === null) {
      evento = await this.eventos.criarEnviando({
        notaId: nota?.id ?? null, cnpjEmitente: cnpj, ref, tipo: 'CANCELAMENTO', hashDoTexto: hash, idDaRequisicao, ordem: 1,
      })
      // null = outra chamada criou o mesmo cancelamento neste instante: ela é quem chama a NotaBig.
      if (evento === null) throw eventoEmProcessamento()
    } else if (situacaoAntesDeEnviarOEvento(evento.situacao) === 'ENVIANDO') {
      // Reenvio de verdade (depois de falha ou recusa).
      evento = await this.eventos.atualizar(evento.id, { situacao: 'ENVIANDO', hashDoTexto: hash, idDaRequisicao })
    } // REGISTRADO: não grava; a NotaBig devolve o mesmo cancelamento (jaEstavaCancelada: true).

    let resposta: NotaCancelada
    try {
      resposta = await this.emissor.cancelar({ ...entrada, cnpj, ref })
    } catch (erro) {
      if (!(erro instanceof ErroDoProvedor)) throw erro
      const traduzido = this.traduzir(erro, ref, cnpj)
      await this.resultado.erro(evento, erro, traduzido, idDaRequisicao) // a nota NÃO muda (D-5)
      throw traduzido
    }

    // Sucesso: o evento fica REGISTRADO e a nota vira CANCELADA (AUTORIZADA → CANCELADA é permitido).
    const eventoFinal = await this.resultado.registrado(evento, resposta.cancelamento, idDaRequisicao)
    const notaFinal = await this.confirmar.aplicar(nota, resposta.nota, idDaRequisicao)
    return {
      nota: resposta.nota,
      jaEstavaCancelada: resposta.jaEstavaCancelada,
      cancelamento: resposta.cancelamento,
      registro: this.opcoes.anexarRegistro ? notaFinal : null,
      evento: this.opcoes.anexarRegistro ? eventoFinal : null,
    }
  }

  // Tabela §4.3 da FIS-05 (cancelamento): do erro da NotaBig para o nosso código.
  private traduzir(erro: ErroDoProvedor, ref: string, cnpj: string): ErroDeNegocio {
    switch (erro.desfecho) {
      case 'RECUSADO_PELA_SEFAZ':
        // HTTP 501 da NotaBig (sem código nem motivo da Sefaz) → mensagem curta; senão, pela tabela.
        if (erro.extras.prazoEncerrado === true) return prazoDeCancelamentoEncerrado(null)
        return traduzirRecusaDoEvento('CANCELAMENTO', {
          codigoSefaz: typeof erro.extras.codigoSefaz === 'string' ? erro.extras.codigoSefaz : null,
          motivo: typeof erro.extras.motivo === 'string' ? erro.extras.motivo : null,
        })
      case 'RECUSADO_ANTES_DA_SEFAZ':
        // Os 422 "sem camada" reconhecidos pelo texto (premissa D-9). Os motivos de carta não valem aqui.
        if (erro.extras.motivoLocal === 'NOTA_NAO_AUTORIZADA') return notaNaoAutorizada(ref, cnpj)
        if (erro.extras.motivoLocal === 'EMITENTE_SEM_CERTIFICADO') return emitenteSemCertificado()
        return eventoRecusadoPelaNotabig(erro)
      case 'NAO_ENCONTRADO':
        return notaNaoEncontrada()
      case 'EM_ANDAMENTO':
        return respostaInesperadaDaNotabig() // 409 "ref em mais de um CNPJ": não deveria acontecer (D-1)
      default:
        return traduzirErroDoProvedor(erro, {
          quando404: notaNaoEncontrada(),
          permissao: 'nfe:cancelar',
          mensagemSemResposta: 'O cancelamento pode ter sido registrado na Sefaz. Repita o MESMO pedido: se ele já foi registrado, a NotaBig devolve o cancelamento.',
        })
    }
  }
}

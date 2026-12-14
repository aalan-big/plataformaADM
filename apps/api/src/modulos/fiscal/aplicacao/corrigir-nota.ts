// ============================================================================
// Caso de uso: carta de correção (CC-e) — POST /v2/fiscal/nfe/{ref}/carta-correcao
// (fiscal FIS-05 §6.5). Só NF-e (modelo 55); no máximo 20 por nota; a carta
// mais recente substitui as anteriores.
//
// A NotaBig NÃO é idempotente na carta (DV-43): cada pedido aceito gasta uma
// sequência e não há Idempotency-Key. Por isso a regra local (D-4):
// - a carta anterior ficou ENVIANDO (sem resposta confiável) e o texto é o MESMO
//   → é reenvio: usa a mesma linha;
// - ficou ENVIANDO e o texto é OUTRO → 409, sem chamar (duas cartas "no escuro"
//   deixariam incerto qual ficou valendo);
// - nos outros casos → carta nova, com a próxima "ordem".
// ============================================================================
import {
  cartaAnteriorSemResposta, cartaNaoPermitidaNoCupom, emitenteSemCertificado, ErroDoProvedor, eventoEmProcessamento, eventoRecusadoPelaNotabig,
  limiteDeCartasAtingido, notaNaoAutorizada, notaNaoEncontrada, respostaInesperadaDaNotabig, traduzirErroDoProvedor, traduzirRecusaDoEvento,
} from '../dominio/erros'
import { MAXIMO_DE_CARTAS } from '../dominio/evento'
import { MODELO } from '../dominio/tipo-documento'
import type { ErroDeNegocio } from '../../../plataforma/erros/erro-de-negocio'
import type { ConfirmarNota } from './confirmar-nota'
import { hashDoTexto } from './hash-do-texto'
import { exigirNotabigConfigurada, type OpcoesDoFiscal } from './opcoes-do-fiscal'
import type { Contexto } from './portas/consulta-do-token'
import type { EmissorFiscal, EventoDoProvedor, NotaCorrigida, NotaDoProvedor } from './portas/emissor-fiscal'
import type { RegistroDeEventos, RegistroDoEvento } from './portas/registro-de-eventos'
import type { RegistroDaNota, RegistroDeNotas } from './portas/registro-de-notas'
import type { ResultadoDoEvento } from './resultado-do-evento'

// O que a carta devolve ao controller.
export type ResultadoDaCarta = {
  nota: NotaDoProvedor
  carta: EventoDoProvedor //          sequência (se a NotaBig mandar), código, motivo e protocolo do evento
  registro: RegistroDaNota | null //  só com FISCAL_ANEXAR_REGISTRO=true
  evento: RegistroDoEvento | null //  só com FISCAL_ANEXAR_REGISTRO=true
}

export class CorrigirNota {
  constructor(
    private readonly emissor: EmissorFiscal,
    private readonly registros: RegistroDeNotas,
    private readonly eventos: RegistroDeEventos,
    private readonly confirmar: ConfirmarNota,
    private readonly resultado: ResultadoDoEvento,
    private readonly opcoes: OpcoesDoFiscal,
  ) {}

  async executar(entrada: Contexto & { cnpj: string; ref: string; correcao: string }): Promise<ResultadoDaCarta> {
    const { cnpj, ref, idDaRequisicao } = entrada
    exigirNotabigConfigurada(this.opcoes)

    // 1. O cupom (modelo 65) não aceita carta: recusa sem gravar nem chamar.
    const nota = await this.registros.buscar({ cnpj, ref })
    if (nota?.modelo === MODELO.NFCE) throw cartaNaoPermitidaNoCupom()

    // 2. As cartas desta nota, da mais recente para a mais antiga.
    const hash = hashDoTexto(entrada.correcao)
    const cartas = await this.eventos.listarCartas({ cnpj, ref })
    const ultima = cartas[0] ?? null

    // 3. Já temos 20 cartas registradas com sequência conhecida: o limite da Sefaz.
    const registradas = cartas.filter(carta => carta.situacao === 'REGISTRADO' && carta.sequencia !== null).length
    if (registradas >= MAXIMO_DE_CARTAS) throw limiteDeCartasAtingido()

    // 4. Escolha da linha (D-4).
    let evento: RegistroDoEvento | null
    if (ultima?.situacao === 'ENVIANDO') {
      // Mesmo texto: reenvio da carta que ficou sem resposta. Outro texto: 409 sem chamar.
      if (ultima.hashDoTexto !== hash) throw cartaAnteriorSemResposta()
      evento = await this.eventos.atualizar(ultima.id, { situacao: 'ENVIANDO', idDaRequisicao })
    } else {
      // Carta nova, com a próxima ordem. Duas cartas ao mesmo tempo disputam a MESMA ordem no banco:
      // só uma grava; a outra recebe null e o 409, sem chamar a NotaBig.
      evento = await this.eventos.criarEnviando({
        notaId: nota?.id ?? null, cnpjEmitente: cnpj, ref, tipo: 'CARTA_DE_CORRECAO', hashDoTexto: hash, idDaRequisicao,
        ordem: (ultima?.ordem ?? 0) + 1,
      })
      if (evento === null) throw eventoEmProcessamento()
    }

    // 5. Chama a NotaBig.
    let resposta: NotaCorrigida
    try {
      resposta = await this.emissor.corrigir({ ...entrada, cnpj, ref })
    } catch (erro) {
      if (!(erro instanceof ErroDoProvedor)) throw erro
      const traduzido = this.traduzir(erro, ref, cnpj)
      await this.resultado.erro(evento, erro, traduzido, idDaRequisicao) // a nota NÃO muda (D-5)
      throw traduzido
    }

    // 6. Sucesso: evento REGISTRADO (com a sequência, se veio) e a nota continua AUTORIZADA (só atualiza).
    const eventoFinal = await this.resultado.registrado(evento, resposta.carta, idDaRequisicao)
    const notaFinal = await this.confirmar.aplicar(nota, resposta.nota, idDaRequisicao)
    return {
      nota: resposta.nota,
      carta: resposta.carta,
      registro: this.opcoes.anexarRegistro ? notaFinal : null,
      evento: this.opcoes.anexarRegistro ? eventoFinal : null,
    }
  }

  // Tabela §4.3 da FIS-05 (carta): do erro da NotaBig para o nosso código.
  private traduzir(erro: ErroDoProvedor, ref: string, cnpj: string): ErroDeNegocio {
    switch (erro.desfecho) {
      case 'RECUSADO_PELA_SEFAZ':
        // 784 (cupom) vira 409 pela tabela REJEICOES_DE_EVENTO; os outros, 422 CARTA_RECUSADA_PELA_SEFAZ.
        return traduzirRecusaDoEvento('CARTA_DE_CORRECAO', {
          codigoSefaz: typeof erro.extras.codigoSefaz === 'string' ? erro.extras.codigoSefaz : null,
          motivo: typeof erro.extras.motivo === 'string' ? erro.extras.motivo : null,
        })
      case 'RECUSADO_ANTES_DA_SEFAZ':
        if (erro.extras.motivoLocal === 'NOTA_NAO_AUTORIZADA') return notaNaoAutorizada(ref, cnpj)
        if (erro.extras.motivoLocal === 'EMITENTE_SEM_CERTIFICADO') return emitenteSemCertificado()
        if (erro.extras.motivoLocal === 'LIMITE_DE_CARTAS_ATINGIDO') return limiteDeCartasAtingido()
        if (erro.extras.motivoLocal === 'CARTA_NAO_PERMITIDA_NO_CUPOM') return cartaNaoPermitidaNoCupom()
        return eventoRecusadoPelaNotabig(erro)
      case 'NAO_ENCONTRADO':
        return notaNaoEncontrada()
      case 'EM_ANDAMENTO':
        return respostaInesperadaDaNotabig()
      default:
        return traduzirErroDoProvedor(erro, {
          quando404: notaNaoEncontrada(),
          permissao: 'nfe:corrigir',
          mensagemSemResposta: 'A carta pode ter sido registrada na Sefaz. Repita o pedido com o MESMO texto para confirmar.',
        })
    }
  }
}

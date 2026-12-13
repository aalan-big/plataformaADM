// ============================================================================
// Caso de uso: emitir uma NF-e pela NotaBig — POST /v2/fiscal/nfe
// (fiscal FIS-04 §6.4, decisão E2: "registrar antes, confirmar depois").
//
// 1. Confere tudo o que dá para conferir aqui (configuração, modelo, ambiente,
//    a ref já usada com outro número) SEM gravar nem chamar.
// 2. Grava ENVIANDO ANTES de chamar a NotaBig (cada gravação é atômica e já
//    confirmada: nenhuma transação fica aberta durante a chamada HTTP).
// 3. Chama a NotaBig (sem retentativa) e aplica o resultado pelo ConfirmarNota.
// Se a resposta se perder, o registro mostra ENVIANDO: a nota PODE existir lá,
// e reenviar com a MESMA ref é seguro (a NotaBig devolve a mesma nota).
// ============================================================================
import { exigirAmbienteLiberado } from '../dominio/ambiente'
import {
  ambienteNaoLiberadoPelaNotabig, emitenteSemCertificado, ErroDoProvedor, notaDenegadaPelaSefaz, notaRecusadaNaConferencia,
  numeroJaUsado, refEmProcessamento, refJaUsadaComOutroNumero, respostaInesperadaDaNotabig, traduzirErroDoProvedor, traduzirRejeicaoDaSefaz,
} from '../dominio/erros'
import { situacaoAntesDeEnviar } from '../dominio/nota'
import { exigirModeloLiberado } from '../dominio/tipo-documento'
import type { ErroDeNegocio } from '../../../plataforma/erros/erro-de-negocio'
import type { ConfirmarNota } from './confirmar-nota'
import { exigirNotabigConfigurada, type OpcoesDoFiscal } from './opcoes-do-fiscal'
import type { Contexto } from './portas/consulta-do-token'
import type { EmissorFiscal, NotaDoProvedor, PedidoDeNota } from './portas/emissor-fiscal'
import type { RegistroDaNota, RegistroDeNotas } from './portas/registro-de-notas'

// O que a emissão e a consulta devolvem ao controller.
export type ResultadoDaNota = {
  nota: NotaDoProvedor
  orientacao: string | null //      só com PROCESSANDO (D-6)
  registro: RegistroDaNota | null // só com FISCAL_ANEXAR_REGISTRO=true (U5)
}

// Onde consultar a nota (a ref vai codificada, porque fica no caminho da URL).
const ondeConsultar = (ref: string, cnpj: string) => `GET /v2/fiscal/nfe/${encodeURIComponent(ref)}?cnpj=${cnpj}`

// A orientação ao admin quando a Sefaz ainda não respondeu (a NotaBig consulta sozinha a cada minuto).
export function orientacaoDa(nota: NotaDoProvedor, cnpj: string): string | null {
  return nota.situacao === 'PROCESSANDO'
    ? `A Sefaz ainda não respondeu. Consulte ${ondeConsultar(nota.ref, cnpj)} em alguns instantes.`
    : null
}

export class EmitirNota {
  constructor(
    private readonly emissor: EmissorFiscal,
    private readonly registros: RegistroDeNotas,
    private readonly confirmar: ConfirmarNota,
    private readonly opcoes: OpcoesDoFiscal,
  ) {}

  async executar(entrada: Contexto & { pedido: PedidoDeNota }): Promise<ResultadoDaNota & { criadoAgora: boolean }> {
    const { pedido, idDaRequisicao } = entrada
    // O schema da rota exige a ref na emissão; aqui ela já é texto.
    const ref = pedido.ref as string
    const cnpj = pedido.emitente.cnpj

    // 1. Travas sem gravar nem chamar (409 ou 503).
    exigirNotabigConfigurada(this.opcoes)
    exigirModeloLiberado(pedido.modelo)
    exigirAmbienteLiberado(pedido.ambiente, this.opcoes.ambientesLiberados)

    // 2. A ref é a identidade da nota: com outros valores, é outra nota → recusa (D-8 inclui o ambiente).
    let registro = await this.registros.buscar({ cnpj, ref })
    if (registro && (registro.numero !== pedido.numero || registro.serie !== pedido.serie
      || registro.modelo !== pedido.modelo || registro.ambiente !== pedido.ambiente))
      throw refJaUsadaComOutroNumero(registro)

    // 3. Grava ANTES de chamar.
    let criadoAgora = false
    if (registro === null) {
      registro = await this.registros.criarEnviando({
        cnpjEmitente: cnpj, modelo: pedido.modelo, ambiente: pedido.ambiente, ref, serie: pedido.serie, numero: pedido.numero, idDaRequisicao,
      })
      // null = outra chamada criou a mesma (cnpj, ref) neste instante: ela é quem emite (D-3).
      if (registro === null) throw refEmProcessamento()
      criadoAgora = true
    } else if (situacaoAntesDeEnviar(registro.situacao) === 'ENVIANDO') {
      // Reenvio de verdade (depois de falha, recusa ou rejeição corrigida).
      registro = await this.registros.atualizar(registro.id, { situacao: 'ENVIANDO', idDaRequisicao })
    } // AUTORIZADA, PROCESSANDO, DENEGADA, CANCELADA: não rebaixa (a NotaBig devolve a mesma nota).

    // 4. Chama a NotaBig e aplica o resultado.
    let nota: NotaDoProvedor
    try {
      nota = await this.emissor.emitir(entrada)
    } catch (erro) {
      if (!(erro instanceof ErroDoProvedor)) throw erro
      const traduzido = this.traduzir(erro, ref, cnpj)
      // No registro RECUSADA, o motivo é o texto da NotaBig (recusa da nota) ou o nosso código.
      const motivo = erro.desfecho === 'RECUSADO_ANTES_DA_SEFAZ' ? erro.message : traduzido.codigo
      await this.confirmar.aplicarErro(registro, erro, motivo, idDaRequisicao)
      throw traduzido
    }
    const atualizado = await this.confirmar.aplicar(registro, nota, idDaRequisicao)
    return {
      criadoAgora,
      nota,
      orientacao: orientacaoDa(nota, cnpj),
      registro: this.opcoes.anexarRegistro ? atualizado : null,
    }
  }

  // Tabela §4.3 da FIS-04: do erro da NotaBig para o nosso código.
  private traduzir(erro: ErroDoProvedor, ref: string, cnpj: string): ErroDeNegocio {
    switch (erro.desfecho) {
      case 'RECUSADO_PELA_SEFAZ': {
        const nota = erro.extras.nota as NotaDoProvedor | undefined
        // REJEITADA: o código da Sefaz decide entre a rejeição comum (422) e o número queimado (409, dominio/erros.ts).
        // O registro NÃO muda por causa disto: ele vira REJEITADA no ConfirmarNota, como sempre.
        if (nota?.situacao === 'REJEITADA') return traduzirRejeicaoDaSefaz(nota)
        if (nota?.situacao === 'DENEGADA') return notaDenegadaPelaSefaz(nota)
        return respostaInesperadaDaNotabig() // a Sefaz recusou, mas a nota não veio como esperado
      }
      case 'RECUSADO_ANTES_DA_SEFAZ':
        // Os 422 "sem camada" que a infra reconheceu pelo texto (premissa DV-26) viram 409.
        if (erro.extras.motivoLocal === 'NUMERO_JA_USADO') return numeroJaUsado(erro.message)
        if (erro.extras.motivoLocal === 'EMITENTE_SEM_CERTIFICADO') return emitenteSemCertificado()
        if (erro.extras.motivoLocal === 'AMBIENTE_NAO_LIBERADO') return ambienteNaoLiberadoPelaNotabig(erro.message)
        return notaRecusadaNaConferencia(erro) // conta, regras ou sem camada (como na FIS-03)
      case 'EM_ANDAMENTO':
        return refEmProcessamento()
      default:
        // Tabela comum. Sem resposta: a nota PODE ter sido emitida; a mensagem diz como conferir.
        return traduzirErroDoProvedor(erro, {
          quando404: 'CONFIGURACAO_INVALIDA',
          permissao: 'nfe:emitir',
          mensagemSemResposta: `A nota pode ter sido emitida. Repita com a mesma ref ou consulte ${ondeConsultar(ref, cnpj)}.`,
        })
    }
  }
}

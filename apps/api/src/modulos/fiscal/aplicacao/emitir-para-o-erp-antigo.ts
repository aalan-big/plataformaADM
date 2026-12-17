// ============================================================================
// Caso de uso: emitir uma NF-e para o ERP que chama a rota ANTIGA (fiscal FIS-13 §6.4).
//
// Faz o que o legado fazia antes de chamar a emissora, na MESMA ordem, e depois delega ao
// EmitirNota (FIS-04/07):
//   1. idempotência (X-Idempotency-Key)  2. CNPJ do payload  3. duplicidade suspeita  4. emitir
// Na rejeição ou denegação da Sefaz o EmitirNota lança erro; para o ERP isso NÃO é erro HTTP
// (o legado devolvia 201 com status "erro"), então aqui devolvemos a nota que ficou registrada.
// ============================================================================
import { cnpjDiferenteDaLicenca, chaveDeIdempotenciaJaUsada, notaDuplicadaSuspeita } from '../dominio/erros'
import { textoDaAssinatura } from '../dominio/assinatura-da-nota'
import { ErroDeNegocio } from '../../../plataforma/erros/erro-de-negocio'
import type { EmitirNota } from './emitir-nota'
import { hashDaAssinatura } from './hash-da-assinatura'
import { daNotabig, doRegistro, type NotaDoErp } from './nota-do-erp'
import type { AssinaturasDasNotas } from './portas/assinaturas-das-notas'
import type { Contexto } from './portas/consulta-do-token'
import type { PedidoDeNota } from './portas/emissor-fiscal'
import type { IdempotenciaDoErp } from './portas/idempotencia-do-erp'
import type { RegistroDeNotas } from './portas/registro-de-notas'
import type { Relogio } from './portas/relogio'

// Os erros do EmitirNota que, para o ERP, são "a Sefaz recusou" (e não falha da chamada).
const RECUSAS_DA_SEFAZ = new Set(['NOTA_REJEITADA_PELA_SEFAZ', 'NUMERO_JA_USADO', 'NUMERO_INUTILIZADO', 'NOTA_DENEGADA_PELA_SEFAZ'])
const UMA_HORA_EM_MS = 60 * 60 * 1000

export type EntradaDaEmissaoAntiga = Contexto & {
  licencaId: string
  cnpj: string //                                    o da ficha
  ambiente: number //                                o da ficha
  ref: string
  payloadOriginal: Record<string, unknown> //        o que o ERP mandou (a assinatura sai DELE, não do pedido traduzido)
  pedido: PedidoDeNota //                            o pedido já traduzido para a NotaBig
  chaveDeIdempotencia?: string
  confirmouDuplicidade: boolean //                   X-Confirmar-Duplicidade
}

export class EmitirParaOErpAntigo {
  constructor(
    private readonly emitirNota: EmitirNota,
    private readonly registros: RegistroDeNotas,
    private readonly idempotencia: IdempotenciaDoErp,
    private readonly assinaturas: AssinaturasDasNotas,
    private readonly relogio: Relogio,
  ) {}

  async executar(entrada: EntradaDaEmissaoAntiga): Promise<NotaDoErp> {
    const { licencaId, cnpj, ambiente, ref, chaveDeIdempotencia } = entrada

    // 1. Idempotência: antes de tudo (uma repetição não é venda nova).
    if (chaveDeIdempotencia) {
      const gravada = await this.idempotencia.buscar(licencaId, chaveDeIdempotencia)
      if (gravada) {
        if (gravada.operacao !== 'EMISSAO' || gravada.ref !== ref) throw chaveDeIdempotenciaJaUsada()
        return gravada.resultado as NotaDoErp
      }
    }

    // 2. O emitente do payload tem de ser o da ficha. Vazio passa (a ponte preenche com o da ficha).
    const doPayload = String((entrada.payloadOriginal.emitente as { cnpj?: unknown } | undefined)?.cnpj ?? entrada.payloadOriginal.cnpj_emitente ?? '').replace(/\D/g, '')
    if (doPayload && doPayload !== cnpj) throw cnpjDiferenteDaLicenca()

    // 3. Duplicidade suspeita. Reenvio de uma ref que já foi aceita não conta (a nota já existe).
    const registro = await this.registros.buscar({ cnpj, ref })
    const reenvio = registro !== null && (registro.situacao === 'AUTORIZADA' || registro.situacao === 'PROCESSANDO')
    const assinatura = hashDaAssinatura(textoDaAssinatura(licencaId, 'NFE', entrada.payloadOriginal))
    if (!entrada.confirmouDuplicidade && !reenvio) {
      const agora = this.relogio.agora()
      const anterior = await this.assinaturas.buscarRecente({
        licencaId, assinatura, ambiente, refDiferenteDe: ref, desde: new Date(agora.getTime() - UMA_HORA_EM_MS),
      })
      if (anterior) throw notaDuplicadaSuspeita(anterior.ref, Math.max(1, Math.round((agora.getTime() - anterior.criadaEm.getTime()) / 60000)))
    }

    // 4. Emite pela NotaBig.
    const nota = await this.emitir(entrada)

    // 5. Só a nota aceita entra na assinatura; a idempotência grava qualquer resultado (como o legado).
    if (nota.situacao === 'AUTORIZADA' || nota.situacao === 'PROCESSANDO')
      await this.assinaturas.gravar({ licencaId, assinatura, ref, ambiente, criadaEm: this.relogio.agora() })
    if (chaveDeIdempotencia) {
      // Se outra chamada gravou a mesma chave neste instante, vale a dela (a primeira a gravar vence).
      const vencedora = await this.idempotencia.gravar({ licencaId, chave: chaveDeIdempotencia, operacao: 'EMISSAO', ref, resultado: nota })
      if (vencedora.operacao !== 'EMISSAO' || vencedora.ref !== ref) throw chaveDeIdempotenciaJaUsada()
      return vencedora.resultado as NotaDoErp
    }
    return nota
  }

  private async emitir(entrada: EntradaDaEmissaoAntiga): Promise<NotaDoErp> {
    try {
      const resultado = await this.emitirNota.executar({
        idDaRequisicao: entrada.idDaRequisicao, requisicaoId: entrada.requisicaoId, quem: entrada.quem, pedido: entrada.pedido,
      })
      return daNotabig(resultado.nota, entrada.ambiente)
    } catch (erro) {
      if (!(erro instanceof ErroDeNegocio) || !RECUSAS_DA_SEFAZ.has(erro.codigo)) throw erro
      // A Sefaz recusou: o registro guarda a rejeição ou a denegação. Para o ERP isso é uma resposta, não um erro.
      const registro = await this.registros.buscar({ cnpj: entrada.cnpj, ref: entrada.ref })
      const nota = registro ? doRegistro(registro) : null
      if (!nota) throw erro
      return nota
    }
  }
}

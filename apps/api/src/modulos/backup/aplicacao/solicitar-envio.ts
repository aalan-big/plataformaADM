// ============================================================================
// Caso de uso: o ERP pede para enviar um backup (legado urlUpload, LIC-05).
//
// Responde ENVIAR (com a URL assinada), PULAR (nada mudou) ou
// AGUARDANDO_OUTRO_TERMINAL (outra máquina está enviando). Quem decide é o
// domínio (decidirEnvio); aqui só se lê o que ele precisa e se grava o envio.
// ============================================================================
import { montarChave } from '../dominio/chave-no-bucket'
import { cicloAtual, inicioDoDiaEmSaoPaulo } from '../dominio/ciclo'
import { MINUTOS_DO_LOCK } from '../dominio/constantes'
import { decidirEnvio } from '../dominio/decidir-envio'
import { erroDoBloqueio, motivoDeBloqueio } from '../dominio/direito-ao-backup'
import { naoConfigurado } from '../dominio/erros'
import type { OrigemDoEnvio, TipoDeBackup } from '../dominio/tipos'
import { carregarLicencaDoServidor, trialJaTemFull } from './licenca-do-servidor'
import type { OpcoesDoBackup } from './opcoes-do-backup'
import type { ArmazenamentoNaNuvem } from './portas/armazenamento-na-nuvem'
import type { BackupRepositorio } from './portas/backup-repositorio'
import type { LicencasDoBackup } from './portas/licencas-do-backup'
import type { Relogio } from './portas/relogio'

export interface PedidoDeEnvio {
  licencaId: string
  hwidDoToken: string | null
  hwidDoCorpo?: string // só nas rotas antigas
  tipo: TipoDeBackup
  ciclo: string
  tamanhoBytes: number
  codigoConteudo: string
  origem: OrigemDoEnvio
}

export class SolicitarEnvio {
  constructor(
    private readonly licencas: LicencasDoBackup,
    private readonly repositorio: BackupRepositorio,
    private readonly armazenamento: ArmazenamentoNaNuvem,
    private readonly relogio: Relogio,
    private readonly opcoes: OpcoesDoBackup,
  ) {}

  async executar(pedido: PedidoDeEnvio) {
    // 1. Licença existe → a máquina é o servidor atual → o plano permite ENVIAR.
    const licenca = await carregarLicencaDoServidor(this.licencas, pedido)
    const agora = this.relogio.agora()
    const motivo = motivoDeBloqueio(licenca, { operacao: 'envio', trialJaTemFull: await trialJaTemFull(this.repositorio, licenca) }, agora)
    if (motivo) throw erroDoBloqueio(motivo)

    // 2. Lê tudo o que a decisão precisa (as leituras são independentes: todas ao mesmo tempo).
    const cicloCorrente = cicloAtual(agora)
    const [pendente, ultimoConfirmado, fullDoCiclo, ultimoFull, enviadosHoje, proximaSequencia] = await Promise.all([
      this.repositorio.envioPendenteDesde(licenca.id, new Date(agora.getTime() - MINUTOS_DO_LOCK * 60_000)),
      this.repositorio.ultimoConfirmado(licenca.id),
      this.repositorio.fullConfirmadoDoCiclo(licenca.id, cicloCorrente),
      this.repositorio.ultimoFullConfirmadoOuRemovido(licenca.id),
      this.repositorio.contarEnviosDesde(licenca.id, inicioDoDiaEmSaoPaulo(agora)),
      this.repositorio.proximaSequencia(licenca.id, cicloCorrente),
    ])

    // 3. O domínio decide (ou lança o erro de negócio).
    const decisao = decidirEnvio({
      tipo: pedido.tipo, cicloEnviado: pedido.ciclo, cicloCorrente, tamanhoBytes: pedido.tamanhoBytes,
      codigoConteudo: pedido.codigoConteudo, origem: pedido.origem, isTrial: licenca.isTrial,
      pendente, ultimoConfirmado, fullDoCicloConfirmado: Boolean(fullDoCiclo), ultimoFull,
      enviadosHoje, limiteDiario: this.opcoes.limiteDiario, proximaSequencia,
    })
    if (decisao.acao !== 'ENVIAR') return decisao // PULAR ou AGUARDANDO: nada a gravar

    // 4. Assina a URL ANTES de gravar a linha. A linha conta na cota e segura o lock:
    //    se a assinatura falhar, a loja não pode ficar com a vaga gasta e travada.
    const chave = montarChave({ clienteId: licenca.clienteId, licencaId: licenca.id, tipo: pedido.tipo, ciclo: cicloCorrente, sequencia: decisao.sequencia })
    if (!this.armazenamento.configurado) throw naoConfigurado()
    const { url, expiraEm } = await this.armazenamento.gerarUrlDeEnvio({ chave, tamanhoBytes: pedido.tamanhoBytes })

    // 5. Grava o envio como EMITIDO. O hwid vem do TOKEN (no /v2 o corpo nem tem hwid).
    const registro = await this.repositorio.criar({
      clienteId: licenca.clienteId, licencaId: licenca.id, hwid: pedido.hwidDoToken, tipo: pedido.tipo,
      ciclo: cicloCorrente, sequencia: decisao.sequencia, chave, origem: pedido.origem,
      tamanhoBytes: pedido.tamanhoBytes, codigoConteudo: pedido.codigoConteudo, emitidoEm: agora,
    })

    return {
      acao: 'ENVIAR' as const, // "as const" = o tipo é o texto exato 'ENVIAR', não qualquer texto
      uploadId: registro.id,
      url,
      chave,
      ciclo: cicloCorrente,
      sequencia: decisao.sequencia,
      metodo: 'PUT',
      // O ERP precisa mandar exatamente estes cabeçalhos: o tamanho está dentro da assinatura,
      // então um byte a mais ou a menos invalida a URL.
      headers: { 'Content-Type': 'application/zip', 'Content-Length': String(pedido.tamanhoBytes) },
      expiraEm: expiraEm.toISOString(),
    }
  }
}

// O formato da resposta (as três ações possíveis).
export type RespostaDoEnvio = Awaited<ReturnType<SolicitarEnvio['executar']>>

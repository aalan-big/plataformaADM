// ============================================================================
// Caso de uso: o /status do backup (legado ErpBackupService.status, LIC-05).
//
// O ERP lê esta resposta antes de enviar: se pode, qual é o ciclo, se o próximo
// envio é full ou fragmento, se outra máquina já está enviando. Os 11 campos
// são os mesmos do legado, na mesma ordem.
// ============================================================================
import { cicloAtual, inicioDoDiaEmSaoPaulo } from '../dominio/ciclo'
import { EVENTOS_NO_STATUS, MINUTOS_DO_LOCK, TAMANHO_MAXIMO_BYTES } from '../dominio/constantes'
import { motivoDeBloqueio } from '../dominio/direito-ao-backup'
import { carregarLicencaDoServidor, trialJaTemFull } from './licenca-do-servidor'
import type { OpcoesDoBackup } from './opcoes-do-backup'
import type { BackupRepositorio } from './portas/backup-repositorio'
import type { LicencasDoBackup } from './portas/licencas-do-backup'
import type { Relogio } from './portas/relogio'

export class ConsultarStatus {
  constructor(
    private readonly licencas: LicencasDoBackup,
    private readonly repositorio: BackupRepositorio,
    private readonly relogio: Relogio,
    private readonly opcoes: OpcoesDoBackup,
  ) {}

  async executar(entrada: { licencaId: string; hwidDoToken: string | null }) {
    // Só o servidor atual consulta. É aqui também que a licença sem servidor ganha o seu.
    const licenca = await carregarLicencaDoServidor(this.licencas, entrada)
    const agora = this.relogio.agora()

    // O /status responde pela regra do ENVIO (é o que o ERP vai fazer a seguir).
    const motivo = motivoDeBloqueio(licenca, { operacao: 'envio', trialJaTemFull: await trialJaTemFull(this.repositorio, licenca) }, agora)
    const ciclo = cicloAtual(agora)
    const desdeOLock = new Date(agora.getTime() - MINUTOS_DO_LOCK * 60_000) // agora menos 30 minutos

    // As cinco leituras são independentes: Promise.all faz todas ao mesmo tempo.
    const [fullDoCiclo, corrente, pendente, enviadosHoje, recentes] = await Promise.all([
      this.repositorio.fullConfirmadoDoCiclo(licenca.id, ciclo),
      this.repositorio.correnteDoCiclo(licenca.id, ciclo),
      this.repositorio.envioPendenteDesde(licenca.id, desdeOLock),
      this.repositorio.contarEnviosDesde(licenca.id, inicioDoDiaEmSaoPaulo(agora)),
      this.repositorio.recentes(licenca.id, EVENTOS_NO_STATUS),
    ])

    return {
      planoPermiteBackup: motivo === null,
      motivoBloqueio: motivo?.mensagem ?? null, //  texto para mostrar à pessoa
      codigoBloqueio: motivo?.codigo ?? null, //    código para o ERP decidir
      limiteDiario: this.opcoes.limiteDiario,
      enviadosHoje,
      tamanhoMaximoBytes: TAMANHO_MAXIMO_BYTES,
      cicloCorrente: ciclo, //                      o ERP manda este valor de volta no envio
      fullDoCicloConfirmado: Boolean(fullDoCiclo), // false = o próximo envio é FULL
      envioEmAndamento: pendente ? { hwid: pendente.hwid, desde: pendente.emitidoEm } : null,
      // A corrente que EXISTE na nuvem hoje, na ordem de restauração.
      corrente: corrente.map(r => ({
        tipo: r.tipo,
        sequencia: r.sequencia,
        tamanhoBytes: r.tamanhoRealBytes ?? r.tamanhoBytes,
        geradoEm: r.confirmadoEm ?? r.emitidoEm,
        hwid: r.hwid,
        chave: r.chave,
        codigoConteudo: r.codigoConteudo,
      })),
      // O histórico é registro de eventos (inclui falhas), não lista de arquivos restauráveis.
      historicoEventos: recentes.map(r => ({
        tipo: r.tipo,
        ciclo: r.ciclo,
        sequencia: r.sequencia,
        status: r.status,
        origem: r.origem,
        tamanhoBytes: r.tamanhoRealBytes ?? r.tamanhoBytes,
        hwid: r.hwid,
        emitidoEm: r.emitidoEm,
        confirmadoEm: r.confirmadoEm,
        erro: r.erroMensagem,
      })),
    }
  }
}

// O formato da resposta, para o controller e o legado-erp usarem o mesmo tipo.
export type StatusDoBackup = Awaited<ReturnType<ConsultarStatus['executar']>>

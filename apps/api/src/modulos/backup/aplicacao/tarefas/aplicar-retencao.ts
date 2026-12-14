// ============================================================================
// Tarefa: apagar o backup de quem não tem licença ativa há mais de 90 dias, e
// podar o histórico com mais de 180 dias (legado cron aplicarRetencaoDeBackups).
//
// Não pode ser uma regra automática do bucket: a nuvem só enxerga idade, não
// quem está pagando. Ela apagaria o backup de um cliente ATIVO cujo computador
// ficou dois meses desligado — justamente quem mais vai precisar dele.
// ============================================================================
import { prefixoDaLicenca } from '../../dominio/chave-no-bucket'
import { RETENCAO_DIAS, RETENCAO_EVENTOS_DIAS } from '../../dominio/constantes'
import type { ArmazenamentoNaNuvem } from '../portas/armazenamento-na-nuvem'
import type { BackupRepositorio } from '../portas/backup-repositorio'
import type { Diario } from '../portas/diario'
import type { LicencasDoBackup } from '../portas/licencas-do-backup'
import type { Relogio } from '../portas/relogio'

const UM_DIA_MS = 24 * 60 * 60 * 1000

export class AplicarRetencao {
  constructor(
    private readonly repositorio: BackupRepositorio,
    private readonly licencas: LicencasDoBackup,
    private readonly armazenamento: ArmazenamentoNaNuvem,
    private readonly relogio: Relogio,
    private readonly diario: Diario,
  ) {}

  async executar(opcoes: { simular?: boolean } = {}): Promise<{ afetados: number; licencas: number; eventos: number }> {
    const marca = opcoes.simular ? '[SIMULAÇÃO] ' : ''
    if (!this.armazenamento.configurado) {
      this.diario.info(`${marca}[backup] retenção: bucket não configurado; nada a fazer.`)
      return { afetados: 0, licencas: 0, eventos: 0 }
    }
    const agora = this.relogio.agora().getTime()

    // Licenças com backup confirmado parado há mais de 90 dias...
    const candidatas = await this.repositorio.ultimoConfirmadoAntesDe(new Date(agora - RETENCAO_DIAS * UM_DIA_MS))
    // ...e que NÃO estão ativas. O status vem da porta da licença, não de um JOIN (SPEC-02 §7.3).
    const status = await this.licencas.statusDe(candidatas.map(c => c.licencaId))
    const mortas = candidatas.filter(c => status.has(c.licencaId) && status.get(c.licencaId) !== 'ATIVA')
    if (mortas.length === 0) this.diario.info(`${marca}[backup] retenção: nenhuma licença elegível.`)

    let afetados = 0
    for (const m of mortas) {
      const prefixo = prefixoDaLicenca(m.clienteId, m.licencaId)
      const n = await this.armazenamento.removerPrefixo(prefixo, { simular: opcoes.simular })
      if (!opcoes.simular) await this.repositorio.apagarDaLicenca(m.licencaId)
      afetados += n
      this.diario.info(
        `${marca}[backup] retenção: ${n} objeto(s) ${opcoes.simular ? 'seriam removidos' : 'removido(s)'} ` +
          `de ${prefixo} (licença ${status.get(m.licencaId)}, último backup em ${m.emitidoEm.toISOString().slice(0, 10)}).`,
      )
    }

    // Poda do histórico: as LINHAS antigas (o arquivo na nuvem é outro assunto).
    const limiteEventos = new Date(agora - RETENCAO_EVENTOS_DIAS * UM_DIA_MS)
    let eventos: number
    if (opcoes.simular) {
      eventos = await this.repositorio.contarEventosAntesDe(limiteEventos)
      this.diario.info(`${marca}[backup] poda de histórico: ${eventos} evento(s) seriam removidos.`)
    } else {
      eventos = await this.repositorio.podarEventosAntesDe(limiteEventos)
      if (eventos > 0) this.diario.info(`[backup] ${eventos} evento(s) antigo(s) podado(s) do histórico.`)
    }
    return { afetados, licencas: mortas.length, eventos }
  }
}

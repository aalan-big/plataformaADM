// ============================================================================
// Tarefa: apagar do bucket os ciclos já superados (legado cron rotacionarCiclosDeBackup).
//
// A ordem é o mais importante: um ciclo velho só sai quando existe um ciclo mais
// novo com FULL confirmado, e esse full é conferido DE NOVO no bucket agora. A
// única coisa que autoriza destruir a cópia velha é a nova existir neste instante.
// Apaga por lista de chaves vinda do banco, nunca por prefixo ou idade.
// ============================================================================
import { cicloAtual } from '../../dominio/ciclo'
import { CICLOS_A_MANTER } from '../../dominio/constantes'
import type { ArmazenamentoNaNuvem } from '../portas/armazenamento-na-nuvem'
import type { BackupRepositorio } from '../portas/backup-repositorio'
import type { Diario } from '../portas/diario'
import type { Relogio } from '../portas/relogio'

export class RotacionarCiclos {
  constructor(
    private readonly repositorio: BackupRepositorio,
    private readonly armazenamento: ArmazenamentoNaNuvem,
    private readonly relogio: Relogio,
    private readonly diario: Diario,
  ) {}

  // simular: percorre o MESMO caminho, mas não apaga nem marca nada (só conta e escreve no diário).
  async executar(opcoes: { simular?: boolean } = {}): Promise<{ afetados: number }> {
    const marca = opcoes.simular ? '[SIMULAÇÃO] ' : ''
    if (!this.armazenamento.configurado) {
      this.diario.info(`${marca}[backup] rotação: bucket não configurado; nada a fazer.`)
      return { afetados: 0 }
    }

    const superados = await this.repositorio.ciclosSuperados(CICLOS_A_MANTER)
    if (superados.length === 0) {
      this.diario.info(`${marca}[backup] rotação: nenhum ciclo superado.`)
      return { afetados: 0 }
    }

    const cicloCorrente = cicloAtual(this.relogio.agora())
    let afetados = 0
    for (const s of superados) {
      // Reconfere o full que autoriza a limpeza. Sumiu do bucket? O ciclo velho é a única cópia: fica.
      const fullAtual = await this.repositorio.fullConfirmadoDoCiclo(s.licencaId, cicloCorrente)
      if (!fullAtual || !(await this.armazenamento.conferirObjeto(fullAtual.chave))) {
        this.diario.aviso(`${marca}[backup] rotação abortada em ${s.licencaId}: o full do ciclo corrente não está no bucket. O ciclo ${s.ciclo} fica.`)
        continue
      }
      if (!opcoes.simular) {
        await this.armazenamento.removerChaves(s.chaves)
        await this.repositorio.marcarRemovidos(s.ids) // a linha fica, para o histórico
      }
      afetados += s.chaves.length
      // Na simulação a linha diz REMOVERIA (nada foi apagado); no modo real, "removido".
      this.diario.info(
        opcoes.simular
          ? `${marca}[backup] REMOVERIA o ciclo ${s.ciclo} da licença ${s.licencaId} (${s.chaves.length} objeto(s)).`
          : `[backup] ciclo ${s.ciclo} da licença ${s.licencaId} removido (${s.chaves.length} objeto(s)).`,
      )
    }
    return { afetados }
  }
}

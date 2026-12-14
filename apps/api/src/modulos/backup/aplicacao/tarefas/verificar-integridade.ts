// ============================================================================
// Tarefa: conferir se o bucket tem o que o banco diz que tem
// (legado cron verificarIntegridadeDeBackups).
//
// Numa corrente, um fragmento que sumiu do bucket não volta sozinho, e o buraco
// só apareceria no dia da restauração. Aqui ele aparece no diário no dia seguinte.
// NÃO conserta nada de propósito: o que se quer é alguém saber.
// ============================================================================
import type { ArmazenamentoNaNuvem } from '../portas/armazenamento-na-nuvem'
import type { BackupRepositorio } from '../portas/backup-repositorio'
import type { Diario } from '../portas/diario'

export class VerificarIntegridade {
  constructor(
    private readonly repositorio: BackupRepositorio,
    private readonly armazenamento: ArmazenamentoNaNuvem,
    private readonly diario: Diario,
  ) {}

  async executar(): Promise<{ verificados: number; faltando: number; divergentes: number }> {
    // Sem bucket configurado não há o que conferir (o legado também só retorna).
    if (!this.armazenamento.configurado) {
      this.diario.info('[backup] verificação: bucket não configurado; nada a conferir.')
      return { verificados: 0, faltando: 0, divergentes: 0 }
    }

    const linhas = await this.repositorio.confirmadosParaVerificar()
    const faltando: string[] = []
    let divergentes = 0

    for (const l of linhas) {
      const objeto = await this.armazenamento.conferirObjeto(l.chave)
      if (!objeto) {
        faltando.push(`${l.licencaId} ${l.ciclo}#${l.sequencia} (${l.tipo})`)
        continue // passa para o próximo elo
      }
      // Tamanho diferente do confirmado = o arquivo foi trocado por fora do sistema.
      if (l.tamanhoRealBytes !== null && objeto.tamanhoBytes !== l.tamanhoRealBytes) {
        divergentes++
        this.diario.aviso(`[backup] tamanho divergente — ${l.chave}: inventário ${l.tamanhoRealBytes}, bucket ${objeto.tamanhoBytes}.`)
      }
    }

    if (faltando.length === 0 && divergentes === 0)
      this.diario.info(`[backup] verificação: ${linhas.length} elo(s) conferido(s), tudo íntegro.`)
    if (faltando.length > 0)
      this.diario.erro(
        `[backup] ${faltando.length} elo(s) NO INVENTÁRIO E NÃO NA NUVEM — ` +
          `a corrente desses ciclos não restaura por inteiro: ${faltando.join(' | ')}`,
      )
    return { verificados: linhas.length, faltando: faltando.length, divergentes }
  }
}

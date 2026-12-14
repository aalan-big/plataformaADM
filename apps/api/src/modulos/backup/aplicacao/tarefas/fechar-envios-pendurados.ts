// ============================================================================
// Tarefa: fechar os envios "pendurados" (legado cron fecharBackupsPendurados).
//
// URL emitida que nunca foi confirmada: passado o prazo, o envio não tem mais
// como acontecer. Vira FALHOU para devolver a vaga da cota da loja (senão ela
// ficaria travada no limite diário por causa de uma queda de internet).
// ============================================================================
import { MINUTOS_ATE_PENDURADO } from '../../dominio/constantes'
import type { BackupRepositorio } from '../portas/backup-repositorio'
import type { Diario } from '../portas/diario'
import type { Relogio } from '../portas/relogio'

export class FecharEnviosPendurados {
  constructor(
    private readonly repositorio: BackupRepositorio,
    private readonly relogio: Relogio,
    private readonly diario: Diario,
  ) {}

  async executar(): Promise<{ afetados: number }> {
    // Emitidos há mais de 60 minutos (30 da URL + 30 de folga).
    const limite = new Date(this.relogio.agora().getTime() - MINUTOS_ATE_PENDURADO * 60_000)
    const pendurados = await this.repositorio.pendentesEmitidosAntesDe(limite)
    for (const envio of pendurados) await this.repositorio.marcarFalhou(envio.id, 'URL expirou sem confirmação do ERP.')
    if (pendurados.length > 0) this.diario.info(`[backup] ${pendurados.length} upload(s) sem confirmação marcado(s) como falha.`)
    return { afetados: pendurados.length }
  }
}

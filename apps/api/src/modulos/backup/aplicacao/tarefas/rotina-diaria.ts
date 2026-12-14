// ============================================================================
// A rotina diária do backup (SPEC-04 §6.1): as 4 limpezas, NESTA ordem, como no
// legado (cron.service.ts, handleDailyJobs):
//
//   1. verificar a integridade — o retrato do bucket ANTES de apagar qualquer coisa;
//   2. rotacionar os ciclos     — a limpeza barata, de clientes ativos;
//   3. aplicar a retenção       — o prefixo inteiro de quem não paga mais;
//   4. remover os órfãos        — pastas de licenças que já não existem.
//
// É UMA tarefa, e não quatro, porque a ordem importa e o pg-boss não garante
// ordem entre filas diferentes (SPEC-04 §7.1). Uma etapa que falha vai para o
// diário e NÃO impede as seguintes (no legado cada uma tinha o próprio try/catch).
// ============================================================================
import type { Diario } from '../portas/diario'

// O que a rotina precisa de cada etapa: um "executar", com ou sem simulação.
export interface EtapaDaRotina {
  executar(opcoes?: { simular?: boolean }): Promise<unknown>
}

export class RotinaDiariaDoBackup {
  constructor(
    private readonly verificarIntegridade: EtapaDaRotina,
    private readonly rotacionarCiclos: EtapaDaRotina,
    private readonly aplicarRetencao: EtapaDaRotina,
    private readonly removerOrfaos: EtapaDaRotina,
    private readonly diario: Diario,
  ) {}

  // simular: true → nada é apagado; o diário mostra o que seria removido e o que fica.
  async executar(opcoes: { simular?: boolean } = {}): Promise<void> {
    const etapas: [string, EtapaDaRotina][] = [
      ['verificação de integridade', this.verificarIntegridade],
      ['rotação de ciclos', this.rotacionarCiclos],
      ['retenção', this.aplicarRetencao],
      ['remoção de órfãos', this.removerOrfaos],
    ]
    for (const [nome, etapa] of etapas) {
      try {
        await etapa.executar(opcoes)
      } catch (erro) {
        // Registra e segue para a próxima etapa.
        const motivo = erro instanceof Error ? erro.message : String(erro)
        this.diario.erro(`[backup] rotina diária: a etapa "${nome}" falhou: ${motivo}`)
      }
    }
  }
}

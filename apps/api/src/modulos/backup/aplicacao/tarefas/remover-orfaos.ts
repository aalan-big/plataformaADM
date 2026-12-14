// ============================================================================
// Tarefa: apagar do bucket as pastas de licenças que não existem mais
// (legado cron removerBackupsOrfaos).
//
// Quando uma licença ou um cliente é excluído, as linhas de backup somem junto,
// mas os arquivos ficariam no bucket para sempre (custo e dado de quem já saiu).
// Varre por "pastas" (uma chamada por cliente), não arquivo por arquivo.
// ============================================================================
import { prefixoDaLicenca } from '../../dominio/chave-no-bucket'
import type { ArmazenamentoNaNuvem } from '../portas/armazenamento-na-nuvem'
import type { Diario } from '../portas/diario'
import type { LicencasDoBackup } from '../portas/licencas-do-backup'

export class RemoverOrfaos {
  constructor(
    private readonly licencas: LicencasDoBackup,
    private readonly armazenamento: ArmazenamentoNaNuvem,
    private readonly diario: Diario,
  ) {}

  async executar(opcoes: { simular?: boolean } = {}): Promise<{ afetados: number }> {
    const marca = opcoes.simular ? '[SIMULAÇÃO] ' : ''
    if (!this.armazenamento.configurado) {
      this.diario.info(`${marca}[backup] órfãos: bucket não configurado; nada a fazer.`)
      return { afetados: 0 }
    }

    // Set = conjunto: responde "tem este id?" rápido.
    const idsValidos = new Set(await this.licencas.todosOsIds())
    // TRAVA: banco vazio (ou consulta que falhou e não trouxe nada) apagaria o bucket inteiro.
    if (idsValidos.size === 0) {
      this.diario.aviso(`${marca}[backup] varredura de órfãos abortada: nenhuma licença no banco.`)
      return { afetados: 0 }
    }

    let afetados = 0
    for (const clienteId of await this.armazenamento.listarPastas('clientes/')) {
      for (const licencaId of await this.armazenamento.listarPastas(`clientes/${clienteId}/`)) {
        const prefixo = prefixoDaLicenca(clienteId, licencaId)
        if (idsValidos.has(licencaId)) {
          // Na simulação vale mostrar também o que FICA: é assim que se percebe um engano.
          if (opcoes.simular) this.diario.info(`${marca}[backup] MANTER  ${prefixo} (licença existe)`)
          continue
        }
        const n = await this.armazenamento.removerPrefixo(prefixo, { simular: opcoes.simular })
        afetados += n
        this.diario.info(`${marca}[backup] ${opcoes.simular ? 'REMOVERIA' : 'órfão removido:'} ${prefixo} (${n} objeto(s)) — licença não existe mais.`)
      }
    }
    if (afetados === 0) this.diario.info(`${marca}[backup] varredura de órfãos: nada a remover.`)
    return { afetados }
  }
}

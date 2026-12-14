// ============================================================================
// Caso de uso: recusar a máquina revogada (acordo D-07; LIC-05, guard do ERP).
//
// Roda ANTES de tudo nas rotas do ERP (pelo guard do módulo, SPEC-03), como o
// guard do legado: uma máquina trocada recebe 401 mesmo que o corpo esteja errado.
// ============================================================================
import { maquinaRevogadaNoToken } from '../dominio/erros'
import type { LicencasDoBackup } from './portas/licencas-do-backup'

export class ConferirMaquina {
  // As portas chegam pelo construtor: o caso de uso não cria nada sozinho.
  constructor(private readonly licencas: LicencasDoBackup) {}

  async executar(entrada: { licencaId: string; hwid: string | null }): Promise<void> {
    // Token sem hwid não é revogação: a regra do backup recusa depois (BACKUP_HWID_AUSENTE).
    if (entrada.hwid && (await this.licencas.hwidRevogado(entrada.licencaId, entrada.hwid))) throw maquinaRevogadaNoToken()
  }
}

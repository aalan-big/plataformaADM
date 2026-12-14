// ============================================================================
// Porta: o que o backup precisa saber da licença (acordo D-05).
//
// A tabela de licenças é do módulo "licenca", que ainda não migrou. Até a fase 5
// quem implementa é um adaptador SQL em infra/legado/; depois, o index.ts da
// licença. Os casos de uso não mudam quando isso acontecer.
// ============================================================================
import type { LicencaNoPainel, SituacaoDaLicenca } from '../../dominio/tipos'

export interface LicencasDoBackup {
  // Status, trial, vencimento, servidor e cliente; null se a licença não existe.
  porId(licencaId: string): Promise<SituacaoDaLicenca | null>
  // A máquina foi revogada (servidor antigo depois de uma troca)?
  hwidRevogado(licencaId: string, hwid: string): Promise<boolean>
  // Grava "hwid" como servidor SÓ se a licença ainda não tiver um, e devolve o servidor
  // que ficou gravado (pode ser o de outra máquina que chegou primeiro). ADR-002.
  assumirServidorSeVazio(licencaId: string, hwid: string): Promise<string | null>
  // Todas as licenças, as mais novas primeiro.
  paraOPainel(): Promise<LicencaNoPainel[]>
  todosOsIds(): Promise<string[]>
  // O status de cada licença pedida (as que não existem ficam de fora do mapa).
  statusDe(ids: string[]): Promise<Map<string, string>>
}

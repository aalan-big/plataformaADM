// ============================================================================
// Passos repetidos por ConsultarStatus, SolicitarEnvio e SolicitarRestauracao
// (legado com LIC-05: carregarLicenca + exigirServidorAtual + trialJaTemFull).
// Ficam aqui para a ordem das checagens ser escrita uma vez só.
// ============================================================================
import { licencaNaoEncontrada, naoEhOServidor } from '../dominio/erros'
import { conferirMaquina } from '../dominio/servidor-atual'
import type { SituacaoDaLicenca } from '../dominio/tipos'
import type { BackupRepositorio } from './portas/backup-repositorio'
import type { LicencasDoBackup } from './portas/licencas-do-backup'

// Carrega a licença (404 se não existe) e exige que a máquina seja o servidor atual.
// Licença antiga sem servidor ganha esta máquina como servidor (ADR-002).
export async function carregarLicencaDoServidor(
  licencas: LicencasDoBackup,
  entrada: { licencaId: string; hwidDoToken: string | null; hwidDoCorpo?: string },
): Promise<SituacaoDaLicenca> {
  const licenca = await licencas.porId(entrada.licencaId)
  if (!licenca) throw licencaNaoEncontrada()

  const resultado = conferirMaquina({ ...entrada, servidorRegistrado: licenca.hwidServidor })
  if (resultado === 'ASSUMIR') {
    // Grava só se ainda estiver vazio. Se outra máquina chegou primeiro, o banco devolve
    // o hwid DELA, e esta máquina recebe "não é o servidor".
    // (O "!" é seguro: conferirMaquina já lançou erro se o token não tinha hwid.)
    const gravado = await licencas.assumirServidorSeVazio(licenca.id, entrada.hwidDoToken!)
    if (gravado !== entrada.hwidDoToken) throw naoEhOServidor()
    licenca.hwidServidor = gravado
  }
  return licenca
}

// Trial que já tem um full (confirmado ou removido). Para licença paga, nem consulta o banco.
export async function trialJaTemFull(repositorio: BackupRepositorio, licenca: SituacaoDaLicenca): Promise<boolean> {
  if (!licenca.isTrial) return false
  return Boolean(await repositorio.ultimoFullConfirmadoOuRemovido(licenca.id))
}

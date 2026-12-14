// ============================================================================
// Caso de uso: o suporte baixa o backup de um cliente pelo painel
// (legado BackupService.urlDownloadAdmin).
//
// Quem pede é o ADMIN, então não passa pela regra do plano: um cliente com a
// licença vencida não baixa sozinho, mas o suporte pode baixar por ele. Por isso
// mesmo fica registrado na auditoria: quem baixou, de quem e quando.
// ============================================================================
import { cicloAtual } from '../dominio/ciclo'
import { backupNaoDisponivel, eloNaoEncontrado, licencaNaoEncontrada, naoConfigurado } from '../dominio/erros'
import { nomeDoArquivoDeDownload } from '../dominio/formatar'
import type { ArmazenamentoNaNuvem } from './portas/armazenamento-na-nuvem'
import type { BackupRepositorio } from './portas/backup-repositorio'
import type { LicencasDoBackup } from './portas/licencas-do-backup'
import type { RegistroDeAuditoria } from './portas/registro-de-auditoria'
import type { Relogio } from './portas/relogio'

export class BaixarPeloSuporte {
  constructor(
    private readonly licencas: LicencasDoBackup,
    private readonly repositorio: BackupRepositorio,
    private readonly armazenamento: ArmazenamentoNaNuvem,
    private readonly auditoria: RegistroDeAuditoria,
    private readonly relogio: Relogio,
  ) {}

  async executar(entrada: { licencaId: string; usuarioId: string | null; ip: string | null; ciclo?: string; sequencia?: number }) {
    const licenca = await this.licencas.porId(entrada.licencaId)
    if (!licenca) throw licencaNaoEncontrada()

    // Um elo por vez, e o padrão é a sequência 0 (o full): é o único elo que,
    // sozinho, significa alguma coisa. Sem ciclo, o ciclo corrente.
    const ciclo = entrada.ciclo ?? cicloAtual(this.relogio.agora())
    const sequencia = entrada.sequencia ?? 0
    const elo = (await this.repositorio.correnteDoCiclo(licenca.id, ciclo)).find(r => r.sequencia === sequencia)
    if (!elo) throw eloNaoEncontrado(sequencia, ciclo)

    // Confere antes de assinar: a retenção pode ter apagado o arquivo.
    if (!this.armazenamento.configurado) throw naoConfigurado()
    const objeto = await this.armazenamento.conferirObjeto(elo.chave)
    if (!objeto) throw backupNaoDisponivel()

    const geradoEm = elo.confirmadoEm ?? elo.emitidoEm
    const nomeArquivo = nomeDoArquivoDeDownload({ nomeCliente: licenca.nomeCliente, tipo: elo.tipo, sequencia: elo.sequencia, geradoEm })
    const { url, expiraEm } = await this.armazenamento.gerarUrlDeDownload(elo.chave, nomeArquivo)

    // Registra o acesso (mesma descrição do legado). Falha aqui não impede o download.
    await this.auditoria.registrar({
      usuarioId: entrada.usuarioId,
      acao: 'BACKUP_DOWNLOAD',
      entidadeNome: 'Licenca',
      entidadeId: licenca.id,
      descricao:
        `Download do backup ${elo.tipo} seq ${elo.sequencia} do ciclo ${ciclo} ` +
        `(${objeto.tamanhoBytes} bytes) do cliente ${licenca.nomeCliente}.`,
      ip: entrada.ip,
    })

    return {
      url,
      chave: elo.chave,
      tipo: elo.tipo,
      ciclo,
      sequencia: elo.sequencia,
      tamanhoBytes: objeto.tamanhoBytes,
      geradoEm,
      expiraEm: expiraEm.toISOString(),
      nomeArquivo,
    }
  }
}

export type DownloadDoSuporte = Awaited<ReturnType<BaixarPeloSuporte['executar']>>

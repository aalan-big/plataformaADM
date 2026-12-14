// ============================================================================
// Caso de uso: o histórico de envios de uma licença, para a gaveta de detalhe
// do painel (legado BackupService.eventos).
// ============================================================================
import { prefixoDaLicenca } from '../dominio/chave-no-bucket'
import { EVENTOS_NO_PAINEL } from '../dominio/constantes'
import { licencaNaoEncontrada } from '../dominio/erros'
import type { BackupRepositorio } from './portas/backup-repositorio'
import type { LicencasDoBackup } from './portas/licencas-do-backup'

export class ListarEventos {
  constructor(
    private readonly licencas: LicencasDoBackup,
    private readonly repositorio: BackupRepositorio,
  ) {}

  async executar(entrada: { licencaId: string }) {
    const licenca = await this.licencas.porId(entrada.licencaId)
    if (!licenca) throw licencaNaoEncontrada()

    const eventos = await this.repositorio.recentes(licenca.id, EVENTOS_NO_PAINEL)
    return {
      licencaId: licenca.id,
      prefixo: prefixoDaLicenca(licenca.clienteId, licenca.id),
      eventos: eventos.map(e => ({
        id: e.id,
        tipo: e.tipo,
        ciclo: e.ciclo,
        sequencia: e.sequencia,
        status: e.status,
        origem: e.origem,
        tamanhoBytes: e.tamanhoRealBytes ?? e.tamanhoBytes, // o real, quando já foi conferido
        hwid: e.hwid,
        emitidoEm: e.emitidoEm,
        confirmadoEm: e.confirmadoEm,
        erro: e.erroMensagem,
      })),
    }
  }
}

export type EventosDoBackup = Awaited<ReturnType<ListarEventos['executar']>>

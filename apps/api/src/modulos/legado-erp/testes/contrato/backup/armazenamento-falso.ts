// ============================================================================
// Bucket falso dos testes de contrato do backup (BKP-01 §6.1).
//
// Faz o papel do R2 sem internet: guarda os "arquivos" num Map (chave → tamanho).
// No legado ele entra no lugar do StorageService, com os MESMOS nomes de método.
// As URLs têm o formato de uma URL assinada, mas não assinam nada.
// ============================================================================
import { ServiceUnavailableException } from '@nestjs/common'

export class ArmazenamentoFalso {
  // Os arquivos "no bucket". Os cenários põem e tiram daqui.
  readonly objetos = new Map<string, number>()
  // Um cenário desliga para testar BACKUP_NAO_CONFIGURADO.
  configurado = true

  // Volta ao estado inicial (bucket vazio e configurado), antes de cada cenário.
  reiniciar() {
    this.objetos.clear()
    this.configurado = true
  }

  // Sem configuração, o legado lança ESTE erro ao montar o cliente S3 (common/storage/storage.service.ts).
  private exigirConfigurado() {
    if (!this.configurado)
      throw new ServiceUnavailableException({ codigo: 'BACKUP_NAO_CONFIGURADO', message: 'Backup em nuvem não está configurado neste servidor.' })
  }

  // ── Os métodos do StorageService do legado ────────────────────────────────
  async gerarUrlUpload(dados: { chave: string; tamanhoBytes: number }) {
    this.exigirConfigurado()
    return { url: `https://r2.example.com/${dados.chave}?assinatura=teste`, expiraEm: new Date(Date.now() + 30 * 60_000) }
  }

  async gerarUrlDownload(chave: string, _nomeArquivo?: string) {
    this.exigirConfigurado()
    return { url: `https://r2.example.com/${chave}?download=teste`, expiraEm: new Date(Date.now() + 5 * 60_000) }
  }

  async conferirObjeto(chave: string) {
    this.exigirConfigurado()
    const tamanho = this.objetos.get(chave)
    return tamanho === undefined ? null : { tamanhoBytes: tamanho }
  }
}

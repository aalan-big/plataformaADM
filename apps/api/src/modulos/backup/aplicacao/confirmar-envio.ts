// ============================================================================
// Caso de uso: o ERP avisa que terminou (ou não) o envio (legado confirmar).
//
// Não se confia no "ok" do ERP: o arquivo é conferido no bucket. Um ERP com bug
// poderia dizer "subiu" de um envio que morreu no meio, e o painel mostraria
// backup em dia para um arquivo que não existe.
// ============================================================================
import { arquivoAusente, envioNaoEncontrado, naoConfigurado, tamanhoDivergente } from '../dominio/erros'
import type { ArmazenamentoNaNuvem } from './portas/armazenamento-na-nuvem'
import type { BackupRepositorio } from './portas/backup-repositorio'
import type { Relogio } from './portas/relogio'

export class ConfirmarEnvio {
  constructor(
    private readonly repositorio: BackupRepositorio,
    private readonly armazenamento: ArmazenamentoNaNuvem,
    private readonly relogio: Relogio,
  ) {}

  async executar(entrada: { licencaId: string; uploadId: string; ok: boolean; erro?: string }) {
    // O envio tem que existir E ser desta licença (senão uma loja confirmaria o envio de outra).
    const registro = await this.repositorio.porId(entrada.uploadId)
    if (!registro || registro.licencaId !== entrada.licencaId) throw envioNaoEncontrado()

    // O ERP avisou que falhou: registra e devolve a vaga da cota (FALHOU não conta no limite).
    if (!entrada.ok) {
      await this.repositorio.marcarFalhou(registro.id, entrada.erro ?? 'Falha reportada pelo ERP.')
      return { confirmado: false as const, motivo: 'Falha registrada.' }
    }

    // Confere o arquivo de verdade no bucket.
    if (!this.armazenamento.configurado) throw naoConfigurado()
    const objeto = await this.armazenamento.conferirObjeto(registro.chave)
    if (!objeto) {
      await this.repositorio.marcarFalhou(registro.id, 'Arquivo não encontrado na nuvem após o upload.')
      throw arquivoAusente()
    }
    if (objeto.tamanhoBytes !== registro.tamanhoBytes) {
      await this.repositorio.marcarFalhou(registro.id, `Tamanho divergente: reservado ${registro.tamanhoBytes}, encontrado ${objeto.tamanhoBytes}.`)
      throw tamanhoDivergente()
    }

    const agora = this.relogio.agora()
    await this.repositorio.marcarConfirmado(registro.id, objeto.tamanhoBytes, agora)
    return { confirmado: true as const, uploadId: registro.id, tamanhoBytes: objeto.tamanhoBytes, confirmadoEm: agora.toISOString() }
  }
}

export type RespostaDaConfirmacao = Awaited<ReturnType<ConfirmarEnvio['executar']>>

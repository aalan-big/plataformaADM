// ============================================================================
// Caso de uso: o ERP pede os links para restaurar um ciclo (legado urlDownload).
//
// Restaurar é baixar a CORRENTE inteira, em ordem: o full e depois cada
// fragmento. Meia restauração é pior que nenhuma, porque parece completa: por
// isso a resposta diz o que falta (indisponiveis) e até quando ela restaura.
// ============================================================================
import { cicloAtual } from '../dominio/ciclo'
import { cortarNoPrimeiroBuraco } from '../dominio/corrente'
import { erroDoBloqueio, motivoDeBloqueio } from '../dominio/direito-ao-backup'
import { backupNaoDisponivel, correnteSemFull, naoConfigurado, nenhumBackupNoCiclo } from '../dominio/erros'
import { carregarLicencaDoServidor } from './licenca-do-servidor'
import type { ArmazenamentoNaNuvem } from './portas/armazenamento-na-nuvem'
import type { BackupRepositorio } from './portas/backup-repositorio'
import type { Diario } from './portas/diario'
import type { LicencasDoBackup } from './portas/licencas-do-backup'
import type { Relogio } from './portas/relogio'

export class SolicitarRestauracao {
  constructor(
    private readonly licencas: LicencasDoBackup,
    private readonly repositorio: BackupRepositorio,
    private readonly armazenamento: ArmazenamentoNaNuvem,
    private readonly relogio: Relogio,
    // O diário (log): o legado registrava o que a restauração entregou, e o suporte usa isso.
    private readonly diario: Diario,
  ) {}

  async executar(entrada: { licencaId: string; hwidDoToken: string | null; hwidDoCorpo?: string; ciclo?: string }) {
    // Licença → servidor atual → plano permite BAIXAR (o trial baixa como a paga).
    const licenca = await carregarLicencaDoServidor(this.licencas, entrada)
    const agora = this.relogio.agora()
    const motivo = motivoDeBloqueio(licenca, { operacao: 'download', trialJaTemFull: false }, agora)
    if (motivo) throw erroDoBloqueio(motivo)

    // Sem ciclo pedido, o ciclo corrente.
    const ciclo = entrada.ciclo ?? cicloAtual(agora)
    const registros = await this.repositorio.correnteDoCiclo(licenca.id, ciclo)
    if (registros.length === 0) throw nenhumBackupNoCiclo(ciclo)
    // Sem o full na posição 0, os fragmentos não têm base sobre a qual se aplicar.
    if (registros[0]!.tipo !== 'FULL' || registros[0]!.sequencia !== 0) throw correnteSemFull(ciclo)

    // Confere cada elo no bucket ANTES de assinar: um link para arquivo apagado daria
    // erro no meio do download, sem explicação para a loja.
    if (!this.armazenamento.configurado) throw naoConfigurado()
    const conferidos = await Promise.all(registros.map(async registro => ({ registro, objeto: await this.armazenamento.conferirObjeto(registro.chave) })))
    const { utilizaveis, indisponiveis } = cortarNoPrimeiroBuraco(conferidos)
    if (utilizaveis.length === 0) throw backupNaoDisponivel()

    // Assina uma URL por elo utilizável.
    const assinados = await Promise.all(
      utilizaveis.map(async ({ registro, objeto }) => {
        const { url, expiraEm } = await this.armazenamento.gerarUrlDeDownload(registro.chave)
        return {
          expiraEm,
          arquivo: {
            tipo: registro.tipo,
            sequencia: registro.sequencia,
            url,
            chave: registro.chave,
            tamanhoBytes: objeto.tamanhoBytes,
            geradoEm: registro.confirmadoEm ?? registro.emitidoEm,
          },
        }
      }),
    )
    const arquivos = assinados.map(a => a.arquivo)
    // A URL que vence primeiro manda: o ERP precisa de UM prazo para pedir a lista de novo.
    const expiraEm = new Date(Math.min(...assinados.map(a => a.expiraEm.getTime())))

    // Rastro para o suporte (igual ao legado, que escrevia no log e NÃO na tabela "logs").
    // Se a corrente veio com buraco, é um AVISO: a loja vai restaurar até uma data antiga.
    if (indisponiveis.length > 0)
      this.diario.aviso(`[backup] corrente com buraco — licenca=${licenca.id} ciclo=${ciclo} elos ausentes na nuvem: ${indisponiveis.join(', ')}`)
    // Sempre registra que os links foram emitidos (quem, qual ciclo, quantos arquivos).
    this.diario.info(`[backup] download emitido — licenca=${licenca.id} ciclo=${ciclo} arquivos=${arquivos.length} hwid=${entrada.hwidDoCorpo ?? entrada.hwidDoToken ?? ''}`)

    return {
      ciclo,
      arquivos,
      indisponiveis, //                          elos registrados que sumiram do bucket
      cadeiaCompleta: indisponiveis.length === 0,
      restauraAte: arquivos[arquivos.length - 1]?.geradoEm ?? null, // até que dia a restauração chega
      totalBytes: arquivos.reduce((soma, a) => soma + a.tamanhoBytes, 0),
      expiraEm: expiraEm.toISOString(),
    }
  }
}

export type RespostaDaRestauracao = Awaited<ReturnType<SolicitarRestauracao['executar']>>

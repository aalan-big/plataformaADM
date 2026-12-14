// ============================================================================
// Caso de uso: a tela de backups do painel (legado BackupService.visaoGeral).
//
// Junta as licenças (porta LicencasDoBackup) com as linhas de backup (repositório)
// AQUI, e não num JOIN de SQL: são tabelas de módulos diferentes (SPEC-02 §7.2).
// ============================================================================
import { itemDoPainel, ordenarPorAtencao, resumirPainel } from '../dominio/situacao-no-painel'
import type { RegistroDeBackup } from '../dominio/tipos'
import type { BackupRepositorio } from './portas/backup-repositorio'
import type { LicencasDoBackup } from './portas/licencas-do-backup'
import type { Relogio } from './portas/relogio'

const SETE_DIAS_MS = 7 * 24 * 60 * 60 * 1000 // a coluna "falhas nos últimos 7 dias"

export class MontarPainel {
  constructor(
    private readonly licencas: LicencasDoBackup,
    private readonly repositorio: BackupRepositorio,
    private readonly relogio: Relogio,
  ) {}

  async executar() {
    const agora = this.relogio.agora()
    const [licencas, linhas] = await Promise.all([
      this.licencas.paraOPainel(),
      this.repositorio.paraOPainel(new Date(agora.getTime() - SETE_DIAS_MS)),
    ])

    // Índices por licença, para não varrer as listas inteiras a cada licença.
    const fullPorLicenca = new Map(linhas.fulls.map(f => [f.licencaId, f]))
    const fragmentosPorLicenca = new Map<string, RegistroDeBackup[]>()
    for (const f of linhas.fragmentos) {
      // Pega a lista da licença (ou cria uma vazia) e acrescenta o fragmento, mantendo a ordem.
      const lista = fragmentosPorLicenca.get(f.licencaId) ?? []
      lista.push(f)
      fragmentosPorLicenca.set(f.licencaId, lista)
    }

    const itens = ordenarPorAtencao(
      licencas.map(licenca =>
        itemDoPainel({
          licenca,
          full: fullPorLicenca.get(licenca.id) ?? null,
          fragmentos: fragmentosPorLicenca.get(licenca.id) ?? [],
          falhas7Dias: linhas.falhasPorLicenca.get(licenca.id) ?? 0,
          agora,
        }),
      ),
    )
    return { resumo: resumirPainel(itens), itens }
  }
}

export type PainelDeBackups = Awaited<ReturnType<MontarPainel['executar']>>

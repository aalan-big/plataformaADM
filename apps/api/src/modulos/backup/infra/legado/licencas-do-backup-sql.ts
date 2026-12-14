// ============================================================================
// LicencasDoBackup lendo as tabelas do legado (acordo D-05; SPEC-03 §6.2).
//
// As tabelas licencas, licencas_hwids_revogados, clientes, clientes_pf,
// clientes_pj e planos são de OUTROS módulos (licenca, identidade, catalogo),
// que ainda não migraram. Este é o único arquivo do backup que as conhece:
// na fase 5 ele é trocado pelo index.ts da licença, e o resto não muda.
//
// ⚠ EXCEÇÃO REGISTRADA (ADR-002 do backup): assumirServidorSeVazio GRAVA em
// licencas."hwidServidor". Some quando a licença migrar (fase 5).
// ============================================================================
import type { BancoDeDados } from '../../../../plataforma/banco/banco-de-dados'
import type { LicencaNoPainel, SituacaoDaLicenca } from '../../dominio/tipos'
import type { LicencasDoBackup } from '../../aplicacao/portas/licencas-do-backup'

// O nome do cliente como o legado monta: nome da pessoa, razão social ou, na falta, o e-mail.
// (Como o JOIN com PF e PJ é LEFT, a coluna que não existe vem null.)
const NOME_DO_CLIENTE = `COALESCE(pf."nomeCompleto", pj."razaoSocial", c.email) AS "nomeCliente"`
const JUNTAR_CLIENTE = `JOIN public.clientes c ON c.id = l."clienteId"
  LEFT JOIN public.clientes_pf pf ON pf."clienteId" = c.id
  LEFT JOIN public.clientes_pj pj ON pj."clienteId" = c.id`
// dataVencimento é "timestamp sem fuso" em UTC (ver o aviso em backup-repositorio-sql.ts).
const VENCIMENTO = `(l."dataVencimento" AT TIME ZONE 'UTC') AS "dataVencimento"`

export class LicencasDoBackupSql implements LicencasDoBackup {
  constructor(private readonly banco: BancoDeDados) {}

  async porId(licencaId: string): Promise<SituacaoDaLicenca | null> {
    // A situação da licença e o nome do cliente numa consulta só.
    const [linha] = await this.banco.consultar<SituacaoDaLicenca>(
      `SELECT l.id, l."clienteId", l.status, l."isTrial", ${VENCIMENTO}, l."hwidServidor", c.email, ${NOME_DO_CLIENTE}
         FROM public.licencas l ${JUNTAR_CLIENTE}
        WHERE l.id = $1`,
      [licencaId],
    )
    return linha ?? null
  }

  async hwidRevogado(licencaId: string, hwid: string): Promise<boolean> {
    const linhas = await this.banco.consultar(
      `SELECT 1 FROM public.licencas_hwids_revogados WHERE "licencaId" = $1 AND hwid = $2 LIMIT 1`,
      [licencaId, hwid],
    )
    return linhas.length > 0
  }

  async assumirServidorSeVazio(licencaId: string, hwid: string): Promise<string | null> {
    // Grava SÓ se estiver vazio, num comando só. Se duas máquinas chegarem juntas, o banco
    // tranca a linha: a segunda espera a primeira terminar, vê que já não está vazio e não grava.
    await this.banco.consultar(
      `UPDATE public.licencas SET "hwidServidor" = $2 WHERE id = $1 AND ("hwidServidor" IS NULL OR "hwidServidor" = '')`,
      [licencaId, hwid],
    )
    // Lê o que ficou gravado (o desta máquina ou o de quem chegou antes), como o legado.
    const [linha] = await this.banco.consultar<{ hwidServidor: string | null }>(`SELECT "hwidServidor" FROM public.licencas WHERE id = $1`, [licencaId])
    return linha?.hwidServidor ?? null
  }

  paraOPainel(): Promise<LicencaNoPainel[]> {
    // Todas as licenças, as mais novas primeiro (a mesma ordem da tela do legado).
    return this.banco.consultar<LicencaNoPainel>(
      `SELECT l.id, l."clienteId", l.status, l."isTrial", ${VENCIMENTO}, l."nomeDispositivo", c.email, ${NOME_DO_CLIENTE}, p.nome AS plano
         FROM public.licencas l ${JUNTAR_CLIENTE}
         LEFT JOIN public.planos p ON p.id = l."planoId"
        ORDER BY l."criadoEm" DESC`,
    )
  }

  async todosOsIds(): Promise<string[]> {
    return (await this.banco.consultar<{ id: string }>(`SELECT id FROM public.licencas`)).map(l => l.id)
  }

  async statusDe(ids: string[]): Promise<Map<string, string>> {
    if (ids.length === 0) return new Map() // nada a perguntar: nem vai ao banco
    const linhas = await this.banco.consultar<{ id: string; status: string }>(`SELECT id, status FROM public.licencas WHERE id = ANY($1::text[])`, [ids])
    return new Map(linhas.map(l => [l.id, l.status]))
  }
}

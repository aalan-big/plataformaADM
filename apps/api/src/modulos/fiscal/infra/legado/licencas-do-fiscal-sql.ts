// ============================================================================
// LicencasDoFiscal lendo as tabelas do LEGADO (fiscal FIS-09 §5 e §6.B.2).
//
// ⚠ ESTE É O ÚNICO ARQUIVO DO FISCAL QUE CONHECE AS TABELAS DA LICENÇA.
// As tabelas licencas, licencas_hwids_revogados, planos, modulos, plano_modulos,
// licencas_modulos_extras e empresas_fiscal_config são de OUTROS módulos
// (licenca, catalogo, o próprio legado fiscal), que ainda não migraram.
// Na fase 5 este arquivo é trocado por licenca.obterDireitos (e a ficha, pelo
// novo módulo fiscal), e nenhum caso de uso muda.
//
// SÓ LEITURA: só há SELECT aqui. Nenhuma escrita no schema public.
// Datas: as colunas são "timestamp" SEM fuso, gravadas em UTC pelo Prisma. Lidas direto,
// o pg as trataria como hora local; por isso cada uma passa por AT TIME ZONE 'UTC'
// (aprendizado _shared/learn/2026-12-01-datas-do-prisma-no-pg-sem-fuso.md).
// ============================================================================
import type { BancoDeDados } from '../../../../plataforma/banco/banco-de-dados'
import type { LicencaFiscal } from '../../dominio/direito-fiscal'
import type { LicencasDoFiscal } from '../../aplicacao/portas/licencas-do-fiscal'

export class LicencasDoFiscalSql implements LicencasDoFiscal {
  constructor(private readonly banco: BancoDeDados) {}

  async porId(licencaId: string): Promise<LicencaFiscal | null> {
    // 1. A licença: status, vencimento, e os ids que ligam ao plano e ao cliente.
    const [licenca] = await this.banco.consultar<{ id: string; status: LicencaFiscal['status']; venceEm: Date | null; clienteId: string; planoId: string }>(
      `SELECT l.id, l.status, (l."dataVencimento" AT TIME ZONE 'UTC') AS "venceEm", l."clienteId", l."planoId"
         FROM public.licencas l
        WHERE l.id = $1`,
      [licencaId],
    )
    if (!licenca) return null

    // 2. Os módulos VIGENTES: os do plano + os extras que ainda valem (sem vencimento ou com vencimento no futuro).
    //    Módulo desativado no catálogo (ativo = false) não conta de jeito nenhum.
    //    "now() AT TIME ZONE 'UTC'" é a hora de agora no mesmo relógio das colunas sem fuso.
    const modulos = await this.banco.consultar<{ identificador: string }>(
      `SELECT m.identificador
         FROM public.modulos m
        WHERE m.ativo = true
          AND (
            m.id IN (SELECT pm."moduloId" FROM public.plano_modulos pm WHERE pm."planoId" = $1)
            OR m.id IN (
              SELECT e."moduloId" FROM public.licencas_modulos_extras e
               WHERE e."licencaId" = $2 AND (e."dataVencimento" IS NULL OR e."dataVencimento" > (now() AT TIME ZONE 'UTC'))
            )
          )
        ORDER BY m.identificador`,
      [licenca.planoId, licenca.id],
    )

    // 3. A ficha fiscal do CLIENTE da licença (uma por cliente). Não lemos nenhum token nem segredo da ficha.
    const [ficha] = await this.banco.consultar<{ cnpj: string; ambiente: number; certificadoStatus: string; certificadoVenceEm: Date | null }>(
      `SELECT f.cnpj, f.ambiente, f."certificadoStatus", (f."certificadoVencimento" AT TIME ZONE 'UTC') AS "certificadoVenceEm"
         FROM public.empresas_fiscal_config f
        WHERE f."clienteId" = $1`,
      [licenca.clienteId],
    )

    return {
      id: licenca.id,
      status: licenca.status,
      venceEm: licenca.venceEm,
      modulos: modulos.map(m => m.identificador),
      empresa: ficha ?? null,
    }
  }

  async hwidRevogado(licencaId: string, hwid: string): Promise<boolean> {
    const linhas = await this.banco.consultar(
      `SELECT 1 FROM public.licencas_hwids_revogados WHERE "licencaId" = $1 AND hwid = $2 LIMIT 1`,
      [licencaId, hwid],
    )
    return linhas.length > 0
  }
}

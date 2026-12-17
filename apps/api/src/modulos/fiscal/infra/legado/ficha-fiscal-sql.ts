// ============================================================================
// FichaFiscal lendo e gravando a ficha do LEGADO (fiscal FIS-13 §5.3; ADR-003, decisão 4).
//
// ⚠ EXCEÇÃO DE ESCRITA REGISTRADA no schema "public". A ficha (public.empresas_fiscal_config) é do legado:
// o painel e o legado a leem. As rotas antigas "certificado" e "ativacao" a gravavam; agora a ponte as atende
// e precisa continuar gravando. Este é o ÚNICO arquivo que escreve ali, e SÓ estes dois comandos:
//   1. UPDATE de certificadoStatus, certificadoVencimento e cscConfigurado (sempre false);
//   2. INSERT da linha da ficha (ativação), com ON CONFLICT DO NOTHING.
// Nenhuma outra coluna e nenhuma outra tabela. Some na FIS-12, quando a ficha migra para o schema "fiscal".
//
// Datas: as colunas são "timestamp" SEM fuso, em UTC. Lemos com AT TIME ZONE 'UTC' e gravamos convertendo
// de timestamptz para UTC (aprendizado _shared/learn/2026-12-01-datas-do-prisma-no-pg-sem-fuso.md).
// ============================================================================
import { randomUUID } from 'node:crypto'
import type { BancoDeDados } from '../../../../plataforma/banco/banco-de-dados'
import type { FichaDaLoja, FichaFiscal, NovaFicha } from '../../aplicacao/portas/ficha-fiscal'

export class FichaFiscalSql implements FichaFiscal {
  constructor(private readonly banco: BancoDeDados) {}

  async porLicenca(licencaId: string): Promise<FichaDaLoja | null> {
    // A ficha é do CLIENTE da licença (uma por cliente).
    const [ficha] = await this.banco.consultar<FichaDaLoja>(
      `SELECT f."clienteId", f.cnpj, f."razaoSocial", f."inscricaoEstadual", f.ambiente, f."certificadoStatus",
              (f."certificadoVencimento" AT TIME ZONE 'UTC') AS "certificadoVenceEm", f."cscConfigurado"
         FROM public.licencas l
         JOIN public.empresas_fiscal_config f ON f."clienteId" = l."clienteId"
        WHERE l.id = $1`,
      [licencaId],
    )
    return ficha ?? null
  }

  async atualizarCertificado(clienteId: string, certificado: { status: 'ATIVO'; venceEm: Date | null }): Promise<void> {
    // O vencimento só muda quando veio um (como o legado). O texto ISO tem fuso ("Z"); o AT TIME ZONE 'UTC' o
    // converte para o relógio UTC sem fuso da coluna.
    await this.banco.consultar(
      `UPDATE public.empresas_fiscal_config
          SET "certificadoStatus" = $2,
              "certificadoVencimento" = COALESCE(($3::timestamptz AT TIME ZONE 'UTC'), "certificadoVencimento"),
              "cscConfigurado" = false,
              "atualizadoEm" = (now() AT TIME ZONE 'UTC')
        WHERE "clienteId" = $1`,
      [clienteId, certificado.status, certificado.venceEm ? certificado.venceEm.toISOString() : null],
    )
  }

  async criar(nova: NovaFicha): Promise<'CRIADA' | 'CNPJ_DE_OUTRO_CLIENTE'> {
    // Sem a licença não há cliente: devolve "outro cliente" só para o caso de uso recusar (ele já conferiu a licença antes).
    const [licenca] = await this.banco.consultar<{ clienteId: string }>(`SELECT "clienteId" FROM public.licencas WHERE id = $1`, [nova.licencaId])
    if (!licenca) return 'CNPJ_DE_OUTRO_CLIENTE'
    // ON CONFLICT DO NOTHING cobre a unicidade do CNPJ e a do cliente. RETURNING só devolve linha se gravou.
    const gravada = await this.banco.consultar(
      `INSERT INTO public.empresas_fiscal_config (id, "clienteId", cnpj, "razaoSocial", "inscricaoEstadual", ambiente, "certificadoStatus", "atualizadoEm")
       VALUES ($1, $2, $3, $4, $5, 1, 'AUSENTE', (now() AT TIME ZONE 'UTC'))
       ON CONFLICT DO NOTHING
       RETURNING id`,
      [randomUUID(), licenca.clienteId, nova.cnpj, nova.razaoSocial, nova.inscricaoEstadual],
    )
    return gravada.length > 0 ? 'CRIADA' : 'CNPJ_DE_OUTRO_CLIENTE'
  }
}

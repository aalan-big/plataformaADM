// ============================================================================
// Caso de uso: GET /v2/erp/fiscal/config (fiscal FIS-09 §4.2 e §6.B.6).
//
// Responde ao ERP "o fiscal desta loja está pronto? Se não, por quê?". É uma rota
// BARATA: tudo vem da ficha local da licença, SEM chamar a NotaBig (o ERP pode
// chamar toda vez que abre a tela). Por isso este caso de uso nem recebe um
// cliente da NotaBig. E nunca devolve certificado, senha ou token.
// ============================================================================
import type { LicencaFiscal } from '../dominio/direito-fiscal'
import type { OpcoesDoFiscal } from './opcoes-do-fiscal'
import type { Relogio } from './portas/relogio'

// Os códigos que impedem emitir. O ERP decide o que mostrar por eles.
export type PendenciaDoFiscal =
  | 'LICENCA_NAO_ATIVA'
  | 'MODULO_NFE_AUSENTE'
  | 'EMPRESA_NAO_CONFIGURADA'
  | 'CERTIFICADO_VENCIDO'
  | 'AMBIENTE_NAO_LIBERADO'

export type ConfigFiscalDoErp = {
  cnpj: string | null //                 formatado (12.345.678/0001-95); null sem ficha
  ambiente: number | null //             o da ficha (1 ou 2); null sem ficha
  ambienteLiberado: boolean //           a PLATAFORMA deixa emitir neste ambiente hoje?
  moduloNfe: boolean //                  a licença tem o módulo NFE vigente?
  certificado: { situacao: string; venceEm: string | null } | null // da ficha; null sem ficha
  pronto: boolean //                     true só sem nenhuma pendência
  pendencias: PendenciaDoFiscal[]
}

// 12345678000195 → 12.345.678/0001-95 (só para mostrar; a ficha guarda só os dígitos).
function formatarCnpj(cnpj: string): string {
  return cnpj.replace(/^(\d{2})(\d{3})(\d{3})(\d{4})(\d{2})$/, '$1.$2.$3/$4-$5')
}

export class ConsultarConfigFiscal {
  constructor(
    private readonly relogio: Relogio,
    private readonly opcoes: OpcoesDoFiscal,
  ) {}

  // Recebe a licença que o guard já leu e conferiu: não lê a base de novo.
  executar(entrada: { licenca: LicencaFiscal }): ConfigFiscalDoErp {
    const { licenca } = entrada
    const empresa = licenca.empresa
    const agora = this.relogio.agora()

    const moduloNfe = licenca.modulos.includes('NFE')
    // O ambiente da ficha só vale se a plataforma liberar emitir nele (FISCAL_AMBIENTES_LIBERADOS).
    const ambienteLiberado = empresa !== null && (this.opcoes.ambientesLiberados as readonly number[]).includes(empresa.ambiente)
    // Vencido = a ficha diz VENCIDO, ou a data de vencimento já passou.
    const certificadoVencido = empresa !== null
      && (empresa.certificadoStatus === 'VENCIDO' || (empresa.certificadoVenceEm !== null && empresa.certificadoVenceEm < agora))

    // A ordem é fixa: o ERP mostra na ordem em que chegam.
    const pendencias: PendenciaDoFiscal[] = []
    if (licenca.status !== 'ATIVA') pendencias.push('LICENCA_NAO_ATIVA')
    if (!moduloNfe) pendencias.push('MODULO_NFE_AUSENTE')
    if (empresa === null) pendencias.push('EMPRESA_NAO_CONFIGURADA')
    if (certificadoVencido) pendencias.push('CERTIFICADO_VENCIDO')
    if (empresa !== null && !ambienteLiberado) pendencias.push('AMBIENTE_NAO_LIBERADO')

    return {
      cnpj: empresa ? formatarCnpj(empresa.cnpj) : null,
      ambiente: empresa?.ambiente ?? null,
      ambienteLiberado,
      moduloNfe,
      certificado: empresa ? { situacao: empresa.certificadoStatus, venceEm: empresa.certificadoVenceEm?.toISOString() ?? null } : null,
      pronto: pendencias.length === 0,
      pendencias,
    }
  }
}

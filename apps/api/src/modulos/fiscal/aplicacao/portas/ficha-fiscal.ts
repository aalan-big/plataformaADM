// ============================================================================
// Porta: a ficha fiscal da loja (fiscal FIS-13 §5.3).
//
// A ficha é do LEGADO (public.empresas_fiscal_config). Esta porta lê e faz as ÚNICAS gravações
// que a ADR-003 (decisão 4) permite: o estado do certificado e a criação da linha na ativação.
// A implementação (infra/legado/ficha-fiscal-sql.ts) é o único arquivo que faz isso e some na FIS-12.
// ============================================================================

export type FichaDaLoja = {
  clienteId: string
  cnpj: string
  razaoSocial: string
  inscricaoEstadual: string | null
  ambiente: number //                       1 produção, 2 homologação
  certificadoStatus: string //               ATIVO | VENCIDO | AUSENTE
  certificadoVenceEm: Date | null
  cscConfigurado: boolean
}

export type NovaFicha = { licencaId: string; cnpj: string; razaoSocial: string; inscricaoEstadual: string | null }

export interface FichaFiscal {
  porLicenca(licencaId: string): Promise<FichaDaLoja | null>
  // Grava SÓ certificadoStatus, certificadoVencimento e cscConfigurado=false.
  atualizarCertificado(clienteId: string, certificado: { status: 'ATIVO'; venceEm: Date | null }): Promise<void>
  // Cria a linha da ficha (ambiente padrão 1, certificado AUSENTE) para o cliente da licença.
  // CNPJ_DE_OUTRO_CLIENTE: o CNPJ já está numa ficha de outro cliente (nada é gravado).
  criar(nova: NovaFicha): Promise<'CRIADA' | 'CNPJ_DE_OUTRO_CLIENTE'>
}

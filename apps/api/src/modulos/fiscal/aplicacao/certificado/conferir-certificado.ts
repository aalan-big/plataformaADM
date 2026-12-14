// ============================================================================
// Caso de uso: conferir o certificado ATIVO de um CNPJ no cofre da NotaBig —
// GET /v2/fiscal/certificados/{cnpj} (fiscal FIS-02 §6.3).
// ============================================================================
import { avisoDoCertificado } from '../../dominio/aviso-de-vencimento'
import { certificadoNaoEncontrado, ErroDoProvedor, traduzirErroDoProvedor } from '../../dominio/erros'
import { exigirNotabigConfigurada, type OpcoesDoFiscal } from '../opcoes-do-fiscal'
import type { Contexto } from '../portas/consulta-do-token'
import type { CertificadoAtivo, CofreDeCertificados } from '../portas/cofre-de-certificados'

export class ConferirCertificado {
  constructor(
    private readonly cofre: CofreDeCertificados,
    private readonly opcoes: OpcoesDoFiscal,
  ) {}

  async executar(entrada: Contexto & { cnpj: string }): Promise<CertificadoAtivo & { aviso: string | null }> {
    exigirNotabigConfigurada(this.opcoes) // sem configuração → 503, sem chamar

    let certificado: CertificadoAtivo | null
    try {
      certificado = await this.cofre.buscarAtivo(entrada)
    } catch (erro) {
      if (!(erro instanceof ErroDoProvedor)) throw erro
      // O adaptador já transforma o 404 em null; esta linha cobre o caso de o 404 chegar mesmo assim.
      throw traduzirErroDoProvedor(erro, { quando404: certificadoNaoEncontrado(), permissao: 'certificados:gerir' })
    }
    if (certificado === null) throw certificadoNaoEncontrado() // 404: não há certificado ativo
    return { ...certificado, aviso: avisoDoCertificado(certificado.venceEmDias, this.opcoes.diasDeAviso) }
  }
}

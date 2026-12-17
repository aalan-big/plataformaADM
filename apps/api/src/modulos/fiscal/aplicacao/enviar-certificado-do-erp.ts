// ============================================================================
// Caso de uso: POST /erp/fiscal/certificado da rota antiga (fiscal FIS-13 §4.3).
// Envia o .pfx ao cofre da NotaBig NO CNPJ DA FICHA (nunca de outro) e grava na ficha o estado do certificado.
// O .pfx e a senha viram Segredo logo na entrada: nada depois daqui os mostra em log ou erro.
// ============================================================================
import { ErroDeNegocio } from '../../../plataforma/erros/erro-de-negocio'
import type { CadastrarCertificado } from './certificado/cadastrar-certificado'
import { Segredo } from './portas/cofre-de-certificados'
import type { Contexto } from './portas/consulta-do-token'
import type { FichaFiscal } from './portas/ficha-fiscal'

export type CertificadoEnviado = { cnpj: string; validoAte: Date | null }

export class EnviarCertificadoDoErp {
  constructor(private readonly fichas: FichaFiscal, private readonly cadastrar: CadastrarCertificado) {}

  async executar(entrada: Contexto & { licencaId: string; arquivoBase64: string; senha: string }): Promise<CertificadoEnviado> {
    const ficha = await this.fichas.porLicenca(entrada.licencaId)
    if (!ficha) throw new ErroDeNegocio('EMPRESA_FISCAL_NAO_CONFIGURADA', 'A empresa fiscal desta licença ainda não foi configurada.', 'CONFLITO')

    const ativo = await this.cadastrar.executar({
      idDaRequisicao: entrada.idDaRequisicao, requisicaoId: entrada.requisicaoId, quem: entrada.quem,
      cnpj: ficha.cnpj, certificado: new Segredo(entrada.arquivoBase64), senha: new Segredo(entrada.senha),
    })
    const validoAte = Number.isNaN(Date.parse(ativo.validoAte)) ? null : new Date(ativo.validoAte)
    await this.fichas.atualizarCertificado(ficha.clienteId, { status: 'ATIVO', venceEm: validoAte })
    return { cnpj: ficha.cnpj, validoAte }
  }
}

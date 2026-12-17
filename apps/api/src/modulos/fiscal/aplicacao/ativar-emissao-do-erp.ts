// ============================================================================
// Caso de uso: POST /erp/fiscal/ativacao da rota antiga (fiscal FIS-13 §4.3).
// Sem Focus não há "empresa" a cadastrar na emissora: a ativação vira (1) garantir a ficha da loja e
// (2) mandar o certificado ao cofre da NotaBig. Mantém as travas do legado: só cria a ficha se a licença
// tem o módulo NFE (trava de custo), e a ficha de um CNPJ não vira a de outro.
// ============================================================================
import { ErroDeNegocio } from '../../../plataforma/erros/erro-de-negocio'
import { cnpjDeOutroCliente, cnpjDivergenteNaAtivacao, emissoraRecusou, licencaFiscalNaoEncontrada } from '../dominio/erros'
import type { CadastrarCertificado } from './certificado/cadastrar-certificado'
import { Segredo } from './portas/cofre-de-certificados'
import type { Contexto } from './portas/consulta-do-token'
import type { FichaFiscal } from './portas/ficha-fiscal'
import type { LicencasDoFiscal } from './portas/licencas-do-fiscal'

export type AtivacaoDoErp = {
  acao: 'CRIADA' | 'ATUALIZADA'
  cnpj: string
  validoAte: Date | null
  ambiente: number
  cscConfigurado: boolean
}

export type EntradaDaAtivacao = Contexto & {
  licencaId: string
  emitente: { cnpj: string; razaoSocial: string | null; inscricaoEstadual: string | null }
  arquivoBase64: string
  senha: string
}

export class AtivarEmissaoDoErp {
  constructor(
    private readonly fichas: FichaFiscal,
    private readonly licencas: LicencasDoFiscal,
    private readonly cadastrar: CadastrarCertificado,
  ) {}

  async executar(entrada: EntradaDaAtivacao): Promise<AtivacaoDoErp> {
    const cnpj = entrada.emitente.cnpj.replace(/\D/g, '')
    let ficha = await this.fichas.porLicenca(entrada.licencaId)
    let acao: 'CRIADA' | 'ATUALIZADA' = 'ATUALIZADA'

    if (!ficha) {
      // Trava de custo: só cria a ficha de quem contratou a NF-e.
      const licenca = await this.licencas.porId(entrada.licencaId)
      if (!licenca) throw licencaFiscalNaoEncontrada()
      if (!licenca.modulos.includes('NFE'))
        throw new ErroDeNegocio('EMPRESA_FISCAL_NAO_CONFIGURADA', 'Nenhuma configuração fiscal vinculada a esta licença.', 'NAO_ENCONTRADO')
      const criada = await this.fichas.criar({
        licencaId: entrada.licencaId, cnpj, razaoSocial: entrada.emitente.razaoSocial?.trim() || cnpj, inscricaoEstadual: entrada.emitente.inscricaoEstadual,
      })
      if (criada === 'CNPJ_DE_OUTRO_CLIENTE') throw cnpjDeOutroCliente()
      acao = 'CRIADA'
      ficha = await this.fichas.porLicenca(entrada.licencaId)
    }
    if (!ficha) throw licencaFiscalNaoEncontrada() // a ficha acabou de ser criada: não deveria acontecer
    if (ficha.cnpj !== cnpj) throw cnpjDivergenteNaAtivacao()

    let validoAte: Date | null
    try {
      const ativo = await this.cadastrar.executar({
        idDaRequisicao: entrada.idDaRequisicao, requisicaoId: entrada.requisicaoId, quem: entrada.quem,
        cnpj: ficha.cnpj, certificado: new Segredo(entrada.arquivoBase64), senha: new Segredo(entrada.senha),
      })
      validoAte = Number.isNaN(Date.parse(ativo.validoAte)) ? null : new Date(ativo.validoAte)
    } catch (erro) {
      // A NotaBig recusou o certificado: no legado isso era "a emissora recusou o cadastro" (422).
      if (erro instanceof ErroDeNegocio && erro.codigo === 'CERTIFICADO_RECUSADO') throw emissoraRecusou(erro.mensagem)
      throw erro
    }
    await this.fichas.atualizarCertificado(ficha.clienteId, { status: 'ATIVO', venceEm: validoAte })
    return { acao, cnpj: ficha.cnpj, validoAte, ambiente: ficha.ambiente, cscConfigurado: false }
  }
}

// ============================================================================
// ArquivosFiscais em memória (fiscal FIS-06): guarda os pedidos e devolve o
// arquivo (ou o erro) que o teste escolher. Sem rede.
// ============================================================================
import type { ArquivoFiscal, ArquivosFiscais } from '../../aplicacao/portas/arquivos-fiscais'
import type { Contexto } from '../../aplicacao/portas/consulta-do-token'
import type { QualArquivo } from '../../dominio/arquivo'

// Um XML de exemplo (fictício), em bytes.
export function umArquivo(mudar: Partial<ArquivoFiscal> = {}): ArquivoFiscal {
  return {
    bytes: new TextEncoder().encode('<nfeProc versao="4.00"><NFe/><protNFe/></nfeProc>'),
    tipoDeConteudo: 'application/xml', nomeDoArquivo: 'nfe-teste-0001-procNFe.xml', ...mudar,
  }
}

export class ArquivosEmMemoria implements ArquivosFiscais {
  pedidos: (Contexto & { cnpj: string; ref: string; qual: QualArquivo })[] = []
  arquivo: ArquivoFiscal = umArquivo()
  erro: Error | null = null

  async baixar(pedido: Contexto & { cnpj: string; ref: string; qual: QualArquivo }): Promise<ArquivoFiscal> {
    this.pedidos.push(pedido)
    if (this.erro) throw this.erro
    return this.arquivo
  }
}

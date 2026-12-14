// ============================================================================
// CofreDeCertificados em memória (fiscal FIS-02): guarda as chamadas e devolve
// o certificado (ou o erro) que o teste escolher. Sem rede.
// ============================================================================
import type { Contexto } from '../../aplicacao/portas/consulta-do-token'
import { Segredo, type CertificadoAtivo, type CofreDeCertificados } from '../../aplicacao/portas/cofre-de-certificados'

// Um certificado de exemplo, nos nossos nomes (dados fictícios).
export function umCertificado(mudar: Partial<CertificadoAtivo> = {}): CertificadoAtivo {
  return {
    cnpj: '11222333000181', titular: 'EMPRESA EXEMPLO LTDA:11222333000181', numeroSerie: '0a1b2c3d4e5f',
    impressaoDigital: 'f'.repeat(64), validoDe: '2026-01-10T00:00:00-03:00', validoAte: '2027-01-10T23:59:59-03:00',
    venceEmDias: 29, ...mudar,
  }
}

export class CofreEmMemoria implements CofreDeCertificados {
  cadastros: (Contexto & { cnpj: string; certificado: Segredo; senha: Segredo })[] = []
  buscas: (Contexto & { cnpj: string })[] = []
  certificado: CertificadoAtivo | null = umCertificado()
  erro: Error | null = null

  async cadastrar(pedido: Contexto & { cnpj: string; certificado: Segredo; senha: Segredo }): Promise<CertificadoAtivo> {
    // A porta só aceita os segredos embrulhados (FIS-02 D-4): se vier texto solto, é bug.
    if (!(pedido.certificado instanceof Segredo) || !(pedido.senha instanceof Segredo)) throw new Error('segredo sem embrulho')
    this.cadastros.push(pedido)
    if (this.erro) throw this.erro
    return this.certificado ?? umCertificado()
  }

  async buscarAtivo(pedido: Contexto & { cnpj: string }): Promise<CertificadoAtivo | null> {
    this.buscas.push(pedido)
    if (this.erro) throw this.erro
    return this.certificado
  }
}

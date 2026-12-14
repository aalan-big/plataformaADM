// ============================================================================
// Caso de uso: "quem é o emitente desta chamada do ERP?" (fiscal FIS-09 §6.B.3).
//
// O ERP NÃO escolhe o emitente. A licença vem do token; o CNPJ e o ambiente vêm
// da ficha fiscal do cliente dessa licença, lida da base a CADA chamada. Este caso
// de uso confere tudo o que impede a loja de usar o fiscal e devolve o emitente.
// Quem chama é o guard do módulo (http/erp-fiscal.guard.ts), antes do pipe do corpo.
// ============================================================================
import { exigirDireitoFiscal, type LicencaFiscal } from '../dominio/direito-fiscal'
import { licencaFiscalNaoEncontrada, maquinaRevogadaNoToken } from '../dominio/erros'
import type { LicencasDoFiscal } from './portas/licencas-do-fiscal'
import type { Relogio } from './portas/relogio'

// O emitente resolvido. "cnpj" e "ambiente" são null só quando a rota não exige módulo nem ficha
// (a rota de config): sem ficha não há CNPJ para mostrar.
export type EmitenteResolvido = {
  licencaId: string
  cnpj: string | null //      só dígitos (14), como está na ficha
  ambiente: number | null //  1 = produção, 2 = homologação, como está na ficha
  licenca: LicencaFiscal //   a licença inteira, para a rota de config montar a resposta sem ler de novo
}

export class ResolverEmitente {
  // As portas chegam pelo construtor: o caso de uso não cria nada sozinho.
  constructor(
    private readonly licencas: LicencasDoFiscal,
    private readonly relogio: Relogio,
  ) {}

  async executar(entrada: { licencaId: string; hwid: string | null; exigirModulo: boolean }): Promise<EmitenteResolvido> {
    // 1. Máquina revogada: 401 antes de tudo (como o guard do backup e o do legado).
    //    Token sem hwid não é revogação: a rota segue e as outras conferências decidem.
    if (entrada.hwid && (await this.licencas.hwidRevogado(entrada.licencaId, entrada.hwid))) throw maquinaRevogadaNoToken()

    // 2. A licença é lida da base a cada chamada: não existe "token antigo" para poupar (achado S2).
    const licenca = await this.licencas.porId(entrada.licencaId)
    if (!licenca) throw licencaFiscalNaoEncontrada()

    // 3. Status, vencimento, módulo NFE e ficha. Lança o erro com o código certo (regra pura do domínio).
    exigirDireitoFiscal(licenca, this.relogio.agora(), { exigirModulo: entrada.exigirModulo })

    return {
      licencaId: licenca.id,
      cnpj: licenca.empresa?.cnpj ?? null,
      ambiente: licenca.empresa?.ambiente ?? null,
      licenca,
    }
  }
}

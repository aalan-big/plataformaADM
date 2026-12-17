// ============================================================================
// Caso de uso: os dados que a rota antiga GET /erp/fiscal/config precisa (fiscal FIS-13 §4.3).
// Só LÊ a ficha local: nunca chama a NotaBig. O adaptador monta o texto das pendências.
// ============================================================================
import type { OpcoesDoFiscal } from './opcoes-do-fiscal'
import type { FichaDaLoja, FichaFiscal } from './portas/ficha-fiscal'

export type ConfigParaOErpAntigo = {
  ficha: FichaDaLoja | null //         null = a licença não tem ficha fiscal
  notabigConfigurada: boolean //       a plataforma tem a NotaBig ligada?
  ambienteLiberado: boolean //         a plataforma deixa emitir no ambiente da ficha?
}

export class ConsultarConfigDoErpAntigo {
  constructor(private readonly fichas: FichaFiscal, private readonly opcoes: OpcoesDoFiscal) {}

  async executar(entrada: { licencaId: string }): Promise<ConfigParaOErpAntigo> {
    const ficha = await this.fichas.porLicenca(entrada.licencaId)
    return {
      ficha,
      notabigConfigurada: this.opcoes.notabigConfigurada,
      ambienteLiberado: ficha !== null && (this.opcoes.ambientesLiberados as readonly number[]).includes(ficha.ambiente),
    }
  }
}

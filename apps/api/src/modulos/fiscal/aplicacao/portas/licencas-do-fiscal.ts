// ============================================================================
// Porta: "o que o fiscal precisa saber da licença" (fiscal FIS-09 §6.B.2).
//
// Uma PORTA é uma interface: o caso de uso diz o que precisa, e a infra
// (infra/legado/licencas-do-fiscal-sql.ts) implementa lendo as tabelas do legado.
// Nos testes entra uma versão em memória. Na fase 5 (módulo licenca) a implementação
// vira uma chamada a licenca.obterDireitos, e os casos de uso não mudam.
// ============================================================================
import type { LicencaFiscal } from '../../dominio/direito-fiscal'

export interface LicencasDoFiscal {
  // A licença com status, vencimento, módulos vigentes e ficha fiscal; null se não existir.
  porId(licencaId: string): Promise<LicencaFiscal | null>
  // Esta máquina (hwid) foi revogada para esta licença? (servidor trocado)
  hwidRevogado(licencaId: string, hwid: string): Promise<boolean>
}

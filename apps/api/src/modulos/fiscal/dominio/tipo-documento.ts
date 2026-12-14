// ============================================================================
// Os documentos que a NotaBig emite (fiscal FIS-03 §6.1). NFS-e não existe
// neste contrato.
// ============================================================================
import { modeloNaoLiberado } from './erros'

// "as const" fixa os valores (55 e 65), em vez de "qualquer número".
export const MODELO = { NFE: 55, NFCE: 65 } as const
export type Modelo = (typeof MODELO)[keyof typeof MODELO] // 55 | 65

// Nesta fase só a NF-e. A NFC-e entra depois mudando ESTA linha (o núcleo já recebe o modelo).
export const MODELOS_LIBERADOS: readonly Modelo[] = [MODELO.NFE]

// Recusa (409) um modelo ainda não liberado, ANTES de chamar a NotaBig.
export function exigirModeloLiberado(modelo: Modelo): void {
  if (!MODELOS_LIBERADOS.includes(modelo)) throw modeloNaoLiberado()
}

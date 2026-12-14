// ============================================================================
// "Esta máquina é o servidor atual da licença?" (SPEC-02 §6.5; LIC-05).
//
// O backup só entra e sai pelo SERVIDOR da licença. Sem esta regra, o token de
// um servidor antigo (trocado, mas com token ainda válido) baixaria o banco da
// empresa inteira.
// ============================================================================
import { hwidAusente, hwidDivergente, naoEhOServidor } from './erros'

// 'OK' = é o servidor. 'ASSUMIR' = a licença ainda não tem servidor: o caso de uso
// grava esta máquina como servidor e confere de novo com o valor gravado.
export type ResultadoDaConferencia = 'OK' | 'ASSUMIR'

export function conferirMaquina(entrada: {
  hwidDoToken: string | null //  a máquina que o token diz ser (assinado pela API: confiável)
  hwidDoCorpo?: string //        só nas rotas antigas, que ainda mandam o hwid no corpo
  servidorRegistrado: string | null
}): ResultadoDaConferencia {
  // 1. O token precisa dizer de qual máquina ele é.
  if (!entrada.hwidDoToken) throw hwidAusente()
  // 2. Se o corpo trouxe um hwid, ele tem que ser o mesmo do token.
  if (entrada.hwidDoCorpo !== undefined && entrada.hwidDoCorpo !== entrada.hwidDoToken) throw hwidDivergente()
  // 3. Licença antiga, sem servidor (null ou texto vazio): quem chama o backup vira o servidor.
  if (!entrada.servidorRegistrado) return 'ASSUMIR'
  // 4. Já tem servidor, e não é esta máquina.
  if (entrada.servidorRegistrado !== entrada.hwidDoToken) throw naoEhOServidor()
  // 5. É o servidor.
  return 'OK'
}

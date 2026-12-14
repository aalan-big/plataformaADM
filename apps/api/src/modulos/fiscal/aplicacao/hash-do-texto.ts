// ============================================================================
// Hash do texto de um evento (fiscal FIS-05 §5.1 e D-3).
//
// A justificativa do cancelamento e a correção da carta são texto livre e podem
// trazer dados de pessoas: o banco guarda SÓ o sha256 delas, para reconhecer
// "o mesmo pedido de novo" sem guardar o texto. Fica na aplicação (e não no
// domínio) porque usa o "crypto" do Node, que a regra de fronteira do domínio
// não permite importar (conferido com o dependency-cruiser).
// ============================================================================
import { createHash } from 'node:crypto' // módulo do próprio Node: calcula o sha256

// sha256 do texto sem os espaços das pontas, em hexadecimal minúsculo (64 letras).
export function hashDoTexto(texto: string): string {
  return createHash('sha256').update(texto.trim(), 'utf8').digest('hex')
}

// ============================================================================
// Valida o corpo, o cabeçalho ou a query de uma rota antiga do FISCAL exatamente como o legado
// (parse da classe-base do FiscalController): 400, mensagem "Estrutura JSON inválida" e uma lista de
// { campo, mensagem }. Devolve só o CAMPO e a mensagem, nunca o valor recebido (tudo o que entra
// aqui pode ser segredo: senha do certificado, .pfx).
// ============================================================================
import type { z } from 'zod'
import { ErroNoFormatoLegado } from '../../../plataforma/http/formato-legado.decorator'

export function validarFiscalComoOLegado<Schema extends z.ZodType>(
  schema: Schema,
  valor: unknown,
  caminho: string, // req.url (o filtro do legado põe o caminho com a query em "path")
): z.output<Schema> {
  const resultado = schema.safeParse(valor)
  if (resultado.success) return resultado.data
  throw new ErroNoFormatoLegado(400, {
    statusCode: 400,
    path: caminho,
    message: 'Estrutura JSON inválida',
    detalhes: resultado.error.issues.map(problema => ({
      campo: problema.path.join('.'), // "emitente.cnpj"; vazio quando o próprio valor é o problema
      mensagem: problema.message,
    })),
  })
}

// "X-Confirmar-Duplicidade: sim|true|1" (como o legado).
export const confirmouDuplicidade = (valor?: string): boolean =>
  ['sim', 'true', '1'].includes(String(valor ?? '').trim().toLowerCase())

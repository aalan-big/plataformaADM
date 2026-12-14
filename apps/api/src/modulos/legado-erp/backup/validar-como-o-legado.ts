// ============================================================================
// Valida o corpo de uma rota antiga do backup EXATAMENTE como o legado
// (parseBody do erp-backup.service.ts): mesmo status (400), mesma mensagem,
// mesmo código e os problemas do Zod sem tradução (o legado manda em inglês).
// ============================================================================
import type { z } from 'zod'
import { ErroNoFormatoLegado } from '../../../plataforma/http/formato-legado.decorator'

export function validarComoOLegado<Schema extends z.ZodType>(
  schema: Schema,
  corpo: unknown,
  caminho: string, // req.url, que o filtro do legado põe em "path"
): z.output<Schema> {
  // safeParse não lança: devolve { success: true, data } ou { success: false, error }.
  const resultado = schema.safeParse(corpo)
  if (resultado.success) return resultado.data
  throw new ErroNoFormatoLegado(400, {
    statusCode: 400,
    path: caminho,
    message: 'Dados inválidos',
    codigo: 'BACKUP_DADOS_INVALIDOS',
    detalhes: resultado.error.issues,
  })
}

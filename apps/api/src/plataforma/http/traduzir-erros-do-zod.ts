// ============================================================================
// Traduz os problemas que o Zod encontrou para [{ campo, mensagem }] em PT-BR
// (acordo da plataforma D-09).
//
// NUNCA use z.config(...) para ligar o português no projeto todo: isso mudaria
// também as mensagens das rotas antigas, que o legado-erp valida com os schemas
// do legado e precisam continuar em inglês (iguais às do legado).
// ============================================================================
import { z } from 'zod'

// Os "tradutores" que já vêm dentro do Zod. Usamos o ptBR (português do Brasil):
// desde o Zod 4.6 o "pt" virou português de Portugal ("Demasiado pequeno..."), PLAT-12.
const portugues = z.locales.ptBR()
const ingles = z.locales.en() // usado só para saber se a mensagem é a padrão (em inglês)

// O tipo do "problema" que o Zod entrega, e o tipo que o tradutor dele espera.
type Problema = z.core.$ZodIssue
type EntradaDoTradutor = Parameters<typeof portugues.localeError>[0]

export interface CampoInvalido {
  campo: string
  mensagem: string
}

// O tradutor pode devolver texto ou { message }; esta função aceita os dois.
function textoDe(resultado: string | { message: string } | undefined | null): string {
  if (typeof resultado === 'string') return resultado
  return resultado?.message ?? 'Valor inválido'
}

export function traduzirErrosDoZod(problemas: readonly Problema[]): CampoInvalido[] {
  return problemas.map(problema => {
    const entrada = problema as unknown as EntradaDoTradutor
    const padraoEmIngles = textoDe(ingles.localeError(entrada))
    // Mensagem padrão do Zod → traduz. Mensagem escrita no schema
    // (ex.: 'Arquivo pequeno demais para ser um backup válido.') → fica como está.
    const mensagem = problema.message === padraoEmIngles ? textoDe(portugues.localeError(entrada)) : problema.message
    // "tamanhoBytes" ou "cliente.cnpj"; vazio quando o problema é o corpo inteiro.
    const campo = problema.path.map(String).join('.') || '(corpo)'
    return { campo, mensagem }
  })
}

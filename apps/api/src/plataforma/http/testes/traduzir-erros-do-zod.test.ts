// Testes da tradução das mensagens do Zod para PT-BR (PLAT-03 §10.1).
import { describe, it, expect } from 'vitest'
import { z } from 'zod'
import { traduzirErrosDoZod } from '../traduzir-erros-do-zod'

// Roda o schema e devolve só os problemas (issues) encontrados.
function problemas(schema: z.ZodType, valor: unknown) {
  const resultado = schema.safeParse(valor)
  if (resultado.success) throw new Error('era para falhar')
  return resultado.error.issues
}

describe('traduzirErrosDoZod', () => {
  it('1. número pequeno demais vira mensagem em português, com o campo', () => {
    const [item] = traduzirErrosDoZod(problemas(z.object({ tamanhoBytes: z.number().min(1024) }), { tamanhoBytes: 5 }))
    expect(item).toEqual({ campo: 'tamanhoBytes', mensagem: 'Pequeno demais: esperava que o número fosse >= 1024' })
  })

  it('2. opção fora da lista vira mensagem em português', () => {
    const [item] = traduzirErrosDoZod(problemas(z.object({ tipo: z.enum(['full', 'fragmento']) }), { tipo: 'x' }))
    expect(item!.mensagem).toMatch(/^Opção inválida/)
  })

  it('3. mensagem escrita no schema é mantida', () => {
    const schema = z.object({ tamanhoBytes: z.number().min(1024, 'Arquivo pequeno demais para ser um backup válido.') })
    const [item] = traduzirErrosDoZod(problemas(schema, { tamanhoBytes: 5 }))
    expect(item!.mensagem).toBe('Arquivo pequeno demais para ser um backup válido.')
  })

  it('4. erro na raiz (o corpo nem é objeto) usa o campo "(corpo)"', () => {
    const [item] = traduzirErrosDoZod(problemas(z.object({ a: z.string() }), 'texto'))
    expect(item!.campo).toBe('(corpo)')
  })

  it('5. nada global mudou: fora do tradutor o Zod continua em inglês', () => {
    const [problema] = problemas(z.string(), 1)
    expect(problema!.message).toMatch(/^Invalid input/)
  })
})

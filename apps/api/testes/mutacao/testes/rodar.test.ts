// Testes da ferramenta de mutação (apps/api/testes/mutacao/rodar.mjs): a parte que
// mexe em arquivo precisa ser segura, porque altera código de verdade por alguns segundos.
import { describe, it, expect, afterEach } from 'vitest'
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { aplicarNoTexto, comMutacao, restaurarInterrompidas } from '../rodar.mjs'

const pastas: string[] = []
// Uma pasta temporária com um arquivo de exemplo; devolve o caminho do arquivo e a pasta da "trava".
function arquivoDeExemplo(conteudo: string) {
  const pasta = mkdtempSync(join(tmpdir(), 'mutacao-teste-'))
  pastas.push(pasta)
  const arquivo = join(pasta, 'regra.ts')
  writeFileSync(arquivo, conteudo)
  return { arquivo, travas: join(pasta, 'travas') }
}
afterEach(() => { for (const p of pastas.splice(0)) rmSync(p, { recursive: true, force: true }) })

describe('aplicarNoTexto', () => {
  it('troca o trecho quando ele aparece exatamente uma vez', () => {
    expect(aplicarNoTexto('if (a >= b) x()', 'a >= b', 'a > b')).toBe('if (a > b) x()')
  })

  it('recusa trecho ausente ou repetido (a lista ficou velha em relação ao código)', () => {
    expect(() => aplicarNoTexto('if (a) x()', 'a >= b', 'a > b')).toThrow('aparece 0 vez(es)')
    expect(() => aplicarNoTexto('a >= b; a >= b', 'a >= b', 'a > b')).toThrow('aparece 2 vez(es)')
  })
})

describe('comMutacao', () => {
  it('altera o arquivo só durante o trabalho e devolve o original depois, mesmo com erro', async () => {
    const { arquivo, travas } = arquivoDeExemplo('const limite = a >= b\n')
    let visto = ''
    await expect(comMutacao({ arquivo, antes: 'a >= b', depois: 'a > b' }, travas, async () => {
      visto = readFileSync(arquivo, 'utf8')
      throw new Error('o teste quebrou no meio')
    })).rejects.toThrow('o teste quebrou no meio')
    expect(visto).toBe('const limite = a > b\n') //                   durante: mutado
    expect(readFileSync(arquivo, 'utf8')).toBe('const limite = a >= b\n') // depois: original
  })
})

describe('restaurarInterrompidas', () => {
  it('devolve o original de uma execução que morreu no meio (sobrou a cópia de segurança)', () => {
    const { arquivo, travas } = arquivoDeExemplo('mutado\n')
    // Simula a sobra de uma execução interrompida: a trava guarda o original; o arquivo ficou mutado.
    mkdirSync(travas, { recursive: true })
    writeFileSync(join(travas, 'interrompida.json'), JSON.stringify({ arquivo, original: 'original\n' }))
    expect(restaurarInterrompidas(travas)).toEqual([arquivo])
    expect(readFileSync(arquivo, 'utf8')).toBe('original\n')
    expect(existsSync(join(travas, 'interrompida.json'))).toBe(false)
  })

  it('sem trava nenhuma, não faz nada', () => {
    const { travas } = arquivoDeExemplo('x')
    expect(restaurarInterrompidas(travas)).toEqual([])
  })
})

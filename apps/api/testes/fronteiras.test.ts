// Prova que cada regra de fronteira quebra com um import proibido (PLAT-06 §10).
// Roda o dependency-cruiser no miniprojeto testes/fronteiras/ com a MESMA configuração do src/.
import { describe, it, expect, beforeAll } from 'vitest'
import { execFileSync } from 'node:child_process'
import { resolve } from 'node:path'

const pastaDoMiniprojeto = resolve(__dirname, 'fronteiras')
// arquivo de origem → nomes das regras violadas por ele
const violacoes = new Map<string, Set<string>>()

beforeAll(() => {
  let saida: string
  try {
    // O executável direto, e não "npx": dentro de um workspace o npx roda a partir de apps/api
    // e analisaria o src/ de verdade em vez do miniprojeto.
    const depcruise = resolve(__dirname, '../../../node_modules/.bin/depcruise')
    saida = execFileSync(depcruise, ['src', '--config', '.dependency-cruiser.cjs', '--output-type', 'json'], {
      cwd: pastaDoMiniprojeto,
      encoding: 'utf8',
      maxBuffer: 20 * 1024 * 1024,
    })
  } catch (erro) {
    // Com violações o depcruise sai com erro, mas o JSON vem completo na saída.
    saida = (erro as { stdout: string }).stdout
  }
  const resultado = JSON.parse(saida) as { summary: { violations: { from: string; rule: { name: string } }[] } }
  for (const violacao of resultado.summary.violations) {
    if (!violacoes.has(violacao.from)) violacoes.set(violacao.from, new Set())
    violacoes.get(violacao.from)!.add(violacao.rule.name)
  }
}, 60_000)

const regrasDe = (arquivo: string) => [...(violacoes.get(`src/${arquivo}`) ?? [])]

describe('regras de fronteira', () => {
  it('1. importar arquivo interno de outro módulo → so-pelo-index', () => {
    expect(regrasDe('modulos/backup/aplicacao/viola-index.ts')).toContain('so-pelo-index')
  })

  it('2. Base importando Núcleo → camada-acima', () => {
    expect(regrasDe('modulos/identidade/viola-camada.ts')).toContain('camada-acima')
  })

  it('3. Negócio importando Negócio (mesma camada) → camada-acima', () => {
    expect(regrasDe('modulos/backup/viola-mesma-camada.ts')).toContain('camada-acima')
  })

  it('4. plataforma importando módulo → plataforma-nao-conhece-modulos', () => {
    expect(regrasDe('plataforma/http/viola-plataforma.ts')).toContain('plataforma-nao-conhece-modulos')
  })

  it('5. domínio importando @nestjs/common → dominio-puro; erro-de-negocio é permitido', () => {
    expect(regrasDe('modulos/backup/dominio/viola-nest.ts')).toContain('dominio-puro')
    expect(regrasDe('modulos/backup/dominio/permitido-erro.ts')).toEqual([])
  })

  it('6. aplicação importando infra ou o banco → aplicacao-sem-infra; a unidade de trabalho é permitida', () => {
    expect(regrasDe('modulos/backup/aplicacao/viola-infra.ts')).toContain('aplicacao-sem-infra')
    expect(regrasDe('modulos/backup/aplicacao/viola-banco.ts')).toContain('aplicacao-sem-infra')
    expect(regrasDe('modulos/backup/aplicacao/permitido-uow.ts')).toEqual([])
  })

  it('7. importar o legado-erp → ninguem-importa-legado-erp', () => {
    expect(regrasDe('modulos/backup/http/viola-legado.ts')).toContain('ninguem-importa-legado-erp')
  })

  it('8. importar @startbig/database → sem-codigo-do-legado', () => {
    expect(regrasDe('qualquer/viola-database.ts')).toContain('sem-codigo-do-legado')
  })

  it('9. @startbig/schemas fora do legado-erp → schemas-do-legado-so-no-adaptador; no legado-erp é permitido', () => {
    expect(regrasDe('modulos/backup/viola-schemas.ts')).toContain('schemas-do-legado-so-no-adaptador')
    expect(regrasDe('modulos/legado-erp/permitido-schemas.ts')).toEqual([])
  })

  it('10. dois arquivos que se importam → no-circular', () => {
    expect(regrasDe('ciclo/a.ts')).toContain('no-circular')
  })
})

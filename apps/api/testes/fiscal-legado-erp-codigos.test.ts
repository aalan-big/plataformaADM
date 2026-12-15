// Caso 28 da FIS-13: TODO código de erro do fiscal novo (FIS-01 a FIS-09 e da ponte) tem tradução para o ERP antigo,
// ou cai de propósito na lista de "lacunas conhecidas" abaixo. Código novo sem tradução quebra este teste:
// quem cria o código decide, na hora, o que o ERP recebe (e nenhum código novo vaza ao ERP por esquecimento).
import { describe, expect, it } from 'vitest'
import { readFileSync, readdirSync, statSync } from 'node:fs'
import { join } from 'node:path'
import { ErroDeNegocio } from '../src/plataforma/erros/erro-de-negocio'
import { paraErroAntigo } from '../src/modulos/legado-erp/fiscal/traduzir-para-erp'

const RAIZ = join(__dirname, '../src/modulos/fiscal')

// Todos os .ts de produção do fiscal (fora de testes/).
function arquivos(pasta: string): string[] {
  return readdirSync(pasta).flatMap(nome => {
    const caminho = join(pasta, nome)
    if (statSync(caminho).isDirectory()) return nome === 'testes' ? [] : arquivos(caminho)
    return caminho.endsWith('.ts') ? [caminho] : []
  })
}

// Códigos que o ERP antigo NUNCA recebe nestas rotas (são de rotas /v2, de tarefas ou de downloads do admin),
// ou que ainda não têm tradução própria e caem no status do tipo, com aviso no log. Cada um com o motivo.
const LACUNAS_CONHECIDAS: Record<string, string> = {}

function codigosDoFiscal(): string[] {
  const achados = new Set<string>()
  for (const arquivo of arquivos(RAIZ)) {
    const texto = readFileSync(arquivo, 'utf8')
    // new ErroDeNegocio('CODIGO', ...)   e   codigo: 'CODIGO' nas tabelas de regras.
    for (const m of texto.matchAll(/new ErroDeNegocio\(\s*'([A-Z][A-Z0-9_]+)'/g)) achados.add(m[1]!)
    for (const m of texto.matchAll(/\bcodigo:\s*'([A-Z][A-Z0-9_]+)'/g)) achados.add(m[1]!)
  }
  return [...achados].sort()
}

describe('28. nenhum código do fiscal novo vaza ao ERP antigo sem tradução', () => {
  const codigos = codigosDoFiscal()

  it('achou os códigos conhecidos (o teste não está varrendo o vazio)', () => {
    expect(codigos.length).toBeGreaterThan(40)
    for (const c of ['NOTA_REJEITADA_PELA_SEFAZ', 'NOTA_NAO_ENCONTRADA', 'CHAVE_DE_IDEMPOTENCIA_JA_USADA', 'EMPRESA_FISCAL_NAO_CONFIGURADA']) expect(codigos).toContain(c)
  })

  it.each(codigos)('%s tem tradução (ou está na lista de lacunas conhecidas)', codigo => {
    const traduzido = paraErroAntigo(new ErroDeNegocio(codigo, 'mensagem', 'CONFLITO'), '/erp/fiscal/nfe/emitir', { grupo: 'nota', operacao: 'emitir' })
    if (codigo in LACUNAS_CONHECIDAS) return
    expect(traduzido.lacuna, `${codigo} caiu no caso "sem tradução": acrescente uma linha em traduzir-para-erp.ts`).toBeNull()
  })

  it('o código do sistema novo nunca aparece no corpo que o ERP lê (só os códigos antigos)', () => {
    const permitidos = new Set([
      'LICENCA_HWID_REVOGADO', 'LICENCA_NAO_ENCONTRADA', 'SEM_CONFIGURACAO_FISCAL', 'NOTA_DUPLICADA_SUSPEITA', 'NOTA_NAO_ENCONTRADA_NA_EMISSORA',
      'requisicao_invalida', 'CNPJ_DE_OUTRO_CLIENTE', 'CNPJ_DIVERGENTE', 'EMISSORA_RECUSOU', 'PLATAFORMA_SEM_TOKEN_DA_CONTA', undefined,
    ])
    for (const codigo of codigos) {
      for (const operacao of ['emitir', 'certificado', 'arquivo'] as const) {
        const { corpo } = paraErroAntigo(new ErroDeNegocio(codigo, 'mensagem', 'CONFLITO'), '/x', { grupo: operacao === 'certificado' ? 'config' : 'nota', operacao })
        expect(permitidos.has(corpo.codigo as string | undefined), `${codigo}/${operacao} devolveria o código "${String(corpo.codigo)}"`).toBe(true)
      }
    }
  })
})

// Testes das regras puras dos arquivos da nota (fiscal FIS-06 §10.1).
import { describe, it, expect } from 'vitest'
import {
  conteudoConfere, ehArquivoDeEvento, nomePadrao, nomeSeguro, refParaNome, TAMANHO_MAXIMO_DO_ARQUIVO, tipoDeConteudoDe, type QualArquivo,
} from '../dominio/arquivo'

// "TextEncoder" transforma texto em bytes (UTF-8), como chegaria da NotaBig.
const bytes = (texto: string) => new TextEncoder().encode(texto)

describe('dominio/arquivo', () => {
  it('1. tipoDeConteudoDe para os 5 tipos (PDF só no DANFE e no PDF da carta)', () => {
    const casos: [QualArquivo, string][] = [
      [{ tipo: 'XML_DA_NOTA' }, 'application/xml'],
      [{ tipo: 'DANFE' }, 'application/pdf'],
      [{ tipo: 'XML_DO_CANCELAMENTO' }, 'application/xml'],
      [{ tipo: 'XML_DA_CARTA', sequencia: 1 }, 'application/xml'],
      [{ tipo: 'PDF_DA_CARTA', sequencia: 1 }, 'application/pdf'],
    ]
    for (const [qual, esperado] of casos) expect(tipoDeConteudoDe(qual), qual.tipo).toBe(esperado)
    expect(TAMANHO_MAXIMO_DO_ARQUIVO).toBe(10 * 1024 * 1024)
  })

  it('2. conteudoConfere: PDF com %PDF-; XML com <, com BOM + <, com espaços + <; JSON e vazio não conferem', () => {
    expect(conteudoConfere('application/pdf', bytes('%PDF-1.7 resto'))).toBe(true)
    expect(conteudoConfere('application/pdf', bytes('PDF-1.7'))).toBe(false)
    expect(conteudoConfere('application/pdf', bytes('%PDF'))).toBe(false) // curto demais
    expect(conteudoConfere('application/xml', bytes('<nfeProc/>'))).toBe(true)
    expect(conteudoConfere('application/xml', new Uint8Array([0xef, 0xbb, 0xbf, 0x3c, 0x61]))).toBe(true) // BOM + "<a"
    expect(conteudoConfere('application/xml', bytes(' \n\r\t<nfeProc/>'))).toBe(true)
    expect(conteudoConfere('application/xml', bytes('{"message":"x"}'))).toBe(false)
    expect(conteudoConfere('application/xml', new Uint8Array())).toBe(false)
    expect(conteudoConfere('application/pdf', new Uint8Array())).toBe(false)
    expect(conteudoConfere('application/xml', bytes('   '))).toBe(false) // só espaços
  })

  it('3. nomeSeguro aceita nome de arquivo comum e recusa aspas, barra, quebra de linha, ponto no começo, 151 caracteres e null', () => {
    expect(nomeSeguro('11222333000181-procNFe.xml')).toBe('11222333000181-procNFe.xml')
    expect(nomeSeguro('danfe-andre-0001.pdf')).toBe('danfe-andre-0001.pdf')
    for (const ruim of ['a"b.xml', '../x.xml', 'a/b.xml', 'a\nb.pdf', '.oculto', 'a b.pdf', 'x'.repeat(151), '', 'nota-ção.xml'])
      expect(nomeSeguro(ruim), JSON.stringify(ruim)).toBeNull()
    expect(nomeSeguro('x'.repeat(150))).toBe('x'.repeat(150))
    expect(nomeSeguro(null)).toBeNull()
  })

  it('4. nomePadrao e refParaNome (a ref vira um nome seguro)', () => {
    expect(refParaNome('andre/0001 x')).toBe('andre_0001_x')
    expect(refParaNome('a'.repeat(80))).toHaveLength(60)
    expect(nomePadrao({ tipo: 'XML_DA_NOTA' }, 'andre-0001')).toBe('nfe-andre-0001-procNFe.xml')
    expect(nomePadrao({ tipo: 'DANFE' }, 'andre/0001')).toBe('danfe-andre_0001.pdf')
    expect(nomePadrao({ tipo: 'XML_DO_CANCELAMENTO' }, 'andre-0001')).toBe('nfe-andre-0001-cancelamento-procEventoNFe.xml')
    expect(nomePadrao({ tipo: 'XML_DA_CARTA', sequencia: 2 }, 'andre-0001')).toBe('nfe-andre-0001-cce-2-procEventoNFe.xml')
    expect(nomePadrao({ tipo: 'PDF_DA_CARTA', sequencia: 20 }, 'andre-0001')).toBe('cce-20-andre-0001.pdf')
    // Todo nome padrão passa na regra de nome seguro (nunca quebra o cabeçalho).
    expect(nomeSeguro(nomePadrao({ tipo: 'DANFE' }, '"x"\n../y'))).not.toBeNull()
  })

  it('5. ehArquivoDeEvento: só cancelamento e carta', () => {
    expect([ehArquivoDeEvento({ tipo: 'XML_DA_NOTA' }), ehArquivoDeEvento({ tipo: 'DANFE' })]).toEqual([false, false])
    expect([ehArquivoDeEvento({ tipo: 'XML_DO_CANCELAMENTO' }), ehArquivoDeEvento({ tipo: 'PDF_DA_CARTA', sequencia: 1 })]).toEqual([true, true])
  })
})

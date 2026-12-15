// Testes da URL assinada dos arquivos (fiscal FIS-13 §6.6, caso 38).
import { describe, it, expect } from 'vitest'
import { AssinarUrlDeArquivo } from '../aplicacao/assinar-url-de-arquivo'

const SEGREDO = 'segredo-de-teste-com-mais-de-32-caracteres'
const agora = new Date('2026-12-14T12:00:00Z')
const conteudo = { licencaId: 'lic-1', ref: 'v-1', tipo: 'xml' as const }

describe('AssinarUrlDeArquivo', () => {
  const assinador = new AssinarUrlDeArquivo(SEGREDO)

  it('ida e volta: devolve licença, ref e tipo, e vale por 24 h', () => {
    const a = assinador.assinar(conteudo, agora)
    expect(assinador.conferir(a, agora)).toMatchObject(conteudo)
    expect(assinador.conferir(a, new Date(agora.getTime() + 23 * 3600_000))).not.toBeNull()
    expect(assinador.conferir(a, new Date(agora.getTime() + 24 * 3600_000))).toBeNull() // venceu
  })

  it('a assinatura não leva o segredo e é segura em URL (base64url)', () => {
    const a = assinador.assinar(conteudo, agora)
    expect(a).toMatch(/^[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$/)
    expect(a).not.toContain(SEGREDO)
  })

  it('adulterada (corpo trocado, hmac trocado, partes a mais ou a menos) ou de outro segredo → null', () => {
    const a = assinador.assinar(conteudo, agora)
    const [corpo, hmac] = a.split('.') as [string, string]
    const outro = Buffer.from(JSON.stringify({ ...conteudo, ref: 'v-2', expiraEm: agora.getTime() + 1e9 })).toString('base64url')
    expect(assinador.conferir(`${outro}.${hmac}`, agora)).toBeNull()
    expect(assinador.conferir(`${corpo}.${hmac.slice(0, -2)}AA`, agora)).toBeNull()
    expect(assinador.conferir(corpo, agora)).toBeNull()
    expect(assinador.conferir(`${a}.x`, agora)).toBeNull()
    expect(assinador.conferir('', agora)).toBeNull()
    expect(new AssinarUrlDeArquivo('outro-segredo-qualquer-com-32-caracteres!').conferir(a, agora)).toBeNull()
  })
})

describe('AssinarUrlDeArquivo: arquivos da carta', () => {
  const assinador = new AssinarUrlDeArquivo(SEGREDO)

  it('a URL da carta leva o tipo e a sequência da carta, e volta igual na conferência', () => {
    const a = assinador.assinar({ licencaId: 'lic-1', ref: 'v-1', tipo: 'pdf-carta', sequencia: 2 }, agora)
    expect(assinador.conferir(a, agora)).toMatchObject({ licencaId: 'lic-1', ref: 'v-1', tipo: 'pdf-carta', sequencia: 2 })
  })
})

describe('AssinarUrlDeArquivo sem segredo configurado', () => {
  it('não assina (503 URL_ASSINADA_NAO_CONFIGURADA) e não confere nada como válido', () => {
    const semSegredo = new AssinarUrlDeArquivo('')
    expect(() => semSegredo.assinar(conteudo, agora)).toThrowError(expect.objectContaining({ codigo: 'URL_ASSINADA_NAO_CONFIGURADA' }))
    // Uma assinatura feita com o segredo VAZIO à mão também não pode valer.
    const falsa = new AssinarUrlDeArquivo('qualquer-segredo-com-mais-de-32-caracteres').assinar(conteudo, agora)
    expect(semSegredo.conferir(falsa, agora)).toBeNull()
  })
})

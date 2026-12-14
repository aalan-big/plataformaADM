// Testes do adaptador do bucket R2 (SPEC-03 §10.4), sem rede: o "send" do cliente S3
// é trocado por uma função falsa que responde o que cada teste quer.
// (A assinatura de URL não usa a rede: é só conta com a chave secreta.)
import { describe, it, expect, vi } from 'vitest'
import { S3Client, type S3ClientConfig } from '@aws-sdk/client-s3'
import { ArmazenamentoR2 } from '../infra/armazenamento-r2'
import { loggerMudo } from './apoio-sql'
import { RelogioParado } from './em-memoria/outras-portas-em-memoria'

// Configuração de um bucket de teste (credenciais falsas).
const configurado = {
  BACKUP_S3_BUCKET: 'bucket-teste',
  BACKUP_S3_ACCESS_KEY_ID: 'chave-falsa',
  BACKUP_S3_SECRET_ACCESS_KEY: 'segredo-falso',
  BACKUP_S3_ENDPOINT: 'https://conta.r2.example.com',
  BACKUP_S3_REGION: 'auto',
  BACKUP_S3_PATH_STYLE: undefined,
}

// Monta o adaptador com um cliente S3 cujo "send" é falso; devolve os dois para o teste.
function montar(responder: (comando: { constructor: { name: string }; input: Record<string, unknown> }) => unknown = () => ({})) {
  const send = vi.fn(async (comando: { constructor: { name: string }; input: Record<string, unknown> }) => responder(comando))
  const criarCliente = (opcoes: S3ClientConfig) => {
    const cliente = new S3Client(opcoes)
    cliente.send = send as unknown as S3Client['send'] // troca só o envio; a assinatura continua a real
    return cliente
  }
  const r2 = new ArmazenamentoR2(configurado, loggerMudo(), new RelogioParado(new Date('2026-12-01T12:00:00Z')), criarCliente)
  return { r2, send }
}

describe('ArmazenamentoR2', () => {
  it('1. a URL de envio assina o content-length e vale 30 minutos', async () => {
    const { r2 } = montar()
    const { url, expiraEm } = await r2.gerarUrlDeEnvio({ chave: 'clientes/c/l/ciclos/2026-11-30/full.zip', tamanhoBytes: 2048 })
    const endereco = new URL(url)
    // path-style: o bucket vai no caminho, não no subdomínio (o R2 sempre aceita assim).
    expect(endereco.pathname).toBe('/bucket-teste/clientes/c/l/ciclos/2026-11-30/full.zip')
    expect(endereco.searchParams.get('X-Amz-SignedHeaders')).toBe('content-length;host')
    expect(endereco.searchParams.get('X-Amz-Expires')).toBe('1800')
    expect(expiraEm.toISOString()).toBe('2026-12-01T12:30:00.000Z')
  })

  it('URL de download vale 5 minutos e leva o nome do arquivo (sem aspas)', async () => {
    const { r2 } = montar()
    const { url, expiraEm } = await r2.gerarUrlDeDownload('a/b.zip', 'jose"x.zip')
    const endereco = new URL(url)
    expect(endereco.searchParams.get('X-Amz-Expires')).toBe('300')
    expect(endereco.searchParams.get('response-content-disposition')).toBe('attachment; filename="josex.zip"')
    expect(expiraEm.toISOString()).toBe('2026-12-01T12:05:00.000Z')
  })

  it('2. HeadObject com NotFound → null; com tamanho → { tamanhoBytes }; outro erro sobe', async () => {
    const naoAchou = montar(() => { throw Object.assign(new Error('x'), { name: 'NotFound' }) })
    expect(await naoAchou.r2.conferirObjeto('k')).toBeNull()
    const achou = montar(() => ({ ContentLength: 4096 }))
    expect(await achou.r2.conferirObjeto('k')).toEqual({ tamanhoBytes: 4096 })
    const quebrou = montar(() => { throw Object.assign(new Error('sem rede'), { name: 'TimeoutError' }) })
    await expect(quebrou.r2.conferirObjeto('k')).rejects.toThrow('sem rede')
  })

  it('3. removerChaves com 2500 chaves → 3 lotes (o limite do S3 é 1000 por chamada)', async () => {
    const { r2, send } = montar()
    const chaves = Array.from({ length: 2500 }, (_, i) => `k${i}`)
    expect(await r2.removerChaves(chaves)).toBe(2500)
    const lotes = send.mock.calls.map(([c]) => ((c.input.Delete as { Objects: unknown[] }).Objects).length)
    expect(lotes).toEqual([1000, 1000, 500])
    expect(await r2.removerChaves([])).toBe(0)
  })

  it('4. removerPrefixo com simular lista tudo, conta, e não chama DeleteObjects', async () => {
    // Duas páginas de listagem: 2 objetos e depois 1.
    const { r2, send } = montar(c => {
      if (c.constructor.name !== 'ListObjectsV2Command') return {}
      return c.input.ContinuationToken
        ? { Contents: [{ Key: 'p/3' }], IsTruncated: false }
        : { Contents: [{ Key: 'p/1' }, { Key: 'p/2' }], IsTruncated: true, NextContinuationToken: 'pagina-2' }
    })
    expect(await r2.removerPrefixo('p/', { simular: true })).toBe(3)
    expect(send.mock.calls.map(([c]) => c.constructor.name)).toEqual(['ListObjectsV2Command', 'ListObjectsV2Command'])
    // Sem simular, apaga página por página.
    send.mockClear()
    expect(await r2.removerPrefixo('p/', {})).toBe(3)
    expect(send.mock.calls.filter(([c]) => c.constructor.name === 'DeleteObjectsCommand')).toHaveLength(2)
  })

  it('listarPastas devolve só o nome de cada pasta, seguindo as páginas', async () => {
    const { r2 } = montar(c =>
      c.input.ContinuationToken
        ? { CommonPrefixes: [{ Prefix: 'clientes/c2/' }], IsTruncated: false }
        : { CommonPrefixes: [{ Prefix: 'clientes/c1/' }], IsTruncated: true, NextContinuationToken: 't' },
    )
    expect(await r2.listarPastas('clientes/')).toEqual(['c1', 'c2'])
  })

  it('5. sem bucket → configurado false (e o cliente nem é criado)', () => {
    const criarCliente = vi.fn()
    const r2 = new ArmazenamentoR2({ ...configurado, BACKUP_S3_BUCKET: undefined }, loggerMudo(), new RelogioParado(), criarCliente)
    expect(r2.configurado).toBe(false)
    expect(criarCliente).not.toHaveBeenCalled()
    expect(montar().r2.configurado).toBe(true)
  })
})

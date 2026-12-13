// Testes do cliente HTTP ("baixar") e do adaptador ArquivosNotabig contra a NotaBig falsa
// (fiscal FIS-06 §10.3; critérios 1, 2, 4, 5, 6, 7, 10 e 11). Testes de contrato com a NotaBig:
// caminhos, cabeçalhos e respostas seguem o OpenAPI de referência (dados fictícios).
import { createHash, randomBytes } from 'node:crypto'
import { describe, it, expect, beforeAll, afterAll, beforeEach } from 'vitest'
import type { QualArquivo } from '../dominio/arquivo'
import { ErroDoProvedor } from '../dominio/erros'
import { ArquivosNotabig } from '../infra/notabig/arquivos-notabig'
import { ClienteHttpNotabig, lerNomeSugerido } from '../infra/notabig/cliente-http'
import { logCapturado } from './apoio/log-capturado'
import { subirNotabigFalsa, type NotabigFalsa } from './apoio/notabig-falsa'

const TOKEN = '1|nbk_token-de-mentira-para-teste'
const CHAVE = 'chave-de-teste-de-mentira'
const CNPJ = '11222333000181'
const contexto = { idDaRequisicao: '11111111-2222-4333-8444-555555555555', requisicaoId: 'req-1', quem: 'adm-1' }
const LIMITE = 10 * 1024 * 1024

// Um XML fictício e um "PDF" de 300 KB com TODOS os 256 valores de byte (inclusive sequências
// que não são UTF-8 válido): se alguém converter para texto no caminho, o sha256 muda.
const XML = Buffer.from('<?xml version="1.0"?><nfeProc versao="4.00"><NFe>exemplo-ficticio</NFe><protNFe/></nfeProc>', 'utf8')
function pdfDeTeste(tamanho = 300 * 1024): Buffer {
  const todos = Buffer.from(Array.from({ length: 256 }, (_v, i) => i)) // 0, 1, 2 ... 255
  return Buffer.concat([Buffer.from('%PDF-1.7\n'), todos, Buffer.from([0xc3, 0x28, 0xff, 0xfe]), randomBytes(tamanho)])
}
const sha256 = (dados: Uint8Array) => createHash('sha256').update(dados).digest('hex')

let falsa: NotabigFalsa
beforeAll(async () => { falsa = await subirNotabigFalsa() })
afterAll(async () => { await falsa.fechar() })
beforeEach(() => {
  falsa.pedidos.length = 0
  falsa.responder = () => ({ status: 200, corpo: XML, cabecalhos: { 'Content-Type': 'application/xml' } })
})

function montar(tempoMaximoMs = 2000) {
  const log = logCapturado()
  const cliente = new ClienteHttpNotabig({ NOTABIG_URL_BASE: falsa.url, NOTABIG_TOKEN: TOKEN, NOTABIG_CHAVE_TESTE: CHAVE, NOTABIG_TIMEOUT_MS: tempoMaximoMs }, log.logger)
  return { arquivos: new ArquivosNotabig(cliente), cliente, log }
}

const baixar = (arquivos: ArquivosNotabig, qual: QualArquivo, ref = 'andre-0001') => arquivos.baixar({ ...contexto, cnpj: CNPJ, ref, qual })

async function erroDe(promessa: Promise<unknown>): Promise<ErroDoProvedor> {
  const erro = await promessa.then(() => null, (e: unknown) => e)
  expect(erro).toBeInstanceOf(ErroDoProvedor)
  return erro as ErroDoProvedor
}

describe('ArquivosNotabig (contrato com a NotaBig)', () => {
  it('1. caminhos, Accept, Authorization, X-Request-Id e X-Chave-Teste; ref e cnpj codificados; sequência no caminho das cartas', async () => {
    const { arquivos } = montar()
    const pdf = pdfDeTeste(10)
    const casos: [QualArquivo, string, string][] = [
      [{ tipo: 'XML_DA_NOTA' }, `/api/v1/nfe/andre%2F0001/xml?cnpj=${CNPJ}`, 'application/xml'],
      [{ tipo: 'DANFE' }, `/api/v1/nfe/andre%2F0001/danfe?cnpj=${CNPJ}`, 'application/pdf'],
      [{ tipo: 'XML_DO_CANCELAMENTO' }, `/api/v1/nfe/andre%2F0001/cancelamento/xml?cnpj=${CNPJ}`, 'application/xml'],
      [{ tipo: 'XML_DA_CARTA', sequencia: 2 }, `/api/v1/nfe/andre%2F0001/carta-correcao/2/xml?cnpj=${CNPJ}`, 'application/xml'],
      [{ tipo: 'PDF_DA_CARTA', sequencia: 20 }, `/api/v1/nfe/andre%2F0001/carta-correcao/20/pdf?cnpj=${CNPJ}`, 'application/pdf'],
    ]
    for (const [qual, caminho, aceitar] of casos) {
      falsa.pedidos.length = 0
      falsa.responder = () => ({ status: 200, corpo: aceitar === 'application/pdf' ? pdf : XML, cabecalhos: { 'Content-Type': aceitar } })
      await baixar(arquivos, qual, 'andre/0001')
      const [pedido] = falsa.pedidos
      expect(pedido?.metodo, qual.tipo).toBe('GET')
      expect(pedido?.caminho, qual.tipo).toBe(caminho)
      expect(pedido?.cabecalhos, qual.tipo).toMatchObject({
        accept: aceitar, authorization: `Bearer ${TOKEN}`, 'x-request-id': contexto.idDaRequisicao, 'x-chave-teste': CHAVE,
      })
      expect(pedido?.cabecalhos['content-type']).toBeUndefined() // GET sem corpo
    }
  })

  it('2. integridade binária: 300 KB com os 256 valores de byte chegam com o MESMO sha256', async () => {
    const { arquivos } = montar()
    const pdf = pdfDeTeste()
    falsa.responder = () => ({ status: 200, corpo: pdf, cabecalhos: { 'Content-Type': 'application/pdf' } })
    const arquivo = await baixar(arquivos, { tipo: 'DANFE' })
    expect(arquivo.tipoDeConteudo).toBe('application/pdf')
    expect(arquivo.bytes.byteLength).toBe(pdf.length)
    expect(sha256(arquivo.bytes)).toBe(sha256(pdf))
  })

  it('XML com charset e text/xml são aceitos; o tipo devolvido é sempre o da rota (D-5)', async () => {
    const { arquivos } = montar()
    for (const tipo of ['application/xml; charset=utf-8', 'text/xml', 'Application/XML']) {
      falsa.responder = () => ({ status: 200, corpo: XML, cabecalhos: { 'Content-Type': tipo } })
      expect((await baixar(arquivos, { tipo: 'XML_DA_NOTA' })).tipoDeConteudo, tipo).toBe('application/xml')
    }
  })

  it('5. limite: 10 MB + 1 com Content-Length → desiste sem ler; sem Content-Length, em pedaços → cancela no meio', async () => {
    const { arquivos } = montar(5000)
    // Com Content-Length declarado acima do limite: nem começa a ler.
    falsa.responder = () => ({ escrever: res => {
      res.writeHead(200, { 'Content-Type': 'application/pdf', 'Content-Length': String(LIMITE + 1) })
      res.write(Buffer.from('%PDF-')) // manda só o começo; o cliente fecha antes do resto
    } })
    const comTamanho = await erroDe(baixar(arquivos, { tipo: 'DANFE' }))
    expect([comTamanho.desfecho, comTamanho.statusHttp, comTamanho.message]).toEqual(['INCERTO', 200, 'arquivo maior que o limite'])

    // Sem Content-Length (envio em pedaços): conta os bytes e cancela quando passa do limite.
    let enviados = 0
    let conexaoFechada = false
    falsa.responder = () => ({ escrever: res => {
      res.writeHead(200, { 'Content-Type': 'application/pdf' })
      const pedaco = Buffer.alloc(1024 * 1024, 0x41) // 1 MB de "A"
      res.write(Buffer.from('%PDF-'))
      res.on('close', () => { conexaoFechada = true })
      // Manda 1 MB a cada volta, até 20 MB; para se a conexão fechar antes.
      const mandar = () => {
        if (conexaoFechada || enviados >= 20) return res.end()
        enviados++
        res.write(pedaco, () => setImmediate(mandar))
      }
      mandar()
    } })
    const semTamanho = await erroDe(baixar(arquivos, { tipo: 'DANFE' }))
    expect([semTamanho.desfecho, semTamanho.message]).toEqual(['INCERTO', 'arquivo maior que o limite'])
    await new Promise(pronto => setTimeout(pronto, 50))
    expect(conexaoFechada).toBe(true)
    expect(enviados).toBeLessThan(20) // a NotaBig falsa viu a conexão fechar antes de mandar tudo
  })

  it('6. tempo esgotado no meio do envio dos bytes → INCERTO "tempo esgotado"', async () => {
    const { arquivos } = montar(300)
    falsa.responder = () => ({ escrever: res => {
      res.writeHead(200, { 'Content-Type': 'application/pdf' })
      res.write(Buffer.from('%PDF-1.7 começo')) // e nunca termina
    } })
    const erro = await erroDe(baixar(arquivos, { tipo: 'DANFE' }))
    expect([erro.desfecho, erro.message]).toEqual(['INCERTO', 'tempo esgotado'])
  })

  it('5. 200 com Content-Type errado (JSON), vazio ou conteúdo que não é XML/PDF → INCERTO (resposta inesperada)', async () => {
    const { arquivos } = montar()
    falsa.responder = () => ({ status: 200, corpo: { message: 'ok' } }) // JSON num 200
    expect((await erroDe(baixar(arquivos, { tipo: 'XML_DA_NOTA' }))).message).toBe('tipo de conteúdo inesperado')
    falsa.responder = () => ({ status: 200, corpo: Buffer.alloc(0), cabecalhos: { 'Content-Type': 'application/pdf' } })
    expect((await erroDe(baixar(arquivos, { tipo: 'DANFE' }))).message).toBe('resposta vazia')
    falsa.responder = () => ({ status: 200, corpo: Buffer.from('não sou pdf'), cabecalhos: { 'Content-Type': 'application/pdf' } })
    expect((await erroDe(baixar(arquivos, { tipo: 'DANFE' }))).message).toBe('conteúdo não é PDF')
    falsa.responder = () => ({ status: 200, corpo: Buffer.from('{"a":1}'), cabecalhos: { 'Content-Type': 'application/xml' } })
    expect((await erroDe(baixar(arquivos, { tipo: 'XML_DA_NOTA' }))).message).toBe('conteúdo não é XML')
    falsa.responder = () => ({ status: 203, corpo: XML, cabecalhos: { 'Content-Type': 'application/xml' } })
    const outro2xx = await erroDe(baixar(arquivos, { tipo: 'XML_DA_NOTA' }))
    expect([outro2xx.desfecho, outro2xx.statusHttp]).toEqual(['INCERTO', 203])
  })

  it('4. 404, 409, 401, 403 e 429 em JSON → desfechos do mapper; 500 com e sem sha256; 502 → INCERTO', async () => {
    const { arquivos } = montar()
    const casos: [number, string][] = [[404, 'NAO_ENCONTRADO'], [409, 'EM_ANDAMENTO'], [401, 'CREDENCIAL_RECUSADA'], [403, 'CREDENCIAL_RECUSADA'], [429, 'LIMITE_EXCEDIDO']]
    for (const [status, desfecho] of casos) {
      const cabecalhos: Record<string, string> = status === 429 ? { 'Retry-After': '30' } : {}
      falsa.responder = () => ({ status, corpo: { message: 'x' }, cabecalhos })
      const erro = await erroDe(baixar(arquivos, { tipo: 'XML_DA_NOTA' }))
      expect([erro.desfecho, erro.statusHttp], String(status)).toEqual([desfecho, status])
      if (status === 429) expect(erro.segundosParaEsperar).toBe(30)
    }
    for (const [mensagem, corrompido] of [['XML guardado não confere com o sha256: avise o suporte', true], ['Falha SHA-256 do arquivo', true], ['erro interno', false]] as const) {
      falsa.responder = () => ({ status: 500, corpo: { message: mensagem } })
      const erro = await erroDe(baixar(arquivos, { tipo: 'DANFE' }))
      expect([erro.desfecho, erro.statusHttp, erro.extras.arquivoCorrompido], mensagem).toEqual(['INCERTO', 500, corrompido])
    }
    falsa.responder = () => ({ status: 502, corpo: { message: 'sha256' } })
    const erro502 = await erroDe(baixar(arquivos, { tipo: 'DANFE' }))
    expect([erro502.desfecho, erro502.statusHttp, erro502.extras.arquivoCorrompido]).toEqual(['INCERTO', 502, undefined])
  })

  it('7. nome da NotaBig seguro é mantido; com aspas, barra, quebra de linha ou ponto no começo → nome padrão', async () => {
    const { arquivos } = montar()
    const comNome = (valor: string) => () => ({ status: 200, corpo: XML, cabecalhos: { 'Content-Type': 'application/xml', 'Content-Disposition': valor } })
    falsa.responder = comNome('attachment; filename="23261211222333000181550010000000011341069524-procNFe.xml"')
    expect((await baixar(arquivos, { tipo: 'XML_DA_NOTA' })).nomeDoArquivo).toBe('23261211222333000181550010000000011341069524-procNFe.xml')
    for (const ruim of ['attachment; filename="../x.xml"', 'attachment; filename=".oculto"', 'attachment; filename="a b\\".xml"', 'attachment'])
      expect((falsa.responder = comNome(ruim), await baixar(arquivos, { tipo: 'XML_DA_NOTA' })).nomeDoArquivo, ruim).toBe('nfe-andre-0001-procNFe.xml')
    falsa.responder = () => ({ status: 200, corpo: XML, cabecalhos: { 'Content-Type': 'application/xml' } }) // sem o cabeçalho
    expect((await baixar(arquivos, { tipo: 'XML_DA_NOTA' })).nomeDoArquivo).toBe('nfe-andre-0001-procNFe.xml')
  })

  it('lerNomeSugerido: com e sem aspas; ausente → null', () => {
    expect(lerNomeSugerido('attachment; filename="X.xml"')).toBe('X.xml')
    expect(lerNomeSugerido('attachment; filename=X.pdf; size=3')).toBe('X.pdf')
    expect(lerNomeSugerido('attachment')).toBeNull()
    expect(lerNomeSugerido(null)).toBeNull()
  })

  it('10. uma chamada por pedido (sem retentativa); a linha de log tem tamanhoBytes e tipo, nunca bytes, nome do arquivo, token ou CNPJ inteiro', async () => {
    const { arquivos, log } = montar()
    const nome = '23261211222333000181550010000000011341069524-procNFe.xml'
    falsa.responder = () => ({ status: 200, corpo: XML, cabecalhos: { 'Content-Type': 'application/xml', 'Content-Disposition': `attachment; filename="${nome}"` } })
    await baixar(arquivos, { tipo: 'XML_DA_NOTA' })
    falsa.responder = () => ({ status: 502, corpo: {} })
    await erroDe(baixar(arquivos, { tipo: 'XML_DA_CARTA', sequencia: 4 }))
    expect(falsa.pedidos).toHaveLength(2) // nenhuma repetição, nem no 502
    const [sucesso, falhou] = log.linhas()
    expect(sucesso).toMatchObject({ tipo: 'notabig', rota: '/nfe/{ref}/xml', status: 200, desfecho: 'SUCESSO', tamanhoBytes: XML.length, cnpj: '11**********81', ref: 'andre-0001' })
    expect(falhou).toMatchObject({ rota: '/nfe/{ref}/carta-correcao/{sequencia}/xml', status: 502, desfecho: 'INCERTO', sequencia: 4 })
    const texto = log.texto()
    for (const proibido of [TOKEN, CHAVE, CNPJ, 'exemplo-ficticio', 'nfeProc', nome, '23261211222333000181'])
      expect(texto, proibido).not.toContain(proibido)
  })
})

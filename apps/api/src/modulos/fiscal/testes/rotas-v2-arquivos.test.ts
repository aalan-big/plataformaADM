// Testes das rotas de ARQUIVO do fiscal (fiscal FIS-06 §10.4; critérios 1, 2, 3, 8, 10, 11, 13 e 14).
// Sobe o app de verdade (pipe, envelope, filtro de erros e guard da plataforma) com o adaptador de
// verdade apontando para a NotaBig falsa: os bytes passam por TODO o caminho, do "fetch" ao Express.
import { createHash } from 'node:crypto'
import { describe, it, expect, beforeAll, afterAll, beforeEach } from 'vitest'
import { SEGREDO_DO_ADMIN, tokenDoAdmin } from '../../../plataforma/seguranca/testes/apoio'
import { CHAVE_TESTE, TOKEN_NOTABIG, doAdmin, subirAppDoFiscal } from './apoio/app-do-fiscal'
import { subirNotabigFalsa, type NotabigFalsa } from './apoio/notabig-falsa'

const CNPJ = '11222333000181'
const XML = Buffer.from('<?xml version="1.0"?><nfeProc versao="4.00"><NFe>conteudo-ficticio</NFe></nfeProc>', 'utf8')
// "PDF" com todos os 256 valores de byte e sequências que não são UTF-8 válido.
const PDF = Buffer.concat([Buffer.from('%PDF-1.7\n'), Buffer.from(Array.from({ length: 256 }, (_v, i) => i)), Buffer.from([0xc3, 0x28, 0xff])])
const sha256 = (dados: Uint8Array) => createHash('sha256').update(dados).digest('hex')

let falsa: NotabigFalsa
let app: Awaited<ReturnType<typeof subirAppDoFiscal>>
beforeAll(async () => {
  falsa = await subirNotabigFalsa()
  app = await subirAppDoFiscal({ config: { NOTABIG_URL_BASE: falsa.url, NOTABIG_TOKEN: TOKEN_NOTABIG, NOTABIG_CHAVE_TESTE: CHAVE_TESTE } })
})
afterAll(async () => {
  await app.app.close()
  await falsa.fechar()
})
beforeEach(() => { falsa.pedidos.length = 0 })

// Um GET de arquivo: devolve status, cabeçalhos e os BYTES do corpo (sem converter para texto).
async function baixar(caminho: string, cabecalhos: Record<string, string> = doAdmin()) {
  const resposta = await fetch(app.url + caminho, { headers: cabecalhos })
  return { status: resposta.status, cabecalhos: resposta.headers, bytes: Buffer.from(await resposta.arrayBuffer()) }
}
const json = (bytes: Buffer) => JSON.parse(bytes.toString('utf8'))

// As rotas da parte A: [caminho, tipo da NotaBig, bytes, Content-Type esperado].
const ROTAS_DA_NOTA: [string, string, Buffer, string][] = [
  [`/v2/fiscal/nfe/andre-0001/xml?cnpj=${CNPJ}`, 'application/xml', XML, 'application/xml; charset=utf-8'],
  [`/v2/fiscal/nfe/andre-0001/danfe?cnpj=${CNPJ}`, 'application/pdf', PDF, 'application/pdf'],
]

describe('GET /v2/fiscal/nfe/{ref}/xml e /danfe (parte A)', () => {
  it('1/2. 200 com os bytes IGUAIS aos da NotaBig (sha256), sem envelope { data }, e os cabeçalhos da §4.2', async () => {
    for (const [caminho, tipoDaNotabig, bytes, tipoEsperado] of ROTAS_DA_NOTA) {
      falsa.responder = () => ({ status: 200, corpo: bytes, cabecalhos: { 'Content-Type': tipoDaNotabig, 'Content-Disposition': 'attachment; filename="nome-da-notabig.bin"' } })
      const resposta = await baixar(caminho)
      expect(resposta.status, caminho).toBe(200)
      expect(sha256(resposta.bytes), caminho).toBe(sha256(bytes)) // byte a byte igual
      expect(resposta.cabecalhos.get('content-type'), caminho).toBe(tipoEsperado)
      expect(resposta.cabecalhos.get('content-disposition')).toBe('attachment; filename="nome-da-notabig.bin"')
      expect(resposta.cabecalhos.get('content-length')).toBe(String(bytes.length))
      expect(resposta.cabecalhos.get('cache-control')).toBe('no-store')
      expect(resposta.cabecalhos.get('x-content-type-options')).toBe('nosniff')
      expect(resposta.cabecalhos.get('x-request-id')).toBeTruthy() // posto pela plataforma
    }
    expect(falsa.pedidos.map(p => p.caminho)).toEqual([`/api/v1/nfe/andre-0001/xml?cnpj=${CNPJ}`, `/api/v1/nfe/andre-0001/danfe?cnpj=${CNPJ}`])
  })

  it('3. NotaBig 404 → 404 NOTA_NAO_ENCONTRADA; 409 → 409 NOTA_SEM_ARQUIVO_AUTORIZADO; JSON { erro } com detalhes null', async () => {
    falsa.responder = () => ({ status: 404, corpo: { message: 'Não encontrado' } })
    const r404 = await baixar(ROTAS_DA_NOTA[0]![0])
    expect([r404.status, r404.cabecalhos.get('content-type')]).toEqual([404, 'application/json; charset=utf-8'])
    expect(json(r404.bytes)).toEqual({ erro: { codigo: 'NOTA_NAO_ENCONTRADA', mensagem: 'Não há nota com esta ref para este CNPJ.', detalhes: null } })
    falsa.responder = () => ({ status: 409, corpo: { message: 'Nota sem XML autorizado' } })
    const r409 = await baixar(ROTAS_DA_NOTA[1]![0])
    expect(r409.status).toBe(409)
    expect(json(r409.bytes).erro).toMatchObject({ codigo: 'NOTA_SEM_ARQUIVO_AUTORIZADO', detalhes: null })
  })

  it('4. 500 com sha256 → 503 NOTABIG_ARQUIVO_CORROMPIDO; 500 sem o texto e 502 → 503 NOTABIG_SEM_RESPOSTA', async () => {
    falsa.responder = () => ({ status: 500, corpo: { message: 'XML guardado não confere com o sha256: avise o suporte' } })
    expect(json((await baixar(ROTAS_DA_NOTA[0]![0])).bytes).erro.codigo).toBe('NOTABIG_ARQUIVO_CORROMPIDO')
    for (const status of [500, 502]) {
      falsa.responder = () => ({ status, corpo: { message: 'erro' } })
      const resposta = await baixar(ROTAS_DA_NOTA[1]![0])
      expect([resposta.status, json(resposta.bytes).erro.codigo], String(status)).toEqual([503, 'NOTABIG_SEM_RESPOSTA'])
    }
  })

  it('5. 200 com JSON no lugar do arquivo → 503 NOTABIG_RESPOSTA_INESPERADA', async () => {
    falsa.responder = () => ({ status: 200, corpo: { xml: '<x/>' } })
    const resposta = await baixar(ROTAS_DA_NOTA[0]![0])
    expect([resposta.status, json(resposta.bytes).erro.codigo]).toEqual([503, 'NOTABIG_RESPOSTA_INESPERADA'])
  })

  it('8. cnpj ausente ou inválido e ref com 61 caracteres → 422 ENTRADA_INVALIDA sem chamar a NotaBig', async () => {
    for (const caminho of ['/v2/fiscal/nfe/andre-0001/xml', '/v2/fiscal/nfe/andre-0001/danfe?cnpj=123', `/v2/fiscal/nfe/${'r'.repeat(61)}/xml?cnpj=${CNPJ}`]) {
      const resposta = await baixar(caminho)
      expect([resposta.status, json(resposta.bytes).erro.codigo], caminho).toEqual([422, 'ENTRADA_INVALIDA'])
    }
    expect(falsa.pedidos).toHaveLength(0)
  })

  it('9. 403 da NotaBig → 503 NOTABIG_SEM_PERMISSAO com nfe:consultar na mensagem', async () => {
    falsa.responder = () => ({ status: 403, corpo: { message: 'Sem permissão' } })
    const resposta = await baixar(ROTAS_DA_NOTA[1]![0])
    expect(resposta.status).toBe(503)
    expect(json(resposta.bytes).erro).toMatchObject({ codigo: 'NOTABIG_SEM_PERMISSAO' })
    expect(json(resposta.bytes).erro.mensagem).toContain('nfe:consultar')
  })

  it('10. o log da sessão não tem bytes do arquivo, nome do arquivo, token, chave de teste nem CNPJ inteiro', async () => {
    falsa.responder = () => ({ status: 200, corpo: XML, cabecalhos: { 'Content-Type': 'application/xml', 'Content-Disposition': 'attachment; filename="segredo-do-nome.xml"' } })
    await baixar(ROTAS_DA_NOTA[0]![0])
    const texto = app.log.texto()
    for (const proibido of [TOKEN_NOTABIG, CHAVE_TESTE, CNPJ, 'conteudo-ficticio', 'nfeProc', 'segredo-do-nome'])
      expect(texto, proibido).not.toContain(proibido)
    expect(app.log.linhas().some(linha => linha.tipo === 'notabig' && linha.tamanhoBytes === XML.length)).toBe(true)
  })

  it('14. sem token → 401; token sem papel ADMIN → 403 SEM_PERMISSAO; nada chega à NotaBig', async () => {
    for (const [caminho] of ROTAS_DA_NOTA) {
      expect((await baixar(caminho, {})).status, caminho).toBe(401)
      const naoAdmin = await baixar(caminho, { Authorization: `Bearer ${tokenDoAdmin(SEGREDO_DO_ADMIN, 'CLIENTE')}` })
      expect([naoAdmin.status, json(naoAdmin.bytes).erro.codigo], caminho).toEqual([403, 'SEM_PERMISSAO'])
    }
    expect(falsa.pedidos).toHaveLength(0)
  })

  it('NotaBig não configurada → 503 NOTABIG_NAO_CONFIGURADA', async () => {
    const semNotabig = await subirAppDoFiscal()
    try {
      const resposta = await fetch(`${semNotabig.url}${ROTAS_DA_NOTA[0]![0]}`, { headers: doAdmin() })
      expect([resposta.status, (await resposta.json()).erro.codigo]).toEqual([503, 'NOTABIG_NAO_CONFIGURADA'])
    } finally {
      await semNotabig.app.close()
    }
  })
})

// As rotas da parte B (arquivos dos eventos): [caminho na plataforma, caminho na NotaBig, tipo, bytes, Content-Type esperado].
const ROTAS_DE_EVENTO: [string, string, string, Buffer, string][] = [
  [`/v2/fiscal/nfe/andre-0001/cancelamento/xml?cnpj=${CNPJ}`, `/api/v1/nfe/andre-0001/cancelamento/xml?cnpj=${CNPJ}`, 'application/xml', XML, 'application/xml; charset=utf-8'],
  [`/v2/fiscal/nfe/andre-0001/carta-correcao/1/xml?cnpj=${CNPJ}`, `/api/v1/nfe/andre-0001/carta-correcao/1/xml?cnpj=${CNPJ}`, 'application/xml', XML, 'application/xml; charset=utf-8'],
  [`/v2/fiscal/nfe/andre-0001/carta-correcao/20/pdf?cnpj=${CNPJ}`, `/api/v1/nfe/andre-0001/carta-correcao/20/pdf?cnpj=${CNPJ}`, 'application/pdf', PDF, 'application/pdf'],
]

describe('GET .../cancelamento/xml e .../carta-correcao/{sequencia}/xml|pdf (parte B)', () => {
  it('11. 200 com os bytes IGUAIS (sha256), sem envelope, cabeçalhos da §4.2 e o caminho certo na NotaBig (sequência 1 e 20 aceitas)', async () => {
    for (const [caminho, naNotabig, tipoDaNotabig, bytes, tipoEsperado] of ROTAS_DE_EVENTO) {
      falsa.pedidos.length = 0
      falsa.responder = () => ({ status: 200, corpo: bytes, cabecalhos: { 'Content-Type': tipoDaNotabig } })
      const resposta = await baixar(caminho)
      expect(resposta.status, caminho).toBe(200)
      expect(sha256(resposta.bytes), caminho).toBe(sha256(bytes))
      expect(resposta.cabecalhos.get('content-type'), caminho).toBe(tipoEsperado)
      expect(resposta.cabecalhos.get('cache-control')).toBe('no-store')
      expect(resposta.cabecalhos.get('x-content-type-options')).toBe('nosniff')
      expect(resposta.cabecalhos.get('content-disposition'), caminho).toMatch(/^attachment; filename="[A-Za-z0-9._-]+"$/)
      expect(falsa.pedidos.map(p => [p.caminho, p.cabecalhos.accept]), caminho).toEqual([[naNotabig, tipoDaNotabig]])
    }
  })

  it('11. sem nome da NotaBig → nome padrão com a ref e a sequência', async () => {
    falsa.responder = () => ({ status: 200, corpo: PDF, cabecalhos: { 'Content-Type': 'application/pdf' } })
    expect((await baixar(ROTAS_DE_EVENTO[2]![0])).cabecalhos.get('content-disposition')).toBe('attachment; filename="cce-20-andre-0001.pdf"')
    falsa.responder = () => ({ status: 200, corpo: XML, cabecalhos: { 'Content-Type': 'application/xml' } })
    expect((await baixar(ROTAS_DE_EVENTO[0]![0])).cabecalhos.get('content-disposition')).toBe('attachment; filename="nfe-andre-0001-cancelamento-procEventoNFe.xml"')
  })

  it('12. 404 → CANCELAMENTO_NAO_ENCONTRADO e CARTA_NAO_ENCONTRADA (com a sequência); 409 → EVENTO_SEM_COMPROVANTE', async () => {
    falsa.responder = () => ({ status: 404, corpo: { message: 'Não encontrado' } })
    const cancelamento = await baixar(ROTAS_DE_EVENTO[0]![0])
    expect([cancelamento.status, json(cancelamento.bytes).erro]).toEqual([404, { codigo: 'CANCELAMENTO_NAO_ENCONTRADO', mensagem: 'Esta nota não existe ou não foi cancelada.', detalhes: null }])
    const carta = await baixar(ROTAS_DE_EVENTO[2]![0])
    expect([carta.status, json(carta.bytes).erro.codigo, json(carta.bytes).erro.mensagem]).toEqual(
      [404, 'CARTA_NAO_ENCONTRADA', 'Esta nota não existe ou não tem a carta de correção de sequência 20.'])
    falsa.responder = () => ({ status: 409, corpo: { message: 'Sefaz não devolveu o comprovante' } })
    for (const [caminho] of ROTAS_DE_EVENTO) {
      const resposta = await baixar(caminho)
      expect([resposta.status, json(resposta.bytes).erro.codigo], caminho).toEqual([409, 'EVENTO_SEM_COMPROVANTE'])
    }
  })

  it('11 (critério 4). 500 com sha256 → 503 NOTABIG_ARQUIVO_CORROMPIDO; 502 → 503 NOTABIG_SEM_RESPOSTA', async () => {
    for (const [caminho] of ROTAS_DE_EVENTO) {
      falsa.responder = () => ({ status: 500, corpo: { message: 'XML não confere com o sha256: avise o suporte' } })
      expect(json((await baixar(caminho)).bytes).erro.codigo, caminho).toBe('NOTABIG_ARQUIVO_CORROMPIDO')
      falsa.responder = () => ({ status: 502, corpo: {} })
      expect(json((await baixar(caminho)).bytes).erro.codigo, caminho).toBe('NOTABIG_SEM_RESPOSTA')
    }
  })

  it('11 (critério 5). 200 com JSON, vazio ou conteúdo que não confere → 503 NOTABIG_RESPOSTA_INESPERADA', async () => {
    falsa.responder = () => ({ status: 200, corpo: { pdf: 'x' } })
    expect(json((await baixar(ROTAS_DE_EVENTO[2]![0])).bytes).erro.codigo).toBe('NOTABIG_RESPOSTA_INESPERADA')
    falsa.responder = () => ({ status: 200, corpo: Buffer.from('<html>'), cabecalhos: { 'Content-Type': 'application/pdf' } })
    expect(json((await baixar(ROTAS_DE_EVENTO[2]![0])).bytes).erro.codigo).toBe('NOTABIG_RESPOSTA_INESPERADA')
    falsa.responder = () => ({ status: 200, corpo: Buffer.alloc(0), cabecalhos: { 'Content-Type': 'application/xml' } })
    expect(json((await baixar(ROTAS_DE_EVENTO[0]![0])).bytes).erro.codigo).toBe('NOTABIG_RESPOSTA_INESPERADA')
  })

  it('13. sequência 0, 21, "abc" ou "1.5" → 422 sem chamar; 1 e 20 aceitos (no teste 11)', async () => {
    for (const sequencia of ['0', '21', 'abc', '1.5', '-1']) {
      for (const arquivo of ['xml', 'pdf']) {
        const resposta = await baixar(`/v2/fiscal/nfe/andre-0001/carta-correcao/${sequencia}/${arquivo}?cnpj=${CNPJ}`)
        expect([resposta.status, json(resposta.bytes).erro.codigo], `${sequencia}/${arquivo}`).toEqual([422, 'ENTRADA_INVALIDA'])
        expect(json(resposta.bytes).erro.detalhes.map((d: { campo: string }) => d.campo)).toEqual(['sequencia'])
      }
    }
    // cnpj ausente nas rotas de evento também → 422 (critério 8 repetido).
    expect((await baixar('/v2/fiscal/nfe/andre-0001/cancelamento/xml')).status).toBe(422)
    expect(falsa.pedidos).toHaveLength(0)
  })

  it('14. sem token → 401; não admin → 403, nas 3 rotas de evento', async () => {
    for (const [caminho] of ROTAS_DE_EVENTO) {
      expect((await baixar(caminho, {})).status, caminho).toBe(401)
      expect((await baixar(caminho, { Authorization: `Bearer ${tokenDoAdmin(SEGREDO_DO_ADMIN, 'CLIENTE')}` })).status, caminho).toBe(403)
    }
    expect(falsa.pedidos).toHaveLength(0)
  })
})

// Testes do caso de uso BaixarArquivo com a porta em memória (fiscal FIS-06 §10.2; critérios 3, 4, 9 e 12).
import { describe, it, expect, beforeEach } from 'vitest'
import { BaixarArquivo } from '../aplicacao/baixar-arquivo'
import type { QualArquivo } from '../dominio/arquivo'
import { ErroDoProvedor, type DesfechoDoErro } from '../dominio/erros'
import { ArquivosEmMemoria, umArquivo } from './em-memoria/arquivos-em-memoria'
import { opcoesDeTeste } from './em-memoria/portas-em-memoria'

const contexto = { idDaRequisicao: 'aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee', requisicaoId: 'req-1', quem: 'adm-1' }
const CNPJ = '11222333000181'
let arquivos: ArquivosEmMemoria
beforeEach(() => { arquivos = new ArquivosEmMemoria() })

const baixar = (qual: QualArquivo, opcoes = opcoesDeTeste()) =>
  new BaixarArquivo(arquivos, opcoes).executar({ ...contexto, cnpj: CNPJ, ref: 'teste-0001', qual })

// Um erro da NotaBig com o desfecho, o status e os extras escolhidos.
const erro = (desfecho: DesfechoDoErro, status: number | null, extras: Record<string, unknown> = {}) =>
  new ErroDoProvedor(desfecho, 'mensagem da NotaBig', status, [], extras)

// Roda e devolve o ErroDeNegocio lançado.
async function falha(qual: QualArquivo) {
  return baixar(qual).then(() => { throw new Error('era esperado um erro') }, (e: { codigo: string; tipo: string; mensagem?: string; message: string; detalhes: unknown }) => e)
}

const DA_NOTA: QualArquivo[] = [{ tipo: 'XML_DA_NOTA' }, { tipo: 'DANFE' }]
const DE_EVENTO: QualArquivo[] = [{ tipo: 'XML_DO_CANCELAMENTO' }, { tipo: 'XML_DA_CARTA', sequencia: 3 }, { tipo: 'PDF_DA_CARTA', sequencia: 3 }]

describe('BaixarArquivo', () => {
  it('sucesso: devolve o arquivo da porta como veio e repassa ref, cnpj e o arquivo pedido', async () => {
    arquivos.arquivo = umArquivo({ nomeDoArquivo: 'x.xml' })
    expect(await baixar({ tipo: 'XML_DA_NOTA' })).toBe(arquivos.arquivo)
    expect(arquivos.pedidos).toEqual([{ ...contexto, cnpj: CNPJ, ref: 'teste-0001', qual: { tipo: 'XML_DA_NOTA' } }])
  })

  it('3. NotaBig não configurada → 503 NOTABIG_NAO_CONFIGURADA e zero chamadas', async () => {
    await expect(baixar({ tipo: 'DANFE' }, opcoesDeTeste({ notabigConfigurada: false }))).rejects.toMatchObject({ codigo: 'NOTABIG_NAO_CONFIGURADA' })
    expect(arquivos.pedidos).toHaveLength(0)
  })

  it('1. 404 muda com o arquivo: NOTA_NAO_ENCONTRADA, CANCELAMENTO_NAO_ENCONTRADO, CARTA_NAO_ENCONTRADA (com a sequência)', async () => {
    arquivos.erro = erro('NAO_ENCONTRADO', 404)
    for (const qual of DA_NOTA) expect(await falha(qual), qual.tipo).toMatchObject({ codigo: 'NOTA_NAO_ENCONTRADA', tipo: 'NAO_ENCONTRADO' })
    expect(await falha({ tipo: 'XML_DO_CANCELAMENTO' })).toMatchObject({ codigo: 'CANCELAMENTO_NAO_ENCONTRADO', tipo: 'NAO_ENCONTRADO' })
    for (const qual of DE_EVENTO.slice(1)) {
      const e = await falha(qual)
      expect(e).toMatchObject({ codigo: 'CARTA_NAO_ENCONTRADA', tipo: 'NAO_ENCONTRADO' })
      expect(e.message).toContain('sequência 3')
    }
  })

  it('1. 409 muda com o arquivo: NOTA_SEM_ARQUIVO_AUTORIZADO (com a orientação) ou EVENTO_SEM_COMPROVANTE; detalhes null', async () => {
    arquivos.erro = erro('EM_ANDAMENTO', 409)
    for (const qual of DA_NOTA) {
      const e = await falha(qual)
      expect(e).toMatchObject({ codigo: 'NOTA_SEM_ARQUIVO_AUTORIZADO', tipo: 'CONFLITO', detalhes: null })
      expect(e.message).toContain(`GET /v2/fiscal/nfe/teste-0001?cnpj=${CNPJ}`)
    }
    for (const qual of DE_EVENTO) expect(await falha(qual), qual.tipo).toMatchObject({ codigo: 'EVENTO_SEM_COMPROVANTE', tipo: 'CONFLITO' })
  })

  it('2/4. o 500 do sha256 (arquivoCorrompido) vence o desfecho → 503 NOTABIG_ARQUIVO_CORROMPIDO; sem a marca → NOTABIG_SEM_RESPOSTA', async () => {
    for (const qual of [...DA_NOTA, ...DE_EVENTO]) {
      arquivos.erro = erro('INCERTO', 500, { arquivoCorrompido: true })
      expect(await falha(qual), qual.tipo).toMatchObject({ codigo: 'NOTABIG_ARQUIVO_CORROMPIDO', tipo: 'INDISPONIVEL' })
    }
    arquivos.erro = erro('INCERTO', 500, { arquivoCorrompido: false })
    expect(await falha({ tipo: 'DANFE' })).toMatchObject({ codigo: 'NOTABIG_SEM_RESPOSTA', tipo: 'INDISPONIVEL' })
    arquivos.erro = erro('INCERTO', null)
    expect(await falha({ tipo: 'DANFE' })).toMatchObject({ codigo: 'NOTABIG_SEM_RESPOSTA' })
  })

  it('9. 401, 403 (com nfe:consultar) e 429 → tabela comum; 2xx estranho → NOTABIG_RESPOSTA_INESPERADA', async () => {
    arquivos.erro = erro('CREDENCIAL_RECUSADA', 401)
    expect(await falha({ tipo: 'XML_DA_NOTA' })).toMatchObject({ codigo: 'NOTABIG_CREDENCIAL_RECUSADA' })
    arquivos.erro = erro('CREDENCIAL_RECUSADA', 403)
    const semPermissao = await falha({ tipo: 'XML_DA_NOTA' })
    expect(semPermissao).toMatchObject({ codigo: 'NOTABIG_SEM_PERMISSAO' })
    expect(semPermissao.message).toContain('nfe:consultar')
    arquivos.erro = new ErroDoProvedor('LIMITE_EXCEDIDO', 'x', 429, [], {}, null, 30)
    expect(await falha({ tipo: 'XML_DA_NOTA' })).toMatchObject({ codigo: 'NOTABIG_LIMITE_DE_PEDIDOS', tipo: 'LIMITE_EXCEDIDO' })
    arquivos.erro = erro('INCERTO', 200)
    expect(await falha({ tipo: 'XML_DA_NOTA' })).toMatchObject({ codigo: 'NOTABIG_RESPOSTA_INESPERADA' })
  })

  it('422 e outro 4xx (fora do contrato) → 503 NOTABIG_RESPOSTA_INESPERADA', async () => {
    for (const e of [erro('RECUSADO_ANTES_DA_SEFAZ', 422), erro('RECUSADO_PELA_SEFAZ', 422), erro('INCERTO', 400), erro('INCERTO', 413)]) {
      arquivos.erro = e
      expect(await falha({ tipo: 'XML_DA_NOTA' }), `${e.desfecho} ${e.statusHttp}`).toMatchObject({ codigo: 'NOTABIG_RESPOSTA_INESPERADA' })
    }
  })

  it('erro que não é da NotaBig (bug) sobe como está', async () => {
    arquivos.erro = new Error('bug')
    await expect(baixar({ tipo: 'DANFE' })).rejects.toThrow('bug')
  })

  it('4. não lê nem grava o registro das notas (D-6): a porta do registro nem é dependência do caso de uso', () => {
    // O construtor só recebe a porta dos arquivos e as opções: não há como tocar no registro.
    expect(BaixarArquivo.length).toBe(2)
  })
})

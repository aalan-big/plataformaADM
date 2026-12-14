// Testes do caso de uso da conferência com o emissor em memória (fiscal FIS-03 §10.3).
import { describe, it, expect, beforeEach } from 'vitest'
import { ConferirNota } from '../aplicacao/conferir-nota'
import type { PedidoDeNota } from '../aplicacao/portas/emissor-fiscal'
import { ErroDoProvedor } from '../dominio/erros'
import { EmissorEmMemoria, umaConferencia } from './em-memoria/emissor-em-memoria'
import { opcoesDeTeste } from './em-memoria/portas-em-memoria'

const contexto = { idDaRequisicao: '11111111-2222-4333-8444-555555555555', requisicaoId: 'req-1', quem: 'adm-1' }
const pedido: PedidoDeNota = { ref: 'teste-0001', ambiente: 2, modelo: 55, numero: 1, serie: 1, emitente: { cnpj: '11222333000181' } }
const campos = [{ campo: 'items.0.valor_total', mensagem: 'diverge' }]

let emissor: EmissorEmMemoria
beforeEach(() => { emissor = new EmissorEmMemoria() })
const conferir = (p: PedidoDeNota = pedido, opcoes = opcoesDeTeste()) => new ConferirNota(emissor, opcoes).executar({ ...contexto, pedido: p })

describe('ConferirNota', () => {
  it('1. sucesso → a Conferencia como a porta devolveu, com o pedido inteiro repassado', async () => {
    emissor.resultadoDaConferencia = umaConferencia({ confere: false }) // D-4: 200 com confere false é repassado
    expect(await conferir()).toEqual(umaConferencia({ confere: false }))
    expect(emissor.conferencias).toEqual([{ ...contexto, pedido }])
  })

  it('2. modelo 65 e ambiente 1 → 409 e ZERO chamadas à porta; com 1,2 liberados, ambiente 1 chama', async () => {
    await expect(conferir({ ...pedido, modelo: 65 })).rejects.toMatchObject({ codigo: 'MODELO_NAO_LIBERADO', tipo: 'CONFLITO' })
    await expect(conferir({ ...pedido, ambiente: 1 })).rejects.toMatchObject({ codigo: 'AMBIENTE_NAO_LIBERADO', tipo: 'CONFLITO' })
    expect(emissor.conferencias).toHaveLength(0)
    await conferir({ ...pedido, ambiente: 1 }, opcoesDeTeste({ ambientesLiberados: [1, 2] }))
    expect(emissor.conferencias).toHaveLength(1)
  })

  it('3. NotaBig não configurada → NOTABIG_NAO_CONFIGURADA, zero chamadas', async () => {
    await expect(conferir(pedido, opcoesDeTeste({ notabigConfigurada: false }))).rejects.toMatchObject({ codigo: 'NOTABIG_NAO_CONFIGURADA' })
    expect(emissor.conferencias).toHaveLength(0)
  })

  it.each([
    ['conta', 'NOTA_RECUSADA_NA_CONTA', 'A conta da nota não confere com a da NotaBig.'],
    ['regras', 'NOTA_RECUSADA_NAS_REGRAS', 'A nota não passou nas regras da Sefaz conferidas pela NotaBig.'],
    [null, 'NOTA_RECUSADA_NA_CONFERENCIA', 'A NotaBig recusou a nota: dados inválidos'],
  ])('4. recusa antes da Sefaz, camada %s → %s (422) com a lista de campos', async (camada, codigo, mensagem) => {
    emissor.erroDaConferencia = new ErroDoProvedor('RECUSADO_ANTES_DA_SEFAZ', 'dados inválidos', 422, campos, { camada })
    await expect(conferir()).rejects.toMatchObject({ codigo, mensagem, tipo: 'ENTRADA_INVALIDA', detalhes: campos })
  })

  it('4b. recusa sem nenhum campo apontado → detalhes null', async () => {
    emissor.erroDaConferencia = new ErroDoProvedor('RECUSADO_ANTES_DA_SEFAZ', 'x', 422, [], { camada: null })
    await expect(conferir()).rejects.toMatchObject({ codigo: 'NOTA_RECUSADA_NA_CONFERENCIA', detalhes: null })
  })

  it('5. RECUSADO_PELA_SEFAZ ou EM_ANDAMENTO (não deveriam vir na conferência) → NOTABIG_RESPOSTA_INESPERADA', async () => {
    for (const desfecho of ['RECUSADO_PELA_SEFAZ', 'EM_ANDAMENTO'] as const) {
      emissor.erroDaConferencia = new ErroDoProvedor(desfecho, 'x', desfecho === 'EM_ANDAMENTO' ? 409 : 422)
      await expect(conferir()).rejects.toMatchObject({ codigo: 'NOTABIG_RESPOSTA_INESPERADA', tipo: 'INDISPONIVEL', detalhes: null })
    }
  })

  it('6. 401, 403 (nfe:emitir), 404, 429 e INCERTO → tabela comum', async () => {
    const casos: [ErroDoProvedor, string][] = [
      [new ErroDoProvedor('CREDENCIAL_RECUSADA', 'x', 401), 'NOTABIG_CREDENCIAL_RECUSADA'],
      [new ErroDoProvedor('CREDENCIAL_RECUSADA', 'x', 403), 'NOTABIG_SEM_PERMISSAO'],
      [new ErroDoProvedor('NAO_ENCONTRADO', 'x', 404), 'NOTABIG_CONFIGURACAO_INVALIDA'],
      [new ErroDoProvedor('LIMITE_EXCEDIDO', 'x', 429), 'NOTABIG_LIMITE_DE_PEDIDOS'],
      [new ErroDoProvedor('INCERTO', 'x', null), 'NOTABIG_SEM_RESPOSTA'],
    ]
    for (const [erro, codigo] of casos) {
      emissor.erroDaConferencia = erro
      await expect(conferir(), codigo).rejects.toMatchObject({ codigo, detalhes: null })
    }
    emissor.erroDaConferencia = new ErroDoProvedor('CREDENCIAL_RECUSADA', 'x', 403)
    await expect(conferir()).rejects.toThrow('O token da plataforma não tem a permissão nfe:emitir na NotaBig. Avise o suporte técnico.')
  })
})

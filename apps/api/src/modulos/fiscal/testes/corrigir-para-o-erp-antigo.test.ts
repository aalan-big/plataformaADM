// Testes do caso de uso da carta de correção para a rota antiga do ERP (fiscal FIS-13 §4.2 e §10.A.8).
import { describe, it, expect, vi } from 'vitest'
import { ErroDeNegocio } from '../../../plataforma/erros/erro-de-negocio'
import { CorrigirParaOErpAntigo } from '../aplicacao/corrigir-para-o-erp-antigo'
import { RegistroDeEventosEmMemoria, umRegistroDeEvento } from './em-memoria/registro-de-eventos-em-memoria'

const CNPJ = '11222333000181'
// O contexto que todo caso de uso recebe (quem pediu e o id da requisição).
const ctx = { idDaRequisicao: 'aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee', requisicaoId: 'req-1', quem: 'lic-1' }
const entrada = { ...ctx, cnpj: CNPJ, ambiente: 2, ref: 'venda-1', correcao: 'Corrigindo o endereco do destinatario' }

describe('CorrigirParaOErpAntigo', () => {
  it('carta aceita: devolve a carta AUTORIZADA com sequência, protocolo e o resultado da Sefaz', async () => {
    const corrigir = { executar: vi.fn(async () => ({ carta: { sequencia: 1, codigoSefaz: '135', motivo: 'Evento registrado', protocolo: 'p-1' } })) }
    const caso = new CorrigirParaOErpAntigo(corrigir as never, new RegistroDeEventosEmMemoria())
    await expect(caso.executar(entrada)).resolves.toEqual({
      ref: 'venda-1', situacao: 'AUTORIZADA', sequencia: 1, protocolo: 'p-1', codigoSefaz: '135', motivo: 'Evento registrado', ambiente: 2,
    })
  })

  it('a Sefaz recusou a carta: NÃO lança; devolve REJEITADA com o código e o motivo gravados no registro', async () => {
    const eventos = new RegistroDeEventosEmMemoria()
    // Duas cartas: a mais recente (maior ordem) é a que acabou de ser recusada.
    eventos.linhas.push(umRegistroDeEvento({ ref: 'venda-1', tipo: 'CARTA_DE_CORRECAO', ordem: 1, situacao: 'REGISTRADO', codigoSefaz: '135', motivo: 'ok' }))
    eventos.linhas.push(umRegistroDeEvento({ ref: 'venda-1', tipo: 'CARTA_DE_CORRECAO', ordem: 2, situacao: 'RECUSADO', codigoSefaz: '573', motivo: 'Rejeicao: Duplicidade de Evento' }))
    const corrigir = { executar: vi.fn(async () => { throw new ErroDeNegocio('CARTA_RECUSADA_PELA_SEFAZ', 'recusada', 'ENTRADA_INVALIDA') }) }
    const caso = new CorrigirParaOErpAntigo(corrigir as never, eventos)
    await expect(caso.executar(entrada)).resolves.toEqual({
      ref: 'venda-1', situacao: 'REJEITADA', sequencia: null, protocolo: null, codigoSefaz: '573', motivo: 'Rejeicao: Duplicidade de Evento', ambiente: 2,
    })
  })

  it('qualquer OUTRO erro continua sendo erro (nota não autorizada, NotaBig fora do ar, bug)', async () => {
    const eventos = new RegistroDeEventosEmMemoria()
    for (const erro of [new ErroDeNegocio('NOTA_NAO_AUTORIZADA', 'x', 'CONFLITO'), new ErroDeNegocio('NOTABIG_SEM_RESPOSTA', 'x', 'INDISPONIVEL'), new Error('bug')]) {
      const caso = new CorrigirParaOErpAntigo({ executar: vi.fn(async () => { throw erro }) } as never, eventos)
      await expect(caso.executar(entrada)).rejects.toBe(erro)
    }
  })
})

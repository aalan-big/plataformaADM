// ============================================================================
// Contrato do backup: o ADAPTADOR (legado-erp no sistema novo) responde igual às
// 50 gravações do legado (BKP-05 §10.1). Mesmos cenários, mesmo banco semeado,
// mesmas requisições; só muda quem responde. Gravação que não bate: corrija o
// adaptador ou o caso de uso, NUNCA a gravação (regra strangler-migration §6).
// ============================================================================
import { describe, it, expect, beforeAll, afterAll, inject } from 'vitest'
import { abrirBancoDeTeste, executarCenario, lerGravacao } from '../../../../../../testes/contrato/gravar'
import { compararComGravacao } from '../../../../../../testes/contrato/comparar'
import { subirAdaptador } from '../../apoio-adaptador'
import { ArmazenamentoFalso } from './armazenamento-falso'
import { criarBancoDoContrato } from './banco-do-contrato'
import { montarCenarios } from './cenarios'
import { cicloAtual } from './semear'

const bucket = new ArmazenamentoFalso()
const cenarios = montarCenarios(bucket)
const ciclo = cicloAtual()

let url: string
let fecharAdaptador: () => Promise<void>
let banco: ReturnType<typeof abrirBancoDeTeste>
let apagarBanco: () => Promise<void>

beforeAll(async () => {
  // Um banco só destes cenários (o GET /backups lista todas as licenças do banco).
  const criado = await criarBancoDoContrato(inject('urlDoBancoDeTeste'))
  apagarBanco = criado.apagar
  banco = abrirBancoDeTeste(criado.url)
  ;({ url, fechar: fecharAdaptador } = await subirAdaptador({ urlDoBanco: criado.url, bucket }))
}, 120_000)

afterAll(async () => {
  await fecharAdaptador?.()
  await banco?.fechar()
  await apagarBanco?.()
})

describe('contrato do backup: o adaptador responde igual ao legado', () => {
  it.each(cenarios.map(c => [c.arquivo, c] as const))('adaptador responde igual à gravação %s', async (_nome, cenario) => {
    await cenario.preparar?.(banco)
    const resposta = await executarCenario(url, cenario) // o token é assinado na hora, com as chaves de teste
    const gravada = lerGravacao(__dirname, cenario.arquivo)
    expect(compararComGravacao(resposta, gravada.resposta, { '<ciclo-corrente>': ciclo })).toEqual([]) // vazio = igual ao legado
  })
})

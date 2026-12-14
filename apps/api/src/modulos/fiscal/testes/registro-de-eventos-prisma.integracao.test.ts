// Testes do registro dos eventos contra um PostgreSQL de verdade (fiscal FIS-05 §10.5; critérios 8 e 20).
// O banco é o descartável do testes/apoio/banco-descartavel.ts, com as migrações do apps/api aplicadas.
import { describe, it, expect, beforeAll, afterAll, beforeEach, inject } from 'vitest'
import { criarEnviando } from './apoio/criar-nota'
import { ClienteDoPrisma } from '../../../plataforma/banco/prisma'
import { CancelarNota } from '../aplicacao/cancelar-nota'
import { ConfirmarNota } from '../aplicacao/confirmar-nota'
import type { RegistroDeEventos } from '../aplicacao/portas/registro-de-eventos'
import { ResultadoDoEvento } from '../aplicacao/resultado-do-evento'
import { RegistroDeEventosPrisma } from '../infra/prisma/registro-de-eventos-prisma'
import { RegistroDeNotasPrisma } from '../infra/prisma/registro-de-notas-prisma'
import { EmissorEmMemoria } from './em-memoria/emissor-em-memoria'
import { opcoesDeTeste } from './em-memoria/portas-em-memoria'
import { DiarioEmMemoria } from './em-memoria/registro-de-notas-em-memoria'

const ID = 'aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee'
const CNPJ = '11222333000181'
let prisma: ClienteDoPrisma
let eventos: RegistroDeEventosPrisma
let notas: RegistroDeNotasPrisma

beforeAll(() => {
  prisma = new ClienteDoPrisma({ DATABASE_URL: inject('urlDoBancoDeTeste') })
  eventos = new RegistroDeEventosPrisma(prisma)
  notas = new RegistroDeNotasPrisma(prisma)
})
afterAll(async () => { await prisma.onModuleDestroy() })
// Cada teste começa com as tabelas do módulo vazias (primeiro os eventos, por causa da chave estrangeira).
beforeEach(async () => {
  await prisma.eventoDaNota.deleteMany({})
  await prisma.nota.deleteMany({})
  // O banco de teste é compartilhado entre os arquivos: limpa também o que a FIS-07 grava
  // (faixas e contadores), para nenhum resto de outro arquivo mudar o caminho destes testes.
  await prisma.inutilizacao.deleteMany({})
  await prisma.numeracao.deleteMany({})
})

const novo = (mudar: Record<string, unknown> = {}) => ({
  notaId: null, cnpjEmitente: CNPJ, ref: 'teste-0001', tipo: 'CANCELAMENTO' as const, hashDoTexto: 'a'.repeat(64), idDaRequisicao: ID, ordem: 1, ...mudar,
})

describe('RegistroDeEventosPrisma', () => {
  it('1. criarEnviando + buscarCancelamento; segunda criação com a mesma (cnpj, ref, tipo, ordem) → null', async () => {
    const criado = await eventos.criarEnviando(novo())
    expect(criado).toMatchObject({ situacao: 'ENVIANDO', tipo: 'CANCELAMENTO', ordem: 1, sequencia: null, hashDoTexto: 'a'.repeat(64) })
    expect(await eventos.buscarCancelamento({ cnpj: CNPJ, ref: 'teste-0001' })).toEqual(criado)
    expect(await eventos.buscarCancelamento({ cnpj: CNPJ, ref: 'outra' })).toBeNull()
    expect(await eventos.criarEnviando(novo())).toBeNull()
    // A mesma ordem em OUTRO tipo (carta) ou outra ref é outra linha.
    expect(await eventos.criarEnviando(novo({ tipo: 'CARTA_DE_CORRECAO' }))).not.toBeNull()
  })

  it('2. duas criações simultâneas (Promise.all) → uma linha', async () => {
    const [a, b] = await Promise.all([eventos.criarEnviando(novo()), eventos.criarEnviando(novo())])
    expect([a, b].filter(r => r === null)).toHaveLength(1)
    expect(await prisma.eventoDaNota.count()).toBe(1)
  })

  it('3. listarCartas em ordem decrescente de ordem (só cartas desta nota)', async () => {
    for (const ordem of [1, 3, 2]) await eventos.criarEnviando(novo({ tipo: 'CARTA_DE_CORRECAO', ordem }))
    await eventos.criarEnviando(novo()) // o cancelamento não entra
    await eventos.criarEnviando(novo({ tipo: 'CARTA_DE_CORRECAO', ref: 'outra' })) // outra nota não entra
    expect((await eventos.listarCartas({ cnpj: CNPJ, ref: 'teste-0001' })).map(c => c.ordem)).toEqual([3, 2, 1])
  })

  it('4. atualizar com motivo de 600 caracteres → 500 gravados; atualizadoEm muda', async () => {
    const criado = (await eventos.criarEnviando(novo()))!
    await new Promise(pronto => setTimeout(pronto, 5))
    const atualizado = await eventos.atualizar(criado.id, { situacao: 'RECUSADO', codigoSefaz: '221', motivo: 'x'.repeat(600), sequencia: 4 })
    expect(atualizado).toMatchObject({ situacao: 'RECUSADO', codigoSefaz: '221', sequencia: 4 })
    expect(atualizado.motivo).toHaveLength(500)
    expect(atualizado.atualizadoEm.getTime()).toBeGreaterThan(criado.atualizadoEm.getTime())
  })

  it('5. relação: evento com notaId de uma nota existente; apagar a nota com evento falha (RESTRICT); notaId null aceito', async () => {
    const nota = (await criarEnviando(notas, { cnpjEmitente: CNPJ, modelo: 55, ambiente: 2, ref: 'teste-0001', serie: 1, numero: 1, idDaRequisicao: ID }))!
    const comNota = await eventos.criarEnviando(novo({ notaId: nota.id }))
    expect(comNota?.notaId).toBe(nota.id)
    await expect(prisma.nota.delete({ where: { id: nota.id } })).rejects.toThrow()
    expect(await prisma.nota.count()).toBe(1)
    expect((await eventos.criarEnviando(novo({ ref: 'fora-daqui', notaId: null })))?.notaId).toBeNull()
  })

  it('6/20. a tabela está em fiscal.evento_da_nota com os índices e a FK; nada do apps/api no public', async () => {
    const tabelas = await prisma.$queryRaw<{ esquema: string }[]>`SELECT table_schema AS esquema FROM information_schema.tables WHERE table_name = 'evento_da_nota'`
    expect(tabelas).toEqual([{ esquema: 'fiscal' }])
    const indices = await prisma.$queryRaw<{ nome: string }[]>`SELECT indexname AS nome FROM pg_indexes WHERE tablename = 'evento_da_nota' ORDER BY 1`
    expect(indices.map(i => i.nome)).toEqual(['evento_cnpj_ref_tipo_ordem_unico', 'evento_da_nota_pkey', 'evento_nota_idx'])
    const fk = await prisma.$queryRaw<{ regra: string }[]>`
      SELECT rc.delete_rule AS regra FROM information_schema.referential_constraints rc
      WHERE rc.constraint_schema = 'fiscal' AND rc.constraint_name = 'evento_da_nota_nota_id_fkey'`
    expect(fk).toEqual([{ regra: 'RESTRICT' }])
    const tiposNoPublic = await prisma.$queryRaw<{ total: bigint }[]>`
      SELECT count(*) AS total FROM pg_type t JOIN pg_namespace n ON n.oid = t.typnamespace
      WHERE n.nspname = 'public' AND t.typname IN ('TipoDeEvento', 'SituacaoDoEvento')`
    expect(Number(tiposNoPublic[0]?.total)).toBe(0)
  })
})

// Critério 8: duas chamadas simultâneas de cancelamento na mesma nota sem evento, com o banco de verdade.
describe('CancelarNota com o registro no banco (corrida)', () => {
  it('8. uma linha; uma chamada vai à NotaBig e a outra recebe 409 EVENTO_EM_PROCESSAMENTO sem chamar', async () => {
    // "Barreira": segura cada busca até as DUAS chegarem. Assim as duas veem "não existe evento"
    // e disputam a criação de verdade no banco (sem depender da sorte do agendamento).
    let liberar!: () => void
    const asDuas = new Promise<void>(pronto => { liberar = pronto })
    let buscas = 0
    const comBarreira: RegistroDeEventos = {
      buscarCancelamento: async chave => { if (++buscas === 2) liberar(); await asDuas; return eventos.buscarCancelamento(chave) },
      listarCartas: chave => eventos.listarCartas(chave),
      criarEnviando: novoEvento => eventos.criarEnviando(novoEvento),
      atualizar: (id, mudancas) => eventos.atualizar(id, mudancas),
    }
    const emissor = new EmissorEmMemoria()
    const diario = new DiarioEmMemoria()
    const cancelar = new CancelarNota(emissor, notas, comBarreira, new ConfirmarNota(notas, diario), new ResultadoDoEvento(eventos, diario), opcoesDeTeste())
    const pedido = { idDaRequisicao: ID, requisicaoId: null, quem: 'adm-1', cnpj: CNPJ, ref: 'teste-0001', justificativa: 'Venda cancelada pelo cliente antes da entrega' }

    const resultados = await Promise.allSettled([cancelar.executar(pedido), cancelar.executar(pedido)])
    expect(resultados.filter(r => r.status === 'fulfilled')).toHaveLength(1)
    const recusa = resultados.find(r => r.status === 'rejected') as PromiseRejectedResult
    expect(recusa.reason).toMatchObject({ codigo: 'EVENTO_EM_PROCESSAMENTO', tipo: 'CONFLITO' })
    expect(emissor.cancelamentos).toHaveLength(1) // só quem criou chamou a NotaBig
    expect(await prisma.eventoDaNota.count()).toBe(1)
    expect((await prisma.eventoDaNota.findFirst())?.situacao).toBe('REGISTRADO')
  })
})

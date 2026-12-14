// Testes do registro das notas contra um PostgreSQL de verdade (fiscal FIS-04 §10.6; critérios 11, 18 e 19).
// O banco é o descartável do testes/apoio/banco-descartavel.ts, com as migrações do apps/api aplicadas.
import { describe, it, expect, beforeAll, afterAll, beforeEach, inject } from 'vitest'
import { criarEnviando } from './apoio/criar-nota'
import { ClienteDoPrisma } from '../../../plataforma/banco/prisma'
import { ConfirmarNota } from '../aplicacao/confirmar-nota'
import { EmitirNota } from '../aplicacao/emitir-nota'
import type { PedidoDeNota } from '../aplicacao/portas/emissor-fiscal'
import type { RegistroDeNotas } from '../aplicacao/portas/registro-de-notas'
import { RegistroDeNotasPrisma } from '../infra/prisma/registro-de-notas-prisma'
import { EmissorEmMemoria } from './em-memoria/emissor-em-memoria'
import { opcoesDeTeste } from './em-memoria/portas-em-memoria'
import { DiarioEmMemoria } from './em-memoria/registro-de-notas-em-memoria'

const ID = 'aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee'
let prisma: ClienteDoPrisma
let registro: RegistroDeNotasPrisma

beforeAll(() => {
  prisma = new ClienteDoPrisma({ DATABASE_URL: inject('urlDoBancoDeTeste') })
  registro = new RegistroDeNotasPrisma(prisma)
})
afterAll(async () => { await prisma.onModuleDestroy() })
// Cada teste começa com as tabelas do módulo vazias (só o schema fiscal, nunca o public).
// O banco de teste é o MESMO para todos os arquivos de integração: sem limpar a numeracao e a
// inutilizacao, um contador deixado por outro arquivo mudava o caminho da emissão aqui (a ordem
// dos arquivos no CI não é a mesma da máquina local).
beforeEach(async () => {
  await prisma.eventoDaNota.deleteMany({}) // FIS-05: os eventos apontam para a nota (RESTRICT): saem primeiro
  await prisma.nota.deleteMany({})
  await prisma.inutilizacao.deleteMany({}) // FIS-07: faixas inutilizadas
  await prisma.numeracao.deleteMany({}) //    FIS-07: contadores das séries
})

const novo = (mudar: Record<string, unknown> = {}) => ({
  cnpjEmitente: '11222333000181', modelo: 55, ambiente: 2, ref: 'teste-0001', serie: 1, numero: 1, idDaRequisicao: ID, ...mudar,
})

describe('RegistroDeNotasPrisma', () => {
  it('1. criarEnviando e buscar por (cnpj, ref)', async () => {
    const criado = await criarEnviando(registro, novo())
    expect(criado).toMatchObject({ situacao: 'ENVIANDO', ref: 'teste-0001', cnpjEmitente: '11222333000181', idDaRequisicao: ID, chave: null })
    expect(await registro.buscar({ cnpj: '11222333000181', ref: 'teste-0001' })).toEqual(criado)
    expect(await registro.buscar({ cnpj: '11222333000181', ref: 'outra' })).toBeNull()
  })

  it('2. segunda criação da mesma (cnpj, ref) → null; a mesma ref com outro CNPJ → cria', async () => {
    await criarEnviando(registro, novo())
    expect(await criarEnviando(registro, novo())).toBeNull()
    expect(await criarEnviando(registro, novo({ cnpjEmitente: '99888777000166' }))).not.toBeNull()
  })

  it('3. duas criações simultâneas → uma devolve o registro, a outra null; uma linha na tabela', async () => {
    const [a, b] = await Promise.all([criarEnviando(registro, novo()), criarEnviando(registro, novo())])
    expect([a, b].filter(r => r === null)).toHaveLength(1)
    expect(await prisma.nota.count()).toBe(1)
  })

  it('4. atualizar muda os campos e o atualizadaEm; motivo de 600 caracteres → 500 gravados', async () => {
    const criado = (await criarEnviando(registro, novo()))!
    await new Promise(pronto => setTimeout(pronto, 5)) // garante um instante diferente para o atualizadaEm
    const atualizado = await registro.atualizar(criado.id, { situacao: 'REJEITADA', codigoSefaz: '539', motivo: 'x'.repeat(600) })
    expect(atualizado).toMatchObject({ situacao: 'REJEITADA', codigoSefaz: '539' })
    expect(atualizado.motivo).toHaveLength(500)
    expect(atualizado.atualizadaEm.getTime()).toBeGreaterThan(criado.atualizadaEm.getTime())
  })

  it('5. CNPJ 01234567000189 volta com o zero à esquerda', async () => {
    await criarEnviando(registro, novo({ cnpjEmitente: '01234567000189' }))
    expect((await registro.buscar({ cnpj: '01234567000189', ref: 'teste-0001' }))?.cnpjEmitente).toBe('01234567000189')
  })

  it('6/18. a tabela está em fiscal.nota (com o enum em maiúsculas e o índice único) e nada do apps/api foi criado no public', async () => {
    const tabelas = await prisma.$queryRaw<{ esquema: string; tabela: string }[]>`
      SELECT table_schema AS esquema, table_name AS tabela FROM information_schema.tables
      WHERE table_name IN ('nota', '_prisma_migrations') ORDER BY 1`
    expect(tabelas).toEqual([{ esquema: 'api_migracoes', tabela: '_prisma_migrations' }, { esquema: 'fiscal', tabela: 'nota' }])
    const valores = await prisma.$queryRaw<{ valor: string }[]>`
      SELECT e.enumlabel AS valor FROM pg_enum e JOIN pg_type t ON t.oid = e.enumtypid
      JOIN pg_namespace n ON n.oid = t.typnamespace WHERE n.nspname = 'fiscal' AND t.typname = 'SituacaoDaNota' ORDER BY e.enumsortorder`
    expect(valores.map(v => v.valor)).toEqual(['ENVIANDO', 'PROCESSANDO', 'AUTORIZADA', 'REJEITADA', 'DENEGADA', 'CANCELADA', 'RECUSADA'])
    const indices = await prisma.$queryRaw<{ nome: string }[]>`SELECT indexname AS nome FROM pg_indexes WHERE schemaname = 'fiscal' ORDER BY 1`
    // Só os índices de fiscal.nota (a FIS-05 criou os de evento_da_nota no mesmo schema; a FIS-07,
    // os dois índices não únicos de fiscal.nota, sem nenhuma unicidade nova de número: DV-11).
    expect(indices.map(i => i.nome).filter(nome => nome.startsWith('nota_'))).toEqual(['nota_cnpj_ref_unica', 'nota_pkey', 'nota_serie_numero_idx', 'nota_situacao_atualizada_idx'])
  })
})

// Critério 11: duas emissões simultâneas da mesma ref nova, com o banco de verdade.
describe('EmitirNota com o registro no banco (corrida da mesma ref)', () => {
  // A corrida em si; os dois "it" abaixo a rodam sem e com o contador da série.
  async function corridaDaMesmaRef(): Promise<void> {
    // "Barreira": segura cada busca até as DUAS chegarem. Assim as duas emissões veem "não existe"
    // e disputam a criação de verdade no banco (sem depender da sorte do agendamento).
    let liberar!: () => void
    const asDuas = new Promise<void>(pronto => { liberar = pronto })
    let buscas = 0
    // Os outros métodos vêm do registro de verdade: "Object.create(registro)" cria um objeto que
    // herda todos eles; só a busca é trocada pela versão com barreira.
    const comBarreira: RegistroDeNotas = Object.assign(Object.create(registro) as RegistroDeNotasPrisma, {
      buscar: async (chave: { cnpj: string; ref: string }) => { if (++buscas === 2) liberar(); await asDuas; return registro.buscar(chave) },
    })
    const emissor = new EmissorEmMemoria()
    const emitir = new EmitirNota(emissor, comBarreira, new ConfirmarNota(registro, new DiarioEmMemoria()), opcoesDeTeste(), new DiarioEmMemoria())
    const pedido: PedidoDeNota = { ref: 'teste-0001', ambiente: 2, modelo: 55, numero: 1, serie: 1, emitente: { cnpj: '11222333000181' } }
    const contexto = { idDaRequisicao: ID, requisicaoId: null, quem: 'adm-1' }

    const resultados = await Promise.allSettled([emitir.executar({ ...contexto, pedido }), emitir.executar({ ...contexto, pedido })])
    const criou = resultados.filter(r => r.status === 'fulfilled')
    const recusou = resultados.filter(r => r.status === 'rejected')
    expect([criou.length, recusou.length]).toEqual([1, 1])
    expect((criou[0] as PromiseFulfilledResult<{ criadoAgora: boolean }>).value.criadoAgora).toBe(true)
    expect((recusou[0] as PromiseRejectedResult).reason).toMatchObject({ codigo: 'REF_EM_PROCESSAMENTO', tipo: 'CONFLITO' })
    expect(emissor.emissoes).toHaveLength(1) // só quem criou chamou a NotaBig
    expect(await prisma.nota.count()).toBe(1)
  }

  it('11. um registro só; uma chamada cria (201) e a outra recebe 409 REF_EM_PROCESSAMENTO sem chamar a NotaBig', async () => {
    await corridaDaMesmaRef() // sem contador: quem resolve é a unicidade (cnpj, ref) do banco
  })

  it('11b. o mesmo com a numeração da série semeada: a segunda NÃO recebe NUMERO_JA_USADO pela nota da primeira', async () => {
    // Com o contador, a trava FOR UPDATE enfileira as duas: a segunda vê o número 1 já com a nota
    // da primeira (mesma ref). Antes da correção isso virava 409 NUMERO_JA_USADO (falhou no CI).
    await prisma.numeracao.create({ data: { cnpjEmitente: '11222333000181', ambiente: 2, modelo: 55, serie: 1, numeroInicial: 1, proximoNumero: 1 } })
    await corridaDaMesmaRef()
    // O contador avançou uma vez só (a segunda não gravou nada).
    expect((await prisma.numeracao.findFirstOrThrow()).proximoNumero).toBe(2)
  })
})

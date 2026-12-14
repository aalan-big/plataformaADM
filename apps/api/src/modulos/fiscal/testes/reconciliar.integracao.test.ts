// A gravação condicional e a reconciliação com um PostgreSQL de verdade (fiscal FIS-07 §10.6
// itens 1 e 4; critérios 20 e 24). Banco descartável com as migrações do apps/api aplicadas.
import { describe, it, expect, beforeAll, afterAll, beforeEach, inject } from 'vitest'
import { ClienteDoPrisma } from '../../../plataforma/banco/prisma'
import { ConfirmarNota } from '../aplicacao/confirmar-nota'
import { ConsultarNota } from '../aplicacao/consultar-nota'
import type { RegistroDaNota } from '../aplicacao/portas/registro-de-notas'
import { ReconciliarNotasPendentes } from '../aplicacao/tarefas/reconciliar-notas-pendentes'
import { RegistroDeNotasPrisma } from '../infra/prisma/registro-de-notas-prisma'
import { EmissorEmMemoria, umaNota } from './em-memoria/emissor-em-memoria'
import { ConsultaDoTokenEmMemoria, opcoesDeTeste, RelogioParado } from './em-memoria/portas-em-memoria'
import { DiarioEmMemoria } from './em-memoria/registro-de-notas-em-memoria'

const ID = 'aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee'
const CNPJ = '11222333000181'
let prisma: ClienteDoPrisma
let registro: RegistroDeNotasPrisma

beforeAll(() => {
  prisma = new ClienteDoPrisma({ DATABASE_URL: inject('urlDoBancoDeTeste') })
  registro = new RegistroDeNotasPrisma(prisma)
})
afterAll(async () => { await prisma.onModuleDestroy() })
beforeEach(async () => {
  await prisma.eventoDaNota.deleteMany({})
  await prisma.nota.deleteMany({})
  // O banco de teste é compartilhado entre os arquivos: limpa também o que a FIS-07 grava
  // (faixas e contadores), para nenhum resto de outro arquivo mudar o caminho destes testes.
  await prisma.inutilizacao.deleteMany({})
  await prisma.numeracao.deleteMany({})
})

// Cria uma nota direto no banco, na situação e com o atualizadaEm escolhidos.
async function nota(ref: string, situacao: 'ENVIANDO' | 'PROCESSANDO' | 'AUTORIZADA', atualizadaEm: Date): Promise<RegistroDaNota> {
  const criada = await prisma.nota.create({ data: { cnpjEmitente: CNPJ, modelo: 55, ambiente: 2, ref, serie: 1, numero: 1, situacao, idDaRequisicao: ID } })
  // O @updatedAt do Prisma põe "agora"; o SQL direto acerta a data que o teste quer.
  await prisma.$executeRaw`UPDATE "fiscal"."nota" SET atualizada_em = ${atualizadaEm} WHERE id = ${criada.id}::uuid`
  return (await registro.buscarPorId(criada.id))!
}

describe('RegistroDeNotasPrisma — FIS-07', () => {
  it('atualizadaEm volta com a mesma precisão (milissegundos) com que foi gravado', async () => {
    const lida = await nota('precisao', 'ENVIANDO', new Date('2026-12-13T10:00:00.123Z'))
    expect(lida.atualizadaEm.toISOString()).toBe('2026-12-13T10:00:00.123Z')
    const gravada = await registro.atualizar(lida.id, { idDaRequisicao: ID })
    expect((await registro.buscarPorId(lida.id))?.atualizadaEm.getTime()).toBe(gravada.atualizadaEm.getTime())
  })

  it('atualizarSeNaoMudou: com o atualizadaEm lido grava; com um atualizadaEm velho não grava (null)', async () => {
    const lida = await nota('versao', 'ENVIANDO', new Date('2026-12-13T10:00:00.000Z'))
    const gravada = await registro.atualizarSeNaoMudou(lida.id, lida.atualizadaEm, { situacao: 'PROCESSANDO' })
    expect(gravada?.situacao).toBe('PROCESSANDO')
    expect(await registro.atualizarSeNaoMudou(lida.id, lida.atualizadaEm, { situacao: 'AUTORIZADA' })).toBeNull()
    expect((await registro.buscarPorId(lida.id))?.situacao).toBe('PROCESSANDO')
  })

  it('20. listarPendentes: só as situações pedidas, antes do limite, as mais antigas primeiro, com o limite de linhas', async () => {
    await nota('p3', 'PROCESSANDO', new Date('2026-12-13T09:03:00Z'))
    await nota('p1', 'ENVIANDO', new Date('2026-12-13T09:01:00Z'))
    await nota('p2', 'PROCESSANDO', new Date('2026-12-13T09:02:00Z'))
    await nota('nova', 'ENVIANDO', new Date('2026-12-13T11:59:00Z'))
    await nota('autorizada', 'AUTORIZADA', new Date('2026-12-13T09:00:00Z'))
    const pendentes = await registro.listarPendentes({ situacoes: ['ENVIANDO', 'PROCESSANDO'], atualizadaAntesDe: new Date('2026-12-13T11:45:00Z'), limite: 2 })
    expect(pendentes.map(p => p.ref)).toEqual(['p1', 'p2'])
  })

  it('os índices da FIS-07 existem em fiscal.nota', async () => {
    const indices = await prisma.$queryRaw<{ nome: string }[]>`SELECT indexname AS nome FROM pg_indexes WHERE schemaname = 'fiscal' AND tablename = 'nota' ORDER BY 1`
    expect(indices.map(i => i.nome)).toEqual(['nota_cnpj_ref_unica', 'nota_pkey', 'nota_serie_numero_idx', 'nota_situacao_atualizada_idx'])
  })
})

// Critério 24: a consulta manual grava AUTORIZADA enquanto a tarefa espera a NotaBig; a resposta
// (velha) da tarefa, PROCESSANDO, NÃO pode rebaixar a nota.
describe('Reconciliação × consulta manual (corrida com barreira)', () => {
  it('24. a nota termina AUTORIZADA; a tarefa conta SEM_MUDANCA e o Diario avisa que não andou para trás', async () => {
    const lida = await nota('andre-0001', 'ENVIANDO', new Date('2026-12-13T11:00:00Z'))
    const diario = new DiarioEmMemoria()
    const confirmar = new ConfirmarNota(registro, diario)

    // "Barreira": a consulta DA TAREFA só devolve a resposta depois que a consulta MANUAL gravou.
    let manualGravou!: () => void
    const depoisDaManual = new Promise<void>(pronto => { manualGravou = pronto })
    const emissorDaTarefa = new EmissorEmMemoria()
    emissorDaTarefa.consultar = async () => { await depoisDaManual; return umaNota({ ref: 'andre-0001', situacao: 'PROCESSANDO', protocolo: null }) }
    const emissorManual = new EmissorEmMemoria()
    emissorManual.notaDaConsulta = umaNota({ ref: 'andre-0001', situacao: 'AUTORIZADA', jaExistia: null })

    const tarefa = new ReconciliarNotasPendentes(
      registro, emissorDaTarefa, new ConsultaDoTokenEmMemoria({ id: 1, nome: 'x', permissoes: [], tokenVenceEm: '2026-12-24T12:00:00+00:00' }),
      confirmar, new RelogioParado(new Date('2026-12-13T12:00:00Z')), diario, opcoesDeTeste(),
    )
    const execucao = tarefa.executar() // lê a nota ENVIANDO e fica esperando a "NotaBig"
    await new Promise(pronto => setTimeout(pronto, 50))
    // Enquanto isso, o admin consulta à mão: a nota vira AUTORIZADA no banco.
    await new ConsultarNota(emissorManual, registro, confirmar, opcoesDeTeste()).executar({ idDaRequisicao: ID, requisicaoId: null, quem: 'adm-1', cnpj: CNPJ, ref: 'andre-0001' })
    expect((await registro.buscarPorId(lida.id))?.situacao).toBe('AUTORIZADA')
    manualGravou() // agora a "NotaBig" da tarefa responde PROCESSANDO (velho)

    const resumo = await execucao
    expect((await registro.buscarPorId(lida.id))?.situacao).toBe('AUTORIZADA') // não foi rebaixada
    expect(resumo).toMatchObject({ verificadas: 1, semMudanca: 1, atualizadas: 0 })
    expect(diario.avisos.some(a => a.mensagem.includes('andar para trás'))).toBe(true)
  })
})

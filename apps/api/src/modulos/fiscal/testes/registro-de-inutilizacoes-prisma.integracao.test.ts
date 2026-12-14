// Testes do registro das faixas inutilizadas contra um PostgreSQL de verdade (fiscal FIS-07 §10.6 item 3;
// critérios 14 e 27). Banco descartável com as migrações do apps/api aplicadas.
import { describe, it, expect, beforeAll, afterAll, beforeEach, inject } from 'vitest'
import { ClienteDoPrisma } from '../../../plataforma/banco/prisma'
import type { NovaInutilizacao } from '../aplicacao/portas/registro-de-inutilizacoes'
import { RegistroDeInutilizacoesPrisma } from '../infra/prisma/registro-de-inutilizacoes-prisma'

const CNPJ = '11222333000181'
const SERIE = { cnpjEmitente: CNPJ, ambiente: 2, modelo: 55, serie: 1 }
let prisma: ClienteDoPrisma
let registro: RegistroDeInutilizacoesPrisma

beforeAll(() => {
  prisma = new ClienteDoPrisma({ DATABASE_URL: inject('urlDoBancoDeTeste') })
  registro = new RegistroDeInutilizacoesPrisma(prisma)
})
afterAll(async () => { await prisma.onModuleDestroy() })
beforeEach(async () => {
  await prisma.inutilizacao.deleteMany({})
  await prisma.numeracao.deleteMany({})
})

const nova = (mudar: Partial<NovaInutilizacao> = {}): NovaInutilizacao => ({
  ...SERIE, uf: 'CE', ano: 2026, numeroInicial: 20, numeroFinal: 25, justificativa: 'Numeros pulados por falha no sistema',
  idDaRequisicao: 'aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee', ...mudar,
})
const proximo = async () => (await prisma.numeracao.findFirst())?.proximoNumero

describe('RegistroDeInutilizacoesPrisma', () => {
  it('cria ENVIANDO; a MESMA faixa de novo → EXISTENTE (mesma linha); depois de INUTILIZADA não volta para ENVIANDO', async () => {
    const criada = await registro.prepararFaixa(nova())
    expect(criada).toMatchObject({ tipo: 'CRIADA', registro: { situacao: 'ENVIANDO', justificativa: 'Numeros pulados por falha no sistema' } })
    if (criada.tipo === 'EM_USO') throw new Error('inesperado')
    await registro.atualizar(criada.registro.id, { situacao: 'RECUSADA' })
    expect(await registro.prepararFaixa(nova())).toMatchObject({ tipo: 'EXISTENTE', registro: { id: criada.registro.id, situacao: 'ENVIANDO' } })
    await registro.atualizar(criada.registro.id, { situacao: 'INUTILIZADA', protocolo: '323260000500001' })
    expect(await registro.prepararFaixa(nova())).toMatchObject({ tipo: 'EXISTENTE', registro: { situacao: 'INUTILIZADA' } })
    expect(await prisma.inutilizacao.count()).toBe(1)
    // Outro ano é outra faixa (a unicidade inclui o ano).
    expect((await registro.prepararFaixa(nova({ ano: 2025 }))).tipo).toBe('CRIADA')
  })

  it('corrida: duas preparações simultâneas da mesma faixa nova → uma CRIADA e a outra EM_USO ou EXISTENTE; uma linha', async () => {
    const [a, b] = await Promise.all([registro.prepararFaixa(nova()), registro.prepararFaixa(nova())])
    expect([a.tipo, b.tipo]).toContain('CRIADA')
    expect(await prisma.inutilizacao.count()).toBe(1)
  })

  it('14. avança o contador para numeroFinal + 1 na MESMA transação (só quando a faixa passa do próximo)', async () => {
    await prisma.numeracao.create({ data: { ...SERIE, numeroInicial: 1, proximoNumero: 22 } })
    await registro.prepararFaixa(nova())
    expect(await proximo()).toBe(26)
    await registro.prepararFaixa(nova({ numeroInicial: 5, numeroFinal: 6 }))
    expect(await proximo()).toBe(26)
  })

  it('corrida com contador: duas preparações simultâneas da mesma faixa → uma linha e o contador em numeroFinal + 1', async () => {
    await prisma.numeracao.create({ data: { ...SERIE, numeroInicial: 1, proximoNumero: 22 } })
    const resultados = await Promise.all([registro.prepararFaixa(nova()), registro.prepararFaixa(nova())])
    expect(resultados.map(r => r.tipo)).toContain('CRIADA')
    expect(await prisma.inutilizacao.count()).toBe(1)
    expect(await proximo()).toBe(26)
  })

  it('listarDaSerie: só as faixas da série, por número inicial', async () => {
    await registro.prepararFaixa(nova({ numeroInicial: 40, numeroFinal: 41 }))
    await registro.prepararFaixa(nova())
    await registro.prepararFaixa(nova({ serie: 2 }))
    expect((await registro.listarDaSerie({ cnpj: CNPJ, ambiente: 2, modelo: 55, serie: 1 })).map(f => f.numeroInicial)).toEqual([20, 40])
  })

  it('27. as tabelas estão no schema fiscal com a chave e os índices da §5.1; nada no public', async () => {
    const tabelas = await prisma.$queryRaw<{ esquema: string; tabela: string }[]>`
      SELECT table_schema AS esquema, table_name AS tabela FROM information_schema.tables WHERE table_name IN ('numeracao', 'inutilizacao') ORDER BY 2`
    expect(tabelas).toEqual([{ esquema: 'fiscal', tabela: 'inutilizacao' }, { esquema: 'fiscal', tabela: 'numeracao' }])
    const indices = await prisma.$queryRaw<{ nome: string }[]>`SELECT indexname AS nome FROM pg_indexes WHERE schemaname = 'fiscal' AND tablename IN ('numeracao', 'inutilizacao') ORDER BY 1`
    expect(indices.map(i => i.nome)).toEqual(['inutilizacao_faixa_unica', 'inutilizacao_pkey', 'inutilizacao_serie_idx', 'numeracao_pk'])
  })
})

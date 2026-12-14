// Testes da base Prisma do sistema novo contra um PostgreSQL de verdade (fiscal FIS-01 §10.8;
// critérios 16 e 17). O banco é o descartável do testes/apoio/banco-descartavel.ts, que já
// aplicou o schema do legado e as migrações do apps/api.
import { describe, it, expect, beforeAll, afterAll, inject } from 'vitest'
import { execFileSync } from 'node:child_process'
import { resolve } from 'node:path'
import { Client } from 'pg'
import { ClienteDoPrisma } from '../prisma'

// A pasta apps/api (onde está o prisma.config.ts do sistema novo) e a raiz (o do legado).
const PASTA_DO_API = resolve(__dirname, '../../../..')
const RAIZ = resolve(PASTA_DO_API, '../..')

// Roda uma consulta num banco e devolve as linhas.
async function consultar<T>(url: string, sql: string): Promise<T[]> {
  const cliente = new Client({ connectionString: url })
  await cliente.connect()
  try {
    return (await cliente.query(sql)).rows as T[]
  } finally {
    await cliente.end()
  }
}

// Tabelas de um schema, em ordem alfabética (pelo information_schema, o "catálogo" do PostgreSQL).
async function tabelasDo(url: string, schema: string): Promise<string[]> {
  const linhas = await consultar<{ table_name: string }>(url,
    `SELECT table_name FROM information_schema.tables WHERE table_schema = '${schema}' ORDER BY table_name`)
  return linhas.map(linha => linha.table_name)
}

// "prisma migrate deploy" do apps/api (só a DATABASE_URL vai no ambiente).
function migrarOApi(url: string): string {
  // "NodeJS.ProcessEnv": o tipo do process.env (aceita apagar qualquer variável).
  const ambiente: NodeJS.ProcessEnv = { ...process.env, DATABASE_URL: url }
  delete ambiente.SHADOW_DATABASE_URL
  return execFileSync('npx', ['prisma', 'migrate', 'deploy'], { cwd: PASTA_DO_API, env: ambiente, stdio: 'pipe' }).toString()
}

let prisma: ClienteDoPrisma
let url: string

beforeAll(() => {
  url = inject('urlDoBancoDeTeste')
  prisma = new ClienteDoPrisma({ DATABASE_URL: url })
})
afterAll(async () => { await prisma.onModuleDestroy() })

describe('base Prisma do apps/api', () => {
  it('1. o client conecta e responde SELECT 1', async () => {
    const linhas = await prisma.$queryRaw<{ um: number }[]>`SELECT 1 AS um`
    expect(linhas).toEqual([{ um: 1 }])
  })

  it('2. a _prisma_migrations do apps/api fica no schema api_migracoes; o public não tem a do sistema novo', async () => {
    expect(await tabelasDo(url, 'api_migracoes')).toEqual(['_prisma_migrations'])
    // O "db push" do legado não cria tabela de migrações; se houvesse uma no public, seria do apps/api.
    expect(await tabelasDo(url, 'public')).not.toContain('_prisma_migrations')
  })

  it('16/17. depois do schema do legado, o migrate deploy do apps/api não cria nem altera nada no public', async () => {
    // Um banco SÓ deste teste (os outros testes criam tabelas no public ao mesmo tempo).
    const nome = `teste_api_prisma_${Date.now()}`
    await consultar(url, `CREATE DATABASE ${nome}`)
    const endereco = new URL(url)
    endereco.pathname = `/${nome}`
    const urlDoTeste = endereco.toString()
    try {
      // 1) o schema do legado (como o banco descartável faz), com a tabela de migrações DELE no public;
      execFileSync('npx', ['prisma', 'db', 'push'], { cwd: RAIZ, env: { ...process.env, DATABASE_URL: urlDoTeste, DIRECT_URL: urlDoTeste }, stdio: 'pipe' })
      await consultar(urlDoTeste, `CREATE TABLE public._prisma_migrations (id varchar(36) PRIMARY KEY); INSERT INTO public._prisma_migrations VALUES ('do-legado')`)
      // A "fotografia" das colunas do public antes do sistema novo.
      const fotografia = `SELECT table_name, column_name, data_type FROM information_schema.columns WHERE table_schema = 'public' ORDER BY 1, 2`
      const antes = await consultar(urlDoTeste, fotografia)

      // 2) as migrações do apps/api;
      migrarOApi(urlDoTeste)

      // 3) o public ficou igualzinho, e a linha do legado continua lá.
      expect(await consultar(urlDoTeste, fotografia)).toEqual(antes)
      expect(await consultar(urlDoTeste, 'SELECT id FROM public._prisma_migrations')).toEqual([{ id: 'do-legado' }])
      expect(await tabelasDo(urlDoTeste, 'api_migracoes')).toEqual(['_prisma_migrations'])
    } finally {
      await consultar(url, `DROP DATABASE IF EXISTS ${nome} WITH (FORCE)`)
    }
  }, 120_000)

  it('3. prisma migrate status do apps/api diz que o banco está em dia', () => {
    const ambiente = { ...process.env, DATABASE_URL: url }
    const saida = execFileSync('npx', ['prisma', 'migrate', 'status'], { cwd: PASTA_DO_API, env: ambiente, stdio: 'pipe' }).toString()
    expect(saida).toContain('Database schema is up to date')
  }, 60_000)
})

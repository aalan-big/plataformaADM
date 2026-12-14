// ============================================================================
// Banco descartável dos testes de integração (PLAT-02 §6.4).
//
// "globalSetup" do Vitest: roda UMA vez antes de todos os testes de integração.
// Cria um banco novo com nome único, aplica nele o schema do legado (as tabelas
// do "public") e as migrações do sistema novo, e apaga o banco no fim. Nunca toca num banco que já existia.
// ============================================================================
import { execFileSync } from 'node:child_process'
import { resolve } from 'node:path'
import { Client } from 'pg'
import type { TestProject } from 'vitest/node'

// Só servidores locais (ou o serviço "postgres" do CI) podem receber o banco de teste.
const HOSTS_PERMITIDOS = ['localhost', '127.0.0.1', 'postgres']
const PREFIXO = 'teste_api_'

// Avisa ao TypeScript qual valor o setup entrega aos testes (inject('urlDoBancoDeTeste')).
declare module 'vitest' {
  export interface ProvidedContext {
    urlDoBancoDeTeste: string
  }
}

// Troca só o nome do banco no fim da URL (postgresql://usuario@host:porta/NOME).
function trocarBanco(url: string, nome: string): string {
  const endereco = new URL(url)
  endereco.pathname = `/${nome}`
  return endereco.toString()
}

// Roda um comando SQL no servidor, conectado ao banco da URL base (não ao de teste).
async function executarNoServidor(urlBase: string, sql: string) {
  const cliente = new Client({ connectionString: urlBase })
  await cliente.connect()
  try {
    await cliente.query(sql)
  } finally {
    await cliente.end()
  }
}

export default async function prepararBancoDescartavel(projeto: TestProject) {
  const base = process.env.TESTE_DATABASE_URL
  if (!base) throw new Error('Defina TESTE_DATABASE_URL (ex.: postgresql://postgres@localhost:5432/postgres) para rodar os testes de integração.')

  // Trava de segurança: nunca criar (nem depois apagar) banco num servidor que não seja local.
  const host = new URL(base).hostname
  if (!HOSTS_PERMITIDOS.includes(host))
    throw new Error(`TESTE_DATABASE_URL aponta para "${host}". Só são aceitos: ${HOSTS_PERMITIDOS.join(', ')}.`)

  // Nome único (carimbo de tempo): duas execuções ao mesmo tempo não se atrapalham.
  const nome = `${PREFIXO}${Date.now()}`
  await executarNoServidor(base, `CREATE DATABASE ${nome}`)
  const url = trocarBanco(base, nome)

  // Cria as tabelas do legado SÓ neste banco recém-criado (acordo D-20).
  // DIRECT_URL também vai, porque o prisma.config.ts da raiz dá preferência a ela.
  const raizDoRepositorio = resolve(__dirname, '../../../..')
  execFileSync('npx', ['prisma', 'db', 'push'], {
    cwd: raizDoRepositorio,
    env: { ...process.env, DATABASE_URL: url, DIRECT_URL: url },
    stdio: 'pipe',
  })

  // Depois do legado, as migrações do SISTEMA NOVO (apps/api/prisma, fiscal FIS-01 §6.10.4) no
  // MESMO banco descartável. A tabela de controle delas fica no schema api_migracoes (D-7).
  // O SHADOW_DATABASE_URL de quem roda é tirado do ambiente: o "migrate deploy" não usa, e
  // nunca deve apontar para outro banco por engano.
  const ambienteDoApi: NodeJS.ProcessEnv = { ...process.env, DATABASE_URL: url }
  delete ambienteDoApi.SHADOW_DATABASE_URL
  execFileSync('npx', ['prisma', 'migrate', 'deploy'], {
    cwd: resolve(__dirname, '../..'), // a pasta apps/api (onde está o prisma.config.ts do sistema novo)
    env: ambienteDoApi,
    stdio: 'pipe',
  })

  // Os testes recebem a URL por inject() e também por DATABASE_URL.
  projeto.provide('urlDoBancoDeTeste', url)
  process.env.DATABASE_URL = url

  // O que esta função devolve, o Vitest chama no fim: apaga o banco que ELE criou.
  return async () => {
    if (!nome.startsWith(PREFIXO)) return
    await executarNoServidor(base, `DROP DATABASE IF EXISTS ${nome} WITH (FORCE)`)
  }
}

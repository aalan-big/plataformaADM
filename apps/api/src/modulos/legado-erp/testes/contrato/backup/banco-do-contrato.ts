// ============================================================================
// Um banco SÓ para os cenários de contrato do backup.
//
// A tela GET /backups lista TODAS as licenças do banco. No banco descartável
// comum, outros arquivos de teste criam licenças ao mesmo tempo, e a gravação
// mudaria a cada execução. Aqui cada arquivo de contrato ganha um banco novo,
// com o schema do legado, apagado no fim.
// ============================================================================
import { execFileSync } from 'node:child_process'
import { resolve } from 'node:path'
import { Client } from 'pg'

// Executa um comando no servidor PostgreSQL (conectado ao banco da URL base).
async function noServidor(urlBase: string, sql: string) {
  const cliente = new Client({ connectionString: urlBase })
  await cliente.connect()
  try {
    await cliente.query(sql)
  } finally {
    await cliente.end()
  }
}

// Cria o banco, aplica o schema do legado e devolve a URL e a função que o apaga.
// "urlBase" é o banco descartável do globalSetup (já conferido como servidor LOCAL).
export async function criarBancoDoContrato(urlBase: string): Promise<{ url: string; apagar: () => Promise<void> }> {
  // Nome único com o prefixo dos bancos de teste (só letras minúsculas, números e "_").
  const nome = `teste_api_contrato_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`
  await noServidor(urlBase, `CREATE DATABASE ${nome}`)
  const endereco = new URL(urlBase)
  endereco.pathname = `/${nome}`
  const url = endereco.toString()

  // Mesmo comando do globalSetup (testes/apoio/banco-descartavel.ts), apontado para o banco novo.
  // A raiz do repositório fica 8 pastas acima desta.
  execFileSync('npx', ['prisma', 'db', 'push'], {
    cwd: resolve(__dirname, '../../../../../../../..'),
    env: { ...process.env, DATABASE_URL: url, DIRECT_URL: url },
    stdio: 'pipe',
  })

  return { url, apagar: () => noServidor(urlBase, `DROP DATABASE IF EXISTS ${nome} WITH (FORCE)`) }
}

// O cliente Prisma que o LEGADO vai usar, criado por nós para podermos fechar as conexões dele.
// O legado (packages/database/src/client.ts) reaproveita o que estiver em globalThis.prisma;
// sem isto, ele cria um pool de conexões próprio que o $disconnect() não fecha, e apagar o
// banco no fim derrubaria essas conexões com erros soltos no teste.
// Chame ANTES de carregar qualquer arquivo do legado.
export async function prepararPrismaDoLegado(url: string): Promise<{ fechar: () => Promise<void> }> {
  const { Pool } = await import('pg')
  const { PrismaPg } = await import('@prisma/adapter-pg')
  const { PrismaClient } = await import('@prisma/client')
  const pool = new Pool({ connectionString: url })
  const prisma = new PrismaClient({ adapter: new PrismaPg(pool) })
  ;(globalThis as { prisma?: unknown }).prisma = prisma
  return {
    fechar: async () => {
      await prisma.$disconnect()
      await pool.end() // agora sim: nenhuma conexão do legado fica aberta
    },
  }
}

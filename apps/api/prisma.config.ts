// ============================================================================
// Configuração do Prisma do SISTEMA NOVO (fiscal FIS-01 §6.10.2).
//
// Diferente da raiz (legado), que lê apps/server/.env e prefere DIRECT_URL:
// aqui só vale DATABASE_URL, para não cair na armadilha do DIRECT_URL
// (skill migration §0).
//
// Conferido com um banco descartável antes de escrever (roteiro do fiscal §2):
// - a variável exportada no terminal VENCE o apps/api/.env (o mesmo
//   comportamento do "node --env-file-if-exists" que o apps/api usa);
// - com "?schema=api_migracoes" na URL, a tabela de controle _prisma_migrations
//   do apps/api fica nesse schema e a do legado (public) não é tocada (D-7);
// - os models continuam nos schemas deles, por @@schema.
// ============================================================================
import { defineConfig } from 'prisma/config'

// Lê o apps/api/.env quando existir (sem .env, usa só o ambiente).
// "loadEnvFile" não troca uma variável que já existe: a exportada vence.
try {
  process.loadEnvFile('.env')
} catch {
  // sem .env: segue só com as variáveis do ambiente
}

// Acrescenta "schema=api_migracoes" na URL. Só o Prisma CLI (migrate) usa esta URL;
// o app conecta pela DATABASE_URL sem mudança (plataforma/banco/prisma.ts).
function comSchemaDeMigracoes(url: string): string {
  const endereco = new URL(url)
  endereco.searchParams.set('schema', 'api_migracoes')
  return endereco.toString()
}

const url = process.env.DATABASE_URL

export default defineConfig({
  schema: './prisma/schema.prisma',
  // Sem DATABASE_URL (ex.: "prisma generate" no CI), não há datasource: gerar o client não precisa de banco.
  ...(url
    ? {
        datasource: {
          url: comSchemaDeMigracoes(url),
          // Banco VAZIO e descartável para "ensaiar" migrações novas (só para gerar migração).
          ...(process.env.SHADOW_DATABASE_URL ? { shadowDatabaseUrl: process.env.SHADOW_DATABASE_URL } : {}),
        },
      }
    : {}),
})

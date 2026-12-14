// ============================================================================
// Trava do "npm run db:push" (PLAT-10).
//
// O "db push" muda o banco sem migração versionada: em produção isso acabou
// (o deploy usa "npm run db:migrar"). Este script roda ANTES do Prisma e sai com
// erro se NODE_ENV=production. Ele roda depois do "dotenv -e apps/server/.env",
// então vale tanto o NODE_ENV do terminal quanto o do arquivo .env.
// Em banco descartável (desenvolvimento, testes) o db push continua permitido.
// ============================================================================
if (process.env.NODE_ENV === 'production') {
  console.error('db:push é proibido em produção; use "npm run db:migrar" (prisma migrate deploy).')
  process.exit(1)
}

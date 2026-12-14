/**
 * Seed SÓ do usuário ADMIN, pensado para rodar durante a build do Render.
 *
 * É um script SEPARADO do `prisma/seed.ts` de propósito: aquele cria planos e usa
 * e-mail/senha padrão fixos (`admin@admin.com` / `admin123`). Este não tem senha
 * escrita em lugar nenhum. A lógica (e as regras) está em `seed-admin-logica.ts`.
 *
 * Como usar: `npm run db:seed-admin` (precisa de SEED_ADMIN_NA_BUILD=1).
 * Passo a passo para o Render: `docs/seed-admin-render.md`.
 */
import { executarSeedAdmin } from './seed-admin-logica'

// Guarda o cliente do banco para poder fechá-lo no fim.
let clienteAberto: { $disconnect: () => Promise<void> } | undefined

executarSeedAdmin({
  env: process.env,
  // O banco só é importado AQUI DENTRO, depois das checagens da lógica. Por quê?
  // Importar `@startbig/database` já monta a conexão com o `DATABASE_URL`;
  // fazendo o import preguiçoso (`await import`), sem a flag ou sem DATABASE_URL
  // nada de banco é nem carregado.
  abrirBanco: async () => {
    const { prisma } = await import('@startbig/database')
    clienteAberto = prisma
    return prisma
  },
  fecharBanco: async () => {
    await clienteAberto?.$disconnect()
  },
  log: (mensagem) => console.log(mensagem),
  aviso: (mensagem) => console.warn(mensagem),
})
  .catch((erro) => {
    // A lógica já captura seus erros; isto é só a última rede de segurança.
    console.warn('[seed-admin] Erro inesperado (ignorado, a build continua):', erro instanceof Error ? erro.message : erro)
  })
  .finally(() => {
    // Sempre código 0: o seed NUNCA pode derrubar a build do Render.
    process.exit(0)
  })

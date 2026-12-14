import { defineConfig } from "prisma/config";
import * as dotenv from "dotenv";

dotenv.config({ path: './apps/server/.env' });

export default defineConfig({
  schema: "./prisma/schema.prisma",
  datasource: {
    url: (process.env.DIRECT_URL ?? process.env.DATABASE_URL)!,
    // Banco VAZIO e descartável que o Prisma usa para "ensaiar" as migrações e
    // descobrir a diferença para o schema. Só é preciso para GERAR migração
    // (prisma migrate diff/dev); o deploy (migrate deploy) não usa. PLAT-10.
    ...(process.env.SHADOW_DATABASE_URL ? { shadowDatabaseUrl: process.env.SHADOW_DATABASE_URL } : {}),
  },
});

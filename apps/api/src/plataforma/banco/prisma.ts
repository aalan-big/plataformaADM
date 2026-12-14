// ============================================================================
// Cliente do Prisma do sistema novo (fiscal FIS-01 §6.10.3).
//
// O Prisma é usado SÓ pelos schemas novos de cada módulo (ex.: fiscal.nota).
// As tabelas do legado continuam pelo BancoDeDados (SQL com o "pg").
//
// Pool PRÓPRIO e pequeno (max: 5, decisão D-8): o BancoDeDados já tem 10
// conexões e o banco é dividido com o legado. Limite conhecido: o Prisma e a
// UnidadeDeTrabalho (transação do pg) NÃO dividem transação.
//
// Só a plataforma/banco e a infra/ dos módulos podem importar este arquivo
// (regra "prisma-so-na-infra" do dependency-cruiser).
// ============================================================================
import { Inject, Injectable, OnModuleDestroy } from '@nestjs/common'
import { PrismaPg } from '@prisma/adapter-pg'
import { CONFIGURACAO, type Configuracao } from '../config/configuracao'
import { PrismaClient } from './gerado/client'

@Injectable()
export class ClienteDoPrisma extends PrismaClient implements OnModuleDestroy {
  constructor(@Inject(CONFIGURACAO) configuracao: Pick<Configuracao, 'DATABASE_URL'>) {
    // O "adapter" faz o Prisma falar com o PostgreSQL pela biblioteca "pg", com o pool dele.
    super({ adapter: new PrismaPg({ connectionString: configuracao.DATABASE_URL, max: 5 }) })
  }

  // O Nest chama isto ao desligar: fecha as conexões do pool direito.
  async onModuleDestroy() {
    await this.$disconnect()
  }
}

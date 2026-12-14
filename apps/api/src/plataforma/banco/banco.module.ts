// Entrega o BancoDeDados, a UnidadeDeTrabalho e o cliente do Prisma (fiscal FIS-01) a quem pedir.
import { Global, Module } from '@nestjs/common'
import { BancoDeDados } from './banco-de-dados'
import { ClienteDoPrisma } from './prisma'
import { UNIDADE_DE_TRABALHO } from './unidade-de-trabalho'
import { UnidadeDeTrabalhoPg } from './unidade-de-trabalho-pg'

@Global()
@Module({
  providers: [
    BancoDeDados,
    // O Prisma dos schemas novos (fiscal.nota...). A conexão só abre na primeira consulta.
    ClienteDoPrisma,
    // Quem pedir UNIDADE_DE_TRABALHO (a interface) recebe a implementação do PostgreSQL.
    { provide: UNIDADE_DE_TRABALHO, useClass: UnidadeDeTrabalhoPg },
  ],
  exports: [BancoDeDados, UNIDADE_DE_TRABALHO, ClienteDoPrisma],
})
export class BancoModule {}

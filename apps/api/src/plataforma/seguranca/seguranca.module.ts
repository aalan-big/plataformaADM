// Liga, para todas as rotas, o limite de requisições e o guard de segurança.
import { Module } from '@nestjs/common'
import { APP_GUARD, DiscoveryModule } from '@nestjs/core'
import { ThrottlerGuard, ThrottlerModule } from '@nestjs/throttler'
import { GuardaDeRotas } from './guarda-de-rotas'

@Module({
  imports: [
    // 100 requisições por minuto por IP, igual ao legado (acordo D-16).
    ThrottlerModule.forRoot([{ ttl: 60_000, limit: 100 }]),
    // Usado pela conferência das rotas no boot.
    DiscoveryModule,
  ],
  providers: [
    // A ordem importa: primeiro o limite (barato), depois o token.
    { provide: APP_GUARD, useClass: ThrottlerGuard },
    { provide: APP_GUARD, useClass: GuardaDeRotas },
  ],
})
export class SegurancaModule {}

// Entrega o Agendador (pg-boss) a quem pedir AGENDADOR.
import { Global, Module } from '@nestjs/common'
import { AGENDADOR, AgendadorPgBoss } from './agendador'

@Global()
@Module({
  providers: [AgendadorPgBoss, { provide: AGENDADOR, useExisting: AgendadorPgBoss }],
  exports: [AGENDADOR],
})
export class AgendadorModule {}

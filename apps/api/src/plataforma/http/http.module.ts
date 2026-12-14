// Liga, para TODAS as rotas, o pipe de validação, o envelope { data } e o filtro de erros.
import { Module } from '@nestjs/common'
import { APP_FILTER, APP_INTERCEPTOR, APP_PIPE } from '@nestjs/core'
import { ZodValidationPipe } from 'nestjs-zod'
import { EnvelopeInterceptor } from './envelope.interceptor'
import { FiltroDeErros } from './filtro-de-erros'

@Module({
  providers: [
    // APP_PIPE: valida o corpo de toda rota que declarar um DTO feito com createZodDto.
    { provide: APP_PIPE, useClass: ZodValidationPipe },
    // APP_INTERCEPTOR: embrulha o sucesso em { data }.
    { provide: APP_INTERCEPTOR, useClass: EnvelopeInterceptor },
    // APP_FILTER: transforma qualquer erro na resposta padronizada.
    { provide: APP_FILTER, useClass: FiltroDeErros },
  ],
})
export class HttpModule {}

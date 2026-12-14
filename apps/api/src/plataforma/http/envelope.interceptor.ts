// ============================================================================
// Envelope de sucesso { data } (regra api-contract §4).
//
// Um "interceptor" roda em volta da rota: aqui ele pega o que o controller
// devolveu e embrulha em { data: ... }. Assim nenhum controller monta o
// envelope à mão. Rotas com @FormatoLegado() passam sem envelope.
// ============================================================================
import { Injectable, type CallHandler, type ExecutionContext, type NestInterceptor } from '@nestjs/common'
import { Reflector } from '@nestjs/core'
import type { Response } from 'express'
import { map } from 'rxjs'
import { ehFormatoLegado } from './formato-legado.decorator'

@Injectable()
export class EnvelopeInterceptor implements NestInterceptor {
  constructor(private readonly reflector: Reflector) {}

  intercept(contexto: ExecutionContext, proximo: CallHandler) {
    // Rota antiga: devolve exatamente o que o controller devolveu.
    if (ehFormatoLegado(this.reflector, contexto)) return proximo.handle()

    const resposta = contexto.switchToHttp().getResponse<Response>()
    return proximo.handle().pipe(
      // 204 = "sem conteúdo": não há corpo para embrulhar.
      map(dados => (resposta.statusCode === 204 ? dados : { data: dados ?? null })),
    )
  }
}

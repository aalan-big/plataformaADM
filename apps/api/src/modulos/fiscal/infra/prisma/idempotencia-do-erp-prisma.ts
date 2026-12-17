// ============================================================================
// A porta IdempotenciaDoErp com o Prisma (fiscal FIS-13): tabela fiscal.idempotencia_do_erp,
// do próprio módulo. A chave primária (licença + chave) é o que garante que, se duas chamadas com a
// mesma chave chegarem juntas, só a primeira grava; a outra relê e devolve o que a primeira gravou.
// ============================================================================
import { Injectable } from '@nestjs/common'
import { ClienteDoPrisma } from '../../../../plataforma/banco/prisma'
import type { IdempotenciaDoErp, OperacaoIdempotente, RespostaGravada } from '../../aplicacao/portas/idempotencia-do-erp'

const paraResposta = (linha: { licencaId: string; chave: string; operacao: string; ref: string; resultado: unknown }): RespostaGravada => ({
  licencaId: linha.licencaId, chave: linha.chave, operacao: linha.operacao as OperacaoIdempotente, ref: linha.ref, resultado: linha.resultado,
})

@Injectable()
export class IdempotenciaDoErpPrisma implements IdempotenciaDoErp {
  constructor(private readonly prisma: ClienteDoPrisma) {}

  async buscar(licencaId: string, chave: string): Promise<RespostaGravada | null> {
    const linha = await this.prisma.idempotenciaDoErp.findUnique({ where: { licencaId_chave: { licencaId, chave } } })
    return linha ? paraResposta(linha) : null
  }

  async gravar(resposta: RespostaGravada): Promise<RespostaGravada> {
    try {
      await this.prisma.idempotenciaDoErp.create({
        data: { licencaId: resposta.licencaId, chave: resposta.chave, operacao: resposta.operacao, ref: resposta.ref, resultado: resposta.resultado as object },
      })
      return resposta
    } catch (erro) {
      // "P2002" = violou a chave primária: outra chamada gravou esta chave agora. Vale a dela.
      if (typeof erro === 'object' && erro !== null && (erro as { code?: unknown }).code === 'P2002') {
        const existente = await this.buscar(resposta.licencaId, resposta.chave)
        if (existente) return existente
      }
      throw erro
    }
  }
}

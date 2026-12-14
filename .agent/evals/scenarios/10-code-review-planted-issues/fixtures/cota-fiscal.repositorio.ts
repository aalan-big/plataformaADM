// Fixture do cenário 10 (code review). NÃO é código de produção.
// Repositório da infra do módulo fiscal: implementa a porta CotaFiscalRepositorio.
import { Injectable } from '@nestjs/common'
import { PrismaService } from '../../plataforma/banco/prisma.service'
import type { CotaFiscalRepositorio, SituacaoDaCota } from '../aplicacao/portas/cota-fiscal.repositorio'

@Injectable()
export class CotaFiscalPrismaRepositorio implements CotaFiscalRepositorio {
  // O Nest entrega o PrismaService pronto (injeção de dependência)
  constructor(private readonly prisma: PrismaService) {}

  // Diz quantas notas a licença ainda pode emitir no mês
  async situacao(licencaId: string, mes: string): Promise<SituacaoDaCota> {
    // Busca a licença para saber a franquia do plano e se o módulo NFE está liberado
    const licenca = await this.prisma.licenca.findUnique({
      where: { id: licencaId },
      include: { plano: { include: { modulos: true } } },
    })
    if (!licenca) return { permitido: false, restantes: 0 }

    // Conta o consumo do mês no schema do fiscal
    const consumo = await this.prisma.consumoFiscal.findUnique({
      where: { licencaId_mes: { licencaId, mes } },
    })

    const franquia = licenca.plano.franquiaNotas
    const usadas = consumo?.quantidade ?? 0
    const temNfe = licenca.plano.modulos.some((m) => m.identificador === 'NFE')

    return { permitido: licenca.status === 'ATIVA' && temNfe, restantes: Math.max(franquia - usadas, 0) }
  }

  // Soma uma nota ao consumo do mês (tabela consumo_fiscal, schema fiscal)
  async registrarEmissao(licencaId: string, mes: string): Promise<void> {
    await this.prisma.consumoFiscal.upsert({
      where: { licencaId_mes: { licencaId, mes } },
      create: { licencaId, mes, quantidade: 1 },
      update: { quantidade: { increment: 1 } },
    })
  }
}

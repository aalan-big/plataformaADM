// Fixture do cenário 10 (code review). NÃO é código de produção.
// Rota /v2 do ERP para consultar uma cobrança de renovação.
import { Controller, Get, NotFoundException, Param, Query } from '@nestjs/common'
import { PrismaService } from '../../plataforma/banco/prisma.service'
import { RotaDoErpSemToken } from '../../plataforma/seguranca/decorators'

@Controller('v2/erp/renovacoes')
export class ErpRenovacaoController {
  // O Nest entrega o PrismaService pronto
  constructor(private readonly prisma: PrismaService) {}

  @Get(':id')
  @RotaDoErpSemToken() // o ERP ainda não tem token quando a licença venceu
  async consultar(@Param('id') id: string, @Query('chave') chave: string) {
    // Busca a cobrança e a licença dela
    const cobranca = await this.prisma.cobrancaRenovacao.findUnique({
      where: { id },
      include: { licenca: true },
    })

    // Só devolve se a chave informada for a da licença
    if (!cobranca || cobranca.licenca.chaveAtivacao !== chave) {
      throw new NotFoundException('Cobrança não encontrada.')
    }

    // Se passou de 3 dias, a cobrança é considerada expirada
    const expirada = Date.now() - cobranca.criadoEm.getTime() > 3 * 24 * 60 * 60 * 1000

    return { id: cobranca.id, situacao: expirada ? 'EXPIRADA' : cobranca.situacao, valorCentavos: cobranca.valorCentavos }
  }
}

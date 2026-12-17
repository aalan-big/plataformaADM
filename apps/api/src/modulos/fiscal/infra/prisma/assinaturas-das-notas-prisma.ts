// ============================================================================
// A porta AssinaturasDasNotas com o Prisma (fiscal FIS-13): tabela fiscal.assinatura_da_nota.
// A busca usa o índice assinatura_da_nota_busca_idx (licença, assinatura, data).
// ============================================================================
import { Injectable } from '@nestjs/common'
import { ClienteDoPrisma } from '../../../../plataforma/banco/prisma'
import type { AssinaturaDaNota, AssinaturasDasNotas } from '../../aplicacao/portas/assinaturas-das-notas'

@Injectable()
export class AssinaturasDasNotasPrisma implements AssinaturasDasNotas {
  constructor(private readonly prisma: ClienteDoPrisma) {}

  async buscarRecente(f: { licencaId: string; assinatura: string; ambiente: number; refDiferenteDe: string; desde: Date }): Promise<AssinaturaDaNota | null> {
    const linha = await this.prisma.assinaturaDaNota.findFirst({
      where: { licencaId: f.licencaId, assinatura: f.assinatura, ambiente: f.ambiente, ref: { not: f.refDiferenteDe }, criadaEm: { gte: f.desde } },
      orderBy: { criadaEm: 'desc' },
    })
    return linha ? { licencaId: linha.licencaId, assinatura: linha.assinatura, ref: linha.ref, ambiente: linha.ambiente, criadaEm: linha.criadaEm } : null
  }

  async gravar(a: AssinaturaDaNota): Promise<void> {
    await this.prisma.assinaturaDaNota.create({ data: { licencaId: a.licencaId, assinatura: a.assinatura, ref: a.ref, ambiente: a.ambiente, criadaEm: a.criadaEm } })
  }
}

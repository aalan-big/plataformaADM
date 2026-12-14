// ============================================================================
// A porta RegistroDeEventos com o Prisma (fiscal FIS-05 §6.8). Só toca a tabela
// fiscal.evento_da_nota (o schema do próprio módulo).
//
// Cada método é UMA gravação atômica: nenhuma transação fica aberta enquanto o
// cancelamento ou a carta esperam a NotaBig.
// ============================================================================
import { Injectable } from '@nestjs/common'
import { ClienteDoPrisma } from '../../../../plataforma/banco/prisma'
import type { MudancasDoEvento, NovoEvento, RegistroDeEventos, RegistroDoEvento } from '../../aplicacao/portas/registro-de-eventos'

// Tamanho da coluna "motivo": um texto maior é cortado (o inteiro vai na resposta, não no banco).
const TAMANHO_DO_MOTIVO = 500

// "P2002" = o Prisma avisando que uma restrição de unicidade foi violada. Na tabela evento_da_nota,
// a única além da chave primária (gerada aqui, nunca repete) é a evento_cnpj_ref_tipo_ordem_unico.
function ehViolacaoDeUnicidade(erro: unknown): boolean {
  return typeof erro === 'object' && erro !== null && (erro as { code?: unknown }).code === 'P2002'
}

// "@Injectable" deixa o Nest criar esta classe e entregar o ClienteDoPrisma pelo construtor.
@Injectable()
export class RegistroDeEventosPrisma implements RegistroDeEventos {
  constructor(private readonly prisma: ClienteDoPrisma) {}

  async buscarCancelamento({ cnpj, ref }: { cnpj: string; ref: string }): Promise<RegistroDoEvento | null> {
    // "cnpjEmitente_ref_tipo_ordem" é o nome que o Prisma dá à chave única composta.
    return this.prisma.eventoDaNota.findUnique({
      where: { cnpjEmitente_ref_tipo_ordem: { cnpjEmitente: cnpj, ref, tipo: 'CANCELAMENTO', ordem: 1 } },
    })
  }

  async listarCartas({ cnpj, ref }: { cnpj: string; ref: string }): Promise<RegistroDoEvento[]> {
    // Da MAIS RECENTE (maior ordem) para a mais antiga.
    return this.prisma.eventoDaNota.findMany({
      where: { cnpjEmitente: cnpj, ref, tipo: 'CARTA_DE_CORRECAO' },
      orderBy: { ordem: 'desc' },
    })
  }

  async criarEnviando(novo: NovoEvento & { ordem: number }): Promise<RegistroDoEvento | null> {
    try {
      return await this.prisma.eventoDaNota.create({ data: { ...novo, situacao: 'ENVIANDO' } })
    } catch (erro) {
      // Outra chamada criou o mesmo (cnpj, ref, tipo, ordem) neste instante: perdeu a corrida.
      if (ehViolacaoDeUnicidade(erro)) return null
      throw erro // qualquer outro erro do banco sobe
    }
  }

  async atualizar(id: string, mudancas: MudancasDoEvento): Promise<RegistroDoEvento> {
    const motivo = typeof mudancas.motivo === 'string' ? mudancas.motivo.slice(0, TAMANHO_DO_MOTIVO) : mudancas.motivo
    // O Prisma atualiza o "atualizadoEm" sozinho (@updatedAt) a cada gravação.
    return this.prisma.eventoDaNota.update({ where: { id }, data: { ...mudancas, motivo } })
  }
}

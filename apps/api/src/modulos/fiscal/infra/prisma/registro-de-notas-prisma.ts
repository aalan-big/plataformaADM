// ============================================================================
// A porta RegistroDeNotas com o Prisma (fiscal FIS-04 §6.8). Só toca a tabela
// fiscal.nota (o schema do próprio módulo).
//
// Cada método é UMA gravação atômica: nenhuma transação fica aberta enquanto a
// emissão espera a NotaBig.
// ============================================================================
import { Injectable } from '@nestjs/common'
import { ClienteDoPrisma } from '../../../../plataforma/banco/prisma'
import type {
  FiltroDePendentes, MudancasDoRegistro, NovoRegistro, RegistroDaNota, RegistroDeNotas,
} from '../../aplicacao/portas/registro-de-notas'

// Tamanho da coluna "motivo": um texto maior da Sefaz é cortado (o inteiro vai na resposta, não no banco).
const TAMANHO_DO_MOTIVO = 500

// "P2002" é o código do Prisma para "violou uma restrição de unicidade". Na tabela nota, a única
// além da chave primária (gerada aqui, nunca repete) é a nota_cnpj_ref_unica.
function ehViolacaoDeUnicidade(erro: unknown): boolean {
  return typeof erro === 'object' && erro !== null && (erro as { code?: unknown }).code === 'P2002'
}

// "@Injectable" deixa o Nest criar esta classe e entregar o ClienteDoPrisma (da plataforma) pelo
// construtor. Assim só a infra importa o Prisma (regra de fronteira "prisma-so-na-infra").
@Injectable()
export class RegistroDeNotasPrisma implements RegistroDeNotas {
  constructor(private readonly prisma: ClienteDoPrisma) {}

  async buscar({ cnpj, ref }: { cnpj: string; ref: string }): Promise<RegistroDaNota | null> {
    // "cnpjEmitente_ref" é o nome que o Prisma dá à chave única composta (cnpjEmitente, ref).
    return this.prisma.nota.findUnique({ where: { cnpjEmitente_ref: { cnpjEmitente: cnpj, ref } } })
  }

  async criarEnviando(novo: NovoRegistro): Promise<RegistroDaNota | null> {
    try {
      return await this.prisma.nota.create({ data: { ...novo, situacao: 'ENVIANDO' } })
    } catch (erro) {
      // Outra chamada criou a mesma (cnpj, ref) neste instante: perdeu a corrida (quem venceu emite).
      if (ehViolacaoDeUnicidade(erro)) return null
      throw erro // qualquer outro erro do banco sobe
    }
  }

  async atualizar(id: string, mudancas: MudancasDoRegistro): Promise<RegistroDaNota> {
    const motivo = typeof mudancas.motivo === 'string' ? mudancas.motivo.slice(0, TAMANHO_DO_MOTIVO) : mudancas.motivo
    // O Prisma atualiza o "atualizadaEm" sozinho (@updatedAt) a cada gravação.
    return this.prisma.nota.update({ where: { id }, data: { ...mudancas, motivo } })
  }

  // ── FIS-07 §6.3 (reconciliação e gravação condicional) ──

  async buscarPorId(id: string): Promise<RegistroDaNota | null> {
    return this.prisma.nota.findUnique({ where: { id } })
  }

  async listarPendentes({ situacoes, atualizadaAntesDe, limite }: FiltroDePendentes): Promise<RegistroDaNota[]> {
    // Usa o índice (situacao, atualizada_em) da FIS-07. "lt" = menor que; "asc" = as mais antigas primeiro.
    return this.prisma.nota.findMany({
      where: { situacao: { in: situacoes }, atualizadaEm: { lt: atualizadaAntesDe } },
      orderBy: { atualizadaEm: 'asc' },
      take: limite,
    })
  }

  async atualizarSeNaoMudou(id: string, lidoEm: Date, mudancas: MudancasDoRegistro): Promise<RegistroDaNota | null> {
    const motivo = typeof mudancas.motivo === 'string' ? mudancas.motivo.slice(0, TAMANHO_DO_MOTIVO) : mudancas.motivo
    // "updateMany" aceita condições além do id e devolve QUANTAS linhas mudou. Com o atualizadaEm na
    // condição, a gravação só acontece se ninguém gravou desde a leitura (as datas têm milissegundos
    // dos dois lados: timestamp(3) no banco e Date no JavaScript).
    const { count } = await this.prisma.nota.updateMany({ where: { id, atualizadaEm: lidoEm }, data: { ...mudancas, motivo } })
    return count === 1 ? this.buscarPorId(id) : null
  }
}

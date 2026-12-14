// ============================================================================
// A porta RegistroDeInutilizacoes com o Prisma (fiscal FIS-07 parte b). Toca
// fiscal.inutilizacao e, no prepararFaixa, fiscal.numeracao (o contador da série),
// as duas do próprio módulo.
// ============================================================================
import { Injectable } from '@nestjs/common'
import { ClienteDoPrisma } from '../../../../plataforma/banco/prisma'
import type {
  FaixaPreparada, MudancasDaInutilizacao, NovaInutilizacao, RegistroDaInutilizacao, RegistroDeInutilizacoes,
} from '../../aplicacao/portas/registro-de-inutilizacoes'
import type { Serie } from '../../aplicacao/portas/registro-de-notas'
import { situacaoAntesDeInutilizar } from '../../dominio/inutilizacao'

const TAMANHO_DO_MOTIVO = 500

// "P2002" = violou uma restrição de unicidade (aqui, a inutilizacao_faixa_unica).
function ehViolacaoDeUnicidade(erro: unknown): boolean {
  return typeof erro === 'object' && erro !== null && (erro as { code?: unknown }).code === 'P2002'
}

@Injectable()
export class RegistroDeInutilizacoesPrisma implements RegistroDeInutilizacoes {
  constructor(private readonly prisma: ClienteDoPrisma) {}

  async listarDaSerie(serie: Serie): Promise<RegistroDaInutilizacao[]> {
    // Usa o índice inutilizacao_serie_idx.
    return this.prisma.inutilizacao.findMany({
      where: { cnpjEmitente: serie.cnpj, ambiente: serie.ambiente, modelo: serie.modelo, serie: serie.serie },
      orderBy: { numeroInicial: 'asc' },
    })
  }

  async prepararFaixa(nova: NovaInutilizacao): Promise<FaixaPreparada> {
    try {
      // "$transaction(async tx => ...)" abre UMA transação: tudo o que usa "tx" é confirmado junto
      // no fim, ou desfeito junto se algo lançar erro. Nenhuma rede aqui dentro (regra E2).
      return await this.prisma.$transaction(async tx => {
        const chave = {
          cnpjEmitente: nova.cnpjEmitente, ambiente: nova.ambiente, modelo: nova.modelo, serie: nova.serie,
          ano: nova.ano, numeroInicial: nova.numeroInicial, numeroFinal: nova.numeroFinal,
        }
        // A MESMA faixa (mesmo ano) já existe? Então é repetição: reaproveita a linha.
        const existente = await tx.inutilizacao.findUnique({
          where: { cnpjEmitente_ambiente_modelo_serie_ano_numeroInicial_numeroFinal: chave },
        })
        let resultado: FaixaPreparada
        if (existente === null) {
          resultado = { tipo: 'CRIADA', registro: await tx.inutilizacao.create({ data: { ...nova, situacao: 'ENVIANDO' } }) }
        } else if (situacaoAntesDeInutilizar(existente.situacao) === 'ENVIANDO') {
          // RECUSADA ou ENVIANDO: reenvio de verdade.
          const registro = await tx.inutilizacao.update({ where: { id: existente.id }, data: { situacao: 'ENVIANDO', idDaRequisicao: nova.idDaRequisicao } })
          resultado = { tipo: 'EXISTENTE', registro }
        } else {
          resultado = { tipo: 'EXISTENTE', registro: existente } // INUTILIZADA: não muda
        }

        // Ligação com o contador (§6.2.2 passo 4): trava a linha da série ("FOR UPDATE": outra transação
        // que quer a MESMA linha espera esta terminar) e, se a faixa passa do próximo número, pula o
        // contador para depois dela. $queryRaw com crase manda os valores como PARÂMETROS (sem SQL injetado).
        const contador = await tx.$queryRaw<{ proximo_numero: number }[]>`
          SELECT proximo_numero FROM "fiscal"."numeracao"
          WHERE cnpj_emitente = ${nova.cnpjEmitente} AND ambiente = ${nova.ambiente} AND modelo = ${nova.modelo} AND serie = ${nova.serie}
          FOR UPDATE`
        const proximo = contador[0]?.proximo_numero
        if (proximo !== undefined && nova.numeroFinal >= proximo)
          await tx.numeracao.update({
            where: { cnpjEmitente_ambiente_modelo_serie: { cnpjEmitente: nova.cnpjEmitente, ambiente: nova.ambiente, modelo: nova.modelo, serie: nova.serie } },
            data: { proximoNumero: nova.numeroFinal + 1 },
          })
        return resultado
      })
    } catch (erro) {
      // Outra chamada criou a MESMA faixa neste instante: a transação inteira foi desfeita.
      if (ehViolacaoDeUnicidade(erro)) return { tipo: 'EM_USO' }
      throw erro
    }
  }

  async atualizar(id: string, mudancas: MudancasDaInutilizacao): Promise<RegistroDaInutilizacao> {
    const motivo = typeof mudancas.motivo === 'string' ? mudancas.motivo.slice(0, TAMANHO_DO_MOTIVO) : mudancas.motivo
    return this.prisma.inutilizacao.update({ where: { id }, data: { ...mudancas, motivo } })
  }
}

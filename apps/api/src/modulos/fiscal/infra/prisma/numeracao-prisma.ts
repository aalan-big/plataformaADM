// ============================================================================
// A porta Numeracao com o Prisma (fiscal FIS-07 parte a). Toca fiscal.numeracao
// e LÊ fiscal.nota e fiscal.inutilizacao (todas do schema do próprio módulo).
// ============================================================================
import { Injectable } from '@nestjs/common'
import { ClienteDoPrisma } from '../../../../plataforma/banco/prisma'
import type { ContadorDaSerie, Numeracao, NumeroParaInutilizar, ResultadoDaSemente } from '../../aplicacao/portas/numeracao'
import type { Serie } from '../../aplicacao/portas/registro-de-notas'
import { CODIGOS_QUE_QUEIMAM_O_NUMERO } from '../../dominio/erros'
import { SITUACOES_DE_NOTA_VIVA, type Faixa } from '../../dominio/inutilizacao'
import { numerosSemNota } from '../../dominio/numeracao'

// "P2002" = violou uma restrição de unicidade (aqui, a chave da série: dois PUT criando ao mesmo tempo).
function ehViolacaoDeUnicidade(erro: unknown): boolean {
  return typeof erro === 'object' && erro !== null && (erro as { code?: unknown }).code === 'P2002'
}

// A chave composta da tabela, no formato do Prisma.
const chaveDa = (s: Serie) => ({ cnpjEmitente: s.cnpj, ambiente: s.ambiente, modelo: s.modelo, serie: s.serie })

@Injectable()
export class NumeracaoPrisma implements Numeracao {
  constructor(private readonly prisma: ClienteDoPrisma) {}

  async buscar(serie: Serie): Promise<ContadorDaSerie | null> {
    return this.prisma.numeracao.findUnique({ where: { cnpjEmitente_ambiente_modelo_serie: chaveDa(serie) } })
  }

  async semear(serie: Serie, proximoNumero: number): Promise<ResultadoDaSemente> {
    // Duas tentativas: se dois PUT criarem a mesma série ao mesmo tempo, o perdedor relê e decide de novo.
    for (let tentativa = 0; ; tentativa++) {
      try {
        return await this.prisma.$transaction(async tx => {
          // Trava a linha (FOR UPDATE): um PUT e uma emissão da mesma série nunca se cruzam no meio.
          const linhas = await tx.$queryRaw<{ proximo_numero: number }[]>`
            SELECT proximo_numero FROM "fiscal"."numeracao"
            WHERE cnpj_emitente = ${serie.cnpj} AND ambiente = ${serie.ambiente} AND modelo = ${serie.modelo} AND serie = ${serie.serie}
            FOR UPDATE`
          const atual = linhas[0]?.proximo_numero
          if (atual === undefined) {
            // Série nova: a semente é o próprio próximo número (daqui para baixo a plataforma não sabe nada).
            const contador = await tx.numeracao.create({ data: { ...chaveDa(serie), numeroInicial: proximoNumero, proximoNumero } })
            return { tipo: 'CRIADO', contador } as const
          }
          if (proximoNumero < atual) return { tipo: 'NAO_VOLTA', atual } as const // nunca volta para trás
          const contador = await tx.numeracao.update({ where: { cnpjEmitente_ambiente_modelo_serie: chaveDa(serie) }, data: { proximoNumero } })
          return { tipo: proximoNumero === atual ? 'IGUAL' : 'AVANCADO', contador } as const
        })
      } catch (erro) {
        if (tentativa === 0 && ehViolacaoDeUnicidade(erro)) continue
        throw erro
      }
    }
  }

  // §6.1.5: os números do intervalo [numeroInicial, proximoNumero - 1] que não viraram nota.
  // Em vez de gerar o intervalo inteiro no SQL, buscamos só o que está OCUPADO (notas vivas, números
  // queimados pela Sefaz e faixas ENVIANDO/INUTILIZADA) e andamos pelos buracos (dominio/numeracao.ts):
  // o custo depende do número de notas e faixas, não do tamanho do intervalo.
  async numerosParaInutilizar(contador: ContadorDaSerie, limite: number): Promise<NumeroParaInutilizar[]> {
    const fim = contador.proximoNumero - 1
    if (fim < contador.numeroInicial) return []
    const serie = { cnpjEmitente: contador.cnpjEmitente, ambiente: contador.ambiente, modelo: contador.modelo, serie: contador.serie }
    const noIntervalo = { gte: contador.numeroInicial, lte: fim }

    // Números com nota viva, ou rejeitados com 539/206 (queimados: não são buraco).
    const ocupadosPorNota = await this.prisma.nota.findMany({
      where: {
        ...serie, numero: noIntervalo,
        OR: [
          { situacao: { in: [...SITUACOES_DE_NOTA_VIVA] } },
          { situacao: 'REJEITADA', codigoSefaz: { in: [...CODIGOS_QUE_QUEIMAM_O_NUMERO] } },
        ],
      },
      select: { numero: true }, distinct: ['numero'],
    })
    // Faixas nossas ENVIANDO ou INUTILIZADA (de qualquer ano) que encostam no intervalo.
    const faixas = await this.prisma.inutilizacao.findMany({
      where: { ...serie, situacao: { in: ['ENVIANDO', 'INUTILIZADA'] }, numeroInicial: { lte: fim }, numeroFinal: { gte: contador.numeroInicial } },
      select: { numeroInicial: true, numeroFinal: true },
    })
    const ocupados: Faixa[] = [
      ...ocupadosPorNota.map(n => ({ inicio: n.numero, fim: n.numero })),
      ...faixas.map(f => ({ inicio: f.numeroInicial, fim: f.numeroFinal })),
    ]
    const livres = numerosSemNota(contador, ocupados, limite)
    if (livres.length === 0) return []

    // A "situação mais forte" de cada número livre: REJEITADA (com a ref), senão RECUSADA (a mais recente), senão SEM_REGISTRO.
    const marcadas = await this.prisma.nota.findMany({
      where: { ...serie, numero: { in: livres }, situacao: { in: ['REJEITADA', 'RECUSADA'] } },
      select: { numero: true, situacao: true, ref: true }, orderBy: { atualizadaEm: 'desc' },
    })
    return livres.map(numero => {
      const doNumero = marcadas.filter(m => m.numero === numero)
      const rejeitada = doNumero.find(m => m.situacao === 'REJEITADA')
      if (rejeitada) return { numero, situacao: 'REJEITADA', ref: rejeitada.ref }
      if (doNumero[0]) return { numero, situacao: 'RECUSADA', ref: doNumero[0].ref }
      return { numero, situacao: 'SEM_REGISTRO', ref: null }
    })
  }
}

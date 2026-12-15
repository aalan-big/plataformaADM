// ============================================================================
// A porta RegistroDeNotas com o Prisma (fiscal FIS-04 §6.8; FIS-07 §6.1.3 e §6.3).
// Toca fiscal.nota e, na alocação do número, fiscal.numeracao e fiscal.inutilizacao
// (todas do schema do próprio módulo).
//
// Cada método é UMA gravação atômica (a alocação é UMA transação curta): nenhuma
// transação fica aberta enquanto a emissão espera a NotaBig.
// ============================================================================
import { Injectable } from '@nestjs/common'
import { ClienteDoPrisma } from '../../../../plataforma/banco/prisma'
import { SITUACOES_DE_NOTA_VIVA } from '../../dominio/inutilizacao'
import { decidirNumero, type SituacaoDoNumero } from '../../dominio/numeracao'
import type { Prisma } from '../../../../plataforma/banco/gerado/client'
import type {
  FiltroDePendentes, MudancasDoRegistro, NovaReserva, RegistroDaNota, RegistroDeNotas, ResultadoDaReserva, Serie,
} from '../../aplicacao/portas/registro-de-notas'

// Tamanho da coluna "motivo": um texto maior da Sefaz é cortado (o inteiro vai na resposta, não no banco).
const TAMANHO_DO_MOTIVO = 500

// "P2002" é o código do Prisma para "violou uma restrição de unicidade". Na tabela nota, a única
// além da chave primária (gerada aqui, nunca repete) é a nota_cnpj_ref_unica. (A numeração não cria
// linha na alocação, só atualiza: o P2002 aqui é sempre da nota.)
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

  // FIS-07 §6.1.3 (substitui o criarEnviando da FIS-04): decide o número e cria o registro numa transação só.
  async reservarNumeroECriar(novo: NovaReserva): Promise<ResultadoDaReserva> {
    const { numeroInformado, ...dadosDaNota } = novo
    try {
      // "$transaction(async tx => ...)" abre UMA transação no PostgreSQL: tudo o que usa "tx" lá dentro
      // é confirmado junto no fim, ou desfeito junto se algo lançar erro.
      return await this.prisma.$transaction(async tx => {
        // 1. Trava a linha do contador desta série. "FOR UPDATE" faz outra transação que quer a MESMA
        //    linha esperar esta terminar: duas emissões nunca leem o mesmo "próximo".
        //    $queryRaw com crase manda os valores como PARÂMETROS (sem risco de SQL injetado).
        const linhas = await tx.$queryRaw<{ numero_inicial: number; proximo_numero: number }[]>`
          SELECT numero_inicial, proximo_numero FROM "fiscal"."numeracao"
          WHERE cnpj_emitente = ${novo.cnpjEmitente} AND ambiente = ${novo.ambiente} AND modelo = ${novo.modelo} AND serie = ${novo.serie}
          FOR UPDATE`
        const linha = linhas[0]
        const contador = linha ? { numeroInicial: linha.numero_inicial, proximoNumero: linha.proximo_numero } : null

        // 2. Só pergunta ao banco se o número está livre quando a regra precisa (informado < próximo).
        const precisaSaber = contador !== null && numeroInformado !== null && numeroInformado < contador.proximoNumero
        const situacao = precisaSaber ? await this.situacaoDoNumero(tx, novo, numeroInformado as number) : null

        // 2b. Corrida da MESMA ref com número informado: a trava do passo 1 faz a segunda chamada esperar
        //     a primeira terminar; quando ela lê o número, ele já está com a nota da primeira, que tem a
        //     MESMA ref. Isso não é "número ocupado por outra nota": é a mesma emissão em andamento, então
        //     a resposta certa é REF_EM_USO (vira 409 REF_EM_PROCESSAMENTO), como sem contador.
        if (situacao?.livre === false && situacao.refQueUsa === novo.ref) return { tipo: 'REF_EM_USO' } as const

        // 3. A decisão é do domínio.
        const decisao = decidirNumero(contador, numeroInformado, situacao)
        if (decisao.tipo !== 'USAR') return decisao // nada foi gravado: a transação termina sem mudanças

        // 4. Avança o contador (quando a decisão pede) e cria o registro, na MESMA transação.
        if (decisao.novoProximo !== null)
          await tx.numeracao.update({
            // "cnpjEmitente_ambiente_modelo_serie" é o nome que o Prisma dá à chave composta da numeração.
            where: { cnpjEmitente_ambiente_modelo_serie: { cnpjEmitente: novo.cnpjEmitente, ambiente: novo.ambiente, modelo: novo.modelo, serie: novo.serie } },
            data: { proximoNumero: decisao.novoProximo },
          })
        const registro = await tx.nota.create({ data: { ...dadosDaNota, numero: decisao.numero, situacao: 'ENVIANDO' } })
        return { tipo: 'CRIADO', registro, pulados: decisao.pulados } as const
      })
    } catch (erro) {
      // A unicidade (cnpj, ref) disparou: outra chamada criou a mesma nota agora. Como o erro saiu de
      // dentro da transação, o PostgreSQL desfez TAMBÉM o avanço do contador (o número não vira buraco).
      if (ehViolacaoDeUnicidade(erro)) return { tipo: 'REF_EM_USO' }
      throw erro // qualquer outro erro do banco sobe
    }
  }

  // "Livre" (D-4): nenhuma nota da série com esse número fora de RECUSADA (uma REJEITADA ainda pode
  // ser reenviada com ele) e o número fora de qualquer faixa nossa ENVIANDO ou INUTILIZADA.
  private async situacaoDoNumero(tx: Prisma.TransactionClient, s: NovaReserva, numero: number): Promise<SituacaoDoNumero> {
    const serie = { cnpjEmitente: s.cnpjEmitente, ambiente: s.ambiente, modelo: s.modelo, serie: s.serie }
    const nota = await tx.nota.findFirst({ where: { ...serie, numero, situacao: { not: 'RECUSADA' } }, select: { ref: true } })
    if (nota) return { livre: false, refQueUsa: nota.ref }
    const faixa = await tx.inutilizacao.findFirst({
      where: { ...serie, situacao: { in: ['ENVIANDO', 'INUTILIZADA'] }, numeroInicial: { lte: numero }, numeroFinal: { gte: numero } },
      select: { id: true },
    })
    return faixa ? { livre: false, refQueUsa: null } : { livre: true }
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

  async numerosComNotaViva(serie: Serie, faixa: { inicio: number; fim: number }): Promise<number[]> {
    // Usa o índice (cnpj, ambiente, modelo, serie, numero) da FIS-07. "distinct" tira os repetidos.
    const linhas = await this.prisma.nota.findMany({
      where: {
        cnpjEmitente: serie.cnpj, ambiente: serie.ambiente, modelo: serie.modelo, serie: serie.serie,
        numero: { gte: faixa.inicio, lte: faixa.fim }, situacao: { in: [...SITUACOES_DE_NOTA_VIVA] },
      },
      select: { numero: true }, distinct: ['numero'], orderBy: { numero: 'asc' },
    })
    return linhas.map(linha => linha.numero)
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

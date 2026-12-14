// ============================================================================
// Porta: o NOSSO registro das faixas inutilizadas (fiscal FIS-07 parte b).
// Quem sabe de Prisma e de transação é a infra.
// ============================================================================
import type { SituacaoDaInutilizacao } from '../../dominio/inutilizacao'
import type { Serie } from './registro-de-notas'

export type RegistroDaInutilizacao = {
  id: string
  cnpjEmitente: string
  uf: string
  ambiente: number
  modelo: number
  serie: number
  ano: number
  numeroInicial: number
  numeroFinal: number
  justificativa: string //       guardada (D-9): fala da numeração, não de pessoas
  situacao: SituacaoDaInutilizacao
  codigoSefaz: string | null
  motivo: string | null
  protocolo: string | null
  idDaRequisicao: string | null // X-Request-Id da ÚLTIMA chamada à NotaBig
  criadaEm: Date
  atualizadaEm: Date
}

// O que se informa para registrar uma faixa antes de chamar a NotaBig.
export type NovaInutilizacao = Pick<RegistroDaInutilizacao,
  'cnpjEmitente' | 'uf' | 'ambiente' | 'modelo' | 'serie' | 'ano' | 'numeroInicial' | 'numeroFinal' | 'justificativa' | 'idDaRequisicao'>

export type MudancasDaInutilizacao = Partial<Pick<RegistroDaInutilizacao, 'situacao' | 'codigoSefaz' | 'motivo' | 'protocolo' | 'idDaRequisicao'>>

// O resultado de preparar a faixa: criada agora, já existia, ou outra chamada criou neste instante.
export type FaixaPreparada =
  | { tipo: 'CRIADA'; registro: RegistroDaInutilizacao }
  | { tipo: 'EXISTENTE'; registro: RegistroDaInutilizacao }
  | { tipo: 'EM_USO' }

export interface RegistroDeInutilizacoes {
  // As faixas nossas desta série (qualquer ano e situação), para conferir cruzamentos.
  listarDaSerie(serie: Serie): Promise<RegistroDaInutilizacao[]>
  // NUMA transação (§6.2.2 passo 4): cria a faixa em ENVIANDO (ou, se a MESMA faixa já existe e
  // não está INUTILIZADA, volta para ENVIANDO) e, se há contador da série e a faixa passa do
  // próximo número, avança o contador para depois dela (nenhuma emissão aloca um número que está
  // sendo inutilizado). Corrida na criação → EM_USO.
  prepararFaixa(nova: NovaInutilizacao): Promise<FaixaPreparada>
  // Uma gravação atômica; devolve o registro atualizado.
  atualizar(id: string, mudancas: MudancasDaInutilizacao): Promise<RegistroDaInutilizacao>
}

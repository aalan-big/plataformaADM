// ============================================================================
// Porta: o NOSSO registro das notas pedidas à NotaBig (fiscal FIS-04 §6.2,
// decisão E2). Só situação e identificadores: nunca a nota inteira nem dados
// do destinatário. Quem sabe de Prisma e SQL é a infra.
// ============================================================================
import type { SituacaoDoRegistro } from '../../dominio/nota'

export type RegistroDaNota = {
  id: string
  cnpjEmitente: string
  modelo: number
  ambiente: number
  ref: string
  serie: number
  numero: number
  situacao: SituacaoDoRegistro
  chave: string | null
  protocolo: string | null
  codigoSefaz: string | null
  motivo: string | null
  idDaRequisicao: string | null // X-Request-Id da ÚLTIMA chamada à NotaBig
  criadaEm: Date
  atualizadaEm: Date
}

// O que se informa para criar um registro (ele nasce em ENVIANDO).
export type NovoRegistro = Pick<RegistroDaNota, 'cnpjEmitente' | 'modelo' | 'ambiente' | 'ref' | 'serie' | 'numero' | 'idDaRequisicao'>

// O que pode mudar depois. "Partial" = todos opcionais; só muda o que vier.
export type MudancasDoRegistro = Partial<Pick<RegistroDaNota,
  'situacao' | 'chave' | 'protocolo' | 'codigoSefaz' | 'motivo' | 'idDaRequisicao'>>

export interface RegistroDeNotas {
  buscar(chave: { cnpj: string; ref: string }): Promise<RegistroDaNota | null>
  // Cria em ENVIANDO. Se outra chamada criou a MESMA (cnpj, ref) ao mesmo tempo,
  // devolve null (perdeu a corrida) em vez de lançar o erro do banco.
  criarEnviando(novo: NovoRegistro): Promise<RegistroDaNota | null>
  // Grava as mudanças (uma gravação atômica) e devolve o registro atualizado.
  atualizar(id: string, mudancas: MudancasDoRegistro): Promise<RegistroDaNota>
}

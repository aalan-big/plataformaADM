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

// O que a tarefa de reconciliação pede (FIS-07 §6.3.3): notas nestas situações, paradas (sem
// gravação) desde antes de "atualizadaAntesDe", das mais antigas para as mais novas.
export type FiltroDePendentes = { situacoes: SituacaoDoRegistro[]; atualizadaAntesDe: Date; limite: number }

export interface RegistroDeNotas {
  buscar(chave: { cnpj: string; ref: string }): Promise<RegistroDaNota | null>
  // FIS-07 §6.3.4: o registro pelo id (para reler depois de uma gravação condicional que perdeu).
  buscarPorId(id: string): Promise<RegistroDaNota | null>
  // FIS-07 §6.3.3: as notas pendentes mais antigas (a tarefa de reconciliação).
  listarPendentes(filtro: FiltroDePendentes): Promise<RegistroDaNota[]>
  // Cria em ENVIANDO. Se outra chamada criou a MESMA (cnpj, ref) ao mesmo tempo,
  // devolve null (perdeu a corrida) em vez de lançar o erro do banco.
  criarEnviando(novo: NovoRegistro): Promise<RegistroDaNota | null>
  // Grava as mudanças (uma gravação atômica) e devolve o registro atualizado.
  atualizar(id: string, mudancas: MudancasDoRegistro): Promise<RegistroDaNota>
  // FIS-07 D-12: grava SÓ se o registro não mudou desde a leitura ("lidoEm" = o atualizadaEm lido,
  // que faz papel de versão). Devolve null quando outra gravação chegou antes (quem chama relê).
  atualizarSeNaoMudou(id: string, lidoEm: Date, mudancas: MudancasDoRegistro): Promise<RegistroDaNota | null>
}

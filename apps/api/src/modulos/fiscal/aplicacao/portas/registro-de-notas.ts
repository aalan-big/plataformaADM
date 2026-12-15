// ============================================================================
// Porta: o NOSSO registro das notas pedidas à NotaBig (fiscal FIS-04 §6.2,
// decisão E2). Só situação e identificadores: nunca a nota inteira nem dados
// do destinatário. Quem sabe de Prisma e SQL é a infra.
// ============================================================================
import type { SituacaoDoRegistro } from '../../dominio/nota'
import type { DecisaoDoNumero } from '../../dominio/numeracao'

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

// O que se informa para criar um registro (ele nasce em ENVIANDO). O número NÃO vem pronto: vem o
// "numeroInformado" (ou null), e a infra decide o número com o contador da série (FIS-07 §6.1.3).
export type NovaReserva = Pick<RegistroDaNota, 'cnpjEmitente' | 'modelo' | 'ambiente' | 'ref' | 'serie' | 'idDaRequisicao'> & {
  numeroInformado: number | null
}

// Resultado da tentativa de criar o registro com o número decidido.
export type ResultadoDaReserva =
  | { tipo: 'CRIADO'; registro: RegistroDaNota; pulados: number } // "pulados": números que viraram buraco
  | { tipo: 'REF_EM_USO' } //                                       outra chamada criou a mesma (cnpj, ref) agora
  | Exclude<DecisaoDoNumero, { tipo: 'USAR' }> //                   NUMERACAO_NAO_INICIADA, NUMERACAO_ESGOTADA, NUMERO_OCUPADO

// O que pode mudar depois. "Partial" = todos opcionais; só muda o que vier.
export type MudancasDoRegistro = Partial<Pick<RegistroDaNota,
  'situacao' | 'chave' | 'protocolo' | 'codigoSefaz' | 'motivo' | 'idDaRequisicao'>>

// Uma série de um CNPJ (as quatro coisas que identificam a numeração).
export type Serie = { cnpj: string; ambiente: number; modelo: number; serie: number }

// O que a tarefa de reconciliação pede (FIS-07 §6.3.3): notas nestas situações, paradas (sem
// gravação) desde antes de "atualizadaAntesDe", das mais antigas para as mais novas.
export type FiltroDePendentes = { situacoes: SituacaoDoRegistro[]; atualizadaAntesDe: Date; limite: number }

export interface RegistroDeNotas {
  buscar(chave: { cnpj: string; ref: string }): Promise<RegistroDaNota | null>
  // FIS-07 §6.3.4: o registro pelo id (para reler depois de uma gravação condicional que perdeu).
  buscarPorId(id: string): Promise<RegistroDaNota | null>
  // FIS-07 §6.3.3: as notas pendentes mais antigas (a tarefa de reconciliação).
  listarPendentes(filtro: FiltroDePendentes): Promise<RegistroDaNota[]>
  // FIS-07 §6.2.2: os números da faixa que já têm nota "viva" (ENVIANDO, PROCESSANDO, AUTORIZADA,
  // CANCELADA ou DENEGADA) nesta série, em ordem crescente e sem repetição.
  numerosComNotaViva(serie: Serie, faixa: { inicio: number; fim: number }): Promise<number[]>
  // FIS-07 §6.1.3 (substitui o criarEnviando da FIS-04). Numa transação só: trava o contador da
  // série, decide o número (dominio/numeracao.ts), avança o contador e cria o registro ENVIANDO.
  // Qualquer falha desfaz tudo (o número não vira buraco). Corrida da mesma (cnpj, ref) → REF_EM_USO.
  reservarNumeroECriar(novo: NovaReserva): Promise<ResultadoDaReserva>
  // Grava as mudanças (uma gravação atômica) e devolve o registro atualizado.
  atualizar(id: string, mudancas: MudancasDoRegistro): Promise<RegistroDaNota>
  // FIS-07 D-12: grava SÓ se o registro não mudou desde a leitura ("lidoEm" = o atualizadaEm lido,
  // que faz papel de versão). Devolve null quando outra gravação chegou antes (quem chama relê).
  atualizarSeNaoMudou(id: string, lidoEm: Date, mudancas: MudancasDoRegistro): Promise<RegistroDaNota | null>
}

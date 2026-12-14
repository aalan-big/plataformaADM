// ============================================================================
// Porta: o NOSSO registro dos eventos pedidos para as notas (fiscal FIS-05 §6.2):
// cancelamento e cartas de correção. Só identificadores e resultado, nunca o
// texto da justificativa ou da correção (só o hash dele). Quem sabe de Prisma é a infra.
// ============================================================================
import type { SituacaoDoEvento, TipoDeEvento } from '../../dominio/evento'

export type RegistroDoEvento = {
  id: string
  notaId: string | null //      null: nota emitida fora desta plataforma (D-2)
  cnpjEmitente: string
  ref: string
  tipo: TipoDeEvento
  ordem: number //               local: 1 no cancelamento; 1, 2, 3... nas cartas
  sequencia: number | null //    a da Sefaz (carta), quando a NotaBig informa (DV-41)
  situacao: SituacaoDoEvento
  hashDoTexto: string //         sha256 do texto (nunca o texto)
  codigoSefaz: string | null
  motivo: string | null
  protocolo: string | null //    protocolo do EVENTO
  idDaRequisicao: string | null // X-Request-Id da ÚLTIMA chamada à NotaBig
  criadoEm: Date
  atualizadoEm: Date
}

// O que se informa para criar (ele nasce em ENVIANDO).
export type NovoEvento = Pick<RegistroDoEvento, 'notaId' | 'cnpjEmitente' | 'ref' | 'tipo' | 'hashDoTexto' | 'idDaRequisicao'>

// O que pode mudar depois. "Partial" = todos opcionais; só muda o que vier.
export type MudancasDoEvento = Partial<Pick<RegistroDoEvento,
  'situacao' | 'sequencia' | 'hashDoTexto' | 'codigoSefaz' | 'motivo' | 'protocolo' | 'idDaRequisicao'>>

export interface RegistroDeEventos {
  // O cancelamento desta nota (há no máximo um: ordem 1).
  buscarCancelamento(nota: { cnpj: string; ref: string }): Promise<RegistroDoEvento | null>
  // As cartas desta nota, da MAIS RECENTE (maior ordem) para a mais antiga.
  listarCartas(nota: { cnpj: string; ref: string }): Promise<RegistroDoEvento[]>
  // Cria em ENVIANDO com a ordem dada. Se outra chamada criou a MESMA (cnpj, ref, tipo, ordem)
  // ao mesmo tempo, devolve null (perdeu a corrida) em vez de lançar o erro do banco.
  criarEnviando(novo: NovoEvento & { ordem: number }): Promise<RegistroDoEvento | null>
  // Uma gravação atômica; devolve o registro atualizado.
  atualizar(id: string, mudancas: MudancasDoEvento): Promise<RegistroDoEvento>
}

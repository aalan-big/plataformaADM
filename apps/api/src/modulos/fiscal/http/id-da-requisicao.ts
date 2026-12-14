// ============================================================================
// Id da requisição que vai para a NotaBig no cabeçalho X-Request-Id
// (fiscal FIS-01 §6.4.2, decisão D-5).
//
// A plataforma já dá um id a cada requisição (o middleware de logs reaproveita
// o X-Request-Id que chegar, ou cria um). A NotaBig recomenda UUID, e a FIS-04
// guarda esse id numa coluna do tipo uuid. Mas o nginx manda o "$request_id"
// com 32 caracteres hexadecimais SEM hífen, e uma chamada direta pode mandar
// qualquer texto. Esta função converte para UUID sem perder a ligação:
// - já é UUID (com hífens): usa igual → o mesmo id nos dois logs;
// - 32 hexadecimais: só põe os hífens (8-4-4-4-12) → continua sendo o mesmo id;
// - qualquer outra coisa: gera um UUID novo (o log da chamada registra os dois).
// ============================================================================
import { randomUUID } from 'node:crypto'
import type { Request } from 'express'
import type { Contexto } from '../aplicacao/portas/consulta-do-token'

// Expressões regulares: o formato UUID (8-4-4-4-12) e "32 hexadecimais". O "i" ignora maiúsculas.
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
const HEX32 = /^[0-9a-f]{32}$/i

// "gerar" é um parâmetro para o teste poder passar um gerador previsível.
export function idParaANotabig(idDaPlataforma: string | undefined, gerar: () => string = randomUUID): string {
  if (idDaPlataforma && UUID.test(idDaPlataforma)) return idDaPlataforma.toLowerCase()
  if (idDaPlataforma && HEX32.test(idDaPlataforma)) {
    const h = idDaPlataforma.toLowerCase()
    // "slice" recorta pedaços do texto: 8 + 4 + 4 + 4 + 12 = 32 caracteres.
    return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20)}`
  }
  return gerar()
}

// O que toda chamada à NotaBig leva, tirado da requisição: o id que vai no
// X-Request-Id (UUID), o id original da plataforma (para o log) e quem pediu.
export function contextoDaRequisicao(req: Request): Contexto {
  return {
    idDaRequisicao: idParaANotabig(req.requisicaoId),
    requisicaoId: req.requisicaoId ?? null,
    quem: req.admin?.userId ?? null, // id do admin, lido do token do painel pelo guard da plataforma
  }
}

// ============================================================================
// A "assinatura" de uma nota para achar duplicidade (fiscal FIS-13 §6.4).
//
// Duas chamadas com o mesmo CONTEÚDO (itens, valores, destinatário) são a mesma venda,
// mesmo que a ref, o número, a série e as datas sejam outros. A regra é a MESMA do legado
// (fiscal-franquia.service.ts), para a mesma venda dar o mesmo hash antes e depois da troca.
//
// Este arquivo é domínio (puro): só monta o TEXTO. O hash (que usa node:crypto) fica em
// aplicacao/hash-da-assinatura.ts (aprendizado fiscal/learn/2026-12-13).
// ============================================================================

// Campos que mudam a cada envio da mesma nota: ficam FORA da assinatura.
const ehVolatil = (chave: string) => chave.startsWith('data_') || chave === 'numero' || chave === 'serie' || chave === 'ref'

// Põe o conteúdo numa forma estável: chaves em ordem alfabética (a ordem em que o ERP as mandou não conta).
function normalizar(valor: unknown): unknown {
  if (Array.isArray(valor)) return valor.map(normalizar)
  if (valor && typeof valor === 'object')
    return Object.keys(valor as object)
      .filter(chave => !ehVolatil(chave))
      .sort()
      .map(chave => [chave, normalizar((valor as Record<string, unknown>)[chave])])
  return valor
}

// A licença entra no texto: a mesma nota de duas lojas não pode dar o mesmo hash.
export function textoDaAssinatura(licencaId: string, tipoDocumento: string, payload: unknown): string {
  return `${licencaId}|${tipoDocumento}|${JSON.stringify(normalizar(payload))}`
}

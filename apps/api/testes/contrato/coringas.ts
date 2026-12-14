// ============================================================================
// Coringas (PLAT-07 §6.2): campos que mudam a cada chamada (ids, datas, URLs)
// não são comparados letra por letra; basta terem o mesmo FORMATO.
// ============================================================================

// Cada coringa e o formato que ele aceita (uma expressão regular, sem as âncoras ^ e $).
const FORMATOS: Record<string, string> = {
  '<uuid>': '[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}',
  '<data-iso>': '\\d{4}-\\d{2}-\\d{2}T\\d{2}:\\d{2}:\\d{2}(\\.\\d+)?Z',
  '<url-assinada>': 'https?://\\S+',
  '<ciclo-corrente>': '\\d{4}-\\d{2}-\\d{2}',
  '<texto>': '[\\s\\S]*',
}

// Valores do momento do teste que trocam um coringa por um valor exato
// (ex.: { '<ciclo-corrente>': '2026-11-30' }). Sem eles, vale o formato.
export type ValoresDoMomento = Partial<Record<string, string>>

// Escapa os caracteres especiais de expressão regular de um texto literal.
function escapar(texto: string): string {
  return texto.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
}

// O texto gravado tem algum coringa?
export function temCoringa(texto: string): boolean {
  return /<[a-z-]+>/.test(texto) || texto === '<numero>'
}

// Um valor gravado (que pode ter coringas no meio) casa com o valor recebido?
export function casaComCoringa(gravado: string, recebido: unknown, momento: ValoresDoMomento = {}): boolean {
  // "<numero>" sozinho casa com qualquer número.
  if (gravado === '<numero>') return typeof recebido === 'number'
  if (typeof recebido !== 'string') return false
  // Monta uma expressão: cada coringa vira o formato dele (ou o valor do momento); o resto é literal.
  const partes = gravado.split(/(<[a-z-]+>)/)
  const padrao = partes
    .map(parte => {
      if (momento[parte] !== undefined) return escapar(momento[parte]!)
      return FORMATOS[parte] ?? escapar(parte)
    })
    .join('')
  return new RegExp(`^${padrao}$`).test(recebido)
}

// Ao gravar: troca automaticamente UUIDs, datas ISO e URLs pelos coringas, em qualquer profundidade.
export function aplicarCoringasAutomaticos(valor: unknown): unknown {
  if (typeof valor === 'string') {
    if (new RegExp(`^${FORMATOS['<url-assinada>']}$`).test(valor)) return '<url-assinada>'
    if (new RegExp(`^${FORMATOS['<data-iso>']}$`).test(valor)) return '<data-iso>'
    return valor.replace(new RegExp(FORMATOS['<uuid>']!, 'g'), '<uuid>')
  }
  if (Array.isArray(valor)) return valor.map(aplicarCoringasAutomaticos)
  if (valor && typeof valor === 'object')
    return Object.fromEntries(Object.entries(valor).map(([chave, item]) => [chave, aplicarCoringasAutomaticos(item)]))
  return valor
}

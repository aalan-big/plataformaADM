// ============================================================================
// Compara uma resposta com a gravação (PLAT-07 §6.3). Devolve a LISTA de
// diferenças, cada uma com o caminho do campo: o teste diz exatamente onde quebrou.
// ============================================================================
import { casaComCoringa, type ValoresDoMomento } from './coringas'
import type { RespostaHttp } from './formato'

export interface Diferenca {
  caminho: string // ex.: "corpo.arquivos[1].url"
  esperado: unknown
  recebido: unknown
}

export function compararComGravacao(recebida: RespostaHttp, gravada: RespostaHttp, momento: ValoresDoMomento = {}): Diferenca[] {
  const diferencas: Diferenca[] = []
  if (recebida.status !== gravada.status) diferencas.push({ caminho: 'status', esperado: gravada.status, recebido: recebida.status })
  comparar(gravada.corpo, recebida.corpo, 'corpo', diferencas, momento)
  return diferencas
}

// Percorre os dois valores lado a lado.
function comparar(esperado: unknown, recebido: unknown, caminho: string, diferencas: Diferenca[], momento: ValoresDoMomento) {
  // Texto gravado: igual literal, ou casa com o coringa.
  if (typeof esperado === 'string') {
    if (esperado === recebido || casaComCoringa(esperado, recebido, momento)) return
    diferencas.push({ caminho, esperado, recebido })
    return
  }
  // Listas: mesmo tamanho e mesma ordem.
  if (Array.isArray(esperado)) {
    if (!Array.isArray(recebido) || recebido.length !== esperado.length) {
      diferencas.push({ caminho, esperado, recebido })
      return
    }
    esperado.forEach((item, indice) => comparar(item, recebido[indice], `${caminho}[${indice}]`, diferencas, momento))
    return
  }
  // Objetos: as mesmas chaves nos dois sentidos (campo a mais também quebra o ERP). A ordem não importa.
  if (esperado && typeof esperado === 'object') {
    if (!recebido || typeof recebido !== 'object' || Array.isArray(recebido)) {
      diferencas.push({ caminho, esperado, recebido })
      return
    }
    const objetoRecebido = recebido as Record<string, unknown>
    for (const [chave, valor] of Object.entries(esperado)) {
      if (!(chave in objetoRecebido)) diferencas.push({ caminho: `${caminho}.${chave}`, esperado: valor, recebido: '(ausente)' })
      else comparar(valor, objetoRecebido[chave], `${caminho}.${chave}`, diferencas, momento)
    }
    for (const chave of Object.keys(objetoRecebido))
      if (!(chave in esperado)) diferencas.push({ caminho: `${caminho}.${chave}`, esperado: '(ausente)', recebido: objetoRecebido[chave] })
    return
  }
  // Números, booleanos e null: igual literal (null só casa com null).
  if (esperado !== recebido) diferencas.push({ caminho, esperado, recebido })
}

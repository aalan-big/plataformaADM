// ============================================================================
// Os contadores de numeração em memória (fiscal FIS-07), divididos pelas portas
// em memória que mexem neles: o registro das notas (alocação), o das
// inutilizações (avanço) e a numeração (semear e consultar). No banco de
// verdade, isso é a tabela fiscal.numeracao.
// ============================================================================
import type { Serie } from '../../aplicacao/portas/registro-de-notas'

export type ContadorEmMemoria = { numeroInicial: number; proximoNumero: number; criadaEm: Date; atualizadaEm: Date }

export class ContadoresEmMemoria {
  private readonly porSerie = new Map<string, ContadorEmMemoria>()
  private relogio = Date.parse('2026-12-12T12:00:00Z')

  // A chave da série no mapa: "cnpj|ambiente|modelo|serie".
  private chave(s: Serie): string { return `${s.cnpj}|${s.ambiente}|${s.modelo}|${s.serie}` }
  private agora(): Date { this.relogio += 1000; return new Date(this.relogio) }

  buscar(serie: Serie): ContadorEmMemoria | null {
    const achado = this.porSerie.get(this.chave(serie))
    return achado ? { ...achado } : null
  }

  // Cria (numeroInicial = proximo) ou só muda o próximo número.
  gravar(serie: Serie, proximoNumero: number): ContadorEmMemoria {
    const atual = this.porSerie.get(this.chave(serie))
    const agora = this.agora()
    const novo = atual ? { ...atual, proximoNumero, atualizadaEm: agora } : { numeroInicial: proximoNumero, proximoNumero, criadaEm: agora, atualizadaEm: agora }
    this.porSerie.set(this.chave(serie), novo)
    return { ...novo }
  }
}

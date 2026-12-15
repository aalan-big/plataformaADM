// ============================================================================
// Versões em memória das portas do fiscal, para os testes dos casos de uso.
// Implementam as MESMAS interfaces da infra de verdade, sem rede nem banco.
// ============================================================================
import type { OpcoesDoFiscal } from '../../aplicacao/opcoes-do-fiscal'
import type { ConsultaDoToken, Contexto, IdentidadeDoToken } from '../../aplicacao/portas/consulta-do-token'
import type { Relogio } from '../../aplicacao/portas/relogio'

// Relógio parado numa data escolhida pelo teste. As esperas (FIS-07) não esperam de verdade:
// ficam anotadas em "esperas" (em milissegundos), para o teste contar.
export class RelogioParado implements Relogio {
  esperas: number[] = []
  constructor(public momento = new Date('2026-12-12T12:00:00Z')) {}
  agora(): Date { return new Date(this.momento) }
  async esperar(ms: number): Promise<void> { this.esperas.push(ms) }
}

// Opções do fiscal com tudo ligado e os padrões; cada teste muda o que precisa.
export function opcoesDeTeste(mudar: Partial<OpcoesDoFiscal> = {}): OpcoesDoFiscal {
  return { notabigConfigurada: true, ambientesLiberados: [2], diasDeAviso: 30, anexarRegistro: false, idadeMinimaDaReconciliacaoMinutos: 15, ...mudar }
}

// GET /eu em memória: devolve a identidade guardada ou lança o erro escolhido.
export class ConsultaDoTokenEmMemoria implements ConsultaDoToken {
  chamadas: Contexto[] = [] // para o teste conferir se a porta foi (ou não) chamada
  constructor(public identidade: IdentidadeDoToken, public erro: Error | null = null) {}
  async buscar(contexto: Contexto): Promise<IdentidadeDoToken> {
    this.chamadas.push(contexto)
    if (this.erro) throw this.erro
    return this.identidade
  }
}

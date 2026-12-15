// ============================================================================
// RegistroDeInutilizacoes em memória (fiscal FIS-07 parte b). Implementa a MESMA
// interface da infra, sem banco; o avanço do contador usa os ContadoresEmMemoria.
// ============================================================================
import { randomUUID } from 'node:crypto'
import type {
  FaixaPreparada, MudancasDaInutilizacao, NovaInutilizacao, RegistroDaInutilizacao, RegistroDeInutilizacoes,
} from '../../aplicacao/portas/registro-de-inutilizacoes'
import type { Serie } from '../../aplicacao/portas/registro-de-notas'
import { situacaoAntesDeInutilizar } from '../../dominio/inutilizacao'
import { ContadoresEmMemoria } from './contadores-em-memoria'

// Uma faixa registrada de exemplo (dados fictícios).
export function umaFaixa(mudar: Partial<RegistroDaInutilizacao> = {}): RegistroDaInutilizacao {
  return {
    id: randomUUID(), cnpjEmitente: '11222333000181', uf: 'CE', ambiente: 2, modelo: 55, serie: 1, ano: 2026,
    numeroInicial: 20, numeroFinal: 25, justificativa: 'Numeros pulados por falha no sistema', situacao: 'ENVIANDO',
    codigoSefaz: null, motivo: null, protocolo: null, idDaRequisicao: null,
    criadaEm: new Date('2026-12-12T12:00:00Z'), atualizadaEm: new Date('2026-12-12T12:00:00Z'), ...mudar,
  }
}

export class RegistroDeInutilizacoesEmMemoria implements RegistroDeInutilizacoes {
  linhas: RegistroDaInutilizacao[] = []
  gravacoes = 0
  perderACorrida = false // simula "outra chamada criou a mesma faixa agora" (prepararFaixa → EM_USO)
  constructor(public contadores = new ContadoresEmMemoria()) {}

  async listarDaSerie(s: Serie): Promise<RegistroDaInutilizacao[]> {
    return this.linhas
      .filter(l => l.cnpjEmitente === s.cnpj && l.ambiente === s.ambiente && l.modelo === s.modelo && l.serie === s.serie)
      .map(l => ({ ...l }))
  }

  async prepararFaixa(nova: NovaInutilizacao): Promise<FaixaPreparada> {
    if (this.perderACorrida) return { tipo: 'EM_USO' }
    const mesma = this.linhas.find(l => l.cnpjEmitente === nova.cnpjEmitente && l.ambiente === nova.ambiente && l.modelo === nova.modelo
      && l.serie === nova.serie && l.ano === nova.ano && l.numeroInicial === nova.numeroInicial && l.numeroFinal === nova.numeroFinal)
    let resultado: FaixaPreparada
    if (!mesma) {
      const registro = umaFaixa({ ...nova, situacao: 'ENVIANDO' })
      this.linhas.push(registro)
      this.gravacoes++
      resultado = { tipo: 'CRIADA', registro: { ...registro } }
    } else if (situacaoAntesDeInutilizar(mesma.situacao) === 'ENVIANDO') {
      resultado = { tipo: 'EXISTENTE', registro: await this.atualizar(mesma.id, { situacao: 'ENVIANDO', idDaRequisicao: nova.idDaRequisicao }) }
    } else {
      resultado = { tipo: 'EXISTENTE', registro: { ...mesma } }
    }
    // Ligação com o contador: a faixa passa do próximo número → o contador pula para depois dela.
    const serie = { cnpj: nova.cnpjEmitente, ambiente: nova.ambiente, modelo: nova.modelo, serie: nova.serie }
    const contador = this.contadores.buscar(serie)
    if (contador && nova.numeroFinal >= contador.proximoNumero) this.contadores.gravar(serie, nova.numeroFinal + 1)
    return resultado
  }

  async atualizar(id: string, mudancas: MudancasDaInutilizacao): Promise<RegistroDaInutilizacao> {
    const linha = this.linhas.find(l => l.id === id)
    if (!linha) throw new Error(`faixa ${id} não existe`)
    Object.assign(linha, mudancas)
    this.gravacoes++
    return { ...linha }
  }
}

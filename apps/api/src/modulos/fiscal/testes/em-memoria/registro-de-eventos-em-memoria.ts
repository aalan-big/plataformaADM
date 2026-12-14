// ============================================================================
// RegistroDeEventos em memória (fiscal FIS-05), para os testes dos casos de uso
// e das rotas. Implementa a MESMA interface da infra, sem banco.
// ============================================================================
import { randomUUID } from 'node:crypto'
import type { MudancasDoEvento, NovoEvento, RegistroDeEventos, RegistroDoEvento } from '../../aplicacao/portas/registro-de-eventos'

// Um registro de evento de exemplo (dados fictícios).
export function umRegistroDeEvento(mudar: Partial<RegistroDoEvento> = {}): RegistroDoEvento {
  return {
    id: randomUUID(), notaId: null, cnpjEmitente: '11222333000181', ref: 'teste-0001', tipo: 'CANCELAMENTO', ordem: 1, sequencia: null,
    situacao: 'ENVIANDO', hashDoTexto: 'a'.repeat(64), codigoSefaz: null, motivo: null, protocolo: null, idDaRequisicao: null,
    criadoEm: new Date('2026-12-12T12:00:00Z'), atualizadoEm: new Date('2026-12-12T12:00:00Z'), ...mudar,
  }
}

export class RegistroDeEventosEmMemoria implements RegistroDeEventos {
  linhas: RegistroDoEvento[] = []
  gravacoes = 0 //            quantas vezes algo foi criado ou atualizado
  perderACorrida = false //   simula "outra chamada criou o mesmo evento agora" (criarEnviando → null)
  private relogio = Date.parse('2026-12-12T12:00:00Z')

  // Um relógio que anda 1 segundo a cada gravação: o atualizadoEm sempre muda.
  private agora(): Date { this.relogio += 1000; return new Date(this.relogio) }

  async buscarCancelamento({ cnpj, ref }: { cnpj: string; ref: string }): Promise<RegistroDoEvento | null> {
    const achado = this.linhas.find(l => l.cnpjEmitente === cnpj && l.ref === ref && l.tipo === 'CANCELAMENTO' && l.ordem === 1)
    return achado ? { ...achado } : null // cópia: quem chama não mexe na "tabela" sem gravar
  }

  async listarCartas({ cnpj, ref }: { cnpj: string; ref: string }): Promise<RegistroDoEvento[]> {
    return this.linhas
      .filter(l => l.cnpjEmitente === cnpj && l.ref === ref && l.tipo === 'CARTA_DE_CORRECAO')
      .sort((a, b) => b.ordem - a.ordem) // da maior ordem para a menor
      .map(l => ({ ...l }))
  }

  async criarEnviando(novo: NovoEvento & { ordem: number }): Promise<RegistroDoEvento | null> {
    const repetido = this.linhas.some(l => l.cnpjEmitente === novo.cnpjEmitente && l.ref === novo.ref && l.tipo === novo.tipo && l.ordem === novo.ordem)
    if (this.perderACorrida || repetido) return null
    const agora = this.agora()
    const evento = umRegistroDeEvento({ ...novo, situacao: 'ENVIANDO', criadoEm: agora, atualizadoEm: agora })
    this.linhas.push(evento)
    this.gravacoes++
    return { ...evento }
  }

  async atualizar(id: string, mudancas: MudancasDoEvento): Promise<RegistroDoEvento> {
    const linha = this.linhas.find(l => l.id === id)
    if (!linha) throw new Error(`evento ${id} não existe`)
    Object.assign(linha, mudancas, { atualizadoEm: this.agora() })
    this.gravacoes++
    return { ...linha }
  }
}

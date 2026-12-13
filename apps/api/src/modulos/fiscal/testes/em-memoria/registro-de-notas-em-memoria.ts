// ============================================================================
// RegistroDeNotas e Diario em memória (fiscal FIS-04), para os testes dos
// casos de uso. Implementam as MESMAS interfaces da infra, sem banco.
// ============================================================================
import { randomUUID } from 'node:crypto'
import type { Diario } from '../../aplicacao/portas/diario'
import type {
  FiltroDePendentes, MudancasDoRegistro, NovoRegistro, RegistroDaNota, RegistroDeNotas,
} from '../../aplicacao/portas/registro-de-notas'

// Um registro de exemplo (dados fictícios).
export function umRegistro(mudar: Partial<RegistroDaNota> = {}): RegistroDaNota {
  return {
    id: randomUUID(), cnpjEmitente: '11222333000181', modelo: 55, ambiente: 2, ref: 'teste-0001', serie: 1, numero: 1,
    situacao: 'ENVIANDO', chave: null, protocolo: null, codigoSefaz: null, motivo: null, idDaRequisicao: null,
    criadaEm: new Date('2026-12-12T12:00:00Z'), atualizadaEm: new Date('2026-12-12T12:00:00Z'), ...mudar,
  }
}

export class RegistroDeNotasEmMemoria implements RegistroDeNotas {
  linhas: RegistroDaNota[] = []
  gravacoes = 0 //                   quantas vezes algo foi criado ou atualizado
  perderACorrida = false //          simula "outra chamada criou a mesma ref agora" (criarEnviando → null)
  private relogio = Date.parse('2026-12-12T12:00:00Z')

  // Um relógio que anda 1 segundo a cada gravação: o atualizadaEm sempre muda.
  private agora(): Date { this.relogio += 1000; return new Date(this.relogio) }

  async buscar({ cnpj, ref }: { cnpj: string; ref: string }): Promise<RegistroDaNota | null> {
    const achado = this.linhas.find(linha => linha.cnpjEmitente === cnpj && linha.ref === ref)
    return achado ? { ...achado } : null // cópia: quem chama não mexe na "tabela" sem gravar
  }

  async criarEnviando(novo: NovoRegistro): Promise<RegistroDaNota | null> {
    if (this.perderACorrida || this.linhas.some(l => l.cnpjEmitente === novo.cnpjEmitente && l.ref === novo.ref)) return null
    const agora = this.agora()
    const registro = umRegistro({ ...novo, situacao: 'ENVIANDO', criadaEm: agora, atualizadaEm: agora })
    this.linhas.push(registro)
    this.gravacoes++
    return { ...registro }
  }

  async atualizar(id: string, mudancas: MudancasDoRegistro): Promise<RegistroDaNota> {
    const linha = this.linhas.find(l => l.id === id)
    if (!linha) throw new Error(`registro ${id} não existe`)
    Object.assign(linha, mudancas, { atualizadaEm: this.agora() })
    this.gravacoes++
    return { ...linha }
  }

  // ── FIS-07 §6.3 ──

  // Simula "outra gravação chegou antes": cada função da lista roda UMA vez, logo antes de uma
  // gravação condicional, e pode mudar a linha (ex.: outra chamada gravou AUTORIZADA).
  antesDaGravacaoCondicional: ((linha: RegistroDaNota) => void)[] = []

  async buscarPorId(id: string): Promise<RegistroDaNota | null> {
    const achado = this.linhas.find(l => l.id === id)
    return achado ? { ...achado } : null
  }

  async listarPendentes({ situacoes, atualizadaAntesDe, limite }: FiltroDePendentes): Promise<RegistroDaNota[]> {
    return this.linhas
      .filter(l => situacoes.includes(l.situacao) && l.atualizadaEm.getTime() < atualizadaAntesDe.getTime())
      .sort((a, b) => a.atualizadaEm.getTime() - b.atualizadaEm.getTime()) // as mais antigas primeiro
      .slice(0, limite)
      .map(l => ({ ...l }))
  }

  async atualizarSeNaoMudou(id: string, lidoEm: Date, mudancas: MudancasDoRegistro): Promise<RegistroDaNota | null> {
    const linha = this.linhas.find(l => l.id === id)
    if (!linha) return null
    const outraGravacao = this.antesDaGravacaoCondicional.shift()
    if (outraGravacao) {
      outraGravacao(linha) // "outra chamada" grava antes desta: a versão muda
      linha.atualizadaEm = this.agora()
    }
    if (linha.atualizadaEm.getTime() !== lidoEm.getTime()) return null // mudou desde a leitura: não grava
    return this.atualizar(id, mudancas)
  }
}

export class DiarioEmMemoria implements Diario {
  infos: { mensagem: string; dados: Record<string, unknown> }[] = []
  avisos: { mensagem: string; dados: Record<string, unknown> }[] = []
  erros: { mensagem: string; dados: Record<string, unknown> }[] = []
  info(mensagem: string, dados: Record<string, unknown> = {}) { this.infos.push({ mensagem, dados }) }
  aviso(mensagem: string, dados: Record<string, unknown> = {}) { this.avisos.push({ mensagem, dados }) }
  erro(mensagem: string, dados: Record<string, unknown> = {}) { this.erros.push({ mensagem, dados }) }
}

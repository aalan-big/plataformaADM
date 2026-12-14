// ============================================================================
// Portas da ponte das rotas antigas em memória (fiscal FIS-13), para os testes dos casos de uso.
// Implementam as MESMAS interfaces da infra de verdade, sem banco.
// ============================================================================
import type { AssinaturaDaNota, AssinaturasDasNotas } from '../../aplicacao/portas/assinaturas-das-notas'
import type { FichaDaLoja, FichaFiscal, NovaFicha } from '../../aplicacao/portas/ficha-fiscal'
import type { IdempotenciaDoErp, RespostaGravada } from '../../aplicacao/portas/idempotencia-do-erp'

export class IdempotenciaEmMemoria implements IdempotenciaDoErp {
  linhas: RespostaGravada[] = []
  async buscar(licencaId: string, chave: string) { return this.linhas.find(l => l.licencaId === licencaId && l.chave === chave) ?? null }
  async gravar(resposta: RespostaGravada) {
    // A primeira a gravar vence. Sem "await" entre conferir e gravar: no banco de verdade quem garante isto é a chave única.
    const existente = this.linhas.find(l => l.licencaId === resposta.licencaId && l.chave === resposta.chave)
    if (existente) return existente
    this.linhas.push(resposta)
    return resposta
  }
}

export class AssinaturasEmMemoria implements AssinaturasDasNotas {
  linhas: AssinaturaDaNota[] = []
  async buscarRecente(f: { licencaId: string; assinatura: string; ambiente: number; refDiferenteDe: string; desde: Date }) {
    return this.linhas.find(l => l.licencaId === f.licencaId && l.assinatura === f.assinatura && l.ambiente === f.ambiente && l.ref !== f.refDiferenteDe && l.criadaEm >= f.desde) ?? null
  }
  async gravar(a: AssinaturaDaNota) { this.linhas.push(a) }
}

export function umaFicha(mudar: Partial<FichaDaLoja> = {}): FichaDaLoja {
  return {
    clienteId: 'cli-1', cnpj: '11222333000181', razaoSocial: 'EMPRESA EXEMPLO LTDA', inscricaoEstadual: '0012345678', ambiente: 2,
    certificadoStatus: 'ATIVO', certificadoVenceEm: new Date('2027-03-01T00:00:00Z'), cscConfigurado: false, ...mudar,
  }
}

export class FichaFiscalEmMemoria implements FichaFiscal {
  gravacoes: string[] = [] // o que foi gravado, para o teste conferir que só o permitido foi tocado
  constructor(public fichas = new Map<string, FichaDaLoja>(), public cnpjsDeOutros = new Set<string>()) {}
  async porLicenca(licencaId: string) { return this.fichas.get(licencaId) ?? null }
  async atualizarCertificado(clienteId: string, c: { status: 'ATIVO'; venceEm: Date | null }) {
    this.gravacoes.push(`certificado:${clienteId}:${c.status}:${c.venceEm?.toISOString() ?? 'null'}`)
    for (const f of this.fichas.values()) if (f.clienteId === clienteId) { f.certificadoStatus = c.status; f.certificadoVenceEm = c.venceEm }
  }
  async criar(n: NovaFicha) {
    if (this.cnpjsDeOutros.has(n.cnpj)) return 'CNPJ_DE_OUTRO_CLIENTE' as const
    this.gravacoes.push(`criar:${n.licencaId}:${n.cnpj}`)
    this.fichas.set(n.licencaId, umaFicha({ clienteId: `cli-de-${n.licencaId}`, cnpj: n.cnpj, razaoSocial: n.razaoSocial, inscricaoEstadual: n.inscricaoEstadual, ambiente: 1, certificadoStatus: 'AUSENTE', certificadoVenceEm: null }))
    return 'CRIADA' as const
  }
}

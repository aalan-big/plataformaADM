// Versões em memória das outras portas do backup, para os testes dos casos de uso.
import type { LicencaNoPainel, SituacaoDaLicenca } from '../../dominio/tipos'
import type { LicencasDoBackup } from '../../aplicacao/portas/licencas-do-backup'
import type { ArmazenamentoNaNuvem, UrlAssinada } from '../../aplicacao/portas/armazenamento-na-nuvem'
import type { EntradaDeAuditoria, RegistroDeAuditoria } from '../../aplicacao/portas/registro-de-auditoria'
import type { Relogio } from '../../aplicacao/portas/relogio'
import type { Diario } from '../../aplicacao/portas/diario'

export class LicencasEmMemoria implements LicencasDoBackup {
  constructor(
    public licencas: SituacaoDaLicenca[] = [],
    public revogados: { licencaId: string; hwid: string }[] = [],
    public noPainel: LicencaNoPainel[] = [],
  ) {}

  async porId(licencaId: string) {
    const l = this.licencas.find(x => x.id === licencaId)
    return l ? { ...l } : null
  }

  async hwidRevogado(licencaId: string, hwid: string) {
    return this.revogados.some(r => r.licencaId === licencaId && r.hwid === hwid)
  }

  // Sem "await" entre conferir e gravar: em JavaScript isso roda inteiro de uma vez,
  // então duas chamadas simultâneas não gravam as duas (como o UPDATE condicional do SQL).
  async assumirServidorSeVazio(licencaId: string, hwid: string) {
    const l = this.licencas.find(x => x.id === licencaId)
    if (!l) return null
    if (!l.hwidServidor) l.hwidServidor = hwid
    return l.hwidServidor
  }

  async paraOPainel() {
    return this.noPainel
  }

  async todosOsIds() {
    return this.licencas.map(l => l.id)
  }

  async statusDe(ids: string[]) {
    return new Map(this.licencas.filter(l => ids.includes(l.id)).map(l => [l.id, l.status]))
  }
}

// O bucket: um mapa "chave → tamanho". Registra as URLs geradas e as remoções.
export class ArmazenamentoEmMemoria implements ArmazenamentoNaNuvem {
  configurado = true
  // Se definido, a próxima assinatura de URL lança este erro (simula credencial vencida).
  falharAoAssinar: Error | null = null
  urlsDeDownload: { chave: string; nomeArquivo?: string }[] = []
  chamadasDeRemocao = 0

  constructor(
    public objetos = new Map<string, number>(),
    private readonly agora: () => Date = () => new Date('2026-12-01T12:00:00Z'),
  ) {}

  async gerarUrlDeEnvio(dados: { chave: string; tamanhoBytes: number }): Promise<UrlAssinada> {
    if (this.falharAoAssinar) throw this.falharAoAssinar
    return { url: `https://bucket.example.com/${dados.chave}?put`, expiraEm: new Date(this.agora().getTime() + 30 * 60_000) }
  }

  async gerarUrlDeDownload(chave: string, nomeArquivo?: string): Promise<UrlAssinada> {
    this.urlsDeDownload.push({ chave, nomeArquivo })
    // Cada URL "vence" 1 segundo depois da anterior, para o teste do menor prazo.
    const expiraEm = new Date(this.agora().getTime() + 5 * 60_000 + this.urlsDeDownload.length * 1000)
    return { url: `https://bucket.example.com/${chave}?get`, expiraEm }
  }

  async conferirObjeto(chave: string) {
    const tamanho = this.objetos.get(chave)
    return tamanho === undefined ? null : { tamanhoBytes: tamanho }
  }

  async listarPastas(prefixo: string) {
    const pastas = new Set<string>()
    for (const chave of this.objetos.keys())
      if (chave.startsWith(prefixo)) {
        const resto = chave.slice(prefixo.length)
        if (resto.includes('/')) pastas.add(resto.split('/')[0]!)
      }
    return [...pastas]
  }

  async removerChaves(chaves: string[]) {
    this.chamadasDeRemocao++
    for (const c of chaves) this.objetos.delete(c)
    return chaves.length
  }

  async removerPrefixo(prefixo: string, opcoes: { simular?: boolean }) {
    const chaves = [...this.objetos.keys()].filter(c => c.startsWith(prefixo))
    if (!opcoes.simular) {
      this.chamadasDeRemocao++
      for (const c of chaves) this.objetos.delete(c)
    }
    return chaves.length
  }
}

export class AuditoriaEmMemoria implements RegistroDeAuditoria {
  entradas: EntradaDeAuditoria[] = []
  async registrar(entrada: EntradaDeAuditoria) {
    this.entradas.push(entrada)
  }
}

// Um relógio parado: sempre a mesma hora (o teste pode mudar "momento").
export class RelogioParado implements Relogio {
  constructor(public momento = new Date('2026-12-01T12:00:00Z')) {}
  agora() {
    return new Date(this.momento)
  }
}

// Guarda as linhas do diário para o teste conferir.
export class DiarioEmMemoria implements Diario {
  linhas: { nivel: 'info' | 'aviso' | 'erro'; mensagem: string }[] = []
  info(mensagem: string) { this.linhas.push({ nivel: 'info', mensagem }) }
  aviso(mensagem: string) { this.linhas.push({ nivel: 'aviso', mensagem }) }
  erro(mensagem: string) { this.linhas.push({ nivel: 'erro', mensagem }) }
  // Atalho: o texto de todas as linhas juntas, para procurar com toContain.
  get texto() {
    return this.linhas.map(l => `[${l.nivel}] ${l.mensagem}`).join('\n')
  }
}

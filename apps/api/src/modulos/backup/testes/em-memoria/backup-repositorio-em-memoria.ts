// Versão em memória do BackupRepositorio: uma lista no lugar da tabela.
// Cada método faz o MESMO filtro e a MESMA ordem que o SQL da SPEC-03 (e o legado),
// por isso ela também serve de documentação do contrato da porta.
import { randomUUID } from 'node:crypto'
import type { RegistroDeBackup } from '../../dominio/tipos'
import type { BackupRepositorio, CicloSuperado, NovoRegistro } from '../../aplicacao/portas/backup-repositorio'

// Ordena do mais novo para o mais velho pela data de emissão.
const maisNovoPrimeiro = (a: RegistroDeBackup, b: RegistroDeBackup) => b.emitidoEm.getTime() - a.emitidoEm.getTime()

export class BackupRepositorioEmMemoria implements BackupRepositorio {
  // "linhas" é público para o teste poder olhar o que ficou gravado.
  constructor(public linhas: RegistroDeBackup[] = []) {}

  async criar(dados: NovoRegistro): Promise<RegistroDeBackup> {
    const registro: RegistroDeBackup = {
      ...dados, id: randomUUID(), status: 'EMITIDO', tamanhoRealBytes: null, erroMensagem: null, confirmadoEm: null,
    }
    this.linhas.push(registro)
    return { ...registro } // devolve uma cópia, como um banco devolveria
  }

  async porId(id: string) {
    const linha = this.linhas.find(l => l.id === id)
    return linha ? { ...linha } : null
  }

  async marcarConfirmado(id: string, tamanhoRealBytes: number, quando: Date) {
    for (const l of this.linhas) if (l.id === id) Object.assign(l, { status: 'CONFIRMADO', tamanhoRealBytes, confirmadoEm: quando })
  }

  async marcarFalhou(id: string, mensagem: string) {
    for (const l of this.linhas) if (l.id === id) Object.assign(l, { status: 'FALHOU', erroMensagem: mensagem })
  }

  async contarEnviosDesde(licencaId: string, inicio: Date) {
    return this.linhas.filter(l => l.licencaId === licencaId && l.emitidoEm >= inicio && l.status !== 'FALHOU').length
  }

  async ultimoConfirmado(licencaId: string) {
    return this.linhas.filter(l => l.licencaId === licencaId && l.status === 'CONFIRMADO').sort(maisNovoPrimeiro)[0] ?? null
  }

  async ultimoFullConfirmadoOuRemovido(licencaId: string) {
    return (
      this.linhas
        .filter(l => l.licencaId === licencaId && l.tipo === 'FULL' && (l.status === 'CONFIRMADO' || l.status === 'REMOVIDO'))
        .sort(maisNovoPrimeiro)[0] ?? null
    )
  }

  async fullConfirmadoDoCiclo(licencaId: string, ciclo: string) {
    return (
      this.linhas
        .filter(l => l.licencaId === licencaId && l.ciclo === ciclo && l.tipo === 'FULL' && l.status === 'CONFIRMADO')
        .sort(maisNovoPrimeiro)[0] ?? null
    )
  }

  async correnteDoCiclo(licencaId: string, ciclo: string) {
    return this.linhas
      .filter(l => l.licencaId === licencaId && l.ciclo === ciclo && l.status === 'CONFIRMADO')
      .sort((a, b) => a.sequencia - b.sequencia)
  }

  async envioPendenteDesde(licencaId: string, desde: Date) {
    return this.linhas.filter(l => l.licencaId === licencaId && l.status === 'EMITIDO' && l.emitidoEm >= desde).sort(maisNovoPrimeiro)[0] ?? null
  }

  async proximaSequencia(licencaId: string, ciclo: string) {
    const sequencias = this.linhas.filter(l => l.licencaId === licencaId && l.ciclo === ciclo && l.status !== 'FALHOU').map(l => l.sequencia)
    // Sem nenhuma linha, Math.max de nada seria -Infinity; por isso o -1 de partida.
    return Math.max(-1, ...sequencias) + 1
  }

  async recentes(licencaId: string, limite: number) {
    return this.linhas.filter(l => l.licencaId === licencaId).sort(maisNovoPrimeiro).slice(0, limite)
  }

  async paraOPainel(falhasDesde: Date) {
    // O full confirmado mais novo de cada licença.
    const fulls = new Map<string, RegistroDeBackup>()
    for (const l of this.linhas.filter(l => l.tipo === 'FULL' && l.status === 'CONFIRMADO').sort(maisNovoPrimeiro))
      if (!fulls.has(l.licencaId)) fulls.set(l.licencaId, l)
    // Os fragmentos confirmados, ciclo mais novo primeiro e, dentro do ciclo, por sequência.
    const fragmentos = this.linhas
      .filter(l => l.tipo === 'FRAGMENTO' && l.status === 'CONFIRMADO')
      .sort((a, b) => b.ciclo.localeCompare(a.ciclo) || a.sequencia - b.sequencia)
    // Quantas falhas cada licença teve desde a data.
    const falhasPorLicenca = new Map<string, number>()
    for (const l of this.linhas.filter(l => l.status === 'FALHOU' && l.emitidoEm >= falhasDesde))
      falhasPorLicenca.set(l.licencaId, (falhasPorLicenca.get(l.licencaId) ?? 0) + 1)
    return { fulls: [...fulls.values()], fragmentos, falhasPorLicenca }
  }

  async pendentesEmitidosAntesDe(limite: Date) {
    return this.linhas.filter(l => l.status === 'EMITIDO' && l.emitidoEm < limite)
  }

  async confirmadosParaVerificar() {
    return this.linhas
      .filter(l => l.status === 'CONFIRMADO')
      .sort((a, b) => a.licencaId.localeCompare(b.licencaId) || a.ciclo.localeCompare(b.ciclo) || a.sequencia - b.sequencia)
  }

  async ciclosSuperados(manter: number): Promise<CicloSuperado[]> {
    const confirmados = this.linhas.filter(l => l.status === 'CONFIRMADO')
    // Para cada licença, o ciclo MAIS NOVO que tem full confirmado.
    const cicloDoFullMaisNovo = new Map<string, string>()
    for (const l of confirmados.filter(l => l.tipo === 'FULL')) {
      const atual = cicloDoFullMaisNovo.get(l.licencaId)
      if (!atual || l.ciclo > atual) cicloDoFullMaisNovo.set(l.licencaId, l.ciclo)
    }
    const superados: CicloSuperado[] = []
    for (const [licencaId, cicloDoFull] of cicloDoFullMaisNovo) {
      // Ciclos distintos mais antigos que o do full, do mais novo para o mais velho.
      const antigos = [...new Set(confirmados.filter(l => l.licencaId === licencaId && l.ciclo < cicloDoFull).map(l => l.ciclo))].sort().reverse()
      // Os "manter" mais novos ficam; o resto sai.
      for (const ciclo of antigos.slice(manter)) {
        const linhas = confirmados.filter(l => l.licencaId === licencaId && l.ciclo === ciclo)
        superados.push({ licencaId, ciclo, ids: linhas.map(l => l.id), chaves: linhas.map(l => l.chave) })
      }
    }
    return superados
  }

  async marcarRemovidos(ids: string[]) {
    for (const l of this.linhas) if (ids.includes(l.id)) l.status = 'REMOVIDO'
  }

  async ultimoConfirmadoAntesDe(limite: Date) {
    const porLicenca = new Map<string, { licencaId: string; clienteId: string; emitidoEm: Date }>()
    for (const l of this.linhas.filter(l => l.status === 'CONFIRMADO' && l.emitidoEm < limite).sort(maisNovoPrimeiro))
      if (!porLicenca.has(l.licencaId)) porLicenca.set(l.licencaId, { licencaId: l.licencaId, clienteId: l.clienteId, emitidoEm: l.emitidoEm })
    return [...porLicenca.values()]
  }

  async apagarDaLicenca(licencaId: string) {
    this.linhas = this.linhas.filter(l => l.licencaId !== licencaId)
  }

  async contarEventosAntesDe(limite: Date) {
    return this.linhas.filter(l => l.emitidoEm < limite).length
  }

  async podarEventosAntesDe(limite: Date) {
    const antes = this.linhas.length
    this.linhas = this.linhas.filter(l => l.emitidoEm >= limite)
    return antes - this.linhas.length
  }
}

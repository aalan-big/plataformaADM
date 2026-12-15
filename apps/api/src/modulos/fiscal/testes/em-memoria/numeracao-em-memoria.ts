// ============================================================================
// A porta Numeracao em memória (fiscal FIS-07 parte a). Usa os MESMOS
// ContadoresEmMemoria do registro das notas e as linhas dele e das faixas
// para listar os números sem nota, com a regra do domínio.
// ============================================================================
import type { ContadorDaSerie, Numeracao, NumeroParaInutilizar, ResultadoDaSemente } from '../../aplicacao/portas/numeracao'
import type { Serie } from '../../aplicacao/portas/registro-de-notas'
import { CODIGOS_QUE_QUEIMAM_O_NUMERO } from '../../dominio/erros'
import { SITUACOES_DE_NOTA_VIVA } from '../../dominio/inutilizacao'
import { numerosSemNota } from '../../dominio/numeracao'
import type { RegistroDeInutilizacoesEmMemoria } from './registro-de-inutilizacoes-em-memoria'
import type { RegistroDeNotasEmMemoria } from './registro-de-notas-em-memoria'

export class NumeracaoEmMemoria implements Numeracao {
  constructor(private readonly notas: RegistroDeNotasEmMemoria, private readonly faixas: RegistroDeInutilizacoesEmMemoria) {}

  private paraContador(s: Serie): ContadorDaSerie | null {
    const c = this.notas.contadores.buscar(s)
    return c ? { cnpjEmitente: s.cnpj, ambiente: s.ambiente, modelo: s.modelo, serie: s.serie, numeroInicial: c.numeroInicial, proximoNumero: c.proximoNumero, atualizadaEm: c.atualizadaEm } : null
  }

  async buscar(serie: Serie): Promise<ContadorDaSerie | null> { return this.paraContador(serie) }

  async semear(serie: Serie, proximoNumero: number): Promise<ResultadoDaSemente> {
    const atual = this.notas.contadores.buscar(serie)
    if (atual && proximoNumero < atual.proximoNumero) return { tipo: 'NAO_VOLTA', atual: atual.proximoNumero }
    this.notas.contadores.gravar(serie, proximoNumero)
    const tipo = atual === null ? 'CRIADO' : proximoNumero === atual.proximoNumero ? 'IGUAL' : 'AVANCADO'
    return { tipo, contador: this.paraContador(serie) as ContadorDaSerie }
  }

  async numerosParaInutilizar(c: ContadorDaSerie, limite: number): Promise<NumeroParaInutilizar[]> {
    const daSerie = (l: { cnpjEmitente: string; ambiente: number; modelo: number; serie: number }) =>
      l.cnpjEmitente === c.cnpjEmitente && l.ambiente === c.ambiente && l.modelo === c.modelo && l.serie === c.serie
    const vivas: readonly string[] = SITUACOES_DE_NOTA_VIVA
    const notas = this.notas.linhas.filter(daSerie)
    const ocupados = [
      ...notas.filter(n => vivas.includes(n.situacao) || (n.situacao === 'REJEITADA' && CODIGOS_QUE_QUEIMAM_O_NUMERO.includes(n.codigoSefaz ?? '')))
        .map(n => ({ inicio: n.numero, fim: n.numero })),
      ...this.faixas.linhas.filter(f => daSerie(f) && (f.situacao === 'ENVIANDO' || f.situacao === 'INUTILIZADA'))
        .map(f => ({ inicio: f.numeroInicial, fim: f.numeroFinal })),
    ]
    return numerosSemNota(c, ocupados, limite).map(numero => {
      const doNumero = notas.filter(n => n.numero === numero).sort((a, b) => b.atualizadaEm.getTime() - a.atualizadaEm.getTime())
      const rejeitada = doNumero.find(n => n.situacao === 'REJEITADA')
      if (rejeitada) return { numero, situacao: 'REJEITADA', ref: rejeitada.ref }
      const recusada = doNumero.find(n => n.situacao === 'RECUSADA')
      return recusada ? { numero, situacao: 'RECUSADA', ref: recusada.ref } : { numero, situacao: 'SEM_REGISTRO', ref: null }
    })
  }
}

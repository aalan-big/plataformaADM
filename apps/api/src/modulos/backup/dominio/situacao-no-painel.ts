// ============================================================================
// A situação de cada licença na tela de backups do painel (legado
// features/backup/backup.service.ts, visaoGeral).
//
// A pergunta da tela não é "quem fez backup", é "quem DEVERIA estar fazendo e
// não está". Por isso licenças sem backup aparecem, e aparecem primeiro.
// ============================================================================
import { HORAS_ATE_ATRASADO } from './constantes'
import { prefixoDaLicenca } from './chave-no-bucket'
import type { LicencaNoPainel, RegistroDeBackup } from './tipos'

export type Situacao = 'EM_DIA' | 'ATRASADO' | 'NUNCA' | 'NAO_ELEGIVEL'

// Um fragmento na lista da corrente.
interface Elo {
  sequencia: number
  bytes: number
  geradoEm: Date
}

// Os fragmentos do ciclo do full que está na nuvem, somados e listados.
export interface CorrenteNoPainel {
  elos: number
  bytes: number
  ultimaSequencia: number
  lista: Elo[]
}

// Uma linha da tela (mesmos campos e na mesma ordem do legado).
export interface ItemDoPainel {
  licencaId: string
  clienteId: string
  nomeCliente: string
  email: string
  plano: string | null
  statusLicenca: string
  isTrial: boolean
  nomeDispositivo: string | null
  elegivel: boolean
  situacao: Situacao
  horasDesdeUltimo: number | null
  falhas7Dias: number
  prefixo: string
  ciclo: string | null
  full: { tamanhoBytes: number; geradoEm: Date; hwid: string | null; chave: string } | null
  corrente: CorrenteNoPainel
}

// Monta a linha de uma licença.
// "fragmentos" = os fragmentos confirmados DESTA licença, já em ordem (ciclo desc, sequência asc).
export function itemDoPainel(dados: {
  licenca: LicencaNoPainel
  full: RegistroDeBackup | null
  fragmentos: RegistroDeBackup[]
  falhas7Dias: number
  agora: Date
}): ItemDoPainel {
  const { licenca: l, full, agora } = dados

  // Só os fragmentos do ciclo do full que está na nuvem contam: os de ciclos antigos
  // já foram apagados pela rotação, e somá-los mostraria bytes que não existem.
  let corrente: CorrenteNoPainel | null = null
  for (const f of dados.fragmentos) {
    if (f.ciclo !== full?.ciclo) continue
    corrente ??= { elos: 0, bytes: 0, ultimaSequencia: 0, lista: [] } // "??=" = cria só se ainda não existe
    const bytes = f.tamanhoRealBytes ?? f.tamanhoBytes
    corrente.elos += 1
    corrente.bytes += bytes
    corrente.lista.push({ sequencia: f.sequencia, bytes, geradoEm: f.confirmadoEm ?? f.emitidoEm })
    corrente.ultimaSequencia = Math.max(corrente.ultimaSequencia, f.sequencia)
  }

  // Elegível pela mesma régua do gate do ERP: ativa, paga e não vencida.
  // Sem isso, todo trial e toda licença vencida apareceriam como "atrasados".
  const elegivel = l.status === 'ATIVA' && !l.isTrial && (!l.dataVencimento || l.dataVencimento.getTime() > agora.getTime())

  // O que importa é o ÚLTIMO elo (o fragmento mais novo); sem fragmento, o full.
  const ultimoElo = corrente?.lista.reduce((a, b) => (b.geradoEm > a.geradoEm ? b : a))
  const referencia = ultimoElo?.geradoEm ?? (full ? (full.confirmadoEm ?? full.emitidoEm) : null)
  const horasDesde = referencia ? (agora.getTime() - referencia.getTime()) / 3_600_000 : null

  const situacao: Situacao =
    !elegivel ? 'NAO_ELEGIVEL'
    : horasDesde === null ? 'NUNCA'
    : horasDesde > HORAS_ATE_ATRASADO ? 'ATRASADO'
    : 'EM_DIA'

  return {
    licencaId: l.id,
    clienteId: l.clienteId,
    nomeCliente: l.nomeCliente,
    email: l.email,
    plano: l.plano,
    statusLicenca: l.status,
    isTrial: l.isTrial,
    nomeDispositivo: l.nomeDispositivo,
    elegivel,
    situacao,
    horasDesdeUltimo: horasDesde === null ? null : Math.floor(horasDesde),
    falhas7Dias: dados.falhas7Dias,
    prefixo: prefixoDaLicenca(l.clienteId, l.id),
    ciclo: full?.ciclo ?? null,
    full: full
      ? { tamanhoBytes: full.tamanhoRealBytes ?? full.tamanhoBytes, geradoEm: full.confirmadoEm ?? full.emitidoEm, hwid: full.hwid, chave: full.chave }
      : null,
    corrente: corrente ?? { elos: 0, bytes: 0, ultimaSequencia: 0, lista: [] },
  }
}

// Quem precisa de atenção primeiro; dentro do mesmo grupo, o mais parado no topo.
const PESO: Record<Situacao, number> = { NUNCA: 0, ATRASADO: 1, EM_DIA: 2, NAO_ELEGIVEL: 3 }

export function ordenarPorAtencao(itens: ItemDoPainel[]): ItemDoPainel[] {
  // [...itens] copia a lista para não mexer na original.
  return [...itens].sort((a, b) => PESO[a.situacao] - PESO[b.situacao] || (b.horasDesdeUltimo ?? 0) - (a.horasDesdeUltimo ?? 0))
}

// Os números do topo da tela.
export function resumirPainel(itens: ItemDoPainel[]) {
  return {
    elegiveis: itens.filter(i => i.elegivel).length,
    emDia: itens.filter(i => i.situacao === 'EM_DIA').length,
    atrasados: itens.filter(i => i.situacao === 'ATRASADO').length,
    nunca: itens.filter(i => i.situacao === 'NUNCA').length,
    bytesTotal: itens.reduce((soma, i) => soma + (i.full?.tamanhoBytes ?? 0) + i.corrente.bytes, 0),
    horasAteAtrasado: HORAS_ATE_ATRASADO,
  }
}

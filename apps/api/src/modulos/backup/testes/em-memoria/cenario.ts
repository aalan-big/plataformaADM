// Monta todas as portas em memória e os casos de uso de uma vez, para cada teste
// começar com um "mundo" limpo: cenario({ licencas: [...], registros: [...] }).
import type { LicencaNoPainel, RegistroDeBackup, SituacaoDaLicenca } from '../../dominio/tipos'
import { BaixarPeloSuporte } from '../../aplicacao/baixar-pelo-suporte'
import { ConferirMaquina } from '../../aplicacao/conferir-maquina'
import { ConfirmarEnvio } from '../../aplicacao/confirmar-envio'
import { ConsultarStatus } from '../../aplicacao/consultar-status'
import { ListarEventos } from '../../aplicacao/listar-eventos'
import { MontarPainel } from '../../aplicacao/montar-painel'
import { SolicitarEnvio } from '../../aplicacao/solicitar-envio'
import { SolicitarRestauracao } from '../../aplicacao/solicitar-restauracao'
import { BackupRepositorioEmMemoria } from './backup-repositorio-em-memoria'
import { umaLicenca } from './fabricas'
import { ArmazenamentoEmMemoria, AuditoriaEmMemoria, DiarioEmMemoria, LicencasEmMemoria, RelogioParado } from './outras-portas-em-memoria'

export function cenario(dados: {
  licencas?: SituacaoDaLicenca[]
  registros?: RegistroDeBackup[]
  objetos?: [string, number][] //       arquivos no bucket: [chave, tamanho]
  revogados?: { licencaId: string; hwid: string }[]
  noPainel?: LicencaNoPainel[]
  agora?: Date
} = {}) {
  const relogio = new RelogioParado(dados.agora)
  const licencas = new LicencasEmMemoria(dados.licencas ?? [umaLicenca()], dados.revogados ?? [], dados.noPainel ?? [])
  const repositorio = new BackupRepositorioEmMemoria(dados.registros ?? [])
  const armazenamento = new ArmazenamentoEmMemoria(new Map(dados.objetos ?? []), () => relogio.agora())
  const auditoria = new AuditoriaEmMemoria()
  const diario = new DiarioEmMemoria()
  const opcoes = { limiteDiario: 4 }

  return {
    relogio, licencas, repositorio, armazenamento, auditoria, diario,
    conferirMaquina: new ConferirMaquina(licencas),
    consultarStatus: new ConsultarStatus(licencas, repositorio, relogio, opcoes),
    solicitarEnvio: new SolicitarEnvio(licencas, repositorio, armazenamento, relogio, opcoes),
    confirmarEnvio: new ConfirmarEnvio(repositorio, armazenamento, relogio),
    solicitarRestauracao: new SolicitarRestauracao(licencas, repositorio, armazenamento, relogio, diario),
    montarPainel: new MontarPainel(licencas, repositorio, relogio),
    listarEventos: new ListarEventos(licencas, repositorio),
    baixarPeloSuporte: new BaixarPeloSuporte(licencas, repositorio, armazenamento, auditoria, relogio),
  }
}

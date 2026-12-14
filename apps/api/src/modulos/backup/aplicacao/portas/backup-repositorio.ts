// ============================================================================
// Porta: tudo o que o backup lê e grava na tabela DELE (SPEC-02 §6.6).
//
// "Porta" é uma interface: diz O QUE o caso de uso precisa, sem dizer COMO.
// Quem implementa é a infra (SQL sobre public.backups, SPEC-03) e, nos testes,
// uma versão em memória (testes/em-memoria/). O caso de uso não sabe qual recebeu.
// ============================================================================
import type { RegistroDeBackup, TipoDeBackup } from '../../dominio/tipos'

// Os dados de um envio novo (o id é gerado por quem grava).
export interface NovoRegistro {
  clienteId: string
  licencaId: string
  hwid: string | null
  tipo: TipoDeBackup
  ciclo: string
  sequencia: number
  chave: string
  origem: string
  tamanhoBytes: number
  codigoConteudo: string
  emitidoEm: Date //  vem do relógio do caso de uso
}

// Um ciclo antigo que já pode sair da nuvem, com as linhas e os arquivos dele.
export interface CicloSuperado {
  licencaId: string
  ciclo: string
  ids: string[]
  chaves: string[]
}

export interface BackupRepositorio {
  criar(dados: NovoRegistro): Promise<RegistroDeBackup>
  porId(id: string): Promise<RegistroDeBackup | null>
  marcarConfirmado(id: string, tamanhoRealBytes: number, quando: Date): Promise<void>
  marcarFalhou(id: string, mensagem: string): Promise<void>
  // Envios desde "inicio", sem contar os que FALHARAM (falha devolve a vaga da cota).
  contarEnviosDesde(licencaId: string, inicio: Date): Promise<number>
  // O último CONFIRMADO, de qualquer ciclo e tipo (referência do PULAR).
  ultimoConfirmado(licencaId: string): Promise<RegistroDeBackup | null>
  // O último FULL confirmado ou já removido pela rotação (referência do tamanho suspeito).
  ultimoFullConfirmadoOuRemovido(licencaId: string): Promise<RegistroDeBackup | null>
  fullConfirmadoDoCiclo(licencaId: string, ciclo: string): Promise<RegistroDeBackup | null>
  // Os CONFIRMADOS do ciclo, em ordem de sequência (a ordem de restauração).
  correnteDoCiclo(licencaId: string, ciclo: string): Promise<RegistroDeBackup[]>
  // O envio EMITIDO mais recente desde "desde" (o lock entre as máquinas).
  envioPendenteDesde(licencaId: string, desde: Date): Promise<RegistroDeBackup | null>
  // A maior sequência do ciclo (sem contar FALHOU) + 1; 0 se não houver nenhuma.
  proximaSequencia(licencaId: string, ciclo: string): Promise<number>
  // Os mais novos primeiro, no máximo "limite".
  recentes(licencaId: string, limite: number): Promise<RegistroDeBackup[]>
  // Para a tela do painel: o full confirmado mais recente de cada licença, os fragmentos
  // confirmados (ciclo desc, sequência asc) e quantas falhas cada licença teve desde "falhasDesde".
  paraOPainel(falhasDesde: Date): Promise<{ fulls: RegistroDeBackup[]; fragmentos: RegistroDeBackup[]; falhasPorLicenca: Map<string, number> }>

  // ── Usados pelas tarefas agendadas ─────────────────────────────────────────
  // EMITIDOS antes de "limite" (a URL já expirou e ninguém confirmou).
  pendentesEmitidosAntesDe(limite: Date): Promise<RegistroDeBackup[]>
  // Todos os CONFIRMADOS, por licença, ciclo e sequência.
  confirmadosParaVerificar(): Promise<RegistroDeBackup[]>
  // Ciclos anteriores ao do full confirmado mais novo de cada licença, menos os "manter" mais novos.
  ciclosSuperados(manter: number): Promise<CicloSuperado[]>
  marcarRemovidos(ids: string[]): Promise<void>
  // Uma linha por licença: o confirmado mais novo entre os emitidos antes de "limite".
  ultimoConfirmadoAntesDe(limite: Date): Promise<{ licencaId: string; clienteId: string; emitidoEm: Date }[]>
  apagarDaLicenca(licencaId: string): Promise<void>
  contarEventosAntesDe(limite: Date): Promise<number>
  podarEventosAntesDe(limite: Date): Promise<number>
}

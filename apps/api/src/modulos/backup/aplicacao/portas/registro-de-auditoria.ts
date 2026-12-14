// ============================================================================
// Porta: registro de "quem fez o quê" (acordo D-06; ADR-002).
//
// Usada quando o suporte baixa o backup de um cliente: baixar o banco de uma
// empresa é acessar o cadastro, o financeiro e a carteira de clientes dela.
// Falha ao registrar NÃO impede o download (como o registrarLog do legado).
// ============================================================================

export interface EntradaDeAuditoria {
  usuarioId: string | null
  acao: string //          ex.: 'BACKUP_DOWNLOAD'
  entidadeNome: string //  ex.: 'Licenca'
  entidadeId: string
  descricao: string
  ip: string | null
}

export interface RegistroDeAuditoria {
  registrar(entrada: EntradaDeAuditoria): Promise<void>
}

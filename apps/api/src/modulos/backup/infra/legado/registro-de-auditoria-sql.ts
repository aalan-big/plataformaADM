// ============================================================================
// RegistroDeAuditoria gravando em public.logs (acordo D-06; SPEC-03 §6.3).
//
// ⚠ EXCEÇÃO REGISTRADA (ADR-002 do backup): a tabela "logs" é do módulo
// auditoria, que ainda não existe no sistema novo. Quando ele existir, este
// adaptador vira a publicação de um evento.
//
// Como o registrarLog do legado: se o INSERT falhar, registra no log e NÃO
// impede o download (o suporte precisa do arquivo na hora do socorro).
// ============================================================================
import { randomUUID } from 'node:crypto'
import type { Logger } from 'pino'
import type { BancoDeDados } from '../../../../plataforma/banco/banco-de-dados'
import type { EntradaDeAuditoria, RegistroDeAuditoria } from '../../aplicacao/portas/registro-de-auditoria'
import type { Relogio } from '../../aplicacao/portas/relogio'

export class RegistroDeAuditoriaSql implements RegistroDeAuditoria {
  constructor(
    private readonly banco: BancoDeDados,
    private readonly relogio: Relogio,
    private readonly logger: Logger,
  ) {}

  async registrar(entrada: EntradaDeAuditoria): Promise<void> {
    try {
      // "dataHora" é "timestamp sem fuso" em UTC, como o Prisma do legado grava.
      await this.banco.consultar(
        `INSERT INTO public.logs (id, "dataHora", "usuarioId", acao, "entidadeNome", "entidadeId", descricao, "ipAddress")
         VALUES ($1, ($2::timestamptz AT TIME ZONE 'UTC'), $3, $4, $5, $6, $7, $8)`,
        [randomUUID(), this.relogio.agora().toISOString(), entrada.usuarioId, entrada.acao, entrada.entidadeNome, entrada.entidadeId, entrada.descricao, entrada.ip],
      )
    } catch (erro) {
      // Só o nome da ação e da entidade no log: a descrição tem o nome do cliente.
      this.logger.warn({ err: erro, acao: entrada.acao, entidadeId: entrada.entidadeId }, 'auditoria: não foi possível gravar em logs')
    }
  }
}

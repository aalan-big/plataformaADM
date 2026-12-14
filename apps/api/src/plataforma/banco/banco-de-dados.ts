// ============================================================================
// Acesso ao PostgreSQL com SQL parametrizado (acordo da plataforma D-06).
//
// Envolve o "pool" do pg: um conjunto de conexões abertas e reaproveitadas, para
// não abrir uma conexão nova a cada consulta (abrir é lento). O pool não sai
// daqui: os módulos só veem consultar().
// ============================================================================
import { Inject, Injectable, OnModuleDestroy } from '@nestjs/common'
import { Pool, type PoolClient, type QueryResultRow } from 'pg'
import type { Logger } from 'pino'
import { CONFIGURACAO, type Configuracao } from '../config/configuracao'
import { LOGGER } from '../logs/logger'
import { transacaoAtual } from './transacao-atual'

@Injectable()
export class BancoDeDados implements OnModuleDestroy {
  private readonly pool: Pool

  constructor(
    @Inject(CONFIGURACAO) configuracao: Pick<Configuracao, 'DATABASE_URL'>,
    @Inject(LOGGER) private readonly logger: Logger,
  ) {
    // max: 10 conexões ao mesmo tempo. O banco é dividido com o legado: sem exagero.
    this.pool = new Pool({ connectionString: configuracao.DATABASE_URL, max: 10 })
    // Uma conexão parada no pool pode cair (banco reiniciou, rede). O pg avisa por um evento
    // "error"; sem quem escute, o Node derruba o PROCESSO INTEIRO. Aqui só registramos:
    // o pool descarta a conexão quebrada e abre outra na próxima consulta.
    this.pool.on('error', erro => this.logger.warn({ err: erro }, 'banco: conexão parada caiu e foi descartada'))
  }

  // Executa um SQL com parâmetros ($1, $2...). NUNCA monte SQL juntando texto do usuário:
  // os parâmetros separados é que impedem o "SQL injection" (alguém injetar comando no texto).
  async consultar<Linha extends QueryResultRow>(sql: string, parametros: unknown[] = []): Promise<Linha[]> {
    // Se houver uma transação aberta nesta execução, usa a conexão dela; senão, o pool.
    const cliente = transacaoAtual.getStore() ?? this.pool
    const resultado = await cliente.query<Linha>(sql, parametros)
    return resultado.rows
  }

  // Usado só pela UnidadeDeTrabalhoPg para abrir uma transação numa conexão separada.
  conectar(): Promise<PoolClient> {
    return this.pool.connect()
  }

  // O Nest chama isto ao desligar (enableShutdownHooks): fecha as conexões direito.
  async onModuleDestroy() {
    await this.pool.end()
  }
}

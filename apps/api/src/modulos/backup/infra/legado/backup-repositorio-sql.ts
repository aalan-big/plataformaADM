// ============================================================================
// BackupRepositorio sobre a tabela do legado public.backups (acordo D-03, D-04;
// SPEC-03 §6.1).
//
// O backup é o DONO desta tabela; durante a transição ele grava no "public"
// para que devolver as rotas ao legado (no nginx) não perca nenhum backup.
// Cada consulta repete o filtro e a ordem do repositório do legado
// (packages/database/src/repositories/backup.repository.ts).
//
// ⚠ DATAS: o Prisma do legado guarda DateTime como "timestamp SEM fuso", com o
// valor em UTC. O pg do Node lê e grava esse tipo no fuso do PROCESSO; numa
// máquina com fuso de São Paulo as horas sairiam 3 h erradas. Por isso toda data
// passa por "AT TIME ZONE 'UTC'" aqui no SQL (ver EM_UTC e COLUNAS abaixo).
// ============================================================================
import { randomUUID } from 'node:crypto'
import type { BancoDeDados } from '../../../../plataforma/banco/banco-de-dados'
import type { RegistroDeBackup, StatusDoBackup, TipoDeBackup } from '../../dominio/tipos'
import type { BackupRepositorio, CicloSuperado, NovoRegistro } from '../../aplicacao/portas/backup-repositorio'

// Um parâmetro de data: chega como texto ISO em UTC ("...Z") e vira "timestamp sem fuso" em UTC.
const EM_UTC = (n: number) => `($${n}::timestamptz AT TIME ZONE 'UTC')`
// Uma coluna de data lida como "instante com fuso" (o pg converte certo para Date em qualquer fuso).
const LER_UTC = (coluna: string) => `("${coluna}" AT TIME ZONE 'UTC') AS "${coluna}"`

// As colunas que viram RegistroDeBackup. Os nomes do Prisma são camelCase: precisam de aspas no SQL.
const COLUNAS = `id, "clienteId", "licencaId", hwid, tipo, ciclo, sequencia, "chaveS3", status, origem,
  "tamanhoBytes", "tamanhoRealBytes", "codigoConteudo", "erroMensagem", ${LER_UTC('emitidoEm')}, ${LER_UTC('confirmadoEm')}`

// Uma linha como o banco devolve (a chave do arquivo se chama "chaveS3" no legado).
interface LinhaBackup {
  id: string
  clienteId: string
  licencaId: string
  hwid: string | null
  tipo: TipoDeBackup
  ciclo: string
  sequencia: number
  chaveS3: string
  status: StatusDoBackup
  origem: string
  tamanhoBytes: number
  tamanhoRealBytes: number | null
  codigoConteudo: string | null
  erroMensagem: string | null
  emitidoEm: Date
  confirmadoEm: Date | null
}

// Converte a linha do banco no tipo do domínio (só o nome da chave muda).
function paraRegistro({ chaveS3, ...resto }: LinhaBackup): RegistroDeBackup {
  return { ...resto, chave: chaveS3 }
}

export class BackupRepositorioSql implements BackupRepositorio {
  constructor(private readonly banco: BancoDeDados) {}

  // Atalhos: várias linhas / no máximo uma linha, já convertidas.
  private async lista(sql: string, parametros: unknown[]): Promise<RegistroDeBackup[]> {
    return (await this.banco.consultar<LinhaBackup>(sql, parametros)).map(paraRegistro)
  }
  private async uma(sql: string, parametros: unknown[]): Promise<RegistroDeBackup | null> {
    return (await this.lista(sql, parametros))[0] ?? null
  }

  async criar(dados: NovoRegistro): Promise<RegistroDeBackup> {
    // O id é gerado aqui: no legado quem gera é o Prisma, e a coluna não tem padrão no banco.
    // Os enums do Prisma são tipos do PostgreSQL: o "::" converte o texto no tipo certo.
    const linha = await this.uma(
      `INSERT INTO public.backups (id, "clienteId", "licencaId", hwid, tipo, ciclo, sequencia, "chaveS3", status, origem,
         "tamanhoBytes", "codigoConteudo", "emitidoEm")
       VALUES ($1, $2, $3, $4, $5::"TipoBackup", $6, $7, $8, 'EMITIDO', $9, $10, $11, ${EM_UTC(12)})
       RETURNING ${COLUNAS}`,
      [randomUUID(), dados.clienteId, dados.licencaId, dados.hwid, dados.tipo, dados.ciclo, dados.sequencia, dados.chave,
        dados.origem, dados.tamanhoBytes, dados.codigoConteudo, dados.emitidoEm.toISOString()],
    )
    return linha! // um INSERT ... RETURNING sempre devolve a linha inserida
  }

  porId(id: string) {
    return this.uma(`SELECT ${COLUNAS} FROM public.backups WHERE id = $1`, [id])
  }

  async marcarConfirmado(id: string, tamanhoRealBytes: number, quando: Date) {
    await this.banco.consultar(
      `UPDATE public.backups SET status = 'CONFIRMADO', "tamanhoRealBytes" = $2, "confirmadoEm" = ${EM_UTC(3)} WHERE id = $1`,
      [id, tamanhoRealBytes, quando.toISOString()],
    )
  }

  async marcarFalhou(id: string, mensagem: string) {
    await this.banco.consultar(`UPDATE public.backups SET status = 'FALHOU', "erroMensagem" = $2 WHERE id = $1`, [id, mensagem])
  }

  async contarEnviosDesde(licencaId: string, inicio: Date) {
    // count(*) volta como texto no pg (pode passar do limite do number): "::int" converte.
    const [linha] = await this.banco.consultar<{ total: number }>(
      `SELECT count(*)::int AS total FROM public.backups
        WHERE "licencaId" = $1 AND "emitidoEm" >= ${EM_UTC(2)} AND status <> 'FALHOU'`,
      [licencaId, inicio.toISOString()],
    )
    return linha!.total
  }

  ultimoConfirmado(licencaId: string) {
    return this.uma(
      `SELECT ${COLUNAS} FROM public.backups WHERE "licencaId" = $1 AND status = 'CONFIRMADO' ORDER BY "emitidoEm" DESC LIMIT 1`,
      [licencaId],
    )
  }

  ultimoFullConfirmadoOuRemovido(licencaId: string) {
    return this.uma(
      `SELECT ${COLUNAS} FROM public.backups
        WHERE "licencaId" = $1 AND tipo = 'FULL' AND status IN ('CONFIRMADO', 'REMOVIDO')
        ORDER BY "emitidoEm" DESC LIMIT 1`,
      [licencaId],
    )
  }

  fullConfirmadoDoCiclo(licencaId: string, ciclo: string) {
    return this.uma(
      `SELECT ${COLUNAS} FROM public.backups
        WHERE "licencaId" = $1 AND ciclo = $2 AND tipo = 'FULL' AND status = 'CONFIRMADO'
        ORDER BY "emitidoEm" DESC LIMIT 1`,
      [licencaId, ciclo],
    )
  }

  correnteDoCiclo(licencaId: string, ciclo: string) {
    // Por SEQUÊNCIA, não por data: restaurar fora de ordem produz um banco errado.
    return this.lista(
      `SELECT ${COLUNAS} FROM public.backups WHERE "licencaId" = $1 AND ciclo = $2 AND status = 'CONFIRMADO' ORDER BY sequencia ASC`,
      [licencaId, ciclo],
    )
  }

  envioPendenteDesde(licencaId: string, desde: Date) {
    return this.uma(
      `SELECT ${COLUNAS} FROM public.backups
        WHERE "licencaId" = $1 AND status = 'EMITIDO' AND "emitidoEm" >= ${EM_UTC(2)}
        ORDER BY "emitidoEm" DESC LIMIT 1`,
      [licencaId, desde.toISOString()],
    )
  }

  async proximaSequencia(licencaId: string, ciclo: string) {
    // COALESCE troca o "nada" (ciclo vazio) por -1, para a próxima ser 0.
    const [linha] = await this.banco.consultar<{ proxima: number }>(
      `SELECT COALESCE(MAX(sequencia), -1) + 1 AS proxima FROM public.backups
        WHERE "licencaId" = $1 AND ciclo = $2 AND status <> 'FALHOU'`,
      [licencaId, ciclo],
    )
    return linha!.proxima
  }

  recentes(licencaId: string, limite: number) {
    return this.lista(`SELECT ${COLUNAS} FROM public.backups WHERE "licencaId" = $1 ORDER BY "emitidoEm" DESC LIMIT $2`, [licencaId, limite])
  }

  async paraOPainel(falhasDesde: Date) {
    const [fulls, fragmentos, falhas] = await Promise.all([
      // DISTINCT ON = uma linha por licença: a primeira na ordem pedida (o full mais novo).
      this.lista(
        `SELECT DISTINCT ON ("licencaId") ${COLUNAS} FROM public.backups
          WHERE status = 'CONFIRMADO' AND tipo = 'FULL'
          ORDER BY "licencaId", "emitidoEm" DESC`,
        [],
      ),
      this.lista(
        `SELECT ${COLUNAS} FROM public.backups WHERE status = 'CONFIRMADO' AND tipo = 'FRAGMENTO' ORDER BY ciclo DESC, sequencia ASC`,
        [],
      ),
      this.banco.consultar<{ licencaId: string; total: number }>(
        `SELECT "licencaId", count(*)::int AS total FROM public.backups
          WHERE status = 'FALHOU' AND "emitidoEm" >= ${EM_UTC(1)} GROUP BY "licencaId"`,
        [falhasDesde.toISOString()],
      ),
    ])
    return { fulls, fragmentos, falhasPorLicenca: new Map(falhas.map(f => [f.licencaId, f.total])) }
  }

  pendentesEmitidosAntesDe(limite: Date) {
    return this.lista(`SELECT ${COLUNAS} FROM public.backups WHERE status = 'EMITIDO' AND "emitidoEm" < ${EM_UTC(1)}`, [limite.toISOString()])
  }

  confirmadosParaVerificar() {
    return this.lista(`SELECT ${COLUNAS} FROM public.backups WHERE status = 'CONFIRMADO' ORDER BY "licencaId", ciclo, sequencia`, [])
  }

  async ciclosSuperados(manter: number): Promise<CicloSuperado[]> {
    // Mesma regra do findCiclosSuperados do legado, numa consulta só:
    // 1) "fulls": por licença, o ciclo mais novo que tem full CONFIRMADO;
    // 2) "antigos": os ciclos (com algo confirmado) anteriores a ele;
    // 3) "numerados": numera os antigos do mais novo (1) para o mais velho;
    // 4) sai tudo que passou dos "manter" mais novos, com ids e chaves em ordem de sequência.
    return this.banco.consultar<CicloSuperado>(
      `WITH fulls AS (
         SELECT "licencaId", MAX(ciclo) AS ciclo FROM public.backups
          WHERE tipo = 'FULL' AND status = 'CONFIRMADO' GROUP BY "licencaId"
       ), antigos AS (
         SELECT DISTINCT b."licencaId", b.ciclo FROM public.backups b
           JOIN fulls f ON f."licencaId" = b."licencaId" AND b.ciclo < f.ciclo
          WHERE b.status = 'CONFIRMADO'
       ), numerados AS (
         SELECT "licencaId", ciclo, ROW_NUMBER() OVER (PARTITION BY "licencaId" ORDER BY ciclo DESC) AS posicao FROM antigos
       )
       SELECT b."licencaId", b.ciclo,
              array_agg(b.id ORDER BY b.sequencia) AS ids,
              array_agg(b."chaveS3" ORDER BY b.sequencia) AS chaves
         FROM public.backups b
         JOIN numerados n ON n."licencaId" = b."licencaId" AND n.ciclo = b.ciclo AND n.posicao > $1
        WHERE b.status = 'CONFIRMADO'
        GROUP BY b."licencaId", b.ciclo
        ORDER BY b."licencaId", b.ciclo DESC`,
      [manter],
    )
  }

  async marcarRemovidos(ids: string[]) {
    // "= ANY($1)" compara com cada item da lista passada como UM parâmetro (sem montar texto).
    await this.banco.consultar(`UPDATE public.backups SET status = 'REMOVIDO' WHERE id = ANY($1::text[])`, [ids])
  }

  ultimoConfirmadoAntesDe(limite: Date) {
    // Mesma consulta do findBackupsDeLicencasMortas do legado: por licença, o confirmado
    // mais novo entre os emitidos antes do limite. O status da licença é filtrado no caso de uso.
    return this.banco.consultar<{ licencaId: string; clienteId: string; emitidoEm: Date }>(
      `SELECT DISTINCT ON ("licencaId") "licencaId", "clienteId", ${LER_UTC('emitidoEm')} FROM public.backups
        WHERE status = 'CONFIRMADO' AND "emitidoEm" < ${EM_UTC(1)}
        ORDER BY "licencaId", "emitidoEm" DESC`,
      [limite.toISOString()],
    )
  }

  async apagarDaLicenca(licencaId: string) {
    await this.banco.consultar(`DELETE FROM public.backups WHERE "licencaId" = $1`, [licencaId])
  }

  async contarEventosAntesDe(limite: Date) {
    const [linha] = await this.banco.consultar<{ total: number }>(
      `SELECT count(*)::int AS total FROM public.backups WHERE "emitidoEm" < ${EM_UTC(1)}`,
      [limite.toISOString()],
    )
    return linha!.total
  }

  async podarEventosAntesDe(limite: Date) {
    // O DELETE devolve as linhas apagadas (RETURNING); a consulta de fora só conta quantas foram.
    const [linha] = await this.banco.consultar<{ total: number }>(
      `WITH apagadas AS (DELETE FROM public.backups WHERE "emitidoEm" < ${EM_UTC(1)} RETURNING 1)
       SELECT count(*)::int AS total FROM apagadas`,
      [limite.toISOString()],
    )
    return linha!.total
  }
}

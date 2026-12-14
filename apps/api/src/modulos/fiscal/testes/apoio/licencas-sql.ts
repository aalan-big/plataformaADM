// ============================================================================
// Apoio dos testes de integração do adaptador LicencasDoFiscalSql (fiscal FIS-09).
//
// Cria, no banco descartável, as linhas do LEGADO que o adaptador lê: usuário, cliente,
// plano, licença, módulos (do plano e extras) e a ficha fiscal. Cada semeadura usa ids
// e CNPJ únicos, então arquivos de teste diferentes não se atrapalham.
// (Um módulo não importa o apoio de outro: por isso este apoio é do fiscal, não do backup.)
// ============================================================================
import { randomUUID } from 'node:crypto'
import { Writable } from 'node:stream'
import { inject } from 'vitest'
import { BancoDeDados } from '../../../../plataforma/banco/banco-de-dados'
import { criarLogger } from '../../../../plataforma/logs/logger'

// Abre o BancoDeDados apontando para o banco descartável criado pelo globalSetup do Vitest.
export const abrirBanco = () => new BancoDeDados(
  { DATABASE_URL: inject('urlDoBancoDeTeste') },
  criarLogger({ LOG_NIVEL: 'fatal' }, new Writable({ write(_p, _c, fim) { fim() } })),
)

// Um módulo do catálogo: o identificador é o que o ERP compara ('NFE').
// "exato" grava o identificador SEM o sufixo único (ex.: o 'NFE' de verdade). O identificador é único no banco:
// use "exato" em no máximo um teste por arquivo, e só se nada mais no banco já usar o mesmo.
export type ModuloSemeado = { identificador: string; ativo?: boolean; exato?: boolean }
// Um módulo extra da licença: sem data de vencimento = acompanha a licença; com data = vence nela (texto UTC).
export type ExtraSemeado = ModuloSemeado & { venceEmUtc?: string | null }

export type Semeada = { licencaId: string; clienteId: string; usuarioId: string; planoId: string; moduloIds: string[]; cnpj: string | null }

export async function semearLicencaFiscal(banco: BancoDeDados, dados: {
  status?: string
  venceEmUtc?: string | null //                 'timestamp' sem fuso, escrito em UTC (ex.: '2026-12-14 23:59:59')
  doPlano?: ModuloSemeado[]
  extras?: ExtraSemeado[]
  base?: ModuloSemeado[] //                     módulos-base (incluidoPorPadrao): a spec NÃO os conta
  ficha?: { ambiente?: number; certificadoStatus?: string; certificadoVenceEmUtc?: string | null } | null // null/ausente = sem ficha
} = {}): Promise<Semeada> {
  const [usuarioId, clienteId, planoId, licencaId] = [randomUUID(), randomUUID(), randomUUID(), randomUUID()]
  const email = `${clienteId}@example.com`
  await banco.consultar('INSERT INTO public.usuarios (id, nome, email, senha) VALUES ($1, $2, $3, $4)', [usuarioId, 'Teste', `u-${email}`, 'hash-falso'])
  await banco.consultar('INSERT INTO public.clientes (id, email, "usuarioId", "dataAtualizacao") VALUES ($1, $2, $3, now())', [clienteId, email, usuarioId])
  await banco.consultar('INSERT INTO public.planos (id, nome, "precoMensal") VALUES ($1, $2, 10)', [planoId, `Plano ${planoId}`])
  await banco.consultar(
    `INSERT INTO public.licencas (id, "clienteId", "planoId", "chaveAtivacao", status, "dataVencimento", "atualizadoEm")
     VALUES ($1, $2, $3, $4, $5::"StatusLicenca", $6::timestamp, now())`,
    [licencaId, clienteId, planoId, `CHAVE-${licencaId}`, dados.status ?? 'ATIVA', dados.venceEmUtc ?? null],
  )

  // Cria um módulo no catálogo e devolve o id (o identificador é único, então ganha um sufixo).
  const moduloIds: string[] = []
  const criarModulo = async (m: ModuloSemeado, incluidoPorPadrao = false) => {
    const id = randomUUID()
    await banco.consultar('INSERT INTO public.modulos (id, identificador, nome, ativo, "incluidoPorPadrao") VALUES ($1, $2, $3, $4, $5)',
      [id, m.exato ? m.identificador : `${m.identificador}-${id}`, m.identificador, m.ativo ?? true, incluidoPorPadrao])
    moduloIds.push(id)
    return id
  }
  for (const m of dados.doPlano ?? []) await banco.consultar('INSERT INTO public.plano_modulos ("planoId", "moduloId") VALUES ($1, $2)', [planoId, await criarModulo(m)])
  for (const e of dados.extras ?? []) {
    await banco.consultar('INSERT INTO public.licencas_modulos_extras ("licencaId", "moduloId", "dataVencimento") VALUES ($1, $2, $3::timestamp)',
      [licencaId, await criarModulo(e), e.venceEmUtc ?? null])
  }
  for (const m of dados.base ?? []) await criarModulo(m, true)

  let cnpj: string | null = null
  if (dados.ficha) {
    cnpj = String(Math.floor(Math.random() * 1e14)).padStart(14, '0')
    await banco.consultar(
      `INSERT INTO public.empresas_fiscal_config (id, "clienteId", cnpj, "razaoSocial", ambiente, "certificadoStatus", "certificadoVencimento", "atualizadoEm")
       VALUES ($1, $2, $3, $4, $5, $6, $7::timestamp, now())`,
      [randomUUID(), clienteId, cnpj, 'Empresa de Teste LTDA', dados.ficha.ambiente ?? 2, dados.ficha.certificadoStatus ?? 'ATIVO', dados.ficha.certificadoVenceEmUtc ?? null],
    )
  }
  return { licencaId, clienteId, usuarioId, planoId, moduloIds, cnpj }
}

// Apaga o que semearLicencaFiscal criou. Apagar o cliente leva junto licença e ficha (em cascata);
// apagar o módulo leva os vínculos com plano e licença.
export async function apagarSemeadas(banco: BancoDeDados, semeadas: Semeada[]) {
  if (semeadas.length === 0) return
  await banco.consultar('DELETE FROM public.clientes WHERE id = ANY($1::text[])', [semeadas.map(s => s.clienteId)])
  await banco.consultar('DELETE FROM public.modulos WHERE id = ANY($1::text[])', [semeadas.flatMap(s => s.moduloIds)])
  await banco.consultar('DELETE FROM public.planos WHERE id = ANY($1::text[])', [semeadas.map(s => s.planoId)])
  await banco.consultar('DELETE FROM public.usuarios WHERE id = ANY($1::text[])', [semeadas.map(s => s.usuarioId)])
}

// Apoio dos testes de integração do backup: abre o banco descartável e semeia
// usuário, cliente (PF ou PJ), plano e licença com ids únicos. Ids únicos deixam
// os arquivos de teste rodarem ao mesmo tempo sem um apagar os dados do outro.
import { randomUUID } from 'node:crypto'
import { Writable } from 'node:stream'
import { inject } from 'vitest'
import { BancoDeDados } from '../../../plataforma/banco/banco-de-dados'
import { criarLogger } from '../../../plataforma/logs/logger'

// Logger que descarta tudo (os testes não precisam ver o log).
export const loggerMudo = () => criarLogger({ LOG_NIVEL: 'fatal' }, new Writable({ write(_p, _c, fim) { fim() } }))

// Abre o BancoDeDados apontando para o banco descartável criado pelo globalSetup.
export const abrirBanco = () => new BancoDeDados({ DATABASE_URL: inject('urlDoBancoDeTeste') }, loggerMudo())

export interface LicencaSemeada {
  licencaId: string
  clienteId: string
  usuarioId: string
}

// Cria usuário + cliente + plano + licença. Devolve os ids para o teste usar e apagar.
export async function semearLicenca(
  banco: BancoDeDados,
  dados: { pf?: string; pj?: string; email?: string; status?: string; isTrial?: boolean; hwidServidor?: string | null; nomeDispositivo?: string } = {},
): Promise<LicencaSemeada> {
  const [usuarioId, clienteId, planoId, licencaId] = [randomUUID(), randomUUID(), randomUUID(), randomUUID()]
  const email = dados.email ?? `${clienteId}@example.com`
  await banco.consultar('INSERT INTO public.usuarios (id, nome, email, senha) VALUES ($1, $2, $3, $4)', [usuarioId, 'Teste', `u-${email}`, 'hash-falso'])
  await banco.consultar('INSERT INTO public.clientes (id, email, "usuarioId", "dataAtualizacao") VALUES ($1, $2, $3, now())', [clienteId, email, usuarioId])
  if (dados.pf) await banco.consultar('INSERT INTO public.clientes_pf (id, "clienteId", "nomeCompleto", cpf) VALUES ($1, $2, $3, $4)', [randomUUID(), clienteId, dados.pf, '00000000000'])
  if (dados.pj) await banco.consultar('INSERT INTO public.clientes_pj (id, "clienteId", "razaoSocial", cnpj) VALUES ($1, $2, $3, $4)', [randomUUID(), clienteId, dados.pj, '00000000000000'])
  await banco.consultar('INSERT INTO public.planos (id, nome, "precoMensal") VALUES ($1, $2, 10)', [planoId, `Plano ${planoId}`])
  await banco.consultar(
    `INSERT INTO public.licencas (id, "clienteId", "planoId", "chaveAtivacao", status, "isTrial", "hwidServidor", "nomeDispositivo", "atualizadoEm")
     VALUES ($1, $2, $3, $4, $5::"StatusLicenca", $6, $7, $8, now())`,
    [licencaId, clienteId, planoId, `CHAVE-${licencaId}`, dados.status ?? 'ATIVA', dados.isTrial ?? false, dados.hwidServidor ?? null, dados.nomeDispositivo ?? null],
  )
  return { licencaId, clienteId, usuarioId }
}

// Apaga o que semearLicenca criou (o cliente leva junto licença, backups e PF/PJ, em cascata).
export async function apagarSemeadas(banco: BancoDeDados, semeadas: LicencaSemeada[]) {
  if (semeadas.length === 0) return
  await banco.consultar('DELETE FROM public.clientes WHERE id = ANY($1::text[])', [semeadas.map(s => s.clienteId)])
  await banco.consultar('DELETE FROM public.logs WHERE "usuarioId" = ANY($1::text[])', [semeadas.map(s => s.usuarioId)])
  await banco.consultar('DELETE FROM public.usuarios WHERE id = ANY($1::text[])', [semeadas.map(s => s.usuarioId)])
}

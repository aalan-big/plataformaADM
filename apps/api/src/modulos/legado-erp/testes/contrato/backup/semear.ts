// ============================================================================
// Semeadura dos cenários de contrato do backup (BKP-01 §5): cria cliente,
// plano, licença e linhas de "backups" com dados FICTÍCIOS.
//
// Os ids são fixos (calculados pelo número do cenário): assim o caminho gravado
// na requisição (ex.: /backups/<id>/eventos) não muda de uma gravação para outra.
// As datas são relativas a "agora", porque o legado lê o relógio de verdade.
// ============================================================================
import type { BancoDeTeste } from '../../../../../../testes/contrato/formato'

// ── Dados fictícios ──────────────────────────────────────────────────────────
export const SERVIDOR = 'HWID-SERVIDOR-1' // a máquina que é o servidor da licença
export const CAIXA = 'HWID-CAIXA-2' //       outra máquina da mesma loja
export const CODIGO_A = 'a1'.repeat(32) //   "impressão digital" de conteúdo: 64 caracteres hexadecimais
export const CODIGO_B = 'b2'.repeat(32)

// Id no formato UUID versão 4 (o legado valida o uploadId com z.uuid()).
// "grupo" separa o tipo da coisa (1 = licença, 2 = cliente, 3 = usuário, 4 = plano, 5 = backup).
export function idFixo(grupo: number, numero: number): string {
  return `0000000${grupo}-0000-4000-8000-${String(numero).padStart(12, '0')}`
}

// ── Tempo ────────────────────────────────────────────────────────────────────
// O ciclo corrente: a segunda-feira da semana em São Paulo (mesma conta do legado,
// packages/database/src/repositories/backup.repository.ts). Copiada aqui porque o
// legado-erp não pode importar o domínio do backup por dentro (só pelo index.ts).
export function cicloAtual(agora = new Date()): string {
  const hoje = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Sao_Paulo', year: 'numeric', month: '2-digit', day: '2-digit' }).format(agora)
  const dia = new Date(`${hoje}T00:00:00Z`)
  dia.setUTCDate(dia.getUTCDate() - ((dia.getUTCDay() + 6) % 7))
  return dia.toISOString().slice(0, 10)
}

// Instante "de hoje" para semear um envio: N segundos antes de uma âncora que está
// SEMPRE no dia de hoje em São Paulo. Sem isto, uma suíte rodada logo depois da
// meia-noite semearia "há 5 minutos" no dia de ONTEM, e cenários que contam os
// envios do dia (limite diário, /status) falhariam sem bug nenhum.
// A âncora é "agora" ou "meia-noite + 10 minutos", o que for MAIS TARDE: nesse
// segundo caso os envios ficam alguns minutos no futuro, o que não muda nenhuma regra.
// (Use N de no máximo 600 segundos.)
const FOLGA_DEPOIS_DA_MEIA_NOITE_MS = 10 * 60_000
export function hojeHa(segundos: number, agora = new Date()): Date {
  const ancora = Math.max(agora.getTime(), meiaNoiteEmSaoPaulo(agora).getTime() + FOLGA_DEPOIS_DA_MEIA_NOITE_MS)
  return new Date(ancora - segundos * 1000)
}

// A meia-noite de São Paulo do dia de "agora" (mesma conta do legado, inicioDoDiaSaoPaulo).
function meiaNoiteEmSaoPaulo(agora: Date): Date {
  const partes = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Sao_Paulo', hour12: false, hour: '2-digit', minute: '2-digit', second: '2-digit' }).formatToParts(agora)
  const valor = (tipo: string) => Number(partes.find(p => p.type === tipo)?.value ?? 0)
  const decorridoMs = (valor('hour') % 24) * 3_600_000 + valor('minute') * 60_000 + valor('second') * 1_000 + agora.getMilliseconds()
  return new Date(agora.getTime() - decorridoMs)
}

// "há N horas", contado a partir de agora (para datas que não precisam cair hoje).
export const horasAtras = (n: number) => new Date(Date.now() - n * 3_600_000)

// A chave do arquivo no bucket, no formato do legado.
export function chaveDoArquivo(clienteId: string, licencaId: string, ciclo: string, tipo: 'FULL' | 'FRAGMENTO', sequencia: number) {
  const arquivo = tipo === 'FULL' ? 'full.zip' : `frag-${String(sequencia).padStart(3, '0')}.zip`
  return `clientes/${clienteId}/${licencaId}/ciclos/${ciclo}/${arquivo}`
}

// ── Licença ──────────────────────────────────────────────────────────────────
export interface LicencaSemeada {
  licencaId: string
  clienteId: string
}

// Cria usuário, cliente (PF), plano e licença do cenário "numero".
export async function semearLicenca(
  banco: BancoDeTeste,
  numero: number,
  dados: { status?: string; isTrial?: boolean; hwidServidor?: string | null; dataVencimento?: Date | null; nome?: string; criadoEm?: Date } = {},
): Promise<LicencaSemeada> {
  const [licencaId, clienteId, usuarioId, planoId] = [idFixo(1, numero), idFixo(2, numero), idFixo(3, numero), idFixo(4, numero)]
  const email = `cliente${numero}@example.com`
  await banco.consultar('INSERT INTO public.usuarios (id, nome, email, senha) VALUES ($1, $2, $3, $4)', [usuarioId, 'Cliente Teste', `usuario${numero}@example.com`, 'hash-falso'])
  await banco.consultar('INSERT INTO public.clientes (id, email, "usuarioId", "dataAtualizacao") VALUES ($1, $2, $3, now())', [clienteId, email, usuarioId])
  await banco.consultar('INSERT INTO public.clientes_pf (id, "clienteId", "nomeCompleto", cpf) VALUES ($1, $2, $3, $4)', [idFixo(6, numero), clienteId, dados.nome ?? `José da Silva ${numero}`, '00000000000'])
  await banco.consultar('INSERT INTO public.planos (id, nome, "precoMensal") VALUES ($1, $2, 99.9)', [planoId, `Plano Teste ${numero}`])
  await banco.consultar(
    `INSERT INTO public.licencas (id, "clienteId", "planoId", "chaveAtivacao", status, "isTrial", "hwidServidor", "dataVencimento", "nomeDispositivo", "criadoEm", "atualizadoEm")
     VALUES ($1, $2, $3, $4, $5::"StatusLicenca", $6, $7, ($8::timestamptz AT TIME ZONE 'UTC'), $9, ($10::timestamptz AT TIME ZONE 'UTC'), now())`,
    [
      licencaId, clienteId, planoId, `CHAVE-TESTE-${numero}`, dados.status ?? 'ATIVA', dados.isTrial ?? false,
      dados.hwidServidor === undefined ? SERVIDOR : dados.hwidServidor, dados.dataVencimento?.toISOString() ?? null,
      'Servidor da loja', (dados.criadoEm ?? new Date(Date.UTC(2026, 0, 1) + numero * 60_000)).toISOString(),
    ],
  )
  return { licencaId, clienteId }
}

// ── Backups ──────────────────────────────────────────────────────────────────
export interface BackupSemeado {
  id: string
  chave: string
}

// Insere uma linha em public.backups. As datas vão em UTC, como o Prisma do legado grava.
export async function semearBackup(
  banco: BancoDeTeste,
  licenca: LicencaSemeada,
  dados: {
    id: string
    ciclo: string
    tipo?: 'FULL' | 'FRAGMENTO'
    sequencia?: number
    status?: 'EMITIDO' | 'CONFIRMADO' | 'FALHOU' | 'REMOVIDO'
    origem?: string
    tamanhoBytes?: number
    tamanhoRealBytes?: number | null
    codigoConteudo?: string
    hwid?: string
    emitidoEm: Date
    confirmadoEm?: Date | null
    erroMensagem?: string | null
  },
): Promise<BackupSemeado> {
  const tipo = dados.tipo ?? 'FULL'
  const sequencia = dados.sequencia ?? 0
  const status = dados.status ?? 'CONFIRMADO'
  const tamanho = dados.tamanhoBytes ?? 20_000
  const chave = chaveDoArquivo(licenca.clienteId, licenca.licencaId, dados.ciclo, tipo, sequencia)
  // Confirmado sem tamanho real informado: o real é o declarado (como depois de um /confirmar).
  const tamanhoReal = dados.tamanhoRealBytes !== undefined ? dados.tamanhoRealBytes : status === 'CONFIRMADO' || status === 'REMOVIDO' ? tamanho : null
  const confirmadoEm = dados.confirmadoEm !== undefined ? dados.confirmadoEm : status === 'CONFIRMADO' ? new Date(dados.emitidoEm.getTime() + 1_000) : null // confirmado 1 s depois de emitido
  await banco.consultar(
    `INSERT INTO public.backups (id, "clienteId", "licencaId", hwid, tipo, ciclo, sequencia, "chaveS3", status, origem,
       "tamanhoBytes", "tamanhoRealBytes", "codigoConteudo", "erroMensagem", "emitidoEm", "confirmadoEm")
     VALUES ($1, $2, $3, $4, $5::"TipoBackup", $6, $7, $8, $9::"StatusBackup", $10, $11, $12, $13, $14,
       ($15::timestamptz AT TIME ZONE 'UTC'), ($16::timestamptz AT TIME ZONE 'UTC'))`,
    [
      dados.id, licenca.clienteId, licenca.licencaId, dados.hwid ?? SERVIDOR, tipo, dados.ciclo, sequencia, chave, status,
      dados.origem ?? 'AUTOMATICO', tamanho, tamanhoReal, dados.codigoConteudo ?? CODIGO_A, dados.erroMensagem ?? null,
      dados.emitidoEm.toISOString(), confirmadoEm?.toISOString() ?? null,
    ],
  )
  return { id: dados.id, chave }
}

// Marca a máquina como revogada (servidor antigo depois de uma troca, LIC-05).
export async function revogarMaquina(banco: BancoDeTeste, licenca: LicencaSemeada, hwid: string, numero: number) {
  await banco.consultar('INSERT INTO public.licencas_hwids_revogados (id, "licencaId", hwid) VALUES ($1, $2, $3)', [idFixo(7, numero), licenca.licencaId, hwid])
}

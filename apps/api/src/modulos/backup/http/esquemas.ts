// ============================================================================
// Schemas Zod das rotas /v2 do backup (SPEC-03 §6.5).
//
// ENTRADA: o pipe global da plataforma confere o corpo e os parâmetros da URL
// com estes schemas; o que estiver fora vira 422 ENTRADA_INVALIDA com a lista
// de campos. As regras e as mensagens escritas são as do legado
// (packages/schemas/src/backup), menos o "hwid", que no /v2 vem só do token (D-13).
//
// SAÍDA: só documentam a resposta no OpenAPI (é de lá que sai o cliente do ERP
// novo e os tipos do painel). As datas saem como texto ISO 8601.
// ============================================================================
import { createZodDto } from 'nestjs-zod'
import { z } from 'zod'
import { TAMANHO_MAXIMO_BYTES, TAMANHO_MINIMO_BYTES } from '../dominio/constantes'

// ── Peças reaproveitadas ─────────────────────────────────────────────────────
// Ciclo 'AAAA-MM-DD' (mesma expressão do legado: mês 01–12, dia 01–31).
const ciclo = z.string().regex(/^\d{4}-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/, "ciclo deve ser 'AAAA-MM-DD' (ex.: '2026-08-03').")
const data = z.iso.datetime() //                       um instante em texto ISO (ex.: 2026-12-01T12:00:00.000Z)
const tipoNaSaida = z.enum(['FULL', 'FRAGMENTO'])
const statusDoEnvio = z.enum(['EMITIDO', 'CONFIRMADO', 'FALHOU', 'REMOVIDO'])

// ── Entradas ─────────────────────────────────────────────────────────────────
export class PedidoDeEnvioDto extends createZodDto(
  z.object({
    tipo: z.enum(['full', 'fragmento']), // FULL = acervo inteiro; fragmento = só o que mudou
    ciclo,
    tamanhoBytes: z
      .number()
      .int()
      .min(TAMANHO_MINIMO_BYTES, 'Arquivo pequeno demais para ser um backup válido.')
      .max(TAMANHO_MAXIMO_BYTES, 'Arquivo acima do limite por envio.'),
    codigoConteudo: z.string().regex(/^[a-f0-9]{64}$/i, 'codigoConteudo deve ser um hash SHA-256 em hex.'),
    origem: z.enum(['AUTOMATICO', 'MANUAL']).default('AUTOMATICO'),
  }),
) {}

export class ConfirmacaoDto extends createZodDto(
  z.object({
    ok: z.boolean(), //                  true = o PUT terminou; false = falhou no ERP
    erro: z.string().max(500).optional(), // o que deu errado, quando ok = false
  }),
) {}

export class PedidoDeRestauracaoDto extends createZodDto(z.object({ ciclo: ciclo.optional() })) {}

export class PedidoDeDownloadDto extends createZodDto(
  z.object({ ciclo: ciclo.optional(), sequencia: z.number().int().min(0).optional() }),
) {}

// Parâmetros da URL também passam pelo pipe: id fora do formato UUID → 422.
export class ParametroDoEnvioDto extends createZodDto(z.object({ uploadId: z.uuid() })) {}
export class ParametroDaLicencaDto extends createZodDto(z.object({ licencaId: z.uuid() })) {}

// ── Saídas (documentação) ────────────────────────────────────────────────────
const evento = z.object({
  tipo: tipoNaSaida, ciclo: z.string(), sequencia: z.number().int(), status: statusDoEnvio, origem: z.string(),
  tamanhoBytes: z.number().int(), hwid: z.string().nullable(), emitidoEm: data, confirmadoEm: data.nullable(), erro: z.string().nullable(),
})

export const respostaDoStatus = z.object({
  planoPermiteBackup: z.boolean(),
  motivoBloqueio: z.string().nullable(),
  codigoBloqueio: z.string().nullable().describe('TRIAL_BACKUP_USADO, LICENCA_<STATUS> ou LICENCA_VENCIDA'),
  limiteDiario: z.number().int(),
  enviadosHoje: z.number().int(),
  tamanhoMaximoBytes: z.number().int(),
  cicloCorrente: z.string(),
  fullDoCicloConfirmado: z.boolean(),
  envioEmAndamento: z.object({ hwid: z.string().nullable(), desde: data }).nullable(),
  corrente: z.array(z.object({
    tipo: tipoNaSaida, sequencia: z.number().int(), tamanhoBytes: z.number().int(), geradoEm: data,
    hwid: z.string().nullable(), chave: z.string(), codigoConteudo: z.string().nullable(),
  })),
  historicoEventos: z.array(evento),
})

// As três respostas possíveis do pedido de envio ("acao" diz qual é).
export const respostaDoEnvio = z.discriminatedUnion('acao', [
  z.object({
    acao: z.literal('ENVIAR'), uploadId: z.string(), url: z.string(), chave: z.string(), ciclo: z.string(), sequencia: z.number().int(),
    metodo: z.literal('PUT'), headers: z.object({ 'Content-Type': z.string(), 'Content-Length': z.string() }), expiraEm: data,
  }),
  z.object({ acao: z.literal('PULAR'), motivo: z.string(), chave: z.string(), ultimoEm: data }),
  z.object({ acao: z.literal('AGUARDANDO_OUTRO_TERMINAL'), desde: data, hwid: z.string().nullable(), motivo: z.string() }),
])

export const respostaDaConfirmacao = z.union([
  z.object({ confirmado: z.literal(true), uploadId: z.string(), tamanhoBytes: z.number().int(), confirmadoEm: data }),
  z.object({ confirmado: z.literal(false), motivo: z.string() }),
])

export const respostaDaRestauracao = z.object({
  ciclo: z.string(),
  arquivos: z.array(z.object({
    tipo: tipoNaSaida, sequencia: z.number().int(), url: z.string(), chave: z.string(), tamanhoBytes: z.number().int(), geradoEm: data,
  })),
  indisponiveis: z.array(z.number().int()).describe('Sequências registradas que não estão mais na nuvem'),
  cadeiaCompleta: z.boolean(),
  restauraAte: data.nullable(),
  totalBytes: z.number().int(),
  expiraEm: data,
})

export const respostaDoPainel = z.object({
  resumo: z.object({
    elegiveis: z.number().int(), emDia: z.number().int(), atrasados: z.number().int(), nunca: z.number().int(),
    bytesTotal: z.number().int(), horasAteAtrasado: z.number().int(),
  }),
  itens: z.array(z.object({
    licencaId: z.string(), clienteId: z.string(), nomeCliente: z.string(), email: z.string(), plano: z.string().nullable(),
    statusLicenca: z.string(), isTrial: z.boolean(), nomeDispositivo: z.string().nullable(), elegivel: z.boolean(),
    situacao: z.enum(['EM_DIA', 'ATRASADO', 'NUNCA', 'NAO_ELEGIVEL']), horasDesdeUltimo: z.number().int().nullable(),
    falhas7Dias: z.number().int(), prefixo: z.string(), ciclo: z.string().nullable(),
    full: z.object({ tamanhoBytes: z.number().int(), geradoEm: data, hwid: z.string().nullable(), chave: z.string() }).nullable(),
    corrente: z.object({
      elos: z.number().int(), bytes: z.number().int(), ultimaSequencia: z.number().int(),
      lista: z.array(z.object({ sequencia: z.number().int(), bytes: z.number().int(), geradoEm: data })),
    }),
  })),
})

export const respostaDosEventos = z.object({
  licencaId: z.string(),
  prefixo: z.string(),
  eventos: z.array(evento.extend({ id: z.string() })),
})

export const respostaDoDownload = z.object({
  url: z.string(), chave: z.string(), tipo: tipoNaSaida, ciclo: z.string(), sequencia: z.number().int(),
  tamanhoBytes: z.number().int(), geradoEm: data, expiraEm: data, nomeArquivo: z.string(),
})

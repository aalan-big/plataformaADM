// ============================================================================
// Schemas Zod das rotas /v2/fiscal (fiscal FIS-01 §6.9; FIS-02 a FIS-04
// acrescentam os seus).
//
// ENTRADA: o pipe global da plataforma confere o corpo com estes schemas; o que
// estiver fora vira 422 ENTRADA_INVALIDA com a lista de TODOS os campos de uma vez.
//
// SAÍDA: documentam a resposta no OpenAPI. São FECHADOS e com os NOSSOS nomes
// (camelCase, PT-BR): um campo novo que a NotaBig criar não aparece até ser
// acrescentado aqui (regra api-contract §8).
// ============================================================================
import { createZodDto } from 'nestjs-zod'
import { z } from 'zod'
import { PADRAO_DO_CNPJ } from '../dominio/cnpj'
import { MENSAGEM_DO_CNPJ } from '../dominio/erros'
import { CORRECAO, JUSTIFICATIVA } from '../dominio/evento'
import {
  anoAtualEmSaoPaulo, MAXIMO_DE_NUMEROS_POR_FAIXA, NUMERO_MAXIMO_DA_FAIXA, PRIMEIRO_ANO, SERIE_MAXIMA, UFS,
} from '../dominio/inutilizacao'
import { TAMANHO_MAXIMO_DA_REF } from '../dominio/referencia'

// GET /v2/fiscal/eu — de quem é o token da plataforma na NotaBig e quando vence.
export const respostaDoEu = z.object({
  id: z.number().int(),
  nome: z.string(),
  permissoes: z.array(z.string()).describe('TODAS as permissões do token, na ordem da NotaBig (ex.: nfe:emitir)'),
  tokenVenceEm: z.string().describe('Vencimento do token, ISO 8601'),
  aviso: z.string().nullable().describe('Texto quando o token vence em FISCAL_AVISO_VENCIMENTO_DIAS dias ou menos; senão null'),
})

// ── Pedido de nota (fiscal FIS-03 §6.5) ───────────────────────────────────────────
// A ENTRADA segue os nomes da NotaBig (snake_case): o corpo tem dezenas de campos e a
// lista completa ainda foi pedida à NotaBig (N8). Aqui só barramos o que com CERTEZA está
// errado; o resto passa sem alteração ("looseObject" em todos os níveis) e a NotaBig confere.

const OBRIGATORIO = 'Campo obrigatório.'

// Escolhe a mensagem do erro: "Campo obrigatório." quando o valor nem veio (ou veio null);
// senão a mensagem do tipo errado. (O Zod chama esta função com o "problema" encontrado.)
const seAusente = (mensagemDoTipo: string) => (problema: { input?: unknown }) =>
  problema.input === undefined || problema.input === null ? OBRIGATORIO : mensagemDoTipo

// Texto que NÃO pode chegar como número: 11222333000181 (número JSON) perde o zero à esquerda
// em outros casos (CEP, IE) e não é o formato da NotaBig. A mensagem explica o porquê.
const texto = (mensagemSeNumero: string) => z.string({ error: seAusente(mensagemSeNumero) })

// CNPJ: texto com 14 dígitos (premissa DV-23: só dígitos; o alfanumérico está perguntado à NotaBig).
const cnpj = texto('O CNPJ deve ser enviado entre aspas.').regex(/^\d{14}$/, 'O CNPJ deve ter 14 dígitos.')

// Presença obrigatória, sem dizer o tipo (o tipo é da NotaBig: lacuna N8, decisão D-2).
const presente = z.unknown().refine(valor => valor !== undefined && valor !== null, OBRIGATORIO)

// Endereço: se CEP e número vierem, são texto (número JSON perde o zero à esquerda).
const endereco = z.looseObject({
  cep: texto('O CEP deve ser enviado entre aspas.').optional(),
  numero: texto('O número do endereço deve ser enviado entre aspas.').optional(),
}, { error: seAusente('O endereço deve ser um objeto.') })

const emitente = z.looseObject({
  cnpj,
  razao_social: texto('A razão social deve ser um texto.'),
  inscricao_estadual: texto('A inscrição estadual deve ser enviada entre aspas.'),
  codigo_regime_tributario: presente,
  endereco,
}, { error: seAusente('O emitente deve ser um objeto.') })

const destinatario = z.looseObject({
  cnpj: cnpj.optional(),
  cpf: texto('O CPF deve ser enviado entre aspas.').optional(),
  inscricao_estadual: texto('A inscrição estadual deve ser enviada entre aspas.').optional(),
  endereco: endereco.optional(),
}, { error: seAusente('O destinatário deve ser um objeto.') })

// Inteiro positivo (número e série DA NOTA; premissa DV-14: são inteiros, como na resposta da NotaBig).
const inteiroPositivo = (mensagem: string) => z.number({ error: seAusente(mensagem) }).int(mensagem).positive(mensagem)

const mensagemDaRef = `A ref deve ter de 1 a ${TAMANHO_MAXIMO_DA_REF} caracteres.`

// O schema do pedido. "refObrigatoria": false na conferência (esta spec), true na emissão (FIS-04).
// "numeroObrigatorio" (FIS-07): true na conferência (ela não aloca número, DV-54); false na emissão,
// onde, sem o número, a plataforma usa o próximo do contador da série.
export function esquemaDoPedidoDeNota(refObrigatoria: boolean, numeroObrigatorio = true) {
  const numero = inteiroPositivo('O número da nota deve ser um inteiro positivo.')
  const ref = z.string({ error: seAusente(mensagemDaRef) }).min(1, mensagemDaRef).max(TAMANHO_MAXIMO_DA_REF, mensagemDaRef)
  return z
    .looseObject({
      ref: refObrigatoria ? ref : ref.optional(),
      ambiente: z.literal([1, 2], { error: seAusente('O ambiente deve ser 1 (produção) ou 2 (homologação).') }),
      modelo: z.literal([55, 65], { error: seAusente('O modelo deve ser 55 (NF-e) ou 65 (NFC-e).') }),
      numero: numeroObrigatorio ? numero : numero.optional(),
      serie: inteiroPositivo('A série da nota deve ser um inteiro positivo.'),
      natureza_operacao: texto('A natureza da operação deve ser um texto.').refine(valor => valor.trim() !== '', OBRIGATORIO),
      consumidor_final: presente,
      presenca_comprador: presente,
      modalidade_frete: presente,
      emitente,
      destinatario: destinatario.optional(), // obrigatório só na NF-e: conferido logo abaixo
      items: z.array(z.unknown(), { error: seAusente('Os itens devem ser uma lista.') }).min(1, 'Informe ao menos um item.'),
      formas_pagamento: z.array(z.unknown(), { error: seAusente('As formas de pagamento devem ser uma lista.') })
        .min(1, 'Informe ao menos uma forma de pagamento.'),
    })
    // NF-e (modelo 55) sempre tem destinatário. "when: () => true" faz esta regra rodar mesmo
    // quando outro campo já falhou: assim TODOS os problemas voltam na mesma resposta.
    .refine(pedido => pedido.modelo !== 55 || pedido.destinatario !== undefined, {
      message: OBRIGATORIO, path: ['destinatario'], when: () => true,
    })
}

// O corpo do POST /v2/fiscal/nfe/conferir (a ref é opcional aqui).
export class PedidoDeConferenciaDto extends createZodDto(esquemaDoPedidoDeNota(false)) {}

// POST /v2/fiscal/nfe/conferir — o resultado da conferência, nos nossos nomes.
export const respostaDaConferencia = z.object({
  confere: z.boolean(),
  modelo: z.number().int(),
  chave: z.string().describe('Chave de acesso de 44 dígitos (muda a cada conferência)'),
  xml: z.string().describe('A nota montada, SEM assinatura'),
  itens: z.array(z.unknown()).describe('Itens calculados pela NotaBig, com as chaves em camelCase'),
  totais: z.record(z.string(), z.unknown()).describe('Totais calculados pela NotaBig, com as chaves em camelCase'),
})

// ── Certificado A1 (fiscal FIS-02 §4.1 e §6.6) ───────────────────────────────────

// Base64 "de verdade": só o alfabeto do base64, "=" só no fim e tamanho múltiplo de 4.
const BASE64 = /^(?:[A-Za-z0-9+/]{4})*(?:[A-Za-z0-9+/]{2}==|[A-Za-z0-9+/]{3}=)?$/
// 50 KB do ARQUIVO .pfx decodificado (premissa N9, decisão D-1).
export const LIMITE_DO_PFX = 51_200
const MENSAGEM_DO_BASE64 = 'O certificado deve ser o arquivo .pfx em base64.'
const MENSAGEM_DA_SENHA = 'Informe a senha do certificado.'

// Quantos bytes o base64 vira, SEM decodificar: cada 4 letras viram 3 bytes, menos o "=" do fim.
const bytesDecodificados = (b64: string) => (b64.length / 4) * 3 - (b64.endsWith('==') ? 2 : b64.endsWith('=') ? 1 : 0)

// CNPJ: texto com 14 dígitos (no corpo do POST e no caminho do GET).
const cnpjDoCertificado = z.string({ error: MENSAGEM_DO_CNPJ }).regex(PADRAO_DO_CNPJ, MENSAGEM_DO_CNPJ)

// POST /v2/fiscal/certificados — os mesmos nomes do cadastro da NotaBig (já em PT-BR, uma palavra).
export class EnvioDeCertificadoDto extends createZodDto(
  z.object({
    cnpj: cnpjDoCertificado,
    certificado: z.string({ error: MENSAGEM_DO_BASE64 })
      .min(4, MENSAGEM_DO_BASE64) //            vazio não é certificado
      .regex(BASE64, MENSAGEM_DO_BASE64)
      .refine(b64 => bytesDecodificados(b64) <= LIMITE_DO_PFX, 'O arquivo do certificado passa de 50 KB.'),
    senha: z.string({ error: MENSAGEM_DA_SENHA }).min(1, MENSAGEM_DA_SENHA).max(256, MENSAGEM_DA_SENHA), // D-2
  }),
) {}

// GET /v2/fiscal/certificados/{cnpj} — o parâmetro do caminho também passa pelo pipe (422 se inválido).
export class ParametroDoCnpjDto extends createZodDto(z.object({ cnpj: cnpjDoCertificado })) {}

// Saída das duas rotas: o certificado ativo, nos nossos nomes. O arquivo e a senha NUNCA voltam.
export const respostaDoCertificado = z.object({
  cnpj: z.string(),
  titular: z.string(),
  numeroSerie: z.string(),
  impressaoDigital: z.string().describe('SHA-256 do certificado, em hexadecimal'),
  validoDe: z.string().describe('ISO 8601'),
  validoAte: z.string().describe('ISO 8601'),
  venceEmDias: z.number().int().describe('Calculado pela NotaBig'),
  aviso: z.string().nullable().describe('Texto quando faltam FISCAL_AVISO_VENCIMENTO_DIAS dias ou menos; senão null'),
})

// ── Emissão e consulta (fiscal FIS-04 §4.1, §4.2 e §6.9) ────────────────────────

// POST /v2/fiscal/nfe — o mesmo pedido da conferência, com a ref OBRIGATÓRIA.
// FIS-07: o "numero" é opcional na emissão (sem ele, a plataforma aloca o próximo da série).
export class PedidoDeEmissaoDto extends createZodDto(esquemaDoPedidoDeNota(true, false)) {}

// GET /v2/fiscal/nfe/{ref}?cnpj= — a ref no caminho e o CNPJ na query (obrigatório na nossa rota,
// para evitar o 409 "a ref existe em mais de um CNPJ" da NotaBig).
export class ParametroDaRefDto extends createZodDto(
  z.object({ ref: z.string().min(1, mensagemDaRef).max(TAMANHO_MAXIMO_DA_REF, mensagemDaRef) }),
) {}
export class ConsultaPorCnpjDto extends createZodDto(z.object({ cnpj: cnpjDoCertificado })) {}

// As situações do nosso registro (maiúsculas).
const situacao = z.enum(['ENVIANDO', 'PROCESSANDO', 'AUTORIZADA', 'REJEITADA', 'DENEGADA', 'CANCELADA', 'RECUSADA'])

// O nosso registro da nota (só com FISCAL_ANEXAR_REGISTRO=true). Datas em ISO 8601.
const registroDaNota = z.object({
  id: z.string(), cnpjEmitente: z.string(), modelo: z.number().int(), ambiente: z.number().int(),
  ref: z.string(), serie: z.number().int(), numero: z.number().int(), situacao,
  chave: z.string().nullable(), protocolo: z.string().nullable(), codigoSefaz: z.string().nullable(),
  motivo: z.string().nullable(), idDaRequisicao: z.string().nullable(),
  criadaEm: z.string(), atualizadaEm: z.string(),
})

// Os 9 campos da nota como a NotaBig descreve, nos nossos nomes. Recorte comum da emissão, da
// consulta (FIS-04) e dos eventos (FIS-05); extrair não muda a resposta da emissão nem da consulta.
const camposDaNota = z.object({
  ref: z.string(),
  situacao: situacao.exclude(['ENVIANDO', 'RECUSADA']).describe('Só as situações que a NotaBig devolve'),
  codigoSefaz: z.string().nullable(),
  motivo: z.string().nullable(),
  chave: z.string().nullable(),
  serie: z.number().int(),
  numero: z.number().int(),
  protocolo: z.string().nullable().describe('null enquanto PROCESSANDO'),
  modelo: z.number().int(),
})

// Saída da emissão e da consulta, nos nossos nomes.
export const respostaDaNota = camposDaNota.extend({
  jaExistia: z.boolean().nullable().describe('Só a emissão traz; null na consulta'),
  orientacao: z.string().nullable().describe('Com PROCESSANDO: como consultar de novo; senão null'),
  registro: registroDaNota.nullable().describe('O nosso registro, com FISCAL_ANEXAR_REGISTRO=true; senão null'),
})

// ── Eventos da nota: cancelamento e carta de correção (fiscal FIS-05 §4 e §6.9) ──

// Texto com limite contado DEPOIS de tirar os espaços das pontas ("trim"). O texto que segue
// para o caso de uso já vem sem esses espaços.
const textoEntre = (minimo: number, maximo: number, nome: string) => {
  const mensagem = `${nome} deve ter de ${minimo} a ${maximo} caracteres.`
  return z.string({ error: mensagem }).trim().min(minimo, mensagem).max(maximo, mensagem)
}

// POST /v2/fiscal/nfe/{ref}/cancelamento — o cnpj é obrigatório na nossa rota (D-1).
export class PedidoDeCancelamentoDto extends createZodDto(z.object({
  cnpj: cnpjDoCertificado,
  justificativa: textoEntre(JUSTIFICATIVA.minimo, JUSTIFICATIVA.maximo, 'A justificativa'),
})) {}

// POST /v2/fiscal/nfe/{ref}/carta-correcao — só NF-e; a carta mais recente substitui as anteriores.
export class PedidoDeCartaDto extends createZodDto(z.object({
  cnpj: cnpjDoCertificado,
  correcao: textoEntre(CORRECAO.minimo, CORRECAO.maximo, 'A correção'),
})) {}

// Código, motivo e protocolo DO EVENTO (diferentes dos da autorização, que ficam fora).
const dadosDoEvento = z.object({ codigoSefaz: z.string().nullable(), motivo: z.string().nullable(), protocolo: z.string().nullable() })

// O nosso registro do evento (só com FISCAL_ANEXAR_REGISTRO=true). O hashDoTexto NÃO sai (não serve ao admin).
export const registroDoEvento = z.object({
  id: z.string(), notaId: z.string().nullable(), cnpjEmitente: z.string(), ref: z.string(),
  tipo: z.enum(['CANCELAMENTO', 'CARTA_DE_CORRECAO']), ordem: z.number().int(), sequencia: z.number().int().nullable(),
  situacao: z.enum(['ENVIANDO', 'REGISTRADO', 'RECUSADO']), codigoSefaz: z.string().nullable(), motivo: z.string().nullable(),
  protocolo: z.string().nullable(), idDaRequisicao: z.string().nullable(), criadoEm: z.string(), atualizadoEm: z.string(),
})

// Saída do cancelamento: a nota (campos DA AUTORIZAÇÃO) + o cancelamento + os registros. Fechada (api-contract §8).
export const respostaDoCancelamento = camposDaNota.extend({
  jaEstavaCancelada: z.boolean().describe('true quando a nota já estava cancelada antes deste pedido'),
  cancelamento: dadosDoEvento.describe('Código, motivo e protocolo DO CANCELAMENTO (os de fora são da autorização)'),
  registro: registroDaNota.nullable().describe('O nosso registro da nota, com FISCAL_ANEXAR_REGISTRO=true; senão null'),
  evento: registroDoEvento.nullable().describe('O nosso registro do evento, com FISCAL_ANEXAR_REGISTRO=true; senão null'),
})

// Saída da carta: a nota + a carta (com a sequência, quando a NotaBig informa: DV-41).
export const respostaDaCarta = camposDaNota.extend({
  cartaDeCorrecao: dadosDoEvento.extend({
    sequencia: z.number().int().nullable().describe('Sequência da carta na Sefaz (1 a 20); null quando a NotaBig não informa'),
  }),
  registro: registroDaNota.nullable().describe('O nosso registro da nota, com FISCAL_ANEXAR_REGISTRO=true; senão null'),
  evento: registroDoEvento.nullable().describe('O nosso registro do evento, com FISCAL_ANEXAR_REGISTRO=true; senão null'),
})

// ── Arquivos dos eventos (fiscal FIS-06 parte B) ──────────────────────────────────

const MENSAGEM_DA_SEQUENCIA = 'A sequência deve ser um número inteiro de 1 a 20.'

// GET /v2/fiscal/nfe/{ref}/carta-correcao/{sequencia}/xml|pdf — a ref e a sequência da carta.
// O caminho da URL é sempre TEXTO: "z.coerce.number()" converte "3" em 3 antes de conferir
// (e "abc" vira NaN, que falha). Só inteiros de 1 a 20 (a Sefaz aceita no máximo 20 cartas).
export class ParametroDaCartaDto extends createZodDto(z.object({
  ref: z.string().min(1, mensagemDaRef).max(TAMANHO_MAXIMO_DA_REF, mensagemDaRef),
  sequencia: z.coerce.number({ error: MENSAGEM_DA_SEQUENCIA }).int(MENSAGEM_DA_SEQUENCIA).min(1, MENSAGEM_DA_SEQUENCIA).max(20, MENSAGEM_DA_SEQUENCIA),
})) {}

// ── Inutilização (fiscal FIS-07 §4.4, parte b) ────────────────────────────────────
// Corpo em camelCase (D-7); a infra traduz para os nomes da NotaBig (numero_inicial...).

const MENSAGEM_DA_UF = 'A UF deve ser uma das 27 siglas, em maiúsculas (ex.: CE).'
const MENSAGEM_DA_SERIE_INUTILIZACAO = `A série deve ser um número inteiro de 0 a ${SERIE_MAXIMA}.`
const MENSAGEM_DO_NUMERO_DA_FAIXA = `O número deve ser um inteiro de 1 a ${NUMERO_MAXIMO_DA_FAIXA}.`
const MENSAGEM_DO_ANO = 'O ano deve ser de 2006 até o ano atual.'

// Inteiro dentro de um intervalo, com a mesma mensagem para tipo errado e fora do intervalo.
const inteiroEntre = (minimo: number, maximo: number, mensagem: string) =>
  z.number({ error: mensagem }).int(mensagem).min(minimo, mensagem).max(maximo, mensagem)

// POST /v2/fiscal/nfe/inutilizacao
export class PedidoDeInutilizacaoDto extends createZodDto(z.object({
  cnpj: cnpjDoCertificado,
  uf: z.enum(UFS, { error: MENSAGEM_DA_UF }),
  ambiente: z.literal([1, 2], { error: 'O ambiente deve ser 1 (produção) ou 2 (homologação).' }),
  modelo: z.literal([55, 65], { error: 'O modelo deve ser 55 (NF-e) ou 65 (NFC-e).' }).default(55), // padrão: NF-e
  serie: inteiroEntre(0, SERIE_MAXIMA, MENSAGEM_DA_SERIE_INUTILIZACAO),
  numeroInicial: inteiroEntre(1, NUMERO_MAXIMO_DA_FAIXA, MENSAGEM_DO_NUMERO_DA_FAIXA),
  numeroFinal: inteiroEntre(1, NUMERO_MAXIMO_DA_FAIXA, MENSAGEM_DO_NUMERO_DA_FAIXA),
  // Opcional: sem ele, o ano atual de São Paulo. Não pode ser do futuro (o caso de uso confere de novo com o relógio).
  ano: inteiroEntre(PRIMEIRO_ANO, 9999, MENSAGEM_DO_ANO)
    .refine(ano => ano <= anoAtualEmSaoPaulo(new Date()), MENSAGEM_DO_ANO)
    .optional(),
  justificativa: textoEntre(JUSTIFICATIVA.minimo, JUSTIFICATIVA.maximo, 'A justificativa'),
})
  // A faixa: o fim não vem antes do início e tem no máximo 1000 números (D-8). "when: () => true" roda
  // estas regras mesmo quando outro campo falhou: TODOS os problemas voltam na mesma resposta.
  .refine(p => !(typeof p.numeroInicial === 'number' && typeof p.numeroFinal === 'number') || p.numeroFinal >= p.numeroInicial, {
    message: 'O número final deve ser maior ou igual ao inicial.', path: ['numeroFinal'], when: () => true,
  })
  .refine(p => !(typeof p.numeroInicial === 'number' && typeof p.numeroFinal === 'number') || p.numeroFinal - p.numeroInicial + 1 <= MAXIMO_DE_NUMEROS_POR_FAIXA, {
    message: `A faixa pode ter no máximo ${MAXIMO_DE_NUMEROS_POR_FAIXA} números por pedido.`, path: ['numeroFinal'], when: () => true,
  })) {}

// O nosso registro da faixa (só com FISCAL_ANEXAR_REGISTRO=true). A justificativa não volta (o admin acabou de mandá-la).
const registroDaInutilizacao = z.object({
  id: z.string(), cnpjEmitente: z.string(), uf: z.string(), ambiente: z.number().int(), modelo: z.number().int(),
  serie: z.number().int(), ano: z.number().int(), numeroInicial: z.number().int(), numeroFinal: z.number().int(),
  situacao: z.enum(['ENVIANDO', 'INUTILIZADA', 'RECUSADA']), codigoSefaz: z.string().nullable(), motivo: z.string().nullable(),
  protocolo: z.string().nullable(), idDaRequisicao: z.string().nullable(), criadaEm: z.string(), atualizadaEm: z.string(),
})

export const respostaDaInutilizacao = z.object({
  cnpjEmitente: z.string(), ambiente: z.number().int(), modelo: z.number().int(), serie: z.number().int(), ano: z.number().int(),
  numeroInicial: z.number().int(), numeroFinal: z.number().int(),
  jaEstavaInutilizada: z.boolean().describe('true quando a faixa já estava inutilizada antes deste pedido'),
  codigoSefaz: z.string().nullable(), motivo: z.string().nullable(),
  protocolo: z.string().nullable().describe('null quando a Sefaz disse que a faixa já estava inutilizada (563/206)'),
  registro: registroDaInutilizacao.nullable().describe('O nosso registro da faixa, com FISCAL_ANEXAR_REGISTRO=true; senão null'),
})

// ── Numeração (fiscal FIS-07 §4.2 e §4.3, parte a) ────────────────────────────────

const MENSAGEM_DA_SERIE_DA_NOTA = `A série deve ser um número inteiro de 1 a ${SERIE_MAXIMA}.`
const MENSAGEM_DO_PROXIMO = `O próximo número deve ser um inteiro de 1 a ${NUMERO_MAXIMO_DA_FAIXA}.`

// A série na QUERY do GET: tudo chega como texto, por isso "z.coerce" (converte "2" em 2).
export class ConsultaDaNumeracaoDto extends createZodDto(z.object({
  ambiente: z.coerce.number({ error: 'O ambiente deve ser 1 ou 2.' }).pipe(z.literal([1, 2], { error: 'O ambiente deve ser 1 ou 2.' })),
  modelo: z.coerce.number({ error: 'O modelo deve ser 55 ou 65.' }).pipe(z.literal([55, 65], { error: 'O modelo deve ser 55 ou 65.' })),
  serie: z.coerce.number({ error: MENSAGEM_DA_SERIE_DA_NOTA }).int(MENSAGEM_DA_SERIE_DA_NOTA).min(1, MENSAGEM_DA_SERIE_DA_NOTA).max(SERIE_MAXIMA, MENSAGEM_DA_SERIE_DA_NOTA),
})) {}

// PUT /v2/fiscal/numeracao/{cnpj} — semear ou avançar o contador da série (JSON: números de verdade).
export class SementeDaNumeracaoDto extends createZodDto(z.object({
  ambiente: z.literal([1, 2], { error: 'O ambiente deve ser 1 ou 2.' }),
  modelo: z.literal([55, 65], { error: 'O modelo deve ser 55 ou 65.' }),
  serie: inteiroEntre(1, SERIE_MAXIMA, MENSAGEM_DA_SERIE_DA_NOTA),
  proximoNumero: inteiroEntre(1, NUMERO_MAXIMO_DA_FAIXA, MENSAGEM_DO_PROXIMO),
})) {}

// Saída do GET e do PUT: o contador e os números que ficaram sem nota (até 200).
export const respostaDaNumeracao = z.object({
  cnpjEmitente: z.string(), ambiente: z.number().int(), modelo: z.number().int(), serie: z.number().int(),
  numeroInicial: z.number().int().describe('A semente: daqui para baixo a plataforma não sabe nada'),
  proximoNumero: z.number().int().describe('O próximo número que a plataforma vai dar'),
  numerosParaInutilizar: z.array(z.object({
    numero: z.number().int(),
    situacao: z.enum(['SEM_REGISTRO', 'RECUSADA', 'REJEITADA']),
    ref: z.string().nullable(),
  })).describe('Números sem nota (até 200, em ordem crescente): inutilize ou reaproveite'),
  haMaisNumeros: z.boolean().describe('true quando há mais de 200 números sem nota'),
  atualizadaEm: z.string(),
})

// ── Interface do ERP (fiscal FIS-09 §4) ───────────────────────────────────────────
// As rotas /v2/erp/fiscal reaproveitam os esquemas de ENTRADA e de SAÍDA do painel. Só mudam duas
// coisas: o cancelamento e a carta NÃO têm o "cnpj" no corpo (o CNPJ é o da licença), e a "config" é nova.

// POST /v2/erp/fiscal/nfe/{ref}/cancelamento: só a justificativa.
export class PedidoDeCancelamentoDoErpDto extends createZodDto(z.object({
  justificativa: textoEntre(JUSTIFICATIVA.minimo, JUSTIFICATIVA.maximo, 'A justificativa'),
})) {}

// POST /v2/erp/fiscal/nfe/{ref}/carta-correcao: só o texto da correção.
export class PedidoDeCartaDoErpDto extends createZodDto(z.object({
  correcao: textoEntre(CORRECAO.minimo, CORRECAO.maximo, 'A correção'),
})) {}

// GET /v2/erp/fiscal/config: o fiscal desta licença está pronto? Tudo vem da ficha local, sem chamar a NotaBig.
// Nunca leva certificado, senha nem token (saída fechada: só estes campos).
export const respostaDaConfigDoErp = z.object({
  cnpj: z.string().nullable().describe('CNPJ da ficha da licença, formatado (12.345.678/0001-95); null se não há ficha'),
  ambiente: z.number().int().nullable().describe('Ambiente da ficha: 1 = produção, 2 = homologação; null se não há ficha'),
  ambienteLiberado: z.boolean().describe('A plataforma deixa emitir neste ambiente hoje? (FISCAL_AMBIENTES_LIBERADOS)'),
  moduloNfe: z.boolean().describe('A licença tem o módulo NFE vigente (plano ou extra)?'),
  certificado: z.object({
    situacao: z.string().describe('Situação do certificado na ficha (ATIVO, VENCIDO ou AUSENTE)'),
    venceEm: z.string().nullable().describe('Vencimento do certificado na ficha, ISO 8601'),
  }).nullable().describe('Da ficha local (a NotaBig não é consultada); null se não há ficha'),
  pronto: z.boolean().describe('true só quando não há nenhuma pendência'),
  pendencias: z.array(z.enum(['LICENCA_NAO_ATIVA', 'MODULO_NFE_AUSENTE', 'EMPRESA_NAO_CONFIGURADA', 'CERTIFICADO_VENCIDO', 'AMBIENTE_NAO_LIBERADO']))
    .describe('O que impede de emitir, em ordem fixa'),
})

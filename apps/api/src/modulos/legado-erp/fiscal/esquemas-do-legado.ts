// ============================================================================
// Cópia dos schemas Zod do FISCAL do legado (packages/schemas/src/fiscal/fiscal.schema.ts), usados
// para validar o corpo das rotas ANTIGAS /erp/fiscal/* exatamente como o legado valida.
//
// Por que cópia e não import: o apps/api roda compilado (node dist/main.js) e não consegue carregar o
// @startbig/schemas (mesmo motivo do backup). Um teste (testes/esquemas-fiscais-do-legado.test.ts)
// compara esta cópia com o original: se alguém mudar o schema no legado, o teste quebra e avisa.
//
// NÃO "melhore" nada aqui: as mensagens e as regras são contrato com o ERP instalado.
// ÚNICA diferença de propósito (FIS-13, Revisão 2): a inutilização exige "uf" (a NotaBig precisa dela).
// Os comentários longos do original ficaram só no original.
// ============================================================================
import { z } from 'zod'
import { UFS } from '../../fiscal'

// Referência da nota: vira chave de idempotência e caminho de URL, por isso o conjunto restrito de caracteres.
export const refNotaSchema = z.string()
  .trim()
  .min(1, { message: 'A referência (ref) é obrigatória.' })
  .max(50, { message: 'A referência (ref) deve ter no máximo 50 caracteres.' })
  .regex(/^[A-Za-z0-9._-]+$/, {
    message: 'A referência (ref) aceita apenas letras, números, ponto, hífen e underline.',
  })

// Cabeçalho X-Idempotency-Key.
export const chaveIdempotenciaSchema = z.string()
  .trim()
  .min(8, { message: 'A chave de idempotência deve ter ao menos 8 caracteres.' })
  .max(200, { message: 'A chave de idempotência deve ter no máximo 200 caracteres.' })

// Corpo da emissão: o payload passa INTEIRO (looseObject = campo desconhecido passa); só confere a ref e os itens.
export const emitirNotaSchema = z.object({
  ref: refNotaSchema,
  payload: z.looseObject({
    items: z.array(z.looseObject({})).min(1, 'A nota deve conter pelo menos um item.'),
  }),
})

export const cancelarNotaSchema = z.object({
  ref: refNotaSchema,
  // 15 caracteres é exigência da SEFAZ.
  justificativa: z.string().trim().min(15, 'A justificativa de cancelamento deve conter no mínimo 15 caracteres.'),
})

// Inutilização: sem ref e sem cnpj (o CNPJ sai da ficha da licença). "uf" é a mudança desta spec.
export const inutilizarSchema = z.looseObject({
  serie: z.coerce.number().int().min(0, 'Série inválida.').max(999, 'Série inválida.'),
  numero_inicial: z.coerce.number().int().min(1, 'O número inicial deve ser maior que zero.'),
  numero_final: z.coerce.number().int().min(1, 'O número final deve ser maior que zero.'),
  justificativa: z.string().trim().min(15, 'A justificativa de inutilização deve conter no mínimo 15 caracteres.'),
  ano: z.union([z.string(), z.number()]).optional(),
  // NOVO: a UF do emitente, em maiúsculas. Sem ela (ou com valor que não é UF): 400.
  uf: z.enum(UFS as unknown as [string, ...string[]], { error: 'A UF do emitente é obrigatória.' }),
}).refine(d => d.numero_final >= d.numero_inicial, {
  message: 'O número final não pode ser menor que o inicial.',
  path: ['numero_final'],
})

// Certificado A1: a senha NÃO leva trim (pode começar ou terminar com espaço).
export const enviarCertificadoSchema = z.object({
  arquivo_base64: z.string()
    .trim()
    .min(1, 'O arquivo do certificado é obrigatório.')
    .max(200_000, 'Arquivo de certificado acima do tamanho aceito.'),
  senha: z.string().min(1, 'A senha do certificado é obrigatória.'),
})

// Ativação: o emitente passa solto (looseObject); só o CNPJ é conferido aqui.
export const ativarEmissaoSchema = z.object({
  emitente: z.looseObject({
    cnpj: z.string().trim().min(1, 'O CNPJ do emitente é obrigatório.'),
  }),
  email: z.string().trim().max(255).optional().nullable(),
  telefone: z.string().trim().max(30).optional().nullable(),
  arquivo_base64: z.string()
    .trim()
    .min(1, 'O arquivo do certificado é obrigatório.')
    .max(200_000, 'Arquivo de certificado acima do tamanho aceito.'),
  senha: z.string().min(1, 'A senha do certificado é obrigatória.'),
  nfse_login_prefeitura: z.string().trim().max(120).optional().nullable(),
  nfse_senha_prefeitura: z.string().max(120).optional().nullable(),
})

// CSC da NFC-e (a rota responde 501 no sistema novo, mas o corpo é validado antes, como no legado).
export const cadastrarCscSchema = z.object({
  csc_id: z.string().trim().regex(/^\d{1,6}$/, 'O ID do CSC deve conter apenas dígitos (ex.: 000001).'),
  csc_token: z.string()
    .trim()
    .min(1, 'O código do CSC é obrigatório.')
    .max(200, 'O código do CSC está acima do tamanho aceito.'),
})

// Carta de correção (só NF-e).
export const cartaCorrecaoSchema = z.object({
  ref: refNotaSchema,
  correcao: z.string()
    .trim()
    .min(15, 'A correção deve conter no mínimo 15 caracteres.')
    .max(1000, 'A correção deve conter no máximo 1000 caracteres.'),
})

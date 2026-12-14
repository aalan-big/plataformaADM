// ============================================================================
// Configuração do sistema novo (acordo da plataforma D-04).
//
// Este é o ÚNICO arquivo do apps/api que lê process.env (regra backend-architecture §6).
// Ele confere cada variável com o Zod logo no boot: se faltar algo obrigatório,
// a API nem sobe — melhor falhar agora do que na primeira requisição.
//
// Nenhum segredo tem "valor de reserva" e nenhum valor é impresso no log (achado S3).
// ============================================================================
import { z } from 'zod'

// Texto obrigatório: diz o NOME da variável que falta, nunca o valor dela.
function obrigatoria(nome: string, tamanhoMinimo = 1) {
  const mensagem = tamanhoMinimo > 1
    ? `${nome} é obrigatória e precisa de ${tamanhoMinimo} caracteres ou mais`
    : `${nome} é obrigatória`
  // "error" vale para quando a variável nem existe; ".min" para quando existe mas é curta.
  return z.string({ error: mensagem }).min(tamanhoMinimo, mensagem)
}

// "a, b" vira ["a", "b"]; texto vazio vira [] (e não [""], que liberaria uma origem vazia).
const listaSeparadaPorVirgula = z
  .string()
  .default('')
  .transform(texto => texto.split(',').map(item => item.trim()).filter(Boolean))

// Variável de ambiente é sempre texto: "true"/"false" vira booleano de verdade.
const booleano = z.enum(['true', 'false']).default('false').transform(valor => valor === 'true')

// O formato esperado de cada variável. Os nomes são os mesmos do legado,
// para a VPS reaproveitar os valores que já existem.
export const esquemaDaConfiguracao = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  // Porta HTTP: 3002 (o legado usa 3001 e o painel 3000) — acordo D-03.
  PORT: z.coerce.number().int().positive().default(3002),
  DATABASE_URL: obrigatoria('DATABASE_URL'),
  // Segredo do token do painel (HS256). Curto demais é fácil de adivinhar.
  JWT_SECRET: obrigatoria('JWT_SECRET', 16),
  // Chave PÚBLICA RSA em base64, para conferir o token do ERP. A privada nunca entra aqui.
  LICENCA_PUBLIC_KEY: obrigatoria('LICENCA_PUBLIC_KEY'),
  CORS_ORIGINS: listaSeparadaPorVirgula,
  LOG_NIVEL: z.enum(['fatal', 'error', 'warn', 'info', 'debug']).default('info'),
  // Versão mínima do ERP (PLAT-04). Vazio = sem mínimo.
  ERP_VERSAO_MINIMA: z
    .string()
    .regex(/^\d+\.\d+\.\d+$/, 'ERP_VERSAO_MINIMA deve ter o formato 2.14.0')
    .optional()
    .or(z.literal('').transform(() => undefined)),
  // Bucket do backup. Opcionais: sem eles, as rotas de backup respondem BACKUP_NAO_CONFIGURADO.
  BACKUP_S3_BUCKET: z.string().optional(),
  BACKUP_S3_ACCESS_KEY_ID: z.string().optional(),
  BACKUP_S3_SECRET_ACCESS_KEY: z.string().optional(),
  BACKUP_S3_ENDPOINT: z.string().optional(),
  BACKUP_S3_REGION: z.string().default('auto'),
  BACKUP_S3_PATH_STYLE: z.enum(['true', 'false', '']).optional(),
  // Tarefas agendadas do backup: desligadas até a virada (acordo do backup D-18).
  BACKUP_TAREFAS_ATIVAS: booleano,
  // Envios por dia por licença. Valor inválido derruba o boot (PLAT-01 §7 decisão 2).
  BACKUP_LIMITE_DIARIO: z.coerce
    .number({ error: 'BACKUP_LIMITE_DIARIO deve ser um número inteiro positivo' })
    .int('BACKUP_LIMITE_DIARIO deve ser um número inteiro positivo')
    .positive('BACKUP_LIMITE_DIARIO deve ser um número inteiro positivo')
    .default(4),
})

// O tipo que o resto do código usa no lugar de process.env.
export type Configuracao = z.infer<typeof esquemaDaConfiguracao> & {
  // A chave pública já decodificada de base64 para texto PEM, pronta para o jsonwebtoken.
  licencaChavePublicaPem: string
}

// "Token" de injeção: o nome pelo qual os outros arquivos pedem a configuração ao Nest.
export const CONFIGURACAO = Symbol('Configuracao')

// Lê e confere as variáveis. Recebe o ambiente por parâmetro para os testes passarem um falso.
export function lerConfiguracao(ambiente: NodeJS.ProcessEnv = process.env): Configuracao {
  const resultado = esquemaDaConfiguracao.safeParse(ambiente)

  if (!resultado.success) {
    // Uma linha por problema, com o nome da variável. As mensagens são as nossas (acima),
    // que nunca incluem o valor recebido.
    const problemas = resultado.error.issues.map(problema => {
      const nome = problema.path.join('.')
      return problema.message.includes(nome) ? problema.message : `${nome}: ${problema.message}`
    })
    throw new Error(`Configuração inválida — a API não sobe:\n- ${problemas.join('\n- ')}`)
  }

  const dados = resultado.data
  return {
    ...dados,
    licencaChavePublicaPem: Buffer.from(dados.LICENCA_PUBLIC_KEY, 'base64').toString('utf8'),
  }
}

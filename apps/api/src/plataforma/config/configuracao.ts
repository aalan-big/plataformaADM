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

// A linha vazia do .env ("NOME=") vira "variável ausente", para valer o padrão (fiscal FIS-07).
// "preprocess" roda ANTES da conferência: o valor que segue para o schema já é undefined.
const vazioViraAusente = (valor: unknown) => (valor === '' ? undefined : valor)

// Texto opcional em que a linha vazia do .env ("NOME=") conta como "não preenchido".
// O vazio é conferido PRIMEIRO: se viesse depois, o z.string() já aceitaria o "" como texto.
const textoOpcional = z.literal('').transform(() => undefined).or(z.string().optional())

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

  // ── Fiscal (NotaBig) — fiscal FIS-01 §6.1 ──────────────────────────────────────
  // Opcionais: sem URL e token, a API sobe normalmente e as rotas /v2/fiscal respondem
  // 503 NOTABIG_NAO_CONFIGURADA (o mesmo jeito do backup sem bucket).
  // URL base da NotaBig, COM o /api/v1 no fim. Nesta fase, só o endereço de homologação.
  // ".or(z.literal(''))": a linha "NOTABIG_URL_BASE=" vazia do .env conta como "não preenchida".
  NOTABIG_URL_BASE: z.string().url('NOTABIG_URL_BASE deve ser uma URL').optional()
    .or(z.literal('').transform(() => undefined)),
  // Token da PLATAFORMA na NotaBig. Segredo: nunca vai para log nem para resposta.
  NOTABIG_TOKEN: textoOpcional,
  // Chave do ambiente de teste (cabeçalho X-Chave-Teste). Segredo. Vazia em produção.
  NOTABIG_CHAVE_TESTE: textoOpcional,
  // Tempo máximo de espera por chamada à NotaBig, em milissegundos (30000 aceito em 2026-12-12).
  NOTABIG_TIMEOUT_MS: z.coerce
    .number({ error: 'NOTABIG_TIMEOUT_MS deve ser um número inteiro positivo' })
    .int('NOTABIG_TIMEOUT_MS deve ser um número inteiro positivo')
    .positive('NOTABIG_TIMEOUT_MS deve ser um número inteiro positivo')
    .default(30000),
  // Ambientes fiscais que a plataforma aceita: "2" (só homologação, o padrão), "1" (só produção,
  // fiscal FIS-11) ou "1,2" (os dois). Qualquer outro valor derruba o boot (liberar produção sem querer seria grave).
  FISCAL_AMBIENTES_LIBERADOS: z.string().default('2').transform((texto, contexto) => {
    // "1, 2" vira [1, 2]; itens vazios são ignorados.
    const itens = texto.split(',').map(item => item.trim()).filter(Boolean)
    const ambientes = itens.map(Number)
    // Só existem 1 (produção) e 2 (homologação); lista vazia também é erro (nenhum ambiente liberado).
    if (ambientes.length === 0 || ambientes.some(ambiente => ambiente !== 1 && ambiente !== 2)) {
      contexto.addIssue({ code: 'custom', message: 'FISCAL_AMBIENTES_LIBERADOS deve ser "2", "1" ou "1,2"' })
      return z.NEVER // "z.NEVER" avisa ao Zod que este caminho já registrou o erro
    }
    // "new Set" tira os repetidos ("2,2" vira [2]).
    return [...new Set(ambientes)] as (1 | 2)[]
  }),
  // Quantos dias antes do vencimento (do token e do certificado) a resposta ganha o "aviso". Padrão 30.
  FISCAL_AVISO_VENCIMENTO_DIAS: z.coerce
    .number({ error: 'FISCAL_AVISO_VENCIMENTO_DIAS deve ser um número inteiro de 0 ou mais' })
    .int('FISCAL_AVISO_VENCIMENTO_DIAS deve ser um número inteiro de 0 ou mais')
    .min(0, 'FISCAL_AVISO_VENCIMENTO_DIAS deve ser um número inteiro de 0 ou mais')
    .default(30),
  // "true" preenche o campo "registro" das respostas de emissão e consulta (só em teste). Padrão false.
  FISCAL_ANEXAR_REGISTRO: booleano,
  // Segredo das URLs assinadas dos arquivos da nota nas rotas antigas do ERP (fiscal FIS-13 §6.6).
  // Mínimo de 32 caracteres; obrigatório quando a NotaBig está configurada (conferido logo abaixo).
  FISCAL_URL_ASSINADA_SEGREDO: textoOpcional,
  // Liga a tarefa que fecha notas paradas em ENVIANDO/PROCESSANDO (fiscal FIS-07 parte c). Nasce
  // DESLIGADA (padrão false), como as tarefas do backup. A linha vazia do .env também conta como false.
  FISCAL_RECONCILIACAO_ATIVA: z.preprocess(vazioViraAusente, booleano),
  // Só notas paradas há MAIS que estes minutos entram na tarefa (padrão 15, mínimo 5). Garante que uma
  // emissão em andamento nunca é mexida. Conferido também contra o NOTABIG_TIMEOUT_MS (logo abaixo).
  FISCAL_RECONCILIACAO_IDADE_MINIMA_MINUTOS: z.preprocess(vazioViraAusente, z.coerce
    .number({ error: 'FISCAL_RECONCILIACAO_IDADE_MINIMA_MINUTOS deve ser um número inteiro de 5 ou mais' })
    .int('FISCAL_RECONCILIACAO_IDADE_MINIMA_MINUTOS deve ser um número inteiro de 5 ou mais')
    .min(5, 'FISCAL_RECONCILIACAO_IDADE_MINIMA_MINUTOS deve ser um número inteiro de 5 ou mais')
    .default(15)),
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

  // Fiscal: URL e token da NotaBig andam juntos (FIS-01 D-2). Só um dos dois preenchido
  // é erro de digitação, não escolha. A mensagem cita os NOMES, nunca o valor.
  if (Boolean(dados.NOTABIG_URL_BASE) !== Boolean(dados.NOTABIG_TOKEN))
    throw new Error('Configuração inválida — a API não sobe:\n- NOTABIG_URL_BASE e NOTABIG_TOKEN devem ser preenchidas juntas')

  // Fiscal (FIS-13 §5.2): com a NotaBig ligada, as rotas antigas do ERP devolvem URLs assinadas de arquivo;
  // sem o segredo (ou com um segredo curto) a nota sairia SEM PDF e XML. Por isso a API não sobe. Só o NOME aparece.
  if (dados.NOTABIG_URL_BASE && (dados.FISCAL_URL_ASSINADA_SEGREDO ?? '').length < 32)
    throw new Error('Configuração inválida — a API não sobe:\n- FISCAL_URL_ASSINADA_SEGREDO é obrigatória (mínimo 32 caracteres) quando a NotaBig está configurada')

  // Fiscal (FIS-11 §6.2): a chave do ambiente de TESTE da NotaBig só existe no servidor de teste.
  // Produção liberada (1 na lista) com essa chave preenchida é configuração misturada: a API apontaria
  // para o servidor errado. Melhor não subir do que emitir no lugar errado. Só o NOME aparece.
  if (dados.FISCAL_AMBIENTES_LIBERADOS.includes(1) && dados.NOTABIG_CHAVE_TESTE)
    throw new Error('Configuração inválida — a API não sobe:\n- NOTABIG_CHAVE_TESTE deve ficar vazia quando FISCAL_AMBIENTES_LIBERADOS libera a produção (1)')

  // Fiscal (FIS-07 §6.3.2): a idade mínima da reconciliação tem de passar do tempo máximo de uma
  // chamada à NotaBig. Senão a tarefa poderia consultar uma nota que ainda está sendo emitida agora.
  if (dados.FISCAL_RECONCILIACAO_IDADE_MINIMA_MINUTOS * 60_000 <= dados.NOTABIG_TIMEOUT_MS)
    throw new Error('Configuração inválida — a API não sobe:\n- FISCAL_RECONCILIACAO_IDADE_MINIMA_MINUTOS (em minutos) deve ser maior que NOTABIG_TIMEOUT_MS (em milissegundos)')

  return {
    ...dados,
    licencaChavePublicaPem: Buffer.from(dados.LICENCA_PUBLIC_KEY, 'base64').toString('utf8'),
  }
}

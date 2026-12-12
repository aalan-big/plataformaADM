/**
 * Lógica do seed SÓ do usuário ADMIN (roda na build do Render).
 *
 * Por que esta lógica fica num arquivo separado do `seed-admin.ts`?
 *  - Aqui não há nenhum `import` de banco: tudo o que é "de fora" (variáveis de
 *    ambiente, banco, hash da senha, log) chega por parâmetro. Isso se chama
 *    INJEÇÃO DE DEPENDÊNCIA e permite testar com um banco falso, sem PostgreSQL.
 *  - O `seed-admin.ts` é só a "tomada na parede": liga o banco de verdade e chama
 *    a função daqui.
 *
 * Regras (decisão já tomada):
 *  1. Só roda com SEED_ADMIN_NA_BUILD=1 (a build local, de CI e da VPS não mexe em banco).
 *  2. Sem DATABASE_URL, ou com falha de conexão: avisa e termina SEM erro (o Render
 *     não pode falhar a build por causa do seed).
 *  3. Se já existe usuário com o e-mail, não altera nada (nunca sobrescreve a senha).
 *  4. Senha: vem de ADMIN_SENHA. Se não existir, gera uma aleatória forte e a imprime
 *     UMA vez no log. Se existir, usa e NUNCA imprime.
 *  5. Nunca apaga nada.
 */
import { randomBytes } from 'node:crypto'
import bcrypt from 'bcryptjs'

/** E-mail usado quando ADMIN_EMAIL não está definido. É um domínio fictício (".local"). */
export const EMAIL_ADMIN_PADRAO = 'admin@plataforma.local'

/** Custo do bcrypt. 10 é o mesmo do seed antigo, e o login (bcrypt.compare) lê qualquer custo. */
const CUSTO_BCRYPT = 10

/** Tempo máximo (ms) esperando o banco, para a build não ficar presa se o banco não responder. */
const LIMITE_MS_PADRAO = 30_000

/**
 * O pedacinho do Prisma que este seed usa. Declarar só o que precisamos deixa o
 * banco falso do teste pequeno e o código honesto sobre o que toca no banco:
 * só LER um usuário e CRIAR um usuário (nada de update nem delete).
 */
export interface BancoDoSeed {
  usuario: {
    findFirst(args: { where: { email: string } }): Promise<{ id: string } | null>
    create(args: {
      data: { nome: string; email: string; senha: string; tipoUsuario: 'ADMIN'; ativo: boolean }
    }): Promise<unknown>
  }
}

/** Tudo o que a função precisa receber de fora. */
export interface DependenciasDoSeed {
  /** As variáveis de ambiente (em produção: `process.env`). */
  env: Record<string, string | undefined>
  /** Abre o banco. Só é chamada depois de passar nas checagens (flag e DATABASE_URL). */
  abrirBanco: () => Promise<BancoDoSeed>
  /** Fecha a conexão ao final (opcional). */
  fecharBanco?: () => Promise<void>
  /** Mensagens normais. */
  log: (mensagem: string) => void
  /** Avisos (algo não deu certo, mas a build segue). */
  aviso: (mensagem: string) => void
  /** Gera o hash da senha. Padrão: bcryptjs com custo 10. Injetável para o teste ser rápido. */
  hash?: (senha: string) => Promise<string>
  /** Gera a senha aleatória. Padrão: crypto.randomBytes. Injetável para o teste. */
  gerarSenha?: () => string
  /** Tempo máximo esperando o banco, em ms. */
  limiteMs?: number
}

/** O que aconteceu, para o teste (e o chamador) conferirem. */
export type ResultadoDoSeed =
  | 'desligado' // SEED_ADMIN_NA_BUILD não estava ligada
  | 'sem-banco' // não há DATABASE_URL
  | 'criado' // criou o admin
  | 'ja-existe' // o e-mail já tinha usuário; nada foi alterado
  | 'falha' // erro de conexão ou do banco (avisado, sem derrubar a build)

/** Gera uma senha aleatória forte: 18 bytes = 144 bits de aleatoriedade, em 24 caracteres seguros. */
export function gerarSenhaAleatoria(): string {
  // randomBytes usa o gerador criptográfico do sistema (não é Math.random).
  // base64url usa só letras, números, "-" e "_": dá para copiar e colar sem surpresa.
  return randomBytes(18).toString('base64url')
}

/** Hash padrão: bcryptjs custo 10, o mesmo formato que o login confere. */
function hashPadrao(senha: string): Promise<string> {
  return bcrypt.hash(senha, CUSTO_BCRYPT)
}

/** Espera uma promessa, mas desiste (com erro) se passar do tempo. */
function comLimite<T>(promessa: Promise<T>, ms: number): Promise<T> {
  let relogio: NodeJS.Timeout
  const estouro = new Promise<never>((_, rejeitar) => {
    relogio = setTimeout(() => rejeitar(new Error(`o banco não respondeu em ${ms} ms`)), ms)
  })
  // Seja quem terminar primeiro; depois limpa o relógio para o processo poder encerrar.
  return Promise.race([promessa, estouro]).finally(() => clearTimeout(relogio))
}

/** Bloco bem visível com a senha gerada. Só é usado quando ADMIN_SENHA não existe. */
function blocoDaSenhaGerada(email: string, senha: string): string {
  const linha = '='.repeat(66)
  return [
    '',
    linha,
    '  ATENCAO: USUARIO ADMIN CRIADO COM SENHA GERADA AUTOMATICAMENTE',
    linha,
    `  e-mail: ${email}`,
    `  senha : ${senha}`,
    '',
    '  >> TROQUE ESTA SENHA APOS O 1o LOGIN. <<',
    '  >> Como ADMIN_SENHA nao esta definida, esta e a UNICA vez que a',
    '     senha aparece. Ela nao fica salva em lugar nenhum (so o hash',
    '     fica no banco). Se perder, defina ADMIN_SENHA e recrie o usuario.',
    linha,
    '',
  ].join('\n')
}

/**
 * Executa o seed do admin. Nunca lança erro: tudo o que dá errado vira aviso e
 * o resultado 'falha' (o chamador sai com código 0 de qualquer forma).
 */
export async function executarSeedAdmin(dep: DependenciasDoSeed): Promise<ResultadoDoSeed> {
  const { env, log, aviso } = dep

  // 1. Trava de segurança: sem a flag, não toca em banco nenhum.
  if (env.SEED_ADMIN_NA_BUILD !== '1') {
    log('[seed-admin] SEED_ADMIN_NA_BUILD não é "1": nada a fazer (o banco não foi tocado).')
    return 'desligado'
  }

  // 2. Sem DATABASE_URL não há onde criar o usuário. Avisa e segue (não derruba a build).
  if (!env.DATABASE_URL || !env.DATABASE_URL.trim()) {
    aviso('[seed-admin] DATABASE_URL não definida: seed do admin pulado. A build continua.')
    return 'sem-banco'
  }

  // E-mail: ADMIN_EMAIL (sem espaços nas pontas) ou o padrão fictício.
  const email = env.ADMIN_EMAIL?.trim() || EMAIL_ADMIN_PADRAO
  // Senha: ADMIN_SENHA (se vier em branco, conta como ausente).
  const senhaDoAmbiente = env.ADMIN_SENHA?.trim() ? env.ADMIN_SENHA : undefined

  const limiteMs = dep.limiteMs ?? LIMITE_MS_PADRAO
  const hash = dep.hash ?? hashPadrao
  const gerarSenha = dep.gerarSenha ?? gerarSenhaAleatoria

  try {
    const banco = await comLimite(dep.abrirBanco(), limiteMs)

    // 3. Idempotência: se o e-mail já existe, NÃO mexe em nada (nem na senha).
    const existente = await comLimite(banco.usuario.findFirst({ where: { email } }), limiteMs)
    if (existente) {
      log(`[seed-admin] Usuário ${email} já existe: nada foi alterado.`)
      return 'ja-existe'
    }

    // 4. Define a senha: a do ambiente, ou uma gerada agora.
    const senha = senhaDoAmbiente ?? gerarSenha()
    const senhaFoiGerada = senhaDoAmbiente === undefined

    // 5. Cria o usuário. Só o hash (nunca a senha pura) vai para o banco.
    await comLimite(
      banco.usuario.create({
        data: {
          nome: 'Administrador',
          email,
          senha: await hash(senha),
          tipoUsuario: 'ADMIN',
          ativo: true,
        },
      }),
      limiteMs,
    )

    log(`[seed-admin] Usuário ADMIN criado: ${email}`)
    // A senha só aparece no log quando fomos NÓS que a geramos.
    if (senhaFoiGerada) log(blocoDaSenhaGerada(email, senha))
    return 'criado'
  } catch (erro) {
    // Falha de conexão, tabela ainda inexistente, e-mail criado em paralelo... Nada disso
    // pode derrubar a build. Só a mensagem do erro é mostrada (sem a URL do banco).
    // Os erros do Prisma vêm em várias linhas (com um trecho de código); a última linha é a causa.
    const textoDoErro = erro instanceof Error ? erro.message : String(erro)
    const motivo = textoDoErro.trim().split('\n').pop() ?? textoDoErro
    aviso(`[seed-admin] Não foi possível criar o admin (${motivo}). A build continua.`)
    return 'falha'
  } finally {
    // Fecha a conexão para o processo poder terminar; ignora erro ao fechar.
    await dep.fecharBanco?.().catch(() => undefined)
  }
}

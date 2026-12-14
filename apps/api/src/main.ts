// ============================================================================
// Ponto de partida do sistema novo (apps/api). O PM2 roda o arquivo compilado
// (dist/main.js) — nada de ts-node nem --transpile-only (ADR-003).
// ============================================================================
import 'reflect-metadata' // precisa vir antes de qualquer decorator do Nest
import { NestFactory } from '@nestjs/core'
import helmet from 'helmet'
import { AppModule } from './app.module'
import { lerConfiguracao } from './plataforma/config/configuracao'
import { criarLogger, LoggerDoNest } from './plataforma/logs/logger'
import { conferirRotasNoBoot } from './plataforma/seguranca/conferir-rotas-no-boot'

async function iniciar() {
  // 1º confere a configuração: se faltar algo, para AQUI, antes de abrir a porta.
  const configuracao = lerConfiguracao()
  const logger = criarLogger(configuracao)

  // Cria o app usando o pino também para os logs internos do Nest.
  const app = await NestFactory.create(AppModule, { logger: new LoggerDoNest(logger) })

  // Quando o PM2 pedir para parar, o Nest fecha banco e agendador direito antes de sair.
  app.enableShutdownHooks()

  // O nginx fica na mesma máquina. "loopback" = só confiar no X-Forwarded-For quando quem
  // conecta é o próprio servidor (127.0.0.1). Assim o IP de cada loja chega certo ao limite
  // de requisições, e ninguém de fora consegue fingir outro IP (achado S6).
  app.getHttpAdapter().getInstance().set('trust proxy', 'loopback')

  // Cabeçalhos de segurança do navegador (clickjacking, MIME sniffing...), como no legado.
  app.use(helmet())

  // CORS: em produção, só as origens de CORS_ORIGINS chamam a API pelo navegador.
  // ERP e servidor do painel não passam por CORS (não são navegador).
  const ehProducao = configuracao.NODE_ENV === 'production'
  app.enableCors({
    origin: ehProducao ? (configuracao.CORS_ORIGINS.length ? configuracao.CORS_ORIGINS : false) : true,
    credentials: true,
  })

  // Monta tudo e confere que TODA rota declarou quem pode chamá-la. Faltou → não sobe.
  await app.init()
  conferirRotasNoBoot(app)

  await app.listen(configuracao.PORT)
  logger.info({ porta: configuracao.PORT }, 'api-nova no ar')
}

iniciar().catch(erro => {
  // Sem o logger (a própria configuração pode ser o problema): escreve direto e sai com erro.
  // A mensagem da configuração lista só NOMES de variáveis, nunca valores.
  console.error(erro instanceof Error ? erro.message : erro)
  process.exit(1)
})

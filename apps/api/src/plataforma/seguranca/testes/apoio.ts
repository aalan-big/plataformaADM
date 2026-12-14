// Peças de apoio dos testes de segurança: chaves de teste, tokens e um app com rotas falsas.
import { Controller, Get, Global, INestApplication, Module, Post, Req } from '@nestjs/common'
import { Test } from '@nestjs/testing'
import type { Request } from 'express'
import jwt from 'jsonwebtoken'
import { generateKeyPairSync } from 'node:crypto'
import { Writable } from 'node:stream'
import { CONFIGURACAO } from '../../config/configuracao'
import { HttpModule } from '../../http/http.module'
import { FormatoLegado } from '../../http/formato-legado.decorator'
import { LOGGER, criarLogger } from '../../logs/logger'
import { RotaDoAdmin, RotaDoErp, RotaDoErpLegada, RotaPublica } from '../decorators'
import { SegurancaModule } from '../seguranca.module'

// Par de chaves RSA e segredo HS256 gerados na hora, só para os testes.
export const chaves = generateKeyPairSync('rsa', {
  modulusLength: 2048,
  publicKeyEncoding: { type: 'spki', format: 'pem' },
  privateKeyEncoding: { type: 'pkcs8', format: 'pem' },
})
export const SEGREDO_DO_ADMIN = 'segredo-do-admin-para-testes'

// Configuração do app de teste. É um objeto comum: os testes podem mudar ERP_VERSAO_MINIMA.
export const configuracaoDeTeste = {
  JWT_SECRET: SEGREDO_DO_ADMIN,
  licencaChavePublicaPem: chaves.publicKey,
  ERP_VERSAO_MINIMA: undefined as string | undefined,
  LOG_NIVEL: 'fatal' as const,
}

// Token do ERP assinado com a chave privada (como o legado faz no /erp/conectar).
export function tokenDoErp(conteudo: object = { licencaId: 'lic-1', hwid: 'HWID-1' }, opcoes: jwt.SignOptions = {}) {
  return jwt.sign(conteudo, chaves.privateKey, { algorithm: 'RS256', expiresIn: '1h', ...opcoes })
}

// Token do painel assinado com o segredo HS256. O papel (role) é o do login do legado
// (tipoUsuario); por padrão é 'ADMIN'. Passe outro papel, ou null para um token SEM papel.
export function tokenDoAdmin(segredo = SEGREDO_DO_ADMIN, role: string | null = 'ADMIN') {
  return jwt.sign({ userId: 'adm-1', email: 'admin@example.com', ...(role === null ? {} : { role }) }, segredo, { algorithm: 'HS256', expiresIn: '1h' })
}

@Controller()
export class RotasDeTeste {
  @Get('v2/publica') @RotaPublica() publica() { return { ok: true } }
  @Get('v2/admin') @RotaDoAdmin() admin(@Req() req: Request) { return req.admin }
  @Get('v2/erp/teste') @RotaDoErp() erp(@Req() req: Request) { return req.erp }
}

// Rotas antigas: formato legado e sem exigir a versão do ERP.
@Controller('erp')
@FormatoLegado()
export class RotasLegadasDeTeste {
  @Post('teste') @RotaDoErpLegada() erp(@Req() req: Request) { return req.erp }
  // Rota do admin no formato antigo (como o backup do legado-erp que o painel chama).
  @Get('admin-legado') @RotaDoAdmin() adminLegado(@Req() req: Request) { return req.admin }
}

// Carimbo na classe, sobreposto no método.
@Controller('v2/misto')
@RotaDoAdmin()
export class RotasMistas {
  @Get('admin') herdado() { return { ok: true } }
  @Get('publica') @RotaPublica() sobreposto() { return { ok: true } }
}

@Global()
@Module({
  providers: [
    { provide: CONFIGURACAO, useValue: configuracaoDeTeste },
    { provide: LOGGER, useValue: criarLogger({ LOG_NIVEL: 'fatal' }, new Writable({ write(_p, _c, fim) { fim() } })) },
  ],
  exports: [CONFIGURACAO, LOGGER],
})
class BaseDeTeste {}

// Sobe o app de teste numa porta livre e devolve o app e o endereço.
export async function subirAppDeTeste(): Promise<{ app: INestApplication; url: string }> {
  const modulo = await Test.createTestingModule({
    imports: [BaseDeTeste, HttpModule, SegurancaModule],
    controllers: [RotasDeTeste, RotasLegadasDeTeste, RotasMistas],
  }).compile()
  const app = modulo.createNestApplication({ logger: false })
  app.getHttpAdapter().getInstance().set('trust proxy', 'loopback')
  await app.listen(0)
  return { app, url: await app.getUrl() }
}

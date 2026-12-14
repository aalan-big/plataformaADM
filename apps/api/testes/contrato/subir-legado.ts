// ============================================================================
// Sobe controllers do LEGADO num app Nest de teste (PLAT-07 §6.4).
//
// Fica fora de src/: o código de produção do sistema novo nunca importa o legado.
// O legado é importado em tempo de execução (importarDoLegado), por um caminho
// calculado. Assim o TypeScript do apps/api (strict) não segue o import para
// dentro do legado (strict: false), que daria erros de tipo que não são nossos.
// ============================================================================
import './chaves-de-teste' // precisa vir primeiro: põe as chaves no ambiente antes do legado carregar
import { Injectable, type CanActivate, type ExecutionContext, type INestApplication, type Provider, type Type, UnauthorizedException } from '@nestjs/common'
import { APP_GUARD } from '@nestjs/core'
import { Test } from '@nestjs/testing'
import jwt from 'jsonwebtoken'
import { resolve } from 'node:path'
import { chavesDeTeste } from './chaves-de-teste'

// Pasta src/ do legado.
const SRC_DO_LEGADO = resolve(__dirname, '../../../server/src')

// Carrega um arquivo do legado pelo caminho relativo a apps/server/src (ex.: 'features/backup/backup.service').
export async function importarDoLegado<T = Record<string, any>>(caminho: string): Promise<T> {
  return (await import(resolve(SRC_DO_LEGADO, caminho))) as T
}

// Guard de teste para as rotas do ERP. Faz o MESMO que o ErpLicencaGuard do legado
// (core/guards/erp-licenca.guard.ts), sem depender do DispositivoService (e-mail, Stripe):
// confere o token RS256 e, se o legado já tiver a LIC-05, recusa máquina revogada.
@Injectable()
export class GuardDoErpDeTeste implements CanActivate {
  async canActivate(contexto: ExecutionContext): Promise<boolean> {
    const req = contexto.switchToHttp().getRequest()
    const cabecalho: string | undefined = req.headers?.authorization
    // Mesmas mensagens do guard do legado.
    if (!cabecalho?.startsWith('Bearer ')) throw new UnauthorizedException('Token de licença não fornecido.')
    let conteudo: Record<string, unknown>
    try {
      conteudo = jwt.verify(cabecalho.slice(7), chavesDeTeste.publicKey, { algorithms: ['RS256'] }) as Record<string, unknown>
    } catch {
      throw new UnauthorizedException('Token de licença inválido ou expirado.')
    }
    // LIC-05: o legado ganha a função hwidEstaRevogado. Sem ela (main antes da LIC-05), não há essa regra.
    const banco = await import('@startbig/database')
    const hwidEstaRevogado = (banco as Record<string, unknown>).hwidEstaRevogado as undefined | ((l: string, h: string) => Promise<boolean>)
    if (hwidEstaRevogado && typeof conteudo.hwid === 'string' && (await hwidEstaRevogado(String(conteudo.licencaId), conteudo.hwid)))
      throw new UnauthorizedException({ codigo: 'LICENCA_HWID_REVOGADO', message: 'Esta máquina não é mais o servidor desta licença.' })
    req.erp = conteudo
    return true
  }
}

export interface OpcoesDoLegado {
  controllers: Type<unknown>[] // ex.: o ErpBackupController do legado
  providers?: Provider[] // os services do legado e os falsos (ex.: StorageService falso)
  guardsTrocados?: { guard: Type<CanActivate>; por: CanActivate }[] // ex.: ErpLicencaGuard → GuardDoErpDeTeste
}

// Monta o app com o filtro de erro e o AuthGuard global do legado, para os erros saírem iguais.
export async function subirLegadoEmMemoria(opcoes: OpcoesDoLegado): Promise<{ app: INestApplication; url: string }> {
  const { HttpExceptionFilter } = await importarDoLegado('core/filters/http-exception.filter')
  const { AuthGuard } = await importarDoLegado('core/guards/auth.guard')

  let construtor = Test.createTestingModule({
    controllers: opcoes.controllers,
    providers: [...(opcoes.providers ?? []), { provide: APP_GUARD, useClass: AuthGuard }],
  })
  for (const troca of opcoes.guardsTrocados ?? []) construtor = construtor.overrideGuard(troca.guard).useValue(troca.por)

  const app = (await construtor.compile()).createNestApplication({ logger: false })
  app.useGlobalFilters(new HttpExceptionFilter())
  await app.listen(0)
  return { app, url: await app.getUrl() }
}

// ============================================================================
// Conferência dos dois tipos de token (acordo da plataforma D-14).
//
// As mensagens são as mesmas do legado, palavra por palavra (core/guards/auth.guard.ts
// e erp-licenca.guard.ts), porque as rotas antigas precisam responder igual.
// O erro é o UnauthorizedException do Nest, como no legado: assim o formato antigo
// sai sem "codigo", e o filtro dá o código NAO_AUTENTICADO só no /v2.
// ============================================================================
import { UnauthorizedException } from '@nestjs/common'
import type { Request } from 'express'
import jwt from 'jsonwebtoken'

// Tira o token do cabeçalho "Authorization: Bearer <token>". Sem ele, devolve null.
function lerBearer(req: Request): string | null {
  const cabecalho = req.header('authorization')
  return cabecalho?.startsWith('Bearer ') ? cabecalho.slice(7) : null
}

// Token do painel (HS256 com JWT_SECRET).
export function verificarTokenDoAdmin(req: Request, segredo: string): NonNullable<Request['admin']> {
  const token = lerBearer(req)
  if (!token) throw new UnauthorizedException('Token não fornecido.')
  try {
    // algorithms fixo: aceita SÓ HS256, nunca o algoritmo que o próprio token disser.
    const conteudo = jwt.verify(token, segredo, { algorithms: ['HS256'] }) as Record<string, unknown>
    return {
      userId: typeof conteudo.userId === 'string' ? conteudo.userId : undefined,
      email: typeof conteudo.email === 'string' ? conteudo.email : undefined,
      role: typeof conteudo.role === 'string' ? conteudo.role : undefined,
    }
  } catch {
    throw new UnauthorizedException('Token inválido ou expirado.')
  }
}

// Token da licença (RS256, conferido com a chave PÚBLICA). Devolve só licencaId e hwid:
// o resto do token não é fonte de verdade para regra nenhuma (PLAT-04 §7 decisão 2).
export function verificarTokenDoErp(req: Request, chavePublicaPem: string): NonNullable<Request['erp']> {
  const token = lerBearer(req)
  if (!token) throw new UnauthorizedException('Token de licença não fornecido.')

  let conteudo: Record<string, unknown>
  try {
    // RS256 fixo: um token HS256 assinado com a chave pública (ataque conhecido) é recusado.
    conteudo = jwt.verify(token, chavePublicaPem, { algorithms: ['RS256'] }) as Record<string, unknown>
  } catch {
    throw new UnauthorizedException('Token de licença inválido ou expirado.')
  }

  // Token sem licença não serve para nada: trata como inválido.
  if (typeof conteudo.licencaId !== 'string' || !conteudo.licencaId)
    throw new UnauthorizedException('Token de licença inválido ou expirado.')

  return {
    licencaId: conteudo.licencaId,
    // O login sem máquina gera token sem hwid; aí vem null.
    hwid: typeof conteudo.hwid === 'string' && conteudo.hwid ? conteudo.hwid : null,
  }
}

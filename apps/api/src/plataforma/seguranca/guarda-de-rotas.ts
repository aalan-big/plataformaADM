// ============================================================================
// Guard global de segurança (acordo da plataforma D-13 e D-14).
//
// Um "guard" roda antes da rota e decide se a requisição pode passar. Este lê o
// carimbo da rota (decorators.ts) e confere o token certo. Rota sem carimbo é
// NEGADA: o padrão é fechado, não aberto.
// ============================================================================
import { Inject, Injectable, type CanActivate, type ExecutionContext } from '@nestjs/common'
import { Reflector } from '@nestjs/core'
import type { Request } from 'express'
import { CONFIGURACAO, type Configuracao } from '../config/configuracao'
import { ErroDeNegocio } from '../erros/erro-de-negocio'
import { QUEM_PODE_CHAMAR, type QuemPodeChamar } from './decorators'
import { verificarTokenDoAdmin, verificarTokenDoErp } from './verificar-tokens'
import { conferirVersaoDoErp } from './versao-do-erp'

// O valor de "tipoUsuario" (e, portanto, do "role" do token) que identifica um administrador.
const PAPEL_DO_ADMIN = 'ADMIN'

// 403: quem chamou provou quem é (token válido), mas não é administrador. O texto é o mesmo
// do RolesGuard do legado; o código SEM_PERMISSAO é novo e o painel decide por ele.
function semPermissao(): ErroDeNegocio {
  return new ErroDeNegocio('SEM_PERMISSAO', 'Acesso negado: Você não possui permissão para acessar este recurso.', 'PROIBIDO')
}

@Injectable()
export class GuardaDeRotas implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    @Inject(CONFIGURACAO) private readonly config: Pick<Configuracao, 'JWT_SECRET' | 'licencaChavePublicaPem' | 'ERP_VERSAO_MINIMA'>,
  ) {}

  canActivate(contexto: ExecutionContext): boolean {
    // Procura o carimbo primeiro no método; se não houver, na classe.
    const quem = this.reflector.getAllAndOverride<QuemPodeChamar | undefined>(QUEM_PODE_CHAMAR, [contexto.getHandler(), contexto.getClass()])
    const req = contexto.switchToHttp().getRequest<Request>()

    switch (quem) {
      case 'publico':
        return true
      case 'admin':
        req.admin = verificarTokenDoAdmin(req, this.config.JWT_SECRET) // lança 401 se inválido
        // Token válido NÃO basta: o login do legado assina o token com role = tipoUsuario, e só
        // "ADMIN" é administrador (DV-35). Qualquer outro papel (ou token sem papel) recebe 403.
        // É a mesma regra do RolesGuard do legado, que exige ADMIN quando a rota não pede outro papel.
        if (req.admin.role !== PAPEL_DO_ADMIN) throw semPermissao()
        return true
      case 'erp':
      case 'erp-legado':
        req.erp = verificarTokenDoErp(req, this.config.licencaChavePublicaPem) // { licencaId, hwid }
        conferirVersaoDoErp(req, this.config.ERP_VERSAO_MINIMA, { obrigatoria: quem === 'erp' })
        return true
      default:
        // Sem carimbo: nega. O boot já deveria ter falhado; esta é a segunda barreira.
        throw new ErroDeNegocio('ROTA_SEM_SEGURANCA', 'Rota sem segurança declarada.', 'PROIBIDO')
    }
  }
}

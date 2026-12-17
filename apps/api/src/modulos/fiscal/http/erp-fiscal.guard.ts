// ============================================================================
// Guard do fiscal nas rotas do ERP (fiscal FIS-09 §6.B.4).
//
// Um "guard" roda ANTES da rota e decide se a requisição passa. Este roda DEPOIS do
// guard global da plataforma (que já conferiu o token e a versão e preencheu req.erp)
// e ANTES do pipe que valida o corpo, como o guard do backup: uma máquina trocada
// recebe 401 mesmo mandando um corpo errado.
//
// Faz tudo pelo caso de uso ResolverEmitente: máquina revogada, licença ativa e no
// prazo, módulo NFE e ficha fiscal. Guarda o emitente em req.emitenteDoErp.
// ============================================================================
import { Injectable, SetMetadata, type CanActivate, type ExecutionContext } from '@nestjs/common'
import { Reflector } from '@nestjs/core'
import type { Request } from 'express'
import { ResolverEmitente } from '../aplicacao/resolver-emitente'

const SEM_MODULO_FISCAL = 'semModuloFiscal'

// Carimbo de método: "esta rota NÃO exige o módulo NFE nem a ficha". Só a rota de config usa:
// quem ainda não emite precisa conseguir ler o motivo (decisão D-3).
export const SemModuloFiscal = () => SetMetadata(SEM_MODULO_FISCAL, true)

@Injectable() // deixa o Nest criar o guard e entregar o caso de uso e o Reflector no construtor
export class ErpFiscalGuard implements CanActivate {
  constructor(
    private readonly resolverEmitente: ResolverEmitente,
    private readonly reflector: Reflector, // lê o carimbo @SemModuloFiscal()
  ) {}

  async canActivate(contexto: ExecutionContext): Promise<boolean> {
    const req = contexto.switchToHttp().getRequest<Request>()
    // req.erp sempre existe aqui: as rotas deste guard são @RotaDoErp e o guard global já recusou quem
    // chegou sem token. Se faltar, é erro de programação (a rota esqueceu o @RotaDoErp).
    if (!req.erp) throw new Error('ErpFiscalGuard usado numa rota sem @RotaDoErp().')

    const semModulo = this.reflector.getAllAndOverride<boolean | undefined>(SEM_MODULO_FISCAL, [contexto.getHandler(), contexto.getClass()])
    req.emitenteDoErp = await this.resolverEmitente.executar({
      licencaId: req.erp.licencaId,
      hwid: req.erp.hwid,
      exigirModulo: !semModulo,
    })
    return true
  }
}

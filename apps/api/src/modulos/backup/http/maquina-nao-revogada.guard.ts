// ============================================================================
// Guard do módulo: recusa a máquina revogada (acordo D-07; SPEC-03 §6.5).
//
// Um "guard" roda antes da rota e decide se a requisição passa. Este roda
// DEPOIS do guard global da plataforma (que já conferiu o token e preencheu
// req.erp) e ANTES do pipe que valida o corpo — como o guard do legado com a
// LIC-05: uma máquina trocada recebe 401 mesmo mandando um corpo errado.
// É exportado pelo index.ts para o legado-erp usar nas rotas antigas (SPEC-05).
// ============================================================================
import { Injectable, type CanActivate, type ExecutionContext } from '@nestjs/common'
import type { Request } from 'express'
import { ConferirMaquina } from '../aplicacao/conferir-maquina'

@Injectable() // deixa o Nest criar o guard e entregar o caso de uso no construtor
export class MaquinaNaoRevogadaGuard implements CanActivate {
  constructor(private readonly conferirMaquina: ConferirMaquina) {}

  async canActivate(contexto: ExecutionContext): Promise<boolean> {
    const req = contexto.switchToHttp().getRequest<Request>()
    // req.erp sempre existe aqui: as rotas deste guard são @RotaDoErp, e o guard global
    // já recusou quem chegou sem token. Revogada → lança LICENCA_HWID_REVOGADO (401).
    if (req.erp) await this.conferirMaquina.executar({ licencaId: req.erp.licencaId, hwid: req.erp.hwid })
    return true
  }
}

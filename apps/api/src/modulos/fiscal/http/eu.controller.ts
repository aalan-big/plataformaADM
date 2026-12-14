// ============================================================================
// GET /v2/fiscal/eu (fiscal FIS-01 §4.1): de quem é o token da plataforma na
// NotaBig, todas as permissões e quando ele vence. Só o admin chama.
//
// O controller só recebe a requisição e entrega a UM caso de uso. A plataforma
// embrulha a resposta em { data } e transforma os erros em { erro }.
// ============================================================================
import { Controller, Get, Req } from '@nestjs/common'
import { ApiTags } from '@nestjs/swagger'
import type { Request } from 'express'
import { RespostaV2 } from '../../../plataforma/http/openapi'
import { RotaDoAdmin } from '../../../plataforma/seguranca/decorators'
import { ConsultarToken } from '../aplicacao/consultar-token'
import { respostaDoEu } from './esquemas'
import { contextoDaRequisicao } from './id-da-requisicao'

@ApiTags('fiscal (painel)') // agrupa as rotas na documentação OpenAPI
@Controller('v2/fiscal/eu')
export class EuController {
  // O Nest entrega o caso de uso já montado (fiscal.module.ts).
  constructor(private readonly consultarToken: ConsultarToken) {}

  @Get()
  @RotaDoAdmin() // só o admin; o guard global nega o resto
  @RespostaV2(respostaDoEu, 'IdentidadeDoTokenDaNotabig')
  eu(@Req() req: Request) {
    return this.consultarToken.executar(contextoDaRequisicao(req))
  }
}

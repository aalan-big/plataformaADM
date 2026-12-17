// ============================================================================
// O que o sistema novo NÃO atende no fiscal (fiscal FIS-13 §4.1):
//   - TODAS as rotas e métodos de /erp/fiscal/nfce/* e /erp/fiscal/nfse/*  → 501 DOCUMENTO_NAO_SUPORTADO
//   - GET /erp/fiscal/franquia e GET /erp/fiscal/nfe/consumo               → 503 FRANQUIA_NAO_DISPONIVEL (até a FIS-10)
//
// O 501 sai DEPOIS da conferência do token (sem token continua 401) e sem chamar nada.
// ============================================================================
import { All, Controller, Get, Req } from '@nestjs/common'
import type { Request } from 'express'
import { ErroNoFormatoLegado, FormatoLegado } from '../../../plataforma/http/formato-legado.decorator'
import { RotaDoErpLegada } from '../../../plataforma/seguranca/decorators'
import { erroDocumentoNaoSuportado, erroFranquiaIndisponivel } from './traduzir-para-erp'

@Controller('erp/fiscal')
@FormatoLegado()
export class NaoSuportadoLegadoController {
  // "*path" casa qualquer sub-caminho (Express 5); a primeira forma casa o prefixo sozinho.
  @All(['nfce', 'nfce/*path', 'nfse', 'nfse/*path'])
  @RotaDoErpLegada()
  documentoNaoSuportado(@Req() req: Request): never {
    const e = erroDocumentoNaoSuportado(req.url)
    throw new ErroNoFormatoLegado(e.status, e.corpo)
  }

  // Cota e franquia vêm com a FIS-10; até lá o ERP lê 503 e segue sem mostrar o consumo.
  @Get(['franquia', 'nfe/consumo'])
  @RotaDoErpLegada()
  franquia(@Req() req: Request): never {
    const e = erroFranquiaIndisponivel(req.url)
    throw new ErroNoFormatoLegado(e.status, e.corpo)
  }
}

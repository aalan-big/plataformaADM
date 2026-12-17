// ============================================================================
// GET /v2/erp/fiscal/config (fiscal FIS-09 §4.2): "o fiscal desta loja está pronto?".
//
// Rota BARATA: lê só a ficha local da licença (sem chamar a NotaBig), então o ERP pode
// chamá-la sempre que abre a tela. NÃO exige o módulo NFE (@SemModuloFiscal): quem ainda
// não emite é quem mais precisa saber por quê (como o /consumo do legado).
// ============================================================================
import { Controller, Get, UseGuards } from '@nestjs/common'
import { ApiTags } from '@nestjs/swagger'
import { RespostaV2 } from '../../../plataforma/http/openapi'
import { RotaDoErp } from '../../../plataforma/seguranca/decorators'
import { ConsultarConfigFiscal } from '../aplicacao/consultar-config-fiscal'
import type { LicencaFiscal } from '../dominio/direito-fiscal'
import { ErpFiscalGuard, SemModuloFiscal } from './erp-fiscal.guard'
import { LicencaFiscalDoErp } from './emitente-do-erp'
import { respostaDaConfigDoErp } from './esquemas'
import { ErrosDaRota } from './respostas-de-erro'

@ApiTags('fiscal (ERP)')
@Controller('v2/erp/fiscal')
@UseGuards(ErpFiscalGuard) // vale para todas as rotas desta classe (roda depois do guard global)
export class ErpFiscalController {
  constructor(private readonly consultarConfig: ConsultarConfigFiscal) {}

  @Get('config')
  @RotaDoErp() // token RS256 da licença + X-ERP-Versao
  @SemModuloFiscal() // sem o módulo NFE, ainda responde (com "pendencias")
  @RespostaV2(respostaDaConfigDoErp, 'ConfigFiscalDoErp')
  @ErrosDaRota({ 401: 'LICENCA_HWID_REVOGADO', 404: 'FISCAL_LICENCA_NAO_ENCONTRADA' })
  config(@LicencaFiscalDoErp() licenca: LicencaFiscal) {
    // O guard já leu e conferiu a licença: o caso de uso só monta a resposta.
    return this.consultarConfig.executar({ licenca })
  }
}

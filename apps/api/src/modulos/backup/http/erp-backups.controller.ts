// ============================================================================
// Rotas /v2 do backup chamadas pelo ERP da loja (SPEC-03 §4.1 a §4.4).
//
// O controller só recebe a requisição e entrega a UM caso de uso: as regras
// estão no domínio. O pipe global já validou o corpo; a plataforma embrulha a
// resposta em { data } e transforma os erros em { erro }.
// ============================================================================
import { Body, Controller, Get, HttpCode, Param, Post, Res, UseGuards } from '@nestjs/common'
import { ApiTags } from '@nestjs/swagger'
import type { Response } from 'express'
import { RespostaV2 } from '../../../plataforma/http/openapi'
import { RotaDoErp } from '../../../plataforma/seguranca/decorators'
import { LicencaDoErp, type LicencaDoToken } from '../../../plataforma/seguranca/licenca-do-erp.decorator'
import { ConfirmarEnvio } from '../aplicacao/confirmar-envio'
import { ConsultarStatus } from '../aplicacao/consultar-status'
import { SolicitarEnvio } from '../aplicacao/solicitar-envio'
import { SolicitarRestauracao } from '../aplicacao/solicitar-restauracao'
import {
  ConfirmacaoDto, ParametroDoEnvioDto, PedidoDeEnvioDto, PedidoDeRestauracaoDto,
  respostaDaConfirmacao, respostaDaRestauracao, respostaDoEnvio, respostaDoStatus,
} from './esquemas'
import { MaquinaNaoRevogadaGuard } from './maquina-nao-revogada.guard'

// Quem é a licença e a máquina vem do decorator @LicencaDoErp() (lido do token pelo guard global:
// o corpo nunca decide isso). Os casos de uso do backup chamam o hwid de "hwidDoToken"; esta conversão
// só troca esse nome e não "pesca" mais nada da requisição (padrão comum do ERP, FIS-09 parte A).
const entradaDa = (licenca: LicencaDoToken) => ({ licencaId: licenca.licencaId, hwidDoToken: licenca.hwid })

@ApiTags('backup (ERP)') // agrupa as rotas na documentação OpenAPI
@Controller('v2/erp/backups')
@UseGuards(MaquinaNaoRevogadaGuard) // vale para todas as rotas desta classe
export class ErpBackupsController {
  // O Nest entrega os casos de uso já montados (backup.module.ts).
  constructor(
    private readonly consultarStatus: ConsultarStatus,
    private readonly solicitarEnvio: SolicitarEnvio,
    private readonly confirmarEnvio: ConfirmarEnvio,
    private readonly solicitarRestauracao: SolicitarRestauracao,
  ) {}

  @Get('status')
  @RotaDoErp() // token RS256 da licença + X-ERP-Versao
  @RespostaV2(respostaDoStatus, 'StatusDoBackup')
  status(@LicencaDoErp() licenca: LicencaDoToken) {
    return this.consultarStatus.executar(entradaDa(licenca))
  }

  @Post('envios')
  @RotaDoErp()
  @RespostaV2(respostaDoEnvio, 'RespostaDoEnvio', 201)
  @RespostaV2(respostaDoEnvio, 'RespostaDoEnvioSemCriar', 200)
  async pedirEnvio(@LicencaDoErp() licenca: LicencaDoToken, @Body() corpo: PedidoDeEnvioDto, @Res({ passthrough: true }) res: Response) {
    // "passthrough" deixa a plataforma continuar cuidando da resposta; só mudamos o status.
    const resposta = await this.solicitarEnvio.executar({
      ...entradaDa(licenca),
      tipo: corpo.tipo === 'full' ? 'FULL' : 'FRAGMENTO', // a API recebe em minúsculas; o domínio usa o nome do banco
      ciclo: corpo.ciclo,
      tamanhoBytes: corpo.tamanhoBytes,
      codigoConteudo: corpo.codigoConteudo,
      origem: corpo.origem,
    })
    // 201 só quando um envio foi CRIADO; PULAR e AGUARDANDO não criam nada: 200 (acordo P-01).
    res.status(resposta.acao === 'ENVIAR' ? 201 : 200)
    return resposta
  }

  @Post('envios/:uploadId/confirmar')
  @HttpCode(200) // POST responde 201 por padrão; confirmar não cria nada
  @RotaDoErp()
  @RespostaV2(respostaDaConfirmacao, 'RespostaDaConfirmacao')
  confirmar(@LicencaDoErp() licenca: LicencaDoToken, @Param() parametros: ParametroDoEnvioDto, @Body() corpo: ConfirmacaoDto) {
    return this.confirmarEnvio.executar({ licencaId: licenca.licencaId, uploadId: parametros.uploadId, ok: corpo.ok, erro: corpo.erro })
  }

  @Post('restauracoes')
  @HttpCode(200) // só gera links de download; nada é criado
  @RotaDoErp()
  @RespostaV2(respostaDaRestauracao, 'RespostaDaRestauracao')
  restaurar(@LicencaDoErp() licenca: LicencaDoToken, @Body() corpo: PedidoDeRestauracaoDto) {
    return this.solicitarRestauracao.executar({ ...entradaDa(licenca), ciclo: corpo.ciclo })
  }
}

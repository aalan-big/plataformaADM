// ============================================================================
// Rotas /v2 do backup chamadas pelo painel administrativo (SPEC-03 §4.5).
// Todas exigem o token do admin.
// ============================================================================
import { Body, Controller, Get, Param, Post, Req } from '@nestjs/common'
import { ApiTags } from '@nestjs/swagger'
import type { Request } from 'express'
import { RespostaV2 } from '../../../plataforma/http/openapi'
import { RotaDoAdmin } from '../../../plataforma/seguranca/decorators'
import { BaixarPeloSuporte } from '../aplicacao/baixar-pelo-suporte'
import { ListarEventos } from '../aplicacao/listar-eventos'
import { MontarPainel } from '../aplicacao/montar-painel'
import { ParametroDaLicencaDto, PedidoDeDownloadDto, respostaDoDownload, respostaDoPainel, respostaDosEventos } from './esquemas'

@ApiTags('backup (painel)')
@Controller('v2/backups')
export class BackupsController {
  constructor(
    private readonly montarPainel: MontarPainel,
    private readonly listarEventos: ListarEventos,
    private readonly baixarPeloSuporte: BaixarPeloSuporte,
  ) {}

  @Get()
  @RotaDoAdmin()
  @RespostaV2(respostaDoPainel, 'PainelDeBackups')
  painel() {
    return this.montarPainel.executar()
  }

  @Get(':licencaId/eventos')
  @RotaDoAdmin()
  @RespostaV2(respostaDosEventos, 'EventosDoBackup')
  eventos(@Param() parametros: ParametroDaLicencaDto) {
    return this.listarEventos.executar({ licencaId: parametros.licencaId })
  }

  @Post(':licencaId/downloads')
  @RotaDoAdmin()
  @RespostaV2(respostaDoDownload, 'DownloadDoSuporte', 201)
  baixar(@Req() req: Request, @Param() parametros: ParametroDaLicencaDto, @Body() corpo: PedidoDeDownloadDto) {
    return this.baixarPeloSuporte.executar({
      licencaId: parametros.licencaId,
      usuarioId: req.admin?.userId ?? null, // quem baixou (do token do painel), para a auditoria
      ip: req.ip ?? null, //                  com o "trust proxy" da plataforma, já é o IP real
      ciclo: corpo.ciclo,
      sequencia: corpo.sequencia,
    })
  }
}

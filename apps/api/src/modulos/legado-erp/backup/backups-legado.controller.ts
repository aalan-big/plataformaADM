// ============================================================================
// As rotas ANTIGAS do backup chamadas pelo painel (BKP-05 §6.2):
//   GET /backups · GET /backups/:licencaId/eventos · POST /backups/:licencaId/url-download
//
// Diferença do /v2 que o painel antigo conhece: os 404 saem SEM "codigo" (o legado
// usava o NotFoundException do Nest). O caso de uso tem código; aqui ele é tirado.
// ============================================================================
import { Body, Controller, Get, Param, Post, Req } from '@nestjs/common'
import type { Request } from 'express'
import { ErroDeNegocio } from '../../../plataforma/erros/erro-de-negocio'
import { ErroNoFormatoLegado, FormatoLegado } from '../../../plataforma/http/formato-legado.decorator'
import { RotaDoAdmin } from '../../../plataforma/seguranca/decorators'
import { BaixarPeloSuporte, ListarEventos, MontarPainel } from '../../backup'

// Roda a ação; se der "não encontrado", responde o 404 do legado: { statusCode, path, message }, sem código.
async function semCodigoNo404<T>(caminho: string, acao: () => Promise<T>): Promise<T> {
  try {
    return await acao()
  } catch (erro) {
    if (erro instanceof ErroDeNegocio && erro.tipo === 'NAO_ENCONTRADO')
      throw new ErroNoFormatoLegado(404, { statusCode: 404, path: caminho, message: erro.mensagem })
    throw erro // qualquer outro erro segue o caminho normal (ex.: 503 sem bucket)
  }
}

@Controller('backups')
@FormatoLegado()
export class BackupsLegadoController {
  constructor(
    private readonly montarPainel: MontarPainel,
    private readonly listarEventos: ListarEventos,
    private readonly baixarPeloSuporte: BaixarPeloSuporte,
  ) {}

  @Get()
  @RotaDoAdmin() // mesmo token do painel; as mensagens de 401 são as do legado
  visaoGeral() {
    return this.montarPainel.executar()
  }

  @Get(':licencaId/eventos')
  @RotaDoAdmin()
  eventos(@Req() req: Request, @Param('licencaId') licencaId: string) {
    return semCodigoNo404(req.url, () => this.listarEventos.executar({ licencaId }))
  }

  @Post(':licencaId/url-download')
  @RotaDoAdmin()
  urlDownload(@Req() req: Request, @Param('licencaId') licencaId: string, @Body() corpo: { ciclo?: string; sequencia?: number } | undefined) {
    // Como o legado: o IP é o primeiro item do X-Forwarded-For (quem passou pelo proxy) ou o da conexão.
    const encaminhado = req.headers['x-forwarded-for']
    const ip = (typeof encaminhado === 'string' ? encaminhado.split(',')[0]?.trim() : undefined) ?? req.ip ?? null
    // Sem validação do corpo, como no legado: ciclo e sequência são usados se vierem.
    return semCodigoNo404(req.url, () =>
      this.baixarPeloSuporte.executar({
        licencaId,
        usuarioId: req.admin?.userId ?? null, // quem baixou, para a auditoria
        ip,
        ciclo: corpo?.ciclo ?? undefined,
        sequencia: corpo?.sequencia ?? undefined,
      }),
    )
  }
}

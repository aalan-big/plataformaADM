// ============================================================================
// As rotas ANTIGAS do backup chamadas pelo ERP instalado nas lojas (BKP-05 §6.1):
//   POST /erp/backup/url-upload · POST /erp/backup/confirmar
//   GET  /erp/backup/status     · POST /erp/backup/url-download
//
// Não tem regra de negócio: valida o corpo como o legado, chama o caso de uso do
// backup (pelo index.ts dele) e devolve a resposta no formato antigo.
// A ordem é a do legado: token (guard global) → máquina revogada (guard do backup)
// → corpo (aqui) → regra (caso de uso).
// ============================================================================
import { Body, Controller, Get, Post, Req, UseGuards } from '@nestjs/common'
import type { Request } from 'express'
import { FormatoLegado } from '../../../plataforma/http/formato-legado.decorator'
import { RotaDoErpLegada } from '../../../plataforma/seguranca/decorators'
import { ConfirmarEnvio, ConsultarStatus, MaquinaNaoRevogadaGuard, SolicitarEnvio, SolicitarRestauracao } from '../../backup'
import { confirmarBackupSchema, urlDownloadBackupSchema, urlUploadBackupSchema } from './esquemas-do-legado'
import { validarComoOLegado } from './validar-como-o-legado'

// Quem é a licença e a máquina, lidos do token pelo guard global.
function doToken(req: Request) {
  return { licencaId: req.erp?.licencaId ?? '', hwidDoToken: req.erp?.hwid ?? null }
}

@Controller('erp/backup')
@FormatoLegado() //                  sem { data } e erro no formato antigo { statusCode, path, message, codigo? }
@UseGuards(MaquinaNaoRevogadaGuard) // o mesmo guard do /v2: máquina revogada → 401 antes de olhar o corpo
export class ErpBackupLegadoController {
  constructor(
    private readonly solicitarEnvio: SolicitarEnvio,
    private readonly confirmarEnvio: ConfirmarEnvio,
    private readonly consultarStatus: ConsultarStatus,
    private readonly solicitarRestauracao: SolicitarRestauracao,
  ) {}

  // POST sem @HttpCode responde 201, como no legado (inclusive PULAR e AGUARDANDO).
  @Post('url-upload')
  @RotaDoErpLegada() // token RS256; X-ERP-Versao opcional (o ERP antigo não manda)
  urlUpload(@Req() req: Request, @Body() corpo: unknown) {
    const dados = validarComoOLegado(urlUploadBackupSchema, corpo, req.url)
    return this.solicitarEnvio.executar({
      ...doToken(req),
      hwidDoCorpo: dados.hwid, // nas rotas antigas o corpo traz o hwid, e ele tem de ser o do token
      tipo: dados.tipo === 'full' ? 'FULL' : 'FRAGMENTO', // o ERP manda em minúsculas; o domínio usa o nome do banco
      ciclo: dados.ciclo,
      tamanhoBytes: dados.tamanhoBytes,
      codigoConteudo: dados.codigoConteudo,
      origem: dados.origem,
    })
  }

  @Post('confirmar')
  @RotaDoErpLegada()
  confirmar(@Req() req: Request, @Body() corpo: unknown) {
    const dados = validarComoOLegado(confirmarBackupSchema, corpo, req.url)
    // Como no legado, a confirmação não confere o servidor: só se o envio é desta licença.
    return this.confirmarEnvio.executar({ licencaId: doToken(req).licencaId, uploadId: dados.uploadId, ok: dados.ok, erro: dados.erro })
  }

  @Get('status')
  @RotaDoErpLegada()
  status(@Req() req: Request) {
    return this.consultarStatus.executar(doToken(req))
  }

  @Post('url-download')
  @RotaDoErpLegada()
  urlDownload(@Req() req: Request, @Body() corpo: unknown) {
    const dados = validarComoOLegado(urlDownloadBackupSchema, corpo, req.url)
    return this.solicitarRestauracao.executar({ ...doToken(req), hwidDoCorpo: dados.hwid, ciclo: dados.ciclo })
  }
}

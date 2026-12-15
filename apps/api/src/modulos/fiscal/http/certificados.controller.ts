// ============================================================================
// Rotas do certificado A1 (fiscal FIS-02 §4.1 e §4.2): enviar para o cofre da
// NotaBig e conferir o certificado ativo de um CNPJ. Só o admin chama.
// ============================================================================
import { Body, Controller, Get, Param, Post, Req } from '@nestjs/common'
import { ApiTags } from '@nestjs/swagger'
import type { Request } from 'express'
import { RespostaV2 } from '../../../plataforma/http/openapi'
import { RotaDoAdmin } from '../../../plataforma/seguranca/decorators'
import { CadastrarCertificado } from '../aplicacao/certificado/cadastrar-certificado'
import { ConferirCertificado } from '../aplicacao/certificado/conferir-certificado'
import { Segredo } from '../aplicacao/portas/cofre-de-certificados'
import { EnvioDeCertificadoDto, ParametroDoCnpjDto, respostaDoCertificado } from './esquemas'
import { contextoDaRequisicao } from './id-da-requisicao'

@ApiTags('fiscal (painel)')
@Controller('v2/fiscal/certificados')
export class CertificadosController {
  constructor(
    private readonly cadastrar: CadastrarCertificado,
    private readonly conferir: ConferirCertificado,
  ) {}

  @Post()
  @RotaDoAdmin()
  @RespostaV2(respostaDoCertificado, 'CertificadoAtivo', 201) // POST que cria → 201 (o padrão do Nest)
  enviar(@Req() req: Request, @Body() corpo: EnvioDeCertificadoDto) {
    // O pipe Zod já recusou CNPJ, base64, tamanho e senha inválidos (422): a NotaBig nem foi chamada.
    return this.cadastrar.executar({
      ...contextoDaRequisicao(req), //               id para o X-Request-Id e quem enviou (trilha no log)
      cnpj: corpo.cnpj,
      certificado: new Segredo(corpo.certificado), // embrulha JÁ aqui: nada depois daqui vê o texto (D-4)
      senha: new Segredo(corpo.senha),
    })
  }

  @Get(':cnpj')
  @RotaDoAdmin()
  @RespostaV2(respostaDoCertificado, 'CertificadoAtivoConsultado')
  consultar(@Req() req: Request, @Param() parametros: ParametroDoCnpjDto) {
    return this.conferir.executar({ ...contextoDaRequisicao(req), cnpj: parametros.cnpj })
  }
}

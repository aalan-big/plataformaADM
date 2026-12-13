// ============================================================================
// Rotas dos ARQUIVOS da nota (fiscal FIS-06): XML autorizado e DANFE (parte A).
// Só o admin chama. A plataforma é um "proxy autenticado": pede o arquivo à
// NotaBig com o token dela (que nunca sai do servidor) e repassa os bytes.
//
// Sem envelope { data } (decisão D-3): cada método recebe o Response do Express
// com @Res() SEM "passthrough". Nesse modo o Nest não envia o valor devolvido;
// quem escreve a resposta é o enviarArquivo(). Se o caso de uso lançar um erro,
// nada foi escrito ainda e o filtro da plataforma responde { erro } normalmente.
// ============================================================================
import { Controller, Get, Param, Query, Req, Res } from '@nestjs/common'
import { ApiProduces, ApiResponse, ApiTags } from '@nestjs/swagger'
import type { Request, Response } from 'express'
import { RotaDoAdmin } from '../../../plataforma/seguranca/decorators'
import { BaixarArquivo } from '../aplicacao/baixar-arquivo'
import type { QualArquivo } from '../dominio/arquivo'
import { enviarArquivo } from './enviar-arquivo'
import { ConsultaPorCnpjDto, ParametroDaRefDto } from './esquemas'
import { contextoDaRequisicao } from './id-da-requisicao'
import { ErrosDaRota } from './respostas-de-erro'

// Como o 200 aparece no OpenAPI: o corpo é o próprio arquivo (texto XML ou PDF binário).
const XML = { 'application/xml': { schema: { type: 'string' as const } } }
const PDF = { 'application/pdf': { schema: { type: 'string' as const, format: 'binary' } } }

// Os erros comuns das rotas de arquivo da NOTA (XML e DANFE).
const ERROS_DA_NOTA = {
  401: null,
  404: 'NOTA_NAO_ENCONTRADA',
  409: 'NOTA_SEM_ARQUIVO_AUTORIZADO',
  422: 'ENTRADA_INVALIDA',
  429: null,
  503: 'NOTABIG_NAO_CONFIGURADA, NOTABIG_SEM_RESPOSTA, NOTABIG_RESPOSTA_INESPERADA, NOTABIG_ARQUIVO_CORROMPIDO, NOTABIG_SEM_PERMISSAO, NOTABIG_CREDENCIAL_RECUSADA',
}

@ApiTags('fiscal (painel)')
@Controller('v2/fiscal/nfe')
export class ArquivosController {
  constructor(private readonly baixarArquivo: BaixarArquivo) {}

  // Baixa o arquivo pedido e escreve na resposta (a parte comum de todas as rotas).
  private async entregar(req: Request, res: Response, ref: string, cnpj: string, qual: QualArquivo) {
    const arquivo = await this.baixarArquivo.executar({ ...contextoDaRequisicao(req), ref, cnpj, qual })
    enviarArquivo(res, arquivo)
  }

  // O XML autorizado da NF-e (procNFe: nota assinada + protocolo).
  @Get(':ref/xml')
  @RotaDoAdmin()
  @ApiProduces('application/xml')
  @ApiResponse({ status: 200, description: 'procNFe (nota assinada + protocolo), como a NotaBig guarda. Sem envelope { data }.', content: XML })
  @ErrosDaRota(ERROS_DA_NOTA)
  async xmlDaNota(@Req() req: Request, @Param() p: ParametroDaRefDto, @Query() q: ConsultaPorCnpjDto, @Res() res: Response) {
    await this.entregar(req, res, p.ref, q.cnpj, { tipo: 'XML_DA_NOTA' })
  }

  // O DANFE em PDF. Em homologação sai com "SEM VALOR FISCAL" (a marca é da NotaBig).
  @Get(':ref/danfe')
  @RotaDoAdmin()
  @ApiProduces('application/pdf')
  @ApiResponse({ status: 200, description: 'DANFE em PDF (A4), como a NotaBig gera. Sem envelope { data }.', content: PDF })
  @ErrosDaRota(ERROS_DA_NOTA)
  async danfe(@Req() req: Request, @Param() p: ParametroDaRefDto, @Query() q: ConsultaPorCnpjDto, @Res() res: Response) {
    await this.entregar(req, res, p.ref, q.cnpj, { tipo: 'DANFE' })
  }
}

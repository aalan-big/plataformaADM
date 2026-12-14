// ============================================================================
// Rotas /v2/fiscal/nfe (fiscal FIS-03: conferir; FIS-04: emitir e consultar).
// Só o admin chama, só em homologação nesta fase.
//
// O controller só recebe a requisição e entrega a UM caso de uso. O pipe global
// já conferiu o corpo; a plataforma embrulha a resposta em { data }.
// ============================================================================
import { Body, Controller, Get, HttpCode, Param, Post, Query, Req, Res } from '@nestjs/common'
import { ApiTags } from '@nestjs/swagger'
import type { Request, Response } from 'express'
import { RespostaV2 } from '../../../plataforma/http/openapi'
import { RotaDoAdmin } from '../../../plataforma/seguranca/decorators'
import { ConferirNota } from '../aplicacao/conferir-nota'
import { ConsultarNota } from '../aplicacao/consultar-nota'
import { EmitirNota, type ResultadoDaNota } from '../aplicacao/emitir-nota'
import type { PedidoDeNota } from '../aplicacao/portas/emissor-fiscal'
import {
  ConsultaPorCnpjDto, ParametroDaRefDto, PedidoDeConferenciaDto, PedidoDeEmissaoDto, respostaDaConferencia, respostaDaNota,
} from './esquemas'
import { contextoDaRequisicao } from './id-da-requisicao'

// A resposta da emissão e da consulta: a nota (nossos nomes) + a orientação + o registro.
function respostaDe(resultado: ResultadoDaNota) {
  return { ...resultado.nota, orientacao: resultado.orientacao, registro: resultado.registro }
}

@ApiTags('fiscal (painel)')
@Controller('v2/fiscal/nfe')
export class NfeController {
  constructor(
    private readonly conferirNota: ConferirNota,
    private readonly emitirNota: EmitirNota,
    private readonly consultarNota: ConsultarNota,
  ) {}

  // Emite a NF-e (homologação nesta fase). O pipe já conferiu o corpo (com a ref obrigatória).
  @Post()
  @RotaDoAdmin()
  @RespostaV2(respostaDaNota, 'NotaEmitida', 201) //       o registro foi criado nesta chamada
  @RespostaV2(respostaDaNota, 'NotaJaRegistrada', 200) //  o registro já existia (repetição ou reenvio)
  async emitir(@Req() req: Request, @Body() corpo: PedidoDeEmissaoDto, @Res({ passthrough: true }) res: Response) {
    const resultado = await this.emitirNota.executar({ ...contextoDaRequisicao(req), pedido: corpo as PedidoDeNota })
    // "passthrough" deixa a plataforma continuar cuidando do envelope { data }; só trocamos o status.
    // Mesmo padrão do envio do backup: 201 quando criou o registro, 200 quando ele já existia (D-7).
    res.status(resultado.criadoAgora ? 201 : 200)
    return respostaDe(resultado)
  }

  // Consulta como a nota está na NotaBig (e atualiza o nosso registro, se houver).
  @Get(':ref')
  @RotaDoAdmin()
  @RespostaV2(respostaDaNota, 'NotaConsultada')
  async consultar(@Req() req: Request, @Param() parametros: ParametroDaRefDto, @Query() consulta: ConsultaPorCnpjDto) {
    return respostaDe(await this.consultarNota.executar({ ...contextoDaRequisicao(req), ref: parametros.ref, cnpj: consulta.cnpj }))
  }

  // Confere a nota na NotaBig SEM emitir: não grava nada, então responde 200 (não 201).
  @Post('conferir')
  @HttpCode(200) // POST responde 201 por padrão; conferir não cria nada
  @RotaDoAdmin()
  @RespostaV2(respostaDaConferencia, 'ConferenciaDaNota')
  conferir(@Req() req: Request, @Body() corpo: PedidoDeConferenciaDto) {
    // O corpo vai INTEIRO para a NotaBig (campos extras incluídos), no formato dela.
    return this.conferirNota.executar({ ...contextoDaRequisicao(req), pedido: corpo as PedidoDeNota })
  }
}

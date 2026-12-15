// ============================================================================
// Rotas /v2/erp/fiscal/nfe do ERP: conferir, emitir e consultar (fiscal FIS-09 §4.1).
//
// Controller FINO: pega o emitente da licença (o guard já o descobriu), CONFERE o corpo
// contra ele e chama o MESMO caso de uso do painel. O ERP nunca escolhe o emitente.
// As respostas são as mesmas do painel (mesmos esquemas).
// ============================================================================
import { Body, Controller, Get, HttpCode, Param, Post, Req, Res, UseGuards } from '@nestjs/common'
import { ApiTags } from '@nestjs/swagger'
import type { Request, Response } from 'express'
import { RespostaV2 } from '../../../plataforma/http/openapi'
import { RotaDoErp } from '../../../plataforma/seguranca/decorators'
import { ConferirNota } from '../aplicacao/conferir-nota'
import { ConsultarNota } from '../aplicacao/consultar-nota'
import { EmitirNota, type ResultadoDaNota } from '../aplicacao/emitir-nota'
import type { PedidoDeNota } from '../aplicacao/portas/emissor-fiscal'
import { conferirCorpoContraEmitente, contextoDoErp, EmitenteDoErp } from './emitente-do-erp'
import { ErpFiscalGuard } from './erp-fiscal.guard'
import { ParametroDaRefDto, PedidoDeConferenciaDto, PedidoDeEmissaoDto, respostaDaConferencia, respostaDaNota } from './esquemas'
import { ErrosDaRota } from './respostas-de-erro'

// A resposta da emissão e da consulta: a nota (nossos nomes) + a orientação + o registro (igual ao painel).
function respostaDe(resultado: ResultadoDaNota) {
  return { ...resultado.nota, orientacao: resultado.orientacao, registro: resultado.registro }
}

// Erros do ERP que valem para todas as rotas de nota (documentação do OpenAPI).
const ERROS_DO_ERP = {
  401: 'LICENCA_HWID_REVOGADO',
  404: 'FISCAL_LICENCA_NAO_ENCONTRADA',
  429: null,
  503: 'NOTABIG_NAO_CONFIGURADA, NOTABIG_SEM_RESPOSTA, NOTABIG_SEM_PERMISSAO, NOTABIG_RESPOSTA_INESPERADA',
}

@ApiTags('fiscal (ERP)')
@Controller('v2/erp/fiscal/nfe')
@UseGuards(ErpFiscalGuard)
export class ErpNfeController {
  constructor(
    private readonly conferirNota: ConferirNota,
    private readonly emitirNota: EmitirNota,
    private readonly consultarNota: ConsultarNota,
  ) {}

  // Confere a nota na NotaBig SEM emitir: não grava nada, então responde 200 (não 201).
  @Post('conferir')
  @HttpCode(200)
  @RotaDoErp()
  @RespostaV2(respostaDaConferencia, 'ConferenciaDaNotaDoErp')
  @ErrosDaRota({ ...ERROS_DO_ERP, 403: 'LICENCA_<STATUS>, MODULO_FISCAL_NAO_CONTRATADO, CNPJ_DIFERENTE_DA_LICENCA', 409: 'EMPRESA_FISCAL_NAO_CONFIGURADA, AMBIENTE_DIFERENTE_DA_FICHA, AMBIENTE_NAO_LIBERADO, MODELO_NAO_LIBERADO', 422: 'ENTRADA_INVALIDA, NOTA_RECUSADA_NA_CONFERENCIA' })
  conferir(@Req() req: Request, @EmitenteDoErp() emitente: EmitenteDoErp, @Body() corpo: PedidoDeConferenciaDto) {
    // O CNPJ e o ambiente do corpo só são CONFERIDOS contra a ficha (nunca escolhem o emitente).
    conferirCorpoContraEmitente(emitente, { cnpj: corpo.emitente.cnpj, ambiente: corpo.ambiente })
    // O corpo vai INTEIRO para a NotaBig (campos extras incluídos), no formato dela.
    return this.conferirNota.executar({ ...contextoDoErp(req, emitente), pedido: corpo as PedidoDeNota })
  }

  // Emite a NF-e. 201 só quando CRIOU o registro; 200 quando ele já existia (igual ao painel e ao backup).
  @Post()
  @RotaDoErp()
  @RespostaV2(respostaDaNota, 'NotaEmitidaPeloErp', 201)
  @RespostaV2(respostaDaNota, 'NotaJaRegistradaPeloErp', 200)
  @ErrosDaRota({ ...ERROS_DO_ERP, 403: 'LICENCA_<STATUS>, MODULO_FISCAL_NAO_CONTRATADO, CNPJ_DIFERENTE_DA_LICENCA', 409: 'EMPRESA_FISCAL_NAO_CONFIGURADA, AMBIENTE_DIFERENTE_DA_FICHA, AMBIENTE_NAO_LIBERADO, MODELO_NAO_LIBERADO, REF_EM_PROCESSAMENTO, REF_JA_USADA_COM_OUTRO_NUMERO, NUMERACAO_NAO_INICIADA', 422: 'ENTRADA_INVALIDA, NOTA_RECUSADA_NA_CONFERENCIA' })
  async emitir(
    @Req() req: Request,
    @EmitenteDoErp() emitente: EmitenteDoErp,
    @Body() corpo: PedidoDeEmissaoDto,
    @Res({ passthrough: true }) res: Response,
  ) {
    conferirCorpoContraEmitente(emitente, { cnpj: corpo.emitente.cnpj, ambiente: corpo.ambiente })
    // O ERP NÃO escolhe o número (decisão D-7, U2): se vier "numero", é ignorado e a plataforma
    // dá o próximo da série. "_ignorado" = separado de propósito, para não seguir adiante.
    const { numero: _ignorado, ...pedidoSemNumero } = corpo
    const resultado = await this.emitirNota.executar({ ...contextoDoErp(req, emitente), pedido: pedidoSemNumero as PedidoDeNota })
    // "passthrough" deixa a plataforma continuar cuidando do envelope { data }; só trocamos o status.
    res.status(resultado.criadoAgora ? 201 : 200)
    return respostaDe(resultado)
  }

  // Consulta como a nota está na NotaBig. O CNPJ é o da licença: uma loja só enxerga as notas do próprio CNPJ.
  @Get(':ref')
  @RotaDoErp()
  @RespostaV2(respostaDaNota, 'NotaConsultadaPeloErp')
  @ErrosDaRota({ ...ERROS_DO_ERP, 403: 'LICENCA_<STATUS>, MODULO_FISCAL_NAO_CONTRATADO', 409: 'EMPRESA_FISCAL_NAO_CONFIGURADA', 422: 'ENTRADA_INVALIDA' })
  async consultar(@Req() req: Request, @EmitenteDoErp() emitente: EmitenteDoErp, @Param() parametros: ParametroDaRefDto) {
    return respostaDe(await this.consultarNota.executar({ ...contextoDoErp(req, emitente), ref: parametros.ref, cnpj: emitente.cnpj }))
  }
}

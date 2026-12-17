// ============================================================================
// Eventos da nota pelo ERP (fiscal FIS-09 §4.1): cancelamento, carta de correção e inutilização.
//
// Controller FINO, como o erp-nfe.controller.ts: o CNPJ é o da licença (cancelamento e carta
// nem o têm no corpo); na inutilização o corpo traz o CNPJ e o ambiente só para serem CONFERIDOS
// contra a ficha, antes de qualquer chamada à NotaBig (inutilizar é IRREVERSÍVEL).
// As respostas são as mesmas do painel.
// ============================================================================
import { Body, Controller, HttpCode, Param, Post, Req, Res, UseGuards } from '@nestjs/common'
import { ApiTags } from '@nestjs/swagger'
import type { Request, Response } from 'express'
import { RespostaV2 } from '../../../plataforma/http/openapi'
import { RotaDoErp } from '../../../plataforma/seguranca/decorators'
import { CancelarNota } from '../aplicacao/cancelar-nota'
import { CorrigirNota } from '../aplicacao/corrigir-nota'
import { InutilizarNumeros } from '../aplicacao/inutilizar-numeros'
import type { NotaDoProvedor } from '../aplicacao/portas/emissor-fiscal'
import type { RegistroDaInutilizacao } from '../aplicacao/portas/registro-de-inutilizacoes'
import type { RegistroDoEvento } from '../aplicacao/portas/registro-de-eventos'
import { conferirCorpoContraEmitente, contextoDoErp, EmitenteDoErp } from './emitente-do-erp'
import { ErpFiscalGuard } from './erp-fiscal.guard'
import {
  ParametroDaRefDto, PedidoDeCancelamentoDoErpDto, PedidoDeCartaDoErpDto, PedidoDeInutilizacaoDto, respostaDaCarta, respostaDaInutilizacao, respostaDoCancelamento,
} from './esquemas'
import { ErrosDaRota } from './respostas-de-erro'

// Os 9 campos da nota (a NotaBig também manda "jaExistia" no tipo interno, que não sai aqui).
function camposDaNota(nota: NotaDoProvedor) {
  return {
    ref: nota.ref, situacao: nota.situacao, codigoSefaz: nota.codigoSefaz, motivo: nota.motivo, chave: nota.chave,
    serie: nota.serie, numero: nota.numero, protocolo: nota.protocolo, modelo: nota.modelo,
  }
}

// O registro do evento SEM o hashDoTexto (não serve ao ERP). null continua null.
function eventoParaResposta(evento: RegistroDoEvento | null) {
  if (evento === null) return null
  const { hashDoTexto: _semHash, ...resto } = evento // "_semHash" = separado de propósito, para não sair
  return resto
}

// O registro da faixa SEM a justificativa (ela não volta na resposta).
function registroParaResposta(registro: RegistroDaInutilizacao | null) {
  if (registro === null) return null
  const { justificativa: _semJustificativa, ...resto } = registro
  return resto
}

const ERROS_DO_ERP = {
  401: 'LICENCA_HWID_REVOGADO',
  404: 'FISCAL_LICENCA_NAO_ENCONTRADA, NOTA_NAO_ENCONTRADA',
  429: null,
  503: 'NOTABIG_NAO_CONFIGURADA, NOTABIG_SEM_RESPOSTA, NOTABIG_SEM_PERMISSAO, NOTABIG_RESPOSTA_INESPERADA',
}

@ApiTags('fiscal (ERP)')
@Controller('v2/erp/fiscal/nfe')
@UseGuards(ErpFiscalGuard)
export class ErpNfeEventosController {
  constructor(
    private readonly cancelarNota: CancelarNota,
    private readonly corrigirNota: CorrigirNota,
    private readonly inutilizarNumeros: InutilizarNumeros,
  ) {}

  // Cancela a NF-e autorizada. Ação sobre a nota que já existe: 200, não 201.
  @Post(':ref/cancelamento')
  @HttpCode(200)
  @RotaDoErp()
  @RespostaV2(respostaDoCancelamento, 'NotaCanceladaPeloErp')
  @ErrosDaRota({ ...ERROS_DO_ERP, 403: 'LICENCA_<STATUS>, MODULO_FISCAL_NAO_CONTRATADO', 409: 'EMPRESA_FISCAL_NAO_CONFIGURADA, PRAZO_DE_CANCELAMENTO_ENCERRADO, NOTA_NAO_AUTORIZADA, EVENTO_EM_PROCESSAMENTO', 422: 'ENTRADA_INVALIDA, CANCELAMENTO_RECUSADO_PELA_SEFAZ, EVENTO_RECUSADO_PELA_NOTABIG' })
  async cancelar(@Req() req: Request, @EmitenteDoErp() emitente: EmitenteDoErp, @Param() parametros: ParametroDaRefDto, @Body() corpo: PedidoDeCancelamentoDoErpDto) {
    // O CNPJ é o da licença: a nota de outra loja não existe para esta (404).
    const resultado = await this.cancelarNota.executar({
      ...contextoDoErp(req, emitente), ref: parametros.ref, cnpj: emitente.cnpj, justificativa: corpo.justificativa,
    })
    return {
      ...camposDaNota(resultado.nota),
      jaEstavaCancelada: resultado.jaEstavaCancelada,
      cancelamento: { codigoSefaz: resultado.cancelamento.codigoSefaz, motivo: resultado.cancelamento.motivo, protocolo: resultado.cancelamento.protocolo },
      registro: resultado.registro,
      evento: eventoParaResposta(resultado.evento),
    }
  }

  // Carta de correção (só NF-e). Também 200.
  @Post(':ref/carta-correcao')
  @HttpCode(200)
  @RotaDoErp()
  @RespostaV2(respostaDaCarta, 'NotaCorrigidaPeloErp')
  @ErrosDaRota({ ...ERROS_DO_ERP, 403: 'LICENCA_<STATUS>, MODULO_FISCAL_NAO_CONTRATADO', 409: 'EMPRESA_FISCAL_NAO_CONFIGURADA, CARTA_NAO_PERMITIDA_NO_CUPOM, LIMITE_DE_CARTAS_ATINGIDO, CARTA_ANTERIOR_SEM_RESPOSTA, NOTA_NAO_AUTORIZADA, EVENTO_EM_PROCESSAMENTO', 422: 'ENTRADA_INVALIDA, CARTA_RECUSADA_PELA_SEFAZ, EVENTO_RECUSADO_PELA_NOTABIG' })
  async corrigir(@Req() req: Request, @EmitenteDoErp() emitente: EmitenteDoErp, @Param() parametros: ParametroDaRefDto, @Body() corpo: PedidoDeCartaDoErpDto) {
    const resultado = await this.corrigirNota.executar({ ...contextoDoErp(req, emitente), ref: parametros.ref, cnpj: emitente.cnpj, correcao: corpo.correcao })
    return {
      ...camposDaNota(resultado.nota),
      cartaDeCorrecao: {
        sequencia: resultado.carta.sequencia, codigoSefaz: resultado.carta.codigoSefaz, motivo: resultado.carta.motivo, protocolo: resultado.carta.protocolo,
      },
      registro: resultado.registro,
      evento: eventoParaResposta(resultado.evento),
    }
  }

  // Inutiliza uma faixa de números. IRREVERSÍVEL: por isso o CNPJ e o ambiente do corpo são conferidos
  // contra a ficha ANTES de qualquer chamada. 201 quando criou o registro da faixa; 200 na repetição.
  @Post('inutilizacao')
  @RotaDoErp()
  @RespostaV2(respostaDaInutilizacao, 'InutilizacaoRegistradaPeloErp', 201)
  @RespostaV2(respostaDaInutilizacao, 'InutilizacaoJaRegistradaPeloErp', 200)
  @ErrosDaRota({ ...ERROS_DO_ERP, 403: 'LICENCA_<STATUS>, MODULO_FISCAL_NAO_CONTRATADO, CNPJ_DIFERENTE_DA_LICENCA', 409: 'EMPRESA_FISCAL_NAO_CONFIGURADA, AMBIENTE_DIFERENTE_DA_FICHA, AMBIENTE_NAO_LIBERADO, FAIXA_COM_NOTA_EMITIDA, FAIXA_JA_INUTILIZADA_EM_PARTE, INUTILIZACAO_EM_PROCESSAMENTO', 422: 'ENTRADA_INVALIDA, INUTILIZACAO_RECUSADA_PELA_SEFAZ, INUTILIZACAO_RECUSADA_PELA_NOTABIG' })
  async inutilizar(
    @Req() req: Request,
    @EmitenteDoErp() emitente: EmitenteDoErp,
    @Body() corpo: PedidoDeInutilizacaoDto,
    @Res({ passthrough: true }) res: Response,
  ) {
    conferirCorpoContraEmitente(emitente, { cnpj: corpo.cnpj, ambiente: corpo.ambiente })
    const resultado = await this.inutilizarNumeros.executar({
      ...contextoDoErp(req, emitente),
      pedido: {
        cnpj: emitente.cnpj, uf: corpo.uf, ambiente: corpo.ambiente, modelo: corpo.modelo, serie: corpo.serie,
        numeroInicial: corpo.numeroInicial, numeroFinal: corpo.numeroFinal, ano: corpo.ano ?? null, justificativa: corpo.justificativa,
      },
    })
    res.status(resultado.criadaAgora ? 201 : 200)
    const i = resultado.inutilizacao
    return {
      cnpjEmitente: i.cnpj, ambiente: i.ambiente, modelo: i.modelo, serie: i.serie, ano: i.ano,
      numeroInicial: i.numeroInicial, numeroFinal: i.numeroFinal, jaEstavaInutilizada: i.jaEstavaInutilizada,
      codigoSefaz: i.codigoSefaz, motivo: i.motivo, protocolo: i.protocolo,
      registro: registroParaResposta(resultado.registro),
    }
  }
}

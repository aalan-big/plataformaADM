// ============================================================================
// Rotas dos EVENTOS da nota (fiscal FIS-05): cancelar e corrigir (carta de
// correção). Só o admin chama, só em homologação nesta fase.
//
// Controller separado do nfe.controller.ts para não misturar emissão com
// eventos. Ele só recebe a requisição e entrega a UM caso de uso; o pipe global
// já conferiu o corpo e a plataforma embrulha a resposta em { data }.
// ============================================================================
import { Body, Controller, HttpCode, Param, Post, Req } from '@nestjs/common'
import { ApiTags } from '@nestjs/swagger'
import type { Request } from 'express'
import { RespostaV2 } from '../../../plataforma/http/openapi'
import { RotaDoAdmin } from '../../../plataforma/seguranca/decorators'
import { CancelarNota } from '../aplicacao/cancelar-nota'
import { CorrigirNota } from '../aplicacao/corrigir-nota'
import type { NotaDoProvedor } from '../aplicacao/portas/emissor-fiscal'
import type { RegistroDoEvento } from '../aplicacao/portas/registro-de-eventos'
import { ParametroDaRefDto, PedidoDeCancelamentoDto, PedidoDeCartaDto, respostaDaCarta, respostaDoCancelamento } from './esquemas'
import { contextoDaRequisicao } from './id-da-requisicao'
import { ErrosDaRota } from './respostas-de-erro'

// Os 9 campos da nota (a NotaBig também manda "jaExistia" no tipo interno, que não sai aqui).
function camposDaNota(nota: NotaDoProvedor) {
  return {
    ref: nota.ref, situacao: nota.situacao, codigoSefaz: nota.codigoSefaz, motivo: nota.motivo, chave: nota.chave,
    serie: nota.serie, numero: nota.numero, protocolo: nota.protocolo, modelo: nota.modelo,
  }
}

// O registro do evento SEM o hashDoTexto (não serve ao admin). null continua null.
function eventoParaResposta(evento: RegistroDoEvento | null) {
  if (evento === null) return null
  const { hashDoTexto: _semHash, ...resto } = evento // "_semHash" = separado de propósito, para não sair
  return resto
}

// Os erros que as duas rotas podem devolver (documentação do OpenAPI).
const ERROS_COMUNS = { 401: null, 404: 'NOTA_NAO_ENCONTRADA', 429: null, 503: 'NOTABIG_NAO_CONFIGURADA, NOTABIG_SEM_RESPOSTA, NOTABIG_SEM_PERMISSAO, NOTABIG_RESPOSTA_INESPERADA' }

@ApiTags('fiscal (painel)')
@Controller('v2/fiscal/nfe')
export class EventosController {
  constructor(
    private readonly cancelarNota: CancelarNota,
    private readonly corrigirNota: CorrigirNota,
  ) {}

  // Cancela a NF-e autorizada. Ação sobre a nota que já existe: 200 (D-6), não 201.
  @Post(':ref/cancelamento')
  @HttpCode(200) // POST responde 201 por padrão no Nest; aqui não criamos a nota
  @RotaDoAdmin()
  @RespostaV2(respostaDoCancelamento, 'NotaCancelada')
  @ErrosDaRota({
    ...ERROS_COMUNS,
    409: 'PRAZO_DE_CANCELAMENTO_ENCERRADO, NOTA_NAO_AUTORIZADA, EMITENTE_SEM_CERTIFICADO, EVENTO_EM_PROCESSAMENTO',
    422: 'ENTRADA_INVALIDA, CANCELAMENTO_RECUSADO_PELA_SEFAZ, EVENTO_RECUSADO_PELA_NOTABIG',
  })
  async cancelar(@Req() req: Request, @Param() parametros: ParametroDaRefDto, @Body() corpo: PedidoDeCancelamentoDto) {
    // O pipe global já conferiu o cnpj e a justificativa (15 a 255 caracteres, sem os espaços das pontas).
    const resultado = await this.cancelarNota.executar({
      ...contextoDaRequisicao(req), ref: parametros.ref, cnpj: corpo.cnpj, justificativa: corpo.justificativa,
    })
    return {
      ...camposDaNota(resultado.nota),
      jaEstavaCancelada: resultado.jaEstavaCancelada,
      // A "sequencia" não existe no cancelamento: só os três campos do evento saem.
      cancelamento: { codigoSefaz: resultado.cancelamento.codigoSefaz, motivo: resultado.cancelamento.motivo, protocolo: resultado.cancelamento.protocolo },
      registro: resultado.registro,
      evento: eventoParaResposta(resultado.evento),
    }
  }

  // Carta de correção (só NF-e). Também 200.
  @Post(':ref/carta-correcao')
  @HttpCode(200)
  @RotaDoAdmin()
  @RespostaV2(respostaDaCarta, 'NotaCorrigida')
  @ErrosDaRota({
    ...ERROS_COMUNS,
    409: 'CARTA_NAO_PERMITIDA_NO_CUPOM, LIMITE_DE_CARTAS_ATINGIDO, CARTA_ANTERIOR_SEM_RESPOSTA, NOTA_NAO_AUTORIZADA, EMITENTE_SEM_CERTIFICADO, EVENTO_EM_PROCESSAMENTO',
    422: 'ENTRADA_INVALIDA, CARTA_RECUSADA_PELA_SEFAZ, EVENTO_RECUSADO_PELA_NOTABIG',
  })
  async corrigir(@Req() req: Request, @Param() parametros: ParametroDaRefDto, @Body() corpo: PedidoDeCartaDto) {
    const resultado = await this.corrigirNota.executar({ ...contextoDaRequisicao(req), ref: parametros.ref, cnpj: corpo.cnpj, correcao: corpo.correcao })
    return {
      ...camposDaNota(resultado.nota),
      cartaDeCorrecao: {
        sequencia: resultado.carta.sequencia, codigoSefaz: resultado.carta.codigoSefaz, motivo: resultado.carta.motivo, protocolo: resultado.carta.protocolo,
      },
      registro: resultado.registro,
      evento: eventoParaResposta(resultado.evento),
    }
  }
}

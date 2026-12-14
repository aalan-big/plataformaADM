// ============================================================================
// Rotas da numeração (fiscal FIS-07 parte a): consultar e semear/avançar o
// contador de uma série. Só o admin chama. Não chamam a NotaBig.
// ============================================================================
import { Body, Controller, Get, Param, Put, Query, Res } from '@nestjs/common'
import { ApiTags } from '@nestjs/swagger'
import type { Response } from 'express'
import { RespostaV2 } from '../../../plataforma/http/openapi'
import { RotaDoAdmin } from '../../../plataforma/seguranca/decorators'
import { ConsultarNumeracao, type SituacaoDaNumeracao } from '../aplicacao/numeracao/consultar-numeracao'
import { SemearNumeracao } from '../aplicacao/numeracao/semear-numeracao'
import { ConsultaDaNumeracaoDto, ParametroDoCnpjDto, respostaDaNumeracao, SementeDaNumeracaoDto } from './esquemas'
import { ErrosDaRota } from './respostas-de-erro'

// A resposta das duas rotas, nos nossos nomes.
function respostaDe(situacao: SituacaoDaNumeracao) {
  const c = situacao.contador
  return {
    cnpjEmitente: c.cnpjEmitente, ambiente: c.ambiente, modelo: c.modelo, serie: c.serie,
    numeroInicial: c.numeroInicial, proximoNumero: c.proximoNumero,
    numerosParaInutilizar: situacao.numerosParaInutilizar, haMaisNumeros: situacao.haMaisNumeros, atualizadaEm: c.atualizadaEm,
  }
}

@ApiTags('fiscal (painel)')
@Controller('v2/fiscal/numeracao')
export class NumeracaoController {
  constructor(
    private readonly consultarNumeracao: ConsultarNumeracao,
    private readonly semearNumeracao: SemearNumeracao,
  ) {}

  // GET /v2/fiscal/numeracao/{cnpj}?ambiente=2&modelo=55&serie=1
  @Get(':cnpj')
  @RotaDoAdmin()
  @RespostaV2(respostaDaNumeracao, 'NumeracaoDaSerie')
  @ErrosDaRota({ 401: null, 404: 'NUMERACAO_NAO_INICIADA', 422: 'ENTRADA_INVALIDA' })
  async consultar(@Param() p: ParametroDoCnpjDto, @Query() q: ConsultaDaNumeracaoDto) {
    return respostaDe(await this.consultarNumeracao.executar({ cnpj: p.cnpj, ambiente: q.ambiente, modelo: q.modelo, serie: q.serie }))
  }

  // PUT /v2/fiscal/numeracao/{cnpj} — 201 quando cria o contador; 200 quando avança ou fica igual.
  @Put(':cnpj')
  @RotaDoAdmin()
  @RespostaV2(respostaDaNumeracao, 'NumeracaoCriada', 201)
  @RespostaV2(respostaDaNumeracao, 'NumeracaoAtualizada', 200)
  @ErrosDaRota({ 401: null, 409: 'NUMERACAO_NAO_VOLTA, MODELO_NAO_LIBERADO, AMBIENTE_NAO_LIBERADO', 422: 'ENTRADA_INVALIDA' })
  async semear(@Param() p: ParametroDoCnpjDto, @Body() corpo: SementeDaNumeracaoDto, @Res({ passthrough: true }) res: Response) {
    const resultado = await this.semearNumeracao.executar({ cnpj: p.cnpj, ...corpo })
    // "passthrough": a plataforma continua cuidando do envelope { data }; só trocamos o status.
    res.status(resultado.criadaAgora ? 201 : 200)
    return respostaDe(resultado)
  }
}

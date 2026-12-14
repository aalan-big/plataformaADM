// ============================================================================
// POST /v2/fiscal/nfe/inutilizacao (fiscal FIS-07 parte b): declarar à Sefaz que
// uma faixa de números NÃO será usada. Só o admin chama. IRREVERSÍVEL.
// ============================================================================
import { Body, Controller, Post, Req, Res } from '@nestjs/common'
import { ApiTags } from '@nestjs/swagger'
import type { Request, Response } from 'express'
import { RespostaV2 } from '../../../plataforma/http/openapi'
import { RotaDoAdmin } from '../../../plataforma/seguranca/decorators'
import { InutilizarNumeros } from '../aplicacao/inutilizar-numeros'
import type { RegistroDaInutilizacao } from '../aplicacao/portas/registro-de-inutilizacoes'
import { PedidoDeInutilizacaoDto, respostaDaInutilizacao } from './esquemas'
import { contextoDaRequisicao } from './id-da-requisicao'
import { ErrosDaRota } from './respostas-de-erro'

// O registro da faixa SEM a justificativa (ela não volta na resposta).
function registroParaResposta(registro: RegistroDaInutilizacao | null) {
  if (registro === null) return null
  const { justificativa: _semJustificativa, ...resto } = registro // "_semJustificativa" = separado de propósito
  return resto
}

@ApiTags('fiscal (painel)')
@Controller('v2/fiscal/nfe')
export class InutilizacaoController {
  constructor(private readonly inutilizarNumeros: InutilizarNumeros) {}

  @Post('inutilizacao')
  @RotaDoAdmin()
  @RespostaV2(respostaDaInutilizacao, 'InutilizacaoRegistrada', 201) //   esta chamada criou o registro da faixa
  @RespostaV2(respostaDaInutilizacao, 'InutilizacaoJaRegistrada', 200) // a faixa já existia (repetição) ou já estava inutilizada
  @ErrosDaRota({
    401: null, 409: 'FAIXA_COM_NOTA_EMITIDA, FAIXA_JA_INUTILIZADA_EM_PARTE, INUTILIZACAO_EM_PROCESSAMENTO, EMITENTE_SEM_CERTIFICADO, AMBIENTE_NAO_LIBERADO, MODELO_NAO_LIBERADO',
    422: 'ENTRADA_INVALIDA, INUTILIZACAO_RECUSADA_PELA_SEFAZ, INUTILIZACAO_RECUSADA_PELA_NOTABIG', 429: null,
    503: 'NOTABIG_NAO_CONFIGURADA, NOTABIG_SEM_RESPOSTA, NOTABIG_SEM_PERMISSAO, NOTABIG_CONFIGURACAO_INVALIDA, NOTABIG_RESPOSTA_INESPERADA',
  })
  async inutilizar(@Req() req: Request, @Body() corpo: PedidoDeInutilizacaoDto, @Res({ passthrough: true }) res: Response) {
    // O pipe já conferiu o corpo (UF, série 0 a 889, faixa de até 1000 números, ano, justificativa).
    const resultado = await this.inutilizarNumeros.executar({
      ...contextoDaRequisicao(req),
      pedido: {
        cnpj: corpo.cnpj, uf: corpo.uf, ambiente: corpo.ambiente, modelo: corpo.modelo, serie: corpo.serie,
        numeroInicial: corpo.numeroInicial, numeroFinal: corpo.numeroFinal, ano: corpo.ano ?? null, justificativa: corpo.justificativa,
      },
    })
    // "passthrough" deixa a plataforma cuidar do envelope { data }; só trocamos o status (201 ou 200).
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

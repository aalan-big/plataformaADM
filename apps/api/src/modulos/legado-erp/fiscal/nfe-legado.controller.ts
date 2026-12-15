// ============================================================================
// As 5 rotas ANTIGAS de NF-e chamadas pelo ERP instalado nas lojas (fiscal FIS-13 §4.1):
//   POST /erp/fiscal/nfe/emitir · GET /erp/fiscal/nfe/consultar · POST /erp/fiscal/nfe/cancelar
//   POST /erp/fiscal/nfe/inutilizar · POST /erp/fiscal/nfe/carta-correcao
//
// Sem regra de negócio: valida o corpo como o legado, traduz o pedido, chama o caso de uso do fiscal
// (pelo index.ts dele) e devolve a resposta no formato antigo (sem { data }; POST responde 201).
// Ordem do legado: token (guard global) → máquina revogada e direitos (ErpFiscalGuard) → corpo → regra.
// ============================================================================
import { Body, Controller, Get, Headers, Post, Query, Req, UseFilters, UseGuards } from '@nestjs/common'
import type { Request } from 'express'
import { FormatoLegado } from '../../../plataforma/http/formato-legado.decorator'
import { RotaDoErpLegada } from '../../../plataforma/seguranca/decorators'
import {
  AssinarUrlDeArquivo, CancelarNota, ConsultarNota, CorrigirParaOErpAntigo, EmitirParaOErpAntigo, EmitenteDoErp, ErpFiscalGuard,
  InutilizarParaOErpAntigo, contextoDoErp, daNotabig,
} from '../../fiscal'
import { cancelarNotaSchema, cartaCorrecaoSchema, chaveIdempotenciaSchema, emitirNotaSchema, inutilizarSchema, refNotaSchema } from './esquemas-do-legado'
import { ContextoDoFiscalLegado, FiltroDoFiscalLegado } from './filtro-do-fiscal-legado'
import { notaDoCancelamento, paraRespostaDaCarta, paraResultadoDaInutilizacao, paraResultadoNota, temArquivos } from './traduzir-para-erp'
import { traduzirPedido } from './traduzir-pedido'
import { urlsDaCarta, urlsDaNota } from './urls-dos-arquivos'
import { confirmouDuplicidade, validarFiscalComoOLegado } from './validar-fiscal-como-o-legado'

@Controller('erp/fiscal/nfe')
@FormatoLegado() //                    sem { data } e erro no formato antigo
@UseGuards(ErpFiscalGuard) //          máquina revogada, licença, módulo NFE e ficha (descobre o emitente)
@UseFilters(FiltroDoFiscalLegado) //   erros do módulo fiscal → formato e códigos do legado
export class NfeLegadoController {
  constructor(
    private readonly emitir: EmitirParaOErpAntigo,
    private readonly consultar: ConsultarNota,
    private readonly cancelar: CancelarNota,
    private readonly inutilizar: InutilizarParaOErpAntigo,
    private readonly corrigir: CorrigirParaOErpAntigo,
    private readonly assinador: AssinarUrlDeArquivo,
  ) {}

  // O cabeçalho X-Idempotency-Key é opcional; vazio conta como ausente (como o legado).
  private chave(req: Request, valor?: string): string | undefined {
    if (valor === undefined || valor.trim() === '') return undefined
    return validarFiscalComoOLegado(chaveIdempotenciaSchema, valor, req.url)
  }

  // POST sem @HttpCode responde 201, como no legado.
  @Post('emitir')
  @RotaDoErpLegada() // token RS256; X-ERP-Versao opcional (o ERP antigo não manda)
  @ContextoDoFiscalLegado({ grupo: 'nota', operacao: 'emitir' })
  async emitirNota(
    @Req() req: Request,
    @EmitenteDoErp() emitente: EmitenteDoErp,
    @Body() corpo: unknown,
    @Headers('x-idempotency-key') chaveDoCabecalho?: string,
    @Headers('x-confirmar-duplicidade') confirmar?: string,
  ) {
    const dados = validarFiscalComoOLegado(emitirNotaSchema, corpo, req.url)
    const chaveDeIdempotencia = this.chave(req, chaveDoCabecalho)
    const nota = await this.emitir.executar({
      ...contextoDoErp(req, emitente), licencaId: emitente.licencaId, cnpj: emitente.cnpj, ambiente: emitente.ambiente, ref: dados.ref,
      payloadOriginal: dados.payload, pedido: traduzirPedido(dados.ref, dados.payload, emitente), chaveDeIdempotencia,
      confirmouDuplicidade: confirmouDuplicidade(confirmar),
    })
    return paraResultadoNota(nota, urlsDaNota(req, this.assinador, { licencaId: emitente.licencaId, ref: nota.ref, com: temArquivos(nota.situacao) }))
  }

  @Get('consultar')
  @RotaDoErpLegada()
  @ContextoDoFiscalLegado({ grupo: 'nota', operacao: 'consultar' })
  async consultarNota(@Req() req: Request, @EmitenteDoErp() emitente: EmitenteDoErp, @Query('ref') refDaQuery: unknown) {
    const ref = validarFiscalComoOLegado(refNotaSchema, refDaQuery, req.url)
    const { nota: daNotaBig } = await this.consultar.executar({ ...contextoDoErp(req, emitente), cnpj: emitente.cnpj, ref })
    const nota = daNotabig(daNotaBig, emitente.ambiente)
    return paraResultadoNota(nota, urlsDaNota(req, this.assinador, { licencaId: emitente.licencaId, ref, com: temArquivos(nota.situacao) }))
  }

  @Post('cancelar')
  @RotaDoErpLegada()
  @ContextoDoFiscalLegado({ grupo: 'nota', operacao: 'cancelar' })
  async cancelarNota(@Req() req: Request, @EmitenteDoErp() emitente: EmitenteDoErp, @Body() corpo: unknown) {
    const dados = validarFiscalComoOLegado(cancelarNotaSchema, corpo, req.url)
    const resultado = await this.cancelar.executar({ ...contextoDoErp(req, emitente), cnpj: emitente.cnpj, ref: dados.ref, justificativa: dados.justificativa })
    const nota = notaDoCancelamento(resultado, emitente.ambiente)
    return paraResultadoNota(nota, urlsDaNota(req, this.assinador, { licencaId: emitente.licencaId, ref: dados.ref, com: temArquivos(nota.situacao) }))
  }

  @Post('inutilizar')
  @RotaDoErpLegada()
  @ContextoDoFiscalLegado({ grupo: 'nota', operacao: 'inutilizar' })
  async inutilizarFaixa(
    @Req() req: Request,
    @EmitenteDoErp() emitente: EmitenteDoErp,
    @Body() corpo: unknown,
    @Headers('x-idempotency-key') chaveDoCabecalho?: string,
  ) {
    const dados = validarFiscalComoOLegado(inutilizarSchema, corpo, req.url)
    const chaveDeIdempotencia = this.chave(req, chaveDoCabecalho)
    const ano = dados.ano === undefined || dados.ano === '' ? null : Number(dados.ano)
    const faixa = await this.inutilizar.executar({
      ...contextoDoErp(req, emitente), licencaId: emitente.licencaId, cnpj: emitente.cnpj, ambiente: emitente.ambiente, uf: dados.uf,
      serie: dados.serie, numeroInicial: dados.numero_inicial, numeroFinal: dados.numero_final, ano: Number.isInteger(ano) ? ano : null,
      justificativa: dados.justificativa, chaveDeIdempotencia,
    })
    return paraResultadoDaInutilizacao(faixa)
  }

  @Post('carta-correcao')
  @RotaDoErpLegada()
  @ContextoDoFiscalLegado({ grupo: 'nota', operacao: 'carta' })
  async cartaDeCorrecao(@Req() req: Request, @EmitenteDoErp() emitente: EmitenteDoErp, @Body() corpo: unknown) {
    const dados = validarFiscalComoOLegado(cartaCorrecaoSchema, corpo, req.url)
    const carta = await this.corrigir.executar({ ...contextoDoErp(req, emitente), cnpj: emitente.cnpj, ambiente: emitente.ambiente, ref: dados.ref, correcao: dados.correcao })
    return paraRespostaDaCarta(carta, urlsDaCarta(req, this.assinador, { licencaId: emitente.licencaId, ref: dados.ref, sequencia: carta.situacao === 'AUTORIZADA' ? carta.sequencia : null }))
  }
}

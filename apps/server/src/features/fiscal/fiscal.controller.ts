import { Controller, Get, Post, Body, Req, Res, Param, Query, Headers, UseGuards, BadRequestException, NotFoundException } from '@nestjs/common'
import { Request, Response } from 'express'
import { TipoDocumentoEmissivel } from './fiscal-comum'
import { FiscalEmissaoService } from './fiscal-emissao.service'
import { FiscalCotaService } from './fiscal-cota.service'
import { FiscalOnboardingService } from './fiscal-onboarding.service'
import { FiscalFranquiaService } from './fiscal-franquia.service'
import { ErpLicencaGuard } from '../../core/guards/erp-licenca.guard'
import { ModuloGuard } from '../../core/guards/modulo.guard'
import { Public } from '../../core/decorators/public.decorator'
import { RequerModulo } from '../../core/decorators/requer-modulo.decorator'
import { MODULO_NFE, MODULO_NFCE } from '@startbig/database'
import { refNotaSchema, chaveIdempotenciaSchema, emitirNotaSchema, cancelarNotaSchema, inutilizarSchema, enviarCertificadoSchema, cadastrarCscSchema, cartaCorrecaoSchema, ativarEmissaoSchema } from '@startbig/schemas'
import { ZodError } from 'zod'

type ReqErp = Request & { erp: { licencaId: string; modulos?: string[] } }

/**
 * `X-Confirmar-Duplicidade: sim` — o operador viu o aviso de nota repetida
 * (409 `NOTA_DUPLICADA_SUSPEITA`) e confirmou que é outra venda.
 */
export const confirmouDuplicidade = (valor?: string) =>
  ['sim', 'true', '1'].includes(String(valor ?? '').trim().toLowerCase())

/**
 * Parte comum das rotas fiscais do ERP.
 *
 * NF-e e NFC-e são o mesmo fluxo com um tipo de documento diferente, e o que
 * muda entre elas — caminho, módulo exigido e cota — já está declarado nos
 * decorators de cada controller. Duplicar os métodos daria duas cópias do
 * tratamento de erro e da leitura do cabeçalho de idempotência para divergirem
 * com o tempo.
 */
abstract class FiscalErpControllerBase {
  constructor(
    protected readonly emissao: FiscalEmissaoService,
    protected readonly cota:    FiscalCotaService,
  ) {}

  /** NFE ou NFCE — o mesmo valor do módulo exigido pelo controller concreto. */
  protected abstract get tipoDocumento(): TipoDocumentoEmissivel

  protected parse<T>(schema: { parse: (x: unknown) => T }, valor: unknown): T {
    try {
      return schema.parse(valor)
    } catch (e) {
      if (e instanceof ZodError) {
        throw new BadRequestException({
          erro: 'Estrutura JSON inválida',
          detalhes: e.issues.map(issue => ({
            campo: issue.path.join('.'),
            mensagem: issue.message
          }))
        })
      }
      throw e
    }
  }

  /**
   * O `X-Idempotency-Key` do ERP, quando enviado.
   *
   * Opcional de propósito: era ignorado até agora, e exigi-lo de repente
   * recusaria a emissão de todo ERP em campo. Ausente, a `ref` continua sendo a
   * trava — que é o que protege a emissão. Presente, vira a segunda camada.
   */
  protected chave(valor?: string): string | undefined {
    if (valor === undefined || valor === null || valor.trim() === '') return undefined
    return this.parse(chaveIdempotenciaSchema, valor)
  }

  @Post('emitir')
  emitir(
    @Req() req: ReqErp,
    @Body() body: unknown,
    @Headers('x-idempotency-key') chaveIdempotencia?: string,
    @Headers('x-confirmar-duplicidade') confirmar?: string,
  ) {
    const dados = this.parse(emitirNotaSchema, body)
    return this.emissao.emitir(
      req.erp.licencaId,
      dados.ref,
      dados.payload,
      this.tipoDocumento,
      this.chave(chaveIdempotencia),
      confirmouDuplicidade(confirmar),
    )
  }

  @Get('consultar')
  consultar(
    @Req() req: ReqErp,
    @Query('ref') ref: unknown
  ) {
    const refValida = this.parse(refNotaSchema, ref)
    return this.emissao.consultar(req.erp.licencaId, refValida, this.tipoDocumento)
  }

  /**
   * PDF (DANFE/DANFCE) ou XML autorizado de uma nota emitida pelo NotaBig.
   *
   * O NotaBig não está na internet, então a plataforma repassa os bytes. São
   * estas as URLs que vão em `url_pdf`/`url_xml` das notas do NotaBig, e o ERP
   * baixa com o mesmo token de sempre.
   */
  @Get('arquivo/:arquivo')
  async arquivo(
    @Req() req: ReqErp,
    @Param('arquivo') arquivo: string,
    @Query('ref') ref: unknown,
    @Res() res: Response,
  ) {
    if (arquivo !== 'danfe' && arquivo !== 'xml') {
      throw new NotFoundException({ codigo: 'ARQUIVO_DESCONHECIDO', mensagem: 'Arquivo desconhecido: use danfe ou xml.' })
    }
    const refValida = this.parse(refNotaSchema, ref)
    const baixado = await this.emissao.baixarArquivo(req.erp.licencaId, refValida, arquivo)
    const nome = baixado.nomeArquivo ?? `${arquivo === 'xml' ? 'nota' : 'danfe'}-${refValida}.${arquivo === 'xml' ? 'xml' : 'pdf'}`
    res.setHeader('Content-Type', baixado.contentType)
    res.setHeader('Content-Disposition', `attachment; filename="${nome.replace(/[^\w.\-]/g, '_')}"`)
    res.setHeader('Cache-Control', 'private, no-store')
    res.send(baixado.bytes)
  }

  @Post('cancelar')
  cancelar(
    @Req() req: ReqErp,
    @Body() body: unknown
  ) {
    const dados = this.parse(cancelarNotaSchema, body)
    return this.emissao.cancelar(req.erp.licencaId, dados.ref, dados.justificativa, this.tipoDocumento)
  }

  /**
   * Inutiliza uma faixa de numeração que não virou nota.
   *
   * Sem `ref`: o evento é identificado pela própria faixa. O CNPJ NÃO vem do
   * corpo — sai da configuração da licença, como na emissão, porque inutilizar
   * numeração de outro emitente é um evento que a SEFAZ registra e ninguém
   * desfaz.
   */
  @Post('inutilizar')
  inutilizar(
    @Req() req: ReqErp,
    @Body() body: unknown,
    @Headers('x-idempotency-key') chaveIdempotencia?: string,
  ) {
    const dados = this.parse(inutilizarSchema, body)
    return this.emissao.inutilizar(
      req.erp.licencaId,
      dados,
      this.tipoDocumento,
      this.chave(chaveIdempotencia),
    )
  }

  /**
   * Quanto desta licença já foi usado no mês.
   *
   * Existe para o ERP conseguir avisar o operador ANTES de ele montar a nota
   * inteira e levar um 402 no envio. Não é trava: quem barra de verdade é o
   * `emitir`, no servidor, porque toda emissão passa por aqui de qualquer jeito.
   *
   * Devolve também o ambiente vigente, decidido pela plataforma — é o que
   * permite ao ERP mostrar "Homologação" ou "Produção" sem chutar.
   */
  @Get('consumo')
  consumo(@Req() req: ReqErp) {
    return this.cota.consumoMensal(req.erp.licencaId, this.tipoDocumento)
  }
}

/**
 * A ordem dos guards importa: `ErpLicencaGuard` valida o JWT e preenche
 * `request.erp`, e só então o `ModuloGuard` tem o que ler. Invertidos, o
 * segundo não acharia licença nenhuma.
 *
 * O `RequerModulo` fica AQUI, no controller do fiscal, e não no
 * `ErpLicencaGuard`: aquele protege todas as rotas `/erp/*`, e mexer nele
 * colocaria uma trava de módulo no caminho de conectar, validar e heartbeat de
 * toda a base.
 */
@Public()
@UseGuards(ErpLicencaGuard, ModuloGuard)
@RequerModulo(MODULO_NFE)
@Controller('erp/fiscal/nfe')
export class FiscalController extends FiscalErpControllerBase {
  constructor(emissao: FiscalEmissaoService, cota: FiscalCotaService) { super(emissao, cota) }
  protected get tipoDocumento(): TipoDocumentoEmissivel { return MODULO_NFE }

  /**
   * Carta de correção de uma nota já autorizada.
   *
   * Está AQUI, e não na classe-base, de propósito: NFC-e não tem carta de
   * correção na legislação. Na base, o controller de NFC-e herdaria um
   * `/erp/fiscal/nfce/carta-correcao` que a Focus responderia com 404 — e o
   * ERP leria esse 404 como "a plataforma ainda não recebe carta", que é
   * mentira.
   */
  @Post('carta-correcao')
  cartaCorrecao(@Req() req: ReqErp, @Body() body: unknown) {
    const dados = this.parse(cartaCorrecaoSchema, body)
    return this.emissao.cartaCorrecao(req.erp.licencaId, dados.ref, dados.correcao)
  }
}

/**
 * NFC-e: mesmo fluxo, módulo próprio.
 *
 * Exige `NFCE` e não `NFE` porque são produtos separados no catálogo, com cota
 * separada no contador — quem vende só mercadoria no balcão não deveria pagar
 * pelos dois, e uma NFC-e emitida não pode comer a cota de NF-e do cliente.
 */
@Public()
@UseGuards(ErpLicencaGuard, ModuloGuard)
@RequerModulo(MODULO_NFCE)
@Controller('erp/fiscal/nfce')
export class FiscalNfceController extends FiscalErpControllerBase {
  constructor(emissao: FiscalEmissaoService, cota: FiscalCotaService) { super(emissao, cota) }
  protected get tipoDocumento(): TipoDocumentoEmissivel { return MODULO_NFCE }
}

/**
 * O estado fiscal desta licença, para a tela do ERP.
 *
 * Fora dos controllers acima, e sem `RequerModulo`, de propósito: é justamente
 * o ERP que ainda NÃO consegue emitir que mais precisa desta resposta — para
 * mostrar o ambiente vigente e o que falta configurar, em vez de deixar o
 * lojista descobrir no erro da primeira nota.
 *
 * Não devolve segredo nenhum: nem o token da Focus, nem o CSC — que a
 * plataforma não guarda, porque ele fica no cadastro da empresa na Focus.
 */
@Public()
@UseGuards(ErpLicencaGuard)
@Controller('erp/fiscal')
export class FiscalConfigController {
  constructor(
    private readonly onboarding: FiscalOnboardingService,
    private readonly franquia:   FiscalFranquiaService,
  ) {}

  @Get('config')
  config(@Req() req: ReqErp) {
    return this.onboarding.configFiscal(req.erp.licencaId)
  }

  /**
   * Franquia do mês, todos os documentos somados: quantas notas foram, quantas
   * faltam, quanto já passou e quanto vai ser cobrado. Fora dos controllers de
   * emissão pelo mesmo motivo do `/config`: vale para qualquer documento.
   */
  @Get('franquia')
  situacaoFranquia(@Req() req: ReqErp) {
    return this.franquia.situacao(req.erp.licencaId)
  }

  /**
   * O certificado A1 do lojista, a caminho da emissora.
   *
   * Vive neste controller, e não nos de emissão, pelo mesmo motivo do `/config`:
   * quem ainda não emite é exatamente quem precisa desta rota. Sob `RequerModulo`
   * ela devolveria 403 ao cliente que acabou de comprar o módulo e ainda não teve
   * a licença remoída — e esse 403 chegaria ao ERP como recusa do certificado.
   *
   * O corpo traz a `senha` e o `.pfx` inteiro. Nenhum dos dois pode aparecer em
   * log, em mensagem de erro ou na resposta.
   */
  /**
   * Validação que devolve o CAMPO e a mensagem, nunca o valor recebido.
   *
   * Tudo o que entra por este controller é segredo — a senha do certificado, o
   * `.pfx`, o CSC. O `parse` da classe-base já faz o mesmo; está repetido aqui
   * porque este controller não a herda, e é um método (não uma cópia por rota)
   * para que a próxima rota de segredo não nasça ecoando o que recebeu.
   */
  private parse<T>(schema: { parse: (x: unknown) => T }, valor: unknown): T {
    try {
      return schema.parse(valor)
    } catch (e) {
      if (e instanceof ZodError) {
        throw new BadRequestException({
          erro: 'Estrutura JSON inválida',
          detalhes: e.issues.map(issue => ({
            campo: issue.path.join('.'),
            mensagem: issue.message,
          })),
        })
      }
      throw e
    }
  }

  @Post('certificado')
  certificado(@Req() req: ReqErp, @Body() body: unknown) {
    const dados = this.parse(enviarCertificadoSchema, body)
    return this.onboarding.enviarCertificado(
      req.erp.licencaId,
      dados.arquivo_base64,
      dados.senha,
    )
  }

  /**
   * Ativa a emissão num passo só: empresa na Focus (cria se faltar),
   * certificado, habilitação e tokens. Sem `RequerModulo` pelo mesmo motivo do
   * certificado; a trava de custo (só cria ficha com NFE/NFCE explícito na
   * licença) está no serviço. Corpo com certificado e senha: nada em log.
   */
  @Post('ativacao')
  ativacao(@Req() req: ReqErp, @Body() body: unknown) {
    const dados = this.parse(ativarEmissaoSchema, body)
    return this.onboarding.ativarEmissao(req.erp.licencaId, req.erp.modulos, {
      emitente:       dados.emitente as any,
      email:          dados.email,
      telefone:       dados.telefone,
      arquivo_base64: dados.arquivo_base64,
      senha:          dados.senha,
      nfse_login_prefeitura: dados.nfse_login_prefeitura,
      nfse_senha_prefeitura: dados.nfse_senha_prefeitura,
    })
  }

  /**
   * O CSC do lojista, a caminho da ficha da empresa na Focus.
   *
   * Mesma casa e mesmas razões do certificado: sem `RequerModulo`, porque o
   * lojista cadastra o CSC ANTES de conseguir emitir o primeiro cupom, e um 403
   * aqui chegaria ao ERP como "a plataforma recusou o seu CSC".
   *
   * O `csc_token` é o segredo que monta o QR Code da NFC-e. Não entra em log,
   * em mensagem de erro nem na resposta — a plataforma o repassa à Focus e não
   * o guarda. O que fica aqui é só o marcador `cscConfigurado`.
   */
  @Post('csc')
  csc(@Req() req: ReqErp, @Body() body: unknown) {
    const dados = this.parse(cadastrarCscSchema, body)
    return this.onboarding.cadastrarCsc(
      req.erp.licencaId,
      dados.csc_id,
      dados.csc_token,
    )
  }
}

// ============================================================================
// As rotas ANTIGAS de configuração do fiscal chamadas pelo ERP (fiscal FIS-13 §4.3):
//   GET /erp/fiscal/config · POST /erp/fiscal/certificado · POST /erp/fiscal/ativacao · POST /erp/fiscal/csc
//
// Nenhuma exige o módulo NFE (@SemModuloFiscal): quem ainda não emite é quem mais precisa delas.
// Corpo com certificado e senha: NADA disto vai a log nem a mensagem de erro.
// ============================================================================
import { Body, Controller, Get, Post, Req, UseFilters, UseGuards } from '@nestjs/common'
import type { Request } from 'express'
import { ErroNoFormatoLegado, FormatoLegado } from '../../../plataforma/http/formato-legado.decorator'
import { RotaDoErpLegada } from '../../../plataforma/seguranca/decorators'
import { AtivarEmissaoDoErp, ConsultarConfigDoErpAntigo, EnviarCertificadoDoErp, ErpFiscalGuard, SemModuloFiscal } from '../../fiscal'
import { ativarEmissaoSchema, cadastrarCscSchema, enviarCertificadoSchema } from './esquemas-do-legado'
import { ContextoDoFiscalLegado, FiltroDoFiscalLegado } from './filtro-do-fiscal-legado'
import { erroDocumentoNaoSuportado, paraRespostaDaAtivacao, paraRespostaDaConfig, paraRespostaDoCertificado } from './traduzir-para-erp'
import { validarFiscalComoOLegado } from './validar-fiscal-como-o-legado'

// O que todo caso de uso recebe: quem pediu (a licença) e o id da requisição. Aqui não há emitente (nem sempre há ficha).
function contextoDaLicenca(req: Request) {
  const id = req.requisicaoId ?? null
  return { idDaRequisicao: id ?? '', requisicaoId: id, quem: req.erp?.licencaId ?? '' }
}

@Controller('erp/fiscal')
@FormatoLegado()
@UseGuards(ErpFiscalGuard)
@SemModuloFiscal() //                  o guard confere máquina e licença, mas NÃO exige o módulo nem a ficha
@UseFilters(FiltroDoFiscalLegado)
export class ConfigLegadoController {
  constructor(
    private readonly config: ConsultarConfigDoErpAntigo,
    private readonly certificado: EnviarCertificadoDoErp,
    private readonly ativacao: AtivarEmissaoDoErp,
  ) {}

  // Lê só a ficha local: NUNCA chama a NotaBig.
  @Get('config')
  @RotaDoErpLegada()
  @ContextoDoFiscalLegado({ grupo: 'config', operacao: 'consultar' })
  async lerConfig(@Req() req: Request) {
    return paraRespostaDaConfig(await this.config.executar({ licencaId: req.erp!.licencaId }))
  }

  @Post('certificado')
  @RotaDoErpLegada()
  @ContextoDoFiscalLegado({ grupo: 'config', operacao: 'certificado' })
  async enviarCertificado(@Req() req: Request, @Body() corpo: unknown) {
    const dados = validarFiscalComoOLegado(enviarCertificadoSchema, corpo, req.url)
    const enviado = await this.certificado.executar({ ...contextoDaLicenca(req), licencaId: req.erp!.licencaId, arquivoBase64: dados.arquivo_base64, senha: dados.senha })
    return paraRespostaDoCertificado(enviado)
  }

  @Post('ativacao')
  @RotaDoErpLegada()
  @ContextoDoFiscalLegado({ grupo: 'config', operacao: 'ativacao' })
  async ativar(@Req() req: Request, @Body() corpo: unknown) {
    const dados = validarFiscalComoOLegado(ativarEmissaoSchema, corpo, req.url)
    // Como o legado: o CNPJ do emitente precisa ter 14 dígitos (senão, 400 com este código e esta frase).
    if (dados.emitente.cnpj.replace(/\D/g, '').length !== 14)
      throw new ErroNoFormatoLegado(400, { statusCode: 400, path: req.url, message: 'O CNPJ da empresa não foi informado em Dados da Empresa.', codigo: 'EMITENTE_SEM_CNPJ' })
    // razão social e inscrição só valem se vierem como texto (o emitente passa solto, de qualquer tipo).
    const texto = (valor: unknown) => (typeof valor === 'string' && valor.trim() !== '' ? valor.trim() : null)
    const feita = await this.ativacao.executar({
      ...contextoDaLicenca(req), licencaId: req.erp!.licencaId, arquivoBase64: dados.arquivo_base64, senha: dados.senha,
      emitente: { cnpj: dados.emitente.cnpj, razaoSocial: texto(dados.emitente.razao_social), inscricaoEstadual: texto(dados.emitente.inscricao_estadual) },
    }) // os campos nfse_*, email e telefone são IGNORADOS (NFS-e acabou; a NotaBig não os usa)
    return paraRespostaDaAtivacao(feita)
  }

  // O CSC é só da NFC-e, que acabou: valida o corpo como o legado (sem nunca ecoar o token) e responde 501.
  @Post('csc')
  @RotaDoErpLegada()
  @ContextoDoFiscalLegado({ grupo: 'config', operacao: 'certificado' })
  cadastrarCsc(@Req() req: Request, @Body() corpo: unknown): never {
    validarFiscalComoOLegado(cadastrarCscSchema, corpo, req.url)
    const antigo = erroDocumentoNaoSuportado(req.url)
    throw new ErroNoFormatoLegado(antigo.status, antigo.corpo)
  }
}

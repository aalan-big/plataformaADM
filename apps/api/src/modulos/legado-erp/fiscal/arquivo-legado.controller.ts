// ============================================================================
// GET /erp/fiscal/nfe/arquivo/:assinatura — baixa o XML ou o DANFE por uma URL ASSINADA (fiscal FIS-13 §6.6).
//
// A Focus devolvia links públicos; os arquivos da NotaBig só saem com o token dela, que não sai do servidor.
// Então o ERP recebe um link assinado (HMAC, 24 horas) e baixa com um GET simples, sem token.
// Assinatura falsa, adulterada ou vencida → 404 sem dizer qual (sem pista).
// ============================================================================
import { Controller, Get, Param, Req, Res, UseFilters } from '@nestjs/common'
import type { Request, Response } from 'express'
import { FormatoLegado, ErroNoFormatoLegado } from '../../../plataforma/http/formato-legado.decorator'
import { RotaPublica } from '../../../plataforma/seguranca/decorators'
import { AssinarUrlDeArquivo, BaixarArquivo, ResolverEmitente, contextoDoErp, enviarArquivo, type ConteudoDaAssinatura, type QualArquivo } from '../../fiscal'
import { ContextoDoFiscalLegado, FiltroDoFiscalLegado } from './filtro-do-fiscal-legado'

// O tipo da assinatura → o arquivo que o fiscal novo sabe entregar.
function qualArquivo(c: ConteudoDaAssinatura): QualArquivo | null {
  switch (c.tipo) {
    case 'xml': return { tipo: 'XML_DA_NOTA' }
    case 'danfe': return { tipo: 'DANFE' }
    case 'xml-carta': return c.sequencia ? { tipo: 'XML_DA_CARTA', sequencia: c.sequencia } : null
    case 'pdf-carta': return c.sequencia ? { tipo: 'PDF_DA_CARTA', sequencia: c.sequencia } : null
    default: return null
  }
}

@Controller('erp/fiscal/nfe/arquivo')
@FormatoLegado()
@UseFilters(FiltroDoFiscalLegado)
export class ArquivoLegadoController {
  constructor(
    private readonly assinador: AssinarUrlDeArquivo,
    private readonly baixar: BaixarArquivo,
    private readonly emitentes: ResolverEmitente,
  ) {}

  @Get(':assinatura')
  @RotaPublica() //                      sem token: quem autoriza é a assinatura
  @ContextoDoFiscalLegado({ grupo: 'nota', operacao: 'arquivo' })
  async baixarArquivo(@Req() req: Request, @Param('assinatura') assinatura: string, @Res() res: Response) {
    const naoEncontrado = () => new ErroNoFormatoLegado(404, { statusCode: 404, path: req.path, message: 'Arquivo não encontrado.' })
    const conteudo = this.assinador.conferir(assinatura, new Date())
    const qual = conteudo ? qualArquivo(conteudo) : null
    if (!conteudo || !qual) throw naoEncontrado()

    // O CNPJ vem da ficha da licença (a assinatura só diz licença e ref): a loja só alcança o próprio CNPJ.
    const emitente = await this.emitentes.executar({ licencaId: conteudo.licencaId, hwid: null, exigirModulo: true })
    const arquivo = await this.baixar.executar({
      ...contextoDoErp(req, { licencaId: conteudo.licencaId, cnpj: emitente.cnpj ?? '', ambiente: emitente.ambiente ?? 0 }),
      cnpj: emitente.cnpj ?? '', ref: conteudo.ref, qual,
    })
    // enviarArquivo escreve os bytes sem envelope e com os cabeçalhos da FIS-06 (no-store, nosniff).
    enviarArquivo(res, arquivo)
  }
}

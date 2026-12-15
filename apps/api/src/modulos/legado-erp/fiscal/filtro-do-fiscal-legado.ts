// ============================================================================
// Filtro de erros das rotas antigas do fiscal (fiscal FIS-13 §6.3).
//
// Um "filtro de exceção" do Nest pega o erro que escapou da rota e decide a resposta. Este pega só o
// ErroDeNegocio (os erros do módulo fiscal novo) e o devolve no FORMATO ANTIGO que o ERP lê, com o status
// e o código que o legado dava (traduzir-para-erp.ts). Os outros erros seguem para o filtro global.
//
// Cada rota diz de que tipo ela é com @ContextoDoFiscalLegado(...): algumas mensagens do legado mudam
// conforme a rota (ex.: "sem ficha" em nota × em certificado).
// ============================================================================
import { Catch, Inject, SetMetadata, type ArgumentsHost, type ExceptionFilter, type ExecutionContext } from '@nestjs/common'
import { Reflector } from '@nestjs/core'
import type { Request, Response } from 'express'
import type { Logger } from 'pino'
import { ErroDeNegocio } from '../../../plataforma/erros/erro-de-negocio'
import { LOGGER } from '../../../plataforma/logs/logger'
import { paraErroAntigo, type ContextoDoErro } from './traduzir-para-erp'

const CONTEXTO_DO_FISCAL_LEGADO = 'contextoDoFiscalLegado'

// Carimbo de método: "esta rota é do grupo X e faz a operação Y" (lido pelo filtro abaixo).
export const ContextoDoFiscalLegado = (contexto: ContextoDoErro) => SetMetadata(CONTEXTO_DO_FISCAL_LEGADO, contexto)

@Catch(ErroDeNegocio)
export class FiltroDoFiscalLegado implements ExceptionFilter {
  constructor(private readonly reflector: Reflector, @Inject(LOGGER) private readonly logger: Logger) {}

  catch(erro: ErroDeNegocio, host: ArgumentsHost) {
    const req = host.switchToHttp().getRequest<Request>()
    const res = host.switchToHttp().getResponse<Response>()
    // Sem carimbo (rota nova que esqueceu), assume "nota/consultar": o mais neutro.
    const contexto = this.reflector.get<ContextoDoErro | undefined>(CONTEXTO_DO_FISCAL_LEGADO, (host as ExecutionContext).getHandler())
      ?? { grupo: 'nota', operacao: 'consultar' }
    const antigo = paraErroAntigo(erro, req.url, contexto)
    // Código sem tradução: o ERP recebe o status mais próximo e o suporte vê o código aqui (teste 28).
    if (antigo.lacuna) this.logger.warn({ codigo: antigo.lacuna, rota: req.path, requisicaoId: req.requisicaoId }, 'erro do fiscal sem tradução para o ERP antigo')
    res.status(antigo.status).json(antigo.corpo)
  }
}

// ============================================================================
// Filtro de erros das rotas antigas do fiscal (fiscal FIS-13 §6.3).
//
// Um "filtro de exceção" do Nest pega o erro que escapou da rota e decide a resposta. Este pega só o
// ErroDeNegocio (os erros do módulo fiscal novo) e o devolve no FORMATO ANTIGO que o ERP lê, com o status
// e o código que o legado dava (traduzir-para-erp.ts). Os outros erros seguem para o filtro global.
//
// Algumas mensagens do legado mudam conforme a rota (ex.: "sem ficha" em nota × em certificado). O filtro
// descobre a rota pelo CAMINHO da requisição: um erro do guard (antes do método da rota rodar) também passa
// por aqui, e nesse momento o Nest ainda não sabe qual método seria chamado.
// ============================================================================
import { Catch, Inject, type ArgumentsHost, type ExceptionFilter } from '@nestjs/common'
import type { Request, Response } from 'express'
import type { Logger } from 'pino'
import { ErroDeNegocio } from '../../../plataforma/erros/erro-de-negocio'
import { LOGGER } from '../../../plataforma/logs/logger'
import { paraErroAntigo, type ContextoDoErro } from './traduzir-para-erp'

// Caminho → de que rota se trata. A primeira que casar vale.
const ROTAS: Array<[RegExp, ContextoDoErro]> = [
  [/^\/erp\/fiscal\/nfe\/emitir/, { grupo: 'nota', operacao: 'emitir' }],
  [/^\/erp\/fiscal\/nfe\/consultar/, { grupo: 'nota', operacao: 'consultar' }],
  [/^\/erp\/fiscal\/nfe\/cancelar/, { grupo: 'nota', operacao: 'cancelar' }],
  [/^\/erp\/fiscal\/nfe\/inutilizar/, { grupo: 'nota', operacao: 'inutilizar' }],
  [/^\/erp\/fiscal\/nfe\/carta-correcao/, { grupo: 'nota', operacao: 'carta' }],
  [/^\/erp\/fiscal\/nfe\/arquivo\//, { grupo: 'nota', operacao: 'arquivo' }],
  [/^\/erp\/fiscal\/certificado/, { grupo: 'config', operacao: 'certificado' }],
  [/^\/erp\/fiscal\/ativacao/, { grupo: 'config', operacao: 'ativacao' }],
  [/^\/erp\/fiscal\/config/, { grupo: 'config', operacao: 'consultar' }],
]

export function contextoDaRota(caminho: string): ContextoDoErro {
  return ROTAS.find(([padrao]) => padrao.test(caminho))?.[1] ?? { grupo: 'nota', operacao: 'consultar' }
}

@Catch(ErroDeNegocio)
export class FiltroDoFiscalLegado implements ExceptionFilter {
  constructor(@Inject(LOGGER) private readonly logger: Logger) {}

  catch(erro: ErroDeNegocio, host: ArgumentsHost) {
    const req = host.switchToHttp().getRequest<Request>()
    const res = host.switchToHttp().getResponse<Response>()
    const antigo = paraErroAntigo(erro, req.url, contextoDaRota(req.path))
    // Código sem tradução: o ERP recebe o status mais próximo e o suporte vê o código aqui (teste 28).
    if (antigo.lacuna) this.logger.warn({ codigo: antigo.lacuna, rota: req.path, requisicaoId: req.requisicaoId }, 'erro do fiscal sem tradução para o ERP antigo')
    res.status(antigo.status).json(antigo.corpo)
  }
}

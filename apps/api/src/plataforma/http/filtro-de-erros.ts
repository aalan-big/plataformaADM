// ============================================================================
// Filtro de erros global (regra api-contract §5; acordo da plataforma D-10 e D-11).
//
// Um "filtro de exceção" pega QUALQUER erro que escapar de uma rota e decide a
// resposta. Rotas /v2: { erro: { codigo, mensagem, detalhes } }. Rotas com
// @FormatoLegado(): { statusCode, path, message, codigo?, detalhes? }, igual ao
// filtro do legado (apps/server/src/core/filters/http-exception.filter.ts).
// ============================================================================
import { Catch, HttpException, Inject, type ArgumentsHost, type ExceptionFilter, type ExecutionContext } from '@nestjs/common'
import { Reflector } from '@nestjs/core'
import type { Request, Response } from 'express'
import { ZodValidationException } from 'nestjs-zod'
import type { Logger } from 'pino'
import type { ZodError } from 'zod'
import { ErroDeNegocio } from '../erros/erro-de-negocio'
import { LOGGER } from '../logs/logger'
import { ErroNoFormatoLegado, ehFormatoLegado } from './formato-legado.decorator'
import { statusPorTipo } from './status-por-tipo'
import { traduzirErrosDoZod } from './traduzir-erros-do-zod'

// O que o filtro decidiu, antes de escolher o formato.
interface Decisao {
  status: number
  codigo: string // para o /v2 (sempre tem)
  mensagem: string // para o /v2
  detalhes: unknown // null quando não há
  codigoLegado?: string // no formato antigo, o código só aparece se quem lançou definiu um
  mensagemLegada: string // no formato antigo, a mensagem é a original
}

const MENSAGEM_INTERNA = 'Erro interno. Tente de novo em instantes.'
const MENSAGEM_INTERNA_LEGADA = 'Erro interno do servidor' // a mesma do filtro do legado

@Catch() // sem argumento = pega qualquer erro
export class FiltroDeErros implements ExceptionFilter {
  constructor(
    private readonly reflector: Reflector,
    @Inject(LOGGER) private readonly logger: Logger,
  ) {}

  catch(erro: unknown, host: ArgumentsHost) {
    const req = host.switchToHttp().getRequest<Request>()
    const res = host.switchToHttp().getResponse<Response>()

    // O legado-erp pediu um status e um corpo exatos: devolve sem mexer.
    if (erro instanceof ErroNoFormatoLegado) return res.status(erro.status).json(erro.corpo)

    const decisao = this.decidir(erro)

    // Só erro NÃO previsto vai inteiro (com a pilha) para o log. Na resposta, nunca.
    if (decisao.status === 500)
      this.logger.error({ err: erro, requisicaoId: req.requisicaoId, rota: req.path }, 'erro não previsto')

    if (this.formatoLegado(host, req)) {
      return res.status(decisao.status).json({
        statusCode: decisao.status,
        path: req.url, // como o legado: o caminho com a query string
        message: decisao.mensagemLegada,
        ...(decisao.codigoLegado !== undefined ? { codigo: decisao.codigoLegado } : {}),
        ...(decisao.detalhes != null ? { detalhes: decisao.detalhes } : {}),
      })
    }
    return res.status(decisao.status).json({
      erro: { codigo: decisao.codigo, mensagem: decisao.mensagem, detalhes: decisao.detalhes ?? null },
    })
  }

  // A resposta deve sair no formato antigo?
  private formatoLegado(host: ArgumentsHost, req: Request): boolean {
    // Erro dentro de uma rota: o contexto sabe qual é a rota, e a rota diz o formato.
    const contexto = host as ExecutionContext
    if (typeof contexto.getHandler === 'function' && contexto.getHandler())
      return ehFormatoLegado(this.reflector, contexto)
    // Sem rota (ex.: 404 de caminho inexistente): só o /v2 é do sistema novo.
    return !req.path.startsWith('/v2')
  }

  // Traduz o erro em status, código e mensagens.
  private decidir(erro: unknown): Decisao {
    // 1. Erro de negócio: o tipo dá o status.
    if (erro instanceof ErroDeNegocio)
      return {
        status: statusPorTipo[erro.tipo],
        codigo: erro.codigo,
        mensagem: erro.mensagem,
        detalhes: erro.detalhes,
        codigoLegado: erro.codigo,
        mensagemLegada: erro.mensagem,
      }

    // 2. Corpo fora do schema Zod (pipe global do nestjs-zod).
    if (erro instanceof ZodValidationException) {
      // O nestjs-zod tipa o erro como "unknown"; ele é sempre um ZodError.
      const detalhes = traduzirErrosDoZod((erro.getZodError() as ZodError).issues)
      return {
        status: 422,
        codigo: 'ENTRADA_INVALIDA',
        mensagem: 'Alguns campos estão inválidos.',
        detalhes,
        codigoLegado: 'ENTRADA_INVALIDA',
        mensagemLegada: 'Alguns campos estão inválidos.',
      }
    }

    // 3. Erro HTTP do próprio Nest ou do Express (404 de rota, JSON quebrado...).
    if (erro instanceof HttpException) {
      const status = erro.getStatus()
      const corpo = erro.getResponse()
      const objeto = typeof corpo === 'object' && corpo !== null ? (corpo as Record<string, unknown>) : null
      // Mesma ordem de procura do filtro do legado: message, erro, mensagem.
      const original = typeof corpo === 'string' ? corpo : String(objeto?.message ?? objeto?.erro ?? objeto?.mensagem ?? 'Erro')
      const codigoDoCorpo = typeof objeto?.codigo === 'string' ? objeto.codigo : undefined
      const detalhes = objeto && 'detalhes' in objeto ? objeto.detalhes : null

      let codigo = codigoDoCorpo ?? `ERRO_HTTP_${status}`
      let mensagem = original
      // Códigos padrão do /v2 para os erros HTTP que não trazem código (no formato antigo, nada muda).
      if (!codigoDoCorpo && status === 400) [codigo, mensagem] = ['REQUISICAO_INVALIDA', 'Requisição inválida.']
      if (!codigoDoCorpo && status === 401) codigo = 'NAO_AUTENTICADO' // mensagem = a do guard
      if (!codigoDoCorpo && status === 404) [codigo, mensagem] = ['ROTA_NAO_ENCONTRADA', 'Rota não encontrada.']
      if (!codigoDoCorpo && status === 429) [codigo, mensagem] = ['LIMITE_EXCEDIDO', 'Muitas requisições. Aguarde um minuto.']

      return { status, codigo, mensagem, detalhes, codigoLegado: codigoDoCorpo, mensagemLegada: original }
    }

    // 4. Qualquer outra coisa é bug: 500 genérico.
    return {
      status: 500,
      codigo: 'ERRO_INTERNO',
      mensagem: MENSAGEM_INTERNA,
      detalhes: null,
      mensagemLegada: MENSAGEM_INTERNA_LEGADA,
    }
  }
}

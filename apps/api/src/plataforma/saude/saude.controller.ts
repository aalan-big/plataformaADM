// ============================================================================
// GET /v2/saude — o processo está de pé e alcança o banco? (PLAT-04 §4.1)
// Usada pelo nginx, pelo PM2 e por quem monitora. Pública, sem X-ERP-Versao,
// e não revela versão, ambiente nem dados.
// ============================================================================
import { Controller, Get, Inject } from '@nestjs/common'
import type { Logger } from 'pino'
import { z } from 'zod'
import { BancoDeDados } from '../banco/banco-de-dados'
import { ErroDeNegocio } from '../erros/erro-de-negocio'
import { RespostaV2 } from '../http/openapi'
import { LOGGER } from '../logs/logger'
import { RotaPublica } from '../seguranca/decorators'

// Formato da resposta, usado só para documentar no OpenAPI.
const respostaDaSaude = z.object({ status: z.literal('ok'), banco: z.literal('ok') })

@Controller('v2/saude')
export class SaudeController {
  constructor(
    private readonly banco: BancoDeDados,
    @Inject(LOGGER) private readonly logger: Logger,
  ) {}

  @Get()
  @RotaPublica()
  @RespostaV2(respostaDaSaude, 'RespostaDaSaude')
  async verificar() {
    try {
      await this.banco.consultar('SELECT 1') // a consulta mais barata que existe
    } catch (erro) {
      this.logger.warn({ err: erro }, 'saúde: banco indisponível')
      throw new ErroDeNegocio('BANCO_INDISPONIVEL', 'Banco de dados indisponível.', 'INDISPONIVEL')
    }
    return { status: 'ok', banco: 'ok' }
  }
}

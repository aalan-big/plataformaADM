// ============================================================================
// O emitente da chamada do ERP (fiscal FIS-09 §6.B.4 e §6.B.5).
//
// O ERP NÃO escolhe o emitente. O guard (erp-fiscal.guard.ts) descobre o CNPJ e o
// ambiente pela licença do token e guarda o resultado na requisição
// (req.emitenteDoErp). Os controllers pegam esse resultado pelos decorators daqui
// e só CONFEREM o que o corpo disse contra ele.
// ============================================================================
import { createParamDecorator, type ExecutionContext } from '@nestjs/common'
import type { Request } from 'express'
import type { LicencaFiscal } from '../dominio/direito-fiscal'
import { ambienteDiferenteDaFicha, cnpjDiferenteDaLicenca } from '../dominio/erros'
import type { Contexto } from '../aplicacao/portas/consulta-do-token'
import type { EmitenteResolvido } from '../aplicacao/resolver-emitente'
import { idParaANotabig } from './id-da-requisicao'

// Ensina ao TypeScript que a requisição do Express ganha o campo "emitenteDoErp" (gravado pelo guard).
declare global {
  // eslint-disable-next-line @typescript-eslint/no-namespace
  namespace Express {
    interface Request {
      /** O emitente da licença do token, gravado pelo ErpFiscalGuard (fiscal FIS-09). */
      emitenteDoErp?: EmitenteResolvido
    }
  }
}

// O emitente como as rotas de nota o usam: CNPJ e ambiente SEMPRE preenchidos (o guard exige a ficha nelas).
export type EmitenteDoErp = { licencaId: string; cnpj: string; ambiente: number }

// "createParamDecorator" cria um decorator de parâmetro: @EmitenteDoErp() emitente. O Nest chama a função
// abaixo a cada requisição e entrega o resultado como o valor do parâmetro.
export const EmitenteDoErp = createParamDecorator((_dados: unknown, contexto: ExecutionContext): EmitenteDoErp => {
  const emitente = contexto.switchToHttp().getRequest<Request>().emitenteDoErp
  // Sem emitente, ou sem ficha: a rota esqueceu o ErpFiscalGuard (ou é a rota de config, que não tem emitente).
  // É erro de PROGRAMAÇÃO, não do ERP: falhar alto é melhor que emitir sem CNPJ.
  if (!emitente || emitente.cnpj === null || emitente.ambiente === null)
    throw new Error('@EmitenteDoErp() usado numa rota sem ErpFiscalGuard, ou sem a ficha fiscal.')
  return { licencaId: emitente.licencaId, cnpj: emitente.cnpj, ambiente: emitente.ambiente }
})

// Para a rota de config: a licença inteira, que o guard já leu (a rota não exige módulo nem ficha).
export const LicencaFiscalDoErp = createParamDecorator((_dados: unknown, contexto: ExecutionContext): LicencaFiscal => {
  const emitente = contexto.switchToHttp().getRequest<Request>().emitenteDoErp
  if (!emitente) throw new Error('@LicencaFiscalDoErp() usado numa rota sem ErpFiscalGuard.')
  return emitente.licenca
})

// Confere o que o CORPO disse contra a ficha da licença. Qualquer diferença recusa o pedido ANTES de
// chamar a NotaBig (um CNPJ de outra empresa numa inutilização, por exemplo, seria irreversível).
// "cnpj" e "ambiente" são opcionais porque nem toda rota os traz no corpo.
export function conferirCorpoContraEmitente(emitente: EmitenteDoErp, corpo: { cnpj?: string; ambiente?: number }): void {
  if (corpo.cnpj !== undefined && corpo.cnpj !== emitente.cnpj) throw cnpjDiferenteDaLicenca()
  if (corpo.ambiente !== undefined && corpo.ambiente !== emitente.ambiente) throw ambienteDiferenteDaFicha()
}

// O que toda chamada à NotaBig leva (como o contextoDaRequisicao do admin), mas "quem pediu" é a LICENÇA
// (não há admin aqui): a trilha mostra qual loja chamou (decisão D-5).
export function contextoDoErp(req: Request, emitente: EmitenteDoErp): Contexto {
  return {
    idDaRequisicao: idParaANotabig(req.requisicaoId),
    requisicaoId: req.requisicaoId ?? null,
    quem: emitente.licencaId,
  }
}

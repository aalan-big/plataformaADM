// ============================================================================
// @LicencaDoErp(): entrega ao controller QUEM é a licença (e a máquina) da
// requisição do ERP (fiscal FIS-09 parte A, §6.A.1).
//
// Antes, cada controller "pescava" o req.erp à mão (o backup tinha uma função
// copiada só para isso). Agora o padrão é um só para toda rota /v2/erp/*:
//
//   status(@LicencaDoErp() licenca) { ... }   // licenca = { licencaId, hwid }
// ============================================================================
import { createParamDecorator, type ExecutionContext } from '@nestjs/common'
import type { Request } from 'express'

// O que o decorator entrega: o id da licença e o hwid (identificador da máquina) que o
// token diz ser. O hwid é null quando o token não traz esse campo.
export type LicencaDoToken = { licencaId: string; hwid: string | null }

// "createParamDecorator" cria um decorator que vai ANTES de um parâmetro do método.
// O Nest chama a função abaixo a cada requisição e entrega o resultado como o valor do parâmetro.
export const LicencaDoErp = createParamDecorator((_dados: unknown, contexto: ExecutionContext): LicencaDoToken => {
  // O "contexto" é a requisição em andamento; pegamos a do Express para ler o que o guard gravou.
  const req = contexto.switchToHttp().getRequest<Request>()
  // req.erp é preenchido pelo guard global da plataforma em toda rota @RotaDoErp().
  // Se não estiver aqui, a rota esqueceu o @RotaDoErp(): é erro de PROGRAMAÇÃO, não do ERP.
  // Falhar alto é melhor que seguir com uma licença vazia (o código antigo do backup usava '' no lugar).
  if (!req.erp) throw new Error('@LicencaDoErp() usado numa rota sem @RotaDoErp().')
  return { licencaId: req.erp.licencaId, hwid: req.erp.hwid }
})

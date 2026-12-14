// ============================================================================
// Quem pode chamar cada rota (acordo da plataforma D-13).
//
// Toda rota usa UM destes decorators, no próprio método. Eles só gravam um
// "carimbo"; quem confere é o guard global (guarda-de-rotas.ts). Rota sem
// carimbo é negada, e o boot falha antes (conferir-rotas-no-boot.ts).
// Lição do achado B1: segurança declarada longe da rota é segurança que ninguém confere.
// ============================================================================
import { SetMetadata, applyDecorators } from '@nestjs/common'
import { ApiResponse } from '@nestjs/swagger'

export const QUEM_PODE_CHAMAR = 'quemPodeChamar'
export type QuemPodeChamar = 'admin' | 'erp' | 'erp-legado' | 'publico'

// Painel: token HS256 do admin (o mesmo do cookie do painel) COM o papel ADMIN (DV-35).
// "applyDecorators" junta dois decorators num só: o carimbo que o guard lê e a documentação
// do 403 no OpenAPI (token válido, mas sem ser administrador; código SEM_PERMISSAO).
export const RotaDoAdmin = () => applyDecorators(
  SetMetadata(QUEM_PODE_CHAMAR, 'admin' satisfies QuemPodeChamar),
  ApiResponse({ status: 403, description: 'Token válido, mas quem chamou não é administrador (papel ADMIN). Código SEM_PERMISSAO.' }),
)

// ERP no /v2: token RS256 da licença + cabeçalho X-ERP-Versao obrigatório.
export const RotaDoErp = () => SetMetadata(QUEM_PODE_CHAMAR, 'erp' satisfies QuemPodeChamar)

// ERP nas rotas antigas (legado-erp): token RS256; X-ERP-Versao opcional (o ERP antigo não manda).
export const RotaDoErpLegada = () => SetMetadata(QUEM_PODE_CHAMAR, 'erp-legado' satisfies QuemPodeChamar)

// Sem token (ex.: /v2/saude).
export const RotaPublica = () => SetMetadata(QUEM_PODE_CHAMAR, 'publico' satisfies QuemPodeChamar)

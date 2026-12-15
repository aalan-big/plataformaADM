// ============================================================================
// Documentação dos ERROS das rotas do fiscal no OpenAPI (FIS-05 a FIS-07).
//
// Todo erro sai no formato da plataforma: { erro: { codigo, mensagem, detalhes } }.
// Este atalho só escreve, no documento OpenAPI, QUAIS status a rota pode devolver
// e com quais códigos (a descrição de cada um). O 403 (não é admin) já vem do
// @RotaDoAdmin(); por isso ele não aparece aqui.
// ============================================================================
import { applyDecorators } from '@nestjs/common'
import { ApiResponse } from '@nestjs/swagger'

// Texto padrão de cada status. A rota pode trocar ou completar (ex.: listar os códigos dela).
const PADRAO: Record<number, string> = {
  401: 'Sem token ou token inválido. Código NAO_AUTENTICADO.',
  404: 'Não encontrado.',
  409: 'O estado impede o pedido (regra de negócio).',
  422: 'Dados inválidos (ENTRADA_INVALIDA, com a lista de campos em detalhes) ou recusados.',
  429: 'Muitos pedidos à NotaBig. Código NOTABIG_LIMITE_DE_PEDIDOS.',
  503: 'NotaBig indisponível, sem configuração ou com resposta inesperada (códigos NOTABIG_*).',
}

// Uso: @ErrosDaRota({ 401: null, 404: 'NOTA_NAO_ENCONTRADA', 503: null })
// "null" = usa o texto padrão; um texto = os códigos daquela rota, depois do texto padrão.
// "applyDecorators" junta vários decorators num só.
export function ErrosDaRota(erros: Record<number, string | null>) {
  return applyDecorators(
    ...Object.entries(erros).map(([status, codigos]) => {
      const padrao = PADRAO[Number(status)] ?? 'Erro.'
      return ApiResponse({ status: Number(status), description: codigos ? `${padrao} Códigos: ${codigos}.` : padrao })
    }),
  )
}

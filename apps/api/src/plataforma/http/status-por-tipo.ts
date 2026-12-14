// Tabela "tipo do erro de negócio → status HTTP" (acordo da plataforma D-08).
// Fica SÓ aqui: o domínio diz o que aconteceu; a plataforma decide o status.
import type { TipoDeErro } from '../erros/erro-de-negocio'

// "Record<TipoDeErro, number>" obriga a ter uma linha para cada tipo: se alguém criar
// um tipo novo em erro-de-negocio.ts e esquecer daqui, o compilador acusa.
export const statusPorTipo: Record<TipoDeErro, number> = {
  REQUISICAO_INVALIDA: 400,
  NAO_AUTENTICADO: 401,
  PROIBIDO: 403,
  NAO_ENCONTRADO: 404,
  CONFLITO: 409,
  ENTRADA_INVALIDA: 422,
  ERP_DESATUALIZADO: 426,
  LIMITE_EXCEDIDO: 429,
  INDISPONIVEL: 503,
}

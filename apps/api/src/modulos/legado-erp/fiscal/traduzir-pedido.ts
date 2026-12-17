// ============================================================================
// Traduz o pedido de nota que o ERP monta (formato da Focus) para o pedido da NotaBig (fiscal FIS-13 §6.2).
// Função PURA: não chama nada, não lê banco.
//
// A NotaBig aceita "o mesmo pedido da Focus, mais o ambiente": quase tudo passa como veio.
// ============================================================================
import { ErroDeNegocio } from '../../../plataforma/erros/erro-de-negocio'
import type { PedidoDeNota } from '../../fiscal'

// Só os dígitos de um CNPJ (o ERP pode mandar com pontos e barra).
const soDigitos = (texto: unknown): string => String(texto ?? '').replace(/\D/g, '')

export function traduzirPedido(ref: string, payload: Record<string, unknown>, ficha: { cnpj: string; ambiente: number }): PedidoDeNota {
  // O emitente do ERP, se vier, tem de ser o da FICHA da licença. Recusa ANTES de qualquer chamada.
  const emitenteDoErp = (payload.emitente ?? {}) as Record<string, unknown>
  if (emitenteDoErp.cnpj !== undefined && soDigitos(emitenteDoErp.cnpj) !== ficha.cnpj)
    throw new ErroDeNegocio('CNPJ_DIFERENTE_DA_LICENCA', 'O CNPJ informado não é o da empresa cadastrada nesta licença.', 'PROIBIDO')

  // "numero" do ERP é DESCARTADO: a plataforma dá o próximo número da série (decisão do usuário, Q-4).
  const { numero: _numeroDoErp, ...resto } = payload
  const serie = Number(payload.serie ?? 1)

  return {
    ...resto, //                          todo o resto passa SEM alteração (nada é apagado em silêncio)
    ref,
    ambiente: ficha.ambiente as 1 | 2, // o ambiente é da FICHA, nunca do ERP
    modelo: 55, //                         só NF-e
    serie: Number.isInteger(serie) && serie >= 0 ? serie : 1, // série do ERP se vier; senão 1 (decisão do usuário, Q-4)
    emitente: { ...emitenteDoErp, cnpj: ficha.cnpj }, // o CNPJ é o da ficha (conferido acima; aqui só preenche)
  } as PedidoDeNota
}

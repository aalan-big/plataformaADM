// ============================================================================
// Caso de uso: "quem é o token da plataforma na NotaBig?" — GET /v2/fiscal/eu
// (fiscal FIS-01 §6.8, o F0 do plano 09).
//
// É o primeiro contato com a NotaBig: mostra TODAS as permissões do token e
// quando ele vence, com um "aviso" quando faltam poucos dias.
// ============================================================================
import { avisoDoToken } from '../dominio/aviso-de-vencimento'
import { ErroDoProvedor, traduzirErroDoProvedor } from '../dominio/erros'
import { exigirNotabigConfigurada, type OpcoesDoFiscal } from './opcoes-do-fiscal'
import type { ConsultaDoToken, Contexto, IdentidadeDoToken } from './portas/consulta-do-token'
import type { Relogio } from './portas/relogio'

// Um dia em milissegundos (24 h × 60 min × 60 s × 1000 ms).
const UM_DIA_MS = 86_400_000

export class ConsultarToken {
  // As portas chegam pelo construtor (o fiscal.module.ts liga cada uma à implementação).
  constructor(
    private readonly consulta: ConsultaDoToken,
    private readonly relogio: Relogio,
    private readonly opcoes: OpcoesDoFiscal,
  ) {}

  async executar(contexto: Contexto): Promise<IdentidadeDoToken & { aviso: string | null }> {
    exigirNotabigConfigurada(this.opcoes) // sem URL/token: 503 antes de qualquer chamada

    let identidade: IdentidadeDoToken
    try {
      identidade = await this.consulta.buscar(contexto)
    } catch (erro) {
      // O /eu não procura nenhum recurso: um 404 só pode ser chave de teste errada (09 §5.3).
      // O /eu não exige permissão; se um 403 vier, a mensagem diz "(nenhuma)".
      if (erro instanceof ErroDoProvedor)
        throw traduzirErroDoProvedor(erro, { quando404: 'CONFIGURACAO_INVALIDA', permissao: '(nenhuma)' })
      throw erro // qualquer outra coisa é bug: vira 500 no filtro da plataforma
    }

    // Dias inteiros até o vencimento, arredondando para baixo (30 dias e 23 horas = 30).
    const dias = Math.floor((Date.parse(identidade.tokenVenceEm) - this.relogio.agora().getTime()) / UM_DIA_MS)
    // "aviso" sempre presente na resposta: null quando não há o que avisar (api-contract §4).
    return { ...identidade, aviso: avisoDoToken(dias, this.opcoes.diasDeAviso) }
  }
}

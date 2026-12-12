// ============================================================================
// Cliente HTTP da NotaBig (fiscal FIS-01 §6.4 e §6.11).
//
// ÚNICO lugar do sistema que monta pedidos HTTP para a NotaBig. Usa o "fetch"
// que já vem no Node 22 (nenhuma biblioteca nova, decisão D-4).
//
// Regras importantes:
// - NUNCA repete um pedido (principalmente POST): repetir uma emissão poderia
//   criar duas notas. Quem decide tentar de novo é a pessoa.
// - Respostas 4xx são DEVOLVIDAS para o adaptador decidir (com o mapper-erros);
//   o que não dá para saber se deu certo (tempo esgotado, rede, 5xx, resposta
//   que não é JSON) vira ErroDoProvedor('INCERTO').
// - Escreve UMA linha de log por chamada, sem token, chave, corpo nem URL
//   completa (só o "padrão" da rota) e com o CNPJ mascarado.
// ============================================================================
import type { Logger } from 'pino'
import type { Configuracao } from '../../../../plataforma/config/configuracao'
import { mascararCnpj } from '../../dominio/cnpj'
import { ErroDoProvedor } from '../../dominio/erros'

// O pedido que um adaptador quer fazer.
export interface PedidoParaANotabig {
  metodo: 'GET' | 'POST'
  caminho: string //                     já montado e codificado, ex.: '/certificados/11222333000181'
  rotaParaOLog: string //                o PADRÃO, sem dados: '/certificados/{cnpj}'
  corpo?: unknown //                     vira JSON; NUNCA vai para o log
  idDaRequisicao: string //              UUID enviado no X-Request-Id (ver http/id-da-requisicao.ts)
  requisicaoId: string | null //         o id da requisição na plataforma, para ligar os dois logs
  quem: string | null //                 id do admin que chamou, para a trilha no log
  extrasDoLog?: Record<string, unknown> // ex.: { cnpj } (mascarado aqui dentro)
  // Extras do log que dependem da RESPOSTA 2xx/4xx (ex.: validoAte no sucesso, ou
  // possivelChaveDeTeste num 404). O adaptador escolhe; nunca devolva dado sensível aqui.
  extrasDaResposta?: (status: number, corpo: unknown) => Record<string, unknown>
}

// A resposta 2xx ou 4xx, ainda com os nomes da NotaBig.
export interface RespostaDaNotabig {
  status: number
  corpo: unknown //                      JSON já lido
  segundosParaEsperar: number | null //  cabeçalho Retry-After (só faz sentido no 429)
}

// O pedaço da configuração que o cliente usa.
export type ConfiguracaoDoCliente = Pick<Configuracao, 'NOTABIG_URL_BASE' | 'NOTABIG_TOKEN' | 'NOTABIG_CHAVE_TESTE' | 'NOTABIG_TIMEOUT_MS'>

// Retry-After em segundos inteiros; ausente ou em outro formato (data, texto) → null.
function lerRetryAfter(valor: string | null): number | null {
  return valor !== null && /^\d+$/.test(valor.trim()) ? Number(valor.trim()) : null
}

export class ClienteHttpNotabig {
  constructor(
    private readonly config: ConfiguracaoDoCliente,
    private readonly logger: Logger,
  ) {}

  async enviar(pedido: PedidoParaANotabig): Promise<RespostaDaNotabig> {
    const { NOTABIG_URL_BASE: urlBase, NOTABIG_TOKEN: token } = this.config
    // Os casos de uso conferem a configuração antes (exigirNotabigConfigurada). Chegar aqui sem ela é bug.
    if (!urlBase || !token) throw new Error('cliente da NotaBig chamado sem NOTABIG_URL_BASE/NOTABIG_TOKEN')

    // Cabeçalhos do pedido. O token vai SÓ aqui (nunca no log).
    const cabecalhos: Record<string, string> = {
      Authorization: `Bearer ${token}`,
      'X-Request-Id': pedido.idDaRequisicao,
      Accept: 'application/json',
    }
    // A chave do ambiente de teste só vai quando está configurada (em produção fica vazia).
    if (this.config.NOTABIG_CHAVE_TESTE) cabecalhos['X-Chave-Teste'] = this.config.NOTABIG_CHAVE_TESTE
    if (pedido.metodo === 'POST') cabecalhos['Content-Type'] = 'application/json'

    // Tira a barra do fim da URL base, para não virar "//eu".
    const url = urlBase.replace(/\/+$/, '') + pedido.caminho
    const inicio = performance.now() // relógio para medir a duração da chamada

    let resposta: Response
    let texto: string
    try {
      resposta = await fetch(url, {
        method: pedido.metodo,
        headers: cabecalhos,
        body: pedido.corpo === undefined ? undefined : JSON.stringify(pedido.corpo),
        // Desiste depois do tempo máximo. O mesmo sinal vale também para a leitura do corpo.
        signal: AbortSignal.timeout(this.config.NOTABIG_TIMEOUT_MS),
      })
      texto = await resposta.text()
    } catch (erro) {
      // Tempo esgotado ("TimeoutError") ou falha de rede (DNS, conexão recusada): a NotaBig
      // pode ou não ter recebido o pedido. O erro original NÃO vai para o log (pode ter a URL).
      const tempoEsgotado = erro instanceof Error && erro.name === 'TimeoutError'
      const motivo = tempoEsgotado ? 'tempo esgotado' : 'falha de rede'
      this.registrar(pedido, null, 'INCERTO', inicio, { motivo })
      throw new ErroDoProvedor('INCERTO', motivo, null, [], {}, pedido.idDaRequisicao)
    }

    // 5xx: a NotaBig quebrou no meio; não dá para saber se o pedido foi atendido.
    if (resposta.status >= 500) {
      this.registrar(pedido, resposta.status, 'INCERTO', inicio, { motivo: 'erro do servidor da NotaBig' })
      throw new ErroDoProvedor('INCERTO', 'erro do servidor da NotaBig', resposta.status, [], {}, pedido.idDaRequisicao)
    }

    // Lê o corpo como JSON. Corpo vazio vira null (pode acontecer num 404, por exemplo).
    let corpo: unknown = null
    if (texto.trim() !== '') {
      try {
        corpo = JSON.parse(texto)
      } catch {
        // Um 2xx que não é JSON é "resposta estranha"; num 4xx o mapper trata como "sem mensagem".
        if (resposta.status < 300) {
          this.registrar(pedido, resposta.status, 'INCERTO', inicio, { motivo: 'resposta não é JSON' })
          throw new ErroDoProvedor('INCERTO', 'resposta não é JSON', resposta.status, [], {}, pedido.idDaRequisicao)
        }
        corpo = null
      }
    } else if (resposta.status < 300) {
      this.registrar(pedido, resposta.status, 'INCERTO', inicio, { motivo: 'resposta vazia' })
      throw new ErroDoProvedor('INCERTO', 'resposta vazia', resposta.status, [], {}, pedido.idDaRequisicao)
    }

    // 2xx = SUCESSO; 4xx = RECUSADO. Quem classifica a recusa (pelo status e pelo corpo) é o mapper-erros,
    // no adaptador; o status já vai na linha para saber qual foi.
    const desfecho = resposta.status < 300 ? 'SUCESSO' : 'RECUSADO'
    this.registrar(pedido, resposta.status, desfecho, inicio, pedido.extrasDaResposta?.(resposta.status, corpo) ?? {})
    return { status: resposta.status, corpo, segundosParaEsperar: lerRetryAfter(resposta.headers.get('retry-after')) }
  }

  // A linha de log da chamada (§6.11). Nível: info no sucesso e nas recusas comuns;
  // warn quando o problema é nosso ou de limite (401, 403, 404, 429); error quando é INCERTO.
  private registrar(pedido: PedidoParaANotabig, status: number | null, desfecho: string, inicio: number, mais: Record<string, unknown> = {}) {
    const extras = { ...pedido.extrasDoLog }
    if (typeof extras.cnpj === 'string') extras.cnpj = mascararCnpj(extras.cnpj)
    // Os extras vêm PRIMEIRO: assim um extra nunca troca um campo padrão da linha (ex.: "status").
    const linha = {
      ...extras,
      tipo: 'notabig',
      metodo: pedido.metodo,
      rota: pedido.rotaParaOLog,
      status,
      desfecho,
      duracaoMs: Math.round(performance.now() - inicio),
      requisicaoId: pedido.requisicaoId,
      idNaNotabig: pedido.idDaRequisicao,
      quem: pedido.quem,
      ...mais,
    }
    if (desfecho === 'INCERTO') this.logger.error(linha, 'notabig: sem resposta confiável')
    else if (status === 401 || status === 403 || status === 404 || status === 429) this.logger.warn(linha, 'notabig: recusa da plataforma')
    else this.logger.info(linha, 'notabig: chamada')
  }
}

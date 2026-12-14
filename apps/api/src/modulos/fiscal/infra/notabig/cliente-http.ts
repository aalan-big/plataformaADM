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
// - FIS-05 §6.6: um 5xx que a rota sabe interpretar (ex.: o 501 do cancelamento)
//   pode ser "devolvido" ao adaptador (statusDevolvidos) em vez de virar INCERTO.
// - FIS-06 §6.2: arquivos (XML e PDF) vêm pelo método "baixar", que lê BYTES
//   com limite de tamanho. O "enviar" continua só para JSON.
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
  // 5xx que ESTA rota sabe interpretar (ex.: [501] no cancelamento, [500] nos arquivos). Esses
  // voltam para o adaptador como uma resposta comum (corpo JSON lido), em vez de virarem INCERTO.
  // Os outros 5xx continuam INCERTO ("não sei se deu certo"). Padrão: nenhum.
  statusDevolvidos?: readonly number[]
}

// A resposta 2xx ou 4xx, ainda com os nomes da NotaBig.
export interface RespostaDaNotabig {
  status: number
  corpo: unknown //                      JSON já lido
  segundosParaEsperar: number | null //  cabeçalho Retry-After (só faz sentido no 429)
}

// O pedido de um ARQUIVO (só GET). Os mesmos campos do PedidoParaANotabig, menos o método e o corpo.
// "Omit<Tipo, 'a' | 'b'>" = o Tipo sem os campos a e b.
export interface PedidoDeArquivo extends Omit<PedidoParaANotabig, 'metodo' | 'corpo'> {
  aceitar: 'application/xml' | 'application/pdf' // vai no cabeçalho Accept (o OpenAPI da NotaBig pede assim)
  tamanhoMaximo: number //                          em bytes; passou disso, desiste (FIS-06 D-4)
}

// O que o "baixar" devolve: o arquivo (2xx) ou a resposta de erro em JSON (4xx e 5xx "devolvidos").
export type RespostaDeArquivo =
  | { tipo: 'ARQUIVO'; status: number; bytes: Buffer; tipoDeConteudo: string | null; nomeSugerido: string | null }
  | ({ tipo: 'ERRO' } & RespostaDaNotabig)

// O pedaço da configuração que o cliente usa.
export type ConfiguracaoDoCliente = Pick<Configuracao, 'NOTABIG_URL_BASE' | 'NOTABIG_TOKEN' | 'NOTABIG_CHAVE_TESTE' | 'NOTABIG_TIMEOUT_MS'>

// Retry-After em segundos inteiros; ausente ou em outro formato (data, texto) → null.
function lerRetryAfter(valor: string | null): number | null {
  return valor !== null && /^\d+$/.test(valor.trim()) ? Number(valor.trim()) : null
}

// O motivo de um erro do fetch, sem copiar a mensagem original (ela pode ter a URL).
// "TimeoutError" = o tempo máximo acabou (vale também no meio da leitura do corpo).
function motivoDaFalha(erro: unknown): string {
  return erro instanceof Error && erro.name === 'TimeoutError' ? 'tempo esgotado' : 'falha de rede'
}

// O nome do arquivo que a NotaBig sugere no cabeçalho Content-Disposition
// (ex.: 'attachment; filename="X.xml"'); null quando não vem. O nome ainda passa pela
// regra de nome seguro (dominio/arquivo.ts) antes de ir para a nossa resposta.
export function lerNomeSugerido(cabecalho: string | null): string | null {
  if (!cabecalho) return null
  // Aceita com ou sem aspas: filename="X.xml" ou filename=X.xml
  const achado = /filename="([^"]*)"|filename=([^;\s]+)/i.exec(cabecalho)
  const nome = achado ? (achado[1] ?? achado[2] ?? '').trim() : ''
  return nome === '' ? null : nome
}

// Lê o corpo como BYTES, contando o tamanho. Passou do limite: cancela a leitura e desiste
// ANTES de juntar tudo na memória. ("resposta.body" é um "stream": os bytes chegam aos pedaços.)
async function lerBytesComLimite(resposta: Response, limite: number): Promise<Buffer | 'GRANDE_DEMAIS'> {
  // Atalho: se a NotaBig já disse o tamanho (Content-Length) e ele passa do limite, nem começa a ler.
  const declarado = Number(resposta.headers.get('content-length') ?? NaN)
  if (Number.isFinite(declarado) && declarado > limite) {
    await resposta.body?.cancel() // fecha a conexão sem baixar
    return 'GRANDE_DEMAIS'
  }
  const leitor = resposta.body?.getReader()
  if (!leitor) return Buffer.alloc(0) // sem corpo: quem chama trata "vazio" como resposta estranha
  const pedacos: Uint8Array[] = []
  let total = 0
  for (;;) {
    const { done, value } = await leitor.read() // espera o próximo pedaço
    if (done) break //                             acabou o arquivo
    total += value.byteLength
    if (total > limite) {
      await leitor.cancel() // para de receber: o resto nem chega
      return 'GRANDE_DEMAIS'
    }
    pedacos.push(value)
  }
  // Junta os pedaços SEM converter para texto (converter estragaria um PDF).
  return Buffer.concat(pedacos, total)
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

    // 5xx que a rota NÃO conhece: a NotaBig quebrou no meio; não dá para saber se o pedido foi atendido.
    // Um 5xx listado em "statusDevolvidos" segue o caminho do 4xx: o corpo é lido e o adaptador decide.
    if (resposta.status >= 500 && !this.devolvido(pedido, resposta.status)) {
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

  // Baixa um ARQUIVO (XML ou PDF) da NotaBig (fiscal FIS-06 §6.2). Diferenças para o "enviar":
  // manda o Accept pedido, lê o 2xx como BYTES com limite de tamanho e nunca põe os bytes no log.
  async baixar(pedido: PedidoDeArquivo): Promise<RespostaDeArquivo> {
    const { NOTABIG_URL_BASE: urlBase, NOTABIG_TOKEN: token } = this.config
    if (!urlBase || !token) throw new Error('cliente da NotaBig chamado sem NOTABIG_URL_BASE/NOTABIG_TOKEN')

    // Os mesmos cabeçalhos do "enviar", com o Accept do arquivo (XML ou PDF).
    const cabecalhos: Record<string, string> = {
      Authorization: `Bearer ${token}`,
      'X-Request-Id': pedido.idDaRequisicao,
      Accept: pedido.aceitar,
    }
    if (this.config.NOTABIG_CHAVE_TESTE) cabecalhos['X-Chave-Teste'] = this.config.NOTABIG_CHAVE_TESTE

    const url = urlBase.replace(/\/+$/, '') + pedido.caminho
    const inicio = performance.now()
    // Para a linha de log: o pedido de arquivo é sempre um GET.
    const paraOLog: PedidoParaANotabig = { ...pedido, metodo: 'GET' }
    // INCERTO: registra a linha e devolve o erro para quem chamou lançar.
    const incerto = (status: number | null, motivo: string) => {
      this.registrar(paraOLog, status, 'INCERTO', inicio, { motivo })
      return new ErroDoProvedor('INCERTO', motivo, status, [], {}, pedido.idDaRequisicao)
    }

    let resposta: Response
    try {
      // O tempo máximo (AbortSignal.timeout) vale TAMBÉM para receber os bytes.
      resposta = await fetch(url, { method: 'GET', headers: cabecalhos, signal: AbortSignal.timeout(this.config.NOTABIG_TIMEOUT_MS) })
    } catch (erro) {
      throw incerto(null, motivoDaFalha(erro))
    }

    // 5xx que a rota não conhece: igual ao "enviar". Cancela o corpo para liberar a conexão.
    if (resposta.status >= 500 && !this.devolvido(pedido, resposta.status)) {
      await resposta.body?.cancel().catch(() => undefined)
      throw incerto(resposta.status, 'erro do servidor da NotaBig')
    }

    // 4xx e 5xx "devolvidos": o erro da NotaBig é sempre JSON ({ "message": ... }), lido como texto.
    if (resposta.status >= 300) {
      let texto: string
      try {
        texto = await resposta.text()
      } catch (erro) {
        throw incerto(resposta.status, motivoDaFalha(erro))
      }
      let corpo: unknown = null
      try {
        corpo = texto.trim() === '' ? null : JSON.parse(texto)
      } catch {
        corpo = null // erro sem JSON: o mapper trata como "sem mensagem"
      }
      this.registrar(paraOLog, resposta.status, 'RECUSADO', inicio, pedido.extrasDaResposta?.(resposta.status, corpo) ?? {})
      return { tipo: 'ERRO', status: resposta.status, corpo, segundosParaEsperar: lerRetryAfter(resposta.headers.get('retry-after')) }
    }

    // 2xx: lê os BYTES com o limite de tamanho.
    let bytes: Buffer | 'GRANDE_DEMAIS'
    try {
      bytes = await lerBytesComLimite(resposta, pedido.tamanhoMaximo)
    } catch (erro) {
      throw incerto(resposta.status, motivoDaFalha(erro)) // ex.: o tempo acabou no meio do arquivo
    }
    if (bytes === 'GRANDE_DEMAIS') throw incerto(resposta.status, 'arquivo maior que o limite')
    if (bytes.length === 0) throw incerto(resposta.status, 'resposta vazia')

    const tipoDeConteudo = resposta.headers.get('content-type')
    // A linha de log leva o TAMANHO e o TIPO, nunca os bytes nem o nome do arquivo (ele tem a chave de acesso).
    this.registrar(paraOLog, resposta.status, 'SUCESSO', inicio, { tamanhoBytes: bytes.length, tipoDeConteudo })
    return {
      tipo: 'ARQUIVO', status: resposta.status, bytes, tipoDeConteudo,
      nomeSugerido: lerNomeSugerido(resposta.headers.get('content-disposition')),
    }
  }

  // "Este 5xx foi pedido de volta por esta rota?" (statusDevolvidos; padrão: nenhum).
  private devolvido(pedido: { statusDevolvidos?: readonly number[] }, status: number): boolean {
    return pedido.statusDevolvidos?.includes(status) ?? false
  }

  // A linha de log da chamada (§6.11). Nível: info no sucesso e nas recusas comuns;
  // warn quando o problema é nosso ou de limite (401, 403, 404, 429) ou num 5xx devolvido
  // (uma recusa definitiva, ex.: prazo de cancelamento); error quando é INCERTO.
  // Lê uma resposta 2xx com o "mapper" da rota (ex.: lerConferencia). Se a NotaBig respondeu
  // fora do formato, o mapper lança INCERTO com os campos que falharam; aqui isso vira UMA linha
  // de ERRO no log, antes de o erro seguir para o caso de uso (que responde 503
  // NOTABIG_RESPOSTA_INESPERADA). Sem isto, o log só mostrava "SUCESSO" e a causa se perdia.
  lerResposta<T>(pedido: PedidoParaANotabig, resposta: RespostaDaNotabig, ler: () => T): T {
    try {
      return ler()
    } catch (erro) {
      if (erro instanceof ErroDoProvedor && erro.desfecho === 'INCERTO')
        // "inicio" = agora: a duração da chamada já está na linha de SUCESSO; esta é só o diagnóstico.
        this.registrar(pedido, resposta.status, 'INCERTO', performance.now(), { motivo: erro.message })
      throw erro
    }
  }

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
    else if (status !== null && status >= 500) this.logger.warn(linha, 'notabig: erro devolvido pela NotaBig')
    else this.logger.info(linha, 'notabig: chamada')
  }
}

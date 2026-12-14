// ============================================================================
// Uma NotaBig "de mentira" para os testes (fiscal FIS-01 §10).
//
// É um servidor HTTP do próprio Node em 127.0.0.1, numa porta livre: nada sai
// da máquina e nenhuma nota é emitida. Cada teste diz o que ele responde
// (função "responder") e depois confere o que ele RECEBEU (lista "pedidos").
// ============================================================================
import { createServer, type IncomingHttpHeaders, type Server, type ServerResponse } from 'node:http'

// Um pedido que a NotaBig falsa recebeu.
export interface PedidoRecebido {
  metodo: string
  caminho: string //                 a URL como chegou (ainda codificada)
  cabecalhos: IncomingHttpHeaders // os nomes chegam em minúsculas (ex.: 'x-request-id')
  corpo: string //                   o corpo em texto ('' quando não tem)
}

// A resposta que o teste quer: status, corpo e cabeçalhos extras.
// - corpo: objeto vira JSON; texto vai como está; Buffer (bytes, FIS-06) vai como está, sem conversão.
// - cabecalhos: trocam os padrões (ex.: 'Content-Type': 'application/pdf').
// "nao-responder" segura a conexão aberta sem responder (para testar o tempo esgotado).
// { escrever } deixa o teste escrever a resposta à mão (ex.: mandar um arquivo em pedaços).
export type RespostaFalsa =
  | { status: number; corpo?: unknown; cabecalhos?: Record<string, string> }
  | { escrever: (res: ServerResponse) => void }
  | 'nao-responder'

export interface NotabigFalsa {
  url: string //                           endereço base (ex.: http://127.0.0.1:41234/api/v1)
  pedidos: PedidoRecebido[] //             tudo o que chegou, em ordem
  responder: (pedido: PedidoRecebido) => RespostaFalsa // troque à vontade em cada teste
  fechar: () => Promise<void>
}

export async function subirNotabigFalsa(): Promise<NotabigFalsa> {
  const falsa: NotabigFalsa = {
    url: '',
    pedidos: [],
    responder: () => ({ status: 200, corpo: {} }),
    fechar: async () => {},
  }
  const servidor: Server = createServer((req, res) => {
    // O corpo chega em pedaços ("chunks"); juntamos tudo antes de responder.
    const pedacos: Buffer[] = []
    req.on('data', pedaco => pedacos.push(pedaco))
    req.on('end', () => {
      const pedido: PedidoRecebido = {
        metodo: req.method ?? '',
        caminho: req.url ?? '',
        cabecalhos: req.headers,
        corpo: Buffer.concat(pedacos).toString('utf8'),
      }
      falsa.pedidos.push(pedido)
      const resposta = falsa.responder(pedido)
      if (resposta === 'nao-responder') return // a conexão fica pendurada até o cliente desistir
      if ('escrever' in resposta) return resposta.escrever(res) // o teste escreve sozinho
      // Buffer e texto vão como estão; o resto vira JSON.
      const corpo = Buffer.isBuffer(resposta.corpo) || typeof resposta.corpo === 'string' ? resposta.corpo : JSON.stringify(resposta.corpo ?? null)
      res.writeHead(resposta.status, { 'Content-Type': 'application/json', ...resposta.cabecalhos })
      res.end(corpo)
    })
  })
  // Porta 0 = o sistema escolhe uma livre.
  await new Promise<void>(pronto => servidor.listen(0, '127.0.0.1', () => pronto()))
  const { port } = servidor.address() as { port: number }
  falsa.url = `http://127.0.0.1:${port}/api/v1`
  // "closeAllConnections" derruba também a conexão pendurada do teste de tempo esgotado.
  falsa.fechar = () => new Promise(fechou => { servidor.closeAllConnections(); servidor.close(() => fechou()) })
  return falsa
}

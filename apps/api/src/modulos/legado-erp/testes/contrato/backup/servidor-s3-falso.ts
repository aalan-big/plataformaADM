// ============================================================================
// Um "R2" de mentira na própria máquina, para o teste do adaptador (BKP-05).
//
// O sistema novo fala com o bucket pelo adaptador de verdade (ArmazenamentoR2,
// SDK da AWS). Apontando o endpoint para este servidor, o SDK manda o HEAD
// (conferir se o arquivo existe) para cá, e a resposta vem do ArmazenamentoFalso
// dos cenários. As URLs assinadas não são chamadas: só o formato delas importa.
// ============================================================================
import { createServer, type Server } from 'node:http'
import type { ArmazenamentoFalso } from './armazenamento-falso'

export const BUCKET_DE_TESTE = 'bucket-teste'

export async function subirServidorS3Falso(bucket: ArmazenamentoFalso): Promise<{ endpoint: string; fechar: () => Promise<void> }> {
  const servidor: Server = createServer((req, res) => {
    // Caminho no estilo "path-style": /<bucket>/<chave>, com a chave codificada pelo SDK.
    const caminho = decodeURIComponent((req.url ?? '').split('?')[0] ?? '')
    const prefixo = `/${BUCKET_DE_TESTE}/`
    const tamanho = caminho.startsWith(prefixo) ? bucket.objetos.get(caminho.slice(prefixo.length)) : undefined
    if (req.method === 'HEAD' && tamanho !== undefined) {
      // HEAD não tem corpo: só o cabeçalho com o tamanho do arquivo.
      res.writeHead(200, { 'Content-Length': String(tamanho), 'Content-Type': 'application/zip' })
      return res.end()
    }
    res.writeHead(404) // arquivo que não existe (o SDK traduz em erro "NotFound")
    res.end()
  })
  // Porta 0 = o sistema escolhe uma livre.
  await new Promise<void>(pronto => servidor.listen(0, '127.0.0.1', () => pronto()))
  const { port } = servidor.address() as { port: number }
  return { endpoint: `http://127.0.0.1:${port}`, fechar: () => new Promise(fechou => servidor.close(() => fechou())) }
}

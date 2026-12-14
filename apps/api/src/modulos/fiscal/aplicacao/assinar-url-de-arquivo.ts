// ============================================================================
// URL assinada dos arquivos da nota (fiscal FIS-13 §6.6).
// A Focus devolvia URLs públicas; os arquivos da NotaBig só saem com o token dela. Para o ERP baixar com um
// GET simples, a URL leva uma assinatura (HMAC-SHA256) que diz QUAL arquivo de QUAL licença e até QUANDO.
// ============================================================================
import { createHmac, timingSafeEqual } from 'node:crypto'

export type TipoDoArquivo = 'xml' | 'danfe'
export type ConteudoDaAssinatura = { licencaId: string; ref: string; tipo: TipoDoArquivo; expiraEm: number } // expiraEm: milissegundos desde 1970

const VALIDADE_EM_MS = 24 * 60 * 60 * 1000

export class AssinarUrlDeArquivo {
  // "segredo": FISCAL_URL_ASSINADA_SEGREDO (mínimo 32 caracteres, conferido na configuração).
  constructor(private readonly segredo: string) {}

  private hmac(corpo: string): Buffer { return createHmac('sha256', this.segredo).update(corpo).digest() }

  // corpo (base64url do JSON) + "." + hmac (base64url).
  assinar(conteudo: Omit<ConteudoDaAssinatura, 'expiraEm'>, agora: Date): string {
    const corpo = Buffer.from(JSON.stringify({ ...conteudo, expiraEm: agora.getTime() + VALIDADE_EM_MS })).toString('base64url')
    return `${corpo}.${this.hmac(corpo).toString('base64url')}`
  }

  // Devolve o conteúdo se a assinatura é verdadeira e não venceu; senão null (sem dizer qual dos dois: não dá pista).
  conferir(assinatura: string, agora: Date): ConteudoDaAssinatura | null {
    const [corpo, hmac, sobra] = assinatura.split('.')
    if (!corpo || !hmac || sobra !== undefined) return null
    const esperado = this.hmac(corpo)
    const recebido = Buffer.from(hmac, 'base64url')
    // timingSafeEqual compara em tempo constante (não vaza, pelo tempo, quantos bytes acertaram).
    if (recebido.length !== esperado.length || !timingSafeEqual(recebido, esperado)) return null
    try {
      const conteudo = JSON.parse(Buffer.from(corpo, 'base64url').toString('utf8')) as ConteudoDaAssinatura
      return conteudo.expiraEm > agora.getTime() ? conteudo : null
    } catch {
      return null
    }
  }
}

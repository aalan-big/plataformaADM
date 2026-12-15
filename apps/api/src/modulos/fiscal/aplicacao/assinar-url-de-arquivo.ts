// ============================================================================
// URL assinada dos arquivos da nota (fiscal FIS-13 §6.6).
// A Focus devolvia URLs públicas; os arquivos da NotaBig só saem com o token dela. Para o ERP baixar com um
// GET simples, a URL leva uma assinatura (HMAC-SHA256) que diz QUAL arquivo de QUAL licença e até QUANDO.
// ============================================================================
import { createHmac, timingSafeEqual } from 'node:crypto'
import { ErroDeNegocio } from '../../../plataforma/erros/erro-de-negocio'

// Quais arquivos a URL pode entregar: o XML e o DANFE da nota, e o XML e o PDF de uma carta de correção
// (a carta é identificada pela "sequencia", de 1 a 20).
export type TipoDoArquivo = 'xml' | 'danfe' | 'xml-carta' | 'pdf-carta'
export type ConteudoDaAssinatura = {
  licencaId: string
  ref: string
  tipo: TipoDoArquivo
  sequencia?: number //  só nos tipos de carta
  expiraEm: number //     milissegundos desde 1970
}

const VALIDADE_EM_MS = 24 * 60 * 60 * 1000

export class AssinarUrlDeArquivo {
  // "segredo": FISCAL_URL_ASSINADA_SEGREDO (mínimo 32 caracteres, conferido na configuração).
  constructor(private readonly segredo: string) {}

  private hmac(corpo: string): Buffer { return createHmac('sha256', this.segredo).update(corpo).digest() }

  // corpo (base64url do JSON) + "." + hmac (base64url).
  assinar(conteudo: Omit<ConteudoDaAssinatura, 'expiraEm'>, agora: Date): string {
    // Sem segredo configurado a assinatura seria falsificável: recusa em vez de assinar com chave vazia.
    if (this.segredo === '') throw new ErroDeNegocio('URL_ASSINADA_NAO_CONFIGURADA', 'O segredo das URLs de arquivo não está configurado.', 'INDISPONIVEL')
    const corpo = Buffer.from(JSON.stringify({ ...conteudo, expiraEm: agora.getTime() + VALIDADE_EM_MS })).toString('base64url')
    return `${corpo}.${this.hmac(corpo).toString('base64url')}`
  }

  // Devolve o conteúdo se a assinatura é verdadeira e não venceu; senão null (sem dizer qual dos dois: não dá pista).
  conferir(assinatura: string, agora: Date): ConteudoDaAssinatura | null {
    if (this.segredo === '') return null // sem segredo nenhuma assinatura vale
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

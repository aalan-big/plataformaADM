import { Injectable, Logger, HttpException, HttpStatus } from '@nestjs/common'
import { randomUUID } from 'crypto'

/**
 * Cliente HTTP do NotaBig, o emissor fiscal próprio que substitui a Focus.
 *
 * O contrato é o `docs/api/v1.md` do repositório NotaBig, e ele vale sobre
 * qualquer comentário daqui. O plano da troca, do lado da plataforma, é o
 * `docs/PLATAFORMA-TROCA-DA-FOCUS.md` de lá.
 *
 * O NotaBig só existe dentro da VPS (`127.0.0.1:8081`); de fora responde 404.
 * Sem `NOTABIG_URL` ou `NOTABIG_TOKEN` nenhuma chamada sai: quem chamar recebe
 * 503 dizendo que o emissor não está configurado.
 *
 * Este arquivo só fala HTTP: devolve `{ status, corpo }` e não lança nos
 * 4xx/5xx, porque cada rota do NotaBig dá sentido próprio ao 422 (conferência,
 * rejeição da Sefaz, tributação não suportada). Quem traduz para o ERP é o
 * `features/fiscal/notabig-resultado.ts`.
 *
 * Mesmos cuidados de log do `FocusNfeService`: o corpo da nota nunca vai para
 * o log (tem nome, CPF e endereço do cliente final), nem o token, nem o .pfx e
 * a senha do certificado.
 */

/** Teto padrão de espera. */
const TIMEOUT_MS = 30_000
/** A emissão espera mais: a Sefaz tem até 30 s por pergunta, e pode haver mais de uma. */
const TIMEOUT_EMISSAO_MS = 90_000

export type RespostaNotabig = { status: number; corpo: any; retryAfter?: string | null }

export type ArquivoNotabig =
  | { ok: true; bytes: Buffer; contentType: string; nomeArquivo: string | null }
  | { ok: false; status: number; corpo: any }

export type TipoArquivo = 'danfe' | 'xml'

@Injectable()
export class NotabigService {
  private readonly logger = new Logger(NotabigService.name)

  private get baseUrl(): string {
    return (process.env.NOTABIG_URL ?? '').trim().replace(/\/+$/, '')
  }

  private get token(): string {
    return (process.env.NOTABIG_TOKEN ?? '').trim()
  }

  /** As duas variáveis estão no `.env`: dá para falar com o NotaBig. */
  get configurado(): boolean {
    return !!this.baseUrl && !!this.token
  }

  private exigirConfiguracao() {
    if (!this.configurado) {
      this.logger.error('NOTABIG_URL ou NOTABIG_TOKEN ausente: uma empresa está no NotaBig e a plataforma não tem como falar com ele.')
      throw new HttpException(
        { codigo: 'EMISSOR_NAO_CONFIGURADO', message: 'O emissor fiscal não está configurado nesta plataforma. Avise o suporte.' },
        HttpStatus.SERVICE_UNAVAILABLE,
      )
    }
  }

  private async chamar(
    caminho: string,
    init: { method: string; body?: unknown; accept?: string },
    contexto: string,
    requestId: string,
    timeoutMs: number,
  ): Promise<Response> {
    this.exigirConfiguracao()
    try {
      return await fetch(`${this.baseUrl}${caminho}`, {
        method: init.method,
        headers: {
          'Authorization': `Bearer ${this.token}`,
          'Accept': init.accept ?? 'application/json',
          'Content-Type': 'application/json',
          'X-Request-Id': requestId,
        },
        body: init.body === undefined ? undefined : JSON.stringify(init.body),
        signal: AbortSignal.timeout(timeoutMs),
      })
    } catch (error) {
      const expirou = error instanceof Error && error.name === 'TimeoutError'
      this.logger.error(
        `Falha de comunicação com o NotaBig (${contexto}, pedido ${requestId}): ` +
        (expirou ? `sem resposta em ${timeoutMs}ms` : error instanceof Error ? error.message : String(error)),
      )
      throw new HttpException(
        { codigo: 'EMISSOR_SEM_RESPOSTA', message: `Sem resposta do emissor fiscal (${contexto}). Consulte a nota pela mesma referência antes de tentar de novo.` },
        HttpStatus.BAD_GATEWAY,
      )
    }
  }

  private registrarRecusa(status: number, corpo: any, contexto: string, requestId: string) {
    if (status === 401 || status === 403) {
      // Problema NOSSO (token vencido ou sem permissão), nunca da loja.
      this.logger.error(
        `NotaBig recusou o token da plataforma (${contexto}, pedido ${requestId}): HTTP ${status} - ` +
        `${corpo?.message ?? 'sem detalhe'}. Confira NOTABIG_TOKEN (validade e permissões).`,
      )
    } else if (status >= 400) {
      // Só a `message` e a camada: o resto do corpo pode trazer dados da nota.
      this.logger.warn(`NotaBig respondeu HTTP ${status} (${contexto}, pedido ${requestId})${corpo?.camada ? ` [camada ${corpo.camada}]` : ''}: ${corpo?.message ?? 'sem detalhe'}`)
    }
  }

  private async requisitar(
    caminho: string,
    init: { method: string; body?: unknown },
    contexto: string,
    requestId: string = randomUUID(),
    timeoutMs = TIMEOUT_MS,
  ): Promise<RespostaNotabig> {
    const response = await this.chamar(caminho, init, contexto, requestId, timeoutMs)
    const corpo = await response.json().catch(() => null)
    this.registrarRecusa(response.status, corpo, contexto, requestId)
    return { status: response.status, corpo, retryAfter: response.headers.get('Retry-After') }
  }

  private ref(ref: string) {
    return encodeURIComponent(ref)
  }

  private cnpjQuery(cnpj: string) {
    return `?cnpj=${encodeURIComponent(cnpj)}`
  }

  /** Emite NF-e (modelo 55) ou NFC-e (65). `ref`, `modelo` e `ambiente` vão no corpo. */
  emitir(corpo: Record<string, unknown>, requestId?: string) {
    this.logger.log(`Enviando modelo ${corpo.modelo} ref "${corpo.ref}" para o NotaBig (ambiente: ${corpo.ambiente})`)
    return this.requisitar('/nfe', { method: 'POST', body: corpo }, `emissão ref "${corpo.ref}"`, requestId, TIMEOUT_EMISSAO_MS)
  }

  /** Confere a nota sem emitir (não grava, não numera, não vai à Sefaz). */
  conferir(corpo: Record<string, unknown>, requestId?: string) {
    return this.requisitar('/nfe/conferir', { method: 'POST', body: corpo }, `conferência ref "${corpo.ref}"`, requestId)
  }

  consultar(ref: string, cnpj: string, requestId?: string) {
    return this.requisitar(`/nfe/${this.ref(ref)}${this.cnpjQuery(cnpj)}`, { method: 'GET' }, `consulta ref "${ref}"`, requestId)
  }

  cancelar(ref: string, cnpj: string, justificativa: string, requestId?: string) {
    return this.requisitar(
      `/nfe/${this.ref(ref)}/cancelamento`,
      { method: 'POST', body: { justificativa, cnpj } },
      `cancelamento ref "${ref}"`, requestId, TIMEOUT_EMISSAO_MS,
    )
  }

  cartaCorrecao(ref: string, cnpj: string, correcao: string, requestId?: string) {
    return this.requisitar(
      `/nfe/${this.ref(ref)}/carta-correcao`,
      { method: 'POST', body: { correcao, cnpj } },
      `carta de correção ref "${ref}"`, requestId, TIMEOUT_EMISSAO_MS,
    )
  }

  inutilizar(dados: Record<string, unknown>, requestId?: string) {
    return this.requisitar(
      '/nfe/inutilizacao',
      { method: 'POST', body: dados },
      `inutilização série ${dados.serie} ${dados.numero_inicial}-${dados.numero_final}`, requestId, TIMEOUT_EMISSAO_MS,
    )
  }

  /** DANFE/DANFCE em PDF ou o XML autorizado (procNFe), em bytes. */
  async baixarArquivo(ref: string, cnpj: string, tipo: TipoArquivo, requestId: string = randomUUID()): Promise<ArquivoNotabig> {
    const contexto = `${tipo} ref "${ref}"`
    const response = await this.chamar(
      `/nfe/${this.ref(ref)}/${tipo}${this.cnpjQuery(cnpj)}`,
      { method: 'GET', accept: tipo === 'xml' ? 'application/xml' : 'application/pdf' },
      contexto, requestId, TIMEOUT_MS,
    )
    if (!response.ok) {
      const corpo = await response.json().catch(() => null)
      this.registrarRecusa(response.status, corpo, contexto, requestId)
      return { ok: false, status: response.status, corpo }
    }
    const disposicao = response.headers.get('Content-Disposition') ?? ''
    const nome = /filename="?([^";]+)"?/i.exec(disposicao)?.[1] ?? null
    return {
      ok: true,
      bytes: Buffer.from(await response.arrayBuffer()),
      contentType: response.headers.get('Content-Type') ?? (tipo === 'xml' ? 'application/xml' : 'application/pdf'),
      nomeArquivo: nome,
    }
  }

  /** Cadastra ou troca o A1. O .pfx e a senha nunca vão para o log. */
  enviarCertificado(cnpj: string, certificadoBase64: string, senha: string, requestId?: string) {
    return this.requisitar('/certificados', { method: 'POST', body: { cnpj, certificado: certificadoBase64, senha } }, `certificado do CNPJ ${cnpj}`, requestId)
  }

  consultarCertificado(cnpj: string, requestId?: string) {
    return this.requisitar(`/certificados/${encodeURIComponent(cnpj)}`, { method: 'GET' }, `certificado do CNPJ ${cnpj}`, requestId)
  }

  /** De quem é o token, o que pode e quando vence. */
  eu(requestId?: string) {
    return this.requisitar('/eu', { method: 'GET' }, 'token (eu)', requestId)
  }

  saude(requestId?: string) {
    return this.requisitar('/saude', { method: 'GET' }, 'saúde', requestId)
  }
}

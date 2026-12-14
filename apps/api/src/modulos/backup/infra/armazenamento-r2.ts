// ============================================================================
// ArmazenamentoNaNuvem sobre o Cloudflare R2, pela API compatível com S3
// (SPEC-03 §6.4; porte do StorageService do legado, common/storage).
//
// É o único arquivo do sistema novo que conhece a credencial do bucket. O ERP
// nunca recebe a chave: só URLs assinadas e com prazo curto. Chave embutida no
// app da loja seria extraível, e uma licença vazada abriria o backup de todos.
// ============================================================================
import {
  DeleteObjectsCommand,
  GetObjectCommand,
  HeadObjectCommand,
  ListObjectsV2Command,
  PutObjectCommand,
  S3Client,
  type S3ClientConfig,
} from '@aws-sdk/client-s3'
import { getSignedUrl } from '@aws-sdk/s3-request-presigner'
import type { Logger } from 'pino'
import type { Configuracao } from '../../../plataforma/config/configuracao'
import { TTL_DOWNLOAD_SEGUNDOS, TTL_ENVIO_SEGUNDOS } from '../dominio/constantes'
import type { ArmazenamentoNaNuvem, UrlAssinada } from '../aplicacao/portas/armazenamento-na-nuvem'
import type { Relogio } from '../aplicacao/portas/relogio'

// Só as variáveis do bucket (o resto da configuração não interessa aqui).
export type ConfiguracaoDoBucket = Pick<
  Configuracao,
  'BACKUP_S3_BUCKET' | 'BACKUP_S3_ACCESS_KEY_ID' | 'BACKUP_S3_SECRET_ACCESS_KEY' | 'BACKUP_S3_ENDPOINT' | 'BACKUP_S3_REGION' | 'BACKUP_S3_PATH_STYLE'
>

// O S3 aceita apagar no máximo 1000 arquivos por chamada.
const LOTE_DE_REMOCAO = 1000

export class ArmazenamentoR2 implements ArmazenamentoNaNuvem {
  // O cliente S3 só é criado no primeiro uso (sem bucket configurado, nunca é criado).
  private clienteCriado: S3Client | null = null

  constructor(
    private readonly config: ConfiguracaoDoBucket,
    private readonly logger: Logger,
    private readonly relogio: Relogio,
    // Quem cria o cliente S3. Os testes passam um com o envio simulado; em produção é o real.
    private readonly criarCliente: (opcoes: S3ClientConfig) => S3Client = opcoes => new S3Client(opcoes),
  ) {}

  // Bucket, chave e segredo definidos? (getter = propriedade calculada na hora de ler)
  get configurado(): boolean {
    return Boolean(this.config.BACKUP_S3_BUCKET && this.config.BACKUP_S3_ACCESS_KEY_ID && this.config.BACKUP_S3_SECRET_ACCESS_KEY)
  }

  private get bucket(): string {
    return this.config.BACKUP_S3_BUCKET ?? ''
  }

  // Cria o cliente S3 na primeira vez e reaproveita depois.
  // Os casos de uso conferem "configurado" antes de chamar qualquer método daqui.
  private get cliente(): S3Client {
    if (this.clienteCriado) return this.clienteCriado
    const endpoint = this.config.BACKUP_S3_ENDPOINT || undefined
    this.clienteCriado = this.criarCliente({
      region: this.config.BACKUP_S3_REGION || 'auto', // o R2 não tem região; 'auto' é o que a Cloudflare pede
      endpoint,
      // Com endpoint próprio (R2), o bucket vai no CAMINHO da URL (<endpoint>/<bucket>/<chave>).
      // O padrão do SDK seria um subdomínio, que falha com NoSuchBucket sem explicar a causa.
      forcePathStyle: this.config.BACKUP_S3_PATH_STYLE ? this.config.BACKUP_S3_PATH_STYLE === 'true' : Boolean(endpoint),
      credentials: { accessKeyId: this.config.BACKUP_S3_ACCESS_KEY_ID ?? '', secretAccessKey: this.config.BACKUP_S3_SECRET_ACCESS_KEY ?? '' },
    })
    this.logger.info({ bucket: this.bucket, endpoint: endpoint ?? '(padrão AWS)' }, 'backup: bucket pronto')
    // O painel da Cloudflare mostra o endpoint já com o nome do bucket no fim. Colado inteiro,
    // o bucket entraria duas vezes no endereço e todo envio daria NoSuchBucket. Avisa uma vez.
    try {
      if (endpoint && new URL(endpoint).pathname.replace(/\/+$/, '') !== '')
        this.logger.warn('BACKUP_S3_ENDPOINT contém caminho — deve terminar no domínio, sem o nome do bucket. Do jeito que está, o R2 deve responder NoSuchBucket.')
    } catch {
      // Endpoint que nem é URL: o próprio SDK vai reclamar no primeiro uso.
    }
    return this.clienteCriado
  }

  // A data em que uma URL assinada agora deixa de valer.
  private expiraEm(segundos: number): Date {
    return new Date(this.relogio.agora().getTime() + segundos * 1000)
  }

  async gerarUrlDeEnvio(dados: { chave: string; tamanhoBytes: number }): Promise<UrlAssinada> {
    const comando = new PutObjectCommand({ Bucket: this.bucket, Key: dados.chave, ContentLength: dados.tamanhoBytes, ContentType: 'application/zip' })
    // O tamanho ENTRA na assinatura (signableHeaders): o ERP não consegue mandar nem um byte
    // a mais do que o autorizado. É o que impede um "backup de 30 MB" de chegar com 4 GB.
    const url = await getSignedUrl(this.cliente, comando, { expiresIn: TTL_ENVIO_SEGUNDOS, signableHeaders: new Set(['content-length']) })
    return { url, expiraEm: this.expiraEm(TTL_ENVIO_SEGUNDOS) }
  }

  async gerarUrlDeDownload(chave: string, nomeArquivo?: string): Promise<UrlAssinada> {
    // Com nome, o bucket responde "salve como <nome>" (Content-Disposition). Aspas saem do nome
    // para não quebrar o cabeçalho.
    const comando = new GetObjectCommand({
      Bucket: this.bucket,
      Key: chave,
      ...(nomeArquivo ? { ResponseContentDisposition: `attachment; filename="${nomeArquivo.replace(/"/g, '')}"` } : {}),
    })
    const url = await getSignedUrl(this.cliente, comando, { expiresIn: TTL_DOWNLOAD_SEGUNDOS })
    return { url, expiraEm: this.expiraEm(TTL_DOWNLOAD_SEGUNDOS) }
  }

  async conferirObjeto(chave: string): Promise<{ tamanhoBytes: number } | null> {
    try {
      // HEAD = pergunta pelo arquivo sem baixar o conteúdo.
      const resposta = await this.cliente.send(new HeadObjectCommand({ Bucket: this.bucket, Key: chave }))
      return { tamanhoBytes: Number(resposta.ContentLength ?? 0) }
    } catch (erro) {
      // "Não existe" é resposta, não falha. Qualquer outro erro (rede, permissão) sobe.
      const nome = (erro as { name?: string }).name
      if (nome === 'NotFound' || nome === 'NoSuchKey') return null
      throw erro
    }
  }

  async listarPastas(prefixo: string): Promise<string[]> {
    const pastas: string[] = []
    let continuacao: string | undefined // a listagem vem em páginas; isto aponta para a próxima
    do {
      // Delimiter '/' faz o S3 devolver só as "pastas" do nível (CommonPrefixes), não cada arquivo.
      const pagina = await this.cliente.send(new ListObjectsV2Command({ Bucket: this.bucket, Prefix: prefixo, Delimiter: '/', ContinuationToken: continuacao }))
      for (const p of pagina.CommonPrefixes ?? []) {
        const nome = (p.Prefix ?? '').slice(prefixo.length).replace(/\/$/, '') // tira o prefixo e a barra do fim
        if (nome) pastas.push(nome)
      }
      continuacao = pagina.IsTruncated ? pagina.NextContinuationToken : undefined
    } while (continuacao)
    return pastas
  }

  async removerChaves(chaves: string[]): Promise<number> {
    let apagadas = 0
    // Em lotes de 1000 (limite do DeleteObjects).
    for (let i = 0; i < chaves.length; i += LOTE_DE_REMOCAO) {
      const lote = chaves.slice(i, i + LOTE_DE_REMOCAO)
      await this.cliente.send(new DeleteObjectsCommand({ Bucket: this.bucket, Delete: { Objects: lote.map(Key => ({ Key })) } }))
      apagadas += lote.length
    }
    return apagadas
  }

  async removerPrefixo(prefixo: string, opcoes: { simular?: boolean }): Promise<number> {
    let afetados = 0
    let continuacao: string | undefined
    do {
      const pagina = await this.cliente.send(new ListObjectsV2Command({ Bucket: this.bucket, Prefix: prefixo, ContinuationToken: continuacao }))
      const objetos = (pagina.Contents ?? []).flatMap(o => (o.Key ? [{ Key: o.Key }] : []))
      if (objetos.length > 0) {
        // A simulação percorre o MESMO caminho; só não manda apagar. Simulação por outro
        // caminho não provaria nada sobre o que vai acontecer de verdade.
        if (!opcoes.simular) await this.cliente.send(new DeleteObjectsCommand({ Bucket: this.bucket, Delete: { Objects: objetos } }))
        afetados += objetos.length
      }
      continuacao = pagina.IsTruncated ? pagina.NextContinuationToken : undefined
    } while (continuacao)
    return afetados
  }
}

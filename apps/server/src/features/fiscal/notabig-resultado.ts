import { HttpException, HttpStatus, NotFoundException } from '@nestjs/common'
import { MODULO_NFCE } from '@startbig/database'
import { RespostaNotabig } from '../../common/notabig/notabig.service'
import { ResultadoNota, TipoDocumentoEmissivel, nomeAmbiente, numeroOuNulo } from './fiscal-comum'

/**
 * Tradução das respostas do NotaBig para o que o ERP já lê.
 *
 * O ERP não muda nada com a troca de emissora: ele continua recebendo o
 * `ResultadoNota` (com os `status_focus` que já conhece) e os mesmos erros
 * HTTP de hoje. Plano: `docs/PLATAFORMA-TROCA-DA-FOCUS.md` (NotaBig), seção 6.
 */

/** `situacao` do NotaBig → `status` normalizado e `status_focus` que o ERP conhece. */
const SITUACOES: Record<string, { status: string; status_focus: string }> = {
  autorizada:  { status: 'autorizado',  status_focus: 'autorizado' },
  processando: { status: 'processando', status_focus: 'processando_autorizacao' },
  cancelada:   { status: 'cancelado',   status_focus: 'cancelado' },
  rejeitada:   { status: 'erro',        status_focus: 'erro_autorizacao' },
  denegada:    { status: 'erro',        status_focus: 'denegado' },
}

/**
 * Endereço público da API da plataforma, de onde o ERP baixa PDF e XML.
 *
 * O NotaBig não está na internet: o ERP não alcança os arquivos lá. A
 * plataforma repassa (rotas `GET /erp/fiscal/{nfe|nfce}/arquivo/{danfe|xml}`),
 * e o ERP manda o token dele porque a URL começa com o endereço da plataforma
 * (`client_startbig.py`, `_headers_do_arquivo`).
 */
export function urlPublicaApi(): string {
  return (process.env.API_URL_PUBLICA ?? 'https://api.startbig.com.br').trim().replace(/\/+$/, '')
}

export function urlArquivoNotabig(tipoDocumento: TipoDocumentoEmissivel, ref: string, arquivo: 'danfe' | 'xml'): string {
  const recurso = tipoDocumento === MODULO_NFCE ? 'nfce' : 'nfe'
  return `${urlPublicaApi()}/erp/fiscal/${recurso}/arquivo/${arquivo}?ref=${encodeURIComponent(ref)}`
}

/** Nota do NotaBig (corpo do `POST /nfe`, `GET /nfe/{ref}` e do cancelamento) → `ResultadoNota`. */
export function mapResultadoNotabig(corpo: any, ambiente: number, tipoDocumento: TipoDocumentoEmissivel): ResultadoNota {
  const situacao = SITUACOES[String(corpo?.situacao ?? '')] ?? { status: 'erro', status_focus: String(corpo?.situacao ?? '') }
  const ref = String(corpo?.ref ?? '')
  const temArquivo = situacao.status === 'autorizado' || situacao.status === 'cancelado'

  /**
   * Na nota cancelada, `codigo_sefaz` e `motivo` de fora são os da
   * autorização (100); os do cancelamento (135) vêm em `cancelamento`. A Focus
   * devolvia os do cancelamento, e é o que o ERP espera ao cancelar. O
   * protocolo continua o da autorização, como na Focus.
   */
  const evento = situacao.status === 'cancelado' && corpo?.cancelamento ? corpo.cancelamento : corpo

  return {
    status:         situacao.status,
    status_focus:   situacao.status_focus,
    tipoDocumento,
    ambiente,
    ambienteNome:   nomeAmbiente(ambiente),
    chave_acesso:   corpo?.chave || null,
    protocolo:      corpo?.protocolo || null,
    numero:         numeroOuNulo(corpo?.numero),
    serie:          numeroOuNulo(corpo?.serie),
    url_pdf:        temArquivo && ref ? urlArquivoNotabig(tipoDocumento, ref, 'danfe') : null,
    url_xml:        temArquivo && ref ? urlArquivoNotabig(tipoDocumento, ref, 'xml') : null,
    qrcode:         corpo?.qrcode || null,
    url_consulta:   corpo?.url_consulta || null,
    codigo_sefaz:   numeroOuNulo(evento?.codigo_sefaz),
    mensagem_sefaz: evento?.motivo || null,
    erros:          null,
  }
}

/**
 * As respostas que NÃO viram `ResultadoNota` viram o erro HTTP que o ERP já
 * trata hoje. Chamado depois de o chamador cuidar dos casos de sucesso dele.
 *
 * Regra de ouro: falha do NotaBig nunca diz "a nota não saiu". Sem resposta,
 * 5xx, 409 e 429 vão como 502/503 (o ERP consulta depois pela mesma `ref`).
 */
export function erroNotabig(resposta: RespostaNotabig, contexto: string): HttpException {
  const { status, corpo } = resposta
  const message: string | undefined = corpo?.message

  if (status === 422) {
    // Conferência: nada foi à Sefaz. A `message` vai para a tela e a lista
    // (divergências ou problemas) em `detalhes`, para o suporte.
    if (corpo?.camada === 'conta' || corpo?.camada === 'regras') {
      return new HttpException({
        codigo:   corpo.camada === 'conta' ? 'NOTA_RECUSADA_NA_CONFERENCIA_CONTA' : 'NOTA_RECUSADA_NA_CONFERENCIA_REGRAS',
        message:  message ?? 'A nota não passou na conferência do emissor. Nada foi enviado à Sefaz.',
        detalhes: corpo.camada === 'conta' ? corpo.divergencias ?? [] : corpo.problemas ?? [],
      }, HttpStatus.UNPROCESSABLE_ENTITY)
    }
    if (Array.isArray(corpo?.numeros_usados)) {
      return new HttpException({ codigo: 'NUMERACAO_JA_USADA', message, detalhes: corpo.numeros_usados }, HttpStatus.UNPROCESSABLE_ENTITY)
    }
    // Só `message` (já em português, pronta para a loja) ou validação de campo.
    return new HttpException({
      codigo:  'NOTA_RECUSADA_PELO_EMISSOR',
      message: message ?? `O emissor recusou o pedido (${contexto}).`,
      ...(corpo?.errors ? { detalhes: corpo.errors } : {}),
    }, HttpStatus.UNPROCESSABLE_ENTITY)
  }

  if (status === 404) {
    return new NotFoundException({
      codigo:   'NOTA_NAO_ENCONTRADA_NA_EMISSORA',
      mensagem: message ?? 'Nota fiscal não encontrada na emissora.',
    })
  }

  if (status === 409) {
    return new HttpException({
      codigo:  'NOTA_EM_PROCESSAMENTO',
      message: 'Esta nota está sendo processada pelo emissor agora. Tente de novo em alguns segundos, com a mesma referência.',
    }, HttpStatus.SERVICE_UNAVAILABLE)
  }

  if (status === 429) {
    const espera = resposta.retryAfter ? ` em ${resposta.retryAfter} segundo(s)` : ' em instantes'
    return new HttpException({
      codigo:  'EMISSOR_LIMITE_POR_MINUTO',
      message: `Muitas notas em pouco tempo. Tente de novo${espera}.`,
    }, HttpStatus.SERVICE_UNAVAILABLE)
  }

  if (status === 401 || status === 403) {
    // Erro nosso (token da plataforma). Já foi para o log como erro.
    return new HttpException({
      codigo:  'EMISSOR_INDISPONIVEL',
      message: 'O emissor fiscal está indisponível por um problema da plataforma (não da loja). A equipe foi avisada; tente de novo em instantes.',
    }, HttpStatus.SERVICE_UNAVAILABLE)
  }

  if (status === 503) {
    // Cancelamento, CC-e e inutilização: a Sefaz não respondeu e o evento pode
    // ter sido registrado. Repetir o MESMO pedido é seguro (o NotaBig busca na Sefaz).
    return new HttpException({
      codigo:  'SEFAZ_SEM_RESPOSTA',
      message: message ?? 'A Sefaz não respondeu. Repita o mesmo pedido em instantes.',
    }, HttpStatus.SERVICE_UNAVAILABLE)
  }

  return new HttpException({
    codigo:  'EMISSOR_FALHOU',
    message: `O emissor fiscal falhou (${contexto}, HTTP ${status}). Consulte a nota pela mesma referência antes de tentar de novo.`,
  }, HttpStatus.BAD_GATEWAY)
}

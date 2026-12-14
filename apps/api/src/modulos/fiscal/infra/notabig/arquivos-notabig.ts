// ============================================================================
// A porta ArquivosFiscais falando com a NotaBig de verdade (fiscal FIS-06 §6.5):
// GET /nfe/{ref}/xml, /danfe, /cancelamento/xml e /carta-correcao/{n}/xml|pdf.
//
// Pede o arquivo pelo "baixar" do cliente HTTP (bytes, com limite de tamanho),
// confere se veio mesmo um XML ou um PDF e devolve os bytes SEM alteração.
// Nunca repete o pedido. Nada do arquivo vai para o log.
// ============================================================================
import type { ArquivoFiscal, ArquivosFiscais } from '../../aplicacao/portas/arquivos-fiscais'
import type { Contexto } from '../../aplicacao/portas/consulta-do-token'
import {
  conteudoConfere, nomePadrao, nomeSeguro, TAMANHO_MAXIMO_DO_ARQUIVO, tipoDeConteudoDe, type QualArquivo,
} from '../../dominio/arquivo'
import { ErroDoProvedor } from '../../dominio/erros'
import type { ClienteHttpNotabig } from './cliente-http'
import { contemSha256, erroDaNotabig, mensagemDoCorpo } from './mapper-erros'

// O caminho de cada arquivo na NotaBig. "real" vai na URL (com ref e cnpj codificados);
// "padrao" vai no log (sem dados: só o formato da rota).
function caminhoDe(qual: QualArquivo, ref: string, cnpj: string): { real: string; padrao: string } {
  const r = encodeURIComponent(ref) //   "andre/0001" vira "andre%2F0001"
  const c = `?cnpj=${encodeURIComponent(cnpj)}`
  switch (qual.tipo) {
    case 'XML_DA_NOTA': return { real: `/nfe/${r}/xml${c}`, padrao: '/nfe/{ref}/xml' }
    case 'DANFE': return { real: `/nfe/${r}/danfe${c}`, padrao: '/nfe/{ref}/danfe' }
    case 'XML_DO_CANCELAMENTO': return { real: `/nfe/${r}/cancelamento/xml${c}`, padrao: '/nfe/{ref}/cancelamento/xml' }
    case 'XML_DA_CARTA': return { real: `/nfe/${r}/carta-correcao/${qual.sequencia}/xml${c}`, padrao: '/nfe/{ref}/carta-correcao/{sequencia}/xml' }
    case 'PDF_DA_CARTA': return { real: `/nfe/${r}/carta-correcao/${qual.sequencia}/pdf${c}`, padrao: '/nfe/{ref}/carta-correcao/{sequencia}/pdf' }
  }
}

// O "Content-Type" que a NotaBig mandou é do tipo esperado? Para XML aceitamos application/xml
// e text/xml; para PDF, application/pdf. O ";charset=..." do fim não importa.
function tipoDaNotabigConfere(esperado: 'application/xml' | 'application/pdf', recebido: string | null): boolean {
  const tipo = ((recebido ?? '').split(';')[0] ?? '').trim().toLowerCase()
  return esperado === 'application/pdf' ? tipo === 'application/pdf' : tipo === 'application/xml' || tipo === 'text/xml'
}

export class ArquivosNotabig implements ArquivosFiscais {
  constructor(private readonly cliente: ClienteHttpNotabig) {}

  async baixar({ cnpj, ref, qual, ...contexto }: Contexto & { cnpj: string; ref: string; qual: QualArquivo }): Promise<ArquivoFiscal> {
    const esperado = tipoDeConteudoDe(qual)
    const caminho = caminhoDe(qual, ref, cnpj)
    // O que vai no log: CNPJ (o cliente mascara), ref e, nas cartas, a sequência. Nunca o arquivo.
    const extrasDoLog: Record<string, unknown> = { cnpj, ref }
    if ('sequencia' in qual) extrasDoLog.sequencia = qual.sequencia

    const resposta = await this.cliente.baixar({
      caminho: caminho.real,
      rotaParaOLog: caminho.padrao,
      ...contexto, // idDaRequisicao, requisicaoId e quem
      extrasDoLog,
      aceitar: esperado,
      tamanhoMaximo: TAMANHO_MAXIMO_DO_ARQUIVO,
      // O 500 "XML guardado não confere com o sha256" é uma resposta definitiva: o adaptador quer lê-lo.
      statusDevolvidos: [500],
      // 404: a nota não existe OU a chave de teste está errada (DV-22). A dica vai só para o log.
      extrasDaResposta: status => (status === 404 ? { possivelChaveDeTeste: true } : {}),
    })

    if (resposta.tipo === 'ERRO') {
      // 500 devolvido: se o texto fala de sha256, o arquivo guardado está corrompido (premissa DV-46).
      // Um 500 sem esse texto continua "não sei o que houve" (INCERTO comum).
      if (resposta.status === 500) {
        const mensagem = mensagemDoCorpo(resposta.corpo)
        throw new ErroDoProvedor('INCERTO', mensagem, 500, [], { arquivoCorrompido: contemSha256(mensagem) }, contexto.idDaRequisicao)
      }
      throw erroDaNotabig(resposta, contexto.idDaRequisicao) // 4xx: 404, 409, 401/403, 429...
    }

    // 2xx: só o 200 é esperado; e o conteúdo tem de ser do tipo da rota (D-5).
    const estranho = (motivo: string) => new ErroDoProvedor('INCERTO', motivo, resposta.status, [], {}, contexto.idDaRequisicao)
    if (resposta.status !== 200) throw estranho(`status ${resposta.status} inesperado no arquivo`)
    if (!tipoDaNotabigConfere(esperado, resposta.tipoDeConteudo)) throw estranho('tipo de conteúdo inesperado')
    if (!conteudoConfere(esperado, resposta.bytes)) throw estranho(esperado === 'application/pdf' ? 'conteúdo não é PDF' : 'conteúdo não é XML')

    return {
      bytes: resposta.bytes, //  os bytes como chegaram (D-2: nada é alterado)
      tipoDeConteudo: esperado,
      // O nome da NotaBig se for seguro (D-9); senão o nosso padrão.
      nomeDoArquivo: nomeSeguro(resposta.nomeSugerido) ?? nomePadrao(qual, ref),
    }
  }
}

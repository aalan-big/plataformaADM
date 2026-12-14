// ============================================================================
// Caso de uso: baixar um arquivo fiscal (XML ou PDF) — GET /v2/fiscal/nfe/{ref}/...
// (fiscal FIS-06 §6.4).
//
// Baixar não muda nada, nem aqui nem na NotaBig: não há "registrar antes" e o
// nosso registro da nota NÃO é lido (D-6: a NotaBig é a fonte da verdade e o
// registro pode estar atrasado). Repetir o pedido é sempre seguro.
// ============================================================================
import { ehArquivoDeEvento, type QualArquivo } from '../dominio/arquivo'
import {
  arquivoCorrompidoNaNotabig, cancelamentoNaoEncontrado, cartaNaoEncontrada, ErroDoProvedor, eventoSemComprovante,
  notaNaoEncontrada, notaSemArquivoAutorizado, respostaInesperadaDaNotabig, traduzirErroDoProvedor,
} from '../dominio/erros'
import type { ErroDeNegocio } from '../../../plataforma/erros/erro-de-negocio'
import { exigirNotabigConfigurada, type OpcoesDoFiscal } from './opcoes-do-fiscal'
import type { ArquivoFiscal, ArquivosFiscais } from './portas/arquivos-fiscais'
import type { Contexto } from './portas/consulta-do-token'

export class BaixarArquivo {
  constructor(
    private readonly arquivos: ArquivosFiscais,
    private readonly opcoes: OpcoesDoFiscal,
  ) {}

  async executar(entrada: Contexto & { cnpj: string; ref: string; qual: QualArquivo }): Promise<ArquivoFiscal> {
    exigirNotabigConfigurada(this.opcoes) // sem configuração → 503, sem chamar
    try {
      return await this.arquivos.baixar(entrada)
    } catch (erro) {
      if (!(erro instanceof ErroDoProvedor)) throw erro // bug ou falha do banco: sobe como está (500)
      throw this.traduzir(erro, entrada.qual, entrada.ref, entrada.cnpj)
    }
  }

  // Tabela §4.3 da FIS-06. O 404 e o 409 mudam de sentido com o arquivo pedido.
  private traduzir(erro: ErroDoProvedor, qual: QualArquivo, ref: string, cnpj: string): ErroDeNegocio {
    // O 500 "não confere com o sha256": a infra marcou nos extras. Vence qualquer desfecho.
    if (erro.extras.arquivoCorrompido === true) return arquivoCorrompidoNaNotabig()
    switch (erro.desfecho) {
      case 'NAO_ENCONTRADO':
        if (qual.tipo === 'XML_DO_CANCELAMENTO') return cancelamentoNaoEncontrado()
        if (qual.tipo === 'XML_DA_CARTA' || qual.tipo === 'PDF_DA_CARTA') return cartaNaoEncontrada(qual.sequencia)
        return notaNaoEncontrada()
      case 'EM_ANDAMENTO':
        // O mapper chama o 409 de "EM_ANDAMENTO"; nestas rotas o 409 quer dizer "não há arquivo".
        // (O outro 409, "ref em mais de um CNPJ", não acontece: o cnpj vai sempre.)
        return ehArquivoDeEvento(qual) ? eventoSemComprovante() : notaSemArquivoAutorizado(ref, cnpj)
      case 'RECUSADO_ANTES_DA_SEFAZ':
      case 'RECUSADO_PELA_SEFAZ':
        return respostaInesperadaDaNotabig() // 422 não está no contrato destas rotas
      case 'INCERTO':
        // Um 4xx que o contrato não lista (400, 405, 413...) é resposta estranha, não "sem resposta".
        if (erro.statusHttp !== null && erro.statusHttp >= 400 && erro.statusHttp < 500) return respostaInesperadaDaNotabig()
        break // os outros INCERTO seguem para a tabela comum
    }
    // 401, 403, 429, sem resposta, resposta estranha num 2xx: a tabela comum (FIS-01 §4.2).
    return traduzirErroDoProvedor(erro, { quando404: notaNaoEncontrada(), permissao: 'nfe:consultar' })
  }
}

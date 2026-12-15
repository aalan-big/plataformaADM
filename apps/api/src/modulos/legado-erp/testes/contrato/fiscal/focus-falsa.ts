// ============================================================================
// A Focus NFe "de mentira" para os contratos do fiscal (FIS-13 §10.A).
//
// O legado emite pela Focus. Para GRAVAR o que o ERP recebe, o legado roda com este
// simulador no lugar do FocusNfeService: nenhuma chave real, nenhuma nota emitida.
// Cada cenário escreve o "roteiro" (o que a Focus responde) e o simulador anota
// as chamadas que recebeu (para o teste conferir o que o legado mandou à Focus).
//
// As respostas imitam o que a Focus documenta: nomes de campo e status da Focus,
// e erros no formato { codigo, mensagem } com o status HTTP dela.
// ============================================================================
import { HttpException } from '@nestjs/common'

// O que a Focus responde: um corpo (sucesso) ou um erro com status.
export type RespostaDaFocus = { ok: unknown } | { erro: { status: number; corpo: unknown } }
export type Roteiro = Partial<Record<'consultar' | 'emitir' | 'cancelar' | 'cartaCorrecao' | 'inutilizar' | 'buscarEmpresaPorCnpj' | 'criarEmpresa' | 'atualizarEmpresa', RespostaDaFocus>>

// Respostas comuns, nos nomes da Focus (a Focus manda o status_sefaz como texto).
export const focus = {
  autorizada: (mudar: Record<string, unknown> = {}) => ({
    status: 'autorizado', status_sefaz: '100', mensagem_sefaz: 'Autorizado o uso da NF-e', chave_nfe: 'NFe23261211222333000181550010000000101341069524',
    numero: '10', serie: '1', protocolo_nota_fiscal: { numero_protocolo: '323260000000001' },
    caminho_xml_nota_fiscal: '/arquivos/11222333000181/202612/XMLs/nfe-10.xml', caminho_danfe: '/arquivos/11222333000181/202612/DANFEs/nfe-10.pdf', ...mudar,
  }),
  processando: () => ({ status: 'processando_autorizacao', ref: 'venda-0001' }),
  rejeitada: (codigo = '215', mensagem = 'Rejeicao: Falha no schema XML') => ({ status: 'erro_autorizacao', status_sefaz: codigo, mensagem_sefaz: mensagem }),
  denegada: () => ({ status: 'denegado', status_sefaz: '302', mensagem_sefaz: 'Rejeicao: Irregularidade fiscal do destinatario' }),
  cancelada: () => ({ status: 'cancelado', status_sefaz: '135', mensagem_sefaz: 'Evento registrado e vinculado a NF-e', chave_nfe: 'NFe23261211222333000181550010000000101341069524', numero: '10', serie: '1' }),
  naoEncontrada: (): RespostaDaFocus => ({ erro: { status: 404, corpo: { codigo: 'nao_encontrado', mensagem: 'Nota fiscal nao encontrada' } } }),
  erro: (status: number, codigo: string, mensagem: string): RespostaDaFocus => ({ erro: { status, corpo: { codigo, mensagem } } }),
}

export class FocusFalsa {
  roteiro: Roteiro = {}
  chamadas: { metodo: string; argumentos: unknown[] }[] = []

  reiniciar() { this.roteiro = {}; this.chamadas = [] }

  // Devolve o que o roteiro manda (ou o padrão do método) e anota a chamada.
  private async responder(metodo: keyof Roteiro, argumentos: unknown[], padrao: RespostaDaFocus): Promise<any> {
    this.chamadas.push({ metodo, argumentos })
    const resposta = this.roteiro[metodo] ?? padrao
    if ('erro' in resposta) throw new HttpException(resposta.erro.corpo as object, resposta.erro.status) // o legado repassa o erro da Focus como veio
    return resposta.ok
  }

  // Os métodos têm os MESMOS nomes e parâmetros do FocusNfeService do legado.
  emitir(token: string, recurso: string, ref: string, payload: unknown, ambiente: number) { return this.responder('emitir', [recurso, ref, payload, ambiente], { ok: focus.processando() }) }
  consultar(token: string, recurso: string, ref: string, ambiente: number) { return this.responder('consultar', [recurso, ref, ambiente], focus.naoEncontrada()) }
  cancelar(token: string, recurso: string, ref: string, justificativa: string, ambiente: number) { return this.responder('cancelar', [recurso, ref, justificativa, ambiente], { ok: focus.cancelada() }) }
  cartaCorrecao(token: string, ref: string, correcao: string, ambiente: number) {
    return this.responder('cartaCorrecao', [ref, correcao, ambiente], { ok: { status: 'autorizado', status_sefaz: '135', mensagem_sefaz: 'Evento registrado e vinculado a NF-e', numero_carta_correcao: 1, protocolo: '323260000000003', caminho_pdf_carta_correcao: '/arquivos/x/carta-1.pdf', caminho_xml_carta_correcao: '/arquivos/x/carta-1.xml' } })
  }
  inutilizar(token: string, recurso: string, dados: unknown, ambiente: number) {
    return this.responder('inutilizar', [recurso, dados, ambiente], { ok: { status: 'autorizado', status_sefaz: '102', mensagem_sefaz: 'Inutilizacao de numero homologado', protocolo_sefaz: '323260000500001', caminho_xml: '/arquivos/x/inut.xml' } })
  }
  buscarEmpresaPorCnpj(token: string, cnpj: string) { return this.responder('buscarEmpresaPorCnpj', [cnpj], { ok: null }) }
  criarEmpresa(token: string, dados: unknown) { return this.responder('criarEmpresa', [dados], { ok: { id: 4242, token_producao: 'tok-prod-falso', token_homologacao: 'tok-homolog-falso', certificado_valido_ate: '2027-03-01T00:00:00-03:00' } }) }
  atualizarEmpresa(token: string, empresaId: string, dados: unknown) { return this.responder('atualizarEmpresa', [empresaId, dados], { ok: { id: Number(empresaId), token_producao: 'tok-prod-falso', token_homologacao: 'tok-homolog-falso', certificado_valido_ate: '2027-03-01T00:00:00-03:00' } }) }
  // O onboarding de NFS-e usa estes dois; sem NFS-e na licença, nunca são chamados.
  consultarMunicipio() { return Promise.resolve(null) }
  buscarMunicipioPorNome() { return Promise.resolve(null) }
}

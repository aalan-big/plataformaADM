// ============================================================================
// Erro de negócio (acordo da plataforma D-07 e D-08).
//
// Este arquivo NÃO importa nada. É o único arquivo de fora que o domínio dos
// módulos pode importar, e por isso não pode puxar Nest, banco nem HTTP junto.
// ============================================================================

// O "tipo" diz O QUE aconteceu, em linguagem de negócio. Quem traduz para status
// HTTP é a plataforma (plataforma/http), não o domínio.
export type TipoDeErro =
  | 'REQUISICAO_INVALIDA' // falta algo obrigatório fora do corpo (ex.: o cabeçalho X-ERP-Versao)
  | 'NAO_AUTENTICADO' //     quem chamou não provou quem é
  | 'PROIBIDO' //            provou, mas não pode fazer isto
  | 'NAO_ENCONTRADO' //      a coisa pedida não existe (ou não é de quem pediu)
  | 'CONFLITO' //            o estado atual não permite (regra violada, duplicidade)
  | 'ENTRADA_INVALIDA' //    o corpo veio num formato errado
  | 'ERP_DESATUALIZADO' //   a versão do ERP é velha demais
  | 'LIMITE_EXCEDIDO' //     pediu vezes demais
  | 'INDISPONIVEL' //        algo de que dependemos não está configurado ou fora do ar

export class ErroDeNegocio extends Error {
  constructor(
    // Estável, em MAIUSCULAS_COM_SUBLINHADO: o ERP e o painel decidem por ele.
    readonly codigo: string,
    // Para a pessoa ler, em PT-BR. Pode mudar de redação; o código não muda.
    mensagem: string,
    readonly tipo: TipoDeErro,
    // Dados extras opcionais (ex.: a lista de campos inválidos).
    readonly detalhes: unknown = null,
  ) {
    super(mensagem)
    this.name = 'ErroDeNegocio'
  }

  // Atalho em português: "erro.mensagem" em vez de "erro.message".
  get mensagem(): string {
    return this.message
  }
}

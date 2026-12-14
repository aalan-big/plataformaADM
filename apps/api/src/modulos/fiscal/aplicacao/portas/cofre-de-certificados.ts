// ============================================================================
// Porta: o cofre de certificados A1 (fiscal FIS-02 §6.2). Quem sabe falar com
// a NotaBig é a infra (infra/notabig/cofre-notabig.ts); o cofre é DA NotaBig:
// a plataforma não guarda certificado nem senha em lugar nenhum.
// ============================================================================
import type { Contexto } from './consulta-do-token'

// Símbolo que o Node procura para saber "como mostrar este objeto no console.log".
const MOSTRAR_NO_CONSOLE = Symbol.for('nodejs.util.inspect.custom')

// Um "segredo" (o .pfx em base64 ou a senha) nunca aparece: nem em JSON.stringify,
// nem em console.log, nem dentro de um texto (`${segredo}`). DV-08: o console.log do
// Node NÃO chama toString/toJSON; por isso o valor fica num campo privado de verdade.
export class Segredo {
  // "#" = campo privado de verdade: nem o console.log consegue enxergar.
  readonly #valor: string

  constructor(valor: string) {
    this.#valor = valor
  }

  // Só o adaptador da NotaBig chama, ao montar o JSON do pedido.
  revelar(): string {
    return this.#valor
  }

  toJSON() { return '[oculto]' } //                  JSON.stringify(segredo) → "[oculto]"
  toString() { return '[oculto]' } //                `${segredo}` → "[oculto]"
  [MOSTRAR_NO_CONSOLE]() { return '[oculto]' } //    console.log(segredo) → [oculto]
}

// O certificado ativo de um CNPJ, já nos NOSSOS nomes (a infra traduz os da NotaBig).
export type CertificadoAtivo = {
  cnpj: string
  titular: string
  numeroSerie: string
  impressaoDigital: string
  validoDe: string //    ISO 8601
  validoAte: string //   ISO 8601
  venceEmDias: number // calculado pela NotaBig (negativo se já venceu: premissa N9)
}

export interface CofreDeCertificados {
  // Envia (ou troca, numa renovação). Lança ErroDoProvedor se a NotaBig recusar.
  cadastrar(pedido: Contexto & { cnpj: string; certificado: Segredo; senha: Segredo }): Promise<CertificadoAtivo>
  // Devolve null quando a NotaBig responde 404 (não há certificado ativo para o CNPJ).
  buscarAtivo(pedido: Contexto & { cnpj: string }): Promise<CertificadoAtivo | null>
}

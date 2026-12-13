// ============================================================================
// Porta: os arquivos fiscais (XML e PDF) de uma nota (fiscal FIS-06 §6.3).
// Quem sabe pedir à NotaBig é a infra (infra/notabig/arquivos-notabig.ts);
// nos testes entra uma versão em memória.
// ============================================================================
import type { QualArquivo, TipoDeConteudo } from '../../dominio/arquivo'
import type { Contexto } from './consulta-do-token'

// Um arquivo fiscal pronto para entregar ao admin. "Uint8Array" é uma lista de bytes
// (o Buffer do Node é um tipo dela): assim a aplicação não depende do Node.
export type ArquivoFiscal = {
  bytes: Uint8Array
  tipoDeConteudo: TipoDeConteudo
  nomeDoArquivo: string // já passou pela regra de nome seguro (dominio/arquivo.ts)
}

export interface ArquivosFiscais {
  // Lança ErroDoProvedor quando a NotaBig não devolve o arquivo (o caso de uso traduz).
  // O cnpj vai SEMPRE (evita o 409 "a ref existe em mais de um CNPJ").
  baixar(pedido: Contexto & { cnpj: string; ref: string; qual: QualArquivo }): Promise<ArquivoFiscal>
}

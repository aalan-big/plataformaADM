// ============================================================================
// Arquivos da nota (fiscal FIS-06 §6.1). Regras puras: quais arquivos existem,
// o tipo de conteúdo de cada um, o limite de tamanho, o nome de arquivo seguro
// e a conferência de que os bytes são mesmo um XML ou um PDF.
//
// A NotaBig NÃO devolve link para baixar: ela devolve o próprio arquivo, numa
// rota que exige o token da plataforma. Por isso a plataforma faz de "proxy":
// pede o arquivo à NotaBig e repassa os bytes ao admin SEM mudar nada (D-2).
// ============================================================================

// Quais arquivos existem. As rotas da carta de correção levam a sequência (1 a 20).
// Um "tipo união" com o campo "tipo" deixa o TypeScript saber, em cada caso, se há "sequencia".
export type QualArquivo =
  | { tipo: 'XML_DA_NOTA' } //                       procNFe: a nota assinada + o protocolo da Sefaz
  | { tipo: 'DANFE' } //                             o PDF da nota (A4)
  | { tipo: 'XML_DO_CANCELAMENTO' } //               procEventoNFe do cancelamento
  | { tipo: 'XML_DA_CARTA'; sequencia: number } //   procEventoNFe de uma carta de correção
  | { tipo: 'PDF_DA_CARTA'; sequencia: number } //   PDF de uma carta de correção

export type TipoDeConteudo = 'application/xml' | 'application/pdf'

// O tipo de conteúdo esperado de cada arquivo (D-5: é fixo por rota, não o que a NotaBig disser).
export function tipoDeConteudoDe(qual: QualArquivo): TipoDeConteudo {
  return qual.tipo === 'DANFE' || qual.tipo === 'PDF_DA_CARTA' ? 'application/pdf' : 'application/xml'
}

// Limite de tamanho (D-4): um procNFe tem dezenas de KB e um DANFE com muitos itens chega a
// poucos MB. 10 MB dá folga e impede que uma resposta estranha encha a memória do servidor.
export const TAMANHO_MAXIMO_DO_ARQUIVO = 10 * 1024 * 1024

// Os 5 primeiros bytes de todo PDF: "%PDF-" (em números, como o computador guarda as letras).
const INICIO_DO_PDF = [0x25, 0x50, 0x44, 0x46, 0x2d]
// "Espaços em branco" que podem vir antes do "<" de um XML: espaço, \n, \r e tab.
const BRANCOS = new Set([0x20, 0x0a, 0x0d, 0x09])

// Os bytes são do tipo prometido? PDF começa com "%PDF-"; XML começa com "<" (depois de
// espaços ou do BOM, uma marca invisível que alguns editores põem no começo do arquivo).
// "Uint8Array" é uma lista de bytes (números de 0 a 255); o Buffer do Node é um tipo dela.
// Comparamos número a número para o domínio não depender de nada do Node.
export function conteudoConfere(tipo: TipoDeConteudo, bytes: Uint8Array): boolean {
  if (bytes.length === 0) return false // arquivo vazio nunca confere
  if (tipo === 'application/pdf') return INICIO_DO_PDF.every((byte, posicao) => bytes[posicao] === byte)
  let i = 0
  if (bytes[0] === 0xef && bytes[1] === 0xbb && bytes[2] === 0xbf) i = 3 // pula o BOM do UTF-8 (3 bytes)
  while (i < bytes.length && BRANCOS.has(bytes[i] ?? -1)) i++ //               pula os espaços do começo
  return bytes[i] === 0x3c // 0x3c é o "<"
}

// Nome de arquivo seguro para o cabeçalho Content-Disposition: só letras sem acento, números,
// ponto, hífen e sublinhado, de 1 a 150 caracteres. Qualquer outra coisa (aspas, barra, quebra
// de linha) poderia "quebrar" o cabeçalho ou mudar a pasta onde o arquivo é salvo.
const NOME_SEGURO = /^[A-Za-z0-9._-]{1,150}$/

// Devolve o nome se ele for seguro; senão null (quem chama usa o nome padrão).
// Nome começando com "." vira arquivo oculto em alguns sistemas: também recusado.
export function nomeSeguro(nome: string | null): string | null {
  return nome !== null && NOME_SEGURO.test(nome) && !nome.startsWith('.') ? nome : null
}

// A ref "limpa" para montar o nome padrão: troca o que não for seguro por "_" (até 60 caracteres).
export function refParaNome(ref: string): string {
  return ref.replace(/[^A-Za-z0-9._-]/g, '_').slice(0, 60)
}

// O nome padrão quando a NotaBig não manda um nome seguro (D-9). Sem a chave de acesso
// (que só a NotaBig sabe aqui, D-6), o nome usa a ref limpa.
export function nomePadrao(qual: QualArquivo, ref: string): string {
  const r = refParaNome(ref)
  switch (qual.tipo) {
    case 'XML_DA_NOTA': return `nfe-${r}-procNFe.xml`
    case 'DANFE': return `danfe-${r}.pdf`
    case 'XML_DO_CANCELAMENTO': return `nfe-${r}-cancelamento-procEventoNFe.xml`
    case 'XML_DA_CARTA': return `nfe-${r}-cce-${qual.sequencia}-procEventoNFe.xml`
    case 'PDF_DA_CARTA': return `cce-${qual.sequencia}-${r}.pdf`
  }
}

// Este arquivo é de um EVENTO (cancelamento ou carta)? Os erros 404 e 409 mudam de sentido com isso.
export function ehArquivoDeEvento(qual: QualArquivo): boolean {
  return qual.tipo !== 'XML_DA_NOTA' && qual.tipo !== 'DANFE'
}

// ============================================================================
// Porta: o bucket onde os arquivos de backup ficam (Cloudflare R2).
//
// O ERP nunca recebe a credencial do bucket: só URLs assinadas e com prazo.
// Implementada na SPEC-03 (infra/armazenamento-r2.ts) e em memória nos testes.
// ============================================================================

// Uma URL assinada e até quando ela vale.
export interface UrlAssinada {
  url: string
  expiraEm: Date
}

export interface ArmazenamentoNaNuvem {
  // Bucket, chave e segredo definidos? Sem eles, nada que use o bucket funciona.
  readonly configurado: boolean
  // URL de envio (PUT) com o tamanho travado na assinatura.
  gerarUrlDeEnvio(dados: { chave: string; tamanhoBytes: number }): Promise<UrlAssinada>
  // URL de download (GET); com nome, o navegador salva o arquivo com ele.
  gerarUrlDeDownload(chave: string, nomeArquivo?: string): Promise<UrlAssinada>
  // O arquivo existe? Com que tamanho? null = não existe.
  conferirObjeto(chave: string): Promise<{ tamanhoBytes: number } | null>
  // As "pastas" logo abaixo de um prefixo, só o nome (sem o prefixo e sem a barra).
  listarPastas(prefixo: string): Promise<string[]>
  // Apaga uma lista EXPLÍCITA de arquivos; devolve quantos foram pedidos.
  removerChaves(chaves: string[]): Promise<number>
  // Apaga tudo sob um prefixo; com simular, só conta. Devolve quantos (seriam) apagados.
  removerPrefixo(prefixo: string, opcoes: { simular?: boolean }): Promise<number>
}

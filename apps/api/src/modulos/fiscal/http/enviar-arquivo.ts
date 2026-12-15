// ============================================================================
// Escreve um arquivo fiscal (XML ou PDF) na resposta HTTP (fiscal FIS-06 §4.2).
//
// As rotas de arquivo NÃO usam o envelope { data } da plataforma (um arquivo não
// pode ir embrulhado em JSON). O controller recebe o "Response" do Express com
// @Res() e chama esta função, que manda os bytes exatamente como chegaram.
// ============================================================================
import type { Response } from 'express'
import type { ArquivoFiscal } from '../aplicacao/portas/arquivos-fiscais'

export function enviarArquivo(res: Response, arquivo: ArquivoFiscal): void {
  // XML é texto em UTF-8; PDF é binário (sem charset).
  const tipo = arquivo.tipoDeConteudo === 'application/xml' ? 'application/xml; charset=utf-8' : 'application/pdf'
  res
    .status(200)
    .set({
      'Content-Type': tipo,
      // "attachment" = o navegador baixa como arquivo. O nome já passou pela regra de nome seguro
      // (dominio/arquivo.ts): sem aspas nem quebra de linha, não dá para "quebrar" este cabeçalho.
      'Content-Disposition': `attachment; filename="${arquivo.nomeDoArquivo}"`,
      'Cache-Control': 'no-store', //            nenhum cache guarda documento fiscal (tem dados de pessoas)
      'X-Content-Type-Options': 'nosniff', //    o navegador não "adivinha" outro tipo (um XML não vira página)
    })
    // Buffer.from(buffer, início, tamanho) cria uma VISÃO dos mesmos bytes, SEM conversão de texto:
    // os bytes saem exatamente como chegaram. O Express calcula o Content-Length a partir do Buffer.
    .send(Buffer.from(arquivo.bytes.buffer, arquivo.bytes.byteOffset, arquivo.bytes.byteLength))
}

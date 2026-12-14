// ============================================================================
// Textos montados a partir de números e nomes (SPEC-02 §3 e §6.3).
// ============================================================================
import type { TipoDeBackup } from './tipos'

// Tamanho legível para a mensagem que o usuário do ERP lê.
// Igual ao legado: "N bytes", "N.N KB" ou "N.N MB", com PONTO decimal.
export function formatarTamanho(bytes: number): string {
  if (bytes < 1024) return `${bytes} bytes`
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB` // toFixed(1) = uma casa depois do ponto
  return `${(bytes / 1024 / 1024).toFixed(1)} MB`
}

// Nome do arquivo que o suporte baixa: "<cliente>-<full|fragNNN>-<AAAA-MM-DD>.zip".
// Ex.: "José da Silva", full de 30/11 → "jose-da-silva-full-2026-11-30.zip".
export function nomeDoArquivoDeDownload(dados: { nomeCliente: string; tipo: TipoDeBackup; sequencia: number; geradoEm: Date }): string {
  const apelido = dados.nomeCliente
    // Separa a letra do acento ("é" vira "e" + acento) e apaga os acentos:
    // o nome vai num cabeçalho HTTP, que só aceita ASCII.
    .normalize('NFD').replace(/[\u0300-\u036f]/g, '')
    .replace(/[^\w\s-]/g, '') //  tira o que não é letra, número, espaço ou hífen
    .trim().replace(/\s+/g, '-') // espaços viram hífen
    .toLowerCase()
    .slice(0, 40) //               no máximo 40 caracteres
  // O full é "full"; o fragmento leva a sequência com 3 dígitos (frag007).
  const rotulo = dados.tipo === 'FULL' ? 'full' : `frag${String(dados.sequencia).padStart(3, '0')}`
  // A data ajuda na restauração: backup é a fotografia de um dia.
  const dia = dados.geradoEm.toISOString().slice(0, 10)
  return `${apelido}-${rotulo}-${dia}.zip`
}

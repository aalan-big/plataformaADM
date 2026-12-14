// A cópia dos schemas do backup (backup/esquemas-do-legado.ts) responde IGUAL ao original
// do legado (packages/schemas/src/backup), em corpos válidos e inválidos.
// O original só pode ser importado aqui, no teste: o apps/api compilado não carrega o
// pacote do legado (BKP-05, revisão 1). Se alguém mudar o schema no legado, este teste quebra.
import { describe, it, expect } from 'vitest'
import * as original from '@startbig/schemas'
import { confirmarBackupSchema, urlDownloadBackupSchema, urlUploadBackupSchema } from '../backup/esquemas-do-legado'

const UUID = '00000005-0000-4000-8000-000000000001'
const CODIGO = 'a1'.repeat(32)

// Corpos de teste: válidos, com campo faltando, com tipo errado, fora do limite, com campo a mais.
const corpos: Record<string, unknown[]> = {
  urlUpload: [
    { hwid: 'H', tipo: 'full', ciclo: '2026-11-30', tamanhoBytes: 2048, codigoConteudo: CODIGO },
    { hwid: 'H', tipo: 'fragmento', ciclo: '2026-11-30', tamanhoBytes: 2048, codigoConteudo: CODIGO.toUpperCase(), origem: 'MANUAL', extra: 1 },
    { hwid: 'H', tipo: 'full', ciclo: '2026-11-30', tamanhoBytes: 10, codigoConteudo: CODIGO },
    { hwid: 'H', tipo: 'full', ciclo: '2026-11-30', tamanhoBytes: 6 * 1024 ** 3, codigoConteudo: CODIGO },
    { hwid: 'H', tipo: 'full', ciclo: '2026-11-30', tamanhoBytes: 2048.5, codigoConteudo: CODIGO },
    { hwid: '', tipo: 'banco', ciclo: '30/11/2026', tamanhoBytes: '2048', codigoConteudo: 'xyz', origem: 'OUTRA' },
    {},
    null,
    'texto',
  ],
  confirmar: [
    { uploadId: UUID, hwid: 'H', ok: true },
    { uploadId: UUID, hwid: 'H', ok: false, erro: 'falhou', tamanhoBytes: 10 },
    { uploadId: 'nao-e-uuid', hwid: 'H', ok: true },
    { uploadId: UUID, hwid: 'H', ok: 'sim', erro: 'x'.repeat(501), tamanhoBytes: -1 },
    {},
  ],
  urlDownload: [
    { hwid: 'H' },
    { hwid: 'H', ciclo: '2026-11-30' },
    { hwid: 'H', ciclo: '2026-13-01' },
    { ciclo: 123 },
    undefined,
  ],
}

// Os três pares cópia × original.
const pares = [
  ['urlUpload', urlUploadBackupSchema, original.urlUploadBackupSchema],
  ['confirmar', confirmarBackupSchema, original.confirmarBackupSchema],
  ['urlDownload', urlDownloadBackupSchema, original.urlDownloadBackupSchema],
] as const

describe('esquemas do legado copiados para o legado-erp', () => {
  // it.each: um teste por par de schemas.
  it.each(pares)('%s responde igual ao original (dados e problemas do Zod)', (nome, copia, doLegado) => {
    for (const corpo of corpos[nome]!) {
      // safeParse não lança: devolve { success, data } ou { success, error }.
      const a = copia.safeParse(corpo)
      const b = doLegado.safeParse(corpo)
      expect(a.success, JSON.stringify(corpo)).toBe(b.success)
      if (a.success && b.success) expect(a.data).toEqual(b.data)
      if (!a.success && !b.success) expect(a.error.issues).toEqual(b.error.issues) // vira o "detalhes" do 400
    }
  })
})

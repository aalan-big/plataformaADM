// ============================================================================
// Cópia dos 3 schemas do backup do legado (packages/schemas/src/backup), usados
// para validar o corpo das rotas ANTIGAS exatamente como o legado valida.
//
// Por que cópia e não import: o apps/api roda compilado (node dist/main.js) e não
// consegue carregar o @startbig/schemas, que é código TypeScript com imports sem
// extensão (BKP-05, revisão 1; decisão do usuário). Um teste
// (testes/esquemas-do-legado.test.ts) compara esta cópia com o original: se alguém
// mudar o schema no legado, o teste quebra e avisa.
//
// NÃO "melhore" nada aqui: as mensagens e as regras são contrato com o ERP instalado.
// ============================================================================
import { z } from 'zod'

// Piso de 1 KB: zip menor que isso não é backup, é pasta vazia empacotada.
const BACKUP_TAMANHO_MIN_BYTES = 1024
// Teto de 5 GiB: o limite do envio único (PUT) no S3/R2.
const BACKUP_TAMANHO_MAX_BYTES = 5 * 1024 * 1024 * 1024

// FULL é o acervo inteiro; fragmento é o que mudou desde o envio anterior.
const tipoBackupSchema = z.enum(['full', 'fragmento'])

// Ciclo em 'AAAA-MM-DD' (a segunda-feira que abriu o ciclo).
const cicloBackupSchema = z
  .string()
  .regex(/^\d{4}-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/, "ciclo deve ser 'AAAA-MM-DD' (ex.: '2026-08-03').")

// Corpo do POST /erp/backup/url-upload.
export const urlUploadBackupSchema = z.object({
  hwid: z.string().min(1),
  tipo: tipoBackupSchema,
  ciclo: cicloBackupSchema,
  tamanhoBytes: z
    .number()
    .int()
    .min(BACKUP_TAMANHO_MIN_BYTES, 'Arquivo pequeno demais para ser um backup válido.')
    .max(BACKUP_TAMANHO_MAX_BYTES, 'Arquivo acima do limite por envio.'),
  codigoConteudo: z.string().regex(/^[a-f0-9]{64}$/i, 'codigoConteudo deve ser um hash SHA-256 em hex.'),
  origem: z.enum(['AUTOMATICO', 'MANUAL']).default('AUTOMATICO'),
})

// Corpo do POST /erp/backup/confirmar.
export const confirmarBackupSchema = z.object({
  uploadId: z.string().uuid(),
  hwid: z.string().min(1),
  ok: z.boolean(),
  tamanhoBytes: z.number().int().min(0).optional(),
  erro: z.string().max(500).optional(),
})

// Corpo do POST /erp/backup/url-download (sem ciclo: o corrente).
export const urlDownloadBackupSchema = z.object({
  hwid: z.string().min(1),
  ciclo: cicloBackupSchema.optional(),
})

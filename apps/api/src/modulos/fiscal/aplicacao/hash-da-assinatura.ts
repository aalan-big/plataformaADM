// sha256 do texto da assinatura (fiscal FIS-13 §6.4). Fora do domínio porque usa node:crypto.
import { createHash } from 'node:crypto'

export const hashDaAssinatura = (texto: string): string => createHash('sha256').update(texto).digest('hex')

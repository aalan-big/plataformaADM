// ============================================================================
// Chaves de teste para o legado em memória (PLAT-07 §6.4).
//
// IMPORTE ESTE ARQUIVO ANTES de qualquer código do legado: o legado lê as
// chaves RSA no momento em que o arquivo é carregado (e, sem elas, gera um par
// novo e o IMPRIME no log, achado S3). Aqui elas são geradas na hora, só para o
// teste, e postas no ambiente do processo de teste.
// ============================================================================
import { generateKeyPairSync } from 'node:crypto'
import jwt from 'jsonwebtoken'
import type { TokenDoCenario } from './formato'

export const chavesDeTeste = generateKeyPairSync('rsa', {
  modulusLength: 2048,
  publicKeyEncoding: { type: 'spki', format: 'pem' },
  privateKeyEncoding: { type: 'pkcs8', format: 'pem' },
})
export const SEGREDO_DO_ADMIN_DE_TESTE = 'segredo-do-admin-de-teste-contrato'

// O legado espera as chaves em base64 nestas variáveis.
process.env.LICENCA_PRIVATE_KEY = Buffer.from(chavesDeTeste.privateKey).toString('base64')
process.env.LICENCA_PUBLIC_KEY = Buffer.from(chavesDeTeste.publicKey).toString('base64')
process.env.JWT_SECRET = SEGREDO_DO_ADMIN_DE_TESTE

// Assina o token que o cenário pede (ERP em RS256, admin em HS256), válido por 1 hora.
export function assinarToken(token: TokenDoCenario): string {
  if (token.tipo === 'admin')
    return jwt.sign({ userId: 'admin-teste', email: 'admin@example.com', role: 'ADMIN' }, SEGREDO_DO_ADMIN_DE_TESTE, { algorithm: 'HS256', expiresIn: '1h' })
  const conteudo = token.hwid === undefined ? { licencaId: token.licencaId, hwid: 'HWID-SERVIDOR-1' } : { licencaId: token.licencaId, ...(token.hwid ? { hwid: token.hwid } : {}) }
  // "modulos" só entra no token quando o cenário pede (token antigo não tem a claim).
  return jwt.sign(token.modulos ? { ...conteudo, modulos: token.modulos } : conteudo, chavesDeTeste.privateKey, { algorithm: 'RS256', expiresIn: '1h' })
}

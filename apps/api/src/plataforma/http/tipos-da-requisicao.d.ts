// Campos que a plataforma acrescenta ao objeto da requisição do Express.
// "declare global" avisa ao TypeScript que o tipo Request ganhou estes campos,
// para o código poder ler req.requisicaoId ou req.erp sem erro de tipo.
declare global {
  namespace Express {
    interface Request {
      /** Identificador da requisição, gravado em toda linha de log (PLAT-01). */
      requisicaoId?: string
      /** Quem é a licença, lido do token do ERP pelo guard da plataforma (PLAT-04). */
      erp?: { licencaId: string; hwid: string | null }
      /** Quem é o admin, lido do token do painel pelo guard da plataforma (PLAT-04). */
      admin?: { userId?: string; email?: string; role?: string }
    }
  }
}

// O "export {}" transforma este arquivo num módulo; sem ele o "declare global" não vale.
export {}

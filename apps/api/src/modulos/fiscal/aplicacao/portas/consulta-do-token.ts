// ============================================================================
// Porta: "quem é este token?" — o GET /eu da NotaBig (fiscal FIS-01 §6.7).
//
// Uma PORTA é uma interface: o caso de uso diz o que precisa, e a infra
// (infra/notabig/token-notabig.ts) implementa. Nos testes entra uma versão em
// memória. Os tipos já vêm nos NOSSOS nomes (camelCase): quem traduz os nomes
// da NotaBig é a infra.
// ============================================================================

// O que toda chamada à NotaBig leva: o id que liga os logs e quem pediu (para a trilha).
export interface Contexto {
  idDaRequisicao: string //      UUID que vai no X-Request-Id da NotaBig (já normalizado)
  requisicaoId: string | null // o id da requisição na plataforma (pode não ser UUID), para o log
  quem: string | null //         id do admin (token do painel) OU id da licença (token do ERP, FIS-09); null em teste
}

// A identidade do token da plataforma na NotaBig.
export type IdentidadeDoToken = {
  id: number
  nome: string
  permissoes: string[] // TODAS as permissões, na ordem em que a NotaBig devolveu
  tokenVenceEm: string // data e hora ISO 8601
}

export interface ConsultaDoToken {
  // Lança ErroDoProvedor quando a NotaBig não responde 2xx (o caso de uso traduz).
  buscar(contexto: Contexto): Promise<IdentidadeDoToken>
}

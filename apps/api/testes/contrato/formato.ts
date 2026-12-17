// ============================================================================
// Formato das gravações de contrato (PLAT-07 §6.1).
//
// Uma GRAVAÇÃO é um par "requisição → resposta" do legado, salvo em JSON.
// Ela é o gabarito: o sistema novo só pode assumir uma rota quando responde
// igual a todas as gravações dela (risco R1 do plano).
// ============================================================================

// A requisição como o ERP (ou o painel) mandaria.
export interface RequisicaoGravada {
  metodo: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE'
  caminho: string
  // O token real nunca é gravado: vai o coringa "<token-erp>" ou "<token-admin>".
  cabecalhos?: Record<string, string>
  corpo?: unknown
}

// A resposta: status e corpo (já lido como JSON).
export interface RespostaHttp {
  status: number
  corpo: unknown
}

// O arquivo JSON inteiro.
export interface Gravacao {
  cenario: string
  requisicao: RequisicaoGravada
  resposta: RespostaHttp
}

// Quem assina o token de cada cenário (o token é feito na hora, com as chaves de teste).
export type TokenDoCenario =
  | { tipo: 'erp'; licencaId: string; hwid?: string | null; modulos?: string[] } // "modulos": a claim que o legado põe no token (ausente = token antigo)
  | { tipo: 'admin' }

// Acesso mínimo ao banco descartável, para os cenários semearem dados.
export interface BancoDeTeste {
  consultar<T = Record<string, unknown>>(sql: string, parametros?: unknown[]): Promise<T[]>
}

// Um cenário: prepara o banco, monta a requisição e diz onde salvar a gravação.
export interface CenarioDeContrato {
  arquivo: string // nome do JSON, sem a extensão
  descricao: string
  token?: TokenDoCenario
  preparar?: (banco: BancoDeTeste) => Promise<void>
  requisicao: RequisicaoGravada
}
